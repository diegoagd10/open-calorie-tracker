import { EntryButton } from './button'

type EntryListProps = {
  label: string
  empty: string
  entries: readonly { id: number; title: string; value: string; time: string; onOpen: () => void }[]
}

export function EntryList({ label, empty, entries }: EntryListProps) {
  if (entries.length === 0)
    return (
      <p className="rounded-2xl border border-dashed border-rule px-5 py-10 text-center text-muted">
        {empty}
      </p>
    )
  return (
    <ul aria-label={label} className="divide-y divide-rule border-y border-rule">
      {entries.map(({ id, title, value, time, onOpen }) => (
        <li key={id}>
          <EntryButton title={title} value={value} time={time} onClick={onOpen} />
        </li>
      ))}
    </ul>
  )
}
