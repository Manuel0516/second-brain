import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Segmented } from '../../components/Segmented'
import { SettingsCard } from '../../components/SettingsCard'
import { FavoriteEmojiEditor } from '../../components/FavoritesEditor'
import { ToggleRow } from '../../components/ToggleRow'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { apiCall } from '../../lib/api'

const COMMON_TZ = [
  'Europe/Stockholm',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Europe/Madrid',
  'Europe/Rome',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Asia/Kolkata',
  'Australia/Sydney',
  'Pacific/Auckland',
  'UTC',
]

const SegmentControl = Segmented

export function GeneralSettings() {
  const { user, logout } = useAuth()
  const { settings, patch } = useSettings()
  const navigate = useNavigate()

  const [username, setUsername] = useState(user?.username ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileSaved, setProfileSaved] = useState(false)

  const profileDirty = useMemo(
    () => username !== (user?.username ?? '') || email !== (user?.email ?? ''),
    [username, email, user],
  )

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [passwordSaved, setPasswordSaved] = useState(false)

  const saveProfile = useCallback(async () => {
    setProfileSaving(true)
    setProfileError('')
    setProfileSaved(false)
    const body: Record<string, string> = {}
    if (username !== user?.username) body.username = username
    if (email !== user?.email) body.email = email
    if (!Object.keys(body).length) {
      setProfileSaving(false)
      return
    }

    const response = await apiCall('/api/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    if (response.ok) {
      const data = await response.json()
      setUsername(data.username ?? username)
      setEmail(data.email ?? email)
      setProfileSaved(true)
      setTimeout(() => setProfileSaved(false), 2000)
    } else {
      const data = await response.json().catch(() => ({}))
      setProfileError(
        typeof data.detail === 'string'
          ? data.detail
          : 'Failed to update profile',
      )
    }
    setProfileSaving(false)
  }, [username, email, user])

  const savePassword = useCallback(async () => {
    setPasswordError('')
    setPasswordSaved(false)

    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match')
      return
    }
    if (newPassword.length < 10) {
      setPasswordError('Password must be at least 10 characters')
      return
    }

    setPasswordSaving(true)
    const response = await apiCall('/api/auth/password', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    })

    if (response.ok) {
      setPasswordSaved(true)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setTimeout(() => setPasswordSaved(false), 2000)
    } else {
      const data = await response.json().catch(() => ({}))
      setPasswordError(
        typeof data.detail === 'string'
          ? data.detail
          : 'Failed to update password',
      )
    }
    setPasswordSaving(false)
  }, [currentPassword, newPassword, confirmPassword])

  const handleExport = useCallback(async () => {
    const response = await apiCall('/api/settings/export')
    if (response.ok) {
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const filename =
        response.headers
          .get('Content-Disposition')
          ?.match(/filename="?(.+?)"?$/)?.[1] ?? 'secondbrain-export.json'
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
    }
  }, [])

  const handleLogout = useCallback(async () => {
    await logout()
    navigate('/login')
  }, [logout, navigate])

  const hasPasswordChanges =
    currentPassword.length > 0 && newPassword.length > 0

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="settings-header">
        <h1 className="page-title">General</h1>
        <p className="page-subtitle">
          Manage your profile, preferences, and account data.
        </p>
      </div>

      {/* Favourite emojis */}
      <SettingsCard
        title="Favourite emojis"
        description="Shown first in the icon picker, used by calendar events and notes pages."
      >
        <FavoriteEmojiEditor
          emojis={settings.favorite_emojis}
          onChange={(favorite_emojis) => patch({ favorite_emojis })}
        />
      </SettingsCard>

      {/* Profile */}
      <SettingsCard
        title="Profile"
        description="Your username and email address."
        onSave={saveProfile}
        hasChanges={profileDirty}
        saving={profileSaving}
      >
        <div className="settings-field-row" style={{ display: 'grid', gap: 6 }}>
          <label className="field-label" htmlFor="settings-username">
            Username
          </label>
          <input
            className="input"
            id="settings-username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className="settings-field-row" style={{ display: 'grid', gap: 6 }}>
          <label className="field-label" htmlFor="settings-email">
            Email
          </label>
          <input
            className="input"
            id="settings-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        {profileError && (
          <div className="form-error" role="alert">
            {profileError}
          </div>
        )}
        {profileSaved && (
          <div className="form-success" role="status">
            Saved ✓
          </div>
        )}
      </SettingsCard>

      {user?.role !== 'testing' && !user?.is_test_account && (
        <>
          {/* Password */}
          <SettingsCard
            title="Password"
            description="Change your account password."
            onSave={savePassword}
            hasChanges={hasPasswordChanges}
            saving={passwordSaving}
          >
            <div
              className="settings-field-row"
              style={{ display: 'grid', gap: 6 }}
            >
              <label className="field-label" htmlFor="settings-current-pw">
                Current password
              </label>
              <input
                className="input"
                id="settings-current-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </div>
            <div
              className="settings-field-row"
              style={{ display: 'grid', gap: 6 }}
            >
              <label className="field-label" htmlFor="settings-new-pw">
                New password
              </label>
              <input
                className="input"
                id="settings-new-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div
              className="settings-field-row"
              style={{ display: 'grid', gap: 6 }}
            >
              <label className="field-label" htmlFor="settings-confirm-pw">
                Confirm new password
              </label>
              <input
                className="input"
                id="settings-confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            {passwordError && (
              <div className="form-error" role="alert">
                {passwordError}
              </div>
            )}
            {passwordSaved && (
              <div className="form-success" role="status">
                Password updated ✓
              </div>
            )}
          </SettingsCard>
        </>
      )}

      {/* Appearance */}
      <SettingsCard title="Appearance">
        <div className="settings-field-row" style={{ display: 'grid', gap: 6 }}>
          <span className="field-label" id="settings-style-label">
            Style
          </span>
          <div role="group" aria-labelledby="settings-style-label">
            <SegmentControl
              value={settings.visual_style}
              options={['neon', 'monochrome']}
              labels={{ neon: 'Neon', monochrome: 'Monochrome' }}
              onChange={(v) => patch({ visual_style: v })}
            />
          </div>
        </div>
        <div className="settings-field-row" style={{ display: 'grid', gap: 6 }}>
          <span className="field-label" id="settings-theme-label">
            Color mode
          </span>
          <div role="group" aria-labelledby="settings-theme-label">
            <SegmentControl
              value={settings.theme}
              options={['system', 'light', 'dark']}
              labels={{ system: 'System', light: 'Light', dark: 'Dark' }}
              onChange={(v) => patch({ theme: v })}
            />
          </div>
        </div>
      </SettingsCard>

      {/* Preferences */}
      <SettingsCard title="Preferences">
        <div className="settings-field-row" style={{ display: 'grid', gap: 6 }}>
          <label className="field-label" htmlFor="settings-tz">
            Timezone
          </label>
          <select
            className="input"
            id="settings-tz"
            value={settings.timezone}
            onChange={(e) => patch({ timezone: e.target.value })}
            style={{ cursor: 'pointer' }}
          >
            {COMMON_TZ.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
        <ToggleRow
          label="24-hour time format"
          checked={settings.time_format === '24h'}
          onChange={(v) => patch({ time_format: v ? '24h' : '12h' })}
        />
      </SettingsCard>

      {/* Data & account */}
      <SettingsCard title="Data & account">
        <button className="settings-row-button" onClick={handleExport}>
          Export all data
        </button>
        <button
          onClick={handleLogout}
          className="danger settings-row-button-danger"
        >
          Log out
        </button>
      </SettingsCard>
    </div>
  )
}
