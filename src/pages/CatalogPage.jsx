import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api'
import FilterPanel from '../components/FilterPanel'
import ListingCard from '../components/ListingCard'

const EMPTY_OPTIONS = { types: [], manufacturers: [], cars: [], price: null }

const SORTS = [
  ['date_desc', 'Сначала новые'],
  ['price_asc', 'Сначала дешёвые'],
  ['price_desc', 'Сначала дорогие'],
  ['year_desc', 'По году выпуска'],
]

const LIST_FILTERS = ['type', 'manufacturer', 'state', 'seller_type']
const VALUE_FILTERS = ['price_min', 'price_max', 'year_min', 'year_max', 'brand', 'model', 'car_year']

// Строка поиска. Её key меняется вместе с запросом в адресе,
// поэтому текст в поле всегда соответствует текущему поиску.
function SearchBar({ value, onSearch }) {
  const [text, setText] = useState(value)

  return (
    <form
      className="searchbar"
      onSubmit={(e) => {
        e.preventDefault()
        onSearch(text.trim())
      }}
    >
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Название, артикул, производитель, марка авто..."
      />
      <button type="submit" className="btn btn-primary">Найти</button>
    </form>
  )
}

export default function CatalogPage() {
  const [params, setParams] = useSearchParams()
  const [options, setOptions] = useState(EMPTY_OPTIONS)
  const [result, setResult] = useState({ query: null, data: null, error: '' })

  const query = params.toString()

  // Значения для фильтров загружаем один раз
  useEffect(() => {
    api('/api/filters').then(setOptions).catch(() => {})
  }, [])

  // Результаты перезагружаются при любом изменении адресной строки
  useEffect(() => {
    let cancelled = false
    api(`/api/listings?${query}`)
      .then((data) => {
        if (!cancelled) setResult({ query, data, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setResult({ query, data: null, error: err.message })
      })
    return () => {
      cancelled = true
    }
  }, [query])

  const loading = result.query !== query
  const data = result.data

  const search = (text) => {
    const next = new URLSearchParams(params)
    if (text) next.set('q', text)
    else next.delete('q')
    next.delete('page')
    setParams(next)
  }

  const changeSort = (sort) => {
    const next = new URLSearchParams(params)
    next.set('sort', sort)
    next.delete('page')
    setParams(next)
  }

  const goToPage = (page) => {
    const next = new URLSearchParams(params)
    next.set('page', String(page))
    setParams(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const applyFilters = (draft) => {
    const next = new URLSearchParams()
    // поиск и сортировку сохраняем
    for (const key of ['q', 'sort']) {
      if (params.get(key)) next.set(key, params.get(key))
    }
    for (const key of LIST_FILTERS) {
      if (draft[key].length) next.set(key, draft[key].join(','))
    }
    for (const key of VALUE_FILTERS) {
      if (draft[key] !== '') next.set(key, draft[key])
    }
    if (draft.in_stock) next.set('in_stock', '1')
    setParams(next)
  }

  return (
    <div className="catalog">
      <aside>
        <FilterPanel
          key={query}
          params={params}
          options={options}
          onApply={applyFilters}
          onReset={() => setParams(new URLSearchParams())}
        />
      </aside>

      <section>
        <SearchBar key={params.get('q') ?? ''} value={params.get('q') ?? ''} onSearch={search} />

        <div className="results-head">
          <span className="muted">
            {data ? `Найдено: ${data.total}` : loading ? 'Загрузка...' : ''}
          </span>
          <select value={params.get('sort') || 'date_desc'} onChange={(e) => changeSort(e.target.value)}>
            {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>

        {result.error && !loading && <p className="error">{result.error}</p>}

        {data && data.items.length === 0 && (
          <p className="notice">По вашему запросу ничего не найдено. Попробуйте изменить фильтры.</p>
        )}

        {data && data.items.length > 0 && (
          <div className={`grid ${loading ? 'dimmed' : ''}`}>
            {data.items.map((item) => <ListingCard key={item.id_listing} item={item} />)}
          </div>
        )}

        {data && data.pages > 1 && (
          <div className="pagination">
            <button className="btn" disabled={data.page <= 1} onClick={() => goToPage(data.page - 1)}>
              ← Назад
            </button>
            <span>Страница {data.page} из {data.pages}</span>
            <button className="btn" disabled={data.page >= data.pages} onClick={() => goToPage(data.page + 1)}>
              Вперёд →
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
