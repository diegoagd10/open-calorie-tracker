// Greets whoever calls /api/hello
export function GET() {
  return Response.json({ message: 'Hello, world!' })
}
