import { useState } from 'react'

const USER_TYPES = ['Покупатель', 'Частный продавец', 'Оптовый продавец']

const INITIAL = {
  type: 'Покупатель',
  last_name: '',
  first_name: '',
  patronymic: '',
  phone: '',
  address: '',
  name_company: '',
  password: '',
  password2: '',
}

export default function RegisterForm({ onSwitch }) {
  const [form, setForm] = useState(INITIAL)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  // Одна функция на все поля: берём имя поля из атрибута name
  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  const handleSubmit = async (e) => {
    e.preventDefault() // не даём браузеру перезагрузить страницу
    setError('')
    setSuccess('')

    if (form.password !== form.password2) {
      setError('Пароли не совпадают')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: form.type,
          last_name: form.last_name,
          first_name: form.first_name,
          patronymic: form.patronymic,
          phone: form.phone,
          address: form.address,
          name_company: form.name_company,
          password: form.password,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Не удалось зарегистрироваться')
      }

      setSuccess('Регистрация прошла успешно. Теперь можно войти.')
      setForm(INITIAL)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: 400, display: 'grid', gap: 12 }}>
      <h2>Регистрация</h2>

      <label>
        Тип пользователя
        <select name="type" value={form.type} onChange={handleChange}>
          {USER_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </label>

      <label>
        Фамилия *
        <input name="last_name" value={form.last_name} onChange={handleChange}
               maxLength={30} required />
      </label>

      <label>
        Имя *
        <input name="first_name" value={form.first_name} onChange={handleChange}
               maxLength={30} required />
      </label>

      <label>
        Отчество
        <input name="patronymic" value={form.patronymic} onChange={handleChange}
               maxLength={30} />
      </label>

      <label>
        Телефон *
        <input name="phone" type="tel" value={form.phone} onChange={handleChange}
               placeholder="+79991234567" maxLength={20} required />
      </label>

      <label>
        Адрес
        <input name="address" value={form.address} onChange={handleChange}
               maxLength={50} />
      </label>

      {/* Название компании нужно только оптовому продавцу */}
      {form.type === 'Оптовый продавец' && (
        <label>
          Название компании *
          <input name="name_company" value={form.name_company} onChange={handleChange}
                 maxLength={50} required />
        </label>
      )}

      <label>
        Пароль * (не короче 8 символов)
        <input name="password" type="password" value={form.password}
               onChange={handleChange} minLength={8} autoComplete="new-password" required />
      </label>

      <label>
        Повторите пароль *
        <input name="password2" type="password" value={form.password2}
               onChange={handleChange} autoComplete="new-password" required />
      </label>

      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      {success && <p style={{ color: 'green' }}>{success}</p>}

      <button type="submit" disabled={loading}>
        {loading ? 'Отправка...' : 'Зарегистрироваться'}
      </button>

      <p>
        Уже есть аккаунт?{' '}
        <button type="button" onClick={onSwitch}>Войти</button>
      </p>
    </form>
  )
}
