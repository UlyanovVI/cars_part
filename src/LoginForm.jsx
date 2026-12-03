import { useState } from 'react'

export default function LoginForm({ onLogin, onSwitch }) {
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, password }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Не удалось войти')
      }

      // Передаём токен и данные пользователя наверх, в App
      onLogin(data.token, data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: 400, display: 'grid', gap: 12 }}>
      <h2>Вход</h2>

      <label>
        Телефон
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
               placeholder="+79991234567" autoComplete="tel" required />
      </label>

      <label>
        Пароль
        <input type="password" value={password}
               onChange={(e) => setPassword(e.target.value)}
               autoComplete="current-password" required />
      </label>

      {error && <p style={{ color: 'crimson' }}>{error}</p>}

      <button type="submit" disabled={loading}>
        {loading ? 'Вход...' : 'Войти'}
      </button>

      <p>
        Нет аккаунта?{' '}
        <button type="button" onClick={onSwitch}>Зарегистрироваться</button>
      </p>
    </form>
  )
}
