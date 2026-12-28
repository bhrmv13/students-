/* Runs in <head>, before the page guards: brings a kept sign-in into this tab.
   sessionStorage dies with the tab, and in-app browsers (Telegram's, for one) open a new
   one every time. core.js writes the kept copy and removes it.
   With an app lock (lock.js) the kept copy is encrypted, so this page can only send the person to
   unlock.html. The same happens when they come back after a while. */
(function(){
  const AWAY='bmuAway', AWAY_LIMIT=2*60*1000;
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
    if(/\/app\.html$/.test(location.pathname)&&location.hash) sessionStorage.setItem('bmuGoTo',location.hash.slice(1));
    document.documentElement.style.visibility='hidden';
    location.replace('unlock.html');
    return true;
  }
  window.lockApp=function(){ return lockIfNeeded(true); };
  document.addEventListener('visibilitychange',function(){
    try{
      if(document.hidden) sessionStorage.setItem(AWAY,Date.now());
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
