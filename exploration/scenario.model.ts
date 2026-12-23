export type Choose = <Option extends string | number | boolean>(
  what: string,
  options: readonly Option[],
) => Option

export type Scenario = {
  name: string
  rule: string
  run: (choose: Choose, presses: number) => Promise<string | undefined>
}

export type Exploration = {
  orders: number
  broken: number
  shortest: { steps: string[]; problem: string } | undefined
}
