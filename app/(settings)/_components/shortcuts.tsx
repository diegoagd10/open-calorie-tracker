import { desc, eq } from 'drizzle-orm'
import { ShortcutCards } from '../../_shared/_components/shortcut-cards'
import { currentDay } from '../../_shared/_lib/current-day'
import { database } from '../../_shared/_lib/database'
import { formatNumber } from '../../_shared/_lib/formatters'
import { goalsOn } from '../../_shared/_lib/goals'
import { ownerId } from '../../_shared/_lib/owner-id'
import { recipe, weighIn } from '../../_shared/_lib/schema'

const LAST_DAY = '9999-12-31'

export async function Shortcuts() {
  const userId = await ownerId()
  const db = await database()
  const [[last], recipes] = await db.batch([
    db
      .select({ weight: weighIn.weight })
      .from(weighIn)
      .where(eq(weighIn.userId, userId))
      .orderBy(desc(weighIn.date))
      .limit(1),
    db.select({ id: recipe.id }).from(recipe).where(eq(recipe.userId, userId)),
  ])
  const goals = await goalsOn(userId, (await currentDay())?.date ?? LAST_DAY)
  const calories = goals.find(({ measure }) => measure === 'calories')
  return (
    <ShortcutCards
      label="Your tracker"
      cards={[
        {
          href: '/weight',
          icon: 'weight',
          title: 'Weight',
          detail: last ? `${last.weight} lb` : 'Not logged',
        },
        {
          href: '/goals',
          icon: 'goals',
          title: 'Goals',
          detail: calories ? `${formatNumber(calories.amount)} kcal` : 'Not set',
        },
        {
          href: '/recipes',
          icon: 'recipes',
          title: 'Recipes',
          detail: `${recipes.length} saved`,
        },
      ]}
    />
  )
}
