import { auth } from '../../../../../_shared/auth'

const handle = async (request: Request) => (await auth()).handler(request)

export const GET = handle
export const POST = handle
