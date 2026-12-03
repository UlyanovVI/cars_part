import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { STATES } from '../format'

const EMPTY_PART = { id_type: '', article: '', name: '', description: '', manufacturers: [] }

export default function CreateListingPage() {
  const navigate = useNavigate()

  const [options, setOptions] = useState({ types: [], manufacturers: [] })

  // --- шаг 1: выбор запчасти из каталога ---
  const [part, setPart] = useState(null)
  const [search, setSearch] = useState('')
  const [found, setFound] = useState(null)
  const [showNew, setShowNew] = useState(false)
  const [newPart, setNewPart] = useState(EMPTY_PART)
  const [partError, setPartError] = useState('')

  // --- шаг 2: данные объявления ---
  const [form, setForm] = useState({
    state: 'Новое',
    price: '',
    count: '1',
    year: String(new Date().getFullYear()),
    description: '',
    photos: '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api('/api/filters').then(setOptions).catch(() => {})
  }, [])

  const setField = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  const searchParts = async (e) => {
    e.preventDefault()
    setPartError('')
    try {
      setFound(await api(`/api/parts?q=${encodeURIComponent(search)}`))
    } catch (err) {
      setPartError(err.message)
    }
  }

  const toggleManufacturer = (id) =>
    setNewPart((p) => ({
      ...p,
      manufacturers: p.manufacturers.includes(id)
        ? p.manufacturers.filter((m) => m !== id)
        : [...p.manufacturers, id],
    }))

  const createPart = async (e) => {
    e.preventDefault()
    setPartError('')
    try {
      const created = await api('/api/parts', { method: 'POST', body: newPart })
      setPart(created)
      setShowNew(false)
      setNewPart(EMPTY_PART)
    } catch (err) {
      setPartError(err.message)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')

    if (!part) {
      setError('Сначала выберите запчасть')
      return
    }

    const photos = form.photos.split('\n').map((s) => s.trim()).filter(Boolean)

    setSaving(true)
    try {
      const created = await api('/api/listings', {
        method: 'POST',
        body: {
          id_part: part.id_part,
          state: form.state,
          price: Number(form.price),
          count: Number(form.count),
          year: Number(form.year),
          description: form.description,
          photos,
        },
      })
      navigate(`/listings/${created.id_listing}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="narrow">
      <h1>Подать объявление</h1>

      {/* ---------- Шаг 1 ---------- */}
      <section className="block">
        <h2>1. Запчасть</h2>

        {part ? (
          <p>
            Выбрано: <strong>{part.name}</strong> <span className="muted">(артикул {part.article})</span>{' '}
            <button type="button" className="btn" onClick={() => setPart(null)}>Изменить</button>
          </p>
        ) : (
          <>
            <form className="searchbar" onSubmit={searchParts}>
              <input
                value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Название или артикул запчасти"
              />
              <button type="submit" className="btn btn-primary">Найти</button>
            </form>

            {found && found.length === 0 && <p className="muted">В каталоге ничего не найдено.</p>}
            {found && found.length > 0 && (
              <ul className="pick-list">
                {found.map((p) => (
                  <li key={p.id_part}>
                    <button type="button" onClick={() => setPart(p)}>
                      <strong>{p.name}</strong>
                      <span className="muted"> · {p.article} · {p.type_name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <p>
              Нет нужной запчасти?{' '}
              <button type="button" className="link" onClick={() => setShowNew((v) => !v)}>
                {showNew ? 'Скрыть форму' : 'Добавить в каталог'}
              </button>
            </p>

            {showNew && (
              <form className="stack" onSubmit={createPart}>
                <label>
                  Тип запчасти *
                  <select
                    value={newPart.id_type} required
                    onChange={(e) => setNewPart({ ...newPart, id_type: e.target.value })}
                  >
                    <option value="">Выберите тип</option>
                    {options.types.map((t) => <option key={t.id_type} value={t.id_type}>{t.name}</option>)}
                  </select>
                </label>
                <label>
                  Артикул *
                  <input
                    value={newPart.article} maxLength={80} required
                    onChange={(e) => setNewPart({ ...newPart, article: e.target.value })}
                  />
                </label>
                <label>
                  Название *
                  <input
                    value={newPart.name} maxLength={100} required
                    onChange={(e) => setNewPart({ ...newPart, name: e.target.value })}
                  />
                </label>
                <label>
                  Описание запчасти *
                  <textarea
                    rows={3} value={newPart.description} maxLength={2000} required
                    onChange={(e) => setNewPart({ ...newPart, description: e.target.value })}
                  />
                </label>
                <fieldset>
                  <legend>Производитель</legend>
                  {options.manufacturers.map((m) => (
                    <label key={m.id_manufacturer} className="check">
                      <input
                        type="checkbox"
                        checked={newPart.manufacturers.includes(String(m.id_manufacturer))}
                        onChange={() => toggleManufacturer(String(m.id_manufacturer))}
                      />
                      {m.name}
                    </label>
                  ))}
                </fieldset>
                <button type="submit" className="btn btn-primary">Добавить запчасть</button>
              </form>
            )}

            {partError && <p className="error">{partError}</p>}
          </>
        )}
      </section>

      {/* ---------- Шаг 2 ---------- */}
      <form className="block stack" onSubmit={submit}>
        <h2>2. Объявление</h2>

        <label>
          Состояние *
          <select value={form.state} onChange={(e) => setField('state', e.target.value)}>
            {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>

        <label>
          Цена, ₽ *
          <input
            type="number" min="0" required
            value={form.price} onChange={(e) => setField('price', e.target.value)}
          />
        </label>

        <label>
          Количество, шт. *
          <input
            type="number" min="0" required
            value={form.count} onChange={(e) => setField('count', e.target.value)}
          />
        </label>

        <label>
          Год выпуска запчасти *
          <input
            type="number" min="1901" required
            value={form.year} onChange={(e) => setField('year', e.target.value)}
          />
        </label>

        <label>
          Описание *
          <textarea
            rows={4} maxLength={2000} required
            value={form.description} onChange={(e) => setField('description', e.target.value)}
            placeholder="Состояние, пробег, комплектность, условия передачи..."
          />
        </label>

        <label>
          Фото: по одной ссылке на строку (до 8)
          <textarea
            rows={3} value={form.photos} onChange={(e) => setField('photos', e.target.value)}
            placeholder="https://example.com/photo1.jpg"
          />
        </label>

        {error && <p className="error">{error}</p>}

        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Публикация...' : 'Опубликовать'}
        </button>
      </form>
    </div>
  )
}
