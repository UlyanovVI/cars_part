require('dotenv').config();
const jwt = require('jsonwebtoken');
const db = require('./db');

const SELLER_TYPES = ['Частный продавец', 'Оптовый продавец'];
const ADMIN_TYPE = 'Администратор';

// Достаёт токен из заголовка  Authorization: Bearer <токен>
function readToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

// Роль и блокировку берём из базы, а не из токена:
// так блокировка и смена роли действуют сразу, без повторного входа
async function loadUser(token) {
  const payload = jwt.verify(token, process.env.JWT_SECRET);
  const { rows } = await db.query(
    'SELECT id_user, type, is_blocked FROM "user" WHERE id_user = $1',
    [payload.id_user]
  );
  return rows[0] || null;
}

// Пропускает дальше только запросы с корректным токеном
async function authRequired(req, res, next) {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Требуется вход в систему' });
  }

  let user;
  try {
    user = await loadUser(token);
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Сессия истекла, войдите снова' });
    }
    return next(err);
  }

  if (!user) return res.status(401).json({ error: 'Пользователь не найден' });
  if (user.is_blocked) {
    return res.status(403).json({ error: 'Ваш аккаунт заблокирован администратором' });
  }

  req.user = { id_user: String(user.id_user), type: user.type };
  next();
}

// Не требует вход, но если токен есть и верный, заполняет req.user
async function authOptional(req, res, next) {
  const token = readToken(req);
  if (token) {
    try {
      const user = await loadUser(token);
      if (user && !user.is_blocked) {
        req.user = { id_user: String(user.id_user), type: user.type };
      }
    } catch {
      // неверный токен просто игнорируем: пользователь считается гостем
    }
  }
  next();
}

// Только для продавцов (ставить ПОСЛЕ authRequired)
function sellerOnly(req, res, next) {
  if (!req.user || !SELLER_TYPES.includes(req.user.type)) {
    return res.status(403).json({ error: 'Это действие доступно только продавцам' });
  }
  next();
}

// Только для администратора (ставить ПОСЛЕ authRequired)
function adminOnly(req, res, next) {
  if (!req.user || req.user.type !== ADMIN_TYPE) {
    return res.status(403).json({ error: 'Доступно только администратору' });
  }
  next();
}

module.exports = { authRequired, authOptional, sellerOnly, adminOnly, SELLER_TYPES, ADMIN_TYPE };
