/* Login page. Loads just what the sign-in screen needs — the demo
   credential and the crest — rather than the whole dataset. */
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
let PENDING=null;                      /* the member proven by the password, awaiting the remaining steps */

function attemptLogin(){
  /* Two ways in, and the FIRST field decides which:
       a student ID  → that ID identifies the student; the password only authenticates
       an organisation → the org selects the console; the password identifies WHICH
                         member is acting, and authenticates them
     Org accounts hold elevated powers, so only they get the second step. */
  const rawLogin=(document.getElementById('loginIdentifier').value||'').trim();
  const pass=(document.getElementById('loginPassword').value||'');
  const errEl=document.getElementById('loginError');
  const org=resolveOrg(rawLogin);
  let member=null, viaOrg=false;

  if(org&&org.portal!=='app'){
    member=findByPassword(org.id,pass);     /* org: the password says who you are */
    viaOrg=true;
    if(!member){ return failLogin(errEl,'That password does not match anyone at '+org.name+'.'); }
  } else {
    const student=findStudentById(rawLogin);
    if(!student){ return failLogin(errEl,'No student or organisation matches that.'); }
    if(currentPassword(student)!==pass){ return failLogin(errEl,'Incorrect password. Please try again.'); }
    member=student;
  }
  errEl.classList.remove('show');
  PENDING={member:member,viaOrg:viaOrg};
  /* students go straight through; org accounts must clear the authenticator */
  if(viaOrg&&member.twofa) return showStep('twofa');
  afterVerified();
}
function failLogin(errEl,msg){
  errEl.textContent=msg;
  errEl.classList.add('show');
  document.getElementById('loginPassword').value='';
  document.getElementById('loginPassword').focus();
  const link=document.getElementById('loginHelpLink');
  if(link) link.classList.add('show');
  if(!loginHelpShown) showLoginHelp();
}
function findByPassword(orgId,pass){
  return (DB.org_members||[]).find(function(m){
    return m.org_id===orgId && currentPassword(m)===pass;
  })||null;
}
function findStudentById(id){
  const q=String(id||'').toLowerCase().replace(/\s/g,'');
  return (DB.org_members||[]).find(function(m){
    return m.org_id==='student' && String(m.person_id||'').toLowerCase()===q;
  })||null;
}
/* accepts the designated code (BMU-NEWS) or the org's name, punctuation-insensitive */
function normOrg(v){ return String(v||'').toLowerCase().replace(/[^a-z0-9]/g,''); }
function resolveOrg(v){
  const q=normOrg(v);
  if(!q) return null;
  return (DB.orgs||[]).find(function(o){
    return normOrg(o.login_code)===q || normOrg(o.name)===q || normOrg(o.id)===q;
  })||null;
}

/* ── step machine ── */
function showStep(name){
  document.getElementById('loginForm').style.display=name==='creds'?'':'none';
  document.getElementById('twofaStep').classList.toggle('show',name==='twofa');
  document.getElementById('newPassStep').classList.toggle('show',name==='newpass');
  if(name==='twofa'){
    const m=PENDING&&PENDING.member;
    document.getElementById('twofaWho').textContent=
      'Signing in as '+(m?m.name+' · '+m.position:'')+'. Enter the 6-digit code from your authenticator app.';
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
function cancelLogin(){ PENDING=null; showStep('creds'); }
function submitAuthCode(){
  const err=document.getElementById('twofaError');
  if(!verifyAuthCode(document.getElementById('twofaCode').value)){
    err.classList.add('show');
    document.getElementById('twofaCode').select();
    return;
  }
  err.classList.remove('show');
  afterVerified();
}
/* identity is proven — the only thing that can still stop you is an unchanged issued password */
function afterVerified(){
  if(isInitialPassword(PENDING.member)) return showStep('newpass');
  completeLogin();
}
function submitNewPassword(){
  const err=document.getElementById('newPassError');
  const a=document.getElementById('newPass1').value;
  const b=document.getElementById('newPass2').value;
  const problem=passwordProblem(PENDING.member,a)||(a!==b?'Those two do not match.':null);
  if(problem){ err.textContent=problem; err.classList.add('show'); return; }
  setPassword(PENDING.member,a);
  completeLogin();
}
function completeLogin(){
  const m=PENDING.member;
  const org=(DB.orgs||[]).find(function(o){return o.id===m.org_id;})||{};
  rememberCredential(document.getElementById('loginIdentifier').value,currentPassword(m));
  setSession({org:m.org_id,orgName:org.name,portal:org.portal||'app',
              person:m.person_id,name:m.name,initials:m.initials,
              position:m.position,level:m.level});
  location.href=(org.portal==='org')?'org.html':'app.html';
}
/* Ask the browser's own password manager to remember this — it is the browser
   that stores it, we never persist a credential ourselves. Chromium-only API,
   and it needs a secure context, so guard and ignore failures. */
function rememberCredential(identifier,password){
  try{
    if(window.PasswordCredential&&navigator.credentials&&navigator.credentials.store){
      navigator.credentials.store(new window.PasswordCredential({
        id:identifier,password:password,name:"Students' BMU (demo)"
      }));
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
  try{
    const both=await Promise.all([fetchTable('config'),fetchBrandSvg('crest-navy.svg'),fetchBrandSvg('crest-white.svg'),fetchTable('orgs'),fetchTable('org_members')]);
    DB.config=both[0];
    DB.orgs=both[3];
    DB.org_members=both[4];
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
  const sess=getSession();
  if(sess){ location.replace(sess.portal==='org'?'org.html':'app.html'); return; }  /* already signed in */
  showDemoNotice();
}
bootstrapLogin();
