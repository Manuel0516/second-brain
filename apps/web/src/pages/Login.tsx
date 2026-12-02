import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { logoAssetFor, readCachedVisualStyle } from '../lib/appearance'

export function Login() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const next = searchParams.get('next') ?? '/calendar'
  const { login, isAuthenticated } = useAuth()
  const [logoSrc] = useState(() => logoAssetFor(readCachedVisualStyle()))

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totp, setTotp] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [totpRequired, setTotpRequired] = useState(false)
  const totpInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isAuthenticated && !success) navigate(next, { replace: true })
  }, [isAuthenticated, success, navigate, next])

  // Credentials live only in this component's state; clear them on unmount so
  // nothing lingers if the user navigates away mid-flow.
  useEffect(() => {
    return () => {
      setPassword('')
      setTotp('')
    }
  }, [])

  useEffect(() => {
    if (totpRequired) {
      totpInputRef.current?.focus()
      totpInputRef.current?.select()
    }
  }, [totpRequired])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading || success) return
    setError('')
    setLoading(true)
    try {
      const result = await login(email, password, totp)
      if (result === 'totp_required') {
        setTotpRequired(true)
      } else if (result === 'success') {
        setSuccess(true)
        setPassword('')
        setTotp('')
        setTimeout(() => navigate(next, { replace: true }), 450)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
      setTotp('')
      totpInputRef.current?.focus()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-overlay">
      <div className="login-card">
        {/* Logo */}
        <div
          style={{
            width: 62,
            height: 62,
            margin: '0 auto 20px',
            animation: 'glow 3.5s ease-in-out infinite',
          }}
        >
          <img
            src={logoSrc}
            className="brand-logo"
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            alt=""
          />
        </div>

        <h1 className="login-title">Second Brain</h1>
        <p className="login-subtitle">Private · Sign in to continue</p>

        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}
        <span
          role="status"
          aria-live="polite"
          style={{ position: 'absolute', opacity: 0, pointerEvents: 'none' }}
        >
          {loading ? 'Signing in…' : success ? 'Signed in, redirecting…' : ''}
        </span>

        <form onSubmit={handleSubmit}>
          {!totpRequired && (
            <>
              <label
                htmlFor="email"
                style={{
                  position: 'absolute',
                  opacity: 0,
                  pointerEvents: 'none',
                }}
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="login-input"
              />
              <label
                htmlFor="password"
                style={{
                  position: 'absolute',
                  opacity: 0,
                  pointerEvents: 'none',
                }}
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="login-input login-input-last"
              />
            </>
          )}

          {totpRequired && (
            <>
              <p className="login-hint">
                Enter the 6-digit code from your authenticator app
              </p>
              <label
                htmlFor="totp"
                style={{
                  position: 'absolute',
                  opacity: 0,
                  pointerEvents: 'none',
                }}
              >
                Authenticator code
              </label>
              <input
                className="login-input login-code-input"
                id="totp"
                ref={totpInputRef}
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                placeholder="000000"
                value={totp}
                onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              />
            </>
          )}

          <button
            className="login-submit"
            type="submit"
            disabled={loading || success || (totpRequired && totp.length !== 6)}
            style={{
              background: success
                ? '#43C58A'
                : loading
                  ? 'color-mix(in srgb, var(--text-primary) 50%, transparent)'
                  : 'var(--text-primary)',
              color: success ? '#fff' : 'var(--bg-base)',
              cursor: loading || success ? 'default' : 'pointer',
            }}
          >
            {loading && <div className="login-spinner" aria-hidden="true" />}
            {success && (
              <svg
                aria-hidden="true"
                width="15"
                height="15"
                viewBox="0 0 16 16"
                fill="none"
              >
                <path
                  d="M3 8.5L6.5 12L13 4"
                  stroke="white"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="20"
                  strokeDashoffset="20"
                  style={{ animation: 'dash .25s ease forwards' }}
                />
              </svg>
            )}
            {!loading && !success && (totpRequired ? 'Verify' : 'Sign in')}
          </button>
        </form>

        {!totpRequired && (
          <p className="login-footnote">
            Authenticator code requested only if two-factor authentication is
            enabled
          </p>
        )}
      </div>
    </div>
  )
}
