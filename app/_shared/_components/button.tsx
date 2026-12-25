import { type ReactNode, useState } from 'react'
import { formatAmount } from '../_lib/water-amount'
import type { WaterContainer } from '../_lib/water-container.model'
import { ContainerArt } from './container-art'
import { FoodArt } from './food-art'
import { Spinner } from './spinner'

type ButtonProps = {
  type?: 'button' | 'submit'
  variant?: 'primary' | 'secondary' | 'danger'
  icon?: 'passkey' | 'log-out' | 'add'
  pending?: boolean
  disabled?: boolean
  onClick?: () => void
  children: string
}

export function Button({
  type = 'button',
  variant = 'primary',
  icon,
  pending = false,
  disabled = false,
  onClick,
  children,
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={pending}
      disabled={pending || disabled}
      onClick={onClick}
      className={
        variant === 'primary'
          ? 'flex min-h-14 w-full items-center justify-center gap-2.5 rounded-full bg-action px-4 text-[15px] font-semibold text-on-action transition-colors enabled:hover:bg-action-hover disabled:opacity-80 sm:text-base'
          : variant === 'secondary'
            ? 'flex min-h-12 items-center justify-center gap-2 rounded-full border border-muted px-5 text-[15px] font-semibold transition-colors hover:bg-soft disabled:text-muted'
            : 'flex min-h-12 items-center justify-center gap-2 rounded-full border border-error px-5 text-[15px] font-semibold text-error transition-colors hover:bg-error-bg disabled:opacity-80'
      }
    >
      {pending ? (
        <Spinner />
      ) : icon === 'passkey' ? (
        <PasskeyIcon />
      ) : icon === 'log-out' ? (
        <LogOutIcon />
      ) : icon === 'add' ? (
        <AddIcon />
      ) : null}
      {children}
    </button>
  )
}

type ContainerButtonProps = {
  variant: 'card' | 'line'
  container: Omit<WaterContainer, 'id'>
  count: number
  onClick: () => void
}

export function ContainerButton({ variant, container, count, onClick }: ContainerButtonProps) {
  const [sips, setSips] = useState(0)
  const { name, shape, size } = container
  return (
    <button
      type="button"
      aria-label={`Add ${name}, ${formatAmount(size)}${count > 0 ? `, ${count} today` : ''}`}
      onClick={() => {
        setSips(sips + 1)
        onClick()
      }}
      className={
        variant === 'card'
          ? 'relative flex h-full w-full flex-col items-center rounded-3xl bg-drink/12 px-2 pt-4 pb-2.5 transition-transform active:scale-95'
          : 'flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-soft pr-3.5 pl-2.5 text-[15px] font-semibold transition-transform active:scale-95'
      }
    >
      {variant === 'card' ? (
        <>
          {count > 0 && (
            <span
              key={count}
              className="absolute top-2 right-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-action px-1.5 text-sm font-semibold text-on-action motion-safe:animate-reveal"
            >
              {count}
            </span>
          )}
          <span className="flex h-21 items-end">
            <ContainerArt shape={shape} size={size} scale={1} sips={sips} />
          </span>
          <span className="mt-2.5 line-clamp-1 text-[15px] leading-5 font-semibold break-all">
            {name}
          </span>
          <span className="mt-2 flex min-h-8 w-full items-center justify-center gap-1 rounded-full bg-page text-sm font-semibold whitespace-nowrap">
            + {formatAmount(size)}
          </span>
        </>
      ) : (
        <>
          <ContainerArt shape={shape} size={size} scale={0.45} sips={sips} />+ {size}
        </>
      )}
    </button>
  )
}

type RowButtonProps = {
  label: string
  tone: 'soft' | 'page'
  onClick: () => void
  children: string
}

export function RowButton({ label, tone, onClick, children }: RowButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={
        tone === 'soft'
          ? 'min-h-11 shrink-0 rounded-full bg-soft px-4 text-[15px] font-semibold transition-colors hover:bg-rule'
          : 'min-h-11 shrink-0 rounded-full bg-page px-4 text-[15px] font-semibold transition-colors hover:bg-soft'
      }
    >
      {children}
    </button>
  )
}

type IconButtonProps = {
  label: string
  icon: 'delete' | 'up' | 'down'
  disabled?: boolean
  onClick: () => void
}

export function IconButton({ label, icon, disabled = false, onClick }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={
        icon === 'delete'
          ? 'flex size-11 shrink-0 items-center justify-center rounded-full text-error transition-colors hover:bg-error-bg'
          : 'flex size-11 shrink-0 items-center justify-center rounded-full transition-colors enabled:hover:bg-page disabled:cursor-default disabled:opacity-30'
      }
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d={
            icon === 'delete'
              ? 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'
              : icon === 'up'
                ? 'm6 15 6-6 6 6'
                : 'm6 9 6 6 6-6'
          }
        />
      </svg>
    </button>
  )
}

type LogButtonProps = { label: string; onClick: () => void; children: string }

export function LogButton({ label, onClick, children }: LogButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="min-h-12 shrink-0 rounded-full bg-action px-6 font-semibold text-on-action transition-colors hover:bg-action-hover"
    >
      {children}
    </button>
  )
}

type StepButtonProps = {
  label: string
  icon: 'less' | 'more'
  disabled: boolean
  onClick: () => void
}

export function StepButton({ label, icon, disabled, onClick }: StepButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-12 shrink-0 items-center justify-center rounded-full bg-page transition-colors enabled:hover:bg-soft disabled:cursor-default disabled:opacity-35"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      >
        <path d={icon === 'less' ? 'M5 12h14' : 'M12 5v14M5 12h14'} />
      </svg>
    </button>
  )
}

type TextButtonProps = {
  tone: 'accent' | 'error' | 'muted'
  focused?: boolean
  onClick: () => void
  children: string
}

export function TextButton({ tone, focused = false, onClick, children }: TextButtonProps) {
  return (
    <button
      type="button"
      autoFocus={focused}
      onClick={onClick}
      className={
        tone === 'accent'
          ? 'min-h-11 rounded-full px-3 text-[15px] font-semibold text-accent transition-colors hover:bg-soft'
          : tone === 'error'
            ? 'min-h-11 rounded-full px-3 text-[15px] font-semibold text-error transition-colors hover:bg-error-bg'
            : 'min-h-11 rounded-full px-3 text-[15px] font-semibold text-muted transition-colors hover:bg-soft'
      }
    >
      {children}
    </button>
  )
}

type IngredientButtonProps = {
  name: string
  servings: string
  calories: string
  onClick: () => void
}

export function IngredientButton({ name, servings, calories, onClick }: IngredientButtonProps) {
  return (
    <button
      type="button"
      aria-label={`Change ${name}`}
      onClick={onClick}
      className="flex min-h-17 w-full items-center gap-3.5 text-left transition-colors hover:bg-soft"
    >
      <FoodArt name={name} size="row" />
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-medium">{name}</span>
        <span className="text-sm text-muted">{servings}</span>
      </span>
      <span className="text-sm text-muted">
        <span className="font-serif text-[21px] text-ink">{calories}</span> kcal
      </span>
    </button>
  )
}

type SuggestionButtonProps = {
  food: string | undefined
  container: Pick<WaterContainer, 'shape' | 'size'> | undefined
  title: string
  detail: string
  onClick: () => void
}

export function SuggestionButton({
  food,
  container,
  title,
  detail,
  onClick,
}: SuggestionButtonProps) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-3.5 rounded-2xl px-2 text-left transition-colors hover:bg-soft"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-soft text-accent">
        {container ? (
          <ContainerArt shape={container.shape} size={container.size} scale={0.45} />
        ) : food === undefined ? (
          <AddIcon />
        ) : (
          <FoodArt name={food} size="icon" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block text-base font-semibold">{title}</span>
        <span className="text-sm text-muted">{detail}</span>
      </span>
    </button>
  )
}

type PickButtonProps = { label: string; picked: boolean; onClick: () => void; children: ReactNode }

export function PickButton({ label, picked, onClick, children }: PickButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      aria-label={label}
      onClick={onClick}
      className="group w-full text-sm leading-5 font-semibold"
    >
      <span className="mb-2.5 block rounded-2xl outline-accent group-aria-pressed:outline-3 group-aria-pressed:outline-offset-3">
        {children}
      </span>
      {label}
    </button>
  )
}

type SendButtonProps = { label: string; disabled: boolean }

export function SendButton({ label, disabled }: SendButtonProps) {
  return (
    <button
      type="submit"
      aria-label={label}
      disabled={disabled}
      className="flex size-12 shrink-0 items-center justify-center rounded-full bg-action text-on-action transition-colors enabled:hover:bg-action-hover disabled:cursor-default disabled:opacity-35"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 19V5M6 11l6-6 6 6" />
      </svg>
    </button>
  )
}

function AddIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function PasskeyIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-[22px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="7" r="4" />
      <path d="M2 20v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 2.5.55" />
      <circle cx="18.5" cy="12.5" r="3.2" />
      <path d="M18.5 16v6m0-3.5h2m-2 3h1.5" />
    </svg>
  )
}

function LogOutIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m0-8h11m-5-5 5 5-5 5" />
    </svg>
  )
}
