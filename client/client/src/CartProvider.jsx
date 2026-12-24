import { useCallback, useEffect, useMemo, useState } from 'react'
import { CartContext } from './cart-context.js'

const KEY = 'cart'

// Корзина живёт в localStorage браузера и не требует входа.
// Элемент: { id_listing, name, price, max, qty }, где max — остаток на момент добавления
function load() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

export default function CartProvider({ children }) {
  const [items, setItems] = useState(load)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items))
    } catch {
      // хранилище недоступно: корзина просто не сохранится между визитами
    }
  }, [items])

  const add = useCallback((item, qty = 1) => {
    setItems((prev) => {
      const index = prev.findIndex((x) => x.id_listing === item.id_listing)
      if (index === -1) {
        return [...prev, { ...item, qty: Math.min(qty, item.max) }]
      }
      const next = [...prev]
      next[index] = {
        ...next[index],
        price: item.price,
        max: item.max,
        qty: Math.min(next[index].qty + qty, item.max),
      }
      return next
    })
  }, [])

  const setQty = useCallback((id, qty) => {
    setItems((prev) =>
      prev.map((x) =>
        x.id_listing === id ? { ...x, qty: Math.max(1, Math.min(qty, x.max)) } : x,
      ),
    )
  }, [])

  const remove = useCallback((id) => {
    setItems((prev) => prev.filter((x) => x.id_listing !== id))
  }, [])

  const clear = useCallback(() => setItems([]), [])

  const value = useMemo(
    () => ({
      items,
      add,
      setQty,
      remove,
      clear,
      total: items.reduce((sum, x) => sum + x.price * x.qty, 0),
      count: items.reduce((sum, x) => sum + x.qty, 0),
    }),
    [items, add, setQty, remove, clear],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
