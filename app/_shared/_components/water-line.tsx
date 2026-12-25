import Link from 'next/link'
import type { WaterContainer } from '../_lib/water-container.model'
import { ContainerButton } from './button'
import { WaterBar } from './goal-progress'

type WaterLineProps = {
  href: string
  amount: string
  value: number
  goal: number
  container: WaterContainer | undefined
  onAdd: (container: WaterContainer) => void
}

export function WaterLine({ href, amount, value, goal, container, onAdd }: WaterLineProps) {
  return (
    <section
      aria-label="Water"
      className="mt-4 flex items-center gap-2 rounded-2xl border border-rule pr-1.5"
    >
      <Link
        prefetch={false}
        href={href}
        aria-label={`Water, ${amount}. See and edit`}
        className="flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-2xl px-3.5 transition-colors hover:bg-soft"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-5 shrink-0 text-drink"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        >
          <path d="M12 3c4 5 6.500 8 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 11 8 8 12 3z" />
        </svg>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2 text-[15px] whitespace-nowrap">
            <span className="font-semibold">Water</span>
            <span className="text-sm text-muted">{amount}</span>
          </span>
          <WaterBar label="Water goal" value={value} goal={goal} size="line" />
        </span>
      </Link>
      {container && (
        <ContainerButton
          variant="line"
          container={container}
          count={0}
          onClick={() => onAdd(container)}
        />
      )}
    </section>
  )
}
