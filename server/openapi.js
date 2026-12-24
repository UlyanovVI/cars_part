// Описание REST API в формате OpenAPI 3.0 (для Swagger UI по адресу /api-docs)
const jsonBody = (schema, example) => ({
  required: true,
  content: { 'application/json': { schema, ...(example ? { example } : {}) } },
});
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const response = (description, schema) => ({
  description,
  ...(schema ? { content: { 'application/json': { schema } } } : {}),
});
const errors = {
  400: response('Некорректные данные', ref('Error')),
  401: response('Требуется вход в систему', ref('Error')),
  403: response('Недостаточно прав', ref('Error')),
  404: response('Не найдено', ref('Error')),
  409: response('Конфликт данных', ref('Error')),
};
const pick = (...codes) => Object.fromEntries(codes.map((c) => [c, errors[c]]));
const auth = [{ bearerAuth: [] }];
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer' }, description: 'Код объявления' };

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'ИС «АвтоЗапчасти» – спецификация REST API',
    version: '1.0.0',
    description: 'Документация и интерактивное тестирование программных интерфейсов информационной системы магазина компонентов для ретро-автомобилей.',
  },
  servers: [{ url: '/api', description: 'Текущий сервер' }],
  tags: [
    { name: 'Система' }, { name: 'Аутентификация' }, { name: 'Каталог' },
    { name: 'Запчасти' }, { name: 'Объявления продавца' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['Система'], summary: 'Проверка доступности сервера и соединения с PostgreSQL',
        responses: { 200: response('Сервер и база данных работают'), 500: response('Нет связи с базой данных') },
      },
    },
    '/register': {
      post: {
        tags: ['Аутентификация'], summary: 'Регистрация нового пользователя',
        requestBody: jsonBody(ref('RegisterRequest'), {
          type: 'Покупатель', last_name: 'Иванов', first_name: 'Иван', patronymic: 'Петрович',
          phone: '+79001234567', password: 'Password123', address: 'г. Калуга',
        }),
        responses: { 201: response('Пользователь зарегистрирован', ref('User')), ...pick(400, 409) },
      },
    },
    '/login': {
      post: {
        tags: ['Аутентификация'], summary: 'Вход по номеру телефона и паролю, выдача токена JWT',
        requestBody: jsonBody(ref('LoginRequest'), { phone: '+79001234567', password: 'Password123' }),
        responses: { 200: response('Токен и данные пользователя', ref('LoginResponse')), ...pick(400, 401) },
      },
    },
    '/me': {
      get: {
        tags: ['Аутентификация'], summary: 'Данные текущего пользователя', security: auth,
        responses: { 200: response('Пользователь', ref('User')), ...pick(401) },
      },
    },
    '/filters': {
      get: {
        tags: ['Каталог'], summary: 'Значения для фильтров: типы, производители, автомобили, границы цены',
        responses: { 200: response('Справочники фильтров') },
      },
    },
    '/listings': {
      get: {
        tags: ['Каталог'], summary: 'Поиск и фильтрация опубликованных объявлений',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Поисковая строка (название, артикул, производитель, марка и модель авто)' },
          { name: 'type', in: 'query', schema: { type: 'string' }, description: 'Коды типов запчастей через запятую' },
          { name: 'manufacturer', in: 'query', schema: { type: 'string' }, description: 'Коды производителей через запятую' },
          { name: 'state', in: 'query', schema: { type: 'string' }, description: 'Состояние: Новое, б/у, Неисправно (через запятую)' },
          { name: 'seller_type', in: 'query', schema: { type: 'string' }, description: 'Тип продавца через запятую' },
          { name: 'price_min', in: 'query', schema: { type: 'integer' } },
          { name: 'price_max', in: 'query', schema: { type: 'integer' } },
          { name: 'year_min', in: 'query', schema: { type: 'integer' } },
          { name: 'year_max', in: 'query', schema: { type: 'integer' } },
          { name: 'in_stock', in: 'query', schema: { type: 'string', enum: ['1'] }, description: 'Только в наличии' },
          { name: 'brand', in: 'query', schema: { type: 'string' }, description: 'Марка автомобиля, к которому подходит запчасть' },
          { name: 'model', in: 'query', schema: { type: 'string' }, description: 'Модель автомобиля' },
          { name: 'car_year', in: 'query', schema: { type: 'integer' }, description: 'Год автомобиля' },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['date_desc', 'price_asc', 'price_desc', 'year_desc'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 12, maximum: 48 } },
        ],
        responses: { 200: response('Страница каталога: items, total, page, pages') },
      },
      post: {
        tags: ['Объявления продавца'], summary: 'Создание объявления (только продавцы)', security: auth,
        requestBody: jsonBody(ref('ListingCreate'), {
          id_part: 1, state: 'Новое', price: 1500, count: 3, year: 2020,
          description: 'Описание объявления', photos: ['https://example.com/photo.jpg'],
        }),
        responses: { 201: response('Объявление создано'), ...pick(400, 401, 403) },
      },
    },
    '/listings/{id}': {
      get: {
        tags: ['Каталог'], summary: 'Карточка объявления (контакты продавца видны только вошедшим пользователям)',
        parameters: [idParam],
        responses: { 200: response('Карточка объявления'), ...pick(404) },
      },
      patch: {
        tags: ['Объявления продавца'], summary: 'Изменение своего объявления: цена, количество, состояние, описание, закрытие и публикация',
        security: auth, parameters: [idParam],
        requestBody: jsonBody(ref('ListingPatch'), { price: 1700, status: 'Продано или закрыто' }),
        responses: { 200: response('Объявление изменено'), ...pick(400, 401, 403, 404) },
      },
    },
    '/my/listings': {
      get: {
        tags: ['Объявления продавца'], summary: 'Все объявления текущего продавца в любых статусах', security: auth,
        responses: { 200: response('Список объявлений'), ...pick(401) },
      },
    },
    '/parts': {
      get: {
        tags: ['Запчасти'], summary: 'Поиск по каталогу запчастей',
        parameters: [{ name: 'q', in: 'query', schema: { type: 'string' }, description: 'Название или артикул' }],
        responses: { 200: response('Список запчастей (до 20)') },
      },
      post: {
        tags: ['Запчасти'], summary: 'Добавление запчасти в каталог (только продавцы)', security: auth,
        requestBody: jsonBody(ref('PartCreate'), {
          id_type: 1, article: 'A-123', name: 'Масляный фильтр', description: 'Описание запчасти', manufacturers: [1],
        }),
        responses: { 201: response('Запчасть добавлена'), ...pick(400, 401, 403, 409) },
      },
    },
  },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' } } },
      RegisterRequest: {
        type: 'object',
        required: ['type', 'last_name', 'first_name', 'phone', 'password'],
        properties: {
          type: { type: 'string', enum: ['Покупатель', 'Частный продавец', 'Оптовый продавец'] },
          last_name: { type: 'string', maxLength: 30 }, first_name: { type: 'string', maxLength: 30 },
          patronymic: { type: 'string', maxLength: 30 }, phone: { type: 'string' },
          password: { type: 'string', minLength: 8 }, address: { type: 'string', maxLength: 50 },
          name_company: { type: 'string', maxLength: 50, description: 'Обязательно для оптового продавца' },
        },
      },
      LoginRequest: {
        type: 'object', required: ['phone', 'password'],
        properties: { phone: { type: 'string' }, password: { type: 'string' } },
      },
      User: {
        type: 'object',
        properties: {
          id_user: { type: 'string' }, type: { type: 'string' }, first_name: { type: 'string' },
          last_name: { type: 'string' }, patronymic: { type: 'string', nullable: true },
          phone: { type: 'string' }, address: { type: 'string', nullable: true },
          name_company: { type: 'string', nullable: true },
        },
      },
      LoginResponse: { type: 'object', properties: { token: { type: 'string' }, user: ref('User') } },
      ListingCreate: {
        type: 'object', required: ['id_part', 'state', 'price', 'count', 'year', 'description'],
        properties: {
          id_part: { type: 'integer' }, state: { type: 'string', enum: ['Новое', 'б/у', 'Неисправно'] },
          price: { type: 'integer', minimum: 0 }, count: { type: 'integer', minimum: 0 },
          year: { type: 'integer', minimum: 1901 }, description: { type: 'string', maxLength: 2000 },
          photos: { type: 'array', maxItems: 8, items: { type: 'string', format: 'uri' } },
        },
      },
      ListingPatch: {
        type: 'object',
        properties: {
          price: { type: 'integer', minimum: 0 }, count: { type: 'integer', minimum: 0 },
          state: { type: 'string', enum: ['Новое', 'б/у', 'Неисправно'] }, description: { type: 'string' },
          status: { type: 'string', enum: ['Опубликовано', 'Продано или закрыто'] },
        },
      },
      PartCreate: {
        type: 'object', required: ['id_type', 'article', 'name', 'description'],
        properties: {
          id_type: { type: 'integer' }, article: { type: 'string', maxLength: 80 },
          name: { type: 'string', maxLength: 100 }, description: { type: 'string' },
          manufacturers: { type: 'array', items: { type: 'integer' } },
        },
      },
    },
  },
};
