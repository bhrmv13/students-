/* The page where the owner makes join codes. The key is typed in, sent, and never stored. */
export const ADMIN_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BMU messenger admin</title>
<style>
:root{color-scheme:light dark}
body{font:16px/1.5 system-ui,sans-serif;max-width:26rem;margin:3rem auto;padding:0 1rem}
label{display:block;margin:1rem 0 .25rem;font-weight:600}
input{width:100%;box-sizing:border-box;padding:.65rem;font:inherit;border:1px solid #8889;border-radius:8px}
button{margin:1rem .5rem 0 0;padding:.65rem 1rem;font:inherit;border-radius:8px;border:1px solid #0B2444;background:#0B2444;color:#fff;cursor:pointer}
button.alt{background:none;color:inherit;border-color:#8889}
output{display:block;margin-top:1.25rem;min-height:3rem;overflow-wrap:anywhere}
</style></head><body>
<h1>Join codes</h1>
<p>Each student or desk officer needs their own code the first time they open the messenger. Give it only to that person.</p>
<label for="k">Admin key</label><input id="k" type="password" autocomplete="off">
<label for="i">BMU ID or staff ID</label><input id="i" placeholder="u050001" autocomplete="off" maxlength="7">
<button id="c">Show join code</button><button id="r" class="alt">Reset this person's password</button>
<output id="o" aria-live="polite"></output>
<script>
const $=function(i){return document.getElementById(i)};
async function go(path){
  $('o').textContent='Working…';
  try{
    const res=await fetch('/api/admin/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({key:$('k').value,id:$('i').value.trim().toLowerCase()})});
    const d=await res.json();
    $('o').textContent=d.error||(path==='code'
      ?'Join code for '+d.id+': '+d.code+(d.joined?' (already used; reset them to use it again)':'')
      :d.id+' was signed out and can join again. New join code: '+d.code);
  }catch(e){$('o').textContent='Could not reach the server.';}
}
$('c').onclick=function(){go('code')};
$('r').onclick=function(){go('reset')};
</script></body></html>`;
