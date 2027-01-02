/* Staff sign-in — a separate door, standing on its own.
   No link to or from the student page in either direction: you reach this because
   you were told where it is, which is how a staff entrance should work.

   The login is deliberately basic. `aBBCCCC` is a STUDENT rule, so nothing is
   imposed on the shape of a staff identifier — only that it is not blank. And it
   goes straight through: identifier, password, your console. No authenticator step
   in between, and no student portal to pass through, because staff do not have one. */

function toggleStaffPassword(){
  const input=document.getElementById('staffPassword');
  const icon=document.getElementById('pwToggleIcon');
  const btn=document.getElementById('pwToggleBtn');
  const showing=input.type==='password';
  input.type=showing?'text':'password';
  btn.setAttribute('aria-label',showing?'Hide password':'Show password');
  icon.innerHTML=showing
    ?'<path d="M17.94 17.94A10.94 10.94 0 0112 20c-7 0-11-8-11-8a21.8 21.8 0 015.06-6.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a21.8 21.8 0 01-2.16 3.19M14.12 14.12a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
    :'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
}

let STAFF_PENDING=null;

function handleStaffSubmit(e){ if(e) e.preventDefault(); attemptStaffLogin(); return false; }

function attemptStaffLogin(){
  const rawId=(document.getElementById('staffIdentifier').value||'').trim();
  const pass=(document.getElementById('staffPassword').value||'');
  const err=document.getElementById('staffError');
  if(!rawId) return failStaff(err,'Enter your staff ID.');
  if(SERVER) return attemptServerStaffLogin(rawId,pass,err);
  const acct=staffAccountFor(rawId);
  if(!acct) return failStaff(err,'We do not recognise that staff ID.');
  if(acct.login_enabled===false||!currentPassword(acct))
    return failStaff(err,'This account cannot sign in yet.');
  if(!pass) return failStaff(err,'Enter your password.');
  if(currentPassword(acct)!==pass) return failStaff(err,'Incorrect password. Please try again.');

  openStaffDoor(acct);
}
async function attemptServerStaffLogin(id,pass,err){
  const btn=document.querySelector('.login-btn');
  btn.disabled=true;
  const a=await serverSignIn('staff',id,pass);
  btn.disabled=false;
  if(a&&a.join){ document.getElementById('staffPassword').value=''; err.classList.remove('show'); return openJoin('staff',openStaffDoor,{id:id,code:pass}); }
  if(!pass) return failStaff(err,'Enter your password.');
  if(!a||a.error) return failStaff(err,(a&&a.error)||'This account is not ready yet.');
  openStaffDoor(a);
}
function openStaffDoor(acct){
  const err=document.getElementById('staffError');
  err.classList.remove('show');
  const hats=consolesFor(acct.id);
  if(!hats.length){ serverSignOut(); return failStaff(err,'This account holds no console.'); }
  STAFF_PENDING={account:acct};
  /* Straight through on the common case; only ask when there is a real choice. */
  if(hats.length===1) return enterStaffConsole(hats[0]);
  showStaffPicker(hats);
}

function failStaff(err,msg){
  err.textContent=msg;
  err.classList.add('show');
  document.getElementById('staffPassword').value='';
  document.getElementById(/staff ID/i.test(msg)?'staffIdentifier':'staffPassword').focus();
}

function showStaffPicker(hats){
  document.getElementById('staffForm').style.display='none';
  document.getElementById('staffOrgStep').classList.add('show');
  document.getElementById('staffBadge').textContent='\u{1F3E2} Choose a console';
  document.getElementById('staffWho').innerHTML=
    'Signing in as <b>'+escapeHtml(STAFF_PENDING.account.name)+'</b>. You hold '+hats.length+' positions.';
  document.getElementById('staffPick').innerHTML=hats.map(function(h){
    const o=(DB.orgs||[]).find(function(x){return x.id===h.org_id;})||{};
    return '<button class="console-opt" onclick="pickStaffConsole('+jsArg(h.org_id)+')">'+
      '<span class="console-opt-ico">'+escapeHtml(o.emoji||'\u{1F3E2}')+'</span>'+
      '<span><span class="console-opt-n">'+escapeHtml(o.name||h.org_id)+'</span>'+
      '<span class="console-opt-r">'+escapeHtml(h.position)+'</span></span></button>';
  }).join('');
}
function pickStaffConsole(orgId){
  const hat=consolesFor(STAFF_PENDING.account.id).find(function(h){return h.org_id===orgId;});
  if(hat) enterStaffConsole(hat);
}
function cancelStaffLogin(){
  serverSignOut();
  STAFF_PENDING=null;
  document.getElementById('staffOrgStep').classList.remove('show');
  document.getElementById('staffForm').style.display='';
  document.getElementById('staffPassword').value='';
}
/* Into the console, directly. */
function enterStaffConsole(hat){
  const a=STAFF_PENDING.account;
  const org=(DB.orgs||[]).find(function(o){return o.id===hat.org_id;});
  if(!org) return;
  setSession({org:org.id,orgName:org.name,portal:'org',
              account_id:a.id,name:a.name,initials:a.initials,
              position:hat.position,level:hat.level});
  keepSignIn().then(function(){ location.href='org.html'; });
}

async function bootstrapStaff(){
  try{
    await findServer();
    const people=function(t){ return SERVER?[]:fetchTable(t); };
    const res=await Promise.all([
      fetchTable('config'), people('accounts'), fetchTable('orgs'),
      people('org_members'),
      fetchBrandSvg('crest-navy.svg'), fetchBrandSvg('crest-white.svg')
    ]);
    DB.config=res[0]; DB.accounts=res[1]; DB.orgs=res[2]; DB.org_members=res[3];
    BMU_CREST_NAVY=res[4]; BMU_CREST_WHITE=res[5];
  }catch(err){
    console.error('[BMU staff] could not load sign-in data:',err);
    const e=document.getElementById('staffError');
    if(e){
      e.textContent='Could not load sign-in data. Open this over http(s) — a copy opened straight from disk cannot fetch its data files.';
      e.classList.add('show');
    }
    return;
  }
  applyThemeMode(themeMode);
  document.getElementById('joinLink').classList.toggle('show',!!SERVER);
  const sess=getSession();
  if(sess&&(!SERVER||readToken())){ location.replace(sess.portal==='org'?'org.html':'app.html'); return; }
}
document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeModal(); });
bootstrapStaff();
