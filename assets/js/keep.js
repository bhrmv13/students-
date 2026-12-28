/* Runs in <head>, before the page guards: brings a kept sign-in into this tab.
   sessionStorage dies with the tab, and in-app browsers (Telegram's, for one) open a new
   one every time. core.js writes the kept copy and removes it. */
(function(){
  try{
    if(sessionStorage.getItem('bmuSession')) return;
    const k=JSON.parse(localStorage.getItem('bmuKeep')||'null');
    if(!k||!k.token||!k.session) return;
    sessionStorage.setItem('bmuToken',k.token);
    sessionStorage.setItem('bmuSession',JSON.stringify(k.session));
  }catch(e){}
})();
