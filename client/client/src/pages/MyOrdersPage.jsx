import { Link } from 'react-router-dom'
import { useApi } from '../useApi'
import { ORDER_STATUS_BADGE, formatPrice } from '../format'

export default function MyOrdersPage() {
  const { data, error } = useApi('/api/my/orders')

  return (
    <div>
      <h1>Мои заказы</h1>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Загрузка...</p>}
      {data && data.length === 0 && (
        <p className="notice">Заказов пока нет. <Link to="/">Перейти в каталог</Link></p>
      )}

      {data && data.map((o) => (
        <div key={o.id_order} className="order-card">
          <div className="results-head">
            <strong>Заказ № {o.id_order}</strong>
            <span className={`badge ${ORDER_STATUS_BADGE[o.status] || ''}`}>{o.status}</span>
          </div>
          <div className="muted">
            {o.created} · продавец: {o.seller_name} · доставка: {o.address}
          </div>
          {o.departure_date && <div className="muted">Отправлен: {o.departure_date}</div>}
          <ul className="plain order-items">
            {o.items.map((it) => (
              <li key={it.id_listing}>
                <Link to={`/listings/${it.id_listing}`}>{it.name}</Link>{' '}
                <span className="muted">({it.article})</span> × {it.count}
              </li>
            ))}
          </ul>
          <div>Сумма: <strong>{formatPrice(o.summary)}</strong></div>
        </div>
      ))}
    </div>
  )
}
