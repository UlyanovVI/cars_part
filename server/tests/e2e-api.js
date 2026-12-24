// Сквозной сценарий через REST API: жизненный цикл объявления.
// Запуск (сервер и база должны работать):   node tests/e2e-api.js   (из папки server)
// Другой адрес сервера:                      set API_URL=http://127.0.0.1:3000   (Windows cmd)
const BASE = process.env.API_URL || 'http://127.0.0.1:3000';
const PASSWORD = 'Password123';
const started = Date.now();
let step = 0;

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { /* пустой ответ */ }
  return { status: res.status, data };
}

const ok = (msg) => console.log(`${++step}. [OK] ${msg}`);

function check(condition, msg, details) {
  if (!condition) {
    console.error(`${step + 1}. [ОШИБКА] ${msg}`);
    if (details !== undefined) console.error('   Ответ сервера:', JSON.stringify(details));
    process.exit(1);
  }
}

async function registerAndLogin(type, phone, firstName) {
  const reg = await call('POST', '/api/register', {
    body: { type, last_name: 'Тестов', first_name: firstName, phone, password: PASSWORD },
  });
  check(reg.status === 201, `Регистрация ${phone} не удалась (ожидался код 201)`, reg);
  const login = await call('POST', '/api/login', { body: { phone, password: PASSWORD } });
  check(login.status === 200 && login.data.token, `Вход ${phone} не удался`, login);
  return login.data.token;
}

(async () => {
  const stamp = Date.now();
  const sellerPhone = '+7999' + String(stamp).slice(-7);
  const buyerPhone = '+7998' + String(stamp).slice(-7);
  const article = `E2E-${stamp}`;

  // 1. Связь с сервером и базой данных
  const health = await call('GET', '/api/health');
  check(health.status === 200 && health.data.ok, 'Сервер или база данных недоступны', health);
  ok('Сервер работает, связь с PostgreSQL установлена');

  // 2. Справочники фильтров
  const filters = await call('GET', '/api/filters');
  check(filters.status === 200 && filters.data.types.length > 0, 'Справочник типов запчастей пуст (выполнен ли сценарий наполнения?)', filters);
  ok(`Справочники получены: типов запчастей ${filters.data.types.length}, производителей ${filters.data.manufacturers.length}`);

  // 3-4. Регистрация и вход продавца и покупателя
  const sellerToken = await registerAndLogin('Частный продавец', sellerPhone, 'Сергей');
  ok(`Тестовый продавец ${sellerPhone} зарегистрирован и авторизован`);
  const buyerToken = await registerAndLogin('Покупатель', buyerPhone, 'Алексей');
  ok(`Тестовый покупатель ${buyerPhone} зарегистрирован и авторизован`);

  // 5. Добавление запчасти в каталог
  const manufacturers = filters.data.manufacturers.slice(0, 1).map((m) => m.id_manufacturer);
  const part = await call('POST', '/api/parts', {
    token: sellerToken,
    body: {
      id_type: filters.data.types[0].id_type,
      article,
      name: 'Тестовая запчасть E2E',
      description: 'Запчасть, созданная сквозным тестом',
      manufacturers,
    },
  });
  check(part.status === 201, 'Не удалось добавить запчасть в каталог', part);
  ok(`Запчасть ${article} добавлена в каталог (id ${part.data.id_part})`);

  // 6. Публикация объявления
  const created = await call('POST', '/api/listings', {
    token: sellerToken,
    body: {
      id_part: part.data.id_part, state: 'Новое', price: 1500, count: 3, year: 2020,
      description: 'Объявление для сквозного теста', photos: [],
    },
  });
  check(created.status === 201, 'Не удалось создать объявление', created);
  const id = created.data.id_listing;
  const owner = await call('GET', `/api/listings/${id}`, { token: sellerToken });
  check(owner.status === 200, 'Владелец не видит своё объявление', owner);
  ok(`Объявление #${id} создано (статус: ${owner.data.status})`);

  if (owner.data.status !== 'Опубликовано') {
    ok('Объявление ожидает модерации: проверки каталога пропущены до публикации администратором');
  } else {
    // 7. Поиск по артикулу без дефиса
    const query = article.replace('-', '');
    const search = await call('GET', `/api/listings?q=${encodeURIComponent(query)}`);
    check(search.status === 200 && search.data.items.some((i) => String(i.id_listing) === String(id)),
      `Объявление не найдено поиском по артикулу «${query}»`, search.data);
    ok(`Объявление найдено поиском по артикулу без дефиса («${query}»)`);

    // 8. Контакты продавца: гость и вошедший пользователь
    const guestCard = await call('GET', `/api/listings/${id}`);
    const buyerCard = await call('GET', `/api/listings/${id}`, { token: buyerToken });
    check(guestCard.status === 200 && guestCard.data.seller.phone === null, 'Гость видит телефон продавца', guestCard.data.seller);
    check(buyerCard.status === 200 && buyerCard.data.seller.phone === sellerPhone, 'Вошедший пользователь не видит телефон продавца', buyerCard.data.seller);
    ok('Телефон продавца скрыт от гостя и виден вошедшему пользователю');

    // 9. Разграничение прав
    const asBuyer = await call('POST', '/api/listings', { token: buyerToken, body: {} });
    check(asBuyer.status === 403, 'Покупатель смог обратиться к функции продавца (ожидался код 403)', asBuyer);
    const asGuest = await call('POST', '/api/listings', { body: {} });
    check(asGuest.status === 401, 'Запрос без токена не отклонён (ожидался код 401)', asGuest);
    ok('Функции продавца недоступны покупателю (403) и гостю (401)');

    // 10. Изменение цены
    const patch = await call('PATCH', `/api/listings/${id}`, { token: sellerToken, body: { price: 1700 } });
    check(patch.status === 200, 'Не удалось изменить цену', patch);
    const after = await call('GET', `/api/listings/${id}`);
    check(after.data.price === 1700, 'Цена в карточке не изменилась', after.data);
    ok('Цена объявления изменена: 1500 -> 1700');

    // 11. Чужое объявление изменить нельзя
    const foreign = await call('PATCH', `/api/listings/${id}`, { token: buyerToken, body: { price: 1 } });
    check(foreign.status === 404, 'Чужое объявление удалось изменить (ожидался код 404)', foreign);
    ok('Изменение чужого объявления отклонено (404)');

    // 12. Снятие с публикации
    const close = await call('PATCH', `/api/listings/${id}`, { token: sellerToken, body: { status: 'Продано или закрыто' } });
    check(close.status === 200, 'Не удалось закрыть объявление', close);
    const hidden = await call('GET', `/api/listings/${id}`);
    const ownerAfter = await call('GET', `/api/listings/${id}`, { token: sellerToken });
    check(hidden.status === 404, 'Закрытое объявление всё ещё видно гостю', hidden);
    check(ownerAfter.status === 200 && ownerAfter.data.status === 'Продано или закрыто', 'Владелец не видит закрытое объявление', ownerAfter);
    ok('Закрытое объявление скрыто от гостей и доступно владельцу');
  }

  console.log(`\n=== Все ${step} этапов сквозного сценария пройдены успешно за ${Date.now() - started} мс ===`);
  console.log(`Тестовые данные остались в базе (продавец ${sellerPhone}, покупатель ${buyerPhone}, артикул ${article}).`);
})().catch((err) => {
  console.error('Непредвиденная ошибка:', err);
  process.exit(1);
});
