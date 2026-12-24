import { Dot } from './day-totals'
import { LunchBox } from './lunch-box'

type MealSummaryProps = {
  foods: { key: number; name: string; calories: number }[]
  calories: string
  nutrients: {
    label: string
    value: string
    unit: string
    tone: 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar' | 'sodium'
  }[]
}

export function MealSummary({ foods, calories, nutrients }: MealSummaryProps) {
  return (
    <div className="mt-6">
      <div className={foods.length > 1 ? 'mx-auto max-w-md' : 'mx-auto w-44'}>
        <LunchBox foods={foods} size="page" />
      </div>
      <p className="mt-6 text-center text-muted">
        <span className="font-serif text-4xl text-ink">{calories}</span> kcal
      </p>
      <ul className="mt-2 flex flex-wrap justify-center gap-x-5 text-[15px]">
        {nutrients.map(({ label, value, unit, tone }) => (
          <li key={label} className="flex items-center gap-1.5">
            <Dot tone={tone} />
            {label}{' '}
            <strong className="font-semibold">
              {value} {unit}
            </strong>
          </li>
        ))}
      </ul>
    </div>
  )
}
