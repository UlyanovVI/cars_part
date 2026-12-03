import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './Layout'
import { useAuth } from './auth-context.js'
import CatalogPage from './pages/CatalogPage'
import ListingPage from './pages/ListingPage'
import CreateListingPage from './pages/CreateListingPage'
import MyListingsPage from './pages/MyListingsPage'
import { LoginPage, RegisterPage } from './pages/AuthPages'

// Страница только для продавцов
function RequireSeller({ children }) {
  const { user, loading, isSeller } = useAuth()

  if (loading) return <p className="muted">Загрузка...</p>
  if (!user) return <Navigate to="/login" replace />
  if (!isSeller) {
    return <p className="notice">Эта страница доступна только продавцам.</p>
  }
  return children
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<CatalogPage />} />
        <Route path="listings/new" element={<RequireSeller><CreateListingPage /></RequireSeller>} />
        <Route path="listings/:id" element={<ListingPage />} />
        <Route path="my/listings" element={<RequireSeller><MyListingsPage /></RequireSeller>} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="*" element={<p className="notice">Страница не найдена.</p>} />
      </Route>
    </Routes>
  )
}
