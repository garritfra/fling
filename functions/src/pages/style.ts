/** Colors as in src/ui/theme.ts. */
export const style = `
:root{color-scheme:light dark;--bg:#FFF8E8;--surface:#FFF;--text:#2E2118;--muted:#75675A;--border:#EFE2C8;--primary:#9A4E15;--on-primary:#FFF8E8}
@media(prefers-color-scheme:dark){:root{--bg:#1A120D;--surface:#2E231B;--text:#F8EFE2;--muted:#B8A796;--border:#47392D;--primary:#FFD66B;--on-primary:#3A2008}}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;min-height:100vh;display:flex;flex-direction:column}
header,main,footer{width:100%;max-width:640px;margin:0 auto;padding:0 20px}
header{padding-top:12px}
header a{display:inline-flex;align-items:center;gap:8px;padding:8px 0;font-weight:800;font-size:19px;color:var(--primary);text-decoration:none}
header img{border-radius:8px}
main{flex:1;padding-bottom:32px;overflow-wrap:break-word}
main.center{display:flex;flex-direction:column;justify-content:center;text-align:center}
h1{font-size:28px;line-height:1.2;margin:8px 0;text-wrap:balance}
h2{font-size:20px;line-height:1.3;margin:0}
p{margin:0 0 12px}
a{color:var(--primary)}
.muted{color:var(--muted)}
.note{color:var(--muted);white-space:pre-line}
.part{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 16px;min-height:48px;margin:20px 0 8px}
.servings{display:flex;align-items:center;gap:12px}
.servings button{width:44px;height:44px;border-radius:22px;border:1px solid var(--border);background:var(--surface);color:var(--primary);font:22px/1 inherit;font-size:22px;padding:0;cursor:pointer}
.servings button:disabled{opacity:.4;cursor:default}
.servings output{min-width:24px;text-align:center;font-weight:600;font-size:19px}
ul.ingredients{list-style:none;margin:0;padding:0;background:var(--surface);border-radius:16px;overflow:hidden}
.ingredients li+li{border-top:1px solid var(--border)}
.ingredients label{display:flex;align-items:center;gap:12px;min-height:48px;padding:10px 16px;cursor:pointer}
.ingredients input{appearance:none;flex:none;width:22px;height:22px;margin:0;border:2px solid var(--muted);border-radius:50%;cursor:pointer}
.ingredients input:checked{border-color:var(--primary);background:var(--primary)}
.ingredients input:checked+span{color:var(--muted);text-decoration:line-through}
.ingredients span span{color:var(--muted)}
ol.steps{list-style:none;counter-reset:step;margin:0;padding:0}
.steps li{counter-increment:step;position:relative;padding-left:42px;margin-bottom:20px;min-height:28px;white-space:pre-line}
.steps li::before{content:counter(step);position:absolute;left:0;top:0;width:28px;height:28px;border-radius:14px;background:var(--primary);color:var(--on-primary);font-weight:700;font-size:15px;line-height:28px;text-align:center}
.button{display:block;width:100%;min-height:48px;padding:12px 16px;border-radius:16px;border:1px solid var(--border);background:var(--surface);color:var(--primary);font:600 16px/22px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center;text-decoration:none;cursor:pointer}
.button.primary{background:var(--primary);border-color:var(--primary);color:var(--on-primary)}
.button.plain{background:none;border-color:transparent;color:var(--muted)}
.actions{display:grid;gap:8px;margin-top:20px}
.bar{position:sticky;bottom:0;background:var(--bg);border-top:1px solid var(--border);padding:12px 0 calc(12px + env(safe-area-inset-bottom))}
.bar>div{display:flex;gap:12px;max-width:640px;margin:0 auto;padding:0 20px}
.bar .button{flex:1}
footer{padding-top:16px;padding-bottom:24px;font-size:14px;color:var(--muted)}
.links a{display:inline-block;padding:8px 0;margin-right:16px;color:inherit}
dialog{width:100%;max-width:480px;margin:auto auto 0;padding:24px 20px calc(20px + env(safe-area-inset-bottom));border:0;border-radius:16px 16px 0 0;background:var(--bg);color:var(--text)}
dialog h2{margin-bottom:8px}
dialog::backdrop{background:rgba(0,0,0,.4)}
label.field{display:block;margin-bottom:16px;font-weight:600}
.field textarea,.field input{display:block;width:100%;margin-top:6px;padding:12px;border:1px solid var(--border);border-radius:16px;background:var(--surface);color:var(--text);font:inherit;font-weight:400}
.field textarea{min-height:140px;resize:vertical}
:focus-visible{outline:3px solid var(--primary);outline-offset:2px}
@media(min-width:900px){
body:has(main.recipe)>:is(header,main,footer){max-width:1040px}
.recipe .columns{display:grid;grid-template-columns:380px 1fr;gap:0 48px}
.bar>div{max-width:1040px;justify-content:flex-end}
.bar .button{flex:none;width:auto;min-width:200px}
dialog{margin:auto;border-radius:16px}
}
@media print{.bar,header,footer,.servings button{display:none!important}}
`;
