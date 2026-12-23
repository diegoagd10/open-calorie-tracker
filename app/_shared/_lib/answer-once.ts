const KEPT_MS = 10 * 60 * 1000
const MOST_KEPT = 1000
const answers = new Map<string, Promise<Response>>()

export const answerOnce = async (
  key: string,
  answer: () => Promise<Response>,
): Promise<Response> => {
  const running = answers.get(key) ?? answer()
  answers.set(key, running)
  const [oldest] = answers.keys()
  if (oldest !== undefined && answers.size > MOST_KEPT) answers.delete(oldest)
  try {
    const response = await running
    if (response.ok) setTimeout(() => answers.delete(key), KEPT_MS).unref()
    else answers.delete(key)
    return response.clone()
  } catch (error) {
    answers.delete(key)
    throw error
  }
}
