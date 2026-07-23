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
  const rawId=document.getElementById('loginIdentifier').value.trim();
  const identifier=rawId.toLowerCase();
  const identifierNoSep=identifier.replace(/[\s-]/g,'');
  const password=document.getElementById('loginPassword').value.trim();
  const idMatches=identifier===LOGIN_CREDENTIALS.email||identifierNoSep===LOGIN_CREDENTIALS.id;
  const errEl=document.getElementById('loginError');
  if(idMatches&&password===LOGIN_CREDENTIALS.password){
    errEl.classList.remove('show');
    rememberCredential(rawId,password);
    setSession(rawId);
    location.href='app.html';      /* real navigation, not a hidden div */
    return;
  }
  errEl.classList.add('show');
  document.getElementById('loginPassword').value='';
  document.getElementById('loginPassword').focus();
  /* first failure gets the explainer; afterwards the link keeps it reachable
     without nagging on every attempt */
  const link=document.getElementById('loginHelpLink');
  if(link) link.classList.add('show');
  if(!loginHelpShown) showLoginHelp();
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
  const demoId=(DB.config&&DB.config.auth_demo&&DB.config.auth_demo.student_id)||'BMU2301001';
  openModal("We couldn't sign you in",
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Those details didn\'t match. A typo is easy enough — but there is a likelier reason.</div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">If you just tried your <b>real BMU ID, email or password</b>: this portal is still in development and is not connected to the university\'s login system yet, so genuine credentials cannot work here. Please use the demo account instead:</div>'+
    '<div class="login-help-creds">'+
      '<div><span>ID</span><b>'+escapeHtml(demoId)+'</b></div>'+
      '<div><span>or email</span><b>'+escapeHtml(LOGIN_CREDENTIALS.email)+'</b></div>'+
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
  const demoId=(DB.config&&DB.config.auth_demo&&DB.config.auth_demo.student_id)||'BMU2301001';
  document.getElementById('dccId').textContent=demoId;
  document.getElementById('dccEmail').textContent=LOGIN_CREDENTIALS.email;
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
  id.value=LOGIN_CREDENTIALS.email;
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
    const both=await Promise.all([fetchTable('config'),fetchBrandSvg('crest-navy.svg'),fetchBrandSvg('crest-white.svg')]);
    DB.config=both[0];
    BMU_CREST_LIGHT=both[1];
    BMU_CREST_DARK=both[2];
    const auth=(DB.config&&DB.config.auth_demo)||{};
    LOGIN_CREDENTIALS={id:(auth.student_id||'').toLowerCase(),email:auth.email||'',password:auth.password||''};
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
  if(getSession()){ location.replace('app.html'); return; }  /* already signed in */
  showDemoNotice();
}
bootstrapLogin();
