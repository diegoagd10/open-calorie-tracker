import * as Sentry from '@sentry/nextjs'
import { GENERIC_ERROR_MESSAGE } from './messages'
import type { ToolAnswer } from './outside-access.model'

export const answerTool = async (
  run: () => Promise<string | undefined>,
  missing: string = '',
): Promise<ToolAnswer> => {
  try {
    const text = await run()
    return { content: [{ type: 'text', text: text ?? missing }], isError: text === undefined }
  } catch (error) {
    console.error(error)
    Sentry.captureException(error)
    return { content: [{ type: 'text', text: GENERIC_ERROR_MESSAGE }], isError: true }
  }
}
