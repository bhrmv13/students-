/* Students' BMU — shared runtime for both pages (login + portal).
   Classic scripts, so these live on the global scope for app.js/login.js. */

let LOGIN_CREDENTIALS={};

/* ── session ──
   NOTE: this only says which page to draw. Anyone can set it by hand. What protects data is
   the server's token (below): without one, the server returns nothing. In demo mode there is
   no server and nothing to protect — see docs/ARCHITECTURE.md. */
const SESSION_KEY='bmuSession', CONFIRMED_KEY='bmuConfirmed', LAST_PAGE_KEY='bmuLastPage';
/* The session carries BOTH axes: which org you are acting for (horizontal) and
   who you are within it (vertical) — so every portal can gate on level and
   attribute published work to a real person. */
function setSession(identity){
  const payload=(typeof identity==='string')?{org:'student',portal:'app',account_id:identity}:(identity||{});
  payload.at=Date.now();
  try{ sessionStorage.setItem(SESSION_KEY,JSON.stringify(payload)); }catch(e){}
}
function getSession(){
  try{
    const s=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');
    /* A session naming nobody is not a session. Deliberately not the student ID rule:
       staff ids have no imposed shape. Blank is what matters — it is the parked admin
       row's id, and nothing may inherit its authority. */
    if(s&&!normalizeId(s.account_id)) return null;
    return s;
  }catch(e){ return null; }
}
function clearSession(){
  try{
    [SESSION_KEY,CONFIRMED_KEY,LAST_PAGE_KEY].forEach(function(k){ sessionStorage.removeItem(k); });
    /* a tab left over from an older sign-in must not end a newer one */
    const mine=readToken(), kept=JSON.parse(localStorage.getItem(KEEP_KEY)||'null');
    if(!mine||!kept||kept.token===mine) localStorage.removeItem(KEEP_KEY);
    /* the app lock itself stays, so the next sign-in is locked too */
    const lock=JSON.parse(localStorage.getItem('bmuLock')||'null');
    if(lock&&lock.sealed&&(!mine||lock.sealed.id===sessionStorage.getItem('bmuSealId'))){ lock.sealed=null; localStorage.setItem('bmuLock',JSON.stringify(lock)); }
  }catch(e){}
}
/* "Keep me signed in": a copy that outlives the tab, brought back by keep.js. Called at the
   sign-in doors only, so it opens where the person signed in and never inside a console
   that asked for the password again. Somebody with an app lock is always kept, but sealed (lock.js). */
const KEEP_KEY='bmuKeep';
async function keepSignIn(){
  const box=document.getElementById('keepIn'), lock=readLock(), s=getSession();
  if(!SERVER) return;
  if(lock&&s&&lock.owner===s.account_id) try{ return await sealSignIn(lock); }catch(e){ return; }
  if(!box||!box.checked) return;
  removeLock();   /* one kept sign-in per device: this person's replaces the last one's */
  try{ localStorage.setItem(KEEP_KEY,JSON.stringify({token:readToken(),session:getSession()})); }catch(e){}
}


/* ── credentials ──
   One BMU ID identifies a person everywhere, so there is exactly ONE password per
   person — keyed by the account id, never by org. This is the fix for the earlier model,
   where an org login was resolved BY password: that made the password identify as
   well as authenticate, so two members choosing the same string became ambiguous,
   and the only way to prevent it ("that password is taken") would leak someone
   else's secret. Now the ID identifies and the password only proves it, so
   duplicate passwords are harmless. */
const CRED_KEY='bmuCreds';
function credStore(){
  try{ return JSON.parse(localStorage.getItem(CRED_KEY)||'{}'); }catch(e){ return {}; }
}
/* ── what an ID is ──
   aBBCCCC, the university's own shape: one Latin letter for the degree, two digits
   of generation, four of student number. Enforced HERE rather than only in the
   sign-in box, so every lookup in the app agrees on what an identifier even is.

   This is also what keeps the parked admin row unmatchable. Its id is "",
   and a blank is not a valid ID — so it cannot resolve, cannot be verified against,
   and cannot pass its authority to anything. Structure does the work; there is no
   special case to remember and no order of checks to get right. */
const BMU_ID_RE=/^[a-z][0-9]{6}$/;
function normalizeId(v){ return String(v==null?'':v).trim().toLowerCase(); }
function isValidBmuId(v){ return BMU_ID_RE.test(normalizeId(v)); }

function accountFor(personId){
  const q=normalizeId(personId);
  if(!q) return null;
  return (DB.accounts||[]).find(function(a){return normalizeId(a.id)===q;})||null;
}
/* The example ID in the sign-in box is the first number of the newest intake. A new
   intake starts each 15 September, Tashkent time (UTC+5 all year): u07 in 2026, u08 in 2027. */
function exampleStudentId(now){
  const d=new Date((now===undefined?Date.now():now)+5*36e5);
  const started=d.getUTCMonth()>8||(d.getUTCMonth()===8&&d.getUTCDate()>=15);
  return 'u'+String(d.getUTCFullYear()-2019-(started?0:1)).padStart(2,'0')+'0001';
}
/* The two doors resolve different populations, so neither can be used to probe the
   other. The student page looks up by bmu_id — which only students have — so a staff
   id typed there is simply not a BMU ID. The staff page looks up staff by their
   internal id. Neither will ever return the admin row: its id is blank, and a blank
   is not an identifier on either side. */
function studentAccountFor(bmuId){
  const q=normalizeId(bmuId);
  if(!isValidBmuId(q)) return null;
  return (DB.accounts||[]).find(function(a){
    return a.kind==='student'&&normalizeId(a.bmu_id)===q;
  })||null;
}
/* Staff logins are basic on purpose: no imposed shape. `aBBCCCC` is a student rule
   and staff are not students, so the only requirement here is that the identifier is
   not blank — a blank would otherwise match the parked admin row. */
function staffAccountFor(staffId){
  const q=normalizeId(staffId);
  if(!q) return null;
  return (DB.accounts||[]).find(function(a){
    return a.kind==='staff'&&normalizeId(a.id)===q;
  })||null;
}
function currentPassword(account){
  if(!account) return null;
  return credStore()[account.id]||account.password;
}
/* True while the person is still using the password the university holds for them,
   rather than one they chose themselves. Not "initial" any more — the database
   password is a real password, issued the way a university issues one, not a
   placeholder waiting to be replaced. */
function usesDatabasePassword(account){
  return !!account && !credStore()[account.id];
}
function setPassword(account,next){
  const all=credStore();
  all[account.id]=next;
  try{ localStorage.setItem(CRED_KEY,JSON.stringify(all)); }catch(e){}
}
function passwordProblem(account,next){
  if(!next||next.length<8) return 'Use at least 8 characters.';
  if(account&&next===currentPassword(account)) return 'That is the password you are already using.';
  if(!/[A-Za-z]/.test(next)||!/[0-9]/.test(next)) return 'Include at least one letter and one number.';
  return null;
}
/* every hat this person can wear — same rule: not an ID, not a person */
function hatsFor(personId){
  const q=normalizeId(personId);
  if(!q) return [];
  return (DB.org_members||[]).filter(function(m){return normalizeId(m.account_id)===q;});
}
/* Organisational hats only. Being a student is itself a membership row, so it has
   to be excluded here: what "holds a position" means is a hat OTHER than student. */
function orgHatsFor(personId){
  return hatsFor(personId).filter(function(m){return m.org_id!=='student';});
}
/* ── authority tags ──
   Which consoles you may open is expressed as TAGS, not as anything you type. A
   console's tag is the lowercase short name of the club or profile it belongs to —
   'helpdesk', 'su', 'cafeteria', 'media' — and holding it is what opens that console.
   For ordinary people the tags simply ARE their membership rows, so there is one
   source of truth and no second list to keep in step.

   'admin' is the one tag that is not an org: it stands for all of them, and it
   belongs solely to the dead admin record, which cannot sign in. */
const ADMIN_TAG='admin';
function orgByTag(tag){ return (DB.orgs||[]).find(function(o){return o.tag===tag;})||null; }

/* THE RULE: the admin tag IS every tag.
   Nothing is wired by hand — no list of orgs on the account, no 26 membership
   rows. An account of kind 'admin' holds ADMIN_TAG, and holding ADMIN_TAG expands
   to every console tag there is. Add an organisation tomorrow and the admin
   reaches it with no change here and no edit to the data. */
function hasAdminTag(personId){
  const a=accountFor(personId);
  return !!a && a.kind===ADMIN_TAG;
}
function tagsFor(personId){
  const a=accountFor(personId);
  if(!a) return [];
  if(a.kind===ADMIN_TAG) return [ADMIN_TAG];
  /* for everyone else the tags simply ARE the membership rows */
  return orgHatsFor(personId).map(function(h){return h.org_id;});
}
/* …expanded, so inspecting someone's effective tags shows the truth directly
   rather than hiding it behind a special case at every call site. */
function effectiveTagsFor(personId){
  if(!hasAdminTag(personId)) return tagsFor(personId);
  const all=[ADMIN_TAG];
  (DB.orgs||[]).forEach(function(o){ if(all.indexOf(o.tag)===-1) all.push(o.tag); });
  return all;
}
function hasTag(personId,tag){ return effectiveTagsFor(personId).indexOf(tag)!==-1; }
/* Every console this person may open. The admin tag resolves to all of them, as
   synthetic hats — deliberately not 26 rows in org_members, which would put the
   administrator on every club's People roster as though they were a member. */
function consolesFor(personId){
  if(hasAdminTag(personId)){
    return (DB.orgs||[]).filter(function(o){return o.portal==='org';}).map(function(o){
      return {id:'admin-'+o.id, org_id:o.id, account_id:personId,
              position:'Administrator', level:3, via:ADMIN_TAG};
    });
  }
  return orgHatsFor(personId);
}
/* Undergraduates have a student account; staff (s…) only ever have a console.
   The admin tag carries a student view as well, which is why it is checked here. */
function hasStudentAccount(personId){
  return hatsFor(personId).some(function(m){return m.org_id==='student';})||hasAdminTag(personId);
}
/* A plain student holds no position anywhere, so their account carries no powers
   and their password guards nothing — see the note on attemptLogin(). The kind
   check matters: staff and admin accounts also hold no *student* position, but
   they exist precisely to carry authority, so the exemption must never reach them. */
function isPlainStudent(personId){
  const a=accountFor(personId);
  return !!a && a.kind==='student' && !orgHatsFor(personId).length;
}
/* …so their sign-in does not check it. Only while they are still on the issued
   one, though: choosing a password is a deliberate act, and honouring it is the
   whole point of the changer. Out of the box that is every plain student. */
function passwordIsOptional(account){
  return !!account && isPlainStudent(account.id) && usesDatabasePassword(account);
}

/* ── catering ──
   The Canteen and Cafeteria consoles change what students see, so the two sides need
   one store between them. sessionStorage would not do: the console and the portal are
   separate documents the user moves between, and the point of the mirror is that an
   edit made in one shows up in the other. Everything here falls back to the seeded
   value, so an empty store renders exactly the shipped data. */
const CATERING_KEY='bmuCatering';
function cateringStore(){
  try{ return JSON.parse(localStorage.getItem(CATERING_KEY)||'{}'); }catch(e){ return {}; }
}
function saveCatering(next){
  try{ localStorage.setItem(CATERING_KEY,JSON.stringify(next)); }catch(e){}
}
/* which week the Canteen has published; falls back to the row marked live in the data */
function liveWeekId(){
  const s=cateringStore();
  if(s.live_week&&(DB.canteen_weeks||[]).some(function(w){return w.id===s.live_week;})) return s.live_week;
  const w=(DB.canteen_weeks||[]).find(function(x){return x.status==='live';});
  return w?w.id:((DB.canteen_weeks||[])[0]||{}).id;
}
function weekCovers(w,d){
  const p=w.starts_on.split('-').map(Number), days=Math.round((d-new Date(p[0],p[1]-1,p[2]))/864e5);
  return days>=0&&days<7;
}
function setLiveWeek(id){ const s=cateringStore(); s.live_week=id; saveCatering(s); }
/* a service the kitchen has run out of — students see it struck through, not hidden */
function serviceSoldOut(id){ const s=cateringStore(); return !!(s.sold_out&&s.sold_out[id]); }
function setServiceSoldOut(id,v){
  const s=cateringStore(); s.sold_out=s.sold_out||{};
  if(v) s.sold_out[id]=true; else delete s.sold_out[id];
  saveCatering(s);
}
function cafeAvailable(item){
  const s=cateringStore();
  return (s.cafe&&s.cafe[item.id]!==undefined)?!!s.cafe[item.id]:!!item.available;
}
function setCafeAvailable(id,v){ const s=cateringStore(); s.cafe=s.cafe||{}; s.cafe[id]=!!v; saveCatering(s); }
function stockQty(row){
  const s=cateringStore();
  return (s.stock&&s.stock[row.id]!==undefined)?s.stock[row.id]:row.qty;
}
function setStockQty(id,q){ const s=cateringStore(); s.stock=s.stock||{}; s.stock[id]=Math.max(0,q); saveCatering(s); }

/* ── console inboxes ──
   Same arrangement as catering: the console writes here, the student page reads here,
   and an empty store renders exactly the shipped data. Keyed by table then row id, so
   any org given an `inbox` in orgs.json is covered. The row itself is never rewritten —
   its own status (Lost / Found) is still what the student page filters on. */
const INBOX_KEY='bmuInbox';
function inboxStore(){
  try{ return JSON.parse(localStorage.getItem(INBOX_KEY)||'{}')||{}; }catch(e){ return {}; }
}
/* what the desk did with a row — {status, handled_by} — or null if nobody has acted */
function inboxAction(table,id){
  const t=inboxStore()[table];
  return (t&&t[id])||null;
}
function setInboxAction(table,id,action){
  const s=inboxStore(); s[table]=s[table]||{}; s[table][id]=action;
  try{ localStorage.setItem(INBOX_KEY,JSON.stringify(s)); }catch(e){}
}

/* ── clubs ──
   The clubs coordinator's console writes here and the student Clubs page reads here. Three
   parts: `edits` laid over rows of clubs.json, `proposals` students have sent, and `import`,
   the coordinator's own spreadsheet, which only the console reads. */
const CLUBS_KEY='bmuClubs';
function clubsStore(){
  try{ return JSON.parse(localStorage.getItem(CLUBS_KEY)||'{}')||{}; }catch(e){ return {}; }
}
function saveClubsStore(next){
  try{ localStorage.setItem(CLUBS_KEY,JSON.stringify(next)); return true; }catch(e){ return false; }
}
function clubsWithEdits(){
  const edits=clubsStore().edits||{};
  return (DB.clubs||[]).map(function(c){return Object.assign({},c,edits[c.id]);});
}
function setClubEdit(id,patch){
  const s=clubsStore(); s.edits=s.edits||{};
  s.edits[id]=Object.assign({},s.edits[id],patch);
  saveClubsStore(s);
}
/* The spreadsheet has leaders' names and notes, so with a server it is kept there and only
   the clubs office can read it. Without one it stays in this browser. */
let deskDoc=null;
function clubImport(){ return SERVER?deskDoc:clubsStore().import; }
async function saveClubImport(doc){
  if(SERVER){
    let r;
    try{ r=await serverPost('desk',{token:readToken(),org:'clubs',doc:doc}); }catch(e){ r={}; }
    if(r.doc===undefined) return false;
    deskDoc=r.doc;
    return true;
  }
  const s=clubsStore();
  if(doc) s.import=doc; else delete s.import;
  return saveClubsStore(s);
}
/* also moves a copy imported before there was a server out of this browser */
async function loadClubImport(mayWrite){
  if(!SERVER) return;
  deskDoc=(await serverPost('desk',{token:readToken(),org:'clubs'})).doc||null;
  const s=clubsStore();
  if(!s.import||(!deskDoc&&!(mayWrite&&await saveClubImport(s.import)))) return;
  delete s.import; saveClubsStore(s);
}
/* a club with no number says nothing, rather than claiming nobody is in it */
function memberLabel(n){ return n==null?'':n+(n===1?' member':' members'); }
const PROPOSAL_PILL={Waiting:'p-amber',Approved:'p-green',Declined:'p-red'};
function clubProposals(){ return clubsStore().proposals||[]; }
function addClubProposal(p){ const s=clubsStore(); s.proposals=(s.proposals||[]).concat(p); return saveClubsStore(s); }
function updateClubProposal(id,patch){
  const s=clubsStore();
  s.proposals=(s.proposals||[]).map(function(p){return p.id===id?Object.assign({},p,patch):p;});
  saveClubsStore(s);
}

/* Entitlement: one free set per resident per service. That is the whole reason the
   sheet is published a week ahead — residents need to know what their set will be.
   It also gives the kitchen its headcount, so the console reads sets-to-prepare
   straight off the residence flag rather than guessing. */
function residentAccounts(){
  return (DB.accounts||[]).filter(function(a){return a.residence==='dorm';});
}
/* the server tells the kitchen how many, not who */
function residentCount(){ return SERVER?((DB.counts||{}).residents||0):residentAccounts().length; }
const SETS_PER_RESIDENT=1;

/* ── today ──
   The date in Tashkent (UTC+5 all year), wherever the device is. config.app.today can pin
   another date for a test. */
const DAY_KEYS=['sun','mon','tue','wed','thu','fri','sat'];
function appToday(){
  const pin=DB.config&&DB.config.app&&DB.config.app.today;
  const p=(pin||new Date(Date.now()+5*36e5).toISOString().slice(0,10)).split('-').map(Number);
  return new Date(p[0],p[1]-1,p[2]);
}
function appTodayKey(){ return DAY_KEYS[appToday().getDay()]; }

/* ── second step ──
   A static site has no server to verify a TOTP against, and any shared secret
   committed here would be public — so real Google Authenticator codes would add
   no security. The step is therefore real in FLOW but fixed in VALUE: the demo
   code is 123 456. Swapping in a server check means replacing this one function. */
const DEMO_2FA_CODE='123456';
function verifyAuthCode(input){
  return String(input||'').replace(/\s/g,'')===DEMO_2FA_CODE;
}

/* ── data access ── */
const DB={};
/* Tables about people. When the portal has a server they come from there, for the person signed
   in and nobody else, and there is no copy in data/. Must match server/src/private.js. */
const PRIVATE_TABLES=['accounts','people','profiles','org_members','conversations','conversation_members',
  'messages','notifications','library_loans','profile_posts','quiz_leaderboard','lost_found',
  'marketplace_items','radio_chat','club_team','club_posts','revision_requests','track_requests','media_items','su_team'];
async function fetchTable(name){
  if(PRIVATE_TABLES.indexOf(name)!==-1&&await findServer()) return (await privateData()).tables[name]||[];
  const res=await fetch('data/'+name+'.json',{cache:'no-cache'});
  if(!res.ok) throw new Error('data/'+name+'.json -> HTTP '+res.status);
  return res.json();
}

/* ── the server ──
   config.app.messenger_url names it. Empty means demo mode: invented people, in this browser. */
let SERVER='';
let serverAsked=null, privateAsked=null;
function findServer(){
  return serverAsked=serverAsked||fetchTable('config').then(function(c){
    const url=String((c.app||{}).messenger_url||'').replace(/\/+$/,'');
    SERVER=/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(url)?url:'';
    /* passwords that demo mode kept in this browser */
    if(SERVER) try{ localStorage.removeItem(CRED_KEY); }catch(e){}
    return SERVER;
  });
}
async function serverPost(path,body,keepalive){
  /* signing out goes at once, because the page is closing; the server lets it through without a proof */
  if(body.token&&path!=='logout') body=Object.assign({},body,{token:await provenToken(body.token)});
  const res=await fetch(SERVER+'/api/'+path,{method:'POST',keepalive:!!keepalive,
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await res.json();
  if(res.status===401) signInAgain();
  return data;
}
/* The token is the proof of who you are. It lives as long as the tab does, unless it is kept (keepSignIn). */
const TOKEN_KEY='bmuToken';
function readToken(){
  try{ return sessionStorage.getItem(TOKEN_KEY)||null; }catch(e){ return null; }
}
function saveToken(token){
  try{ if(token) sessionStorage.setItem(TOKEN_KEY,token); else sessionStorage.removeItem(TOKEN_KEY); }catch(e){}
}
function serverSignOut(){
  const token=readToken();
  if(SERVER&&token) serverPost('logout',{token:token},true).catch(function(){});
  saveToken(null);
}
/* the server no longer knows this session: it ended, or the password was changed elsewhere */
function signInAgain(){
  const s=getSession(), a=s&&accountFor(s.account_id);
  if(!s&&!readToken()) return; /* already on the way out */
  clearSession(); saveToken(null);
  location.replace((a?a.kind==='staff':(s&&s.portal==='org'))?'staff.html':'index.html');
}
function privateData(){
  return privateAsked=privateAsked||serverPost('data',{token:readToken()}).then(function(d){
    if(!d.tables) throw new Error(d.error||'no data');
    const s=getSession();
    DB.counts=d.counts;
    DB.birthday=d.birthday; DB.birthdays=d.birthdays;
    /* a session edited by hand to name somebody else */
    if(s&&s.account_id!==d.me){ signInAgain(); throw new Error('session does not match'); }
    return d;
  });
}
/* Signs in, or joins when there is a code, and loads what the next step needs.
   Returns the account, or {error}. */
async function serverSignIn(door,id,password,code){
  let r;
  try{
    r=await serverPost(code?'join':'login',{id:normalizeId(id),password:password,code:code||undefined,door:door,pub:await devicePublicKey()});
    if(!r.token) return {error:r.error||'Something went wrong. Please try again.',
      join:!code&&(r.join||looksLikeJoinCode(password))};
    clearSession(); saveToken(r.token); markConfirmed(); privateAsked=null;
    await Promise.all(['accounts','org_members'].map(async function(t){ DB[t]=await fetchTable(t); }));
  }catch(e){ saveToken(null); return {error:'Could not reach the server. Check your connection and try again.'}; }
  return accountFor(id);
}
/* people type the code into the password box, because it is what they were handed */
function looksLikeJoinCode(text){ return /^\s*[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}\s*$/i.test(text); }
/* from: {id, code} when the sign-in page sent them here */
function openJoin(door,done,from){
  openModal(from?'Welcome! Set up your account':'First time here',
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">'+(from?'You need your join code the first time. ':'Use the join code you were given. ')+'Choose your own password here, and use that from then on. The code works once. No code yet? Ask the person who invited you.</div>'+
    '<div class="form-row"><label class="form-label" for="jnId">'+(door==='staff'?'Staff ID':'BMU ID')+'</label><input class="form-input" id="jnId" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="7"></div>'+
    '<div class="form-row"><label class="form-label" for="jnCode">Join code</label><input class="form-input" id="jnCode" autocomplete="off" placeholder="XXXX-XXXX-XXXX"></div>'+
    '<div class="form-row"><label class="form-label" for="jnPass">New password</label><input class="form-input" id="jnPass" type="password" autocomplete="new-password" placeholder="At least 8 characters, a letter and a number"></div>'+
    '<div class="form-row"><label class="form-label" for="jnPass2">Repeat new password</label><input class="form-input" id="jnPass2" type="password" autocomplete="new-password"></div>'+
    '<div class="login-error" id="jnErr"></div><button class="pg-action" id="jnGo" style="width:100%;justify-content:center">Join</button>');
  const el=function(i){ return document.getElementById(i); }, go=el('jnGo');
  el('modalBody').onkeydown=function(e){ if(e.key==='Enter'&&e.target.tagName==='INPUT') go.click(); };
  go.onclick=async function(){
    const pass=el('jnPass').value, code=el('jnCode').value.trim(), err=el('jnErr');
    let a={error:!code?'Enter your join code.':(passwordProblem(null,pass)||(pass!==el('jnPass2').value?'Those two do not match.':null))};
    if(!a.error){ go.disabled=true; a=await serverSignIn(door,el('jnId').value,pass,code); go.disabled=false; }
    if(!a||a.error){ err.textContent=(a&&a.error)||'This account is not ready yet.'; err.classList.add('show'); return; }
    if(a.kind!==door){ serverSignOut(); err.textContent='Please join on the '+(a.kind==='staff'?'staff':'student')+' sign-in page. Your password is saved.'; err.classList.add('show'); return; }
    closeModal(); done(a,pass);
  };
  if(from){ el('jnId').value=normalizeId(from.id); if(looksLikeJoinCode(from.code||'')) el('jnCode').value=from.code.trim().toUpperCase(); }
  (from?(el('jnCode').value?el('jnPass'):el('jnCode')):el('jnId')).focus();
}

/* Returns the crest twice over, because the two uses need opposite things:
   .inline — width/height stripped so CSS sizes it, and the <defs>/clipPath removed.
             Those clipPaths are full-canvas rects (no-ops), but their ids are fixed
             strings: injecting the same crest into the header AND the SU card would
             duplicate them across SVG roots, and url(#id) then resolves to whichever
             came first — which silently blanks the other crest.
   .file   — untouched, keeping the intrinsic width/height a favicon data URI needs
             to rasterise (a viewBox alone is not enough). */
async function fetchBrandSvg(file){
  const res=await fetch('assets/brand/'+file);
  if(!res.ok) return {inline:'',file:''};
  const raw=(await res.text()).trim();
  const inline=raw
    .replace(/\s(?:width|height)="[^"]*"/g,'')
    .replace(/<defs>[\s\S]*?<\/defs>/g,'')
    .replace(/\sclip-path="url\(#[^)]*\)"/g,'')
    .trim();
  return {inline:inline,file:raw};
}


/* Shared password changer — one password per person, so this is reachable from
   the student portal and every console and always edits the same credential. */
function findSessionAccount(){
  const ss=getSession();
  return ss?accountFor(ss.account_id):null;
}
function openPasswordChanger(){
  const a=findSessionAccount();
  if(!a){ openModal('Change password','<div class="td-bio">Could not identify your account.</div>'); return; }
  openModal('Change password',
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Signed in as <b>'+escapeHtml(a.name)+
      '</b> · ID '+escapeHtml(a.bmu_id||a.id)+'. This is your one password — it works wherever you sign in.</div>'+
    (!SERVER&&passwordIsOptional(a)
      ? '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">You hold no organisation position, so sign-in currently accepts <b>any</b> password for your ID. Set one here and it will be required from then on.</div>'
      : '')+
    '<div class="form-row"><label class="form-label">Current password</label>'+
      '<input class="form-input" id="pcCur" type="password" autocomplete="current-password"></div>'+
    '<div class="form-row"><label class="form-label">New password</label>'+
      '<input class="form-input" id="pcNew" type="password" autocomplete="new-password" placeholder="At least 8 characters, a letter and a number"></div>'+
    '<div class="form-row"><label class="form-label">Repeat new password</label>'+
      '<input class="form-input" id="pcNew2" type="password" autocomplete="new-password"></div>'+
    '<div class="login-error" id="pcError">—</div>'+
    '<button class="pg-action" style="width:100%;justify-content:center" onclick="savePasswordChange()">Save new password</button>');
}
async function savePasswordChange(){
  const a=findSessionAccount();
  const err=document.getElementById('pcError');
  const cur=document.getElementById('pcCur').value;
  const n1=document.getElementById('pcNew').value;
  const n2=document.getElementById('pcNew2').value;
  function fail(m){ err.textContent=m; err.classList.add('show'); }
  if(!SERVER&&cur!==currentPassword(a)) return fail('That is not your current password.');
  const problem=passwordProblem(a,n1)||(n1!==n2?'Those two do not match.':null);
  if(problem) return fail(problem);
  if(n1===cur) return fail('That is the password you are already using.');
  if(SERVER){
    let r;
    try{ r=await serverPost('password',{token:readToken(),password:cur,next:n1}); }
    catch(e){ r={error:'Could not reach the server. Your password was not changed.'}; }
    if(!r.ok) return fail(r.error);
  } else setPassword(a,n1);
  closeModal();
  if(typeof addNotification==='function') addNotification('🔐','Your password was changed',function(){});
}

/* ── modal ── */
function openModal(title,bodyHTML){
  document.getElementById('modalTitle').textContent=title;
  document.getElementById('modalBody').innerHTML=bodyHTML;
  const overlay=document.getElementById('modalOverlay'), box=overlay.querySelector('.modal-box');
  if(!overlay.classList.contains('open')) modalOpener=document.activeElement;
  overlay.classList.add('open');
  box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','modalTitle');
  box.tabIndex=-1; box.focus({preventScroll:true}); box.scrollTop=0;
}
let modalOpener=null;              /* where the keyboard goes back to */
function closeModal(){
  const overlay=document.getElementById('modalOverlay');
  if(!overlay.classList.contains('open')) return;
  overlay.classList.remove('open');
  if(modalOpener&&modalOpener.isConnected) modalOpener.focus({preventScroll:true});
  modalOpener=null;
}

/* ── account menu ────────────────────────────────────────────────────────────
   One button in the header of the portal and of every console. It lists the student account and
   each console this ID holds, so any of them opens from any other. The Moderate buttons on student
   pages use the same chooseConsole().
   The password is asked for only when it was last typed, or a console last opened, more than
   CONFIRM_FOR ago. That is for a screen left unattended. What a person may read or change is
   decided by the server, from their token. */
const CONFIRM_FOR=30*60*1000;
function markConfirmed(){ try{ sessionStorage.setItem(CONFIRMED_KEY,String(Date.now())); }catch(e){} }
function recentlyConfirmed(){
  try{ const age=Date.now()-Number(sessionStorage.getItem(CONFIRMED_KEY)); return age>=0&&age<CONFIRM_FOR; }catch(e){ return false; }
}
function levelLabel(l){ return ({1:'Member',2:'Officer',3:'Lead'})[l]||'Member'; }

/* here: 'app', or the id of the console being shown */
function renderAccountMenu(here){
  const box=document.getElementById('acctMenu'), ss=getSession();
  if(!box||!ss) return;
  const hats=consolesFor(ss.account_id);
  /* a student with no console has nowhere to switch to */
  if(here==='app'&&!hats.length){ box.innerHTML=''; return; }
  const tile=function(bg,icon){ return '<span class="console-opt-ico" style="background:'+escapeHtml(bg||'var(--navy)')+'">'+escapeHtml(icon)+'</span>'; };
  const places=hats.map(function(h){
    const o=(DB.orgs||[]).find(function(x){return x.id===h.org_id;})||{};
    return {id:h.org_id,tile:tile(o.gradient,o.emoji||'\u{1F3E2}'),name:o.name||h.org_id,role:h.position+' · '+levelLabel(h.level)};
  });
  if(hasStudentAccount(ss.account_id)) places.unshift({id:'app',tile:tile('','\u{1F393}'),name:'My student account',role:'Student'});
  const now=places.find(function(p){return p.id===here;})||{tile:tile('','\u{1F3E2}'),role:ss.position||''};
  box.innerHTML=
    '<button type="button" class="acct-btn" id="acctBtn" aria-haspopup="true" aria-expanded="false" aria-controls="acctList" title="Switch console">'+
      now.tile+'<span class="acct-txt"><span class="acct-n">'+escapeHtml(ss.name)+'</span><span class="acct-r">'+escapeHtml(here==='app'?'Switch console':now.role)+'</span></span>'+
      '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="7 9 12 4 17 9"/><polyline points="7 15 12 20 17 15"/></svg></button>'+
    '<div class="acct-list" id="acctList" hidden>'+
      '<div class="acct-hd"><b>'+escapeHtml(ss.name)+'</b> · '+escapeHtml(ss.account_id)+'</div>'+
      places.map(function(p){
        const on=p.id===here;
        return '<button type="button" class="acct-opt'+(on?' on':'')+'"'+(on?' aria-current="true"':'')+' data-place="'+escapeHtml(p.id)+'">'+p.tile+
          '<span class="acct-txt"><span class="console-opt-n">'+escapeHtml(p.name)+'</span><span class="console-opt-r">'+escapeHtml(p.role)+'</span></span>'+
          (on?'<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>':'')+'</button>';
      }).join('')+
      (here==='app'?'':'<button type="button" class="acct-opt acct-pass">Change password</button>'+
        (SERVER?'<button type="button" class="acct-opt acct-devices">Signed-in devices</button>':''))+
    '</div>';
  const btn=document.getElementById('acctBtn'), list=document.getElementById('acctList');
  const show=function(open){ list.hidden=!open; btn.setAttribute('aria-expanded',String(open)); };
  btn.onclick=function(){ show(list.hidden); };
  list.onclick=function(e){
    const b=e.target.closest('button'); if(!b) return;
    show(false);
    if(b.classList.contains('acct-pass')) openPasswordChanger();
    else if(b.classList.contains('acct-devices')) openDevices();
    else if(b.dataset.place===here) return;
    else if(b.dataset.place==='app') openStudentAccount();
    else chooseConsole(b.dataset.place);
  };
  box.onkeydown=function(e){
    if(e.key==='Escape'&&!list.hidden){ e.stopPropagation(); show(false); btn.focus(); return; }
    if(e.key!=='ArrowDown'&&e.key!=='ArrowUp') return;
    e.preventDefault(); show(true);
    const all=Array.from(list.querySelectorAll('button')), i=all.indexOf(document.activeElement);
    all[e.key==='ArrowDown'?(i+1)%all.length:(i<=0?all.length:i)-1].focus();
  };
  if(!box.dataset.ready){
    box.dataset.ready='1';
    document.addEventListener('click',function(e){
      const l=document.getElementById('acctList');
      if(l&&!l.hidden&&!box.contains(e.target)){ l.hidden=true; document.getElementById('acctBtn').setAttribute('aria-expanded','false'); }
    });
  }
}

/* page: a page to open there; without one, the page they left */
function openStudentAccount(page){
  const ss=getSession(); if(!ss||!hasStudentAccount(ss.account_id)) return;
  let hash=page?'#'+page:'';
  if(!page) try{ hash=sessionStorage.getItem(LAST_PAGE_KEY)||''; }catch(e){}
  setSession({org:'student',orgName:'BMU Students',portal:'app',
              account_id:ss.account_id,name:ss.name,initials:ss.initials,position:'Student',level:1});
  location.href='app.html'+hash;
}

let PENDING_CONSOLE=null;
function chooseConsole(orgId){
  const ss=getSession();
  const hat=consolesFor(ss.account_id).find(function(h){return h.org_id===orgId;});
  const org=(DB.orgs||[]).find(function(o){return o.id===orgId;});
  if(!hat||!org) return;
  PENDING_CONSOLE={org:org,hat:hat,session:ss};
  if(recentlyConfirmed()) return enterConsole();
  const intro='<div class="org-step-badge">'+escapeHtml(org.emoji||'')+' '+escapeHtml(org.name)+'</div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Opening as <b>'+escapeHtml(ss.name)+'</b> — '+escapeHtml(hat.position)+'. ';
  if(SERVER) openModal('Confirm it is you',intro+'It has been a while, so enter your password again.</div>'+
    '<input class="form-input" id="switchCode" type="password" autocomplete="current-password" aria-label="Password" onkeydown="if(event.key===\'Enter\')confirmConsoleSwitch()">'+
    '<div class="login-error" id="switchErr"></div>'+
    '<button class="pg-action" style="width:100%;justify-content:center" onclick="confirmConsoleSwitch()">Enter console</button>');
  else openModal('Authenticator',intro+
    'Enter the 6-digit code from your authenticator app.</div>'+
    '<input class="form-input code-input" id="switchCode" type="text" inputmode="numeric" maxlength="7" '+
      'autocomplete="one-time-code" placeholder="123 456" onkeydown="if(event.key===\'Enter\')confirmConsoleSwitch()">'+
    '<div class="login-error" id="switchErr">That code isn\'t right. Try again.</div>'+
    '<div class="login-hint" style="text-align:left">Demo build — the code is always <b>123 456</b>.</div>'+
    '<button class="pg-action" style="width:100%;justify-content:center" onclick="confirmConsoleSwitch()">Enter console</button>');
  const f=document.getElementById('switchCode'); if(f) f.focus();
}
async function confirmConsoleSwitch(){
  const err=document.getElementById('switchErr');
  if(SERVER){
    let r;
    try{ r=await serverPost('check',{token:readToken(),password:document.getElementById('switchCode').value}); }
    catch(e){ r={error:'Could not reach the server. Please try again.'}; }
    if(!r.ok){ err.textContent=r.error; err.classList.add('show'); return; }
  } else if(!verifyAuthCode((document.getElementById('switchCode')||{}).value)){
    if(err) err.classList.add('show');
    const f=document.getElementById('switchCode'); if(f) f.select();
    return;
  }
  enterConsole();
}
function enterConsole(){
  const c=PENDING_CONSOLE;
  markConfirmed();
  if(c.session.portal==='app') try{ sessionStorage.setItem(LAST_PAGE_KEY,location.hash); }catch(e){}
  setSession({org:c.org.id,orgName:c.org.name,portal:'org',
              account_id:c.session.account_id,name:c.session.name,initials:c.session.initials,
              position:c.hat.position,level:c.hat.level});
  location.href='org.html';
}

/* ── helpers ── */
function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}
/* A value as an argument inside an inline handler: onclick="openClub('+jsArg(id)+')".
   escapeHtml alone is not enough there. The browser decodes the attribute before running it,
   so an escaped quote is a real quote again by the time it is code. This brings its own quotes. */
function jsArg(v){ return escapeHtml(JSON.stringify(String(v==null?'':v))); }

/* An avatar's inline style from its stored gradient. White is the one value that needs
   help: it has to follow the theme, with ink and an edge, or initials vanish on it. */
function avatarStyle(gradient){
  return (!gradient||gradient==='#ffffff')
    ? 'background:var(--surface);color:var(--navy-ink);border:1px solid var(--border)'
    : 'background:'+gradient;
}

function legacyCopy(text,done){
  /* clipboard API needs a secure context — fall back for plain http */
  const ta=document.createElement('textarea');
  ta.value=text; ta.setAttribute('readonly','');
  ta.style.position='fixed'; ta.style.opacity='0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); done(); }catch(e){}
  document.body.removeChild(ta);
}

/* ── theme ── */
/* Two real artworks, not a recolour: a NAVY shield (for light backgrounds) and a
   WHITE shield (for dark ones). Named by the ink, not by a theme, because each
   render site picks by the luminance of the surface behind it — the app chrome,
   a card surface, and the browser tab can each be a different brightness. */
let BMU_CREST_NAVY='';
let BMU_CREST_WHITE='';
function updateLogosForTheme(theme){
  const dark=theme==='dark';
  /* chrome (header) and card surfaces both flip with the theme, so they take the
     same shield; kept as separate lookups so they can diverge if chrome does. */
  const chromeCrest=crestInline(dark?BMU_CREST_WHITE:BMU_CREST_NAVY);
  const surfaceCrest=crestInline(dark?BMU_CREST_WHITE:BMU_CREST_NAVY);
  if(chromeCrest) document.querySelectorAll('.hdr-logo').forEach(function(el){el.innerHTML=chromeCrest;});
  if(surfaceCrest) document.querySelectorAll('.login-logo,.su-logo').forEach(function(el){el.innerHTML=surfaceCrest;});
  updateFavicon();   /* independent of the app theme — see below */
}
function crestInline(c){ return c&&c.inline?c.inline:''; }
function crestFile(c){ return c&&c.file?c.file:''; }
/* The tab icon must contrast with the BROWSER's colour scheme (the tab strip),
   which is independent of the in-app theme. Deliberately NOT gated on the app
   theme's crest: a light app on a dark browser still needs the white shield. */
function updateFavicon(){
  const dark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;
  /* the FILE form: a favicon needs the intrinsic width/height to rasterise */
  const svg=crestFile(dark?BMU_CREST_WHITE:BMU_CREST_NAVY);
  if(!svg) return;                       /* guard on the crest it actually needs */
  const old=document.getElementById('faviconLink');
  if(!old) return;
  /* Replace the <link> rather than mutating .href — browsers cache the icon and
     often will not repaint on an href change alone.
     encodeURIComponent, not btoa: the crest SVGs contain non-Latin1 characters. */
  const link=document.createElement('link');
  link.rel='icon'; link.type='image/svg+xml'; link.id='faviconLink';
  link.href='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  old.replaceWith(link);
}
function setResolvedTheme(theme){
  document.documentElement.dataset.theme=theme;
  updateLogosForTheme(theme);
  const nav=document.querySelector('#themeNav span');
  if(nav) nav.textContent=theme==='dark'?'Light theme':'Dark theme';
}
/* the quick switch in the sidebar; Settings has the automatic modes */
function toggleTheme(){ applyThemeMode(resolveTheme(themeMode)==='dark'?'light':'dark'); }
const THEME_MODES=[
  {key:'light',label:'Light',desc:'Always use light theme',icon:'☀️'},
  {key:'dark',label:'Dark',desc:'Always use dark theme',icon:'🌙'},
  {key:'system',label:'System',desc:'Match your device setting',icon:'💻'},
  {key:'cycle',label:'Daylight cycle',desc:'Light by day, dark by night',icon:'🌗'}
];
let themeMode=localStorage.getItem('bmuThemeMode')||'light';
let cycleIntervalId=null;
const systemThemeMQ=window.matchMedia('(prefers-color-scheme: dark)');
/* keep the browser-tab icon in sync when the OS/browser scheme flips (separate from
   the app theme; coexists with the mode==='system' onchange handler set below) */
try{ systemThemeMQ.addEventListener('change',updateFavicon); }
catch(e){ try{ systemThemeMQ.addListener(updateFavicon); }catch(e2){} }
function resolveTheme(mode){
  if(mode==='dark') return 'dark';
  if(mode==='system') return systemThemeMQ.matches?'dark':'light';
  if(mode==='cycle'){
    const h=new Date().getHours();
    return (h>=19||h<7)?'dark':'light';
  }
  return 'light';
}
function applyThemeMode(mode){
  themeMode=mode;
  localStorage.setItem('bmuThemeMode',mode);
  setResolvedTheme(resolveTheme(mode));
  systemThemeMQ.onchange=mode==='system'?function(){setResolvedTheme(resolveTheme('system'));}:null;
  if(cycleIntervalId){clearInterval(cycleIntervalId);cycleIntervalId=null;}
  if(mode==='cycle'){
    cycleIntervalId=setInterval(function(){setResolvedTheme(resolveTheme('cycle'));},300000);
  }
  document.querySelectorAll('.theme-opt').forEach(function(el){
    el.classList.toggle('sel',el.dataset.mode===mode);
  });
}

/* ── keyboard and screen readers ──
   Most controls are plain elements with a click handler. This gives each one a place in the Tab
   order and Enter/Space, and ties form labels to their fields, for everything drawn now or later. */
const NOT_A_CONTROL='a,button,input,select,textarea,label,[tabindex],.modal-overlay,.mobile-backdrop,.chat-msgs';
let fieldCount=0, reachTimer=null;
function makeReachable(){
  reachTimer=null;
  document.querySelectorAll('body *').forEach(function(el){
    if(!el.onclick||el.matches(NOT_A_CONTROL)) return;
    el.tabIndex=0; el.dataset.keys='';
    /* a card with its own button inside cannot itself be announced as a button */
    if(!el.querySelector('button,a,[onclick]')) el.setAttribute('role','button');
  });
  document.querySelectorAll('.form-row>label:not([for])').forEach(function(label){
    const field=label.parentElement.querySelector('input,select,textarea');
    if(!field) return;
    if(!field.id) field.id='field-'+(++fieldCount);
    label.htmlFor=field.id;
  });
}
document.addEventListener('keydown',function(e){
  if((e.key!=='Enter'&&e.key!==' ')||!e.target.dataset||e.target.dataset.keys===undefined) return;
  e.preventDefault();
  e.target.click();
});
makeReachable();
/* once for a burst of changes, and after their click handlers are in place */
new MutationObserver(function(){ if(!reachTimer) reachTimer=setTimeout(makeReachable,50); })
  .observe(document.body,{childList:true,subtree:true});
