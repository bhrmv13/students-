/* Staff sign-in — a separate door, at its own link.
   Staff are not students: their identifier is not a BMU ID and the student field
   enforces aBBCCCC strictly, so they could not use that box even if they had a
   credential. Keeping the doors apart also means neither can be used to probe the
   other — a staff id typed into the student page is simply not a BMU ID, and a
   student id typed here is not a staff id.

   Nothing here decides the staff scheme. Identifiers are provisional (STAFF_ID_RE
   in core.js) and staff currently carry no password at all, so every attempt ends
   in an honest "not issued yet". The page exists so that the day they are issued,
   the door is already the right shape. */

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

/* Same as-you-type discipline as the student field, against the staff shape. */
function normalizeStaffId(el){
  const raw=String(el.value||'');
  let caret=el.selectionStart; if(caret===null||caret===undefined) caret=raw.length;
  let out='', kept=0;
  for(let i=0;i<raw.length&&out.length<7;i++){
    let ch=raw.charAt(i), ok;
    if(out.length===0){ ok=/[A-Za-z]/.test(ch); if(ok) ch=ch.toLowerCase(); }
    else ok=/[0-9]/.test(ch);
    if(ok){ out+=ch; if(i<caret) kept++; }
  }
  if(out!==raw){ el.value=out; try{ el.setSelectionRange(kept,kept); }catch(e){} }
}

let STAFF_PENDING=null;

function handleStaffSubmit(e){ if(e) e.preventDefault(); attemptStaffLogin(); return false; }

function attemptStaffLogin(){
  const rawId=(document.getElementById('staffIdentifier').value||'').trim();
  const pass=(document.getElementById('staffPassword').value||'');
  const err=document.getElementById('staffError');
  if(!rawId) return failStaff(err,'Enter your staff ID.');
  if(!isValidStaffId(rawId)) return failStaff(err,'That is not a staff ID.');
  const acct=staffAccountFor(rawId);
  if(!acct) return failStaff(err,'No staff ID matches that.');
  /* Staff have no credential yet — they are administered through the admin
     profile, which is itself parked. Refused before the password is looked at. */
  if(acct.login_enabled===false||!currentPassword(acct))
    return failStaff(err,'Staff sign-in is not open yet. Accounts are administered through the admin profile.');
  if(!pass) return failStaff(err,'Enter your password.');
  if(currentPassword(acct)!==pass) return failStaff(err,'Incorrect password. Please try again.');

  err.classList.remove('show');
  const hats=consolesFor(acct.id);
  if(!hats.length) return failStaff(err,'This account holds no console.');
  STAFF_PENDING={account:acct, hat:hats.length===1?hats[0]:null, org:null};
  if(STAFF_PENDING.hat)
    STAFF_PENDING.org=(DB.orgs||[]).find(function(o){return o.id===STAFF_PENDING.hat.org_id;})||null;
  showStaffStep();
}

function failStaff(err,msg){
  err.textContent=msg;
  err.classList.add('show');
  document.getElementById('staffPassword').value='';
  document.getElementById(/staff ID/i.test(msg)?'staffIdentifier':'staffPassword').focus();
}

function showStaffStep(){
  document.getElementById('staffForm').style.display='none';
  document.getElementById('staffOrgStep').classList.add('show');
  const pick=document.getElementById('staffPick');
  const code=document.getElementById('staffCodeArea');
  if(!STAFF_PENDING.hat){
    const hats=consolesFor(STAFF_PENDING.account.id);
    document.getElementById('staffBadge').textContent='\u{1F3E2} Choose a console';
    document.getElementById('staffWho').innerHTML=
      'Signing in as <b>'+escapeHtml(STAFF_PENDING.account.name)+'</b>. You hold '+hats.length+' positions.';
    pick.innerHTML=hats.map(function(h){
      const o=(DB.orgs||[]).find(function(x){return x.id===h.org_id;})||{};
      return '<button class="console-opt" onclick="pickStaffConsole(\''+escapeHtml(h.org_id)+'\')">'+
        '<span class="console-opt-ico">'+(o.emoji||'\u{1F3E2}')+'</span>'+
        '<span><span class="console-opt-n">'+escapeHtml(o.name||h.org_id)+'</span>'+
        '<span class="console-opt-r">'+escapeHtml(h.position)+'</span></span></button>';
    }).join('');
    pick.style.display=''; code.style.display='none';
    return;
  }
  pick.style.display='none'; pick.innerHTML=''; code.style.display='';
  document.getElementById('staffBadge').textContent=(STAFF_PENDING.org.emoji||'')+' '+STAFF_PENDING.org.name;
  document.getElementById('staffWho').innerHTML=
    'Signing in as <b>'+escapeHtml(STAFF_PENDING.account.name)+'</b> — '+escapeHtml(STAFF_PENDING.hat.position)+
    '. Enter the 6-digit code from your authenticator app.';
  document.getElementById('staffCodeError').classList.remove('show');
  document.getElementById('staffCode').value='';
  document.getElementById('staffCode').focus();
}
function pickStaffConsole(orgId){
  const hats=consolesFor(STAFF_PENDING.account.id);
  STAFF_PENDING.hat=hats.find(function(h){return h.org_id===orgId;})||null;
  STAFF_PENDING.org=(DB.orgs||[]).find(function(o){return o.id===orgId;})||null;
  showStaffStep();
}
function cancelStaffLogin(){
  STAFF_PENDING=null;
  document.getElementById('staffOrgStep').classList.remove('show');
  document.getElementById('staffForm').style.display='';
  document.getElementById('staffPassword').value='';
}
function submitStaffCode(){
  const err=document.getElementById('staffCodeError');
  if(!verifyAuthCode(document.getElementById('staffCode').value)){
    err.classList.add('show');
    document.getElementById('staffCode').select();
    return;
  }
  const a=STAFF_PENDING.account, org=STAFF_PENDING.org, hat=STAFF_PENDING.hat;
  setSession({org:org.id,orgName:org.name,portal:'org',
              account_id:a.id,name:a.name,initials:a.initials,
              position:hat.position,level:hat.level});
  location.href='org.html';
}

async function bootstrapStaff(){
  try{
    const res=await Promise.all([
      fetchTable('config'), fetchTable('accounts'), fetchTable('orgs'),
      fetchTable('org_members'),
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
  const sess=getSession();
  if(sess){ location.replace(sess.portal==='org'?'org.html':'app.html'); return; }
}
document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeModal(); });
bootstrapStaff();
