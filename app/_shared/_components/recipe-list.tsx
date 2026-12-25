import { IconButton, LogButton } from './button'
import { LunchBox } from './lunch-box'

type RecipeListProps = {
  label: string
  empty: string
  recipes: {
    key: string
    name: string
    detail: string
    foods: { key: number; name: string; calories: number }[]
    onLog: () => void
    onDelete: () => void
  }[]
}

export function RecipeList({ label, empty, recipes }: RecipeListProps) {
  if (!recipes.length) return <p className="py-10 text-center text-muted">{empty}</p>
  return (
    <ul aria-label={label} className="mt-6 grid gap-9">
      {recipes.map(({ key, name, detail, foods, onLog, onDelete }) => (
        <li key={key}>
          <LunchBox foods={foods} size="page" />
          <div className="mt-3 flex items-center gap-2 pl-1">
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-semibold text-balance">{name}</h2>
              <p className="text-sm text-muted">{detail}</p>
            </div>
            <IconButton label={`Delete ${name}`} icon="delete" onClick={onDelete} />
            <LogButton label={`Log ${name}`} onClick={onLog}>
              Log
            </LogButton>
          </div>
        </li>
      ))}
    </ul>
  )
}
