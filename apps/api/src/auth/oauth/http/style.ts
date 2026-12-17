import { createHash } from 'node:crypto'

export const consentStyle = `
:root{
 color-scheme:dark;
 --page:#13120f;--paper:#1c1b18;--ink:#ece8e1;--soft:#cfcac0;--muted:#a19c92;
 --line:#3a3833;--accent:#a8d08d;--on:#13120f;--tint:#1f3320;--warning:#f4a09c
}
@media(prefers-color-scheme:light){
 :root{
  color-scheme:light;
  --page:#f6f4ef;--paper:#fff;--ink:#1c1b18;--soft:#45423b;--muted:#6b665c;
  --line:#e3dfd5;--accent:#4f7a38;--on:#fff;--tint:#e6f0dd;--warning:#a82a26
 }
}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:15px/1.45 system-ui,sans-serif}
main{width:min(100%,540px);margin:auto;padding:clamp(18px,5vh,52px) 16px}
header{display:flex;align-items:center;gap:10px;font-size:14px;font-weight:550;letter-spacing:-.15px;color:var(--soft);margin:0 4px 20px}
header span{display:grid;place-items:center;width:34px;height:34px;border-radius:11px;background:var(--accent);color:var(--on);font-size:13px;font-weight:700}
form{border:1px solid var(--line);border-radius:20px;background:var(--paper);padding:clamp(20px,5vw,32px) clamp(20px,5vw,32px) 14px}
h1,p{margin:0}
h1{font:normal clamp(29px,6vw,36px)/1.15 Georgia,serif;letter-spacing:-1px;margin-bottom:9px}
p{color:var(--soft)}
fieldset{min-width:0;border:none;padding:0;margin:24px 0 18px}
legend{font-size:12px;font-weight:650;letter-spacing:.075em;text-transform:uppercase;color:var(--muted);padding:0 0 8px}
.permission{display:flex;gap:14px;align-items:center;border-top:1px solid var(--line);padding:15px 0}
label.permission{cursor:pointer}
.permission span:first-child{flex:1}
small{display:block;color:var(--muted);font-size:13px;font-weight:400;margin-top:3px}
.required{color:var(--muted);font-size:12px}
input[type=checkbox]{flex-shrink:0;appearance:none;cursor:pointer;margin:0;width:42px;height:25px;padding:3px;background:var(--muted);border-radius:24px}
input[type=checkbox]:after{content:"";display:block;background:var(--paper);width:19px;height:19px;border-radius:50%}
input[type=checkbox]:checked{background:var(--accent)}
input[type=checkbox]:checked:after{transform:translateX(17px);background:var(--on)}
.choice{display:flex;gap:12px;align-items:center;border-top:1px solid var(--line);padding:12px 0;cursor:pointer}
input[type=radio]{margin:0;width:18px;height:18px;accent-color:var(--accent)}
.note{border-radius:12px;background:var(--tint);color:var(--ink);padding:12px 14px;font-size:13px}
details{margin-top:22px}
button,summary{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:46px;border:0;border-radius:30px;font:600 15px system-ui,sans-serif;cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
button,summary{background:var(--accent);color:var(--on)}
summary:after{content:"↓";font-weight:400}
details[open] summary{color:var(--soft);background:none;justify-content:flex-start;border-radius:0;min-height:34px}
details[open] summary:after{content:"↑"}
details[open] .start,details:not([open]) .edit{display:none}
button[value=deny]{background:none;color:var(--soft);margin-top:5px;font-size:14px}
button:hover,summary:hover{filter:brightness(1.08)}
input:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
details label{display:block;margin:14px 0;font-size:14px;font-weight:600}
details input{display:block;width:100%;margin-top:5px;padding:11px 12px;background:var(--paper);color:var(--ink);border:1px solid var(--muted);border-radius:10px;font-size:16px}
[role=alert]{color:var(--warning);font-size:14px;margin-top:8px}
footer{font-size:12px;color:var(--muted);margin:16px 4px 0;line-height:1.6;overflow-wrap:anywhere}
footer span{display:block}
@media(max-width:400px){.permission{gap:10px}main{padding:18px 12px}fieldset{margin-top:18px}.permission{padding:12px 0}}
@media(forced-colors:active){input[type=checkbox]{appearance:auto}input[type=checkbox]:after{display:none}}
`

export const styleSource =
  "'sha256-" + createHash('sha256').update(consentStyle).digest('base64') + "'"
