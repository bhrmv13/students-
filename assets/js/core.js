/* Students' BMU — shared runtime for both pages (login + portal).
   Classic scripts, so these live on the global scope for app.js/login.js. */

let LOGIN_CREDENTIALS={};

/* ── session ──
   NOTE: a client-side flag is a real page boundary, not a security boundary.
   Until Supabase Auth lands, anyone can set this by hand — see docs/ARCHITECTURE.md. */
const SESSION_KEY='bmuSession';
/* The session carries BOTH axes: which org you are acting for (horizontal) and
   who you are within it (vertical) — so every portal can gate on level and
   attribute published work to a real person. */
function setSession(identity){
  const payload=(typeof identity==='string')?{org:'student',portal:'app',person:identity}:(identity||{});
  payload.at=Date.now();
  try{ sessionStorage.setItem(SESSION_KEY,JSON.stringify(payload)); }catch(e){}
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
/* Returns the crest twice over, because the two uses need opposite things:
   .inline — width/height stripped so CSS sizes it, and the <defs>/clipPath removed.
             Those clipPaths are full-canvas rects (no-ops), but their ids are fixed
             strings: injecting the same crest into the header AND the SU card would
             duplicate them across SVG roots, and url(#id) then resolves to whichever
             came first — which silently blanks the other crest.
   .file   — untouched, keeping the intrinsic width/height a favicon data URI needs
             to rasterise (a viewBox alone is not enough). */
async function fetchBrandSvg(file){
  const res=await fetch('assets/brand/'+file);
  if(!res.ok) return {inline:'',file:''};
  const raw=(await res.text()).trim();
  const inline=raw
    .replace(/\s(?:width|height)="[^"]*"/g,'')
    .replace(/<defs>[\s\S]*?<\/defs>/g,'')
    .replace(/\sclip-path="url\(#[^)]*\)"/g,'')
    .trim();
  return {inline:inline,file:raw};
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
/* Two real artworks, not a recolour: a NAVY shield (for light backgrounds) and a
   WHITE shield (for dark ones). Named by the ink, not by a theme, because each
   render site picks by the luminance of the surface behind it — the app chrome,
   a card surface, and the browser tab can each be a different brightness. */
let BMU_CREST_NAVY='';
let BMU_CREST_WHITE='';
function updateLogosForTheme(theme){
  const dark=theme==='dark';
  /* chrome (header) and card surfaces both flip with the theme, so they take the
     same shield; kept as separate lookups so they can diverge if chrome does. */
  const chromeCrest=crestInline(dark?BMU_CREST_WHITE:BMU_CREST_NAVY);
  const surfaceCrest=crestInline(dark?BMU_CREST_WHITE:BMU_CREST_NAVY);
  if(chromeCrest) document.querySelectorAll('.hdr-logo').forEach(function(el){el.innerHTML=chromeCrest;});
  if(surfaceCrest) document.querySelectorAll('.login-logo,.su-logo').forEach(function(el){el.innerHTML=surfaceCrest;});
  updateFavicon();   /* independent of the app theme — see below */
}
function crestInline(c){ return c&&c.inline?c.inline:''; }
function crestFile(c){ return c&&c.file?c.file:''; }
/* The tab icon must contrast with the BROWSER's colour scheme (the tab strip),
   which is independent of the in-app theme. Deliberately NOT gated on the app
   theme's crest: a light app on a dark browser still needs the white shield. */
function updateFavicon(){
  const dark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;
  /* the FILE form: a favicon needs the intrinsic width/height to rasterise */
  const svg=crestFile(dark?BMU_CREST_WHITE:BMU_CREST_NAVY);
  if(!svg) return;                       /* guard on the crest it actually needs */
  const old=document.getElementById('faviconLink');
  if(!old) return;
  /* Replace the <link> rather than mutating .href — browsers cache the icon and
     often will not repaint on an href change alone.
     encodeURIComponent, not btoa: the crest SVGs contain non-Latin1 characters. */
  const link=document.createElement('link');
  link.rel='icon'; link.type='image/svg+xml'; link.id='faviconLink';
  link.href='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  old.replaceWith(link);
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
