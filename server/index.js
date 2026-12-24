const express = require('express');
const cors = require('cors');
const db = require('./db');
const authRouter = require('./auth');
const listingsRouter = require('./listings');
const ordersRouter = require('./orders');
const chatsRouter = require('./chats');
const carsRouter = require('./cars');
const adminRouter = require('./admin');

const swaggerUi = require('swagger-ui-express'); const openapi = require('./openapi');

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi));

// проверка, что сервер и база работают
app.get('/api/health', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT now()');
    res.json({ ok: true, time: rows[0].now });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Нет связи с базой данных' });
  }
});

app.use('/api', authRouter);      // регистрация, вход, /me
app.use('/api', listingsRouter);  // объявления, поиск, фильтры, запчасти
app.use('/api', ordersRouter);    // заказы, покупки и продажи
app.use('/api', chatsRouter);     // чаты и сообщения
app.use('/api', carsRouter);      // справочник автомобилей, «мои автомобили»
app.use('/api', adminRouter);     // админ-панель: модерация, пользователи, справочники

// Неизвестные адреса /api отдаём в JSON (а не HTML-страницей)
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Маршрут не найден' });
});

// Общий обработчик ошибок (например, некорректный JSON в запросе)
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Некорректный JSON в запросе' });
  }
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

app.listen(3000, '127.0.0.1', () => {
  console.log('Сервер запущен: http://127.0.0.1:3000');
});


