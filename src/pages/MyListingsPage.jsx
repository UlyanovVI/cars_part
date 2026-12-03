import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { STATUS_BADGE, formatDate, formatPrice } from '../format'

function Row({ item, onChanged }) {
  const [price, setPrice] = useState(String(item.price))
  const [count, setCount] = useState(String(item.count))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const dirty = Number(price) !== item.price || Number(count) !== item.count
  const isOpen = item.status === 'Опубликовано'
  const canToggle = isOpen || item.status === 'Продано или закрыто'

  const patch = async (body) => {
    setBusy(true)
    setError('')
    try {
      await api(`/api/listings/${item.id_listing}`, { method: 'PATCH', body })
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="my-row">
      <div className="card-photo my-photo">
        <span>Нет фото</span>
        {item.photo && (
          <img src={item.photo} alt="" onError={(e) => { e.currentTarget.style.display = 'none' }} />
        )}
      </div>

      <div className="my-info">
        <Link to={`/listings/${item.id_listing}`}><strong>{item.part_name}</strong></Link>
        <div className="muted">Артикул {item.article} · {item.state} · {formatDate(item.date)}</div>
        <div className="tags">
          <span className={`badge ${STATUS_BADGE[item.status] || ''}`}>{item.status}</span>
          <span className="badge">{formatPrice(item.price)}</span>
        </div>
      </div>

      <div className="my-edit">
        <label>
          Цена
          <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label>
          Кол-во
          <input type="number" min="0" value={count} onChange={(e) => setCount(e.target.value)} />
        </label>
        <button
          className="btn btn-primary" disabled={!dirty || busy}
          onClick={() => patch({ price: Number(price), count: Number(count) })}
        >
          Сохранить
        </button>
        {canToggle && (
          <button
            className="btn" disabled={busy}
            onClick={() => patch({ status: isOpen ? 'Продано или закрыто' : 'Опубликовано' })}
          >
            {isOpen ? 'Закрыть' : 'Опубликовать снова'}
          </button>
        )}
        {error && <span className="error">{error}</span>}
      </div>
    </div>
  )
}

export default function MyListingsPage() {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState({ data: null, error: '' })

  useEffect(() => {
    let cancelled = false
    api('/api/my/listings')
      .then((data) => {
        if (!cancelled) setResult({ data, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setResult({ data: null, error: err.message })
      })
    return () => {
      cancelled = true
    }
  }, [version])

  const { data, error } = result

  return (
    <div>
      <div className="results-head">
        <h1>Мои объявления</h1>
        <Link to="/listings/new" className="btn btn-primary">Подать объявление</Link>
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Загрузка...</p>}
      {data && data.length === 0 && <p className="notice">У вас пока нет объявлений.</p>}

      {data && data.map((item) => (
        <Row key={item.id_listing} item={item} onChanged={() => setVersion((v) => v + 1)} />
      ))}
    </div>
  )
}
