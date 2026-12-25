import type { ReactNode } from 'react'
import type { ChildrenProps } from '../_lib/children-props.model'
import { FoodArt } from './food-art'

type FormProps = { variant: 'page' | 'panel'; onSubmit: () => void; children: ReactNode }

export function Form({ variant, onSubmit, children }: FormProps) {
  return (
    <form
      noValidate
      action={onSubmit}
      className={
        variant === 'panel'
          ? 'mt-7 grid gap-5 rounded-3xl bg-soft p-5 motion-safe:animate-rise'
          : 'mt-6 grid gap-6'
      }
    >
      {children}
    </form>
  )
}

export function FieldGrid({ children }: ChildrenProps) {
  return <div className="grid grid-cols-2 items-start gap-3">{children}</div>
}

export function FormActions({ children }: ChildrenProps) {
  return <div className="mt-7 grid grid-cols-2 gap-3">{children}</div>
}

type FormTitleProps = { food: string; detail: string; calories: string }

export function FormTitle({ food, detail, calories }: FormTitleProps) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-2.5 text-xl font-semibold">
          <FoodArt name={food} size="row" />
          {food}
        </h2>
        <p className="shrink-0 font-serif text-2xl">{calories} kcal</p>
      </div>
      <p className="mt-1 text-sm text-muted">{detail}</p>
    </div>
  )
}

type FormHeadingProps = { children: string }

export function FormHeading({ children }: FormHeadingProps) {
  return <h2 className="text-lg font-semibold">{children}</h2>
}
