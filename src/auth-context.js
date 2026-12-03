import { createContext, useContext } from 'react'

export const AuthContext = createContext(null)

// Хук: const { user, isSeller, login, logout } = useAuth()
export function useAuth() {
  return useContext(AuthContext)
}
