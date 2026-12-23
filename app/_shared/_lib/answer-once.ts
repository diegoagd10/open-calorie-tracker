const KEPT_MS = 10 * 60 * 1000
const MOST_KEPT = 1000
const answers = new Map<string, Promise<Response>>()

export const answerOnce = async (
  key: string,
  answer: () => Promise<Response>,
): Promise<Response> => {
  const first = answers.get(key)
  const running = first ?? answer()
  answers.set(key, running)
  const [oldest] = answers.keys()
  if (oldest !== undefined && answers.size > MOST_KEPT) answers.delete(oldest)
  try {
    const response = await running
    if (response.ok) setTimeout(() => answers.delete(key), KEPT_MS).unref()
    else answers.delete(key)
    const copy = response.clone()
    if (first) copy.headers.set('Idempotency-Replayed', 'true')
    return copy
  } catch (error) {
    answers.delete(key)
    throw error
  }
}
