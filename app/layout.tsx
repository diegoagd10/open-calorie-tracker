import type { ChildrenProps } from './_shared/_lib/children-props.model'

export const metadata = { title: 'Open Calorie Tracker' }

export default function RootLayout({ children }: ChildrenProps) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
