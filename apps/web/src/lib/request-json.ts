export class RequestError extends Error {
  readonly status: number

  constructor(url: string, status: number) {
    super(`GET ${url} failed with status ${status}`)
    this.name = 'RequestError'
    this.status = status
  }
}

export const requestJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new RequestError(url, response.status)
  return (await response.json()) as T
}
