const express = require('express');
const db = require('./db');
const { authRequired } = require('./authMiddleware');
const { HttpError, asyncHandler, isId } = require('./utils');

const router = express.Router();

const CAR_COLUMNS = 'c.id_car, c.vin, c.brand, c.model, c.generation, c.year';
const likePattern = (word) => '%' + word.replace(/[\\%_]/g, '\\$&') + '%';

// ---------------------------------------------------------------
// GET /api/cars?q=: поиск автомобиля в справочнике (марка, модель, VIN)
// ---------------------------------------------------------------
router.get(
  '/cars',
  asyncHandler(async (req, res) => {
    const words = String(req.query.q || '').trim().split(/\s+/).filter(Boolean).slice(0, 5);
    const params = [];
    const where = words.map((w) => {
      params.push(likePattern(w));
      const p = '$' + params.length;
      return `(c.brand ILIKE ${p} OR c.model ILIKE ${p} OR c.vin ILIKE ${p})`;
    });
    const { rows } = await db.query(
      `SELECT ${CAR_COLUMNS} FROM car c
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY c.brand, c.model, c.year LIMIT 30`,
      params
    );
    res.json(rows);
  })
);

// ---------------------------------------------------------------
// Мои автомобили (таблица user_car)
// ---------------------------------------------------------------
router.get(
  '/my/cars',
  authRequired,
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT ${CAR_COLUMNS} FROM user_car uc JOIN car c ON c.id_car = uc.id_car
        WHERE uc.id_user = $1 ORDER BY c.brand, c.model, c.year`,
      [req.user.id_user]
    );
    res.json(rows);
  })
);

router.post(
  '/my/cars',
  authRequired,
  asyncHandler(async (req, res) => {
    const idCar = req.body && req.body.id_car;
    if (!isId(idCar)) throw new HttpError(400, 'Не указан автомобиль');
    try {
      await db.query(
        'INSERT INTO user_car (id_car, id_user) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [idCar, req.user.id_user]
      );
    } catch (err) {
      if (err.code === '23503') throw new HttpError(404, 'Такого автомобиля нет в справочнике');
      throw err;
    }
    res.status(201).json({ ok: true });
  })
);

router.delete(
  '/my/cars/:id',
  authRequired,
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) throw new HttpError(404, 'Автомобиль не найден');
    await db.query('DELETE FROM user_car WHERE id_car = $1 AND id_user = $2', [
      req.params.id,
      req.user.id_user,
    ]);
    res.json({ ok: true });
  })
);

module.exports = router;
