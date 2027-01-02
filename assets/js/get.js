/* The "Get the app" page: puts the way that fits this device first, and offers the browser's own
   install window where there is one. */
(function(){
  const ua=navigator.userAgent;
  const apple=/iPhone|iPad|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const mine=document.getElementById(apple?'getApple':/Android/.test(ua)?'getAndroid':/Mac/.test(ua)?'getMac':'getWindows');
  mine.parentNode.insertBefore(mine,document.querySelector('.get-way'));
  mine.classList.add('mine');

  const btn=document.getElementById('getInstall'), way=document.getElementById('getBrowser');
  let offer=null;
  window.addEventListener('beforeinstallprompt',function(e){
    if(/Android/.test(ua)) return;   /* Android has its own installer above */
    e.preventDefault();
    offer=e;
    way.hidden=false;
  });
  btn.addEventListener('click',function(){
    if(!offer) return;
    offer.prompt();
    offer=null;
    way.hidden=true;
  });
})();
