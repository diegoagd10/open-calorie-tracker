export type Handler = (
  request: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>

export type Endpoint = { change: string; method: string; path: RegExp; handle: Handler }
