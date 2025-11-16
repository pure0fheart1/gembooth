import { useState } from 'react'
import { useAuth } from './AuthContext'

// Password validation helper
const validatePassword = (password) => {
  const errors = []

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters')
  }

  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter')
  }

  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter')
  }

  if (!/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number')
  }

  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    errors.push('Password must contain at least one special character')
  }

  return errors
}

export function SignupForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState(null)
  const [passwordErrors, setPasswordErrors] = useState([])
  const [loading, setLoading] = useState(false)
  const { signUp } = useAuth()

  const handlePasswordChange = (e) => {
    const newPassword = e.target.value
    setPassword(newPassword)

    // Only show validation errors if user has started typing
    if (newPassword.length > 0) {
      setPasswordErrors(validatePassword(newPassword))
    } else {
      setPasswordErrors([])
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    // Validate password before submitting
    const errors = validatePassword(password)
    if (errors.length > 0) {
      setError(errors.join('. '))
      setLoading(false)
      return
    }

    const { error } = await signUp(email, password, { username })

    if (error) {
      setError(error.message)
    } else {
      alert('Check your email to confirm your account!')
    }

    setLoading(false)
  }

  return (
    <form onSubmit={handleSubmit} className="authForm">
      <h2>Create Account</h2>

      {error && <div className="error">{error}</div>}

      <input
        type="text"
        placeholder="Username"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        required
      />

      <input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />

      <div style={{ width: '100%' }}>
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={handlePasswordChange}
          minLength={8}
          required
        />
        {passwordErrors.length > 0 && (
          <div style={{
            fontSize: '0.875rem',
            color: '#ff6b6b',
            marginTop: '0.5rem',
            textAlign: 'left'
          }}>
            <ul style={{ margin: 0, paddingLeft: '1.5rem' }}>
              {passwordErrors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <button type="submit" disabled={loading || passwordErrors.length > 0}>
        {loading ? 'Creating account...' : 'Sign Up'}
      </button>
    </form>
  )
}
