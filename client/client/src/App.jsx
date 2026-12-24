import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './Layout'
import { useAuth } from './auth-context.js'
import CatalogPage from './pages/CatalogPage'
import ListingPage from './pages/ListingPage'
import CreateListingPage from './pages/CreateListingPage'
import MyListingsPage from './pages/MyListingsPage'
import CartPage from './pages/CartPage'
import MyOrdersPage from './pages/MyOrdersPage'
import SalesPage from './pages/SalesPage'
import ChatsPage from './pages/ChatsPage'
import MyCarsPage from './pages/MyCarsPage'
import AdminPage from './pages/AdminPage'
import { LoginPage, RegisterPage } from './pages/AuthPages'

// Страница для вошедших пользователей; check — дополнительное условие по роли
function Guard({ children, check, message }) {
  const { user, loading } = useAuth()

  if (loading) return <p className="muted">Загрузка...</p>
  if (!user) return <Navigate to="/login" replace />
  if (check && !check(user)) return <p className="notice">{message}</p>
  return children
}

const SELLERS = ['Частный продавец', 'Оптовый продавец']

const RequireAuth = ({ children }) => <Guard>{children}</Guard>

const RequireSeller = ({ children }) => (
  <Guard check={(u) => SELLERS.includes(u.type)} message="Эта страница доступна только продавцам.">
    {children}
  </Guard>
)

const RequireAdmin = ({ children }) => (
  <Guard check={(u) => u.type === 'Администратор'} message="Эта страница доступна только администратору.">
    {children}
  </Guard>
)

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<CatalogPage />} />
        <Route path="listings/new" element={<RequireSeller><CreateListingPage /></RequireSeller>} />
        <Route path="listings/:id" element={<ListingPage />} />
        <Route path="my/listings" element={<RequireSeller><MyListingsPage /></RequireSeller>} />
        <Route path="my/sales" element={<RequireSeller><SalesPage /></RequireSeller>} />
        <Route path="my/orders" element={<RequireAuth><MyOrdersPage /></RequireAuth>} />
        <Route path="my/cars" element={<RequireAuth><MyCarsPage /></RequireAuth>} />
        <Route path="chats" element={<RequireAuth><ChatsPage /></RequireAuth>} />
        <Route path="chats/:id" element={<RequireAuth><ChatsPage /></RequireAuth>} />
        <Route path="cart" element={<CartPage />} />
        <Route path="admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="*" element={<p className="notice">Страница не найдена.</p>} />
      </Route>
    </Routes>
  )
}
