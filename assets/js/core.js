/* Students' BMU — shared runtime for both pages (login + portal).
   Classic scripts, so these live on the global scope for app.js/login.js. */

let LOGIN_CREDENTIALS={};

/* ── session ──
   NOTE: a client-side flag is a real page boundary, not a security boundary.
   Until Supabase Auth lands, anyone can set this by hand — see docs/ARCHITECTURE.md. */
const SESSION_KEY='bmuSession';
function setSession(identifier){
  try{ sessionStorage.setItem(SESSION_KEY,JSON.stringify({user:identifier,at:Date.now()})); }catch(e){}
}
function getSession(){
  try{ return JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null'); }catch(e){ return null; }
}
function clearSession(){ try{ sessionStorage.removeItem(SESSION_KEY); }catch(e){} }

/* ── data access ── */
const DB={};
async function fetchTable(name){
  const res=await fetch('data/'+name+'.json',{cache:'no-cache'});
  if(!res.ok) throw new Error('data/'+name+'.json -> HTTP '+res.status);
  return res.json();
}
async function fetchBrandSvg(file){
  const res=await fetch('assets/brand/'+file);
  if(!res.ok) return '';
  const raw=await res.text();
  return raw.replace(/\s(?:width|height)="[^"]*"/g,'').trim(); /* let CSS size it */
}

/* ── modal ── */
function openModal(title,bodyHTML){
  document.getElementById('modalTitle').textContent=title;
  document.getElementById('modalBody').innerHTML=bodyHTML;
  document.getElementById('modalOverlay').classList.add('open');
}
function closeModal(){
  document.getElementById('modalOverlay').classList.remove('open');
}

/* ── helpers ── */
function escapeHtml(s){
  return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

/* ── theme ── */
/* logo swaps between a navy badge (light surfaces) and a white badge
   (dark surfaces) — mirrors real BMU crest artwork, not a recolor. */
let BMU_CREST_LIGHT='';
let BMU_CREST_DARK='';
function updateLogosForTheme(theme){
  const svg=theme==='dark'?BMU_CREST_DARK:BMU_CREST_LIGHT;
  if(!svg) return; /* crests not fetched yet — bootstrap re-runs this after load */
  document.querySelectorAll('.login-logo,.su-logo').forEach(function(el){el.innerHTML=svg;});
  updateFavicon();
}
/* The browser-tab icon must contrast with the BROWSER's colour scheme (the tab
   background), which is independent of the in-app theme — so key it off
   prefers-color-scheme, not the app theme. A dark tab needs the white-shield crest,
   a light tab the navy one; using the app theme hid the shield when e.g. the app was
   dark on a light browser. */
function updateFavicon(){
  const dark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;
  const svg=dark?BMU_CREST_DARK:BMU_CREST_LIGHT;
  if(!svg) return;
  const favicon=document.getElementById('faviconLink');
  /* encodeURIComponent, not btoa: the crest SVGs contain non-Latin1 characters */
  if(favicon) favicon.href='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
function setResolvedTheme(theme){
  document.documentElement.dataset.theme=theme;
  updateLogosForTheme(theme);
}
const THEME_MODES=[
  {key:'light',label:'Light',desc:'Always use light theme',icon:'☀️'},
  {key:'dark',label:'Dark',desc:'Always use dark theme',icon:'🌙'},
  {key:'system',label:'System',desc:'Match your device setting',icon:'💻'},
  {key:'cycle',label:'Daylight cycle',desc:'Light by day, dark by night',icon:'🌗'}
];
let themeMode=localStorage.getItem('bmuThemeMode')||'light';
let cycleIntervalId=null;
const systemThemeMQ=window.matchMedia('(prefers-color-scheme: dark)');
/* keep the browser-tab icon in sync when the OS/browser scheme flips (separate from
   the app theme; coexists with the mode==='system' onchange handler set below) */
try{ systemThemeMQ.addEventListener('change',updateFavicon); }
catch(e){ try{ systemThemeMQ.addListener(updateFavicon); }catch(e2){} }
function resolveTheme(mode){
  if(mode==='dark') return 'dark';
  if(mode==='system') return systemThemeMQ.matches?'dark':'light';
  if(mode==='cycle'){
    const h=new Date().getHours();
    return (h>=19||h<7)?'dark':'light';
  }
  return 'light';
}
function applyThemeMode(mode){
  themeMode=mode;
  localStorage.setItem('bmuThemeMode',mode);
  setResolvedTheme(resolveTheme(mode));
  systemThemeMQ.onchange=mode==='system'?function(){setResolvedTheme(resolveTheme('system'));}:null;
  if(cycleIntervalId){clearInterval(cycleIntervalId);cycleIntervalId=null;}
  if(mode==='cycle'){
    cycleIntervalId=setInterval(function(){setResolvedTheme(resolveTheme('cycle'));},300000);
  }
  document.querySelectorAll('.theme-opt').forEach(function(el){
    el.classList.toggle('sel',el.dataset.mode===mode);
  });
}
