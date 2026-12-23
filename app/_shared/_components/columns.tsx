import type { ChildrenProps } from '../_lib/children-props.model'

export function Columns({ children }: ChildrenProps) {
  return <div className="mt-8 grid gap-9 sm:grid-cols-2 sm:gap-12">{children}</div>
}
