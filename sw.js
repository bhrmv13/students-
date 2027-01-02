/* Shows notifications while the portal is closed. It keeps no copies of pages, so it never serves an old one. */
self.addEventListener('install',function(){ self.skipWaiting(); });
self.addEventListener('activate',function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('push',function(e){
  let d={};
  try{ d=e.data.json(); }catch(err){ /* a browser must still show something */ }
  e.waitUntil(self.registration.showNotification(d.title||"Students' BMU",
    {body:d.body||'Open the portal to see what is new.',tag:d.tag,icon:'assets/brand/icon-192.png',
      renotify:!!d.tag,data:{conv:d.conv||''}}));
});
self.addEventListener('notificationclick',function(e){
  const conv=(e.notification.data||{}).conv;
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(all){
    const open=all.find(function(c){ return new URL(c.url).pathname.endsWith('/app.html'); });
    if(!open) return self.clients.openWindow('app.html'+(conv?'#chat/'+encodeURIComponent(conv):''));
    if(conv) open.postMessage({chat:conv});
    return open.focus();
  }));
});
