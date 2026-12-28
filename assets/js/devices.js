/* Signed-in devices, and the proof that a sign-in belongs to this browser.
   The browser makes a key pair whose private half no script can read out, only use. The server
   ties the sign-in to it, so a copied token is of no use on another device. */

/* ── the key ── */
function deviceStore(mode,work){
  return new Promise(function(done,fail){
    const open=indexedDB.open('bmuDevice',1);
    open.onupgradeneeded=function(){ open.result.createObjectStore('keys'); };
    open.onerror=function(){ fail(open.error); };
    open.onsuccess=function(){
      const db=open.result, tx=db.transaction('keys',mode), out={};
      work(tx.objectStore('keys'),out);
      tx.oncomplete=function(){ db.close(); done(out.keys||null); };
      tx.onerror=tx.onabort=function(){ db.close(); fail(tx.error); };
    };
  });
}
function savedDeviceKeys(){
  return deviceStore('readonly',function(st,out){
    const q=st.get('main'); q.onsuccess=function(){ out.keys=q.result; };
  });
}
async function makeDeviceKeys(){
  const made=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  /* two tabs may do this at once: the first one kept is the one both use */
  await deviceStore('readwrite',function(st){
    const q=st.get('main'); q.onsuccess=function(){ if(!q.result) st.put(made,'main'); };
  });
  return savedDeviceKeys();
}
function base64url(buf){
  return btoa(String.fromCharCode.apply(null,new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
/* undefined when this browser cannot keep such a key; the sign-in then works without one */
async function devicePublicKey(){
  try{
    const keys=await savedDeviceKeys()||await makeDeviceKeys();
    return base64url(await crypto.subtle.exportKey('raw',keys.publicKey));
  }catch(e){ return undefined; }
}

/* ── the proof ──
   The server hands out a nonce, a sealed time that it accepts for 20 minutes. */
const NONCE_KEY='bmuNonce', NONCE_FOR=10*60*1000;
let nonceAsked=null, lastProof=null;
async function serverNonce(){
  try{
    const n=JSON.parse(sessionStorage.getItem(NONCE_KEY)||'null'), age=n?Date.now()-n.at:-1;
    if(age>=0&&age<NONCE_FOR) return n.nonce;
  }catch(e){}
  nonceAsked=nonceAsked||serverPost('nonce',{}).then(function(r){
    if(!r.nonce) throw new Error('no nonce');
    try{ sessionStorage.setItem(NONCE_KEY,JSON.stringify({nonce:r.nonce,at:Date.now()})); }catch(e){}
    return r.nonce;
  }).finally(function(){ nonceAsked=null; });
  return nonceAsked;
}
/* What to send in place of the token. Tokens that need a proof begin with k. */
async function provenToken(token){
  if(!token||token.charAt(0)!=='k') return token;
  const nonce=await serverNonce();
  if(lastProof&&lastProof.token===token&&lastProof.nonce===nonce) return lastProof.text;
  let keys=null;
  try{ keys=await savedDeviceKeys(); }catch(e){}
  if(!keys) return token;          /* the key was cleared: the server refuses, and the person signs in again */
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode('bmu:'+nonce+':'+token));
  lastProof={token:token,nonce:nonce,text:token+'.'+nonce+'.'+base64url(sig)};
  return lastProof.text;
}

/* ── the list ── */
function deviceTime(at){
  const d=new Date(at), time=d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  return d.toDateString()===new Date().toDateString()?'today at '+time:d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})+' at '+time;
}
async function askDevices(more){
  try{ return await serverPost('devices',Object.assign({token:readToken()},more)); }
  catch(e){ return {error:'Could not reach the server. Check your connection and try again.'}; }
}
async function openDevices(){
  openModal('Signed-in devices','<div id="devBox"><div class="td-bio" role="status">Loading…</div></div>');
  drawDevices(await askDevices());
}
function drawDevices(r,problem){
  const box=document.getElementById('devBox');
  if(!box) return;                 /* closed while loading */
  if(!r.devices){ box.innerHTML='<div class="td-bio" role="alert">'+escapeHtml(r.error||'Something went wrong. Please try again.')+'</div>'; return; }
  box.innerHTML='<div class="pg-sub" style="margin:0 0 var(--sp-1)">Lost a phone, or see a device you don\'t know? Sign it out here. If someone may know your password, change it too.</div>'+
    r.devices.map(function(d){
      return '<div class="dev-row"><div class="dev-txt"><div class="dev-n">'+escapeHtml(d.name)+'</div><div class="dev-t">'+
        (d.active||d.here?'Active now':d.seen?'Last used '+deviceTime(d.seen):'Not used since this list was added')+
        (d.started?'<br>Signed in '+deviceTime(d.started):'')+'</div></div>'+
        (d.here?'<span class="dev-here">This device</span>'
          :'<button type="button" class="pg-action-outline" data-out="'+escapeHtml(d.id)+'" aria-label="Sign out '+escapeHtml(d.name)+'">Sign out</button>')+'</div>';
    }).join('')+
    '<div class="login-error'+(problem?' show':'')+'" role="alert" style="margin:var(--sp-1) 0 0">'+escapeHtml(problem||'')+'</div>'+
    '<div class="dev-all" id="devAll"><button type="button" class="pg-action-outline">Sign out everywhere</button></div>';
  box.querySelectorAll('[data-out]').forEach(function(b){
    b.onclick=async function(){
      b.disabled=true;
      const gone=await askDevices({out:b.dataset.out});
      if(!gone.ok){ drawDevices(r,gone.error||'Something went wrong. Please try again.'); return; }
      drawDevices(await askDevices());
    };
  });
  const all=document.getElementById('devAll');
  all.firstChild.onclick=function(){
    all.innerHTML='<div class="pg-sub" style="margin:0 0 var(--sp-1)">This signs you out on every device, this one too. You will need your password to come back.</div>'+
      '<button type="button" class="pg-action">Sign out everywhere</button><button type="button" class="pg-action-outline">Cancel</button>';
    const go=all.querySelector('.pg-action');
    go.focus();
    all.lastChild.onclick=function(){ drawDevices(r); };
    go.onclick=async function(){
      go.disabled=true;
      const done=await askDevices({all:true});
      if(done.ok) signInAgain();
      else drawDevices(r,done.error||'Something went wrong. Please try again.');
    };
  };
}
