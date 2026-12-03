import { useNavigate } from 'react-router-dom'
import LoginForm from '../LoginForm'
import RegisterForm from '../RegisterForm'
import { useAuth } from '../auth-context.js'

export function LoginPage() {
  const navigate = useNavigate()
  const { login } = useAuth()

  return (
    <LoginForm
      onLogin={(token, user) => {
        login(token, user)
        navigate('/')
      }}
      onSwitch={() => navigate('/register')}
    />
  )
}

export function RegisterPage() {
  const navigate = useNavigate()
  return <RegisterForm onSwitch={() => navigate('/login')} />
}
