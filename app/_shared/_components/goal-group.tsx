import type { ReactNode } from 'react'

type GoalGroupProps = { title: string; note: string; children: ReactNode }

export function GoalGroup({ title, note, children }: GoalGroupProps) {
  return (
    <section className="mt-9">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mt-0.5 text-[15px] text-muted">{note}</p>
      <ul aria-label={title} className="mt-4 grid gap-4 lg:grid-cols-2">
        {children}
      </ul>
    </section>
  )
}
