export const registrationAccess = (): 'open' | 'setup-code' | 'closed' => {
  if (process.env.SETUP_CODE) return 'setup-code'
  const url = process.env.BETTER_AUTH_URL
  return url && new URL(url).hostname !== 'localhost' ? 'closed' : 'open'
}
