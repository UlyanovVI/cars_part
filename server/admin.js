const express = require('express');
const db = require('./db');
const { authRequired, adminOnly, SELLER_TYPES, ADMIN_TYPE } = require('./authMiddleware');
const { HttpError, asyncHandler, isId, toInt, nameSql, enumLabels } = require('./utils');

const router = express.Router();

// Все маршруты /api/admin/* доступны только администратору
router.use('/admin', authRequired, adminOnly);

const USER_TYPES = ['Покупатель', ...SELLER_TYPES, ADMIN_TYPE];
const LISTING_STATUSES = ['Модерация', 'Опубликовано', 'Продано или закрыто', 'Заблокировано'];
// Что администратор может выставить объявлению при модерации
const MODERATION_RESULTS = ['Опубликовано', 'Заблокировано', 'Модерация'];

const likePattern = (word) => '%' + word.replace(/[\\%_]/g, '\\$&') + '%';

// ---------------------------------------------------------------
// Статистика
// ---------------------------------------------------------------
router.get(
  '/admin/stats',
  asyncHandler(async (req, res) => {
    const [users, listings, orders] = await Promise.all([
      db.query(`SELECT type::text AS key, count(*)::int AS n FROM "user" GROUP BY type ORDER BY type`),
      db.query(`SELECT status::text AS key, count(*)::int AS n FROM listing GROUP BY status ORDER BY status`),
      db.query(
        `SELECT status::text AS key, count(*)::int AS n, COALESCE(sum(summary), 0)::bigint AS sum
           FROM "order" GROUP BY status ORDER BY status`
      ),
    ]);
    res.json({
      users: users.rows,
      listings: listings.rows,
      orders: orders.rows.map((r) => ({ ...r, sum: Number(r.sum) })),
    });
  })
);

// ---------------------------------------------------------------
// Модерация объявлений
// GET /api/admin/listings?status=Модерация
// PATCH /api/admin/listings/:id  { status: 'Опубликовано' | 'Заблокировано' | 'Модерация' }
// ---------------------------------------------------------------
router.get(
  '/admin/listings',
  asyncHandler(async (req, res) => {
    const status = LISTING_STATUSES.includes(req.query.status) ? req.query.status : 'Модерация';
    const { rows } = await db.query(
      `SELECT l.id_listing, l.status, l.state, l.price, l.count, l.year, l.description,
              to_char(l.date, 'YYYY-MM-DD') AS date,
              p.name AS part_name, p.article,
              ${nameSql('s')} AS seller_name, s.phone AS seller_phone,
              (SELECT ph.url_link FROM photo ph
                WHERE ph.id_listing = l.id_listing ORDER BY ph.id_photo LIMIT 1) AS photo
         FROM listing l
         JOIN part p ON p.id_part = l.id_part
         JOIN "user" s ON s.id_user = l.id_seller
        WHERE l.status = $1::listing_status
        ORDER BY l.date, l.id_listing
        LIMIT 100`,
      [status]
    );
    res.json(rows);
  })
);

router.patch(
  '/admin/listings/:id',
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) throw new HttpError(404, 'Объявление не найдено');
    const status = req.body && req.body.status;
    if (!MODERATION_RESULTS.includes(status)) throw new HttpError(400, 'Неверный статус');
    const { rowCount } = await db.query(
      'UPDATE listing SET status = $1::listing_status WHERE id_listing = $2',
      [status, req.params.id]
    );
    if (!rowCount) throw new HttpError(404, 'Объявление не найдено');
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------
// Пользователи
// GET /api/admin/users?q=
// PATCH /api/admin/users/:id  { is_blocked?, type? }
// ---------------------------------------------------------------
router.get(
  '/admin/users',
  asyncHandler(async (req, res) => {
    const words = String(req.query.q || '').trim().split(/\s+/).filter(Boolean).slice(0, 4);
    const params = [];
    const where = words.map((w) => {
      params.push(likePattern(w));
      const p = '$' + params.length;
      return `(u.last_name ILIKE ${p} OR u.first_name ILIKE ${p} OR u.phone ILIKE ${p}
               OR u.name_company ILIKE ${p})`;
    });
    const { rows } = await db.query(
      `SELECT u.id_user, u.type, u.first_name, u.last_name, u.name_company, u.phone, u.is_blocked
         FROM "user" u
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY u.id_user DESC LIMIT 100`,
      params
    );
    res.json(rows);
  })
);

router.patch(
  '/admin/users/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isId(id)) throw new HttpError(404, 'Пользователь не найден');
    if (String(id) === String(req.user.id_user)) {
      throw new HttpError(400, 'Нельзя менять собственную учётную запись');
    }
    const b = req.body || {};
    const sets = [];
    const params = [];
    const add = (v) => {
      params.push(v);
      return '$' + params.length;
    };
    if (b.is_blocked !== undefined) sets.push(`is_blocked = ${add(Boolean(b.is_blocked))}`);
    if (b.type !== undefined) {
      if (!USER_TYPES.includes(b.type)) throw new HttpError(400, 'Неверный тип пользователя');
      sets.push(`type = ${add(b.type)}::seller_type`);
    }
    if (!sets.length) throw new HttpError(400, 'Нечего изменять');
    params.push(id);
    const { rowCount } = await db.query(
      `UPDATE "user" SET ${sets.join(', ')} WHERE id_user = $${params.length}`,
      params
    );
    if (!rowCount) throw new HttpError(404, 'Пользователь не найден');
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------
// Справочники: типы запчастей, производители, автомобили
// Для каждого: POST (создать), PATCH (изменить), DELETE (удалить).
// Имена таблиц и столбцов берутся только из констант ниже.
// ---------------------------------------------------------------
function dictionary(path, table, idCol, fields) {
  // fields: { столбец: { label, kind: 'text'|'int', max, min } }
  const build = (body, partial) => {
    const values = {};
    for (const [col, f] of Object.entries(fields)) {
      const raw = body[col];
      if (raw === undefined && partial) continue;
      if (f.kind === 'int') {
        const n = toInt(raw);
        if (n === null || n < f.min || n > f.max) {
          throw new HttpError(400, `${f.label}: число от ${f.min} до ${f.max}`);
        }
        values[col] = n;
      } else {
        const s = String(raw === undefined || raw === null ? '' : raw).trim();
        if (!s || s.length > f.max) throw new HttpError(400, `${f.label}: от 1 до ${f.max} символов`);
        values[col] = s;
      }
    }
    return values;
  };

  const failure = (err) => {
    if (err.code === '23505') throw new HttpError(409, 'Такая запись уже есть');
    if (err.code === '23514') throw new HttpError(400, 'Значение не проходит проверку в базе');
    if (err.code === '23503') throw new HttpError(409, 'Нельзя удалить: запись используется');
    throw err;
  };

  router.post(
    `/admin/${path}`,
    asyncHandler(async (req, res) => {
      const values = build(req.body || {}, false);
      const cols = Object.keys(values);
      try {
        const { rows } = await db.query(
          `INSERT INTO ${table} (${cols.join(', ')})
           VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING *`,
          cols.map((c) => values[c])
        );
        res.status(201).json(rows[0]);
      } catch (err) {
        failure(err);
      }
    })
  );

  router.patch(
    `/admin/${path}/:id`,
    asyncHandler(async (req, res) => {
      if (!isId(req.params.id)) throw new HttpError(404, 'Запись не найдена');
      const values = build(req.body || {}, true);
      const cols = Object.keys(values);
      if (!cols.length) throw new HttpError(400, 'Нечего изменять');
      try {
        const { rows } = await db.query(
          `UPDATE ${table} SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}
            WHERE ${idCol} = $${cols.length + 1} RETURNING *`,
          [...cols.map((c) => values[c]), req.params.id]
        );
        if (!rows[0]) throw new HttpError(404, 'Запись не найдена');
        res.json(rows[0]);
      } catch (err) {
        failure(err);
      }
    })
  );

  router.delete(
    `/admin/${path}/:id`,
    asyncHandler(async (req, res) => {
      if (!isId(req.params.id)) throw new HttpError(404, 'Запись не найдена');
      try {
        const { rowCount } = await db.query(`DELETE FROM ${table} WHERE ${idCol} = $1`, [
          req.params.id,
        ]);
        if (!rowCount) throw new HttpError(404, 'Запись не найдена');
        res.json({ ok: true });
      } catch (err) {
        failure(err);
      }
    })
  );
}

dictionary('types', 'type', 'id_type', {
  name: { label: 'Название', kind: 'text', max: 100 },
});
dictionary('manufacturers', 'manufacturer', 'id_manufacturer', {
  name: { label: 'Название', kind: 'text', max: 100 },
  country: { label: 'Страна', kind: 'text', max: 50 },
});
dictionary('cars', 'car', 'id_car', {
  vin: { label: 'VIN (унифицированная часть)', kind: 'text', max: 10 },
  brand: { label: 'Марка', kind: 'text', max: 50 },
  model: { label: 'Модель', kind: 'text', max: 80 },
  generation: { label: 'Поколение', kind: 'int', min: 1, max: 1000 },
  year: { label: 'Год выпуска', kind: 'int', min: 1886, max: 2100 },
});


// ---------------------------------------------------------------
// Связи запчастей: аналоги и совместимость с автомобилями
// ---------------------------------------------------------------
router.get(
  '/admin/relation-types',
  asyncHandler(async (req, res) => {
    res.json(await enumLabels('relation_type_enum'));
  })
);

router.get(
  '/admin/parts/:id/links',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isId(id)) throw new HttpError(404, 'Запчасть не найдена');
    const [analogues, cars] = await Promise.all([
      db.query(
        `SELECT a.id_analogue, a.relation_type::text AS relation_type, o.id_part, o.article, o.name
           FROM analogue a
           JOIN part o ON o.id_part = CASE WHEN a.id_part_1 = $1 THEN a.id_part_2 ELSE a.id_part_1 END
          WHERE a.id_part_1 = $1 OR a.id_part_2 = $1
          ORDER BY o.name`,
        [id]
      ),
      db.query(
        `SELECT pc.id_part_car, c.id_car, c.vin, c.brand, c.model, c.generation, c.year
           FROM part_car pc JOIN car c ON c.id_car = pc.id_car
          WHERE pc.id_part = $1 ORDER BY c.brand, c.model, c.year`,
        [id]
      ),
    ]);
    res.json({ analogues: analogues.rows, cars: cars.rows });
  })
);

router.post(
  '/admin/analogues',
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    if (!isId(b.id_part_1) || !isId(b.id_part_2)) throw new HttpError(400, 'Выберите обе запчасти');
    if (String(b.id_part_1) === String(b.id_part_2)) {
      throw new HttpError(400, 'Запчасть не может быть аналогом самой себя');
    }
    const types = await enumLabels('relation_type_enum');
    if (!types.includes(b.relation_type)) throw new HttpError(400, 'Неверный тип связи');

    // Пара (A, B) и пара (B, A) считаются одной и той же связью
    const dup = await db.query(
      `SELECT 1 FROM analogue
        WHERE (id_part_1 = $1 AND id_part_2 = $2) OR (id_part_1 = $2 AND id_part_2 = $1)`,
      [b.id_part_1, b.id_part_2]
    );
    if (dup.rows[0]) throw new HttpError(409, 'Такая связь уже есть');

    try {
      await db.query(
        'INSERT INTO analogue (id_part_1, id_part_2, relation_type) VALUES ($1, $2, $3)',
        [b.id_part_1, b.id_part_2, b.relation_type]
      );
    } catch (err) {
      if (err.code === '23503') throw new HttpError(404, 'Запчасть не найдена');
      throw err;
    }
    res.status(201).json({ ok: true });
  })
);

router.delete(
  '/admin/analogues/:id',
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) throw new HttpError(404, 'Связь не найдена');
    await db.query('DELETE FROM analogue WHERE id_analogue = $1', [req.params.id]);
    res.json({ ok: true });
  })
);

router.post(
  '/admin/part-cars',
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    if (!isId(b.id_part) || !isId(b.id_car)) throw new HttpError(400, 'Выберите запчасть и автомобиль');
    try {
      await db.query(
        'INSERT INTO part_car (id_part, id_car) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [b.id_part, b.id_car]
      );
    } catch (err) {
      if (err.code === '23503') throw new HttpError(404, 'Запчасть или автомобиль не найдены');
      throw err;
    }
    res.status(201).json({ ok: true });
  })
);

router.delete(
  '/admin/part-cars/:id',
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) throw new HttpError(404, 'Связь не найдена');
    await db.query('DELETE FROM part_car WHERE id_part_car = $1', [req.params.id]);
    res.json({ ok: true });
  })
);

module.exports = router;
