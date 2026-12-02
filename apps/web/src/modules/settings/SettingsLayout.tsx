import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { AppRail } from '../../components/AppRail'
import { IconButton } from '../../components/IconButton'
import { SidebarShell } from '../../components/SidebarShell'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { CloseIcon } from '../../components/CloseIcon'
import './settings.css'

function SettingsSkeleton() {
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'grid', gap: 8 }}>
        <div className="skeleton" style={{ height: 22, width: 160 }} />
        <div className="skeleton" style={{ height: 14, width: 280 }} />
      </div>
      {[0, 1, 2].map((card) => (
        <div className="settings-skeleton-card" key={card}>
          <div className="skeleton" style={{ height: 14, width: 140 }} />
          <div className="skeleton settings-skeleton-line" />
          <div className="skeleton settings-skeleton-line-short" />
        </div>
      ))}
    </div>
  )
}

const NAV_ITEMS = [
  { to: '/settings/general', label: 'General', disabled: false },
  { to: '/settings/calendar', label: 'Calendar', disabled: false },
  { to: '/settings/fitness', label: 'Fitness', disabled: false },
  { to: '/settings/wardrobe', label: 'Wardrobe', disabled: false },
  { to: '/settings/food', label: 'Food', disabled: false },
  { to: '/settings/notes', label: 'Notes', disabled: false },
  { to: '/settings/ai', label: 'AI assistant', disabled: false },
  { to: '/settings/security', label: 'Security', disabled: true },
]

export function SettingsLayout() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { loading } = useSettings()
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 800,
  )
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 800,
  )

  useEffect(() => {
    const media = window.matchMedia('(max-width: 800px)')
    const update = () => setIsMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  // On mobile, close both sidebar and rail when toggling
  const toggleSidebar = () => {
    setSidebarOpen((open) => !open)
  }

  return (
    <div className="app-page">
      {/* On mobile, hide rail when sidebar is closed */}
      {(!isMobile || sidebarOpen) && (
        <AppRail active="settings" onNavigate={navigate} />
      )}

      <div
        style={{
          flex: 1,
          display: 'flex',
          overflow: 'hidden',
          minWidth: 0,
          position: 'relative',
        }}
      >
        {/* Settings nav sidebar */}
        <SidebarShell
          as="nav"
          title="Settings"
          open={sidebarOpen}
          className="settings-nav"
          ariaLabel="Settings navigation"
          actions={
            <>
              <IconButton
                icon={<CloseIcon size={16} />}
                label="Close settings navigation"
                onClick={() => setSidebarOpen(false)}
                size="sm"
                className="sidebar-close"
              />
            </>
          }
        >
          <div
            style={{ display: 'grid', gap: 2, flex: 1, alignContent: 'start' }}
          >
            {NAV_ITEMS.map((item) =>
              item.disabled ? (
                <div
                  key={item.to}
                  className="settings-nav-item disabled settings-nav-disabled"
                >
                  <span>{item.label}</span>
                  <span className="integration-status">Soon</span>
                </div>
              ) : (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/settings/general'}
                  className={({ isActive }) =>
                    `settings-nav-item ${isActive ? 'active' : ''}`
                  }
                >
                  <span>{item.label}</span>
                </NavLink>
              ),
            )}
          </div>

          {/* Admin nav — only visible to admins, at the bottom */}
          {user?.role === 'admin' && (
            <>
              <div className="settings-nav-divider" />
              <NavLink
                to="/settings/admin"
                end
                className={({ isActive }) =>
                  `settings-nav-item ${isActive ? 'active' : ''}`
                }
              >
                <span>Admin</span>
              </NavLink>
            </>
          )}
        </SidebarShell>
        {sidebarOpen && (
          <div
            className="sidebar-backdrop"
            role="presentation"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Main content */}
        <div
          className="settings-main"
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            minWidth: 0,
          }}
        >
          {/* Topbar with toggle button + title + account name */}
          <div className="settings-topbar">
            <button
              onClick={toggleSidebar}
              aria-label={sidebarOpen ? 'Hide navigation' : 'Show navigation'}
              aria-pressed={sidebarOpen}
              className="cal-toolbar-button"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
                <path d="M7.5 3.5v13" />
              </svg>
            </button>
            <h2 className="settings-topbar-title">Settings</h2>
            {user?.username && (
              <span className="settings-topbar-meta">{user.username}</span>
            )}
          </div>

          {/* Scrollable content area */}
          <div
            className="settings-content"
            style={{
              flex: 1,
              maxWidth: 760,
              overflow: 'auto',
              minWidth: 0,
            }}
          >
            {loading ? <SettingsSkeleton /> : <Outlet />}
          </div>
        </div>
      </div>
    </div>
  )
}
