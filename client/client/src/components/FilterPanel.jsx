import { useState } from 'react'
import { useAuth } from '../auth-context.js'
import { SELLER_TYPES, STATES } from '../format'

const split = (value) => (value ? value.split(',').filter(Boolean) : [])

// Панель фильтров. Изменения копятся в черновике (draft)
// и уходят в адресную строку только по кнопке «Применить».
export default function FilterPanel({ params, options, onApply, onReset }) {
  const { user } = useAuth()
  const [draft, setDraft] = useState(() => ({
    type: split(params.get('type')),
    manufacturer: split(params.get('manufacturer')),
    state: split(params.get('state')),
    seller_type: split(params.get('seller_type')),
    price_min: params.get('price_min') || '',
    price_max: params.get('price_max') || '',
    year_min: params.get('year_min') || '',
    year_max: params.get('year_max') || '',
    brand: params.get('brand') || '',
    model: params.get('model') || '',
    car_year: params.get('car_year') || '',
    in_stock: params.get('in_stock') === '1',
    my_cars: params.get('my_cars') === '1',
  }))

  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }))

  const toggle = (key, value) =>
    setDraft((d) => ({
      ...d,
      [key]: d[key].includes(value) ? d[key].filter((v) => v !== value) : [...d[key], value],
    }))

  const brands = [...new Set(options.cars.map((c) => c.brand))]
  const models = options.cars.filter((c) => c.brand === draft.brand).map((c) => c.model)

  const handleSubmit = (e) => {
    e.preventDefault()
    onApply(draft)
  }

  return (
    <form className="filters" onSubmit={handleSubmit}>
      <h3>Фильтры</h3>

      <fieldset>
        <legend>Тип запчасти</legend>
        {options.types.map((t) => (
          <label key={t.id_type} className="check">
            <input
              type="checkbox"
              checked={draft.type.includes(String(t.id_type))}
              onChange={() => toggle('type', String(t.id_type))}
            />
            {t.name}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Производитель</legend>
        {options.manufacturers.map((m) => (
          <label key={m.id_manufacturer} className="check">
            <input
              type="checkbox"
              checked={draft.manufacturer.includes(String(m.id_manufacturer))}
              onChange={() => toggle('manufacturer', String(m.id_manufacturer))}
            />
            {m.name} <span className="muted">({m.country})</span>
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Состояние</legend>
        {STATES.map((s) => (
          <label key={s} className="check">
            <input type="checkbox" checked={draft.state.includes(s)} onChange={() => toggle('state', s)} />
            {s}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Цена, ₽</legend>
        <div className="range">
          <input
            type="number" min="0" placeholder={options.price?.min ? `от ${options.price.min}` : 'от'}
            value={draft.price_min} onChange={(e) => set('price_min', e.target.value)}
          />
          <input
            type="number" min="0" placeholder={options.price?.max ? `до ${options.price.max}` : 'до'}
            value={draft.price_max} onChange={(e) => set('price_max', e.target.value)}
          />
        </div>
      </fieldset>

      <fieldset>
        <legend>Год выпуска запчасти</legend>
        <div className="range">
          <input
            type="number" min="1901" placeholder="от"
            value={draft.year_min} onChange={(e) => set('year_min', e.target.value)}
          />
          <input
            type="number" min="1901" placeholder="до"
            value={draft.year_max} onChange={(e) => set('year_max', e.target.value)}
          />
        </div>
      </fieldset>

      <fieldset>
        <legend>Подходит к автомобилю</legend>
        <select
          value={draft.brand}
          onChange={(e) => setDraft((d) => ({ ...d, brand: e.target.value, model: '' }))}
        >
          <option value="">Любая марка</option>
          {brands.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <select
          value={draft.model} disabled={!draft.brand}
          onChange={(e) => set('model', e.target.value)}
        >
          <option value="">Любая модель</option>
          {models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input
          type="number" min="1901" placeholder="Год автомобиля"
          value={draft.car_year} onChange={(e) => set('car_year', e.target.value)}
        />
      </fieldset>

      <fieldset>
        <legend>Продавец</legend>
        {SELLER_TYPES.map((s) => (
          <label key={s} className="check">
            <input
              type="checkbox" checked={draft.seller_type.includes(s)}
              onChange={() => toggle('seller_type', s)}
            />
            {s}
          </label>
        ))}
      </fieldset>

      {user && (
        <label className="check">
          <input type="checkbox" checked={draft.my_cars} onChange={(e) => set('my_cars', e.target.checked)} />
          Только для моих автомобилей
        </label>
      )}

      <label className="check">
        <input type="checkbox" checked={draft.in_stock} onChange={(e) => set('in_stock', e.target.checked)} />
        Только в наличии
      </label>

      <div className="filter-actions">
        <button type="submit" className="btn btn-primary">Применить</button>
        <button type="button" className="btn" onClick={onReset}>Сбросить</button>
      </div>
    </form>
  )
}
