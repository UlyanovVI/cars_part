const priceFormatter = new Intl.NumberFormat('ru-RU')

export function formatPrice(value) {
  return `${priceFormatter.format(Number(value))} ₽`
}

// '2026-11-05' -> '05.11.2026'
export function formatDate(iso) {
  if (!iso) return ''
  const [year, month, day] = String(iso).split('-')
  return `${day}.${month}.${year}`
}

export const STATES = ['Новое', 'б/у', 'Неисправно']
export const SELLER_TYPES = ['Частный продавец', 'Оптовый продавец']

// Цвета плашек
export const STATE_BADGE = {
  'Новое': 'badge-green',
  'б/у': 'badge-blue',
  'Неисправно': 'badge-red',
}

export const STATUS_BADGE = {
  'Опубликовано': 'badge-green',
  'Модерация': 'badge-yellow',
  'Продано или закрыто': 'badge-gray',
  'Заблокировано': 'badge-red',
}

export const ORDER_STATUS_BADGE = {
  'Создан': 'badge-yellow',
  'Оплачен': 'badge-blue',
  'Отправлен в доставку': 'badge-green',
}

// Следующий статус заказа, который продавец может выставить сам
export const NEXT_ORDER_STATUS = {
  'Создан': { status: 'Оплачен', label: 'Отметить оплаченным' },
  'Оплачен': { status: 'Отправлен в доставку', label: 'Отметить отправленным' },
}

export const USER_TYPES = ['Покупатель', 'Частный продавец', 'Оптовый продавец', 'Администратор']
