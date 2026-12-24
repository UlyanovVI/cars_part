const express = require('express');
const db = require('./db');
const { authRequired } = require('./authMiddleware');
const { HttpError, asyncHandler, isId, nameSql, enumLabels } = require('./utils');

const router = express.Router();

// Сообщения получают первое значение enum message_status (начальный статус)
async function initialMessageStatus() {
  const labels = await enumLabels('message_status');
  return labels[0];
}

// Чат + проверка, что пользователь в нём участвует (покупатель или продавец объявления)
async function getChatFor(idChat, idUser) {
  const { rows } = await db.query(
    `SELECT c.id_chat, c.id_listing, c.id_user AS id_buyer, l.id_seller, p.name AS part_name,
            ${nameSql('bu')} AS buyer_name, ${nameSql('se')} AS seller_name
       FROM chat c
       JOIN listing l ON l.id_listing = c.id_listing
       JOIN part p ON p.id_part = l.id_part
       JOIN "user" bu ON bu.id_user = c.id_user
       JOIN "user" se ON se.id_user = l.id_seller
      WHERE c.id_chat = $1`,
    [idChat]
  );
  const chat = rows[0];
  if (!chat) throw new HttpError(404, 'Чат не найден');
  const mine = String(idUser);
  if (String(chat.id_buyer) !== mine && String(chat.id_seller) !== mine) {
    throw new HttpError(403, 'Это не ваш чат');
  }
  return {
    id_chat: chat.id_chat,
    id_listing: chat.id_listing,
    part_name: chat.part_name,
    partner: String(chat.id_buyer) === mine ? chat.seller_name : chat.buyer_name,
  };
}

// ---------------------------------------------------------------
// POST /api/chats: открыть чат с продавцом по объявлению
// (если чат уже есть, вернётся существующий)
// ---------------------------------------------------------------
router.post(
  '/chats',
  authRequired,
  asyncHandler(async (req, res) => {
    const idListing = req.body && req.body.id_listing;
    if (!isId(idListing)) throw new HttpError(400, 'Не указано объявление');

    const listing = await db.query('SELECT id_seller, status FROM listing WHERE id_listing = $1', [
      idListing,
    ]);
    const l = listing.rows[0];
    if (!l || l.status !== 'Опубликовано') throw new HttpError(404, 'Объявление не найдено');
    if (String(l.id_seller) === String(req.user.id_user)) {
      throw new HttpError(400, 'Нельзя написать самому себе');
    }

    await db.query(
      `INSERT INTO chat (id_listing, id_user, time_create) VALUES ($1, $2, now())
       ON CONFLICT DO NOTHING`,
      [idListing, req.user.id_user]
    );
    const { rows } = await db.query(
      'SELECT id_chat FROM chat WHERE id_listing = $1 AND id_user = $2',
      [idListing, req.user.id_user]
    );
    res.status(201).json({ id_chat: rows[0].id_chat });
  })
);

// ---------------------------------------------------------------
// GET /api/my/chats: все мои чаты (как покупателя и как продавца)
// ---------------------------------------------------------------
router.get(
  '/my/chats',
  authRequired,
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT c.id_chat, l.id_listing, p.name AS part_name,
              (c.id_user = $1) AS as_buyer,
              CASE WHEN c.id_user = $1 THEN ${nameSql('se')} ELSE ${nameSql('bu')} END AS partner,
              lm.text AS last_text,
              to_char(COALESCE(lm.send_time, c.time_create), 'YYYY-MM-DD HH24:MI') AS last_time
         FROM chat c
         JOIN listing l ON l.id_listing = c.id_listing
         JOIN part p ON p.id_part = l.id_part
         JOIN "user" bu ON bu.id_user = c.id_user
         JOIN "user" se ON se.id_user = l.id_seller
         LEFT JOIN LATERAL (
                SELECT m.text, m.send_time FROM message m
                 WHERE m.id_chat = c.id_chat
                 ORDER BY m.send_time DESC, m.id_message DESC LIMIT 1
              ) lm ON true
        WHERE c.id_user = $1 OR l.id_seller = $1
        ORDER BY COALESCE(lm.send_time, c.time_create) DESC, c.id_chat DESC`,
      [req.user.id_user]
    );
    res.json(rows);
  })
);

// ---------------------------------------------------------------
// GET /api/chats/:id/messages: переписка (последние 200 сообщений)
// ---------------------------------------------------------------
router.get(
  '/chats/:id/messages',
  authRequired,
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) throw new HttpError(404, 'Чат не найден');
    const chat = await getChatFor(req.params.id, req.user.id_user);

    const { rows } = await db.query(
      `SELECT * FROM (
         SELECT m.id_message, m.text, (m.id_user = $2) AS mine,
                to_char(m.send_time, 'YYYY-MM-DD HH24:MI') AS time, m.send_time
           FROM message m
          WHERE m.id_chat = $1
          ORDER BY m.send_time DESC, m.id_message DESC
          LIMIT 200
       ) t ORDER BY t.send_time, t.id_message`,
      [req.params.id, req.user.id_user]
    );
    res.json({ chat, messages: rows.map(({ send_time: _t, ...m }) => m) });
  })
);

// ---------------------------------------------------------------
// POST /api/chats/:id/messages: отправить сообщение
// ---------------------------------------------------------------
router.post(
  '/chats/:id/messages',
  authRequired,
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) throw new HttpError(404, 'Чат не найден');
    await getChatFor(req.params.id, req.user.id_user);

    const text = String((req.body && req.body.text) || '').trim();
    if (!text || text.length > 2000) {
      throw new HttpError(400, 'Сообщение должно быть от 1 до 2000 символов');
    }

    const status = await initialMessageStatus();
    const { rows } = await db.query(
      `INSERT INTO message (id_chat, id_user, text, send_time, status)
       VALUES ($1, $2, $3, now(), $4) RETURNING id_message`,
      [req.params.id, req.user.id_user, text, status]
    );
    res.status(201).json({ id_message: rows[0].id_message });
  })
);

module.exports = router;
