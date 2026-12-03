// Единая функция для запросов к серверу.
// Сама добавляет токен (если пользователь вошёл), разбирает JSON
// и превращает ошибки сервера в обычные исключения с понятным текстом.
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const token = localStorage.getItem('token')
  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  let data = null
  try {
    data = await response.json()
  } catch {
    // пустой или не JSON-ответ
  }

  if (!response.ok) {
    const error = new Error((data && data.error) || 'Ошибка запроса')
    error.status = response.status
    throw error
  }
  return data
}
