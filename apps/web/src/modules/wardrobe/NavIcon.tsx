import { ICONS, categoryIcon, type IconName } from './navIcons'

const BADGE =
  'M7 3.5h10A3.5 3.5 0 0 1 20.5 7v10a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 17V7A3.5 3.5 0 0 1 7 3.5z'

/** Icon of a sidebar row: a view's own, or the one that fits a category's name.
 *  A name that fits none gets a badge with its first letter. */
export function NavIcon({
  view,
  category = '',
}: {
  view?: IconName
  category?: string
}) {
  const name = view ?? categoryIcon(category)
  const icon: { shape: string; lines?: string } = name
    ? ICONS[name]
    : { shape: BADGE }
  return (
    <svg
      className="wardrobe-nav-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icon.shape} fill="currentColor" fillOpacity="0.16" />
      {icon.lines && <path d={icon.lines} />}
      {!name && (
        <text x="12" y="16.3" textAnchor="middle">
          {[...category.trim()][0]?.toUpperCase()}
        </text>
      )}
    </svg>
  )
}
