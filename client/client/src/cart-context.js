import { createContext, useContext } from 'react'

export const CartContext = createContext(null)

// Хук: const { items, add, setQty, remove, clear, total, count } = useCart()
export function useCart() {
  return useContext(CartContext)
}
