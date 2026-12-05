export const hasAtMostDecimals = (decimals: number) => {
  const pattern = new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`)
  return (value: number) => pattern.test(String(value))
}

export const hasAtMostOneDecimal = hasAtMostDecimals(1)

export const filterDecimalInput = (previous: string, next: string, max: number, decimals = 1) => {
  const [whole = '', ...rest] = next.replaceAll(/[^\d.]/g, '').split('.')
  const filtered = rest.length === 0 ? whole : `${whole}.${rest.join('').slice(0, decimals)}`
  return Number(filtered) > max ? previous : filtered
}

export const toTwoDecimals = (value: number) => {
  const shifted = Number(`${value}e2`)
  if (Number.isNaN(shifted)) return Math.round(value * 100) / 100
  return Number(`${Math.round(shifted)}e-2`)
}
