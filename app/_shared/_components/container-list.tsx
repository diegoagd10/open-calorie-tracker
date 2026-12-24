import type { ReactNode } from 'react'
import { formatAmount } from '../_lib/water-amount'
import type { WaterContainer } from '../_lib/water-container.model'
import { IconButton, RowButton } from './button'
import { ContainerArt } from './container-art'

type ContainerListProps = {
  containers: WaterContainer[]
  disabled: boolean
  action: ReactNode
  onMove: (from: number, to: number) => void
  onEdit: (container: WaterContainer) => void
}

export function ContainerList({
  containers,
  disabled,
  action,
  onMove,
  onEdit,
}: ContainerListProps) {
  return (
    <>
      <ul aria-label="My containers" className="mt-5 grid gap-3">
        {containers.map((container, index) => {
          const { id, name, shape, size } = container
          return (
            <li
              key={id}
              className="flex min-h-24 items-center rounded-3xl bg-drink/12 py-2 pr-2.5 pl-3"
            >
              <span className="flex w-12 shrink-0 justify-center">
                <ContainerArt shape={shape} size={size} scale={0.85} />
              </span>
              <span className="ml-3 min-w-0 flex-1">
                <span className="line-clamp-2 text-[17px] leading-6 font-semibold">{name}</span>
                <span className="block text-sm text-muted">{formatAmount(size)}</span>
              </span>
              <IconButton
                label={`Move ${name} up`}
                icon="up"
                disabled={disabled || index === 0}
                onClick={() => onMove(index, index - 1)}
              />
              <IconButton
                label={`Move ${name} down`}
                icon="down"
                disabled={disabled || index === containers.length - 1}
                onClick={() => onMove(index, index + 1)}
              />
              <RowButton label={`Edit ${name}`} tone="page" onClick={() => onEdit(container)}>
                Edit
              </RowButton>
            </li>
          )
        })}
      </ul>
      <div className="mt-6 mb-5">{action}</div>
    </>
  )
}
