import type { ChildrenProps } from '../_lib/children-props.model'

export function Alert({ children }: ChildrenProps) {
  return <p role="alert">{children}</p>
}
