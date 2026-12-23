import Link from 'next/link'
import { AppBar } from '../../_shared/_components/app-bar'
import { Appearance } from '../_components/appearance'
import { LogOutButton } from '../_components/log-out-button'

export const metadata = { title: 'Settings · Open Calorie Tracker' }

export default function SettingsPage() {
  return (
    <>
      <AppBar />
      <main className="mx-auto max-w-3xl px-5 pt-5 pb-12 sm:px-8 sm:pt-10">
        <Link
          prefetch={false}
          href="/"
          className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[15px] font-medium text-accent transition-colors hover:bg-soft"
        >
          <svg
            viewBox="0 0 20 20"
            aria-hidden="true"
            className="size-5"
            stroke="currentColor"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M17 10H3m6-6-6 6 6 6" />
          </svg>
          Back to home
        </Link>
        <h1 className="mt-3 mb-7 border-b border-ink/60 pb-6 font-serif text-[42px] leading-tight tracking-[-0.035em] sm:mt-5 sm:mb-9 sm:text-[54px]">
          Settings
        </h1>
        <Appearance />
        <div className="mt-7 border-t border-rule pt-7 sm:mt-10 sm:pt-9">
          <LogOutButton />
        </div>
      </main>
    </>
  )
}
