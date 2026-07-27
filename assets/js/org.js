/* Organisation console — the mirror side of the student portal.
   Which org this renders for comes from the session's horizontal axis (the login),
   and what you may do comes from the vertical axis (your ID → position → level).
   One page serves every org; bespoke sections hang off org.inbox / org.kind. */

let SESSION=null, ORG=null, ME=null;

/* Vertical access ladder. Level is carried on the membership row, so the same
   person can be a lead in one org and an ordinary member in another. */
const LEVELS={
  1:{name:'Member',  can:['view']},
  2:{name:'Officer', can:['view','act']},
  3:{name:'Lead',    can:['view','act','publish','manage']}
};
function levelName(l){ return (LEVELS[l]||LEVELS[1]).name; }
function can(action){ return ((LEVELS[ME&&ME.level]||LEVELS[1]).can.indexOf(action)!==-1); }

function showOrgTab(name){ switchTab('#page-console','svc-tab-content','org','org-',name); }
function switchTab(scopeSel,contentClass,group,idPrefix,name){
  const root=scopeSel?document.querySelector(scopeSel):document;
  root.querySelectorAll('.'+contentClass).forEach(function(c){c.classList.remove('active');});
  const panel=document.getElementById(idPrefix+name);
  if(panel) panel.classList.add('active');
  root.querySelectorAll('.tab[data-g="'+group+'"]').forEach(function(t){t.classList.remove('active');});
  const btn=root.querySelector('.tab[data-g="'+group+'"][onclick*="\''+name+'\'"]');
  if(btn) btn.classList.add('active');
}
function logout(){ clearSession(); location.replace('index.html'); }

/* ── header + identity ── */
function renderOrgIdentity(){
  document.getElementById('orgHdrName').firstChild.textContent=ORG.name+' ';
  document.getElementById('orgHdrSub').textContent='ORGANISATION CONSOLE';
  document.getElementById('orgTitle').textContent=ORG.name;
  document.getElementById('orgSub').textContent=ORG.kind==='club'
    ? 'Club console — what students sent you, and who can act on it'
    : 'Organisation console — what students sent you, and who can act on it';
  const who=document.getElementById('orgWho');
  who.innerHTML='<div class="org-who-av">'+escapeHtml(ME.initials||'')+'</div>'+
    '<div><div class="org-who-name">'+escapeHtml(ME.name)+'</div>'+
    '<div class="org-who-role">'+escapeHtml(ME.position)+' · '+levelName(ME.level)+'</div></div>';
  who.onclick=openPasswordChanger; who.style.cursor='pointer'; who.title='Change password';
  /* the mirror: jump straight to the student-facing side of this same org */
  const mirror=document.getElementById('orgMirror');
  if(ORG.student_page){
    mirror.textContent='🪞 Student-facing view: '+ORG.name+' →';
    mirror.onclick=function(){ location.href='app.html#'+ORG.student_page; };
  } else { mirror.style.display='none'; }
}

/* ── overview ── */
function renderOrgOverview(){
  const members=(DB.org_members||[]).filter(function(m){return m.org_id===ORG.id;});
  const inbox=orgInboxItems();
  const stats=[
    {n:members.length, l:'People with access'},
    {n:inbox.length,   l:'In the inbox'},
    {n:levelName(ME.level), l:'Your access level'}
  ];
  document.getElementById('orgStats').innerHTML=stats.map(function(s){
    return '<div class="org-stat"><b>'+escapeHtml(String(s.n))+'</b>'+escapeHtml(s.l)+'</div>';
  }).join('');

  const rows=[
    ['View this console',            can('view')],
    ['Act on inbox items',           can('act')],
    ['Publish to the student side',  can('publish')],
    ['Manage people and positions',  can('manage')]
  ];
  document.getElementById('orgAccess').innerHTML=
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">You are signed in as <b>'+escapeHtml(ORG.name)+
    '</b> (the organisation) acting as <b>'+escapeHtml(ME.name)+'</b> — '+escapeHtml(ME.position)+
    '. Your position sets the level below.</div>'+
    rows.map(function(r){
      return '<div class="org-perm'+(r[1]?' yes':'')+'"><span class="org-perm-mark">'+(r[1]?'✓':'✕')+'</span>'+
             escapeHtml(r[0])+'</div>';
    }).join('');
}

/* ── inbox: the proof that the two sides mirror ── */
function orgInboxItems(){
  if(!ORG.inbox) return [];
  return (DB[ORG.inbox]||[]);
}
function renderOrgInbox(){
  const box=document.getElementById('orgInbox');
  const note=document.getElementById('orgInboxNote');
  if(!ORG.inbox){
    note.textContent='';
    box.innerHTML='<div class="cv-pv-empty">This organisation has no inbox wired up yet — its console is the shared shell.</div>';
    return;
  }
  const items=orgInboxItems();
  note.innerHTML='These are real submissions from the student side of <b>'+escapeHtml(ORG.name)+
    '</b>. Acting here changes what students see.'+(can('act')?'':' <b>Your level is view-only.</b>');
  if(!items.length){ box.innerHTML='<div class="cv-pv-empty">Nothing waiting.</div>'; return; }
  box.innerHTML=items.map(function(i){
    const resolved=i.status==='Resolved';
    return '<div class="lf-item" id="inbox-'+escapeHtml(i.id)+'">'+
      '<div class="lf-thumb">'+(i.icon_emoji||'📥')+'</div>'+
      '<div class="lf-body">'+
        '<div class="lf-hd"><div class="lf-title">'+escapeHtml(i.title)+'</div>'+
        '<span class="pill '+(resolved?'p-green':(i.status==='Found'?'p-green':'p-red'))+'">'+escapeHtml(i.status)+'</span></div>'+
        '<div class="lf-meta">'+escapeHtml(i.location||'')+' · '+escapeHtml(i.date_label||'')+' · reported by '+escapeHtml(i.posted_by||'a student')+'</div>'+
        '<div class="lf-desc">'+escapeHtml(i.description||'')+'</div>'+
        '<div class="lf-foot"><div class="lf-poster">'+(i.handled_by?('Handled by '+escapeHtml(i.handled_by)):'Awaiting the desk')+'</div>'+
        (can('act')
          ? '<button class="jbtn '+(resolved?'joined':'join')+'" onclick="resolveInboxItem(\''+escapeHtml(i.id)+'\')"'+
            (resolved?' disabled style="opacity:.6;cursor:default"':'')+'>'+(resolved?'✓ Resolved':'Mark resolved')+'</button>'
          : '<span class="st-meta">View only</span>')+
        '</div>'+
      '</div></div>';
  }).join('');
}
/* Acting stamps YOUR name on it — that is the point of the vertical axis: the
   org logs in, but the record shows which member actually did the work. */
function resolveInboxItem(id){
  if(!can('act')) return;
  const item=orgInboxItems().find(function(x){return x.id===id;});
  if(!item||item.status==='Resolved') return;
  item.status='Resolved';
  item.handled_by=ME.name+' · '+ME.position;
  renderOrgInbox();
  renderOrgOverview();
}

/* ── people ── */
function renderOrgPeople(){
  const members=(DB.org_members||[]).filter(function(m){return m.org_id===ORG.id;})
    .slice().sort(function(a,b){return b.level-a.level;});
  document.getElementById('orgPeople').innerHTML=members.map(function(m){
    const me=m.person_id===ME.person_id;
    return '<div class="st-card">'+
      '<div class="st-top"><div class="st-ico" style="background:var(--navy)">'+escapeHtml(m.initials||'')+'</div>'+
      '<div><div class="st-course">'+escapeHtml(levelName(m.level))+' · level '+m.level+'</div>'+
      '<div class="st-title">'+escapeHtml(m.name)+(me?' (you)':'')+'</div></div></div>'+
      '<div class="st-desc">'+escapeHtml(m.position)+'</div>'+
      '<div class="st-foot"><span class="st-meta">ID '+escapeHtml(m.person_id||'—')+'</span>'+
      (can('manage')?'<span class="st-tag">Can manage</span>':'')+'</div></div>';
  }).join('');
}

async function bootstrapOrg(){
  SESSION=getSession();
  if(!SESSION) { location.replace('index.html'); return; }
  try{
    const res=await Promise.all([
      fetchTable('orgs'), fetchTable('org_members'), fetchTable('lost_found'), fetchTable('accounts'),
      fetchBrandSvg('crest-navy.svg'), fetchBrandSvg('crest-white.svg')
    ]);
    DB.orgs=res[0]; DB.org_members=res[1]; DB.lost_found=res[2]; DB.accounts=res[3];
    BMU_CREST_NAVY=res[4]; BMU_CREST_WHITE=res[5];
  }catch(err){
    console.error('[BMU console] could not load org data:',err);
    document.getElementById('orgTitle').textContent='Could not load the console';
    document.getElementById('orgSub').textContent='Open this over http(s) — a copy opened from disk cannot fetch its data files.';
    return;
  }
  ORG=(DB.orgs||[]).find(function(o){return o.id===SESSION.org;});
  ME=(DB.org_members||[]).find(function(m){return m.org_id===SESSION.org&&m.person_id===SESSION.person;});
  if(!ORG||!ME){ clearSession(); location.replace('index.html'); return; }
  applyThemeMode(themeMode);
  renderOrgIdentity();
  renderOrgOverview();
  renderOrgInbox();
  renderOrgPeople();
}
document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeModal(); });
bootstrapOrg();
