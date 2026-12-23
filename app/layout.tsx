import localFont from 'next/font/local'
import type { ChildrenProps } from './_shared/_lib/children-props.model'
import './globals.css'

const sans = localFont({
  src: '../node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-standard-normal.woff2',
  weight: '100 1000',
  variable: '--sans',
})

const serif = localFont({
  src: '../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-standard-normal.woff2',
  weight: '200 900',
  variable: '--serif',
  adjustFontFallback: 'Times New Roman',
})

export const metadata = { title: 'Open Calorie Tracker' }

const applyAppearance = `try {
  const theme = localStorage.getItem('appearance')
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
} catch {}`

export default function RootLayout({ children }: ChildrenProps) {
  return (
    <html
      lang="en"
      data-theme="system"
      suppressHydrationWarning
      className={`${sans.variable} ${serif.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: applyAppearance }} />
      </head>
      <body className="bg-page text-ink font-sans antialiased">{children}</body>
    </html>
  )
}
