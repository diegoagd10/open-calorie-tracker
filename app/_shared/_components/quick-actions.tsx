import type { ReactNode } from 'react'

type QuickActionsProps = { summary: ReactNode; choices: ReactNode; other: ReactNode }

export function QuickActions({ summary, choices, other }: QuickActionsProps) {
  return (
    <div>
      {summary}
      <div className="mt-6 grid gap-2.5">
        <div className="grid grid-cols-3 gap-2.5">{choices}</div>
        {other}
      </div>
    </div>
  )
}
