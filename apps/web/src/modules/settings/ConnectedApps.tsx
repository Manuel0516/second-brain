import { useEffect, useState } from 'react'
import { SettingsCard } from '../../components/SettingsCard'
import { apiCall } from '../../lib/api'
import { SCOPE_LABELS, type Scope } from '../../lib/connectScopes'

type Connection = {
  client_id: string
  client_name: string
  scopes: Scope[]
  connected_at: string
}

/** AI apps (ChatGPT via the MCP connector) signed in to this account. */
export function ConnectedApps() {
  const [connections, setConnections] = useState<Connection[] | null>(null)

  useEffect(() => {
    void apiCall('/api/connect/connections').then(async (response) => {
      const data: unknown = response.ok ? await response.json() : []
      setConnections(Array.isArray(data) ? (data as Connection[]) : [])
    })
  }, [])

  async function disconnect(connection: Connection) {
    const response = await apiCall(
      `/api/connect/connections/${encodeURIComponent(connection.client_id)}`,
      { method: 'DELETE' },
    )
    if (response.ok)
      setConnections((current) =>
        (current ?? []).filter(
          (item) => item.client_id !== connection.client_id,
        ),
      )
  }

  return (
    <SettingsCard
      title="Connected AI apps"
      description="Apps such as ChatGPT that can use Second Brain through the connector. Every change they propose still waits for your approval in the Assistant."
    >
      <>
        {connections?.map((connection) => (
          <div className="ai-memory-row" key={connection.client_id}>
            <span className="ai-memory-row-fact">
              <strong>{connection.client_name}</strong>
              <br />
              {connection.scopes
                .map((scope) => SCOPE_LABELS[scope])
                .join(' · ')}
            </span>
            <button
              type="button"
              className="btn sm danger"
              onClick={() => void disconnect(connection)}
            >
              Disconnect
            </button>
          </div>
        ))}
        {connections?.length === 0 && (
          <p className="settings-empty">No AI apps are connected.</p>
        )}
      </>
    </SettingsCard>
  )
}
