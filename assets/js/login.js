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
function attemptLogin(){
  /* Two access axes:
       login    = the ORGANISATION you are acting for (horizontal — decides which
                  portal renders at all), entered as its designated code or its name
       password = WHO you are (vertical — decides your position and access level
                  inside that org, and whose name appears on anything you publish) */
  const rawOrg=(document.getElementById('loginIdentifier').value||'').trim();
  const rawId=(document.getElementById('loginPassword').value||'').trim();
  const errEl=document.getElementById('loginError');
  const org=resolveOrg(rawOrg);
  const member=org?resolveMember(org.id,rawId):null;
  if(org&&member){
    errEl.classList.remove('show');
    rememberCredential(rawOrg,rawId);
    setSession({org:org.id,orgName:org.name,portal:org.portal,
                person:member.person_id,name:member.name,initials:member.initials,
                position:member.position,level:member.level});
    location.href=org.portal==='app'?'app.html':'org.html';
    return;
  }
  /* say which axis failed — they are different kinds of mistake */
  errEl.textContent=org
    ? 'That ID is not a member of '+org.name+'. Check the ID, or the organisation you selected.'
    : 'No organisation matches that name or code.';
  errEl.classList.add('show');
  document.getElementById('loginPassword').value='';
  document.getElementById('loginPassword').focus();
  const link=document.getElementById('loginHelpLink');
  if(link) link.classList.add('show');
  if(!loginHelpShown) showLoginHelp();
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
function resolveMember(orgId,id){
  const q=String(id||'').toLowerCase().replace(/\s/g,'');
  return (DB.org_members||[]).find(function(m){
    return m.org_id===orgId && String(m.person_id||'').toLowerCase()===q;
  })||null;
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
      '<div><span>Organisation</span><b>'+escapeHtml(LOGIN_CREDENTIALS.org)+'</b></div>'+
      '<div><span>Your ID</span><b>'+escapeHtml(demoId)+'</b></div>'+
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
  document.getElementById('dccId').textContent=LOGIN_CREDENTIALS.org;
  document.getElementById('dccPassword').textContent=demoId;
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
  id.value=LOGIN_CREDENTIALS.org;
  pw.value=LOGIN_CREDENTIALS.id;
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
    LOGIN_CREDENTIALS={org:auth.org||'BMU-STU',id:(auth.student_id||'').toLowerCase()};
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
