const LEAST = 50
const MOST = 999

export const POUNDS_MESSAGE = `Enter a weight from ${LEAST} to ${MOST} lb.`

export const parsePounds = (text: string): number | undefined => {
  if (!/^\d+([.,]\d)?$/.test(text.trim())) return undefined
  const pounds = Number(text.replace(',', '.'))
  return pounds >= LEAST && pounds <= MOST ? pounds : undefined
}
