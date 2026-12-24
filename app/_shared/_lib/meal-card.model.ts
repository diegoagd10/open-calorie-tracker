export type MealCard = {
  key: string
  href: string | undefined
  title: string
  calories: string
  time: string
  foods: { key: number; name: string; calories: number }[]
  note: string
  onRetry: (() => void) | undefined
  onDismiss: (() => void) | undefined
}
