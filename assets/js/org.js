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
function logout(){ serverSignOut(); clearSession(); location.replace('index.html'); }

/* ── header + identity ── */
function renderOrgIdentity(){
  document.getElementById('orgHdrName').firstChild.textContent=ORG.name+' ';
  document.getElementById('orgHdrSub').textContent='ORGANISATION CONSOLE';
  document.getElementById('orgTitle').textContent=ORG.name;
  document.getElementById('orgSub').textContent=isClubsDesk()
    ? 'Every club in one place: who is meeting, what students read, and what they propose'
    : isCatering()
    ? 'Catering console — what goes out to students, and what is left in the store'
    : (ORG.inbox
      ? (ORG.kind==='club'
        ? 'Club console — what students sent you, and who can act on it'
        : 'Organisation console — what students sent you, and who can act on it')
      : (ORG.kind==='club'
        ? 'Club console — your roster and the access each position carries'
        : 'Organisation console — your roster and the access each position carries'));
  const who=document.getElementById('orgWho');
  who.innerHTML='<div class="org-who-av">'+escapeHtml(ME.initials||'')+'</div>'+
    '<div><div class="org-who-name">'+escapeHtml(ME.name)+'</div>'+
    '<div class="org-who-role">'+escapeHtml(ME.position)+' · '+levelName(ME.level)+'</div></div>';
  who.onclick=openPasswordChanger; who.style.cursor='pointer'; who.title='Change password';
  /* the mirror: jump straight to the student-facing side of this same org */
  /* Staff have no student account, so only offer the way back to people who do —
     otherwise it is a door onto someone else's portal. */
  const student=hasStudentAccount(SESSION.account_id);
  const openPortal=function(page){
    setSession({org:'student',orgName:'BMU Students',portal:'app',
                account_id:SESSION.account_id,name:SESSION.name,initials:SESSION.initials,
                position:'Student',level:1});
    location.href='app.html'+(page?'#'+page:'');
  };
  const back=document.getElementById('orgBack');
  back.style.display=student?'':'none';
  back.onclick=function(){ openPortal(); };
  const mirror=document.getElementById('orgMirror');
  mirror.style.display=student&&ORG.student_page?'':'none';
  mirror.textContent='🪞 Student-facing view: '+ORG.name+' →';
  /* a club without a page of its own opens on its entry in Clubs */
  mirror.onclick=function(){ openPortal(ORG.kind==='club'&&ORG.student_page==='clubs'?'club/'+ORG.id:ORG.student_page); };
}

/* ── overview ── */
function renderOrgOverview(){
  const members=(DB.org_members||[]).filter(function(m){return m.org_id===ORG.id;});
  const inbox=orgInboxItems();
  /* A catering console has no inbox, so reporting "0 in the inbox" would be noise.
     Show it the numbers it actually runs on instead. */
  const stats=isClubsDesk()?clubsDeskStats():isCatering()
    ? [{n:members.length, l:'People with access'},
       {n:orgStockRows().filter(function(r){return stockQty(r)<r.par;}).length, l:'Stock lines below par'},
       ORG.id==='canteen'
         ? {n:residentCount(), l:'Residents to feed'}
         : {n:(DB.cafeteria_items||[]).filter(function(i){return cafeAvailable(i);}).length, l:'Items on the counter'}]
    : [{n:members.length, l:'People with access'},
       {n:inbox.length,   l:'In the inbox'},
       {n:levelName(ME.level), l:'Your access level'}];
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
  /* the seeded row with whatever the desk has done to it laid over the top */
  return (DB[ORG.inbox]||[]).map(function(i){
    return Object.assign({},i,inboxAction(ORG.inbox,i.id));
  });
}
function renderOrgInbox(){
  const box=document.getElementById('orgInbox');
  const note=document.getElementById('orgInboxNote');
  if(isClubsDesk()) return renderClubProposals();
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
      '<div class="lf-thumb">'+escapeHtml(i.icon_emoji||'📥')+'</div>'+
      '<div class="lf-body">'+
        '<div class="lf-hd"><div class="lf-title">'+escapeHtml(i.title)+'</div>'+
        '<span class="pill '+(resolved?'p-green':(i.status==='Found'?'p-green':'p-red'))+'">'+escapeHtml(i.status)+'</span></div>'+
        '<div class="lf-meta">'+escapeHtml(i.location||'')+' · '+escapeHtml(i.date_label||'')+' · reported by '+escapeHtml(i.posted_by||'a student')+'</div>'+
        '<div class="lf-desc">'+escapeHtml(i.description||'')+'</div>'+
        '<div class="lf-foot"><div class="lf-poster">'+(i.handled_by?('Handled by '+escapeHtml(i.handled_by)):'Awaiting the desk')+'</div>'+
        (can('act')
          ? '<button class="jbtn '+(resolved?'joined':'join')+'" onclick="resolveInboxItem('+jsArg(i.id)+')"'+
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
  setInboxAction(ORG.inbox,id,{status:'Resolved',handled_by:ME.name+' · '+ME.position});
  renderOrgInbox();
  renderOrgOverview();
}

/* ── people ── */
function renderOrgPeople(){
  const members=(DB.org_members||[]).filter(function(m){return m.org_id===ORG.id;})
    .slice().sort(function(a,b){return b.level-a.level;});
  document.getElementById('orgPeople').innerHTML=members.map(function(m){
    const me=m.account_id===ME.account_id;
    return '<div class="st-card">'+
      '<div class="st-top"><div class="st-ico" style="background:var(--navy)">'+escapeHtml(m.initials||'')+'</div>'+
      '<div><div class="st-course">'+escapeHtml(levelName(m.level))+' · level '+escapeHtml(m.level)+'</div>'+
      '<div class="st-title">'+escapeHtml(m.name)+(me?' (you)':'')+'</div></div></div>'+
      '<div class="st-desc">'+escapeHtml(m.position)+'</div>'+
      '<div class="st-foot"><span class="st-meta">ID '+escapeHtml(m.account_id||'—')+'</span>'+
      (can('manage')?'<span class="st-tag">Can manage</span>':'')+'</div></div>';
  }).join('');
}

/* ── catering consoles ───────────────────────────────────────────────────────
   The Canteen and Cafeteria are the first orgs whose console actually operates
   something students see. Both write through the shared catering store in core.js,
   so publishing a week or pulling a dish here changes the Food page for everyone.
   This is also the first real call site for can('publish') — until now the console
   drew a tick for a permission that gated nothing. */
function isCatering(){ return !!ORG&&(ORG.id==='canteen'||ORG.id==='cafeteria'); }

function renderOrgCatering(){
  const tabMenu=document.getElementById('orgTabMenu');
  const tabStock=document.getElementById('orgTabStock');
  if(!isCatering()){
    if(tabMenu) tabMenu.style.display='none';
    if(tabStock) tabStock.style.display='none';
    return;
  }
  if(tabMenu) tabMenu.style.display='';
  if(tabStock) tabStock.style.display='';
  renderOrgMenu();
  renderOrgStock();
}

function renderOrgMenu(){
  const note=document.getElementById('orgMenuNote');
  const pub=document.getElementById('orgMenuPublish');
  const list=document.getElementById('orgMenuList');
  if(!list) return;

  if(ORG.id==='cafeteria'){
    note.innerHTML='What is on the counter today. Turning an item off takes it off the '+
      'student Food page immediately.'+(can('act')?'':' <b>Your level is view-only.</b>');
    pub.innerHTML='';
    list.innerHTML=(DB.cafeteria_items||[]).map(function(i){
      const on=cafeAvailable(i);
      return '<div class="ct-row">'+
        '<div class="ct-main"><div class="ct-t">'+escapeHtml(i.emoji)+' '+escapeHtml(i.name)+'</div>'+
        '<div class="ct-d">'+escapeHtml(i.price_label)+' · '+escapeHtml(i.category.replace('-',' '))+'</div></div>'+
        (can('act')
          ? '<button class="jbtn '+(on?'joined':'join')+'" onclick="toggleCafeItem('+jsArg(i.id)+')">'+
            (on?'✓ On the counter':'Off today')+'</button>'
          : '<span class="st-meta">'+(on?'On the counter':'Off today')+'</span>')+
      '</div>';
    }).join('');
    return;
  }

  /* Canteen: publishing decides which week students actually see. */
  const weeks=(DB.canteen_weeks||[]).slice().sort(function(a,b){return a.starts_on<b.starts_on?1:-1;});
  const liveId=liveWeekId();
  const viewing=orgMenuWeek||liveId;
  const heads=residentCount();
  note.innerHTML='The set menu for dorm residents — <b>'+heads+' residents on the register</b>, one free set each, '+
    'so every sitting below is '+(heads*SETS_PER_RESIDENT)+' sets. Publishing a week is what students see on '+
    '<b>Food → This week</b>; students who do not live in the dormitory never see this sheet.'+
    (can('act')?'':' <b>Your level is view-only.</b>');

  pub.innerHTML='<div class="tabs" style="background:transparent;border:none;padding:0">'+
    weeks.map(function(w){
      return '<div class="tab'+(w.id===viewing?' active':'')+'" onclick="viewOrgWeek('+jsArg(w.id)+')">'+
        escapeHtml(w.label.replace('Week of ',''))+(w.id===liveId?' · live':'')+'</div>';
    }).join('')+'</div>'+
    (viewing!==liveId
      ? (can('publish')
          ? '<button class="pg-action" style="margin-top:var(--sp-1)" onclick="publishOrgWeek('+jsArg(viewing)+')">Publish this week to students</button>'
          : '<div class="pg-sub" style="margin:var(--sp-1) 0 0">Only a lead can publish a different week.</div>')
      : '<div class="pg-sub" style="margin:var(--sp-1) 0 0">'+(weekCovers(weeks.find(function(w){return w.id===liveId;}),appToday())?'This is the week students are seeing now.':'This is the latest published week, but it is over. Students are told that this week\'s menu is not published yet.')+'</div>');

  const order={mon:0,tue:1,wed:2,thu:3,fri:4,sat:5,sun:6};
  const svcs=(DB.canteen_menu||[]).filter(function(m){return m.week_id===viewing;})
    .slice().sort(function(a,b){
      if(order[a.day]!==order[b.day]) return order[a.day]-order[b.day];
      return a.service==='lunch'?-1:1;
    });
  list.innerHTML=svcs.map(function(m){
    const out=serviceSoldOut(m.id);
    const dishes=m.mains.concat(m.sides,m.salads).map(function(d){return d.en;}).join(' · ');
    return '<div class="ct-row">'+
      '<div class="ct-main"><div class="ct-t">'+escapeHtml(m.day_en)+' · '+(m.service==='lunch'?'Lunch':'Dinner')+
        (m.hit?' <span class="st-tag">Hit</span>':'')+'</div>'+
      '<div class="ct-d">'+escapeHtml(dishes)+'</div></div>'+
      '<div class="ct-qty" title="One set per resident">'+(residentCount()*SETS_PER_RESIDENT)+
        ' <span style="font-size:var(--fs-xs);color:var(--t3);font-weight:400">sets</span></div>'+
      (can('act')
        ? '<button class="jbtn '+(out?'join':'joined')+'" onclick="toggleServiceOut('+jsArg(m.id)+')">'+
          (out?'Sold out':'✓ Serving')+'</button>'
        : '<span class="st-meta">'+(out?'Sold out':'Serving')+'</span>')+
    '</div>';
  }).join('')||'<div class="cv-pv-empty">Nothing on this sheet.</div>';
}
let orgMenuWeek=null;
function viewOrgWeek(id){ orgMenuWeek=id; renderOrgMenu(); }
function publishOrgWeek(id){
  if(!can('publish')) return;
  setLiveWeek(id);
  renderOrgMenu();
  renderOrgOverview();
}
function toggleServiceOut(id){
  if(!can('act')) return;
  setServiceSoldOut(id,!serviceSoldOut(id));
  renderOrgMenu();
}
function toggleCafeItem(id){
  if(!can('act')) return;
  const item=(DB.cafeteria_items||[]).find(function(i){return i.id===id;});
  if(!item) return;
  setCafeAvailable(id,!cafeAvailable(item));
  renderOrgMenu();
  renderOrgOverview();
}

function orgStockRows(){
  return (DB.catering_stock||[]).filter(function(r){return r.org_id===ORG.id;});
}
function renderOrgStock(){
  const note=document.getElementById('orgStockNote');
  const list=document.getElementById('orgStockList');
  if(!list) return;
  const rows=orgStockRows();
  const low=rows.filter(function(r){return stockQty(r)<r.par;}).length;
  note.innerHTML='Counted against the par level each line should not drop below. '+
    (low?('<b>'+low+' '+(low===1?'line is':'lines are')+' below par.</b>'):'Everything is at or above par.')+
    (can('act')?'':' <b>Your level is view-only.</b>');
  list.innerHTML=rows.map(function(r){
    const q=stockQty(r), under=q<r.par;
    return '<div class="ct-row">'+
      '<div class="ct-main"><div class="ct-t">'+escapeHtml(r.item)+(under?' <span class="ct-low">Low</span>':'')+'</div>'+
      '<div class="ct-d">par '+escapeHtml(r.par)+' '+escapeHtml(r.unit)+'</div></div>'+
      (can('act')?'<button class="ct-step" onclick="stepStock('+jsArg(r.id)+',-5)" aria-label="Decrease '+escapeHtml(r.item)+'">−</button>':'')+
      '<div class="ct-qty">'+escapeHtml(q)+' <span style="font-size:var(--fs-xs);color:var(--t3);font-weight:400">'+escapeHtml(r.unit)+'</span></div>'+
      (can('act')?'<button class="ct-step" onclick="stepStock('+jsArg(r.id)+',5)" aria-label="Increase '+escapeHtml(r.item)+'">+</button>':'')+
    '</div>';
  }).join('')||'<div class="cv-pv-empty">No stock lines for this organisation.</div>';
}
function stepStock(id,delta){
  if(!can('act')) return;
  const row=(DB.catering_stock||[]).find(function(r){return r.id===id;});
  if(!row) return;
  setStockQty(id,stockQty(row)+delta);
  renderOrgStock();
  renderOrgOverview();
}

/* ── student chats ───────────────────────────────────────────────────────────
   The desks a student can write to (conversations.desk_org) answer here, with the same
   messenger the portal uses. These few names are what messenger.js expects of its page. */
let chatMessages={};             /* student id -> the example thread, in the shape messenger.js draws */
const MONTH_ABBR=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function isMe(id){ return id===ME.account_id; }
function personById(id){ return (DB.people||[]).find(function(p){return p.id===id;})||null; }
function showPage(){ showOrgTab('chats'); }
function addNotification(icon,text,onClickFn){
  const old=document.getElementById('orgToast'); if(old) old.remove();
  const t=document.createElement('button');
  t.id='orgToast'; t.className='org-toast'; t.setAttribute('role','status');
  t.textContent=icon+' '+text;
  t.onclick=function(){ t.remove(); onClickFn(); };
  document.body.appendChild(t);
  setTimeout(function(){ t.remove(); },8000);
}
async function initOrgChats(){
  if(!can('act')) return;
  let tables;
  try{ tables=await Promise.all(['conversations','messages','people'].map(fetchTable)); }
  catch(err){ console.error('[BMU console] could not load chats:',err); return; }
  const desk=tables[0].find(function(c){return c.desk_org===ORG.id;});
  if(!desk) return;
  DB.people=tables[2];
  tables[1].filter(function(m){return m.conversation_id===desk.id&&m.thread_account_id;}).forEach(function(m){
    const t=chatMessages[m.thread_account_id]=chatMessages[m.thread_account_id]||{date:desk.date_label,messages:[]};
    t.messages.push({me:isMe(m.account_id),sender:m.sender_name,init:m.sender_initials,grad:m.sender_gradient,text:m.text,time:m.time_label});
  });
  document.getElementById('orgTabChats').style.display='';
  initMessenger(ME.account_id,desk.id);
}

async function bootstrapOrg(){
  SESSION=getSession();
  /* getSession() refuses a session naming anyone who is not a valid BMU ID, so a
     forged or stale one lands here. Clear it rather than leaving a zombie entry. */
  if(!SESSION) { clearSession(); location.replace('index.html'); return; }
  try{
    const res=await Promise.all([
      fetchTable('orgs'), fetchTable('org_members'), fetchTable('lost_found'), fetchTable('accounts'),
      fetchBrandSvg('crest-navy.svg'), fetchBrandSvg('crest-white.svg'),
      fetchTable('config'), fetchTable('canteen_weeks'), fetchTable('canteen_menu'),
      fetchTable('canteen_services'), fetchTable('cafeteria_items'), fetchTable('catering_stock')
    ]);
    DB.orgs=res[0]; DB.org_members=res[1]; DB.lost_found=res[2]; DB.accounts=res[3];
    BMU_CREST_NAVY=res[4]; BMU_CREST_WHITE=res[5];
    DB.config=res[6]; DB.canteen_weeks=res[7]; DB.canteen_menu=res[8];
    DB.canteen_services=res[9]; DB.cafeteria_items=res[10]; DB.catering_stock=res[11];
    /* only the clubs desk needs these; with DB.clubs set, the messenger would list every club channel */
    if(SESSION.org==='clubs') await Promise.all(['clubs','club_tracker','club_sessions'].map(async function(t){DB[t]=await fetchTable(t);}));
    if(SESSION.org==='clubs') await loadClubImport(hatsFor(SESSION.account_id).some(function(m){return m.org_id==='clubs'&&m.level>=2;}));
  }catch(err){
    console.error('[BMU console] could not load org data:',err);
    document.getElementById('orgTitle').textContent='Could not load the console';
    document.getElementById('orgSub').textContent=SERVER?'The server did not answer. Check your connection and reload the page.':'Open this over http(s) — a copy opened from disk cannot fetch its data files.';
    return;
  }
  ORG=(DB.orgs||[]).find(function(o){return o.id===SESSION.org;});
  ME=(DB.org_members||[]).find(function(m){return m.org_id===SESSION.org&&m.account_id===SESSION.account_id;});
  /* Held by tag rather than by membership — the admin tag opens every console
     without appearing on any roster, so ME comes from the session instead. */
  if(!ME&&hasTag(SESSION.account_id,SESSION.org)){
    ME={org_id:SESSION.org, account_id:SESSION.account_id, name:SESSION.name,
        initials:SESSION.initials, position:SESSION.position||'Administrator',
        level:SESSION.level||3, via:'tag'};
  }
  if(!ORG||!ME){ clearSession(); location.replace('index.html'); return; }
  applyThemeMode(themeMode);
  renderOrgIdentity();
  renderOrgOverview();
  renderOrgInbox();
  renderOrgPeople();
  renderOrgCatering();
  renderClubsDesk();
  initOrgChats();
}
document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeModal(); });
bootstrapOrg();
