import type { ReactNode } from 'react'

type SectionProps = { title: string; description: string; action: ReactNode; children?: ReactNode }

export function Section({ title, description, action, children }: SectionProps) {
  return (
    <div className="mt-7 border-t border-rule pt-7 sm:mt-10 sm:pt-9">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.035em]">{title}</h2>
            <p className="mt-1.5 text-[15px] text-muted sm:text-base">{description}</p>
          </div>
          {action}
        </div>
        {children}
      </div>
    </div>
  )
}
