/* The page where the owner loads the private data and makes join codes. The key is typed in, sent, and never stored. */
export const ADMIN_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BMU portal admin</title>
<style>
:root{color-scheme:light dark}
body{font:16px/1.5 system-ui,sans-serif;max-width:26rem;margin:3rem auto;padding:0 1rem}
label{display:block;margin:1rem 0 .25rem;font-weight:600}
input{width:100%;box-sizing:border-box;padding:.65rem;font:inherit;border:1px solid #8889;border-radius:8px}
select{width:100%;padding:.65rem;font:inherit;border:1px solid #8889;border-radius:8px}
button{margin:1rem .5rem 0 0;padding:.65rem 1rem;font:inherit;border-radius:8px;border:1px solid #0B2444;background:#0B2444;color:#fff;cursor:pointer}
button.alt{background:none;color:inherit;border-color:#8889}
h2{margin-top:2.5rem}
table{border-collapse:collapse;width:100%;font-size:.9rem}
td{padding:.35rem .5rem .35rem 0;border-top:1px solid #8884}
output{display:block;margin-top:1.25rem;min-height:3rem;overflow-wrap:anywhere}
</style></head><body>
<h1>Portal admin</h1>
<label for="k">Admin key</label><input id="k" type="password" autocomplete="off">

<h2>Private data</h2>
<p>Choose the private data file, or single tables such as <b>people.json</b>. Each table you load replaces the one on the server. Passwords in the files are ignored.</p>
<label for="f">Files</label><input id="f" type="file" accept=".json,application/json" multiple>
<button id="l">Load files</button>
<output id="lo" aria-live="polite"></output>

<h2>Join codes</h2>
<p>Each person needs their own code the first time they sign in. They choose a password then, and the code stops working. Give it only to that person.</p>
<button id="a" class="alt" style="margin-top:0">Show everyone who has not joined</button>
<div id="t"></div>
<label for="i">BMU ID or staff ID</label><input id="i" placeholder="u050001" autocomplete="off" maxlength="7">
<button id="c">Show join code</button><button id="r" class="alt">Reset this person's password</button>
<output id="o" aria-live="polite"></output>

<h2>Access</h2>
<p>Who holds a position, and at which level: 2 is a moderator, who answers students, and 3 is a leader, who also publishes and manages people. What you change here stays when you load the people file again.</p>
<button id="g" class="alt" style="margin-top:0">Show everyone with a position</button>
<div id="gt"></div>
<label for="ro">Organisation</label><input id="ro" list="ros" placeholder="media" autocomplete="off"><datalist id="ros"></datalist>
<label for="ri">BMU ID or staff ID</label><input id="ri" placeholder="u050001" autocomplete="off" maxlength="7">
<label for="rl">Level</label><select id="rl"><option value="3">3: leader</option><option value="2">2: moderator</option><option value="0">0: take the position away</option></select>
<label for="rp">Position</label><input id="rp" maxlength="60" placeholder="Club Leader" autocomplete="off">
<button id="rs">Save access</button>
<output id="rv" aria-live="polite"></output>

<h2>Sign-ins with no account</h2>
<p>People who once joined but are no longer in the accounts table. They can't sign in. Deleting one also deletes its messages and files, and can't be undone.</p>
<button id="w" class="alt" style="margin-top:0">Show them</button><button id="x" hidden>Delete these</button>
<output id="lv" aria-live="polite"></output>
<script>
const $=function(i){return document.getElementById(i)};
async function call(path,body){
  try{
    const res=await fetch('/api/admin/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(Object.assign({key:$('k').value},body))});
    return await res.json();
  }catch(e){return {error:'Could not reach the server.'};}
}
async function go(path){
  $('o').textContent='Working…';
  const d=await call(path,{id:$('i').value.trim().toLowerCase()});
  $('o').textContent=d.error||(path==='code'
    ?'Join code for '+d.id+': '+d.code+(d.joined?' (already used; reset them to use it again)':'')
    :d.id+' was signed out and can join again. New join code: '+d.code);
}
$('l').onclick=async function(){
  const out=$('lo'), tables={};
  out.textContent='Working…';
  for(const f of $('f').files){
    let d;
    try{d=JSON.parse(await f.text());}catch(e){out.textContent=f.name+' is not a JSON file. Nothing was loaded.';return;}
    if(Array.isArray(d)) tables[f.name.replace(/\\.json$/i,'')]=d; else Object.assign(tables,d);
  }
  const d=await call('load',{tables:tables});
  out.textContent=d.error?d.error+' Nothing was loaded.':'Loaded: '+Object.keys(d.loaded).map(function(t){return t+' ('+d.loaded[t]+')'}).join(', ')+'.';
};
$('a').onclick=async function(){
  const box=$('t'), d=await call('codes',{});
  box.textContent=d.error||(d.people.length?'':'Everyone has joined.');
  if(d.error||!d.people.length) return;
  const table=document.createElement('table');
  d.people.forEach(function(p){
    const row=table.insertRow();
    [p.id,p.name,p.code].forEach(function(v){row.insertCell().textContent=v;});
  });
  box.append(table);
};
function grid(head,rows){
  const t=document.createElement('table'), h=document.createElement('b');
  h.textContent=head;
  rows.forEach(function(r){const row=t.insertRow(); r.forEach(function(v){row.insertCell().textContent=v;});});
  $('gt').append(h,t);
}
function roles(d){
  $('gt').textContent=''; $('ros').textContent='';
  d.orgs.forEach(function(o){const x=document.createElement('option'); x.value=o; $('ros').append(x);});
  grid('Positions',d.people.map(function(p){return [p.org,p.name+' ('+p.id+')',p.position,p.level];}));
  if(d.log.length) grid('Last changes',d.log.map(function(c){return [new Date(c.at).toLocaleString(),c.by,c.name+' at '+c.org,c.before+' to '+c.level];}));
}
$('g').onclick=async function(){
  const d=await call('roles',{});
  if(d.error) $('gt').textContent=d.error; else roles(d);
};
$('rs').onclick=async function(){
  const level=$('rl').value;
  const d=await call('role',{org:$('ro').value.trim().toLowerCase(),id:$('ri').value.trim().toLowerCase(),level:level===''?null:Number(level),position:$('rp').value});
  $('rv').textContent=d.error||'Saved.';
  if(!d.error) roles(d);
};
let LEFT=[];
$('w').onclick=async function(){
  const d=await call('leftovers',{});
  LEFT=d.ids||[]; $('x').hidden=!LEFT.length;
  $('lv').textContent=d.error||(LEFT.length?LEFT.join(', '):'There are none.');
};
$('x').onclick=async function(){
  $('x').hidden=true;
  const d=await call('leftovers',{ids:LEFT});
  $('lv').textContent=d.error||'Deleted: '+d.deleted.join(', ')+'.';
};
$('c').onclick=function(){go('code')};
$('r').onclick=function(){go('reset')};
</script></body></html>`;
