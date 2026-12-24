import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'
import { NEXT_ORDER_STATUS, ORDER_STATUS_BADGE, formatPrice } from '../format'

function SaleCard({ order, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const next = NEXT_ORDER_STATUS[order.status]

  const advance = async () => {
    setBusy(true)
    setError('')
    try {
      await api(`/api/orders/${order.id_order}/status`, {
        method: 'PATCH',
        body: { status: next.status },
      })
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="order-card">
      <div className="results-head">
        <strong>Заказ № {order.id_order}</strong>
        <span className={`badge ${ORDER_STATUS_BADGE[order.status] || ''}`}>{order.status}</span>
      </div>
      <div className="muted">{order.created}</div>
      <p>
        Покупатель: <strong>{order.buyer_name}</strong>, тел. {order.buyer_phone}
        <br />
        Адрес доставки: {order.address}
      </p>
      <ul className="plain order-items">
        {order.items.map((it) => (
          <li key={it.id_listing}>
            <Link to={`/listings/${it.id_listing}`}>{it.name}</Link>{' '}
            <span className="muted">({it.article})</span> × {it.count}
          </li>
        ))}
      </ul>
      <div className="results-head">
        <span>Сумма: <strong>{formatPrice(order.summary)}</strong></span>
        {next && (
          <button className="btn btn-primary" disabled={busy} onClick={advance}>
            {next.label}
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

export default function SalesPage() {
  const [version, setVersion] = useState(0)
  const { data, error } = useApi('/api/my/sales', version)

  return (
    <div>
      <h1>Продажи</h1>
      <p className="muted">
        Оплата проходит вне сайта: когда деньги получены, отметьте заказ оплаченным, затем отправленным.
      </p>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Загрузка...</p>}
      {data && data.length === 0 && <p className="notice">Заказов с вашими товарами пока нет.</p>}

      {data && data.map((o) => (
        <SaleCard key={o.id_order} order={o} onChanged={() => setVersion((v) => v + 1)} />
      ))}
    </div>
  )
}
