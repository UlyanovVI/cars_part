import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from './auth-context.js'

export default function Layout() {
  const { user, isSeller, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="logo">АвтоЗапчасти</Link>

          <nav className="nav">
            <NavLink to="/" end>Каталог</NavLink>
            {isSeller && <NavLink to="/my/listings">Мои объявления</NavLink>}
            {isSeller && (
              <NavLink to="/listings/new" className="btn btn-primary">
                Подать объявление
              </NavLink>
            )}
          </nav>

          <div className="user-box">
            {user ? (
              <>
                <span className="user-name">{user.first_name} {user.last_name}</span>
                <button className="btn" onClick={handleLogout}>Выйти</button>
              </>
            ) : (
              <>
                <Link className="btn" to="/login">Войти</Link>
                <Link className="btn btn-primary" to="/register">Регистрация</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="container main">
        <Outlet />
      </main>
    </>
  )
}
