type Variables = {
  active: number
  proposed: number
  retired: number
  code: string
  rotated: boolean
  reply: number
}
export const title = 'Authorization, renewal and disconnection'
export const state = ({ active, proposed, code, rotated, reply }: Variables) => {
  if (reply && reply !== active) return 'Waiting for final check after revocation'
  if (code === 'pending') return active ? 'Replacement pending' : 'Approval pending'
  if (!active) return proposed ? 'Disconnected or expired' : 'No grant'
  return rotated ? 'Rotated' : 'Connected'
}
export const step = (action: string) => action
