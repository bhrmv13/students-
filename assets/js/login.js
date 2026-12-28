/* Login page. Loads just what the sign-in screen needs, rather than the whole dataset.
   With a server, the server checks the password; without one this is a demo and the page does. */
function togglePasswordVisibility(){
  const input=document.getElementById('loginPassword');
  const icon=document.getElementById('pwToggleIcon');
  const btn=document.getElementById('pwToggleBtn');
  const showing=input.type==='password';
  input.type=showing?'text':'password';
  btn.setAttribute('aria-label',showing?'Hide password':'Show password');
  icon.innerHTML=showing
    ?'<path d="M17.94 17.94A10.94 10.94 0 0112 20c-7 0-11-8-11-8a21.8 21.8 0 015.06-6.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a21.8 21.8 0 01-2.16 3.19M14.12 14.12a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
    :'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
}
let loginHelpShown=false;
function handleLoginSubmit(e){
  if(e) e.preventDefault();
  attemptLogin();
  return false;
}
/* ── the ID field ──
   aBBCCCC is a strict shape: one Latin letter for the degree, then six digits —
   two for the generation, four for the student number. Enforced as you type
   rather than only on submit, so a wrong character never lands in the box.
   Caret position is preserved, otherwise editing mid-string throws you to the end. */
function normalizeBmuId(el){
  const raw=String(el.value||'');
  let caret=el.selectionStart; if(caret===null||caret===undefined) caret=raw.length;
  let out='', keptBeforeCaret=0;
  for(let i=0;i<raw.length&&out.length<7;i++){
    let ch=raw.charAt(i), ok;
    if(out.length===0){ ok=/[A-Za-z]/.test(ch); if(ok) ch=ch.toLowerCase(); }
    else ok=/[0-9]/.test(ch);
    if(ok){ out+=ch; if(i<caret) keptBeforeCaret++; }
  }
  if(out!==raw){
    el.value=out;
    try{ el.setSelectionRange(keptBeforeCaret,keptBeforeCaret); }catch(e){}
  }
}

let PENDING=null;                      /* the account proven by the password */

function attemptLogin(){
  /* One door, one identity. The BMU ID (aBBCCCC — degree, generation, student
     number) says WHO you are; the password only proves it. Nothing else goes in
     either field: there are no organisation codes any more, because the ID plus
     the memberships behind it already say what you are and what you may open. */
  const rawId=(document.getElementById('loginIdentifier').value||'').trim();
  const pass=(document.getElementById('loginPassword').value||'');
  const errEl=document.getElementById('loginError');
  if(!rawId) return failLogin(errEl,'Enter your BMU ID.');
  if(!isValidBmuId(rawId))
    return failLogin(errEl,'A BMU ID is one letter then six digits — like '+exampleStudentId()+'.');
  if(SERVER) return attemptServerLogin(rawId,pass,errEl);
  const acct=findAccount(rawId);
  if(!acct) return failLogin(errEl,'No BMU ID matches that.');
  /* An account can exist in the database without being able to sign in. The admin
     record is exactly that: it carries the authority it WOULD hold, but has no
     credential, because how non-student logins get registered is not designed yet.
     Checked before the password so there is no path in at all, not merely a hard one. */
  if(acct.login_enabled===false||!currentPassword(acct))
    return failLogin(errEl,'This account exists but cannot sign in yet.');
  if(!pass) return failLogin(errEl,'Enter your password.');

  /* A student who holds no position anywhere has nothing to protect, so their
     password is not checked — until they deliberately set one. Everyone who does
     hold a position is checked in full. */
  if(!passwordIsOptional(acct)&&currentPassword(acct)!==pass)
    return failLogin(errEl,'Incorrect password. Please try again.');

  errEl.classList.remove('show');
  PENDING={account:acct};
  /* No forced first-run change: the database password is the real one, held for you
     the way a university holds it, not a placeholder you must trade in. Changing it
     stays available from Settings whenever you want to. */
  completeLogin();
}

async function attemptServerLogin(id,pass,errEl){
  const btn=document.querySelector('.login-btn');
  btn.disabled=true;
  const a=await serverSignIn('student',id,pass);
  btn.disabled=false;
  if(a&&a.join){ document.getElementById('loginPassword').value=''; errEl.classList.remove('show'); return openJoin('student',enterPortal,{id:id,code:pass}); }
  if(!pass) return failLogin(errEl,'Enter your password.');
  if(!a||a.error) return failLogin(errEl,(a&&a.error)||'This account is not ready yet.');
  enterPortal(a,pass);
}
function enterPortal(acct,pass){
  PENDING={account:acct,password:pass};
  completeLogin();
}

function failLogin(errEl,msg){
  errEl.textContent=msg;
  errEl.classList.add('show');
  const idBad=/BMU ID/.test(msg);
  document.getElementById('loginPassword').value='';
  document.getElementById(idBad?'loginIdentifier':'loginPassword').focus();
  const link=document.getElementById('loginHelpLink');
  if(SERVER) return;
  if(link) link.classList.add('show');
  if(!loginHelpShown) showLoginHelp();
}
function findAccount(id){
  /* Students only. Staff have their own door at staff.html; resolving them here would
     let the student box confirm which staff ids exist. */
  return studentAccountFor(id);
}

/* ── steps ── */
function showStep(name){
  document.getElementById('loginForm').style.display=name==='creds'?'':'none';
  document.getElementById('newPassStep').classList.toggle('show',name==='newpass');
  document.getElementById('orgStep').classList.toggle('show',name==='org');
  if(name==='org'){
    /* Reached from the password route by staff, who have no student account.
       With several consoles it asks which one first; with one it goes straight
       to the code, because the ID has already said who is acting. */
    const many=document.getElementById('orgStepPick');
    const codeArea=document.getElementById('orgStepCode');
    if(!PENDING.hat){
      const hats=consolesFor(PENDING.account.id);
      document.getElementById('orgStepBadge').textContent='\uD83C\uDFE2 Choose a console';
      document.getElementById('orgStepWho').innerHTML=
        'Signing in as <b>'+escapeHtml(PENDING.account.name)+'</b>. You hold '+hats.length+' positions — pick one.';
      many.innerHTML=hats.map(function(h){
        const o=(DB.orgs||[]).find(function(x){return x.id===h.org_id;})||{};
        return '<button class="console-opt" onclick="pickConsole('+jsArg(h.org_id)+')">'+
          '<span class="console-opt-ico">'+escapeHtml(o.emoji||'\uD83C\uDFE2')+'</span>'+
          '<span><span class="console-opt-n">'+escapeHtml(o.name||h.org_id)+'</span>'+
          '<span class="console-opt-r">'+escapeHtml(h.position)+'</span></span></button>';
      }).join('');
      many.style.display='';
      codeArea.style.display='none';
      return;
    }
    many.style.display='none';
    many.innerHTML='';
    codeArea.style.display='';
    document.getElementById('orgStepBadge').textContent=PENDING.org.emoji+' '+PENDING.org.name;
    document.getElementById('orgStepWho').innerHTML=
      'Signing in as <b>'+escapeHtml(PENDING.account.name)+'</b> — '+escapeHtml(PENDING.hat.position)+
      '. Enter the 6-digit code from your authenticator app.';
    document.getElementById('twofaError').classList.remove('show');
    document.getElementById('twofaCode').value='';
    document.getElementById('twofaCode').focus();
  }
  if(name==='newpass'){
    document.getElementById('newPassError').classList.remove('show');
    document.getElementById('newPass1').value='';
    document.getElementById('newPass2').value='';
    document.getElementById('newPass1').focus();
  }
}
function cancelLogin(){
  PENDING=null;
  document.getElementById('loginPassword').value='';
  showStep('creds');
}
function submitAuthCode(){
  const err=document.getElementById('twofaError');
  if(!verifyAuthCode(document.getElementById('twofaCode').value)){
    err.classList.add('show');
    document.getElementById('twofaCode').select();
    return;
  }
  err.classList.remove('show');
  enterConsole();
}
function enterConsole(){
  const a=PENDING.account, org=PENDING.org, hat=PENDING.hat;
  setSession({org:org.id,orgName:org.name,portal:'org',
              account_id:a.id,name:a.name,initials:a.initials,
              position:hat.position,level:hat.level});
  location.href='org.html';
}
function submitNewPassword(){
  const err=document.getElementById('newPassError');
  const a=document.getElementById('newPass1').value;
  const b=document.getElementById('newPass2').value;
  const problem=passwordProblem(PENDING.account,a)||(a!==b?'Those two do not match.':null);
  if(problem){ err.textContent=problem; err.classList.add('show'); return; }
  setPassword(PENDING.account,a);
  completeLogin();
}
/* You land on your own account. Consoles are not chosen here any more — a student
   picks one from the switcher inside the portal. Staff have no student account, so
   for them the console IS the destination, and the authenticator still guards it. */
function completeLogin(){
  const acct=PENDING.account;
  rememberCredential(acct.id,PENDING.password||currentPassword(acct));
  if(SERVER&&!hasStudentAccount(acct.id)){
    serverSignOut();
    return failLogin(document.getElementById('loginError'),'This account has no student portal yet.');
  }
  if(!hasStudentAccount(acct.id)){
    const hats=consolesFor(acct.id);
    if(!hats.length) return failLogin(document.getElementById('loginError'),
      'This account has no portal and no console yet.');
    PENDING.hat=(hats.length===1)?hats[0]:null;
    PENDING.org=PENDING.hat?(DB.orgs||[]).find(function(o){return o.id===PENDING.hat.org_id;}):null;
    return showStep('org');
  }
  const hat=hatsFor(acct.id).find(function(h){return h.org_id==='student';});
  const org=(DB.orgs||[]).find(function(o){return o.id==='student';})||{};
  setSession({org:'student',orgName:org.name,portal:'app',
              account_id:acct.id,name:acct.name,initials:acct.initials,
              position:hat?hat.position:'Student',level:hat?hat.level:1});
  keepSignIn();
  location.href='app.html';
}
/* staff with more than one console */
function pickConsole(orgId){
  const hats=consolesFor(PENDING.account.id);
  PENDING.hat=hats.find(function(h){return h.org_id===orgId;})||null;
  PENDING.org=(DB.orgs||[]).find(function(o){return o.id===orgId;})||null;
  showStep('org');
}
/* Ask the browser's own password manager to remember this — it is the browser
   that stores it, we never persist a credential ourselves. Chromium-only API,
   and it needs a secure context, so guard and ignore failures. */
function rememberCredential(identifier,password){
  try{
    if(window.PasswordCredential&&navigator.credentials&&navigator.credentials.store){
      /* rejects asynchronously on browsers without the API, so catch the promise
         too — a bare try/catch here never sees it and it lands as an unhandled
         rejection in the console. */
      const stored=navigator.credentials.store(new window.PasswordCredential({
        id:identifier,password:password,name:"Students' BMU"
      }));
      if(stored&&stored.catch) stored.catch(function(){});
    }
  }catch(err){ /* unsupported or declined — nothing to do */ }
}
function showLoginHelp(){
  loginHelpShown=true;
  const demoId=(DB.config&&DB.config.auth_demo&&DB.config.auth_demo.student_id)||'u050001';
  openModal("We couldn't sign you in",
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Those details didn\'t match. A typo is easy enough — but there is a likelier reason.</div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">If you just tried your <b>real BMU ID or password</b>: this portal is still in development and is not connected to the university\'s login system yet, so genuine credentials cannot work here. Please use the demo account instead:</div>'+
    '<div class="login-help-creds">'+
      '<div><span>Your ID</span><b>'+escapeHtml(demoId)+'</b></div>'+
      '<div><span>Password</span><b>'+escapeHtml(LOGIN_CREDENTIALS.password)+'</b></div>'+
    '</div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Would you like me to fill it in for you?</div>'+
    '<div class="login-help-actions">'+
      '<button class="pg-action" onclick="acceptLoginHelp()">Yes, fill it in</button>'+
      '<button class="pg-action-outline" onclick="declineLoginHelp()">No, I\'m OK</button>'+
    '</div>'
  );
}
function declineLoginHelp(){
  closeModal();
  showDemoCredsCard();
}
function showDemoCredsCard(){
  const card=document.getElementById('demoCredsCard');
  if(!card) return;
  const demoId=(DB.config&&DB.config.auth_demo&&DB.config.auth_demo.student_id)||'u050001';
  document.getElementById('dccId').textContent=demoId;
  document.getElementById('dccPassword').textContent=LOGIN_CREDENTIALS.password;
  card.classList.add('show');
}
function copyDemoField(id,btn){
  const text=document.getElementById(id).textContent;
  const done=function(){
    const original=btn.textContent;
    btn.textContent='Copied'; btn.classList.add('copied');
    setTimeout(function(){ btn.textContent=original; btn.classList.remove('copied'); },1400);
  };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(function(){ legacyCopy(text,done); });
  } else legacyCopy(text,done);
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
function acceptLoginHelp(){
  closeModal();
  fillDemoLogin(true);
}
function fillDemoLogin(highlight){
  const id=document.getElementById('loginIdentifier');
  const pw=document.getElementById('loginPassword');
  id.value=LOGIN_CREDENTIALS.id;
  pw.value=LOGIN_CREDENTIALS.password;
  const err=document.getElementById('loginError');
  if(err) err.classList.remove('show');
  if(highlight){ flashAutofill(id); flashAutofill(pw); }
  const btn=document.querySelector('.login-btn');
  if(btn) btn.focus();
}
function flashAutofill(el){
  el.classList.remove('autofilled');
  void el.offsetWidth;                 /* reflow so the animation restarts */
  el.classList.add('autofilled');
  setTimeout(function(){ el.classList.remove('autofilled'); },1900);
}
function showDemoNotice(){
  openModal('👋 Welcome — this is a demo',
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Students\' BMU is a fictional prototype built to showcase a university student portal. No real student data is used, and nothing you do here is saved once you leave.</div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Click below and we\'ll fill in the demo login for you.</div>'+
    '<div class="pg-action" style="width:100%;justify-content:center" onclick="acknowledgeDemoNotice()">Got it — fill demo login</div>'
  );
}
function acknowledgeDemoNotice(){
  closeModal();
  fillDemoLogin(true);
}
document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeModal(); });

async function bootstrapLogin(){
  document.getElementById('loginIdentifier').placeholder='e.g. '+exampleStudentId();
  try{
    await findServer();
    /* before sign-in the server has nothing to say about anybody */
    const people=function(t){ return SERVER?[]:fetchTable(t); };
    const both=await Promise.all([fetchTable('config'),fetchBrandSvg('crest-navy.svg'),fetchBrandSvg('crest-white.svg'),fetchTable('orgs'),people('org_members'),people('accounts')]);
    DB.config=both[0];
    DB.orgs=both[3];
    DB.org_members=both[4];
    DB.accounts=both[5];
    BMU_CREST_NAVY=both[1];
    BMU_CREST_WHITE=both[2];
    const auth=(DB.config&&DB.config.auth_demo)||{};
    LOGIN_CREDENTIALS={id:(auth.student_id||'u050001'),password:auth.password||'StudentA'};
  }catch(err){
    console.error('[Students BMU] could not load sign-in config:',err);
    const e=document.getElementById('loginError');
    if(e){
      e.textContent='Could not load sign-in data. Open this over http(s) — a copy opened straight from disk cannot fetch its data files.';
      e.classList.add('show');
    }
    return;
  }
  applyThemeMode(themeMode);
  document.getElementById('joinLink').classList.toggle('show',!!SERVER);
  const sess=getSession();
  if(sess&&(!SERVER||readToken())){ location.replace(sess.portal==='org'?'org.html':'app.html'); return; }  /* already signed in */
  if(!SERVER) showDemoNotice();
}
bootstrapLogin();
