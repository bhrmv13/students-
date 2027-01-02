/* unlock.html: opens the sealed sign-in (lock.js) and goes on to where the person was. */
(function(){
  const lock=readLock(), pin=document.getElementById('unlockPin'), err=document.getElementById('unlockError');
  if(!lock||!lock.sealed){ location.replace('index.html'); return; }
  document.getElementById('unlockName').textContent=lock.name||'';
  function goOn(s){ location.replace(s.portal==='org'?'org.html':'app.html'); }
  function say(t){ err.textContent=t; err.classList.add('show'); }
  function toPassword(){ removeLock(); location.replace('index.html'); }

  document.getElementById('unlockForm').addEventListener('submit',async function(e){
    e.preventDefault();
    const btn=document.getElementById('unlockBtn');
    if(btn.disabled||!pin.value) return;
    btn.disabled=true;
    let r;
    try{ r=await openWithPin(pin.value); }catch(x){ r={gone:true}; removeLock(); }
    if(r.session) return goOn(r.session);
    if(r.gone) return location.replace('index.html');
    btn.disabled=false;
    pin.value=''; pin.focus();
    say('Wrong PIN. '+(r.left===1?'One try left, then you sign in with your password.':r.left+' tries left.'));
  });
  document.getElementById('unlockPassword').addEventListener('click',toPassword);

  const phone=document.getElementById('unlockPhone');
  if(lock.phone){
    phone.hidden=false;
    phone.addEventListener('click',function(){
      openWithPhone().then(goOn).catch(function(){ say('That did not work. Try again or use your PIN.'); });
    });
    openWithPhone().then(goOn).catch(function(){ /* not asked, or cancelled: the button and the PIN are there */ });
  }else pin.focus();
})();
