import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useApi } from '../useApi'

const carTitle = (c) => `${c.brand} ${c.model}, поколение ${c.generation}, ${c.year} г.`

export default function MyCarsPage() {
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  const mine = useApi('/api/my/cars', version)
  const found = useApi(`/api/cars?q=${encodeURIComponent(search)}`)

  const act = async (path, options) => {
    setError('')
    try {
      await api(path, options)
      setVersion((v) => v + 1)
    } catch (err) {
      setError(err.message)
    }
  }

  const myIds = new Set((mine.data || []).map((c) => c.id_car))

  return (
    <div>
      <h1>Мои автомобили</h1>
      <p className="muted">
        Добавьте свои автомобили, и каталог сможет показать только подходящие запчасти.{' '}
        <Link to="/?my_cars=1">Показать запчасти для моих автомобилей</Link>
      </p>

      {error && <p className="error">{error}</p>}
      {!mine.data && !mine.error && <p className="muted">Загрузка...</p>}
      {mine.data && mine.data.length === 0 && <p className="notice">Автомобили пока не добавлены.</p>}
      {mine.data && mine.data.map((c) => (
        <div key={c.id_car} className="cart-row">
          <div className="cart-info">
            <strong>{carTitle(c)}</strong>
            <div className="muted">VIN: {c.vin}</div>
          </div>
          <button className="btn" onClick={() => act(`/api/my/cars/${c.id_car}`, { method: 'DELETE' })}>
            Убрать
          </button>
        </div>
      ))}

      <h2 className="block-title">Добавить автомобиль</h2>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault()
          setSearch(query.trim())
        }}
      >
        <input
          value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Марка, модель или VIN"
        />
        <button className="btn btn-primary">Найти</button>
      </form>

      {found.error && <p className="error">{found.error}</p>}
      {found.data && found.data.length === 0 && <p className="notice">Ничего не найдено.</p>}
      {found.data && found.data.map((c) => (
        <div key={c.id_car} className="cart-row">
          <div className="cart-info">
            <strong>{carTitle(c)}</strong>
            <div className="muted">VIN: {c.vin}</div>
          </div>
          <button
            className="btn btn-primary" disabled={myIds.has(c.id_car)}
            onClick={() => act('/api/my/cars', { method: 'POST', body: { id_car: c.id_car } })}
          >
            {myIds.has(c.id_car) ? 'Добавлен' : 'Добавить'}
          </button>
        </div>
      ))}
    </div>
  )
}
