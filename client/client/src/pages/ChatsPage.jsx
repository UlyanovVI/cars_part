import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'

// Список чатов слева, переписка справа. Данные обновляются опросом сервера.
function ChatList({ activeId }) {
  const [chats, setChats] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const load = () =>
      api('/api/my/chats')
        .then((data) => {
          if (!cancelled) {
            setChats(data)
            setError('')
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err.message)
        })
    load()
    const timer = setInterval(load, 10000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!chats) return <p className="muted">Загрузка...</p>
  if (chats.length === 0) {
    return <p className="notice">Чатов пока нет. Напишите продавцу со страницы объявления.</p>
  }

  return (
    <div className="chat-list">
      {chats.map((c) => (
        <Link
          key={c.id_chat}
          to={`/chats/${c.id_chat}`}
          className={String(c.id_chat) === String(activeId) ? 'chat-item active' : 'chat-item'}
        >
          <strong>{c.part_name}</strong>
          <span className="muted">
            {c.as_buyer ? 'Продавец' : 'Покупатель'}: {c.partner}
          </span>
          <span className="muted chat-last">{c.last_text || 'Сообщений пока нет'}</span>
        </Link>
      ))}
    </div>
  )
}

function Conversation({ id }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const bottom = useRef(null)

  const load = useCallback(
    () =>
      api(`/api/chats/${id}/messages`)
        .then((result) => {
          setData(result)
          setError('')
        })
        .catch((err) => setError(err.message)),
    [id],
  )

  useEffect(() => {
    let cancelled = false
    const tick = () => {
      if (!cancelled) load()
    }
    tick()
    const timer = setInterval(tick, 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [load])

  const count = data ? data.messages.length : 0
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [count])

  const send = async (e) => {
    e.preventDefault()
    const value = text.trim()
    if (!value) return
    setBusy(true)
    try {
      await api(`/api/chats/${id}/messages`, { method: 'POST', body: { text: value } })
      setText('')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (error && !data) return <p className="error">{error}</p>
  if (!data) return <p className="muted">Загрузка...</p>

  return (
    <div className="chat-box">
      <div className="chat-head">
        <strong>{data.chat.part_name}</strong>
        <span className="muted"> · {data.chat.partner} · </span>
        <Link to={`/listings/${data.chat.id_listing}`}>к объявлению</Link>
      </div>

      <div className="chat-messages">
        {data.messages.length === 0 && <p className="muted">Сообщений пока нет.</p>}
        {data.messages.map((m) => (
          <div key={m.id_message} className={m.mine ? 'msg msg-mine' : 'msg'}>
            <div className="pre">{m.text}</div>
            <div className="msg-time">{m.time}</div>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <form className="chat-form" onSubmit={send}>
        <input
          value={text} maxLength={2000} placeholder="Сообщение..."
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn btn-primary" disabled={busy || !text.trim()}>Отправить</button>
      </form>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

export default function ChatsPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  return (
    <div>
      <h1>Сообщения</h1>
      <div className="chat-layout">
        <ChatList activeId={id} />
        <div>
          {id ? (
            <Conversation key={id} id={id} />
          ) : (
            <p className="notice">Выберите чат слева.</p>
          )}
          {id && (
            <p><button className="link" onClick={() => navigate('/chats')}>Закрыть чат</button></p>
          )}
        </div>
      </div>
    </div>
  )
}
