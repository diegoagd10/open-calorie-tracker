import { auth } from '../../../../../_shared/_lib/auth'

const handle = async (request: Request): Promise<Response> => (await auth()).handler(request)

export const GET = handle
export const POST = handle
