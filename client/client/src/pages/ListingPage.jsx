import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth-context.js'
import { useCart } from '../cart-context.js'
import { STATE_BADGE, STATUS_BADGE, formatDate, formatPrice } from '../format'

// Блок «В корзину» и «Написать продавцу» (не показывается владельцу и администратору)
function BuyBox({ data }) {
  const { user, isAdmin } = useAuth()
  const { add } = useCart()
  const navigate = useNavigate()
  const [qty, setQty] = useState(1)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  if (data.is_owner || isAdmin || data.status !== 'Опубликовано') return null

  const inStock = data.count > 0

  const addToCart = () => {
    add({ id_listing: data.id_listing, name: data.part.name, price: data.price, max: data.count }, qty)
    setMessage('Добавлено в корзину')
  }

  const writeToSeller = async () => {
    if (!user) {
      navigate('/login')
      return
    }
    setError('')
    try {
      const { id_chat } = await api('/api/chats', { method: 'POST', body: { id_listing: data.id_listing } })
      navigate(`/chats/${id_chat}`)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="buy-box">
      {inStock && (
        <label className="buy-qty">
          Количество
          <input
            type="number" min="1" max={data.count} value={qty}
            onChange={(e) => setQty(Math.max(1, Math.min(Number(e.target.value) || 1, data.count)))}
          />
        </label>
      )}
      <div className="buy-actions">
        <button className="btn btn-primary" disabled={!inStock} onClick={addToCart}>В корзину</button>
        <button className="btn" onClick={writeToSeller}>Написать продавцу</button>
      </div>
      {message && <p className="in-stock">{message}. <Link to="/cart">Перейти в корзину</Link></p>}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

function ListingView({ id }) {
  const [result, setResult] = useState({ data: null, error: '' })
  const [active, setActive] = useState(0)

  useEffect(() => {
    let cancelled = false
    api(`/api/listings/${id}`)
      .then((data) => {
        if (!cancelled) setResult({ data, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setResult({ data: null, error: err.message })
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const { data, error } = result
  if (error) return <p className="notice">{error}</p>
  if (!data) return <p className="muted">Загрузка...</p>

  const photo = data.photos[active]

  return (
    <div className="detail">
      <p><Link to="/">← К каталогу</Link></p>

      <div className="detail-top">
        {/* Фотографии */}
        <div className="gallery">
          <div className="gallery-main card-photo">
            <span>Нет фото</span>
            {photo && (
              <img
                key={photo.id_photo}
                src={photo.url_link}
                alt={data.part.name}
                onError={(e) => { e.currentTarget.style.display = 'none' }}
              />
            )}
          </div>
          {data.photos.length > 1 && (
            <div className="thumbs">
              {data.photos.map((p, index) => (
                <button
                  key={p.id_photo}
                  type="button"
                  className={index === active ? 'thumb active' : 'thumb'}
                  onClick={() => setActive(index)}
                >
                  <img src={p.url_link} alt="" onError={(e) => { e.currentTarget.style.display = 'none' }} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Основная информация */}
        <div className="detail-info">
          <h1>{data.part.name}</h1>
          <div className="tags">
            <span className={`badge ${STATE_BADGE[data.state] || ''}`}>{data.state}</span>
            <span className="badge">{data.part.type_name}</span>
            {(data.is_owner || data.is_admin) && (
              <span className={`badge ${STATUS_BADGE[data.status] || ''}`}>{data.status}</span>
            )}
          </div>

          <div className="detail-price">{formatPrice(data.price)}</div>
          <p className={data.count > 0 ? 'in-stock' : 'out-of-stock'}>
            {data.count > 0 ? `В наличии: ${data.count} шт.` : 'Нет в наличии'}
          </p>

          <BuyBox data={data} />

          <table className="specs">
            <tbody>
              <tr><th>Артикул</th><td>{data.part.article}</td></tr>
              <tr><th>Тип запчасти</th><td>{data.part.type_name}</td></tr>
              <tr><th>Состояние</th><td>{data.state}</td></tr>
              <tr><th>Год выпуска</th><td>{data.year}</td></tr>
              <tr>
                <th>Производитель</th>
                <td>
                  {data.manufacturers.length
                    ? data.manufacturers.map((m) => `${m.name} (${m.country})`).join(', ')
                    : '—'}
                </td>
              </tr>
              <tr><th>Опубликовано</th><td>{formatDate(data.date)}</td></tr>
            </tbody>
          </table>

          {/* Продавец */}
          <div className="seller-box">
            <h3>Продавец</h3>
            <p><strong>{data.seller.name}</strong></p>
            <p className="muted">{data.seller.type}</p>
            {data.seller.phone ? (
              <p>Телефон: <a href={`tel:${data.seller.phone}`}>{data.seller.phone}</a></p>
            ) : (
              <p className="muted"><Link to="/login">Войдите</Link>, чтобы увидеть контакты продавца.</p>
            )}
            {data.is_owner && <p><Link to="/my/listings">Управлять объявлением</Link></p>}
          </div>
        </div>
      </div>

      <section className="block">
        <h2>Описание объявления</h2>
        <p className="pre">{data.description}</p>
      </section>

      <section className="block">
        <h2>О запчасти</h2>
        <p className="pre">{data.part.description}</p>
      </section>

      {data.cars.length > 0 && (
        <section className="block">
          <h2>Подходит к автомобилям</h2>
          <ul className="plain">
            {data.cars.map((c) => (
              <li key={c.id_car}>{c.brand} {c.model}, поколение {c.generation}, {c.year} г.</li>
            ))}
          </ul>
        </section>
      )}

      {data.analogues.length > 0 && (
        <section className="block">
          <h2>Аналоги</h2>
          <ul className="plain">
            {data.analogues.map((a) => (
              <li key={a.id_part}>
                {a.name} <span className="muted">({a.article}, {String(a.relation_type).replace('_', ' ')})</span>{' — '}
                {a.best_listing ? (
                  <Link to={`/listings/${a.best_listing}`}>от {formatPrice(a.best_price)}</Link>
                ) : (
                  <span className="muted">нет в продаже</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.offers.length > 0 && (
        <section className="block">
          <h2>Другие предложения по этой запчасти</h2>
          <ul className="plain">
            {data.offers.map((o) => (
              <li key={o.id_listing}>
                <Link to={`/listings/${o.id_listing}`}>{formatPrice(o.price)}</Link>
                {' '}· {o.state} · {o.seller_name} · {o.count > 0 ? `${o.count} шт.` : 'нет в наличии'}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

// key={id} пересоздаёт страницу при переходе на другое объявление,
// поэтому выбранное фото и загрузка сбрасываются сами
export default function ListingPage() {
  const { id } = useParams()
  return <ListingView key={id} id={id} />
}
