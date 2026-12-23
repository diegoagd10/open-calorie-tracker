import type { ChildrenProps } from '../_lib/children-props.model'

export function Stack({ children }: ChildrenProps) {
  return <div className="mt-7 flex flex-col gap-7 sm:mt-9">{children}</div>
}
