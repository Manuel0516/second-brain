interface Props {
  value: number
  max: number
  label?: string
  sublabel?: string
  color?: string
  height?: number
  showLabel?: boolean
}

export function ProgressBar({
  value,
  max,
  label,
  sublabel,
  color = 'var(--fit-accent)',
  height = 4,
  showLabel = true,
}: Props) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0

  return (
    <div style={{ width: '100%' }}>
      {showLabel && label && <div className="progress-label">{label}</div>}
      <div className="progress-track" style={{ height: `${height}px` }}>
        <div
          className="progress-fill"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
      {sublabel && <div className="progress-meta">{sublabel}</div>}
    </div>
  )
}
