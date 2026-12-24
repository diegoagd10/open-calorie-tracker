type GoalProgressProps = { label: string; value: number; goal: number; unit: string; hint: string }

export function GoalProgress({ label, value, goal, unit, hint }: GoalProgressProps) {
  const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format
  return (
    <section aria-label={label} className="mt-7">
      <p className="text-[17px] text-muted">
        <span className="font-serif text-[40px] leading-10 tracking-[-0.03em] text-ink">
          {format(value)}
        </span>
        {` of ${format(goal)} ${unit}`}
      </p>
      <WaterBar label={`${label} goal`} value={value} goal={goal} size="page" />
      <p className="mt-2 text-sm text-muted">{hint}</p>
    </section>
  )
}

type WaterBarProps = { label: string; value: number; goal: number; size: 'line' | 'page' }

export function WaterBar({ label, value, goal, size }: WaterBarProps) {
  return (
    <progress
      aria-label={label}
      value={value}
      max={goal}
      className={
        size === 'line'
          ? 'mt-1.5 block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-soft [&::-moz-progress-bar]:bg-drink [&::-webkit-progress-bar]:bg-soft [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-drink motion-safe:[&::-webkit-progress-value]:transition-[width] motion-safe:[&::-webkit-progress-value]:duration-400'
          : 'mt-3 block h-2.5 w-full appearance-none overflow-hidden rounded-full bg-soft [&::-moz-progress-bar]:bg-drink [&::-webkit-progress-bar]:bg-soft [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-drink motion-safe:[&::-webkit-progress-value]:transition-[width] motion-safe:[&::-webkit-progress-value]:duration-400'
      }
    />
  )
}
