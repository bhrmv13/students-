/* Birthdays and phone notifications. Both need the server: it knows who chose to announce
   their birthday, and it is what sends a notification while the portal is closed. */

/* ── your own birthday, in Edit profile ── */
function birthdayFields(){
  if(!DB.birthday) return '';
  const md=/^(\d{2})-(\d{2})$/.exec(DB.birthday.md||'')||[];
  const opt=function(value,label,chosen){ return '<option value="'+value+'"'+(value===chosen?' selected':'')+'>'+label+'</option>'; };
  const two=function(n){ return String(n).padStart(2,'0'); };
  let days=opt('','Day',md[2]||''), months=opt('','Month',md[1]||'');
  for(let i=1;i<=31;i++) days+=opt(two(i),i,md[2]);
  MONTH_NAMES.forEach(function(m,i){ months+=opt(two(i+1),m,md[1]); });
  return '<div class="form-row"><label class="form-label" for="editBirthDay">Birthday</label><div class="bday-pick">'+
    '<select class="form-select" id="editBirthDay" aria-label="Day">'+days+'</select>'+
    '<select class="form-select" id="editBirthMonth" aria-label="Month">'+months+'</select></div>'+
    '<label class="bday-check"><input type="checkbox" id="editAnnounce"'+(DB.birthday.announce?' checked':'')+'> Tell everyone on the platform when it is my birthday</label></div>';
}
/* Returns what went wrong, or null. */
async function saveBirthday(){
  const day=document.getElementById('editBirthDay');
  if(!day) return null;
  const month=document.getElementById('editBirthMonth').value, announce=document.getElementById('editAnnounce').checked;
  if(!day.value!==!month) return 'Choose both a day and a month, or neither.';
  if(announce&&!month) return 'Add your birthday first, or untick the box.';
  const md=month?month+'-'+day.value:'';
  if(md===DB.birthday.md&&announce===DB.birthday.announce) return null;
  try{
    const r=await serverPost('birthday',{token:readToken(),md:md,announce:announce});
    if(r.error) return r.error;
    DB.birthday=r;
    const year=/^\d{4}/.exec(ME.birthday||'');
    ME.birthday=r.md?(year?year[0]:'')+'-'+r.md:'';
    return null;
  }catch(e){ return 'Could not reach the server. Your birthday was not saved.'; }
}

/* ── today's birthdays ── */
const BDAY_SEEN_KEY='bmuBirthdaySeen';
function initBirthdays(){
  refreshDevice();
  const people=(DB.birthdays&&DB.birthdays.people)||[];
  if(!people.length) return;
  const own=people.some(function(p){ return isMe(p.id); });
  const others=people.filter(function(p){ return !isMe(p.id); });
  others.forEach(function(p){
    addNotification('🎂','Today is '+p.name+"'s birthday. Send them a message!",function(){ openDirectChat(p.id); });
  });
  /* once a day. Only the date is kept: whose birthday it was must not stay on a shared computer */
  const seen=ME.id+' '+new Date().toDateString();
  try{
    if(localStorage.getItem(BDAY_SEEN_KEY)===seen) return;
    localStorage.setItem(BDAY_SEEN_KEY,seen);
  }catch(e){}
  openModal(own?'Happy birthday, '+ME.name.split(' ')[0]+'! 🎉':'Birthday today 🎂',
    (own?'<div class="bday-own"><div class="bday-cake">🎂</div>Everyone at BMU wishes you a wonderful day.</div>':'')+
    (own&&others.length?'<div class="form-label">Also today</div>':'')+
    others.map(function(p){
      const who=personById(p.id)||{};
      return '<div class="on-item bday-row"><div class="friend-av"'+faceAttr(p.id)+' style="'+escapeHtml(avatarStyle(who.avatar_gradient))+'">'+facePhoto(p.id)+escapeHtml(p.initials)+'</div>'+
        '<div class="bday-name">'+escapeHtml(p.name)+'</div><button class="pg-action" data-id="'+escapeHtml(p.id)+'">Send a message</button></div>';
    }).join(''));
  document.querySelectorAll('#modalBody .bday-row button').forEach(function(b){
    b.onclick=function(){ closeModal(); openDirectChat(b.dataset.id); };
  });
}

/* ── notifications on this device ──
   The browser asks the person itself. bmuNotify remembers whose they are, so that the next
   person to sign in on a shared computer does not receive them. */
const NOTIFY_KEY='bmuNotify';
function notifyOwner(){ try{ return localStorage.getItem(NOTIFY_KEY); }catch(e){ return null; } }
function setNotifyOwner(id){ try{ if(id) localStorage.setItem(NOTIFY_KEY,id); else localStorage.removeItem(NOTIFY_KEY); }catch(e){} }
function inOwnApp(){ return document.documentElement.classList.contains('in-app'); }   /* iPhone, Mac and Windows: no web push there */
function canNotify(){ return !inOwnApp()&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window; }
function isAppleTouch(){ return /iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1); }
function notifyIsOn(){ return canNotify()&&Notification.permission==='granted'&&notifyOwner()===ME.id; }
function notifySettingsRow(){
  if(!DB.birthday) return '';
  let body;
  const on=notifyIsOn();
  if(!canNotify()) body='<div class="theme-opt-desc">'+(inOwnApp()
    ?'This app cannot show notifications yet. '+(isAppleTouch()
      ?'The Home Screen version can: open the site in Safari, press Share, then Add to Home Screen.'
      :'Your browser can: open the site there and turn them on in Settings.')
    :isAppleTouch()
    ?'On iPhone and iPad, first add this site to your Home Screen: open it in Safari, press Share, then Add to Home Screen. Open it from there and come back to Settings.'
    :'This browser cannot show notifications.')+'</div>';
  else if(Notification.permission==='denied') body='<div class="theme-opt-desc">Notifications are blocked for this site. Allow them in your browser\'s site settings first.</div>';
  else body='<button class="'+(on?'pg-action-outline':'pg-action')+'" id="notifyBtn" onclick="toggleNotify()">'+(on?'Turn off for this device':'Turn on for this device')+'</button>'+
    (on&&notifyChats!==null?notifyChoice('notifyChats','New messages',notifyChats>0,false)+
      notifyChoice('notifyWords','Show what they say',notifyChats===2,!notifyChats):'')+
    '<div class="theme-opt-desc" id="notifyMsg" role="status">'+(!on?'Hear about new messages and birthdays, even when the site is closed.'
      :notifyChats===2?'Messages can be read on your locked screen. Muted chats and the shared campus chats stay quiet.'
      :notifyChats?'You see who wrote, but not what they wrote. Muted chats and the shared campus chats stay quiet.'
      :'You will hear about birthdays, even when the site is closed.')+'</div>';
  return '<div class="form-row" id="notifyRow"><label class="form-label">Phone notifications</label>'+body+'</div>';
}
function notifyChoice(id,label,on,off){
  return '<label class="notify-opt"><input type="checkbox" id="'+id+'"'+(on?' checked':'')+(off?' disabled':'')+' onchange="chooseNotify()"> '+label+'</label>';
}
/* What this device hears about new messages: 0 nothing, 1 who wrote, 2 what they wrote too.
   The server keeps it; null until it has answered. */
let notifyChats=null;
async function sendDevice(sub,chats){
  const r=await serverPost('push',Object.assign({token:readToken(),sub:sub.toJSON()},chats===undefined?{}:{chats:chats}));
  if(!r.error) notifyChats=typeof r.chats==='number'?r.chats:null;
  return r;
}
async function chooseNotify(){
  const messages=document.getElementById('notifyChats'), words=document.getElementById('notifyWords');
  const was=notifyChats, want=!messages.checked?0:words.checked||!was?2:1;
  messages.disabled=words.disabled=true;
  let problem='Could not save that. Check your connection and try again.';
  try{
    const sub=await deviceSubscription();
    if(!sub) setNotifyOwner(null);
    problem=sub?(await sendDevice(sub,want)).error:null;
  }catch(e){ /* said below */ }
  drawNotify(problem);
}
function drawNotify(problem){
  const row=document.getElementById('notifyRow');
  if(!row) return;
  row.outerHTML=notifySettingsRow();
  if(problem&&document.getElementById('notifyMsg')) document.getElementById('notifyMsg').textContent=problem;
}
function pushKeyBytes(key){
  const s=atob(key.replace(/-/g,'+').replace(/_/g,'/'));
  return Uint8Array.from(s,function(c){ return c.charCodeAt(0); });
}
async function deviceSubscription(){
  const reg=await navigator.serviceWorker.getRegistration();
  return reg?reg.pushManager.getSubscription():null;
}
async function turnNotifyOn(){
  if(await Notification.requestPermission()!=='granted') return 'Notifications were not allowed.';
  const asked=await serverPost('push',{token:readToken()});
  if(!asked.key) return asked.error||'Something went wrong. Please try again.';
  await navigator.serviceWorker.register('sw.js');
  const reg=await navigator.serviceWorker.ready;
  const sub=await reg.pushManager.getSubscription()||
    await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKeyBytes(asked.key)});
  const r=await sendDevice(sub,2);
  if(r.error){ await sub.unsubscribe(); return r.error; }
  setNotifyOwner(ME.id);
  return null;
}
async function turnNotifyOff(){
  setNotifyOwner(null);
  const sub=await deviceSubscription();
  if(!sub) return null;
  await sub.unsubscribe();   /* from here the push service refuses to deliver, whatever the server does */
  await serverPost('push',{token:readToken(),off:sub.endpoint});
  return null;
}
async function toggleNotify(){
  const btn=document.getElementById('notifyBtn');
  btn.disabled=true;
  let problem;
  try{ problem=await (notifyIsOn()?turnNotifyOff():turnNotifyOn()); }
  catch(e){ problem='Could not change notifications. Check your connection and try again.'; }
  drawNotify(problem);
}
/* On every visit: tie this device to the new session, or let go of somebody else's. */
async function refreshDevice(){
  if(!DB.birthday||!canNotify()||!notifyOwner()) return;
  try{
    if(notifyOwner()!==ME.id) return await turnNotifyOff();
    const sub=await deviceSubscription();
    if(sub) await sendDevice(sub);
    else setNotifyOwner(null);
  }catch(e){ /* offline; the next visit tries again */ }
}
