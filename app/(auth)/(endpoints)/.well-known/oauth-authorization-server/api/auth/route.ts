import { auth } from '../../../../../../_shared/_lib/auth'

export const GET = async (request: Request): Promise<Response> => (await auth()).handler(request)
