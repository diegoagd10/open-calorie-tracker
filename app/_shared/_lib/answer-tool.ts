import * as Sentry from '@sentry/nextjs'
import { GENERIC_ERROR_MESSAGE } from './messages'
import type { ToolAnswer, ToolOutput } from './outside-access.model'
import { ToolRefusal } from './tool-refusal'

export const answerTool = async <Output extends ToolOutput>(
  run: () => Promise<Output | undefined>,
  missing: string = '',
): Promise<ToolAnswer<Output>> => {
  let refusal = missing
  try {
    const output = await run()
    if (output)
      return {
        content: [{ type: 'text', text: JSON.stringify(output) }],
        structuredContent: output,
        isError: false,
      }
  } catch (error) {
    refusal = error instanceof ToolRefusal ? error.message : GENERIC_ERROR_MESSAGE
    if (!(error instanceof ToolRefusal)) {
      console.error(error)
      Sentry.captureException(error)
    }
  }
  return { content: [{ type: 'text', text: refusal }], isError: true }
}
