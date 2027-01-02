/* Organisation console — the mirror side of the student portal.
   Which org this renders for comes from the session's horizontal axis (the login),
   and what you may do comes from the vertical axis (your ID → position → level).
   One page serves every org; bespoke sections hang off org.inbox / org.kind. */

let SESSION=null, ORG=null, ME=null;

/* Levels are in core.js (LEVELS). The same person can lead one org and be an ordinary member of another. */
function can(action){ return levelCan(ME&&ME.level,action); }

function showOrgTab(name){ switchTab('#page-console','svc-tab-content','org','org-',name); }
function switchTab(scopeSel,contentClass,group,idPrefix,name){
  const root=scopeSel?document.querySelector(scopeSel):document;
  root.querySelectorAll('.'+contentClass).forEach(function(c){c.classList.remove('active');});
  const panel=document.getElementById(idPrefix+name);
  if(panel) panel.classList.add('active');
  root.querySelectorAll('.tab[data-g="'+group+'"]').forEach(function(t){t.classList.remove('active');});
  const btn=root.querySelector('.tab[data-g="'+group+'"][onclick*="\''+name+'\'"]');
  if(btn){
    btn.classList.add('active');
    const bar=btn.parentElement;   /* on a phone the row of tabs is wider than the screen */
    bar.scrollLeft=btn.offsetLeft-bar.offsetLeft-(bar.clientWidth-btn.offsetWidth)/2;
  }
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
    : (ORG.kind==='club'?'Club console':'Organisation console')+': what students sent you, and who can act on it';
  renderAccountMenu(ORG.id);
  document.getElementById('orgTabInbox').style.display=hasInbox()?'':'none';   /* what students send is for officers and leads */
  /* the mirror: jump straight to the student-facing side of this same org */
  /* Staff have no student account, so only offer the mirror to people who do —
     otherwise it is a door onto someone else's portal. */
  const student=hasStudentAccount(SESSION.account_id);
  const mirror=document.getElementById('orgMirror');
  mirror.style.display=student&&ORG.student_page?'':'none';
  mirror.textContent='🪞 Student-facing view: '+ORG.name+' →';
  /* a club without a page of its own opens on its entry in Clubs */
  mirror.onclick=function(){ openStudentAccount(ORG.kind==='club'&&ORG.student_page==='clubs'?'club/'+ORG.id:ORG.student_page); };
}

/* ── overview ── */
function renderOrgOverview(){
  const members=(DB.org_members||[]).filter(function(m){return m.org_id===ORG.id;});
  const inbox=waitingItems();
  /* A catering console has no inbox, so reporting "0 in the inbox" would be noise.
     Show it the numbers it actually runs on instead. */
  const stats=isClubsDesk()?clubsDeskStats():isCatering()
    ? [{n:members.length, l:'People with access'},
       {n:orgStockRows().filter(function(r){return stockQty(r)<r.par;}).length, l:'Stock lines below par'},
       ORG.id==='canteen'
         ? {n:residentCount(), l:'Residents to feed'}
         : {n:(DB.cafeteria_items||[]).filter(function(i){return cafeAvailable(i);}).length, l:'Items on the counter'}]
    : [{n:members.length, l:'People with access'}].concat(hasInbox()?[{n:inbox.length, l:'Waiting for an answer'}]:[],[
       {n:levelLabel(ME.level), l:'Your access level'}]);
  document.getElementById('orgStats').innerHTML=stats.map(function(s){
    return '<div class="org-stat"><b>'+escapeHtml(String(s.n))+'</b>'+escapeHtml(s.l)+'</div>';
  }).join('');

  const gives=(SHARED.gives||{})[ORG.id]||0;
  const rows=[
    ['See this console and who is in it', can('view')],
    ['Read and answer what students send', can('act')],
    ['Publish to the student side', can('publish')],
    ['Add and remove people'+(gives===3?', also leads':gives?', up to officer':''), gives>0]
  ];
  document.getElementById('orgAccess').innerHTML=
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">You are signed in as <b>'+escapeHtml(ME.name)+'</b>, '+escapeHtml(ME.position)+
    ' at '+escapeHtml(ORG.name)+'. Your access level is <b>'+escapeHtml(levelLabel(ME.level))+'</b>.</div>'+
    rows.map(function(r){
      return '<div class="org-perm'+(r[1]?' yes':'')+'"><span class="org-perm-mark">'+(r[1]?'✓':'✕')+'</span>'+
             escapeHtml(r[0])+'</div>';
    }).join('');
}

/* ── inbox ── what students sent this organisation, whoever in it answers */
function orgInboxItems(){
  return SHARED.posts.filter(function(p){return p.desk===ORG.id&&KIND_VIEW[p.kind]&&p.kind!=='club_post';});
}
function waitingItems(){ return orgInboxItems().filter(function(p){return KIND_ANSWERS[p.kind]&&!p.status&&p.kind!=='film';}); }
/* A booking is wanted in the order it happens; everything else in the order it came. */
function inboxOrder(a,b){
  const at=function(p){ return p.doc.what==='booking'?String(p.doc.item).split('|').slice(1).join(' '):''; };
  return at(a)&&at(b)?(at(a)<at(b)?-1:1):0;
}
/* the offices that a page for students sends something to; anyone else's inbox would always be empty */
const RECEIVES=['helpdesk','su','sports','lrc','newspaper','podcast','movie','media','volunteers','clubs'];
function hasInbox(){ return can('act')&&(RECEIVES.indexOf(ORG.id)!==-1||orgInboxItems().length>0); }
function renderOrgInbox(){
  const find=document.getElementById('orgInboxFind'), q=find.value.trim().toLowerCase(), all=orgInboxItems();
  find.style.display=q||all.length>8?'':'none';
  const items=all.filter(function(p){ const v=KIND_VIEW[p.kind](p.doc); return !q||(v.title+' '+v.text+' '+sharedName(p.owner)+' '+(p.owner||'')+' '+(p.status||'')).toLowerCase().indexOf(q)!==-1; });
  const waiting=items.filter(function(p){return waitingItems().indexOf(p)!==-1;}).sort(inboxOrder), rest=items.filter(function(p){return waiting.indexOf(p)===-1;});
  document.getElementById('orgInboxNote').innerHTML='What students sent to <b>'+escapeHtml(ORG.name)+'</b>. Your answer goes back to them, with your name.'+
    (can('act')?'':' <b>Your level is view-only.</b>');
  document.getElementById('orgInbox').innerHTML=(waiting.map(inboxRow).join('')||'<div class="cv-pv-empty">'+(q?'Nothing waiting that matches.':'Nothing waiting.')+'</div>')+
    (rest.length?'<div class="card-title" style="padding:var(--sp-1h) 0 var(--sp-1)">Answered, or needs no answer</div>'+rest.map(inboxRow).join(''):'');
  loadInboxPhotos();
}
const ANSWER_WORD={Declined:'Decline',Approved:'Approve',Confirmed:'Confirm',Resolved:'Mark resolved',Read:'Mark read'};
function inboxRow(p){
  const v=KIND_VIEW[p.kind](p.doc), answers=KIND_ANSWERS[p.kind]||[], open=can('act')&&!p.status;
  return '<div class="lf-item"><div class="lf-thumb">'+escapeHtml(v.icon)+'</div><div class="lf-body">'+
    '<div class="lf-hd"><div class="lf-title">'+escapeHtml(v.title)+'</div>'+(answers.length&&p.kind!=='film'?answerPill(p.status):'')+'</div>'+
    '<div class="lf-meta">'+escapeHtml(sharedName(p.owner)+' · '+sharedTime(p.at)+(p.status==='Cancelled'?' · Cancelled by the student '+sharedTime(p.done):p.status?' · '+p.status+' by '+sharedName(p.by):''))+'</div>'+
    '<div class="lf-desc">'+escapeHtml(v.text)+'</div>'+(p.note?'<div class="lf-desc">Your note: “'+escapeHtml(p.note)+'”</div>':'')+
    (p.kind==='media'?'<img class="inbox-photo" alt="'+escapeHtml(p.doc.caption||'Photo sent by a student')+'" data-photo="'+escapeHtml(p.id)+'">':'')+
    (can('act')?'<div class="lf-foot"><button class="msg-link danger" onclick="removeInboxItem('+jsArg(p.id)+')">Remove</button><span class="cl-btns">'+
      (!answers.length||p.status==='Cancelled'?'':'<button class="msg-link" onclick="openAnswer('+jsArg(p.id)+')">'+(p.status?'Change the answer':'Answer with a note')+'</button>')+
      (open?answers.slice().reverse().map(function(a){ return '<button class="jbtn '+(a==='Declined'?'joined':'join')+'" onclick="answerInboxItem(this,'+jsArg(p.id)+','+jsArg(a)+')">'+(ANSWER_WORD[a]||a)+'</button>'; }).join(''):'')+
      '</span></div>':'')+
    '</div></div>';
}
function openAnswer(id){
  const p=sharedPost(id);
  if(!p||!can('act')) return;
  const v=KIND_VIEW[p.kind](p.doc), picks=(p.status?[['','Not answered yet']]:[]).concat(KIND_ANSWERS[p.kind].map(function(a){return [a,a];}));
  openModal(p.status?'Change the answer':'Answer',
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">'+escapeHtml(v.title)+' · '+escapeHtml(sharedName(p.owner))+'</div>'+
    '<div class="form-row"><label class="form-label" for="ansPick">Answer</label><select class="form-select" id="ansPick">'+picks.map(function(a){return '<option value="'+escapeHtml(a[0])+'"'+(a[0]===p.status?' selected':'')+'>'+escapeHtml(a[1])+'</option>';}).join('')+'</select></div>'+
    (p.owner?'<div class="form-row"><label class="form-label" for="ansNote">Note <span style="color:var(--t3);font-weight:400">(optional)</span></label><textarea class="form-textarea" id="ansNote" maxlength="300" placeholder="Only this student and your desk read it">'+escapeHtml(p.note||'')+'</textarea></div>'
      :'<div class="pg-sub" style="margin:0 0 var(--sp-1h)">This came without a name, so nobody can be sent a note.</div>')+
    '<button class="pg-action" onclick="sendAnswer(this,'+jsArg(id)+','+jsArg(p.status||'')+')">Send</button>');
}
async function sendAnswer(btn,id,was){
  const note=document.getElementById('ansNote'), status=document.getElementById('ansPick').value, p=sharedPost(id);
  btn.disabled=true;
  if(await shareOr({do:'answer',id:id,was:was,status:status,note:note?note.value:''})){ closeModal(); if(status!==was) afterAnswer(p,status); }
  btn.disabled=false;
}
/* A yes that makes work for the office: open the form for it, filled in from what the student wrote. */
function afterAnswer(p,status){
  if(!p||!can('publish')) return;
  if(p.kind==='proposal'&&status==='Approved'&&isClubsDesk()) openRowForm('clubs',null,{name:p.doc.name,category:p.doc.category,description:p.doc.reason});
  if(p.kind==='revision'&&status==='Scheduled') openRowForm('revision_sessions',null,{title:p.doc.target,course:p.doc.scope==='course'?p.doc.target:'',host_name:"Students' Union"});
}
/* Your own name goes on it: the organisation answers, but the record shows who did. */
async function answerInboxItem(btn,id,status){
  btn.disabled=true;
  const p=sharedPost(id);
  if(await shareOr({do:'answer',id:id,was:'',status:status})) afterAnswer(p,status); else btn.disabled=false;
}
function removeInboxItem(id){
  confirmChat('Remove this for everyone, also for the student who sent it?','Remove',function(){ shareOr({do:'remove',id:id}); });
}
function loadInboxPhotos(){
  document.querySelectorAll('[data-photo]').forEach(function(img){
    mediaFileUrl(img.dataset.photo).then(function(url){ img.src=url; }).catch(function(){ img.alt='This photo could not be loaded.'; });
  });
}
function inboxNews(e){ if(e.desk===ORG.id) addNotification('📥','Something new in the inbox',function(){ showOrgTab('inbox'); }); }

/* ── posts on the club's own page ── */
function renderOrgPosts(){
  if(ORG.kind!=='club') return;
  document.getElementById('orgTabPosts').style.display='';
  document.getElementById('orgPostForm').style.display=can('publish')?'':'none';
  document.getElementById('orgPosts').innerHTML=sharedPosts('club_post').filter(function(p){return p.desk===ORG.id;}).map(function(p){
    return '<div class="lf-item"><div class="lf-thumb">📣</div><div class="lf-body"><div class="lf-title">'+escapeHtml(sharedName(p.owner))+'</div><div class="lf-meta">'+escapeHtml(sharedTime(p.at))+'</div>'+
      '<div class="lf-desc">'+escapeHtml(p.doc.text)+'</div>'+(can('act')?'<div class="lf-foot"><button class="msg-link danger" onclick="removeInboxItem('+jsArg(p.id)+')">Remove</button></div>':'')+'</div></div>';
  }).join('')||'<div class="cv-pv-empty">Nothing posted yet.</div>';
}
async function publishOrgPost(btn){
  const box=document.getElementById('orgPostText');
  if(!box.value.trim()){ box.focus(); return; }
  btn.disabled=true;
  if(await shareOr({do:'post',kind:'club_post',desk:ORG.id,doc:{text:box.value}})) box.value='';
  btn.disabled=false;
}

/* A lead may change this person's level, or take it away, while the console is open. */
function refreshMe(){
  const now=(DB.org_members||[]).find(function(m){return m.org_id===ORG.id&&m.account_id===ME.account_id;});
  if(!now){
    drawn=false;
    leaveConsole();
    return false;
  }
  const changed=now.level!==ME.level||now.position!==ME.position;
  ME=now;
  if(changed){
    setSession(Object.assign(getSession(),{position:now.position,level:now.level}));
    location.reload();                                     /* chats and the spreadsheet come with the level */
    return false;
  }
  return true;
}
/* Everything here that somebody else may have changed. */
let drawn=false;
function drawShared(){
  if(!drawn||!refreshMe()) return;
  const n=waitingItems().length, badge=document.getElementById('inboxBadge');
  badge.textContent=n; badge.style.display=n?'':'none';
  renderOrgOverview(); renderOrgInbox(); renderOrgLists(); renderOrgPosts(); renderOrgPeople(); renderOrgCatering(); renderClubsDesk();
}

/* ── people ── */
function renderOrgPeople(){
  const members=(DB.org_members||[]).filter(function(m){return m.org_id===ORG.id;})
    .slice().sort(function(a,b){return b.level-a.level;});
  const most=(SHARED.gives||{})[ORG.id]||0;
  document.getElementById('orgPeople').innerHTML=
    (most?'<div style="grid-column:1/-1"><button class="pg-action" onclick="openAddPerson('+jsArg(ORG.id)+')">Add a person</button></div>':'')+
    members.map(function(m){ return personCard(m,most); }).join('')+(function(){
    /* students who pressed Join on the club's page */
    const joined=(SHARED.members[ORG.id]||[]).filter(function(id){return !members.some(function(m){return m.account_id===id;});});
    if(ORG.kind!=='club'||!can('act')) return '';
    return '<div class="card" style="grid-column:1/-1;margin:0"><div class="card-hd"><div class="card-title">Joined on the portal ('+joined.length+')</div></div>'+
      (joined.map(function(id){ return '<div class="ct-row"><div class="ct-main"><div class="ct-t">'+escapeHtml(sharedName(id))+'</div><div class="ct-d">'+escapeHtml(id)+'</div></div>'+
        (most?'<button class="jbtn joined" onclick="openPosition('+jsArg(ORG.id)+','+jsArg(id)+')">Give a position</button>':'')+'</div>'; }).join('')||
      '<div class="cv-pv-empty" style="padding:0 var(--sp-2) var(--sp-1h)">Nobody has joined yet.</div>')+'</div>';
  })();
  renderClubLeads();
}
function personCard(m,most){
  const me=m.account_id===ME.account_id;
  return '<div class="st-card">'+
    '<div class="st-top"><div class="st-ico" style="background:var(--navy)">'+escapeHtml(m.initials||'')+'</div>'+
    '<div><div class="st-course">'+escapeHtml(levelLabel(m.level))+' · level '+escapeHtml(m.level)+'</div>'+
    '<div class="st-title">'+escapeHtml(m.name)+(me?' (you)':'')+'</div></div></div>'+
    '<div class="st-desc">'+escapeHtml(m.position)+'</div>'+
    '<div class="st-foot"><span class="st-meta">ID '+escapeHtml(m.account_id||'—')+'</span>'+
    (!me&&m.level<=most?'<button class="jbtn joined" onclick="openPosition('+jsArg(m.org_id)+','+jsArg(m.account_id)+')">Change</button>':'')+'</div></div>';
}
/* The clubs office appoints the people who run each club. The server sends the office only its own roster, so
   this names whoever it has appointed or finds on the club's public page. */
function renderClubLeads(){
  const box=document.getElementById('orgClubLeads'), gives=SHARED.gives||{};
  const clubs=ORG.id==='clubs'?(DB.orgs||[]).filter(function(o){return o.kind==='club'&&gives[o.id]===3;}):[];
  box.style.display=clubs.length?'':'none';
  box.innerHTML='<div class="card-hd"><div class="card-title">Who leads each club</div></div>'+clubs.map(function(o){
    const leads=(SHARED.leads||[]).filter(function(m){return m.org_id===o.id;});
    return '<div class="ct-row"><div class="ct-main"><div class="ct-t">'+escapeHtml(o.emoji+' '+o.name)+'</div>'+
      '<div class="ct-d">'+(leads.map(function(m){return escapeHtml(m.name+' · '+m.position);}).join(', ')||'No leader with an account yet')+'</div></div>'+
      leads.map(function(m){ return m.account_id===ME.account_id?'':'<button class="jbtn joined" aria-label="Change '+escapeHtml(m.name)+'" onclick="openPosition('+jsArg(o.id)+','+jsArg(m.account_id)+')">Change</button>'; }).join('')+
      '<button class="jbtn join" onclick="openAddPerson('+jsArg(o.id)+')">Add a lead</button></div>';
  }).join('');
}
function orgName(id){ return ((DB.orgs||[]).find(function(o){return o.id===id;})||{}).name||id; }
function positionOf(org,id){
  return (DB.org_members||[]).concat(SHARED.leads||[]).find(function(m){return m.org_id===org&&m.account_id===id;})||null;
}
function openAddPerson(org){
  openModal('Add a person to '+orgName(org),
    '<input class="form-input" id="addWho" type="search" autocomplete="off" placeholder="Name or BMU ID" aria-label="Name or BMU ID">'+
    '<div id="addFound" style="margin-top:var(--sp-1h)"></div>');
  const box=document.getElementById('addWho');
  box.oninput=function(){
    const q=box.value.trim().toLowerCase();
    const hits=q.length<2?[]:(DB.accounts||[]).filter(function(a){
      return a.id!==ME.account_id&&!positionOf(org,a.id)&&(a.name.toLowerCase().indexOf(q)!==-1||a.id.indexOf(q)===0);
    }).slice(0,8);
    document.getElementById('addFound').innerHTML=hits.map(function(a){
      return '<button class="ct-row cl-row" onclick="openPosition('+jsArg(org)+','+jsArg(a.id)+')"><span class="ct-main"><span class="ct-t">'+escapeHtml(a.name)+'</span><span class="ct-d">'+escapeHtml(a.id)+'</span></span></button>';
    }).join('')||(q.length<2?'':'<div class="cv-pv-empty">Nobody else with that name or ID has an account here.</div>');
  };
  box.focus();
}
const LEVEL_TEXT={1:'sees the console and who is in it',2:'also reads and answers what students send',3:'also publishes and manages people'};
function openPosition(org,id){
  const now=positionOf(org,id), most=(SHARED.gives||{})[org]||0, usual=now?now.level:most===3?3:1;
  openModal(sharedName(id)+' at '+orgName(org),
    '<div class="form-row"><label class="form-label" for="posName">Position</label><input class="form-input" id="posName" maxlength="60" placeholder="Event Officer" value="'+escapeHtml(now?now.position:most===3?'Club Leader':'')+'"></div>'+
    '<div class="form-row"><label class="form-label" for="posLevel">Access level</label><select class="form-select" id="posLevel">'+
      [1,2,3].filter(function(l){return l<=most;}).map(function(l){ return '<option value="'+l+'"'+(l===usual?' selected':'')+'>'+levelLabel(l)+': '+LEVEL_TEXT[l]+'</option>'; }).join('')+'</select></div>'+
    '<div class="login-error" id="posErr" role="alert"></div>'+
    '<div style="display:flex;gap:var(--sp-1);align-items:center"><button class="pg-action" id="posSave">Save</button>'+
      (now?'<button class="msg-link danger" id="posGone">Remove from '+escapeHtml(orgName(org))+'</button>':'')+'</div>');
  const send=async function(btn,level){
    btn.disabled=true;
    const problem=await share({do:'role',org:org,id:id,level:level,position:document.getElementById('posName').value});
    if(!problem) return closeModal();
    btn.disabled=false;
    const err=document.getElementById('posErr');
    err.textContent=problem; err.classList.add('show');
  };
  document.getElementById('posSave').onclick=function(){ send(this,Number(document.getElementById('posLevel').value)); };
  if(now) document.getElementById('posGone').onclick=function(){ send(this,0); };
}

/* ── catering consoles ───────────────────────────────────────────────────────
   The Canteen and Cafeteria are the first orgs whose console actually operates
   something students see. Both write through the shared settings (shared.js),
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
    pub.innerHTML=mayKeep('cafeteria_items')?'<button class="pg-action" onclick="openRowForm(\'cafeteria_items\')">Add an item</button>':'';
    list.innerHTML=rowsOf('cafeteria_items').map(function(i){
      const on=cafeAvailable(i);
      return '<div class="ct-row">'+
        '<div class="ct-main"><div class="ct-t">'+escapeHtml(i.emoji)+' '+escapeHtml(i.name)+'</div>'+
        '<div class="ct-d">'+escapeHtml(i.price_label)+' · '+escapeHtml(i.category.replace('-',' '))+'</div></div>'+
        (can('act')
          ? '<button class="jbtn '+(on?'joined':'join')+'" onclick="toggleCafeItem('+jsArg(i.id)+')">'+
            (on?'✓ On the counter':'Off today')+'</button>'+rowButtons('cafeteria_items',i)
          : '<span class="st-meta">'+(on?'On the counter':'Off today')+'</span>')+
      '</div>';
    }).join('');
    return;
  }

  /* Canteen: publishing decides which week students actually see. */
  const weeks=(DB.canteen_weeks||[]).slice().sort(function(a,b){return a.starts_on<b.starts_on?1:-1;});
  const liveId=liveWeekId();
  const viewing=weeks.some(function(w){return w.id===orgMenuWeek;})?orgMenuWeek:liveId;
  const shown=weeks.find(function(w){return w.id===viewing;});
  const heads=residentCount();
  note.innerHTML='The set menu for dorm residents — <b>'+heads+' residents on the register</b>, one free set each, '+
    'so every sitting below is '+(heads*SETS_PER_RESIDENT)+' sets. Publishing a week is what students see on '+
    '<b>Food → This week</b>; students who do not live in the dormitory never see this sheet.'+
    (can('act')?'':' <b>Your level is view-only.</b>');

  pub.innerHTML='<div class="tabs" style="background:transparent;border:none;padding:0">'+
    weeks.map(function(w){
      return '<div class="tab'+(w.id===viewing?' active':'')+'" onclick="viewOrgWeek('+jsArg(w.id)+')">'+
        escapeHtml(weekStart(w))+(w.id===liveId?' · live':'')+'</div>';
    }).join('')+'</div>'+
    (viewing!==liveId
      ? (can('publish')
          ? '<button class="pg-action" style="margin-top:var(--sp-1)" onclick="publishOrgWeek('+jsArg(viewing)+')">Publish this week to students</button>'
          : '<div class="pg-sub" style="margin:var(--sp-1) 0 0">Only a lead can publish a different week.</div>')
      : !shown?'':'<div class="pg-sub" style="margin:var(--sp-1) 0 0">'+(weekCovers(shown,appToday())?'This is the week students are seeing now.'
          :shown.starts_on>isoDay(appToday())?'This week is published ahead. Students can already read it.'
          :'This is the latest published week, but it is over. Students are told that this week\'s menu is not published yet.')+'</div>')+
    (can('publish')?'<div style="display:flex;flex-wrap:wrap;gap:var(--sp-1);margin-top:var(--sp-1)"><button class="pg-action" onclick="openWeekForm()">New week</button>'+
      (shown?'<button class="pg-action-outline" onclick="openRowForm(\'canteen_menu\',null,{week_id:'+jsArg(viewing)+',serves_from:\'18:30\',serves_to:\'20:30\',service:\'dinner\'})">Add a meal</button>':'')+
      (shown&&viewing!==liveId?'<button class="msg-link danger" onclick="removeWeek('+jsArg(viewing)+')">Remove this week</button>':'')+'</div>':'');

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
          (out?'Sold out':'✓ Serving')+'</button>'+rowButtons('canteen_menu',m)
        : '<span class="st-meta">'+(out?'Sold out':'Serving')+'</span>')+
    '</div>';
  }).join('')||'<div class="cv-pv-empty">Nothing on this sheet.</div>';
}
let orgMenuWeek=null;
function removeWeek(id){
  confirmChat('Remove this week and all its meals?','Remove',function(){ saveRows('canteen_weeks',[{id:id}]); });
}
function viewOrgWeek(id){ orgMenuWeek=id; renderOrgMenu(); }
function publishOrgWeek(id){ if(can('publish')) changeSetting('canteen','live_week',id); }
function toggleServiceOut(id){ if(can('act')) changeSetting('canteen','out:'+id,!serviceSoldOut(id)); }
function toggleCafeItem(id){
  const item=(DB.cafeteria_items||[]).find(function(i){return i.id===id;});
  if(item&&can('act')) changeSetting('cafeteria','cafe:'+id,!cafeAvailable(item));
}

function orgStockRows(){
  return (DB.catering_stock||[]).filter(function(r){return r.org_id===ORG.id;});
}
function renderOrgStock(){
  const note=document.getElementById('orgStockNote');
  const list=document.getElementById('orgStockList');
  if(!list) return;
  const rows=orgStockRows();
  const low=rows.filter(function(r){return shownStock(r)<r.par;}).length;
  note.innerHTML='Counted against the par level each line should not drop below. '+
    (low?('<b>'+low+' '+(low===1?'line is':'lines are')+' below par.</b>'):'Everything is at or above par.')+
    (can('act')?'':' <b>Your level is view-only.</b>');
  list.innerHTML=rows.map(function(r){
    const q=shownStock(r), under=q<r.par;
    return '<div class="ct-row">'+
      '<div class="ct-main"><div class="ct-t">'+escapeHtml(r.item)+(under?' <span class="ct-low">Low</span>':'')+'</div>'+
      '<div class="ct-d">par '+escapeHtml(r.par)+' '+escapeHtml(r.unit)+'</div></div>'+
      '<span class="ct-count">'+(can('act')?'<button class="ct-step" onclick="stepStock('+jsArg(r.id)+',-5)" aria-label="Decrease '+escapeHtml(r.item)+'">−</button>':'')+
      '<div class="ct-qty">'+escapeHtml(q)+' <span style="font-size:var(--fs-xs);color:var(--t3);font-weight:400">'+escapeHtml(r.unit)+'</span></div>'+
      (can('act')?'<button class="ct-step" onclick="stepStock('+jsArg(r.id)+',5)" aria-label="Increase '+escapeHtml(r.item)+'">+</button>':'')+'</span>'+rowButtons('catering_stock',r)+
    '</div>';
  }).join('')||'<div class="cv-pv-empty">No stock lines yet.</div>';
  document.getElementById('orgStockAdd').innerHTML=mayKeep('catering_stock')?'<button class="pg-action" onclick="openRowForm(\'catering_stock\')">Add a stock line</button>':'';
}
/* Quick taps add up and are saved once: the number on the page is only as new as the last answer. */
const stockSteps=new Map();      /* line -> {add, timer} */
function shownStock(row){ return Math.max(0,stockQty(row)+(stockSteps.has(row.id)?stockSteps.get(row.id).add:0)); }
function stepStock(id,delta){
  const row=(DB.catering_stock||[]).find(function(r){return r.id===id;});
  if(!row||!can('act')) return;
  const s=stockSteps.get(id)||{add:0,timer:null};
  s.add=shownStock(row)+delta-stockQty(row);
  clearTimeout(s.timer);
  stockSteps.set(id,s);
  s.timer=setTimeout(async function(){
    const add=s.add;
    await changeSetting(row.org_id,'stock:'+id,Math.max(0,stockQty(row)+add));
    s.add-=add;                     /* what was tapped while it was being saved has its own timer */
    if(!s.add) stockSteps.delete(id);
    renderOrgStock();
  },600);
  renderOrgStock();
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

/* No position here any more: to the student account, or to another console, or out. */
function leaveConsole(){
  if(hasStudentAccount(SESSION.account_id)) return openStudentAccount();
  const h=consolesFor(SESSION.account_id)[0];
  if(!h){ serverSignOut(); clearSession(); location.replace('staff.html'); return; }
  const o=DB.orgs.find(function(x){return x.id===h.org_id;});
  setSession({org:o.id,orgName:o.name,portal:'org',account_id:SESSION.account_id,name:SESSION.name,initials:SESSION.initials,position:h.position,level:h.level});
  location.replace('org.html');
}

async function bootstrapOrg(){
  SESSION=getSession();
  /* getSession() refuses a session naming anyone who is not a valid BMU ID, so a
     forged or stale one lands here. Clear it rather than leaving a zombie entry. */
  if(!SESSION) { clearSession(); location.replace('index.html'); return; }
  try{
    const res=await Promise.all([
      fetchTable('orgs'), fetchTable('org_members'), fetchTable('people'), fetchTable('accounts'),
      fetchBrandSvg('crest-navy.svg'), fetchBrandSvg('crest-white.svg'),
      fetchTable('config'), fetchTable('canteen_weeks'), fetchTable('canteen_menu'),
      fetchTable('canteen_services'), fetchTable('cafeteria_items'), fetchTable('catering_stock')
    ]);
    DB.orgs=res[0]; DB.org_members=res[1]; DB.people=res[2]; DB.accounts=res[3];
    BMU_CREST_NAVY=res[4]; BMU_CREST_WHITE=res[5];
    DB.config=res[6]; DB.canteen_weeks=res[7]; DB.canteen_menu=res[8];
    DB.canteen_services=res[9]; DB.cafeteria_items=res[10]; DB.catering_stock=res[11];
    const lists=officeLists(SESSION.org).filter(function(l){return !DB[l]&&l!=='clubs';});
    (await Promise.all(lists.map(fetchTable))).forEach(function(rows,i){ DB[lists[i]]=rows; });
    /* a club's console shows its own page; under this name the messenger leaves it alone */
    if((DB.orgs.find(function(o){return o.id===SESSION.org;})||{}).kind==='club') DB.all_clubs=await fetchTable('clubs');
    layLists();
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
  if(!ORG||!ME) return leaveConsole();
  applyThemeMode(themeMode);
  renderOrgIdentity();
  drawn=true;
  drawShared();
  moveOldChanges(isClubsDesk()&&can('act'));
  await initOrgChats();
  if(DESK) return;
  /* a console with no chats has no open connection to hear of changes, so it asks now and then */
  setInterval(function(){ if(document.visibilityState==='visible') sharedChanged(); },30000);
}
document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeModal(); });
bootstrapOrg();
