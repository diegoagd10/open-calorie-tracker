import { LOGOUT_WARNING } from './logout-warning'

export const SESSION_UNAVAILABLE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Session unavailable · Open Calorie Tracker</title>
    <style>
      :root { color-scheme: light dark; font: 1rem/1.5 system-ui; }
      body { display: grid; place-items: center; min-height: 100dvh; margin: 0;
             background: light-dark(#f6f4ef, #13120f); color: light-dark(#1c1b18, #ece8e1); }
      main { margin: 1rem; max-width: 21rem; padding: 2rem; border-radius: 20px;
             background: light-dark(white, #1c1b18); }
      h1 { font: 2rem/1.1 Georgia, serif; }
      [role="alert"] { color: light-dark(#a82a26, #f4a09c); }
      [role="alert"]:not(:target) { display: none; }
      button { width: 100%; height: 3rem; margin-top: 1rem; border: none; border-radius: 2rem;
               cursor: pointer; font: inherit; font-weight: 600;
               background: light-dark(#4f7a38, #a8d08d); color: light-dark(white, #13120f); }
    </style>
  </head>
  <body>
    <main>
      <strong>Open Calorie Tracker</strong>
      <p id="${LOGOUT_WARNING.id}" role="alert">${LOGOUT_WARNING.message}</p>
      <h1>Can’t check your session</h1>
      <p>We couldn’t reach the server. Try again in a moment.</p>
      <form><button type="submit">Try again</button></form>
    </main>
  </body>
</html>`
