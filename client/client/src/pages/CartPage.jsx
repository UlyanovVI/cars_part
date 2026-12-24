import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth-context.js'
import { useCart } from '../cart-context.js'
import { formatPrice } from '../format'

export default function CartPage() {
  const { user } = useAuth()
  const { items, setQty, remove, clear, total } = useCart()
  const navigate = useNavigate()
  const [address, setAddress] = useState(user?.address || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (items.length === 0) {
    return (
      <div>
        <h1>Корзина</h1>
        <p className="notice">Корзина пуста. <Link to="/">Перейти в каталог</Link></p>
      </div>
    )
  }

  const checkout = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await api('/api/orders', {
        method: 'POST',
        body: {
          address: address.trim(),
          items: items.map((x) => ({ id_listing: x.id_listing, count: x.qty })),
        },
      })
      clear()
      navigate('/my/orders')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h1>Корзина</h1>

      {items.map((x) => (
        <div key={x.id_listing} className="cart-row">
          <div className="cart-info">
            <Link to={`/listings/${x.id_listing}`}><strong>{x.name}</strong></Link>
            <div className="muted">{formatPrice(x.price)} за шт.</div>
          </div>
          <label className="cart-qty">
            Кол-во
            <input
              type="number" min="1" max={x.max} value={x.qty}
              onChange={(e) => setQty(x.id_listing, Number(e.target.value) || 1)}
            />
          </label>
          <div className="cart-sum">{formatPrice(x.price * x.qty)}</div>
          <button className="btn" onClick={() => remove(x.id_listing)}>Убрать</button>
        </div>
      ))}

      <div className="cart-total">Итого: <strong>{formatPrice(total)}</strong></div>

      {user ? (
        <form className="stack narrow" onSubmit={checkout}>
          <label>
            Адрес доставки
            <input
              value={address} maxLength={80} required
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Город, улица, дом, квартира"
            />
          </label>
          <p className="muted">
            Товары разных продавцов будут оформлены отдельными заказами: у каждого продавца своя доставка.
          </p>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy || !address.trim()}>
            {busy ? 'Оформляем...' : 'Оформить заказ'}
          </button>
        </form>
      ) : (
        <p className="notice"><Link to="/login">Войдите</Link>, чтобы оформить заказ.</p>
      )}
    </div>
  )
}
