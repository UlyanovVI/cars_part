import { useEffect, useState } from 'react'
import { api } from './api'

// Загружает данные по адресу и перезагружает их при смене path или reloadKey.
// Пока идёт загрузка нового адреса, data = null.
export function useApi(path, reloadKey = 0) {
  const key = `${path}|${reloadKey}`
  const [state, setState] = useState({ key: null, data: null, error: '' })

  useEffect(() => {
    if (!path) return undefined
    let cancelled = false
    api(path)
      .then((data) => {
        if (!cancelled) setState({ key, data, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setState({ key, data: null, error: err.message })
      })
    return () => {
      cancelled = true
    }
  }, [path, key])

  if (!path) return { data: null, error: '', loading: false }
  const fresh = state.key === key
  return { data: fresh ? state.data : null, error: fresh ? state.error : '', loading: !fresh }
}
