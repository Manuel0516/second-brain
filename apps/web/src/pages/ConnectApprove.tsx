import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ToggleRow } from '../components/ToggleRow'
import { useAuth } from '../context/AuthContext'
import { apiCall, apiErrorMessage } from '../lib/api'
import { SCOPE_LABELS, type Scope } from '../lib/connectScopes'
type ConsentRequest = {
  client_name: string
  redirect_host: string
  scopes: Scope[]
}

/**
 * OAuth consent for AI apps (ChatGPT) connecting through the MCP connector.
 * The built-in authorization server parks each request and sends the browser
 * here as /connect?request=…; approving returns the user to the app.
 */
export function ConnectApprove() {
  const [searchParams] = useSearchParams()
  const request = searchParams.get('request') ?? ''
  const { isAuthenticated, loading } = useAuth()
  const [details, setDetails] = useState<ConsentRequest | null>(null)
  const [chosen, setChosen] = useState<Scope[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isAuthenticated || !request) return
    void (async () => {
      const response = await apiCall(
        `/api/connect/requests/${encodeURIComponent(request)}`,
      )
      if (!response.ok) {
        setError(await apiErrorMessage(response, 'This request has expired.'))
        return
      }
      const data = (await response.json()) as ConsentRequest
      setDetails(data)
      setChosen(data.scopes)
    })()
  }, [isAuthenticated, request])

  async function decide(approve: boolean) {
    setBusy(true)
    setError('')
    const response = await apiCall(
      `/api/connect/requests/${encodeURIComponent(request)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve, scopes: chosen }),
      },
    )
    if (!response.ok) {
      setBusy(false)
      setError(await apiErrorMessage(response, 'Could not finish connecting.'))
      return
    }
    const { redirect_url } = (await response.json()) as { redirect_url: string }
    window.location.assign(redirect_url)
  }

  const next = `/connect?request=${encodeURIComponent(request)}`

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-base)] p-6">
      <section className="settings-card connect-card">
        <header className="settings-card-head">
          <h2>
            {details ? `Connect ${details.client_name}` : 'Connect an AI app'}
          </h2>
          {details && (
            <p>
              It will be able to use your Second Brain and returns you to{' '}
              <strong>{details.redirect_host}</strong>.
            </p>
          )}
        </header>
        <div className="settings-card-body">
          {loading ? (
            <p className="muted">Checking your session…</p>
          ) : !request ? (
            <p className="muted">Start connecting from the AI app again.</p>
          ) : !isAuthenticated ? (
            <Link
              className="btn primary"
              to={`/login?next=${encodeURIComponent(next)}`}
            >
              Log in to continue
            </Link>
          ) : error && !details ? (
            <p className="form-error">{error}</p>
          ) : !details ? (
            <p className="muted">Loading…</p>
          ) : (
            <>
              <span className="field-label">Allow</span>
              {details.scopes.map((scope) => (
                <ToggleRow
                  key={scope}
                  label={SCOPE_LABELS[scope]}
                  checked={chosen.includes(scope)}
                  onChange={(on) =>
                    setChosen((current) =>
                      on
                        ? [...current, scope]
                        : current.filter((item) => item !== scope),
                    )
                  }
                />
              ))}
              {error && <p className="form-error">{error}</p>}
              <footer className="settings-card-actions">
                <button
                  type="button"
                  className="btn ghost"
                  disabled={busy}
                  onClick={() => void decide(false)}
                >
                  Deny
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy || !chosen.length}
                  onClick={() => void decide(true)}
                >
                  {busy ? 'Connecting…' : 'Allow'}
                </button>
              </footer>
            </>
          )}
        </div>
      </section>
    </main>
  )
}
