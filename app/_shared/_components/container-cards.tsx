import type { WaterContainer } from '../_lib/water-container.model'
import { ContainerButton } from './button'
import { ActionLink } from './navigation-link'

type ContainerCardsProps = {
  containers: (WaterContainer & { count: number })[]
  onAdd: (container: WaterContainer) => void
}

export function ContainerCards({ containers, onAdd }: ContainerCardsProps) {
  return (
    <>
      {containers.length > 0 && (
        <ul
          aria-label="My containers"
          className="-mx-5 mt-4 flex gap-2.5 overflow-x-auto px-5 py-1 [scrollbar-width:none]"
        >
          {containers.map(({ count, ...container }) => (
            <li key={container.id} className="max-w-60 min-w-25 flex-1">
              <ContainerButton
                variant="card"
                container={container}
                count={count}
                onClick={() => onAdd(container)}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1.5 flex min-h-11 items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {containers.length ? 'Tap one when you finish it' : 'Add the bottle you use most'}
        </p>
        <ActionLink variant="text" href="/containers">
          Edit containers
        </ActionLink>
      </div>
    </>
  )
}
