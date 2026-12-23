import type { ReactNode } from 'react'

type GoalProgressProps = {
  label: string
  value: number
  goal: number
  unit: string
  action: ReactNode
}

export function GoalProgress({ label, value, goal, unit, action }: GoalProgressProps) {
  return (
    <section
      aria-label={label}
      className="grid gap-5 rounded-2xl border border-rule p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-8 sm:p-7"
    >
      <div>
        <h2 className="text-xl font-semibold tracking-[-0.035em]">{label}</h2>
        <p className="mt-2 text-muted">
          <span className="font-serif text-[42px] leading-none tracking-[-0.035em] text-ink">
            {new Intl.NumberFormat('en-US').format(value)}
          </span>
          {` / ${goal} ${unit}`}
        </p>
        <progress
          aria-label={`${label} goal`}
          value={value}
          max={goal}
          className="mt-4 block h-2.5 w-full appearance-none overflow-hidden rounded-full bg-soft [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-soft [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-accent"
        />
      </div>
      <div className="sm:w-44">{action}</div>
    </section>
  )
}
