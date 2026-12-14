const MINUTE = 60_000
const MAX_KEYS = 4096
type Window = { expiresAt: number; count: number }

export class OAuthRateLimit {
  private readonly windows = new Map<string, Window>()
  constructor(
    private readonly limit: number,
    private readonly now: () => number = Date.now,
  ) {}

  allow(key: string) {
    const now = this.now()
    for (const [peer, window] of this.windows) {
      if (window.expiresAt > now) break
      this.windows.delete(peer)
    }
    const window = this.windows.get(key)
    if (window) {
      if (window.count >= this.limit) return false
      window.count++
    } else {
      if (this.windows.size >= MAX_KEYS) return false
      this.windows.set(key, { count: 1, expiresAt: now + MINUTE })
    }
    return true
  }
}
