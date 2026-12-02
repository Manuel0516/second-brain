import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiCall } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { SettingsCard } from '../../components/SettingsCard'
import { CloseIcon } from '../../components/CloseIcon'

interface AdminUser {
  id: string
  username: string
  email: string
  is_active: boolean
  role: string
  is_test_account: boolean
  totp_enabled: boolean
  created_at: string
}

const INPUT_STYLE: React.CSSProperties = {
  minHeight: 30,
  border: '1px solid var(--border-strong)',
  borderRadius: 6,
  background: 'var(--bg-elevated)',
  color: 'var(--text-primary)',
  fontSize: 12,
  padding: '4px 8px',
  outline: 'none',
  width: '100%',
}

export function AdminSettings() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const redirectRef = useRef(false)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showCreate, setShowCreate] = useState(false)
  const [newUsername, setNewUsername] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newTestAccount, setNewTestAccount] = useState(false)

  const [passwordChangeFor, setPasswordChangeFor] = useState<string | null>(
    null,
  )
  const [newPwValue, setNewPwValue] = useState('')

  const [editingUser, setEditingUser] = useState<string | null>(null)
  const [editUsername, setEditUsername] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editRole, setEditRole] = useState('')

  // Redirect non-admins away — the nav item is hidden but a direct URL access
  // should also bounce back.
  useEffect(() => {
    if (!redirectRef.current && user && user.role !== 'admin') {
      redirectRef.current = true
      navigate('/settings/general', { replace: true })
    }
  }, [user, navigate])

  const loadUsers = useCallback(async () => {
    setLoading(true)
    setError('')
    const response = await apiCall('/api/admin/users')
    if (response.ok) {
      setUsers(await response.json())
    } else {
      const data = await response.json().catch(() => ({}))
      setError(
        typeof data.detail === 'string' ? data.detail : 'Could not load users',
      )
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadUsers()
  }, [loadUsers])

  const createUser = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      setError('')
      const response = await apiCall('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: newUsername,
          email: newEmail,
          password: newPassword,
          role: newTestAccount ? 'testing' : 'user',
          is_test_account: newTestAccount,
        }),
      })
      if (response.ok) {
        setShowCreate(false)
        setNewUsername('')
        setNewEmail('')
        setNewPassword('')
        setNewTestAccount(false)
        loadUsers()
      } else {
        const data = await response.json().catch(() => ({}))
        setError(
          typeof data.detail === 'string'
            ? data.detail
            : 'Could not create user',
        )
      }
    },
    [newUsername, newEmail, newPassword, newTestAccount, loadUsers],
  )

  const changeUserPassword = useCallback(
    async (userId: string) => {
      if (!newPwValue || newPwValue.length < 10) {
        setError('Password must be at least 10 characters')
        return
      }
      setError('')
      const response = await apiCall(`/api/admin/users/${userId}/password`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ new_password: newPwValue }),
      })
      if (response.ok) {
        setPasswordChangeFor(null)
        setNewPwValue('')
      } else {
        const data = await response.json().catch(() => ({}))
        setError(
          typeof data.detail === 'string'
            ? data.detail
            : 'Could not change password',
        )
      }
    },
    [newPwValue],
  )

  const deleteUser = useCallback(
    async (userId: string, username: string) => {
      if (!window.confirm(`Delete user "${username}"? This cannot be undone.`))
        return
      setError('')
      const response = await apiCall(`/api/admin/users/${userId}`, {
        method: 'DELETE',
      })
      if (response.ok) {
        loadUsers()
      } else {
        const data = await response.json().catch(() => ({}))
        setError(
          typeof data.detail === 'string'
            ? data.detail
            : 'Could not delete user',
        )
      }
    },
    [loadUsers],
  )

  const startEditing = useCallback((u: AdminUser) => {
    setEditingUser(u.id)
    setEditUsername(u.username)
    setEditEmail(u.email)
    setEditRole(u.role)
    setPasswordChangeFor(null)
  }, [])

  const saveEditing = useCallback(
    async (userId: string) => {
      setError('')
      const body: Record<string, string> = {}
      if (editUsername) body.username = editUsername
      if (editEmail) body.email = editEmail
      if (editRole) body.role = editRole
      const response = await apiCall(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (response.ok) {
        setEditingUser(null)
        loadUsers()
      } else {
        const data = await response.json().catch(() => ({}))
        setError(
          typeof data.detail === 'string'
            ? data.detail
            : 'Could not update user',
        )
      }
    },
    [editUsername, editEmail, editRole, loadUsers],
  )

  if (user?.role !== 'admin') return null

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="settings-header">
        <h1 className="page-title">Admin</h1>
        <p className="page-subtitle">Manage users and accounts.</p>
      </div>

      <SettingsCard title={`Users (${users.length})`}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            className="btn primary"
            onClick={() => setShowCreate(!showCreate)}
          >
            {showCreate ? 'Cancel' : '+ New user'}
          </button>
        </div>

        {showCreate && (
          <form className="admin-create-form" onSubmit={createUser}>
            <div
              className="settings-field-row"
              style={{ display: 'grid', gap: 4 }}
            >
              <label className="field-label" htmlFor="admin-new-username">
                Username
              </label>
              <input
                className="input"
                id="admin-new-username"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
              />
            </div>
            <div
              className="settings-field-row"
              style={{ display: 'grid', gap: 4 }}
            >
              <label className="field-label" htmlFor="admin-new-email">
                Email
              </label>
              <input
                className="input"
                id="admin-new-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
            <div
              className="settings-field-row"
              style={{ display: 'grid', gap: 4 }}
            >
              <label className="field-label" htmlFor="admin-new-pw">
                Password
              </label>
              <input
                className="input"
                id="admin-new-pw"
                type="password"
                required
                minLength={10}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div
              className="settings-field-row"
              style={{ display: 'grid', gap: 4 }}
            >
              <span className="field-label">Role</span>
              <select
                className="input"
                value={newTestAccount ? 'testing' : 'user'}
                onChange={(e) => {
                  const val = e.target.value
                  setNewTestAccount(val === 'testing')
                }}
                style={{ cursor: 'pointer' }}
              >
                <option value="user">User</option>
                <option value="testing">Testing</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn primary" type="submit">
                Create
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p className="muted">Loading...</p>
        ) : (
          <div style={{ display: 'grid', gap: 4 }}>
            {users.map((u) => (
              <div
                className="admin-user-row"
                key={u.id}
                style={{
                  background:
                    u.id === user?.id
                      ? 'color-mix(in srgb, var(--accent) 6%, transparent)'
                      : 'var(--bg-elevated)',
                }}
              >
                {editingUser === u.id ? (
                  <div style={{ display: 'grid', gap: 8 }}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'grid', gap: 3 }}>
                        <span className="field-label">Username</span>
                        <input
                          value={editUsername}
                          onChange={(e) => setEditUsername(e.target.value)}
                          style={INPUT_STYLE}
                        />
                      </div>
                      <div style={{ display: 'grid', gap: 3 }}>
                        <span className="field-label">Email</span>
                        <input
                          value={editEmail}
                          onChange={(e) => setEditEmail(e.target.value)}
                          style={INPUT_STYLE}
                        />
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center',
                      }}
                    >
                      <span className="field-label">Role</span>
                      <select
                        className="input"
                        value={editRole}
                        onChange={(e) => setEditRole(e.target.value)}
                        style={{ cursor: 'pointer' }}
                      >
                        <option value="user">User</option>
                        <option value="testing">Testing</option>
                        <option value="admin">Admin</option>
                      </select>
                      <div style={{ flex: 1 }} />
                      <button
                        className="btn sm primary"
                        onClick={() => saveEditing(u.id)}
                      >
                        Save
                      </button>
                      <button
                        className="btn sm ghost"
                        onClick={() => setEditingUser(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="admin-user-name">
                        {u.username}{' '}
                        {u.id === user?.id && (
                          <span className="admin-user-you">(you)</span>
                        )}
                      </div>
                      <div className="admin-user-meta">
                        {u.email} ·{' '}
                        <span className="admin-user-role">{u.role}</span>
                        {u.is_test_account ? ' · test' : ''}
                        {!u.is_active ? ' · inactive' : ''}
                        {u.totp_enabled ? ' · 2FA' : ''}
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 6,
                        alignItems: 'center',
                      }}
                    >
                      {passwordChangeFor === u.id ? (
                        <div
                          style={{
                            display: 'flex',
                            gap: 4,
                            alignItems: 'center',
                          }}
                        >
                          <input
                            type="password"
                            placeholder="New password"
                            minLength={10}
                            value={newPwValue}
                            onChange={(e) => setNewPwValue(e.target.value)}
                            style={{ width: 130, ...INPUT_STYLE }}
                          />
                          <button
                            className="btn sm primary"
                            onClick={() => changeUserPassword(u.id)}
                          >
                            Save
                          </button>
                          <button
                            className="btn sm ghost"
                            onClick={() => {
                              setPasswordChangeFor(null)
                              setNewPwValue('')
                            }}
                          >
                            <CloseIcon />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            className="btn sm"
                            onClick={() => startEditing(u)}
                          >
                            Edit
                          </button>
                          <button
                            className="btn sm"
                            onClick={() => setPasswordChangeFor(u.id)}
                          >
                            Password
                          </button>
                          {u.id !== user?.id && (
                            <button
                              className="btn sm danger"
                              onClick={() => deleteUser(u.id, u.username)}
                            >
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </SettingsCard>
    </div>
  )
}
