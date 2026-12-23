type RuledListProps = { items: string[] }

export function RuledList({ items }: RuledListProps) {
  return (
    <ul className="mb-4 divide-y divide-rule border-y border-rule text-center">
      {items.map((item) => (
        <li key={item} className="py-4 text-[15px] text-muted sm:text-base">
          {item}
        </li>
      ))}
    </ul>
  )
}
