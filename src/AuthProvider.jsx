import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './auth-context.js'
import { api } from './api'

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  // Если в браузере есть токен, сначала проверяем его на сервере
  const [loading, setLoading] = useState(() => !!localStorage.getItem('token'))

  useEffect(() => {
    if (!localStorage.getItem('token')) return

    api('/api/me')
      .then(setUser)
      .catch(() => localStorage.removeItem('token')) // токен просрочен или неверный
      .finally(() => setLoading(false))
  }, [])

  const login = useCallback((token, loggedUser) => {
    localStorage.setItem('token', token)
    setUser(loggedUser)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('token')
    setUser(null)
  }, [])

  const isSeller = !!user && user.type !== 'Покупатель'

  const value = useMemo(
    () => ({ user, loading, isSeller, login, logout }),
    [user, loading, isSeller, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
