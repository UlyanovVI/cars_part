import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth-context.js'
import { useApi } from '../useApi'
import { STATUS_BADGE, USER_TYPES, formatDate, formatPrice } from '../format'

const TABS = [
  ['moderation', 'Модерация'],
  ['users', 'Пользователи'],
  ['dictionaries', 'Справочники'],
  ['links', 'Аналоги и совместимость'],
  ['stats', 'Статистика'],
]

// Выполняет запрос и сообщает об ошибке; возвращает true при успехе
async function run(path, options, setError) {
  setError('')
  try {
    await api(path, options)
    return true
  } catch (err) {
    setError(err.message)
    return false
  }
}

// ---------------------------------------------------------------
// Модерация объявлений
// ---------------------------------------------------------------
function ModerationTab() {
  const [version, setVersion] = useState(0)
  const [status, setStatus] = useState('Модерация')
  const [error, setError] = useState('')
  const { data, error: loadError } = useApi(
    `/api/admin/listings?status=${encodeURIComponent(status)}`,
    version,
  )

  const setListingStatus = async (id, next) => {
    if (await run(`/api/admin/listings/${id}`, { method: 'PATCH', body: { status: next } }, setError)) {
      setVersion((v) => v + 1)
    }
  }

  return (
    <div>
      <label className="inline-label">
        Показать объявления со статусом
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {['Модерация', 'Опубликовано', 'Заблокировано', 'Продано или закрыто'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>

      {(error || loadError) && <p className="error">{error || loadError}</p>}
      {!data && !loadError && <p className="muted">Загрузка...</p>}
      {data && data.length === 0 && <p className="notice">Объявлений с таким статусом нет.</p>}

      {data && data.map((l) => (
        <div key={l.id_listing} className="my-row">
          <div className="card-photo my-photo">
            <span>Нет фото</span>
            {l.photo && <img src={l.photo} alt="" onError={(e) => { e.currentTarget.style.display = 'none' }} />}
          </div>
          <div className="my-info">
            <Link to={`/listings/${l.id_listing}`}><strong>{l.part_name}</strong></Link>
            <div className="muted">
              Артикул {l.article} · {l.state} · {formatPrice(l.price)} · {l.count} шт. · {l.year} г. · {formatDate(l.date)}
            </div>
            <div className="muted">Продавец: {l.seller_name}, {l.seller_phone}</div>
            <p className="pre">{l.description}</p>
            <span className={`badge ${STATUS_BADGE[l.status] || ''}`}>{l.status}</span>
          </div>
          <div className="my-edit">
            {l.status !== 'Опубликовано' && (
              <button className="btn btn-primary" onClick={() => setListingStatus(l.id_listing, 'Опубликовано')}>
                Одобрить
              </button>
            )}
            {l.status !== 'Заблокировано' && (
              <button className="btn" onClick={() => setListingStatus(l.id_listing, 'Заблокировано')}>
                Отклонить
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------
// Пользователи: блокировка и смена роли
// ---------------------------------------------------------------
function UsersTab() {
  const { user: me } = useAuth()
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const { data, error: loadError } = useApi(
    `/api/admin/users?q=${encodeURIComponent(search)}`,
    version,
  )

  const patch = async (id, body) => {
    if (await run(`/api/admin/users/${id}`, { method: 'PATCH', body }, setError)) {
      setVersion((v) => v + 1)
    }
  }

  return (
    <div>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault()
          setSearch(query.trim())
        }}
      >
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Фамилия, имя, телефон, компания" />
        <button className="btn btn-primary">Найти</button>
      </form>

      {(error || loadError) && <p className="error">{error || loadError}</p>}
      {!data && !loadError && <p className="muted">Загрузка...</p>}

      {data && (
        <table className="table">
          <thead>
            <tr><th>Пользователь</th><th>Телефон</th><th>Роль</th><th>Статус</th><th /></tr>
          </thead>
          <tbody>
            {data.map((u) => {
              const self = String(u.id_user) === String(me.id_user)
              return (
                <tr key={u.id_user}>
                  <td>{u.last_name} {u.first_name}{u.name_company ? ` (${u.name_company})` : ''}</td>
                  <td>{u.phone}</td>
                  <td>
                    <select
                      value={u.type} disabled={self}
                      onChange={(e) => patch(u.id_user, { type: e.target.value })}
                    >
                      {USER_TYPES.map((t) => <option key={t}>{t}</option>)}
                    </select>
                  </td>
                  <td>
                    <span className={`badge ${u.is_blocked ? 'badge-red' : 'badge-green'}`}>
                      {u.is_blocked ? 'Заблокирован' : 'Активен'}
                    </span>
                  </td>
                  <td>
                    <button className="btn" disabled={self} onClick={() => patch(u.id_user, { is_blocked: !u.is_blocked })}>
                      {u.is_blocked ? 'Разблокировать' : 'Заблокировать'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ---------------------------------------------------------------
// Справочники: типы запчастей, производители, автомобили
// ---------------------------------------------------------------
function DictSection({ title, path, items, fields, idKey, label, onChanged }) {
  const [form, setForm] = useState({})
  const [error, setError] = useState('')

  const add = async (e) => {
    e.preventDefault()
    if (await run(`/api/admin/${path}`, { method: 'POST', body: form }, setError)) {
      setForm({})
      onChanged()
    }
  }

  const remove = async (id) => {
    if (await run(`/api/admin/${path}/${id}`, { method: 'DELETE' }, setError)) onChanged()
  }

  return (
    <section className="block">
      <h2>{title}</h2>
      <form className="dict-form" onSubmit={add}>
        {fields.map(([key, placeholder, type]) => (
          <input
            key={key} type={type || 'text'} placeholder={placeholder} required
            value={form[key] ?? ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })}
          />
        ))}
        <button className="btn btn-primary">Добавить</button>
      </form>
      {error && <p className="error">{error}</p>}
      <ul className="plain dict-list">
        {items.map((item) => (
          <li key={item[idKey]}>
            {label(item)}{' '}
            <button className="link" onClick={() => remove(item[idKey])}>удалить</button>
          </li>
        ))}
        {items.length === 0 && <li className="muted">Пусто</li>}
      </ul>
    </section>
  )
}

function DictionariesTab() {
  const [version, setVersion] = useState(0)
  const [carQuery, setCarQuery] = useState('')
  const filters = useApi('/api/filters', version)
  const cars = useApi(`/api/cars?q=${encodeURIComponent(carQuery)}`, version)
  const reload = () => setVersion((v) => v + 1)

  return (
    <div>
      {filters.error && <p className="error">{filters.error}</p>}
      {filters.data && (
        <>
          <DictSection
            title="Типы запчастей" path="types" idKey="id_type" onChanged={reload}
            items={filters.data.types} fields={[['name', 'Название типа']]}
            label={(t) => t.name}
          />
          <DictSection
            title="Производители" path="manufacturers" idKey="id_manufacturer" onChanged={reload}
            items={filters.data.manufacturers} fields={[['name', 'Название'], ['country', 'Страна']]}
            label={(m) => `${m.name} (${m.country})`}
          />
        </>
      )}
      <input
        className="dict-search" value={carQuery} placeholder="Фильтр автомобилей: марка, модель, VIN"
        onChange={(e) => setCarQuery(e.target.value)}
      />
      {cars.data && (
        <DictSection
          title="Автомобили (показано не более 30)" path="cars" idKey="id_car" onChanged={reload}
          items={cars.data}
          fields={[
            ['vin', 'VIN (унифицированная часть)'], ['brand', 'Марка'], ['model', 'Модель'],
            ['generation', 'Поколение', 'number'], ['year', 'Год выпуска', 'number'],
          ]}
          label={(c) => `${c.brand} ${c.model}, поколение ${c.generation}, ${c.year} г., VIN ${c.vin}`}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------
// Аналоги и совместимость запчасти с автомобилями
// ---------------------------------------------------------------
function Picker({ placeholder, path, onPick, label }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [error, setError] = useState('')

  const find = async (e) => {
    e.preventDefault()
    setError('')
    try {
      setResults(await api(`${path}?q=${encodeURIComponent(query.trim())}`))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div>
      <form className="searchbar" onSubmit={find}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} />
        <button className="btn">Найти</button>
      </form>
      {error && <p className="error">{error}</p>}
      {results && results.length === 0 && <p className="muted">Ничего не найдено.</p>}
      {results && (
        <ul className="plain dict-list">
          {results.map((r) => (
            <li key={r.id_part ?? r.id_car}>
              {label(r)}{' '}
              <button
                className="link"
                onClick={() => {
                  onPick(r)
                  setResults(null)
                  setQuery('')
                }}
              >
                выбрать
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function LinksTab() {
  const [part, setPart] = useState(null)
  const [version, setVersion] = useState(0)
  const [relation, setRelation] = useState('')
  const [error, setError] = useState('')
  const types = useApi('/api/admin/relation-types')
  const links = useApi(part ? `/api/admin/parts/${part.id_part}/links` : '', version)
  const reload = () => setVersion((v) => v + 1)
  const relationValue = relation || (types.data && types.data[0]) || ''

  return (
    <div>
      <h2>1. Выберите запчасть</h2>
      <Picker
        placeholder="Название или артикул" path="/api/parts"
        onPick={setPart} label={(p) => `${p.name} (${p.article})`}
      />
      {error && <p className="error">{error}</p>}

      {part && (
        <>
          <h2 className="block-title">{part.name} <span className="muted">({part.article})</span></h2>
          {links.error && <p className="error">{links.error}</p>}

          {links.data && (
            <>
              <section className="block">
                <h2>Аналоги</h2>
                <ul className="plain dict-list">
                  {links.data.analogues.map((a) => (
                    <li key={a.id_analogue}>
                      {a.name} ({a.article}) · {String(a.relation_type).replace('_', ' ')}{' '}
                      <button
                        className="link"
                        onClick={async () => {
                          if (await run(`/api/admin/analogues/${a.id_analogue}`, { method: 'DELETE' }, setError)) reload()
                        }}
                      >
                        удалить
                      </button>
                    </li>
                  ))}
                  {links.data.analogues.length === 0 && <li className="muted">Аналогов нет</li>}
                </ul>

                <label className="inline-label">
                  Тип связи для нового аналога
                  <select value={relationValue} onChange={(e) => setRelation(e.target.value)}>
                    {(types.data || []).map((t) => <option key={t} value={t}>{String(t).replace('_', ' ')}</option>)}
                  </select>
                </label>
                <Picker
                  placeholder="Найти аналог: название или артикул" path="/api/parts"
                  label={(p) => `${p.name} (${p.article})`}
                  onPick={async (other) => {
                    const ok = await run(
                      '/api/admin/analogues',
                      {
                        method: 'POST',
                        body: { id_part_1: part.id_part, id_part_2: other.id_part, relation_type: relationValue },
                      },
                      setError,
                    )
                    if (ok) reload()
                  }}
                />
              </section>

              <section className="block">
                <h2>Подходит к автомобилям</h2>
                <ul className="plain dict-list">
                  {links.data.cars.map((c) => (
                    <li key={c.id_part_car}>
                      {c.brand} {c.model}, поколение {c.generation}, {c.year} г.{' '}
                      <button
                        className="link"
                        onClick={async () => {
                          if (await run(`/api/admin/part-cars/${c.id_part_car}`, { method: 'DELETE' }, setError)) reload()
                        }}
                      >
                        удалить
                      </button>
                    </li>
                  ))}
                  {links.data.cars.length === 0 && <li className="muted">Автомобили не указаны</li>}
                </ul>
                <Picker
                  placeholder="Найти автомобиль: марка, модель, VIN" path="/api/cars"
                  label={(c) => `${c.brand} ${c.model}, ${c.year} г.`}
                  onPick={async (car) => {
                    const ok = await run(
                      '/api/admin/part-cars',
                      { method: 'POST', body: { id_part: part.id_part, id_car: car.id_car } },
                      setError,
                    )
                    if (ok) reload()
                  }}
                />
              </section>
            </>
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------
// Статистика
// ---------------------------------------------------------------
function StatsTab() {
  const { data, error } = useApi('/api/admin/stats')
  if (error) return <p className="error">{error}</p>
  if (!data) return <p className="muted">Загрузка...</p>

  return (
    <div className="stats-grid">
      <section className="block">
        <h2>Пользователи</h2>
        <ul className="plain">{data.users.map((r) => <li key={r.key}>{r.key}: {r.n}</li>)}</ul>
      </section>
      <section className="block">
        <h2>Объявления</h2>
        <ul className="plain">{data.listings.map((r) => <li key={r.key}>{r.key}: {r.n}</li>)}</ul>
      </section>
      <section className="block">
        <h2>Заказы</h2>
        <ul className="plain">
          {data.orders.map((r) => <li key={r.key}>{r.key}: {r.n} на {formatPrice(r.sum)}</li>)}
        </ul>
      </section>
    </div>
  )
}

export default function AdminPage() {
  const [tab, setTab] = useState('moderation')

  return (
    <div>
      <h1>Админ-панель</h1>
      <div className="tabs">
        {TABS.map(([key, title]) => (
          <button key={key} className={key === tab ? 'tab active' : 'tab'} onClick={() => setTab(key)}>
            {title}
          </button>
        ))}
      </div>
      {tab === 'moderation' && <ModerationTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'dictionaries' && <DictionariesTab />}
      {tab === 'links' && <LinksTab />}
      {tab === 'stats' && <StatsTab />}
    </div>
  )
}
