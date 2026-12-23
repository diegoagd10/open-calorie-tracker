const SCALAR =
  'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.89.0/dist/browser/standalone.js'
const SCALAR_HASH = 'sha384-xe2T/vWpnA8/GyHv6E94/qAF/Ajwj9UzVI2Q5fRon0voFzu5RRIIc+3+XDsFp5zB'

const options = {
  url: '/api/openapi.json',
  telemetry: false,
  withDefaultFonts: false,
  agent: { disabled: true },
}

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Open Calorie Tracker API</title>
  </head>
  <body>
    <div id="api"></div>
    <script src="${SCALAR}" integrity="${SCALAR_HASH}" crossorigin="anonymous"></script>
    <script>Scalar.createApiReference('#api', ${JSON.stringify(options)})</script>
  </body>
</html>`

export const dynamic = 'force-static'

export function GET(): Response {
  return new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
