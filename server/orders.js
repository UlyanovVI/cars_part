const express = require('express');
const db = require('./db');
const { authRequired, SELLER_TYPES, ADMIN_TYPE } = require('./authMiddleware');
const { HttpError, asyncHandler, isId, toInt, withTransaction, nameSql } = require('./utils');

const router = express.Router();

// Статусы заказа (enum order_status в базе)
const ORDER_NEW = 'Создан';
const ORDER_PAID = 'Оплачен';
const ORDER_SENT = 'Отправлен в доставку';
const ORDER_STATUSES = [ORDER_NEW, ORDER_PAID, ORDER_SENT];

// Продавец двигает заказ только вперёд: Создан -> Оплачен -> Отправлен в доставку.
// Оплата проходит вне системы: продавец отмечает, что деньги получены.
const SELLER_TRANSITIONS = { [ORDER_NEW]: ORDER_PAID, [ORDER_PAID]: ORDER_SENT };

// Состав заказа одним JSON-массивом (количество берём из order_listing)
const ITEMS_SQL = `
  (SELECT COALESCE(json_agg(json_build_object(
            'id_listing', l.id_listing, 'name', p.name, 'article', p.article, 'count', ol.count
          ) ORDER BY ol.id_order_part), '[]'::json)
     FROM order_listing ol
     JOIN listing l ON l.id_listing = ol.id_listing
     JOIN part p ON p.id_part = l.id_part
    WHERE ol.id_order = o.id_order)`;

const ORDER_COLUMNS = `
  o.id_order, o.status, o.summary,
  to_char(o.time_create, 'YYYY-MM-DD HH24:MI') AS created,
  d.address,
  to_char(d.departure_date, 'YYYY-MM-DD') AS departure_date,
  to_char(d.date_of_receipt, 'YYYY-MM-DD') AS date_of_receipt,
  ${ITEMS_SQL} AS items`;

// ---------------------------------------------------------------
// POST /api/orders: оформить заказ из корзины
//
// Тело: { items: [{ id_listing, count }], address }
// Всё выполняется в ОДНОЙ транзакции: либо создаются все заказы
// и уменьшаются остатки, либо не меняется ничего.
// Строки объявлений блокируются (FOR UPDATE), поэтому два покупателя
// не смогут одновременно купить последний экземпляр.
// Товары разных продавцов разбиваются на отдельные заказы
// (у каждого своя доставка), поэтому продавец видит только свои позиции.
// ---------------------------------------------------------------
router.post(
  '/orders',
  authRequired,
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const address = String(b.address || '').trim();
    if (!address || address.length > 80) {
      throw new HttpError(400, 'Укажите адрес доставки (до 80 символов)');
    }
    if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > 50) {
      throw new HttpError(400, 'Корзина пуста');
    }

    // id объявления -> сколько штук нужно (одинаковые позиции складываем)
    const wanted = new Map();
    for (const item of b.items) {
      const count = toInt(item && item.count);
      if (!item || !isId(item.id_listing) || count === null || count < 1 || count > 100000) {
        throw new HttpError(400, 'Некорректная позиция в корзине');
      }
      const key = String(item.id_listing);
      wanted.set(key, (wanted.get(key) || 0) + count);
    }
    const ids = [...wanted.keys()];

    const result = await withTransaction(async (client) => {
      // Блокируем строки в порядке id, чтобы параллельные заказы не зашли в тупик
      const { rows } = await client.query(
        `SELECT l.id_listing, l.id_seller, l.status, l.price, l.count, p.name
           FROM listing l JOIN part p ON p.id_part = l.id_part
          WHERE l.id_listing = ANY($1::bigint[])
          ORDER BY l.id_listing
            FOR UPDATE OF l`,
        [ids]
      );
      if (rows.length !== ids.length) throw new HttpError(404, 'Одно из объявлений не найдено');

      const bySeller = new Map();
      for (const l of rows) {
        const need = wanted.get(String(l.id_listing));
        if (l.status !== 'Опубликовано') {
          throw new HttpError(409, `Объявление «${l.name}» больше не опубликовано`);
        }
        if (String(l.id_seller) === String(req.user.id_user)) {
          throw new HttpError(400, 'Нельзя заказать собственный товар');
        }
        if (l.count < need) {
          throw new HttpError(409, `Недостаточно товара «${l.name}»: в наличии ${l.count} шт.`);
        }
        const key = String(l.id_seller);
        if (!bySeller.has(key)) bySeller.set(key, []);
        bySeller.get(key).push({ ...l, need });
      }

      const created = [];
      for (const lines of bySeller.values()) {
        const summary = lines.reduce((sum, l) => sum + l.price * l.need, 0);
        if (summary > 2000000000) throw new HttpError(400, 'Слишком большая сумма заказа');

        const delivery = await client.query(
          'INSERT INTO delivery (address) VALUES ($1) RETURNING id_delivery',
          [address]
        );
        const order = await client.query(
          `INSERT INTO "order" (id_delivery, id_user, status, summary, time_create)
           VALUES ($1, $2, $3, $4, now()) RETURNING id_order`,
          [delivery.rows[0].id_delivery, req.user.id_user, ORDER_NEW, summary]
        );
        const idOrder = order.rows[0].id_order;

        for (const l of lines) {
          await client.query(
            'INSERT INTO order_listing (id_order, id_listing, count) VALUES ($1, $2, $3)',
            [idOrder, l.id_listing, l.need]
          );
          await client.query('UPDATE listing SET count = count - $1 WHERE id_listing = $2', [
            l.need,
            l.id_listing,
          ]);
        }
        created.push({ id_order: idOrder, summary });
      }
      return created;
    });

    res.status(201).json({ orders: result });
  })
);

// ---------------------------------------------------------------
// GET /api/my/orders: мои покупки
// ---------------------------------------------------------------
router.get(
  '/my/orders',
  authRequired,
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT ${ORDER_COLUMNS},
              (SELECT ${nameSql('s')}
                 FROM order_listing ol
                 JOIN listing l ON l.id_listing = ol.id_listing
                 JOIN "user" s ON s.id_user = l.id_seller
                WHERE ol.id_order = o.id_order
                LIMIT 1) AS seller_name
         FROM "order" o
         JOIN delivery d ON d.id_delivery = o.id_delivery
        WHERE o.id_user = $1
        ORDER BY o.time_create DESC, o.id_order DESC`,
      [req.user.id_user]
    );
    res.json(rows);
  })
);

// ---------------------------------------------------------------
// GET /api/my/sales: заказы, в которых есть мои товары (для продавца)
// ---------------------------------------------------------------
router.get(
  '/my/sales',
  authRequired,
  asyncHandler(async (req, res) => {
    if (!SELLER_TYPES.includes(req.user.type)) {
      throw new HttpError(403, 'Это действие доступно только продавцам');
    }
    const { rows } = await db.query(
      `SELECT ${ORDER_COLUMNS},
              ${nameSql('b')} AS buyer_name, b.phone AS buyer_phone
         FROM "order" o
         JOIN delivery d ON d.id_delivery = o.id_delivery
         JOIN "user" b ON b.id_user = o.id_user
        WHERE EXISTS (SELECT 1 FROM order_listing ol
                        JOIN listing l ON l.id_listing = ol.id_listing
                       WHERE ol.id_order = o.id_order AND l.id_seller = $1)
        ORDER BY o.time_create DESC, o.id_order DESC`,
      [req.user.id_user]
    );
    res.json(rows);
  })
);

// ---------------------------------------------------------------
// PATCH /api/orders/:id/status: сменить статус заказа
// Продавец: только вперёд и только по заказам со своими товарами.
// Администратор: любой статус.
// Историю статусов пишет триггер в базе.
// ---------------------------------------------------------------
router.patch(
  '/orders/:id/status',
  authRequired,
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!isId(id)) throw new HttpError(404, 'Заказ не найден');
    const status = req.body && req.body.status;
    if (!ORDER_STATUSES.includes(status)) throw new HttpError(400, 'Неверный статус заказа');

    await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT o.status, o.id_delivery,
                NOT EXISTS (SELECT 1 FROM order_listing ol
                              JOIN listing l ON l.id_listing = ol.id_listing
                             WHERE ol.id_order = o.id_order AND l.id_seller <> $2) AS all_mine
           FROM "order" o
          WHERE o.id_order = $1
            FOR UPDATE OF o`,
        [id, req.user.id_user]
      );
      const order = rows[0];
      if (!order) throw new HttpError(404, 'Заказ не найден');

      if (req.user.type !== ADMIN_TYPE) {
        if (!SELLER_TYPES.includes(req.user.type) || !order.all_mine) {
          throw new HttpError(403, 'Нет доступа к этому заказу');
        }
        if (SELLER_TRANSITIONS[order.status] !== status) {
          throw new HttpError(409, 'Недопустимый переход статуса');
        }
      }

      await client.query('UPDATE "order" SET status = $1 WHERE id_order = $2', [status, id]);
      if (status === ORDER_SENT) {
        await client.query('UPDATE delivery SET departure_date = CURRENT_DATE WHERE id_delivery = $1', [
          order.id_delivery,
        ]);
      }
    });

    res.json({ ok: true });
  })
);

module.exports = router;
