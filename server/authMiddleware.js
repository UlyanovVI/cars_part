require('dotenv').config();
const jwt = require('jsonwebtoken');

// Достаёт токен из заголовка  Authorization: Bearer <токен>
function readToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

// Пропускает дальше только запросы с корректным токеном
function authRequired(req, res, next) {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Требуется вход в систему' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id_user: payload.id_user, type: payload.type };
    next();
  } catch {
    return res.status(401).json({ error: 'Сессия истекла, войдите снова' });
  }
}

// Не требует вход, но если токен есть и верный, заполняет req.user
function authOptional(req, res, next) {
  const token = readToken(req);
  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      req.user = { id_user: payload.id_user, type: payload.type };
    } catch {
      // неверный токен просто игнорируем: пользователь считается гостем
    }
  }
  next();
}

// Только для продавцов (ставить ПОСЛЕ authRequired)
function sellerOnly(req, res, next) {
  if (!req.user || req.user.type === 'Покупатель') {
    return res.status(403).json({ error: 'Это действие доступно только продавцам' });
  }
  next();
}

module.exports = { authRequired, authOptional, sellerOnly };
