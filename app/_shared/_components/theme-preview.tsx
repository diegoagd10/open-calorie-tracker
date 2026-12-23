type ThemePreviewProps = { theme: 'System' | 'Light' | 'Dark' }

export function ThemePreview({ theme }: ThemePreviewProps) {
  return (
    <svg viewBox="0 0 160 112" className="h-full w-full" preserveAspectRatio="none">
      {['Light', 'Dark'].map((mode) => (
        <g
          key={mode}
          className={mode === 'Light' ? 'scheme-light' : 'scheme-dark'}
          clipPath={mode === 'Dark' && theme === 'System' ? 'url(#half)' : undefined}
          visibility={theme === mode || theme === 'System' ? 'visible' : 'hidden'}
        >
          <rect width="160" height="112" className="fill-page" />
          <rect x="12" y="13" width="48" height="5" rx="2.5" className="fill-ink" />
          <rect x="12" y="30" width="62" height="69" rx="7" className="fill-forest" />
          <path
            d="M27 70a20 20 0 1 1 32 0"
            fill="none"
            strokeWidth="4"
            strokeDasharray="3 2"
            className="stroke-gold"
          />
          <path d="M25 85h36" strokeWidth="4" className="stroke-water" />
          <path d="M86 38h32m-32 35h32" strokeWidth="5" className="stroke-ink" />
          <path d="M86 50h60M86 59h52M86 85h60M86 94h52" strokeWidth="3" className="stroke-muted" />
        </g>
      ))}
      {theme === 'System' && (
        <defs>
          <clipPath id="half">
            <rect x="80" width="80" height="112" />
          </clipPath>
        </defs>
      )}
    </svg>
  )
}
