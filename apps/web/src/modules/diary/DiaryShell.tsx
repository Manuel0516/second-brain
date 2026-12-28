import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppRail } from '../../components/AppRail'
import { CloseIcon } from '../../components/CloseIcon'
import { IconButton } from '../../components/IconButton'
import { SidebarShell } from '../../components/SidebarShell'
import '../notes/notes.css'
import './diary.css'

/** Rail, sidebar and top bar around a page. On small screens the first two are a drawer. */
export function DiaryShell({
  title,
  sidebar,
  action,
  children,
}: {
  title: string
  sidebar: ReactNode
  /** The page's main button, at the end of the top bar. */
  action: ReactNode
  children: ReactNode
}) {
  const navigate = useNavigate()
  const { key } = useLocation()
  const [shownKey, setShownKey] = useState(key)
  const [isDrawer, setIsDrawer] = useState(() => window.innerWidth <= 800)
  const [open, setOpen] = useState(() => window.innerWidth > 800)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 800px)')
    const update = () => {
      setIsDrawer(media.matches)
      setOpen(!media.matches)
    }
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  // Going somewhere closes the drawer.
  if (key !== shownKey) {
    setShownKey(key)
    if (isDrawer) setOpen(false)
  }

  return (
    <div className="notes-shell">
      {(!isDrawer || open) && <AppRail active="diary" onNavigate={navigate} />}
      <div className="notes-workspace">
        <SidebarShell
          title="Diary"
          open={open}
          actions={
            <IconButton
              icon={<CloseIcon size={16} />}
              label="Close navigation"
              onClick={() => setOpen(false)}
              size="md"
              className="sidebar-close"
            />
          }
        >
          {sidebar}
        </SidebarShell>
        {open && (
          <div
            className="sidebar-backdrop"
            role="presentation"
            onClick={() => setOpen(false)}
          />
        )}
        <div className="notes-main">
          <div className="notes-topbar diary-topbar">
            <button
              type="button"
              className="notes-nav-btn"
              aria-label={open ? 'Hide navigation' : 'Show navigation'}
              aria-pressed={open}
              onClick={() => setOpen((value) => !value)}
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
            <h2 className="notes-topbar-title">{title}</h2>
            {action}
          </div>
          <section className="notes-canvas">{children}</section>
        </div>
      </div>
    </div>
  )
}
