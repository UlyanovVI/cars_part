const express = require('express');
const db = require('./db');
const { authRequired, authOptional, sellerOnly } = require('./authMiddleware');

const router = express.Router();

// Название столбца с описанием запчасти (в схеме он с опечаткой).
// Если переименуешь столбец в description, поменяй значение здесь.
const PART_DESC = 'discription';

// Статус, с которым создаётся новое объявление.
// Поменяй на 'Модерация', когда появится панель модератора.
const INITIAL_STATUS = 'Опубликовано';

const STATES = ['Новое', 'б/у', 'Неисправно'];
const SELLER_TYPES = ['Частный продавец', 'Оптовый продавец'];
const SELLER_STATUSES = ['Опубликовано', 'Продано или закрыто']; // эти статусы продавец меняет сам
const URL_RE = /^https?:\/\/\S{3,2000}$/i;

// Варианты сортировки (значение подставляется в SQL только из этого списка)
const SORTS = {
  date_desc: 'l.date DESC, l.id_listing DESC',
  price_asc: 'l.price ASC, l.id_listing DESC',
  price_desc: 'l.price DESC, l.id_listing DESC',
  year_desc: 'l.year DESC, l.id_listing DESC',
};

// ---------------------------------------------------------------
// Вспомогательные функции
// ---------------------------------------------------------------

// Оборачивает async-обработчик: любая ошибка превращается в ответ 500
const asyncHandler = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error(err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  });

const isId = (v) => /^\d{1,18}$/.test(String(v));

function toInt(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}

// "1,2,3" -> ['1', '2', '3'] (только корректные id)
function toIdList(v) {
  return String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => isId(s))
    .slice(0, 50);
}

// "abc%" -> "%abc\%%" (экранируем спецсимволы LIKE)
const likePattern = (word) => '%' + word.replace(/[\\%_]/g, '\\$&') + '%';

// Условие поиска одного слова: название, артикул (и без пробелов/дефисов), тип запчасти
// + дополнительные условия, которые передаёт вызывающий код
function wordCondition(word, add, extra = []) {
  const like = add(likePattern(word));
  const cond = [
    `p.name ILIKE ${like}`,
    `p.article ILIKE ${like}`,
    `t.name ILIKE ${like}`,
  ];

  // Артикул без пробелов и знаков: "0451103336" найдёт "0 451 103 336"
  const compact = word.replace(/[^\p{L}\p{N}]/gu, '');
  if (compact.length >= 3) {
    cond.push(
      `regexp_replace(p.article, '[^[:alnum:]]', '', 'g') ILIKE ${add(likePattern(compact))}`
    );
  }

  for (const make of extra) cond.push(make(like));
  return '(' + cond.join(' OR ') + ')';
}

const splitWords = (q) => String(q || '').trim().split(/\s+/).filter(Boolean).slice(0, 6);

// Выполняет функцию внутри транзакции
async function withTransaction(fn) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------
// GET /api/filters: значения для выпадающих списков фильтров
// ---------------------------------------------------------------
router.get(
  '/filters',
  asyncHandler(async (req, res) => {
    const [types, manufacturers, cars, price] = await Promise.all([
      db.query('SELECT id_type, name FROM type ORDER BY name'),
      db.query('SELECT id_manufacturer, name, country FROM manufacturer ORDER BY name'),
      db.query('SELECT brand, model FROM car GROUP BY brand, model ORDER BY brand, model'),
      db.query(
        `SELECT min(price) AS min, max(price) AS max FROM listing WHERE status = 'Опубликовано'`
      ),
    ]);

    res.json({
      types: types.rows,
      manufacturers: manufacturers.rows,
      cars: cars.rows,
      price: price.rows[0],
    });
  })
);

// ---------------------------------------------------------------
// GET /api/listings: поиск и фильтры
//
// Параметры (все необязательные):
//   q             текст: слова ищутся в названии, артикуле, описаниях, типе,
//                 производителе и в марке/модели подходящих авто
//   type          id типов запчасти через запятую
//   manufacturer  id производителей через запятую
//   state         Новое,б/у,Неисправно
//   seller_type   Частный продавец,Оптовый продавец
//   price_min, price_max, year_min, year_max
//   in_stock=1    только те, что есть в наличии
//   brand, model, car_year   запчасть подходит к такому автомобилю
//   sort          date_desc | price_asc | price_desc | year_desc
//   page, limit
// ---------------------------------------------------------------
router.get(
  '/listings',
  asyncHandler(async (req, res) => {
    const q = req.query;
    const params = [];
    const add = (value) => {
      params.push(value);
      return '$' + params.length;
    };

    const where = [`l.status = 'Опубликовано'`];

    // --- текстовый поиск: каждое слово должно где-то встретиться ---
    const extra = [
      (like) => `p.${PART_DESC} ILIKE ${like}`,
      (like) => `l.description ILIKE ${like}`,
      (like) =>
        `EXISTS (SELECT 1 FROM manufacturer_part mp
                 JOIN manufacturer m ON m.id_manufacturer = mp.id_manufacturer
                 WHERE mp.id_part = p.id_part AND m.name ILIKE ${like})`,
      (like) =>
        `EXISTS (SELECT 1 FROM part_car pc
                 JOIN car c ON c.id_car = pc.id_car
                 WHERE pc.id_part = p.id_part AND (c.brand ILIKE ${like} OR c.model ILIKE ${like}))`,
    ];
    for (const word of splitWords(q.q)) {
      where.push(wordCondition(word, add, extra));
    }

    // --- фильтры по запчасти ---
    const typeIds = toIdList(q.type);
    if (typeIds.length) where.push(`p.id_type = ANY(${add(typeIds)}::bigint[])`);

    const manufacturerIds = toIdList(q.manufacturer);
    if (manufacturerIds.length) {
      where.push(
        `EXISTS (SELECT 1 FROM manufacturer_part mp
                 WHERE mp.id_part = p.id_part
                   AND mp.id_manufacturer = ANY(${add(manufacturerIds)}::bigint[]))`
      );
    }

    // --- фильтры по объявлению ---
    const states = String(q.state || '').split(',').filter((s) => STATES.includes(s));
    if (states.length) where.push(`l.state = ANY(${add(states)}::listing_state[])`);

    const sellerTypes = String(q.seller_type || '')
      .split(',')
      .filter((s) => SELLER_TYPES.includes(s));
    if (sellerTypes.length) where.push(`s.type = ANY(${add(sellerTypes)}::seller_type[])`);

    const priceMin = toInt(q.price_min);
    if (priceMin !== null) where.push(`l.price >= ${add(priceMin)}`);
    const priceMax = toInt(q.price_max);
    if (priceMax !== null) where.push(`l.price <= ${add(priceMax)}`);

    const yearMin = toInt(q.year_min);
    if (yearMin !== null) where.push(`l.year >= ${add(yearMin)}`);
    const yearMax = toInt(q.year_max);
    if (yearMax !== null) where.push(`l.year <= ${add(yearMax)}`);

    if (q.in_stock === '1') where.push('l.count > 0');

    // --- подходит к автомобилю ---
    const brand = String(q.brand || '').trim();
    const model = String(q.model || '').trim();
    const carYear = toInt(q.car_year);
    if (brand || model || carYear !== null) {
      const carConds = [];
      if (brand) carConds.push(`c.brand = ${add(brand)}`);
      if (model) carConds.push(`c.model = ${add(model)}`);
      if (carYear !== null) carConds.push(`c.year = ${add(carYear)}`);
      where.push(
        `EXISTS (SELECT 1 FROM part_car pc
                 JOIN car c ON c.id_car = pc.id_car
                 WHERE pc.id_part = p.id_part AND ${carConds.join(' AND ')})`
      );
    }

    // --- сортировка и страницы ---
    const orderBy = SORTS[q.sort] || SORTS.date_desc;
    const limit = Math.min(Math.max(toInt(q.limit) || 12, 1), 48);
    const page = Math.max(toInt(q.page) || 1, 1);
    const limitSql = add(limit);
    const offsetSql = add((page - 1) * limit);

    const { rows } = await db.query(
      `SELECT
         l.id_listing, l.state, l.price, l.count, l.year,
         to_char(l.date, 'YYYY-MM-DD') AS date,
         p.id_part, p.article, p.name AS part_name, t.name AS type_name,
         s.type AS seller_type,
         CASE WHEN s.name_company IS NOT NULL AND s.name_company <> ''
              THEN s.name_company
              ELSE s.first_name || ' ' || left(s.last_name, 1) || '.' END AS seller_name,
         (SELECT ph.url_link FROM photo ph
           WHERE ph.id_listing = l.id_listing ORDER BY ph.id_photo LIMIT 1) AS photo,
         COALESCE((SELECT array_agg(m.name::text ORDER BY m.name)
                     FROM manufacturer_part mp
                     JOIN manufacturer m ON m.id_manufacturer = mp.id_manufacturer
                    WHERE mp.id_part = p.id_part), '{}'::text[]) AS manufacturers,
         count(*) OVER() AS total
       FROM listing l
       JOIN part p     ON p.id_part = l.id_part
       JOIN type t     ON t.id_type = p.id_type
       JOIN "user" s   ON s.id_user = l.id_seller
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderBy}
       LIMIT ${limitSql} OFFSET ${offsetSql}`,
      params
    );

    const total = rows.length ? Number(rows[0].total) : 0;
    res.json({
      items: rows.map(({ total: _total, ...item }) => item),
      total,
      page,
      pages: Math.max(Math.ceil(total / limit), 1),
    });
  })
);

// ---------------------------------------------------------------
// GET /api/listings/:id: страница объявления
// ---------------------------------------------------------------
router.get(
  '/listings/:id',
  authOptional,
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isId(id)) return res.status(404).json({ error: 'Объявление не найдено' });

    const main = await db.query(
      `SELECT
         l.id_listing, l.id_seller, l.status, l.state, l.price, l.count, l.year, l.description,
         to_char(l.date, 'YYYY-MM-DD') AS date,
         p.id_part, p.article, p.name AS part_name, p.${PART_DESC} AS part_description,
         t.id_type, t.name AS type_name,
         s.type AS seller_type, s.first_name, s.last_name, s.name_company, s.phone
       FROM listing l
       JOIN part p   ON p.id_part = l.id_part
       JOIN type t   ON t.id_type = p.id_type
       JOIN "user" s ON s.id_user = l.id_seller
       WHERE l.id_listing = $1`,
      [id]
    );
    const l = main.rows[0];
    if (!l) return res.status(404).json({ error: 'Объявление не найдено' });

    // Неопубликованные объявления видит только их владелец
    const isOwner = !!req.user && String(req.user.id_user) === String(l.id_seller);
    if (l.status !== 'Опубликовано' && !isOwner) {
      return res.status(404).json({ error: 'Объявление не найдено' });
    }

    const [photos, manufacturers, cars, analogues, offers] = await Promise.all([
      db.query('SELECT id_photo, url_link FROM photo WHERE id_listing = $1 ORDER BY id_photo', [id]),
      db.query(
        `SELECT m.id_manufacturer, m.name, m.country
           FROM manufacturer_part mp
           JOIN manufacturer m ON m.id_manufacturer = mp.id_manufacturer
          WHERE mp.id_part = $1 ORDER BY m.name`,
        [l.id_part]
      ),
      db.query(
        `SELECT c.id_car, c.brand, c.model, c.generation, c.year
           FROM part_car pc JOIN car c ON c.id_car = pc.id_car
          WHERE pc.id_part = $1 ORDER BY c.brand, c.model, c.year`,
        [l.id_part]
      ),
      // Аналоги (связь учитываем в обе стороны) и самое дешёвое предложение по каждому
      db.query(
        `SELECT DISTINCT ON (o.id_part)
                o.id_part, o.article, o.name, a.relation_type,
                best.id_listing AS best_listing, best.price AS best_price
           FROM (
                  SELECT id_part_2 AS other_id, relation_type FROM analogue WHERE id_part_1 = $1
                  UNION
                  SELECT id_part_1 AS other_id, relation_type FROM analogue WHERE id_part_2 = $1
                ) a
           JOIN part o ON o.id_part = a.other_id
           LEFT JOIN LATERAL (
                  SELECT l2.id_listing, l2.price FROM listing l2
                   WHERE l2.id_part = o.id_part AND l2.status = 'Опубликовано' AND l2.count > 0
                   ORDER BY l2.price ASC LIMIT 1
                ) best ON true
          ORDER BY o.id_part`,
        [l.id_part]
      ),
      // Другие предложения по этой же запчасти
      db.query(
        `SELECT l2.id_listing, l2.price, l2.state, l2.count,
                CASE WHEN s2.name_company IS NOT NULL AND s2.name_company <> ''
                     THEN s2.name_company
                     ELSE s2.first_name || ' ' || left(s2.last_name, 1) || '.' END AS seller_name
           FROM listing l2 JOIN "user" s2 ON s2.id_user = l2.id_seller
          WHERE l2.id_part = $1 AND l2.id_listing <> $2 AND l2.status = 'Опубликовано'
          ORDER BY l2.price ASC LIMIT 10`,
        [l.id_part, id]
      ),
    ]);

    const sellerName =
      l.name_company && l.name_company !== '' ? l.name_company : `${l.first_name} ${l.last_name}`;

    res.json({
      id_listing: l.id_listing,
      status: l.status,
      date: l.date,
      state: l.state,
      price: l.price,
      count: l.count,
      year: l.year,
      description: l.description,
      is_owner: isOwner,
      part: {
        id_part: l.id_part,
        article: l.article,
        name: l.part_name,
        description: l.part_description,
        id_type: l.id_type,
        type_name: l.type_name,
      },
      seller: {
        type: l.seller_type,
        name: sellerName,
        // телефон показываем только вошедшим пользователям
        phone: req.user ? l.phone : null,
      },
      photos: photos.rows,
      manufacturers: manufacturers.rows,
      cars: cars.rows,
      analogues: analogues.rows,
      offers: offers.rows,
    });
  })
);

// ---------------------------------------------------------------
// GET /api/parts?q=: поиск по каталогу запчастей (для формы подачи объявления)
// ---------------------------------------------------------------
router.get(
  '/parts',
  asyncHandler(async (req, res) => {
    const params = [];
    const add = (value) => {
      params.push(value);
      return '$' + params.length;
    };
    const where = splitWords(req.query.q).map((word) => wordCondition(word, add));

    const { rows } = await db.query(
      `SELECT p.id_part, p.article, p.name, t.name AS type_name
         FROM part p JOIN type t ON t.id_type = p.id_type
         ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
         ORDER BY p.name LIMIT 20`,
      params
    );
    res.json(rows);
  })
);

// ---------------------------------------------------------------
// POST /api/parts: добавить новую запчасть в каталог (только продавцы)
// ---------------------------------------------------------------
router.post(
  '/parts',
  authRequired,
  sellerOnly,
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const article = String(b.article || '').trim();
    const name = String(b.name || '').trim();
    const description = String(b.description || '').trim();
    const manufacturerIds = Array.isArray(b.manufacturers)
      ? b.manufacturers.filter((m) => isId(m)).map(String).slice(0, 20)
      : [];

    if (!isId(b.id_type)) return res.status(400).json({ error: 'Выберите тип запчасти' });
    if (!article || article.length > 80) {
      return res.status(400).json({ error: 'Артикул обязателен (до 80 символов)' });
    }
    if (!name || name.length > 100) {
      return res.status(400).json({ error: 'Название обязательно (до 100 символов)' });
    }
    if (!description || description.length > 2000) {
      return res.status(400).json({ error: 'Описание обязательно (до 2000 символов)' });
    }

    const dup = await db.query('SELECT id_part FROM part WHERE lower(article) = lower($1) LIMIT 1', [
      article,
    ]);
    if (dup.rows[0]) {
      return res.status(409).json({
        error: 'Запчасть с таким артикулом уже есть в каталоге. Найдите её через поиск.',
        existing_id: dup.rows[0].id_part,
      });
    }

    try {
      const part = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO part (id_type, article, name, ${PART_DESC})
           VALUES ($1, $2, $3, $4) RETURNING id_part, article, name`,
          [b.id_type, article, name, description]
        );
        for (const manufacturerId of manufacturerIds) {
          await client.query(
            `INSERT INTO manufacturer_part (id_part, id_manufacturer)
             VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [rows[0].id_part, manufacturerId]
          );
        }
        return rows[0];
      });
      res.status(201).json(part);
    } catch (err) {
      if (err.code === '23503') {
        return res.status(400).json({ error: 'Указан несуществующий тип или производитель' });
      }
      throw err;
    }
  })
);

// ---------------------------------------------------------------
// POST /api/listings: создать объявление (только продавцы)
// ---------------------------------------------------------------
router.post(
  '/listings',
  authRequired,
  sellerOnly,
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const price = toInt(b.price);
    const count = toInt(b.count);
    const year = toInt(b.year);
    const description = String(b.description || '').trim();
    const maxYear = new Date().getFullYear() + 1;
    const photos = Array.isArray(b.photos)
      ? b.photos.map((u) => String(u).trim()).filter(Boolean)
      : [];

    if (!isId(b.id_part)) return res.status(400).json({ error: 'Выберите запчасть' });
    if (!STATES.includes(b.state)) return res.status(400).json({ error: 'Выберите состояние' });
    if (price === null || price < 0 || price > 100000000) {
      return res.status(400).json({ error: 'Укажите корректную цену' });
    }
    if (count === null || count < 0 || count > 100000) {
      return res.status(400).json({ error: 'Укажите корректное количество' });
    }
    if (year === null || year < 1901 || year > maxYear) {
      return res.status(400).json({ error: `Год выпуска должен быть от 1901 до ${maxYear}` });
    }
    if (!description || description.length > 2000) {
      return res.status(400).json({ error: 'Описание обязательно (до 2000 символов)' });
    }
    if (photos.length > 8) return res.status(400).json({ error: 'Не больше 8 фотографий' });
    if (photos.some((u) => !URL_RE.test(u))) {
      return res.status(400).json({ error: 'Ссылки на фото должны начинаться с http:// или https://' });
    }

    try {
      const id = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO listing (id_seller, id_part, status, date, state, price, count, year, description)
           VALUES ($1, $2, $3, CURRENT_DATE, $4, $5, $6, $7, $8)
           RETURNING id_listing`,
          [req.user.id_user, b.id_part, INITIAL_STATUS, b.state, price, count, year, description]
        );
        for (const url of photos) {
          await client.query('INSERT INTO photo (id_listing, url_link) VALUES ($1, $2)', [
            rows[0].id_listing,
            url,
          ]);
        }
        return rows[0].id_listing;
      });
      res.status(201).json({ id_listing: id });
    } catch (err) {
      if (err.code === '23503') {
        return res.status(400).json({ error: 'Такой запчасти нет в каталоге' });
      }
      throw err;
    }
  })
);

// ---------------------------------------------------------------
// PATCH /api/listings/:id: изменить своё объявление
// (цена, количество, состояние, описание, закрыть/открыть)
// ---------------------------------------------------------------
router.patch(
  '/listings/:id',
  authRequired,
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isId(id)) return res.status(404).json({ error: 'Объявление не найдено' });

    const current = await db.query(
      'SELECT status FROM listing WHERE id_listing = $1 AND id_seller = $2',
      [id, req.user.id_user]
    );
    if (!current.rows[0]) return res.status(404).json({ error: 'Объявление не найдено' });

    const b = req.body || {};
    const sets = [];
    const params = [];
    const add = (value) => {
      params.push(value);
      return '$' + params.length;
    };

    if (b.price !== undefined) {
      const price = toInt(b.price);
      if (price === null || price < 0 || price > 100000000) {
        return res.status(400).json({ error: 'Укажите корректную цену' });
      }
      sets.push(`price = ${add(price)}`);
    }
    if (b.count !== undefined) {
      const count = toInt(b.count);
      if (count === null || count < 0 || count > 100000) {
        return res.status(400).json({ error: 'Укажите корректное количество' });
      }
      sets.push(`count = ${add(count)}`);
    }
    if (b.state !== undefined) {
      if (!STATES.includes(b.state)) return res.status(400).json({ error: 'Неверное состояние' });
      sets.push(`state = ${add(b.state)}::listing_state`);
    }
    if (b.description !== undefined) {
      const description = String(b.description).trim();
      if (!description || description.length > 2000) {
        return res.status(400).json({ error: 'Описание обязательно (до 2000 символов)' });
      }
      sets.push(`description = ${add(description)}`);
    }
    if (b.status !== undefined) {
      // Продавец может только закрыть или снова опубликовать объявление.
      // Модерацию и блокировку он менять не может.
      if (!SELLER_STATUSES.includes(b.status) || !SELLER_STATUSES.includes(current.rows[0].status)) {
        return res.status(403).json({ error: 'Изменить статус этого объявления нельзя' });
      }
      sets.push(`status = ${add(b.status)}::listing_status`);
    }

    if (!sets.length) return res.status(400).json({ error: 'Нечего изменять' });

    params.push(id);
    await db.query(`UPDATE listing SET ${sets.join(', ')} WHERE id_listing = $${params.length}`, params);
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------
// GET /api/my/listings: все мои объявления (в любых статусах)
// ---------------------------------------------------------------
router.get(
  '/my/listings',
  authRequired,
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT l.id_listing, l.status, l.state, l.price, l.count, l.year, l.description,
              to_char(l.date, 'YYYY-MM-DD') AS date,
              p.id_part, p.article, p.name AS part_name,
              (SELECT ph.url_link FROM photo ph
                WHERE ph.id_listing = l.id_listing ORDER BY ph.id_photo LIMIT 1) AS photo
         FROM listing l JOIN part p ON p.id_part = l.id_part
        WHERE l.id_seller = $1
        ORDER BY l.date DESC, l.id_listing DESC`,
      [req.user.id_user]
    );
    res.json(rows);
  })
);

module.exports = router;
