/* The bar at the bottom of a phone, and whether the page list is open on a computer. Loaded after app.js. */
(function(){
  const bar=document.getElementById('botBar'), lsb=document.querySelector('.lsb'), rsb=document.getElementById('rightSidebar');
  const phone=matchMedia('(max-width:768px)'), wide=matchMedia('(min-width:1100px)');
  const KEY='bmuPageList';                                     /* 'closed' once a person has closed the list on a computer */
  const open=function(el){ return !el.classList.contains('collapsed'); };

  /* one panel at a time; a second tap on its button closes it */
  window.barPanel=function(which){
    const showList=which==='menu'&&!open(lsb), showNotif=which==='notif'&&!open(rsb);
    closeMobileDrawers();
    if(showList) toggleLsb();
    if(showNotif) toggleRsb();
  };
  function mark(){
    const page=document.querySelector('.page.active,.page-groups-wrap.active');
    const now=open(lsb)?'menu':open(rsb)?'notif':page?page.id.slice(5):'';
    const known=bar.querySelector('[data-bar="'+now+'"]');       /* every other page is found through the menu */
    bar.querySelectorAll('button').forEach(function(b){
      const on=b.dataset.bar===(known?now:'menu');
      b.classList.toggle('on',on);
      if(on) b.setAttribute('aria-current','true'); else b.removeAttribute('aria-current');
    });
  }
  /* the unread numbers are the ones in the page list */
  function copyBadges(){
    bar.querySelectorAll('[data-copy]').forEach(function(b){
      const from=document.getElementById(b.dataset.copy), n=from.textContent.trim();
      b.textContent=n;
      b.hidden=from.style.display==='none'||!n||n==='0';
    });
  }
  const see=new MutationObserver(mark);
  [lsb,rsb].concat(Array.from(document.querySelectorAll('.page,.page-groups-wrap'))).forEach(function(el){
    see.observe(el,{attributes:true,attributeFilter:['class']});
  });
  const count=new MutationObserver(copyBadges);
  bar.querySelectorAll('[data-copy]').forEach(function(b){
    count.observe(document.getElementById(b.dataset.copy),{attributes:true,attributeFilter:['style'],childList:true,characterData:true,subtree:true});
  });

  let stored=null;
  try{ stored=localStorage.getItem(KEY); }catch(e){}
  if(wide.matches&&stored!=='closed'&&!open(lsb)) toggleLsb();
  document.getElementById('lsbToggle').addEventListener('click',function(){
    if(!phone.matches) try{ localStorage.setItem(KEY,open(lsb)?'open':'closed'); }catch(e){}
  });
  phone.addEventListener('change',function(){ if(phone.matches) closeMobileDrawers(); });
  mark(); copyBadges();
})();
