interface Props {
  restCount: number
  restTotal: number
  onSkip: () => void
}

export function RestTimer({ restCount, restTotal, onSkip }: Props) {
  const radius = 28
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - restCount / restTotal)

  return (
    <div className="fit-rest-timer">
      <div
        style={{
          position: 'relative',
          width: '64px',
          height: '64px',
          flexShrink: 0,
        }}
      >
        <svg
          width="64"
          height="64"
          viewBox="0 0 64 64"
          style={{ transform: 'rotate(-90deg)' }}
        >
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="var(--fit-accent-tint)"
            strokeWidth="5"
          />
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="var(--fit-accent)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 1s linear' }}
          />
        </svg>
        <div className="fit-rest-timer-count">{restCount}</div>
      </div>
      <div style={{ flex: 1 }}>
        <div className="fit-rest-timer-title">Rest timer</div>
        <div className="fit-rest-timer-hint">
          {restTotal} seconds · breathe, reset
        </div>
        <button className="fit-rest-timer-skip" onClick={onSkip}>
          Skip rest →
        </button>
      </div>
    </div>
  )
}
