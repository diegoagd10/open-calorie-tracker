import { FoodArt, FoodTint } from './food-art'

type LunchBoxProps = {
  foods: { key: number; name: string; calories: number }[]
  size: 'day' | 'page' | 'small'
}

export function LunchBox({ foods, size }: LunchBoxProps) {
  const count = foods.length
  const total = foods.reduce((sum, { calories }) => sum + calories, 0)
  const main = foods.reduce<(typeof foods)[number] | undefined>(
    (most, food) => (most && most.calories >= food.calories ? most : food),
    undefined,
  )
  const cells =
    count === 3 ? foods.toSorted((one, other) => +(other === main) - +(one === main)) : foods
  const wide = count % 3 === 0 ? 0 : count % 3 === 1 ? 4 : 2
  return (
    <span
      aria-hidden="true"
      className={
        size === 'small'
          ? 'grid h-20 w-full grid-cols-12 gap-[3px] rounded-2xl border border-b-3 border-tray-edge bg-tray p-[3px]'
          : 'grid w-full grid-cols-12 gap-[7px] rounded-[26px] border border-b-4 border-tray-edge bg-tray p-[7px]'
      }
    >
      {cells.map((food, index) => {
        const { key, name, calories } = food
        const share = total ? calories / total : 0.5
        const columns =
          count === 1
            ? 12
            : count === 2
              ? share > 0.58
                ? 7
                : share < 0.42
                  ? 5
                  : 6
              : count === 3
                ? food === main
                  ? 7
                  : 5
                : index < wide
                  ? 6
                  : 4
        return (
          <span
            key={key}
            className={[
              'relative flex min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden bg-page motion-safe:animate-settle',
              columns === 12
                ? 'col-span-12'
                : columns === 7
                  ? 'col-span-7'
                  : columns === 6
                    ? 'col-span-6'
                    : columns === 5
                      ? 'col-span-5'
                      : 'col-span-4',
              count === 3 && food === main ? 'row-span-2' : '',
              size === 'small'
                ? 'min-h-0 rounded-xl p-0.5'
                : size === 'page'
                  ? 'min-h-26 rounded-[19px] px-1.5 py-2'
                  : count <= 2
                    ? 'min-h-28 rounded-[19px] px-1.5 py-1'
                    : 'min-h-21 rounded-[19px] px-1.5 py-1',
            ].join(' ')}
          >
            <FoodTint name={name} />
            <FoodArt
              name={name}
              size={
                size === 'small'
                  ? 'icon'
                  : count === 1 || (count === 3 && food === main)
                    ? 'main'
                    : 'cell'
              }
            />
            {count > 1 && size !== 'small' && (
              <span className="relative line-clamp-2 max-w-full text-center text-[13px] leading-4 font-semibold text-balance">
                {name}
              </span>
            )}
          </span>
        )
      })}
    </span>
  )
}
