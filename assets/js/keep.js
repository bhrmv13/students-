/* Runs in <head>, before the page guards: brings a kept sign-in into this tab.
   sessionStorage dies with the tab, and in-app browsers (Telegram's, for one) open a new
   one every time. core.js writes the kept copy and removes it.
   With an app lock (lock.js) the kept copy is encrypted, so this page can only send the person to
   unlock.html. The same happens when they come back after a while. */
(function(){
  const AWAY='bmuAway', AWAY_LIMIT=2*60*1000;
  let tapped='', locked=false;
  function read(store,key){ try{ return JSON.parse(store.getItem(key)||'null'); }catch(e){ return null; } }
  function lockIfNeeded(always){
    const lock=read(localStorage,'bmuLock');
    if(!lock||!lock.sealed) return false;
    const s=read(sessionStorage,'bmuSession');
    if(s){
      if(s.account_id!==lock.owner) return false;
      const away=Number(sessionStorage.getItem(AWAY));
      if(!always&&!(away&&Date.now()-away>AWAY_LIMIT)) return false;
    }
    ['bmuToken','bmuSession','bmuConfirmed',AWAY].forEach(function(k){ sessionStorage.removeItem(k); });
    if(/\/app\.html$/.test(location.pathname)&&(tapped||location.hash)) sessionStorage.setItem('bmuGoTo',tapped||location.hash.slice(1));
    locked=true;
    document.documentElement.style.visibility='hidden';
    location.replace('unlock.html');
    return true;
  }
  /* a tapped notification (sw.js) still opens its chat when the app asks for the PIN first */
  if('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message',function(e){
    if(!e.data||!e.data.chat) return;
    tapped='chat/'+encodeURIComponent(e.data.chat);
    if(locked) try{ sessionStorage.setItem('bmuGoTo',tapped); }catch(err){}
  });
  window.lockApp=function(){ return lockIfNeeded(true); };
  document.addEventListener('visibilitychange',function(){
    try{
      if(document.hidden){ tapped=''; sessionStorage.setItem(AWAY,Date.now()); }
      else if(!lockIfNeeded()) sessionStorage.removeItem(AWAY);
    }catch(e){}
  });
  window.addEventListener('pageshow',function(e){ if(e.persisted) try{ lockIfNeeded(); }catch(err){} });
  try{
    if(lockIfNeeded()||sessionStorage.getItem('bmuSession')) return;
    const k=read(localStorage,'bmuKeep');
    if(!k||!k.token||!k.session) return;
    sessionStorage.setItem('bmuToken',k.token);
    sessionStorage.setItem('bmuSession',JSON.stringify(k.session));
  }catch(e){}
})();
