'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from '@/components/alert'
import { AppHeader, SettingsLink, WeightLink } from '@/components/app-header'
import { DeleteFoodDialog } from '@/components/food/delete-food-dialog'
import { FoodDialog } from '@/components/food/food-dialog'
import { DropIcon, PlusIcon } from '@/components/icons'
import { useLogOut } from '@/components/use-log-out'
import { useWaterDialogs } from '@/components/water/use-water-dialogs'
import {
  DEFAULT_DAILY_GOALS,
  type FoodLogEntry,
  GENERIC_ERROR_MESSAGE,
} from '@open-calorie-tracker/shared'
import { EntryList } from './entry-list'
import { formatLongDay, formatNumber, parseDay } from './format'
import { Summary, WaterSummary } from './summary'
import { type WeekSummaries, useDailySummaries } from './use-daily-summaries'
import { useDailyLog } from './use-daily-log'
import { usePullToRefresh } from './use-pull-to-refresh'
import { type Today, useToday } from './use-today'
import { WeekControls, WeekStrip, weekLabel } from './week-strip'

function Loader() {
  return (
    <output aria-label="Reloading" className="absolute inset-x-0 top-3 z-10 flex justify-center">
      <span className="size-8 animate-spin rounded-full border-[3px] border-line-strong border-t-accent" />
    </output>
  )
}

function AddButtons({ onAddWater, onAddFood }: { onAddWater: () => void; onAddFood: () => void }) {
  return (
    <div className="sticky bottom-0 -mx-4 grid grid-cols-2 gap-3 border-t border-line bg-bg px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:px-8 lg:static lg:col-start-2 lg:row-start-2 lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0">
      <button
        type="button"
        onClick={onAddWater}
        className="flex h-12 items-center justify-center gap-2 rounded-full border border-line bg-surface font-semibold disabled:opacity-60"
      >
        <DropIcon className="size-5 text-water" />
        Add water
      </button>
      <button
        type="button"
        onClick={onAddFood}
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-accent font-semibold text-on-accent disabled:opacity-60"
      >
        <PlusIcon className="size-5" />
        Add food
      </button>
    </div>
  )
}

export function FoodLog() {
  const today = useToday()
  const [selected, setSelected] = useState<string>()
  const [dialogDay, setDialogDay] = useState<Today | null>(null)
  const logOut = useLogOut()
  const day = dialogDay ?? (today === null ? null : { ...today, date: selected ?? today.date })
  const week = useDailySummaries(day)
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <AppHeader logOut={logOut}>
        <WeightLink />
        <SettingsLink />
      </AppHeader>
      <DayLog
        key={`${day?.date} ${day?.timeZone}`}
        day={day}
        today={today?.date}
        summaries={week.summaries}
        onSelect={(date) => setSelected(date === today?.date ? undefined : date)}
        onDialogDay={setDialogDay}
        onWeekChanged={week.reload}
        logOutFailed={logOut.failed}
      />
    </div>
  )
}

function DayLog({
  day,
  today,
  summaries,
  onSelect,
  onDialogDay,
  onWeekChanged,
  logOutFailed,
}: {
  day: Today | null
  today: string | undefined
  summaries: WeekSummaries | undefined
  onSelect: (date: string) => void
  onDialogDay: (date: Today | null) => void
  onWeekChanged: () => Promise<void>
  logOutFailed: boolean
}) {
  const isToday = day?.date === today
  const dailyLog = useDailyLog(day)
  const { log, failed, confirmedWater } = dailyLog
  const reloadDay = dailyLog.reload
  const reload = useCallback(async () => {
    await Promise.all([reloadDay(), onWeekChanged()])
  }, [reloadDay, onWeekChanged])
  const content = useRef<HTMLDivElement>(null)
  const { showLoader } = usePullToRefresh(content, reload)
  const water = useWaterDialogs({
    day: day?.date,
    isToday,
    total: log?.totals.water ?? 0,
    goal: log?.goals.water ?? DEFAULT_DAILY_GOALS.water,
    onConfirmed: dailyLog.confirmWater,
    onChanged: () => void reload(),
  })
  const [foodDialog, setFoodDialog] = useState<{ entry?: FoodLogEntry; deleting?: boolean }>()
  const open = foodDialog !== undefined || water.isOpen
  useEffect(() => {
    onDialogDay(open ? day : null)
  }, [open, day, onDialogDay])
  const calories = {
    total: log?.totals.calories ?? 0,
    goal: log?.goals.calories ?? DEFAULT_DAILY_GOALS.calories,
  }
  const foodChanged = () => {
    setFoodDialog(undefined)
    void reload()
  }

  return (
    <>
      <div className="relative flex flex-1 flex-col">
        {showLoader && <Loader />}
        <div
          ref={content}
          className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 sm:px-8 sm:pt-8"
        >
          <main className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-2 sm:gap-4">
              <div className="flex flex-col gap-1.5 sm:gap-2">
                <h1 className="font-serif text-[40px] leading-none tracking-tight sm:text-5xl">
                  Food Log
                </h1>
                {day !== null && today !== undefined && (
                  <p className="text-[13px] text-muted sm:text-sm">{weekLabel(day.date, today)}</p>
                )}
              </div>
              {day !== null && today !== undefined && (
                <WeekControls date={day.date} today={today} onSelect={onSelect} />
              )}
            </div>
            {day !== null && today !== undefined && (
              <WeekStrip date={day.date} today={today} summaries={summaries} onSelect={onSelect} />
            )}
            {(logOutFailed || (failed && confirmedWater === undefined)) && (
              <Alert>{GENERIC_ERROR_MESSAGE}</Alert>
            )}
            {failed && confirmedWater !== undefined && (
              <Alert>
                Saved {formatNumber(confirmedWater.amount)} fl oz of water. Could not refresh the
                log.{' '}
                <button
                  type="button"
                  className="font-semibold underline"
                  onClick={() => void reloadDay()}
                >
                  Refresh log
                </button>
              </Alert>
            )}
            <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
              {log !== undefined && (
                <div className="flex flex-col gap-4 lg:col-start-2 lg:row-start-1">
                  <Summary goals={log.goals} totals={log.totals} />
                  <WaterSummary goals={log.goals} totals={log.totals} />
                </div>
              )}
              {day !== null && (
                <section
                  aria-labelledby="daily-log-heading"
                  className="flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-span-2 lg:row-start-1"
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 id="daily-log-heading" className="text-lg font-semibold">
                      Daily log
                    </h2>
                    <p className="text-sm text-muted">{formatLongDay(parseDay(day.date))}</p>
                  </div>
                  {log !== undefined && (
                    <EntryList
                      entries={log.entries}
                      onOpenFood={(entry) => setFoodDialog({ entry })}
                      onOpenWater={water.edit}
                    />
                  )}
                </section>
              )}
              {log !== undefined && (
                <AddButtons onAddWater={water.add} onAddFood={() => setFoodDialog({})} />
              )}
            </div>
          </main>
          {day !== null && (
            <footer className="mt-auto border-t border-line py-4 text-xs text-muted">
              Food Log date {day.date} · Time zone {day.timeZone}
            </footer>
          )}
        </div>
      </div>
      {water.dialogs}
      {foodDialog !== undefined && (
        <FoodDialog
          day={day?.date}
          isToday={isToday}
          {...(foodDialog.entry === undefined
            ? {}
            : {
                entry: foodDialog.entry,
                onDelete: () => setFoodDialog({ ...foodDialog, deleting: true }),
              })}
          {...calories}
          onClose={() => setFoodDialog(undefined)}
          onSaved={foodChanged}
        />
      )}
      {foodDialog?.entry !== undefined && foodDialog.deleting === true && (
        <DeleteFoodDialog
          isToday={isToday}
          entry={foodDialog.entry}
          {...calories}
          onKeep={() => setFoodDialog({ ...foodDialog, deleting: false })}
          onDeleted={foodChanged}
        />
      )}
    </>
  )
}
