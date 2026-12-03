const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('./db'); // db.js подгружает .env
const { authRequired } = require('./authmiddleware');

if (!process.env.JWT_SECRET) {
  throw new Error('В файле .env не задан JWT_SECRET');
}

const router = express.Router();

// Допустимые значения enum seller_type из базы
const USER_TYPES = ['Покупатель', 'Частный продавец', 'Оптовый продавец'];

// Поля пользователя, которые безопасно отдавать клиенту (без пароля)
const PUBLIC_FIELDS =
  'id_user, type, first_name, last_name, patronymic, phone, address, name_company';

// Хеш-пустышка: сравниваем с ним, если пользователь не найден,
// чтобы время ответа не выдавало, существует ли такой телефон
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 12);

// Приводим телефон к виду +79991234567 (только цифры и необязательный плюс в начале)
function normalizePhone(raw) {
  const s = String(raw || '').trim();
  const digits = s.replace(/\D/g, '');
  return s.startsWith('+') ? '+' + digits : digits;
}

// Возвращает текст ошибки или null, если всё в порядке
function validate(data) {
  if (!USER_TYPES.includes(data.type)) return 'Неверный тип пользователя';

  if (!data.last_name || data.last_name.length > 30) return 'Фамилия обязательна (до 30 символов)';
  if (!data.first_name || data.first_name.length > 30) return 'Имя обязательно (до 30 символов)';
  if (data.patronymic && data.patronymic.length > 30) return 'Отчество не длиннее 30 символов';

  if (!/^\+?\d{10,15}$/.test(data.phone)) return 'Введите корректный номер телефона';

  if (data.address && data.address.length > 50) return 'Адрес не длиннее 50 символов';

  if (data.type === 'Оптовый продавец' && !data.name_company) {
    return 'Для оптового продавца нужно указать название компании';
  }
  if (data.name_company && data.name_company.length > 50) {
    return 'Название компании не длиннее 50 символов';
  }

  // bcrypt учитывает только первые 72 байта пароля
  if (data.password.length < 8) return 'Пароль должен быть не короче 8 символов';
  if (Buffer.byteLength(data.password, 'utf8') > 72) return 'Пароль слишком длинный';

  return null;
}

// ---------------------------------------------------------------
// POST /api/register: регистрация
// ---------------------------------------------------------------
router.post('/register', async (req, res) => {
  try {
    const body = req.body || {};

    const data = {
      type: body.type,
      last_name: String(body.last_name || '').trim(),
      first_name: String(body.first_name || '').trim(),
      patronymic: String(body.patronymic || '').trim(),
      phone: normalizePhone(body.phone),
      address: String(body.address || '').trim(),
      name_company: String(body.name_company || '').trim(),
      password: String(body.password || ''),
    };

    const error = validate(data);
    if (error) return res.status(400).json({ error });

    // В базу попадёт только хеш, исходный пароль нигде не хранится
    const passwordHash = await bcrypt.hash(data.password, 12);

    const { rows } = await db.query(
      `INSERT INTO "user"
         (type, first_name, last_name, patronymic, phone, password, address, name_company)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING ${PUBLIC_FIELDS}`,
      [
        data.type,
        data.first_name,
        data.last_name,
        data.patronymic || null,
        data.phone,
        passwordHash,
        data.address || null,
        data.name_company || null,
      ]
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    // 23505 = нарушение уникальности (телефон уже зарегистрирован)
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Пользователь с таким телефоном уже существует' });
    }
    console.error('Ошибка регистрации:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

// ---------------------------------------------------------------
// POST /api/login: вход (телефон + пароль), в ответ выдаём токен
// ---------------------------------------------------------------
router.post('/login', async (req, res) => {
  try {
    const phone = normalizePhone(req.body && req.body.phone);
    const password = String((req.body && req.body.password) || '');

    if (!phone || !password) {
      return res.status(400).json({ error: 'Введите телефон и пароль' });
    }

    const { rows } = await db.query(
      `SELECT ${PUBLIC_FIELDS}, password FROM "user" WHERE phone = $1`,
      [phone]
    );
    const row = rows[0];

    // Сравниваем пароль с хешем (bcrypt сам достаёт соль из хеша)
    const passwordOk = await bcrypt.compare(password, row ? row.password : DUMMY_HASH);

    // Одинаковое сообщение для «нет такого телефона» и «неверный пароль»
    if (!row || !passwordOk) {
      return res.status(401).json({ error: 'Неверный телефон или пароль' });
    }

    delete row.password; // хеш клиенту не отдаём

    const token = jwt.sign(
      { id_user: String(row.id_user), type: row.type },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ token, user: row });
  } catch (err) {
    console.error('Ошибка входа:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

// ---------------------------------------------------------------
// GET /api/me: данные текущего пользователя (нужен токен)
// ---------------------------------------------------------------
router.get('/me', authRequired, async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT ${PUBLIC_FIELDS} FROM "user" WHERE id_user = $1`,
      [req.user.id_user]
    );
    if (!rows[0]) {
      return res.status(401).json({ error: 'Пользователь не найден' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('Ошибка /me:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
});

module.exports = router;
