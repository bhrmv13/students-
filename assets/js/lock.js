/* The optional app lock.
   A PIN screen alone could be walked around, so the lock is encryption: the kept sign-in is stored
   sealed, and only the PIN (or the phone's fingerprint, face or screen lock) opens it.
   A key pair does this. The public half seals a new sign-in without asking for the PIN; the private half
   is stored encrypted with a key made from the PIN, and again with one from the phone if the person wants.
   A six-digit PIN stops somebody holding the phone. It would not stop an expert who has copied the phone's
   storage and can try every PIN; the server ends each sign-in after 7 days. */
const LOCK_KEY='bmuLock', SEAL_ID='bmuSealId', PIN_TRIES=5, PIN_ROUNDS=600000;
const lockText=new TextEncoder();
function toB64(buf){ return btoa(Array.from(new Uint8Array(buf),function(b){ return String.fromCharCode(b); }).join('')); }
function fromB64(s){ return Uint8Array.from(atob(s),function(c){ return c.charCodeAt(0); }); }
function randomBytes(n){ return crypto.getRandomValues(new Uint8Array(n)); }
function readLock(){ try{ return JSON.parse(localStorage.getItem(LOCK_KEY)||'null'); }catch(e){ return null; } }
function writeLock(l){ localStorage.setItem(LOCK_KEY,JSON.stringify(l)); }
function removeLock(){ try{ localStorage.removeItem(LOCK_KEY); sessionStorage.removeItem(SEAL_ID); }catch(e){} }

async function encryptWith(key,bytes){
  const iv=randomBytes(12);
  return {iv:toB64(iv),d:toB64(await crypto.subtle.encrypt({name:'AES-GCM',iv:iv},key,bytes))};
}
function decryptWith(key,box){ return crypto.subtle.decrypt({name:'AES-GCM',iv:fromB64(box.iv)},key,fromB64(box.d)); }
function aesKey(raw){ return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']); }
async function pinKey(pin,salt){
  const base=await crypto.subtle.importKey('raw',lockText.encode(pin),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:salt,iterations:PIN_ROUNDS},base,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}

/* ── the phone's own lock ──
   A passkey that never leaves the person's own device account. Its "prf" output is a secret only it can make. */
/* The iPhone app has no passkeys. It keeps a secret in the phone's Keychain and gives it out after Face ID,
   Touch ID or the passcode (apps/ios/StudentsBMU/PhoneKey.swift). */
function appKey(what){ return window.webkit.messageHandlers.phoneKey.postMessage(what); }
function hasAppKey(){ return !!(window.webkit&&webkit.messageHandlers&&webkit.messageHandlers.phoneKey); }
async function phoneLockAvailable(){
  try{
    if(hasAppKey()) return await appKey('available');
    return !!window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch(e){ return false; }
}
async function phoneSecret(id,salt){
  if(id==='app') return aesKey(fromB64(await appKey('read')));
  const got=await navigator.credentials.get({publicKey:{challenge:randomBytes(32),userVerification:'required',
    allowCredentials:[{type:'public-key',id:fromB64(id)}],extensions:{prf:{eval:{first:fromB64(salt)}}}}});
  const prf=got.getClientExtensionResults().prf;
  if(!prf||!prf.results||!prf.results.first) throw new Error('no secret');
  return aesKey(await crypto.subtle.digest('SHA-256',prf.results.first));
}
async function addPhoneLock(name,privateKey){
  if(hasAppKey()) return {id:'app',salt:'',box:await encryptWith(await aesKey(fromB64(await appKey('make'))),privateKey)};
  const made=await navigator.credentials.create({publicKey:{challenge:randomBytes(32),
    rp:{name:"Students' BMU"},user:{id:randomBytes(16),name:'App lock: '+name,displayName:'App lock: '+name},
    pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
    authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',userVerification:'required'},
    extensions:{prf:{}}}});
  const id=toB64(made.rawId), salt=toB64(randomBytes(32));
  return {id:id,salt:salt,box:await encryptWith(await phoneSecret(id,salt),privateKey)};
}

/* ── sealing and opening ── */
async function sealSignIn(lock){
  const pub=await crypto.subtle.importKey('jwk',lock.pub,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
  const once=randomBytes(32), id=toB64(randomBytes(9));
  const body=await encryptWith(await aesKey(once),lockText.encode(JSON.stringify({token:readToken(),session:getSession()})));
  lock.sealed={id:id,k:toB64(await crypto.subtle.encrypt({name:'RSA-OAEP'},pub,once)),iv:body.iv,d:body.d};
  lock.tries=0;
  writeLock(lock);
  sessionStorage.setItem(SEAL_ID,id);
  localStorage.removeItem(KEEP_KEY);
}
async function openSealed(lock,privateBytes){
  const key=await crypto.subtle.importKey('pkcs8',privateBytes,{name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
  const once=await crypto.subtle.decrypt({name:'RSA-OAEP'},key,fromB64(lock.sealed.k));
  const kept=JSON.parse(new TextDecoder().decode(await decryptWith(await aesKey(once),lock.sealed)));
  lock.tries=0;
  writeLock(lock);
  sessionStorage.setItem(SEAL_ID,lock.sealed.id);
  saveToken(kept.token);
  sessionStorage.setItem(SESSION_KEY,JSON.stringify(kept.session));
  return kept.session;
}
/* The try is counted before the PIN is checked, so closing the page does not give it back. */
async function openWithPin(pin){
  const lock=readLock();
  if(!lock||!lock.sealed) return {gone:true};
  lock.tries=(lock.tries||0)+1;
  writeLock(lock);
  let bytes;
  try{ bytes=await decryptWith(await pinKey(pin,fromB64(lock.pin.salt)),lock.pin.box); }
  catch(e){
    if(lock.tries>=PIN_TRIES){ removeLock(); return {gone:true}; }
    return {left:PIN_TRIES-lock.tries};
  }
  return {session:await openSealed(lock,bytes)};
}
async function openWithPhone(){
  const lock=readLock();
  return openSealed(lock,await decryptWith(await phoneSecret(lock.phone.id,lock.phone.salt),lock.phone.box));
}
/* Returns false when only the PIN could be set. */
async function createLock(pin,usePhone){
  const pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},
    true,['encrypt','decrypt']);
  const priv=await crypto.subtle.exportKey('pkcs8',pair.privateKey), salt=randomBytes(16);
  const lock={owner:ME.id,name:ME.name,pub:await crypto.subtle.exportKey('jwk',pair.publicKey),
    pin:{salt:toB64(salt),box:await encryptWith(await pinKey(pin,salt),priv)},phone:null,tries:0};
  let phoneOk=true;
  if(usePhone) try{ lock.phone=await addPhoneLock(ME.name,priv); }catch(e){ phoneOk=false; }
  await sealSignIn(lock);
  return phoneOk;
}

/* ── Settings ── */
function lockIsMine(){ const l=readLock(); return !!l&&l.owner===ME.id; }
function lockSettingsRow(note){
  if(!SERVER||!window.crypto||!crypto.subtle) return '';
  const on=lockIsMine();
  return '<div class="form-row" id="lockRow"><label class="form-label">App lock</label>'+
    (on?'<div class="lock-acts"><button class="pg-action" onclick="lockApp()">Lock now</button><button class="pg-action-outline" onclick="turnLockOff()">Turn off</button></div>'
       :'<button class="pg-action" onclick="openLockSetup()">Turn on</button>')+
    '<div class="theme-opt-desc" role="status">'+escapeHtml(note||(on
      ?'Asked when you open the app, and after 2 minutes away from it.'
      :'Stay signed in on this device and open the app with a PIN instead of your password.'))+'</div></div>';
}
function drawLockRow(note){ const row=document.getElementById('lockRow'); if(row) row.outerHTML=lockSettingsRow(note); }
function turnLockOff(){
  removeLock();
  drawLockRow('App lock is off. Next time, you will sign in with your password.');
}
async function openLockSetup(){
  const phone=await phoneLockAvailable();
  openModal('App lock',
    '<form id="lockForm" autocomplete="off">'+
    '<p class="lock-note">Choose a PIN of 6 to 12 digits for this device. If you forget it, sign in with your password again.</p>'+
    '<div class="form-row"><label class="form-label" for="lockPin1">PIN</label><input class="form-input" id="lockPin1" type="password" inputmode="numeric" maxlength="12" autocomplete="off"></div>'+
    '<div class="form-row"><label class="form-label" for="lockPin2">Repeat it</label><input class="form-input" id="lockPin2" type="password" inputmode="numeric" maxlength="12" autocomplete="off"></div>'+
    (phone?'<label class="keep-in"><input type="checkbox" id="lockPhone"> Also open with this device\'s fingerprint, face or screen lock</label>':'')+
    '<div class="login-error" id="lockError"></div>'+
    '<button class="pg-action login-btn" type="submit">Turn on</button></form>');
  document.getElementById('lockForm').onsubmit=function(e){ e.preventDefault(); saveLockSetup(this); };
  document.getElementById('lockPin1').focus();
}
function weakPin(p){ return /^(\d)\1+$/.test(p)||'01234567890123456789'.includes(p)||'98765432109876543210'.includes(p); }
async function saveLockSetup(form){
  const pin=document.getElementById('lockPin1').value, err=document.getElementById('lockError'), box=document.getElementById('lockPhone');
  const say=function(t){ err.textContent=t; err.classList.add('show'); };
  if(!/^\d{6,12}$/.test(pin)) return say('Use 6 to 12 digits.');
  if(weakPin(pin)) return say('That PIN is easy to guess. Choose another one.');
  if(pin!==document.getElementById('lockPin2').value) return say('The two PINs are not the same.');
  const btn=form.querySelector('button');
  btn.disabled=true;
  let phoneOk;
  try{ phoneOk=await createLock(pin,!!box&&box.checked); }
  catch(e){ removeLock(); btn.disabled=false; return say('Could not turn on the lock in this browser.'); }
  openSettingsModal();
  drawLockRow(phoneOk?'App lock is on.':'App lock is on with your PIN. This device could not add its fingerprint or face.');
  document.getElementById('lockRow').scrollIntoView({block:'center'});
}
