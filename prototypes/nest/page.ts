export function page(path: string, username: string) {
  const form =
    path === '/login'
      ? `<h1>Sign in to your tracker</h1>
       <label>Username<input name="username" autocomplete="username" required autofocus></label>
       <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
       <button>Sign in</button>`
      : `<h1>Allow Daily Log Reader to read your log?</h1>
       <p>Signed in as <strong>${username}</strong></p>
       <section><b>Read your daily log</b><br>Meals, water, totals and goals for any date.</section>
       <section><b>Stay connected</b><br>Renew access while you are away.</section>
       <p>This app cannot add or delete entries.</p>
       <div><button value="deny">Deny</button><button value="allow">Allow access</button></div>`
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Open Calorie Tracker</title>
  <style>
  body{margin:0;background:#f1f4f2;color:#172d27;font:16px/1.55 system-ui;display:grid;min-height:100svh;place-items:center}
  form{background:white;box-shadow:0 8px 44px #19362814;border-radius:20px;padding:clamp(20px,5vw,44px);max-width:400px}
  header{font-weight:650;color:#196250}h1{font-size:26px;line-height:1.2;margin:24px 0 12px}
  section{padding:16px 0;border-top:1px solid #e3eae7}p{font-size:15px;color:#48645b;margin:8px 0 22px}
  div{display:flex;gap:12px}input,button{display:block;box-sizing:border-box;border:1px solid #c5d4cf;border-radius:9px;padding:12px;font:inherit;width:100%}
  input{margin:6px 0 18px}button{cursor:pointer;background:#126353;color:white;font-weight:600}button[value=deny]{background:white;color:inherit}
  </style>
  <form method="post"><header>Open Calorie Tracker</header>${path === '/callback' ? '<h1>Returned to Daily Log Reader</h1>' : form}<output></output></form>
  <script>
    const query=location.search.slice(1)
    history.replaceState(null,'',location.pathname)
    const form=document.querySelector('form')
    async function post(url,body){
      const result=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(body)})
      if(!result.ok) throw new Error('Request rejected')
      return result.json()
    }
    form.onsubmit=async e=>{
      e.preventDefault()
      try {
        const next=location.pathname==='/login'
          ? await post('/api/auth/sign-in/oct',{...await post('/v1/login',Object.fromEntries(new FormData(form))),oauth_query:query})
          : await post('/api/auth/oauth2/consent',{accept:e.submitter.value==='allow',oauth_query:query})
        if(!next.url) throw new Error('Missing redirect')
        location.assign(next.url)
      } catch { form.querySelector('output').textContent='Request rejected. Check your login or restart the connection.' }
    }
  </script>`
}
