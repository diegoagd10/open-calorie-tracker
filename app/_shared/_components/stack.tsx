import type { ChildrenProps } from '../_lib/children-props.model'

export function PickGrid({ children }: ChildrenProps) {
  return <div className="mt-5 grid grid-cols-3 items-start gap-x-4 gap-y-5">{children}</div>
}

export function RowList({ children }: ChildrenProps) {
  return <div className="mt-7 divide-y divide-rule border-y border-rule">{children}</div>
}

export function ComposerSpace({ children }: ChildrenProps) {
  return <div className="pb-24">{children}</div>
}
