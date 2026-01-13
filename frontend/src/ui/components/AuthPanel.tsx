import React, { useState } from 'react'

const API = import.meta.env.VITE_API_URL || ''

const colors = {
  primary: '#667eea',
  primaryDark: '#764ba2',
  success: '#059669',
  danger: '#dc2626',
  gray: {
    50: '#f9fafb',
    100: '#f3f4f6',
    200: '#e5e7eb',
    300: '#d1d5db',
    400: '#9ca3af',
    500: '#6b7280',
    600: '#4b5563',
    700: '#374151',
  }
}

type User = {
  id: string
  email: string
  username: string
  full_name?: string
  role: string
  is_active: boolean
}

type Props = {
  user: User | null
  onLogin: (user: User, token: string) => void
  onLogout: () => void
}

export default function AuthPanel({ user, onLogin, onLogout }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  // Form state
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`${API}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Login failed')
      }
      
      const data = await response.json()
      localStorage.setItem('auth_token', data.access_token)
      onLogin(data.user, data.access_token)
    } catch (e: any) {
      setError(e.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`${API}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          username, 
          password, 
          email,
          full_name: fullName || null,
        }),
      })
      
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.detail || 'Registration failed')
      }
      
      // Auto-login after registration
      setMode('login')
      setError(null)
      alert('Регистрация успешна! Теперь войдите.')
    } catch (e: any) {
      setError(e.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = () => {
    localStorage.removeItem('auth_token')
    onLogout()
  }

  // Show user info if logged in
  if (user) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '8px 16px',
        background: colors.gray[50],
        borderRadius: 8,
      }}>
        <div style={{ 
          width: 36, 
          height: 36, 
          borderRadius: '50%', 
          background: `linear-gradient(135deg, ${colors.primary} 0%, ${colors.primaryDark} 100%)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'white',
          fontWeight: 600,
          fontSize: 14,
        }}>
          {user.username[0].toUpperCase()}
        </div>
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{user.username}</div>
          <div style={{ fontSize: 11, color: colors.gray[500] }}>
            <RoleBadge role={user.role} />
          </div>
        </div>
        <button
          onClick={handleLogout}
          style={{
            padding: '6px 12px',
            borderRadius: 6,
            border: `1px solid ${colors.gray[300]}`,
            background: 'white',
            cursor: 'pointer',
            fontSize: 12,
            marginLeft: 8,
          }}
        >
          Выйти
        </button>
      </div>
    )
  }

  // Show login/register form
  return (
    <div style={{
      background: 'white',
      borderRadius: 12,
      padding: 24,
      width: 320,
      boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
    }}>
      <h3 style={{ 
        margin: 0, 
        marginBottom: 20, 
        textAlign: 'center',
        background: `linear-gradient(135deg, ${colors.primary} 0%, ${colors.primaryDark} 100%)`,
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
      }}>
        {mode === 'login' ? '🔐 Вход' : '📝 Регистрация'}
      </h3>

      {error && (
        <div style={{
          background: '#fee2e2',
          color: colors.danger,
          padding: '10px 12px',
          borderRadius: 8,
          marginBottom: 16,
          fontSize: 13,
        }}>
          {error}
        </div>
      )}

      <form onSubmit={mode === 'login' ? handleLogin : handleRegister}>
        {mode === 'register' && (
          <>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Email"
              required
              style={inputStyle}
            />
            <input
              type="text"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              placeholder="Полное имя (опционально)"
              style={inputStyle}
            />
          </>
        )}
        
        <input
          type="text"
          value={username}
          onChange={e => setUsername(e.target.value)}
          placeholder="Имя пользователя"
          required
          style={inputStyle}
        />
        
        <input
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Пароль"
          required
          style={inputStyle}
        />
        
        <button
          type="submit"
          disabled={loading}
          style={{
            width: '100%',
            padding: '12px',
            borderRadius: 8,
            border: 'none',
            background: loading ? colors.gray[400] : `linear-gradient(135deg, ${colors.primary} 0%, ${colors.primaryDark} 100%)`,
            color: 'white',
            fontSize: 14,
            fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer',
            marginTop: 8,
          }}
        >
          {loading ? '⏳...' : (mode === 'login' ? 'Войти' : 'Зарегистрироваться')}
        </button>
      </form>

      <div style={{ textAlign: 'center', marginTop: 16 }}>
        <button
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          style={{
            background: 'none',
            border: 'none',
            color: colors.primary,
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          {mode === 'login' ? 'Нет аккаунта? Зарегистрируйтесь' : 'Уже есть аккаунт? Войдите'}
        </button>
      </div>
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  border: `1px solid ${colors.gray[300]}`,
  fontSize: 14,
  marginBottom: 12,
  boxSizing: 'border-box',
}

function RoleBadge({ role }: { role: string }) {
  const config: Record<string, { bg: string; text: string; label: string }> = {
    admin: { bg: '#fee2e2', text: '#991b1b', label: '👑 Админ' },
    manager: { bg: '#dbeafe', text: '#1e40af', label: '📊 Менеджер' },
    annotator: { bg: '#dcfce7', text: '#166534', label: '✏️ Разметчик' },
    viewer: { bg: colors.gray[100], text: colors.gray[600], label: '👁 Наблюдатель' },
  }
  
  const c = config[role] || config.viewer
  
  return (
    <span style={{
      background: c.bg,
      color: c.text,
      padding: '2px 8px',
      borderRadius: 8,
      fontSize: 10,
    }}>
      {c.label}
    </span>
  )
}
