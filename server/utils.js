const db = require('./db');

// Ошибка с HTTP-статусом: её можно бросить где угодно внутри обработчика,
// asyncHandler превратит её в JSON-ответ с нужным кодом
class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Оборачивает async-обработчик: HttpError -> ответ со своим кодом, остальное -> 500
const asyncHandler = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
    }
    console.error(err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  });

const isId = (v) => /^\d{1,18}$/.test(String(v));

function toInt(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}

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

// SQL-выражение «имя продавца/пользователя» для алиаса таблицы "user"
const nameSql = (alias) =>
  `CASE WHEN ${alias}.name_company IS NOT NULL AND ${alias}.name_company <> ''
        THEN ${alias}.name_company
        ELSE ${alias}.first_name || ' ' || left(${alias}.last_name, 1) || '.' END`;

// Значения enum-типа из базы (имя типа берётся только из констант в коде)
const enumCache = new Map();
async function enumLabels(typeName) {
  if (!/^[a-z_]+$/.test(typeName)) throw new Error('Некорректное имя типа');
  if (!enumCache.has(typeName)) {
    const { rows } = await db.query(`SELECT unnest(enum_range(NULL::${typeName}))::text AS v`);
    enumCache.set(typeName, rows.map((r) => r.v));
  }
  return enumCache.get(typeName);
}

module.exports = { HttpError, asyncHandler, isId, toInt, withTransaction, nameSql, enumLabels };
