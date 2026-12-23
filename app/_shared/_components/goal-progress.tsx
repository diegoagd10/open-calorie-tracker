type GoalProgressProps = { label: string; value: number; goal: number; unit: string }

export function GoalProgress({ label, value, goal, unit }: GoalProgressProps) {
  const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format
  return (
    <section aria-label={label}>
      <h2 className="text-xl font-semibold tracking-[-0.035em]">{label}</h2>
      <p className="mt-3 flex items-baseline justify-between gap-4 text-muted">
        <span>
          <span className="font-serif text-[64px] leading-none tracking-[-0.035em] text-ink">
            {format(value)}
          </span>
          {` / ${format(goal)} ${unit}`}
        </span>
        <span className="text-[15px]">
          {value < goal ? `${format(goal - value)} to go` : 'Goal reached'}
        </span>
      </p>
      <progress
        aria-label={`${label} goal`}
        value={value}
        max={goal}
        className="mt-5 block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-soft [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-soft [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-accent motion-safe:[&::-webkit-progress-value]:transition-[width] motion-safe:[&::-webkit-progress-value]:duration-400 motion-safe:[&::-webkit-progress-value]:ease-out"
      />
    </section>
  )
}
