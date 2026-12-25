import type { ReactNode } from 'react'
import { StepButton } from './button'
import { PortionPicker } from './container-picker'

type GoalCardProps = {
  label: string
  tone: 'kcal' | 'drink' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar' | 'sodium'
  amount: string
  unit: string
  following: boolean
  options: { label: string; value: string }[]
  value: string
  onLess: () => void
  onMore: () => void
  onPick: (value: string) => void
  children: ReactNode
}

export function GoalCard({
  label,
  tone,
  amount,
  unit,
  following,
  options,
  value,
  onLess,
  onMore,
  onPick,
  children,
}: GoalCardProps) {
  return (
    <li
      aria-label={`${label}, ${amount} ${unit}`}
      className={[
        'flex flex-col justify-between gap-5 rounded-3xl p-5 transition-colors',
        !following
          ? 'border border-rule'
          : tone === 'kcal'
            ? 'border border-transparent bg-kcal/14'
            : tone === 'drink'
              ? 'border border-transparent bg-drink/14'
              : tone === 'protein'
                ? 'border border-transparent bg-protein/14'
                : tone === 'carbs'
                  ? 'border border-transparent bg-carbs/14'
                  : tone === 'fat'
                    ? 'border border-transparent bg-fat/14'
                    : tone === 'fiber'
                      ? 'border border-transparent bg-fiber/14'
                      : tone === 'sugar'
                        ? 'border border-transparent bg-sugar/14'
                        : 'border border-transparent bg-sodium/14',
      ].join(' ')}
    >
      <div className="flex items-center gap-3">
        <h3 className="flex min-w-0 flex-1 items-center gap-2.5 text-lg font-semibold">
          <span
            className={
              tone === 'kcal'
                ? 'size-3.5 shrink-0 rounded-full bg-kcal'
                : tone === 'drink'
                  ? 'size-3.5 shrink-0 rounded-full bg-drink'
                  : tone === 'protein'
                    ? 'size-3.5 shrink-0 rounded-full bg-protein'
                    : tone === 'carbs'
                      ? 'size-3.5 shrink-0 rounded-full bg-carbs'
                      : tone === 'fat'
                        ? 'size-3.5 shrink-0 rounded-full bg-fat'
                        : tone === 'fiber'
                          ? 'size-3.5 shrink-0 rounded-full bg-fiber'
                          : tone === 'sugar'
                            ? 'size-3.5 shrink-0 rounded-full bg-sugar'
                            : 'size-3.5 shrink-0 rounded-full bg-sodium'
            }
          />
          {label}
        </h3>
        <StepButton label={`Less ${label}`} icon="less" disabled={!following} onClick={onLess} />
        <p aria-live="polite" className="w-20 text-center">
          <span
            className={
              following
                ? 'block font-serif text-[27px] leading-7'
                : 'block font-serif text-[27px] leading-7 text-muted'
            }
          >
            {amount}
          </span>
          <span className="mt-0.5 block text-[13px] leading-4 text-muted">{unit}</span>
        </p>
        <StepButton label={`More ${label}`} icon="more" disabled={!following} onClick={onMore} />
      </div>
      <PortionPicker
        label={`${label} goal`}
        options={options}
        value={value}
        disabled={false}
        onChange={onPick}
      />
      {children}
    </li>
  )
}
