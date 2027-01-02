function logout(){
  serverSignOut();
  clearSession();
  location.replace('index.html');
}
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'){closeModal();closeMagazineReader();}
});
function openSettingsModal(){
  openModal('Settings',
    '<div class="form-row"><label class="form-label">Account</label>'+
      '<div class="on-item on-item-link" onclick="closeModal();openPasswordChanger()">🔐&nbsp; Change password</div>'+
      (SERVER?'<div class="on-item on-item-link" role="button" tabindex="0" onclick="openDevices()">📱&nbsp; Signed-in devices</div>':'')+'</div>'+
    '<div class="form-row get-link"><label class="form-label">App</label>'+
      '<a class="on-item on-item-link" href="get.html">📲&nbsp; Get the app</a></div>'+
    '<div class="form-row"><label class="form-label">Theme</label><div class="theme-opt-list">'+
      THEME_MODES.map(function(m){
        return '<div class="theme-opt'+(m.key===themeMode?' sel':'')+'" data-mode="'+m.key+'" onclick="applyThemeMode('+jsArg(m.key)+')"><div class="theme-opt-ico">'+m.icon+'</div><div><div class="theme-opt-label">'+m.label+'</div><div class="theme-opt-desc">'+m.desc+'</div></div><div class="theme-opt-check">✓</div></div>';
      }).join('')+
    '</div></div>'+lockSettingsRow()+notifySettingsRow()
  );
}
/* ── WHO IS SIGNED IN ──
   The one place the portal turns a session into a person. Everything personal reads ME,
   so there is no default student: a field the data does not hold stays null and the
   page shows an empty state for it. Built by buildMe() once the tables have loaded. */
let ME=null;
function personById(id){ return (DB.people||[]).find(function(p){return p.id===id;})||null; }
function isMe(accountId){ return !!ME&&!!accountId&&accountId===ME.id; }
/* "Name Surname" → "Name S.", the form listings are signed with */
function shortName(name){
  const w=String(name||'').trim().split(/\s+/);
  return w.length>1?w[0]+' '+w[w.length-1].charAt(0)+'.':w[0];
}
/* Friendship is mutual, but only one side has to have it recorded. */
function friendIdsOf(id){
  const ids=[];
  (DB.profiles||[]).forEach(function(p){
    if(p.account_id===id) (p.friend_ids||[]).forEach(function(f){ if(ids.indexOf(f)===-1) ids.push(f); });
    else if((p.friend_ids||[]).indexOf(id)!==-1&&ids.indexOf(p.account_id)===-1) ids.push(p.account_id);
  });
  return ids;
}
function buildMe(){
  const a=findSessionAccount();
  if(!a) return null;
  const person=personById(a.id)||{};
  const profile=(DB.profiles||[]).find(function(p){return p.account_id===a.id;})||{};
  const card=cardOf(a.id)||{};
  const hats=orgHatsFor(a.id);
  const clubIds=(profile.club_ids||[]).slice();
  /* what you chose yourself comes before the loaded profile: 1 joined, 0 left */
  Object.keys(SHARED.mine.club||{}).forEach(function(c){
    const at=clubIds.indexOf(c);
    if(SHARED.mine.club[c]&&at===-1) clubIds.push(c);
    if(!SHARED.mine.club[c]&&at!==-1) clubIds.splice(at,1);
  });
  hats.forEach(function(h){
    if((DB.clubs||[]).some(function(c){return c.id===h.org_id;})&&clubIds.indexOf(h.org_id)===-1) clubIds.push(h.org_id);
  });
  /* people carries MM-DD; the year is only known where a profile gives it */
  const md=DB.birthday?DB.birthday.md:person.birthday;   /* the server has what you typed yourself */
  const birthday=md?((profile.birth_year||'')+'-'+md):'';
  return {id:a.id,name:a.name,initials:a.initials,email:person.email||null,
    group:person.group_code||null,role:person.role||null,
    headline:card.headline||profile.headline||person.role||null,bio:card.bio||profile.bio||null,birthday:birthday,
    profile:profile,hats:hats,clubIds:clubIds,friendIds:DB.friendship?DB.friendship.friends:friendIdsOf(a.id)};
}
/* A button pressed with something required still empty: point at the field, never do nothing. */
function missing(id){
  const el=document.getElementById(id);
  if(el.value.trim()) return false;
  el.setAttribute('aria-invalid','true');
  el.addEventListener('input',function(){el.removeAttribute('aria-invalid');},{once:true});
  el.focus();
  return true;
}
/* ── CLUBS & SOCIETIES ── */
function openProposeClubModal(){
  openModal('Propose a new club',
    '<div class="form-row"><label class="form-label">Club name</label><input class="form-input" id="propName" type="text" placeholder="e.g. Chess Club"></div>'+
    '<div class="form-row"><label class="form-label">Category</label><select class="form-select" id="propCategory"><option>Academic</option><option>Sports</option><option>Arts &amp; Media</option><option>Others</option></select></div>'+
    '<div class="form-row"><label class="form-label">Why should BMU have this club?</label><textarea class="form-textarea" id="propDesc" placeholder="Tell the clubs coordinator about your idea…"></textarea></div>'+
    '<div class="pg-action" onclick="submitClubProposal()">Submit proposal</div>'
  );
}
async function submitClubProposal(){
  const name=document.getElementById('propName').value.trim();
  if(missing('propName')) return;
  const ok=await shareOr({do:'post',kind:'proposal',doc:{name:name,category:document.getElementById('propCategory').value,reason:document.getElementById('propDesc').value}});
  if(!ok) return;
  closeModal();
  addNotification('🗳️','Your proposal for "'+name+'" club was sent to the clubs coordinator',function(){showPage('clubs')});
}
/* what you have proposed, and what the coordinator said */
function renderMyProposals(){
  document.getElementById('myProposals').innerHTML=myPosts('proposal').map(function(p){ return mineRow(p,'Your proposal for a new club'); }).join('');
}
/* Something you sent to an office, with its answer. Until there is one, you can take it back. */
function mineRow(p,about){
  const v=KIND_VIEW[p.kind](p.doc);
  return '<div class="lf-item"><div class="lf-thumb">'+escapeHtml(v.icon)+'</div><div class="lf-body"><div class="lf-hd"><div class="lf-title">'+escapeHtml(v.title)+'</div>'+
    answerPill(p.status)+'</div><div class="lf-meta">'+escapeHtml(about+' · sent '+sharedDay(p.at))+(p.status?' · Answered by '+escapeHtml(sharedName(p.by)):'')+'</div>'+
    (p.note?'<div class="lf-desc">“'+escapeHtml(p.note)+'”</div>':'')+
    '<div class="lf-foot"><div class="lf-poster"></div>'+takeBack(p)+'</div></div></div>';
}
/* Before the answer you take it back, something promised to you is cancelled, and the rest is only cleared away. */
function takeBackWord(p){ return !p.status?'Take back':p.status==='Confirmed'?'Cancel it':'Remove'; }
function takeBack(p){ return '<button class="msg-link danger" onclick="event.stopPropagation();removeMine('+jsArg(p.id)+')">'+takeBackWord(p)+'</button>'; }
function removeMine(id){
  const p=sharedPost(id);
  if(!p) return;
  const word=takeBackWord(p);
  confirmChat(word==='Cancel it'?'Cancel this? It was confirmed for you, and the office will be told.':word+'? It will be removed for everyone.',
    word,function(){ shareOr({do:'remove',id:id}); });
}
/* Asks an office for something. The office confirms or declines it in its console. */
function sendRequest(desk,what,item,title,detail){
  return shareOr({do:'post',kind:'request',desk:desk,doc:{what:what,item:item,title:title,detail:detail}});
}

/* ── PROFILE ── */
function openEditProfileModal(){
  openModal('Edit profile',
    '<div class="form-row"><label class="form-label" for="editName">Name</label><input class="form-input" id="editName" type="text" value="'+escapeHtml(ME.name)+'" disabled></div>'+
    '<div class="form-row"><label class="form-label" for="editRole">Role / Programme</label><input class="form-input" id="editRole" type="text" maxlength="100" value="'+escapeHtml(ME.headline)+'"></div>'+
    '<div class="form-row"><label class="form-label" for="editBio">Bio</label><textarea class="form-textarea" id="editBio" maxlength="500" placeholder="A line or two about you">'+escapeHtml(ME.bio)+'</textarea></div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Everyone who can sign in sees your photo, cover, role and bio.</div>'+
    birthdayFields()+
    '<div class="login-error" id="editErr"></div><button class="pg-action" onclick="saveProfileEdit()">Save changes</button>'
  );
}
async function saveProfileEdit(){
  const headline=document.getElementById('editRole').value.trim(), bio=document.getElementById('editBio').value.trim();
  const problem=await saveBirthday()||await saveCard({headline:headline===ME.role?'':headline,bio:bio});
  if(problem){ const err=document.getElementById('editErr'); err.textContent=problem; err.classList.add('show'); return; }
  renderProfile();
  closeModal();
}
/* ── rendering the signed-in student ── */
function renderIdentity(){
  const card=cardOf(ME.id)||{};
  [document.getElementById('pAv'),document.querySelector('.lsb-av')].forEach(function(el){
    el.dataset.face=ME.id;
    el.innerHTML=facePhoto(ME.id)+escapeHtml(ME.initials);
  });
  document.getElementById('pAvRemoveBtn').style.display=card.photo?'flex':'none';
  paintCover(document.getElementById('pCover'),card.cover);
  document.querySelector('.lsb-uname').textContent=ME.name;
  document.querySelector('.lsb-role').textContent=ME.role||ME.id;
}
function birthdayLabel(value){
  const m=/^(\d{4})?-(\d{2})-(\d{2})$/.exec(value||'');
  return m?MONTH_NAMES[+m[2]-1]+' '+(+m[3])+(m[1]?', '+m[1]:''):null;
}
function profileEmpty(text){ return '<div class="cv-pv-empty p-empty">'+escapeHtml(text)+'</div>'; }
function renderProfile(){
  const p=ME.profile;
  const badge=document.getElementById('pCoverBadge');
  badge.textContent=p.badge||'';
  badge.style.display=p.badge?'':'none';
  document.querySelector('.p-name').textContent=ME.name;
  document.querySelector('.p-role').textContent=ME.headline||'BMU ID '+ME.id;
  const bio=document.querySelector('.p-bio');
  bio.textContent=ME.bio||'No bio yet. Use Edit profile to add one.';
  bio.classList.toggle('is-empty',!ME.bio);

  /* positions come from your membership rows, so they are right for everyone */
  const hats=ME.hats.map(function(h){
    const o=(DB.orgs||[]).find(function(x){return x.id===h.org_id;})||{};
    return {emoji:o.emoji||'',org:o.name||h.org_id,position:h.position};
  });
  document.getElementById('pPills').innerHTML=(p.pills||[]).concat(hats.map(function(h){
    return {cls:'p-navy',text:(h.emoji+' '+h.org+' · '+h.position).trim()};
  })).map(function(x){ return '<span class="pill '+escapeHtml(x.cls)+'">'+escapeHtml(x.text)+'</span>'; }).join('');

  const posts=(DB.profile_posts||[]).filter(function(x){return x.account_id===ME.id;});
  const friends=ME.friendIds.map(personById).filter(Boolean);
  const stats=p.stats||{posts:posts.length,connections:friends.length,clubs:ME.clubIds.length,
    groups:myConversations.filter(function(c){return c.category==='academic';}).length};
  document.getElementById('pStatPosts').textContent=stats.posts;
  document.getElementById('pStatConnections').textContent=stats.connections;
  document.getElementById('pStatGroups').textContent=stats.groups;
  document.getElementById('pStatClubs').textContent=stats.clubs;

  document.getElementById('ptab-posts').innerHTML=posts.map(function(x){
    return '<div class="post"><div class="post-hd"><div class="post-av"'+faceAttr(ME.id)+' style="'+avatarStyle(null)+'">'+facePhoto(ME.id)+escapeHtml(ME.initials)+'</div>'+
      '<div class="post-by"><div class="post-name">'+escapeHtml(ME.name)+'</div><div class="post-when">'+escapeHtml(x.meta_label)+'</div></div></div>'+
      '<div class="post-body">'+escapeHtml(x.text)+'</div>'+
      '<div class="post-stats"><div class="ps-l"><div class="lhrt"><div class="lh" style="background:'+escapeHtml(x.reaction_color)+'">'+escapeHtml(x.reaction_emoji)+'</div></div>'+x.reactions+' reactions</div>'+
      '<div class="ps-c">'+x.comments+' comments</div></div></div>';
  }).join('')||profileEmpty('No posts yet.');

  document.getElementById('aboutTitle').textContent='About '+ME.name.split(' ')[0];
  const rows=[['Programme',p.programme],['Faculty',p.faculty],['Group',ME.group],['Year',p.year_label],
    ['Student email',ME.email],['Phone',p.phone],['Joined BMU',p.joined_label],['Birthday',birthdayLabel(ME.birthday)]];
  const position=[p.position].concat(hats.map(function(h){return h.position+', '+h.org;})).filter(Boolean).join(' · ');
  if(position) rows.push(['Position',position]);
  if(p.status) rows.push(['Status',p.status]);
  document.getElementById('aboutRows').innerHTML=rows.map(function(r){
    return '<div class="about-row"><div class="al">'+r[0]+'</div><div class="ar'+(r[1]?'':' is-empty')+'">'+escapeHtml(r[1]||'Not added yet')+'</div></div>';
  }).join('');

  renderFriendsTab();
}
function keepOnly(selector,mine,emptyId){
  let shown=0;
  document.querySelectorAll(selector).forEach(function(el){
    const on=mine(el); el.style.display=on?'':'none'; if(on) shown++;
  });
  if(emptyId) document.getElementById(emptyId).style.display=shown?'none':'';
}
/* ── class timetable ──
   BMU publishes it on EduPage; the server reads it there and sends one group's week. */
const TT_DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const TT_COLORS=['var(--navy-ink)','#7C3AED','#16A34A','#0EA5E9','#F97316','#DB2777'];
const TT_FRESH=15*60000;
let ttGroup=null, ttAsked=0, ttTurn=0, myClasses=[];
function noClassesOn(iso){
  return ((DB.config||{}).no_classes||[]).find(function(b){return iso>=b.from&&iso<=b.to;})||null;
}
/* asks again when the calendar is opened and the last answer is a quarter of an hour old */
async function loadTimetable(again){
  if(!again&&Date.now()-ttAsked<TT_FRESH) return;
  ttAsked=Date.now();
  if(ttGroup===null) ttGroup=ME.group||'';
  const group=ttGroup, turn=++ttTurn;
  let r=null;
  if(SERVER) try{ r=await serverPost('timetable',{token:readToken(),group:group}); }catch(e){}
  if(turn!==ttTurn) return;   /* another group was picked meanwhile */
  if(!r||!r.classes||!r.at){ ttAsked=0; r=null; }
  renderTimetable(r);
  if(group===(ME.group||'')){ myClasses=r?r.classes:[]; renderWeekAhead(); renderMainCalendar(); }
}
function pickTimetableGroup(group){ ttGroup=group; loadTimetable(true); }
function classDetail(c){
  return [c.kind,c.room,c.teacher,c.part?'only '+c.part:'',c.weeks].filter(Boolean).join(' · ');
}
function renderTimetable(r){
  const url=((DB.config||{}).timetable_url)||'';
  const link=url?' <a class="card-link" href="'+escapeHtml(url)+'" target="_blank" rel="noopener">Open BMU\'s timetable</a>':'';
  const info=document.getElementById('ttInfo'), empty=document.getElementById('ttEmpty');
  const week=document.getElementById('ttWeek'), note=document.getElementById('ttNote');
  const classes=r?r.classes:[];
  document.getElementById('ttPick').style.display=r?'':'none';
  if(r){
    const at=new Date(r.at+5*36e5).toISOString();   /* Tashkent */
    info.innerHTML='From BMU\'s timetable, checked '+(at.slice(0,10)===isoDate(appToday())?'today':Number(at.slice(8,10))+' '+MONTH_ABBR[at.slice(5,7)-1])+' at '+at.slice(11,16)+'.'+link;
    const known=r.groups.indexOf(ttGroup)!==-1;
    document.getElementById('ttGroup').innerHTML=(known?'':'<option value="" selected>Choose</option>')+r.groups.map(function(g){
      return '<option value="'+escapeHtml(g)+'"'+(g===ttGroup?' selected':'')+'>'+escapeHtml(g)+'</option>';
    }).join('');
  } else info.innerHTML='';
  empty.style.display=classes.length?'none':'';
  empty.innerHTML=!r?'The timetable can\'t be loaded right now.'+link
    :ttGroup?'BMU\'s timetable has no classes for '+escapeHtml(ttGroup)+'. Choose another group above.':'Your account has no group yet. Choose one above.';
  const off=noClassesOn(isoDate(appToday()));
  note.style.display=off&&classes.length?'':'none';
  if(off){
    const back=dateOf(off.to); back.setDate(back.getDate()+1);
    note.textContent='No classes until '+back.getDate()+' '+MONTH_NAMES[back.getMonth()]+' '+back.getFullYear()+': '+off.label+'. The week below is the one BMU has published now, and it changes here when BMU changes it.';
  }
  week.style.display=classes.length?'':'none';
  const today=(appToday().getDay()+6)%7, last=classes.reduce(function(m,c){return Math.max(m,c.day);},4), color={};
  classes.forEach(function(c){ if(!color[c.code]) color[c.code]=TT_COLORS[Object.keys(color).length%TT_COLORS.length]; });
  week.innerHTML=TT_DAYS.slice(0,last+1).map(function(name,i){
    const now=i===today&&!off;
    return '<div class="tt-day'+(now?' today':'')+'"><div class="tt-day-hd">'+name+(now?' <span class="tt-today-badge">Today</span>':'')+'</div>'+
      classes.filter(function(c){return c.day===i;}).map(function(c){
        return '<div class="tt-class" style="border-left-color:'+color[c.code]+'"><div class="tt-time">'+escapeHtml(c.start)+' – '+escapeHtml(c.end)+'</div>'+
          '<div class="tt-course">'+escapeHtml(c.name||c.code)+'</div><div class="tt-meta">'+escapeHtml([c.code,classDetail(c)].filter(Boolean).join(' · '))+'</div></div>';
      }).join('')+'</div>';
  }).join('');
}
/* Your own classes for the next seven days, among the events. No further, because BMU's
   timetable says how a week looks and not until when. */
function renderWeekAhead(){
  document.querySelectorAll('#calEvents .ev-row[data-class]').forEach(function(r){r.remove();});
  for(let i=0;i<7;i++){
    const d=appToday(); d.setDate(d.getDate()+i);
    if(noClassesOn(isoDate(d))) continue;
    myClasses.filter(function(c){return c.day===(d.getDay()+6)%7;}).forEach(function(c){
      const row=calRow(d,c.name||c.code,c.start+' – '+c.end+' · '+classDetail(c),'var(--navy-ink)','academic');
      row.dataset.class='1';
      row.onclick=function(){switchCalMode('classes');};
    });
  }
}
/* a club's own picture, or a coloured tile with an emoji while there is none */
function clubTile(c){
  return '<div class="club-cover" style="background:'+escapeHtml(c.logo_url?'none':c.gradient)+'">'+
    (c.logo_url?'<img src="'+escapeHtml(c.logo_url)+'" alt="" loading="lazy">':escapeHtml(c.emoji))+'</div>';
}
function renderMyClubMeetings(){
  const mine=(DB.clubs||[]).filter(function(c){return c.schedule&&ME.clubIds.indexOf(c.id)!==-1;});
  document.getElementById('calClubs').innerHTML=mine.map(function(c){
    return '<div class="club-card" onclick="openClub('+jsArg(c.id)+')">'+
      clubTile(c)+
      '<div class="club-body"><div class="club-name">'+escapeHtml(c.name)+'</div>'+
      '<div class="tt-class" style="border-left-color:var(--navy-ink);margin-left:0;margin-right:0"><div class="tt-time">'+escapeHtml(c.schedule)+'</div>'+
      '<div class="tt-meta">'+escapeHtml(c.location||'Place not announced yet')+'</div></div></div></div>';
  }).join('');
  document.getElementById('calClubsEmpty').style.display=mine.length?'none':'';
}
/* The personal corners of other pages: forms that know you, and blocks that belong to
   one group, club or circle of friends and mean nothing to anyone outside it. */
function renderPersonalBlocks(){
  const p=ME.profile;
  document.getElementById('lfContact').value=ME.email||'';
  document.getElementById('cvName').value=ME.name;
  document.getElementById('cvEmail').value=ME.email||'';
  document.getElementById('cvPhone').value=p.phone||'';
  document.getElementById('cvEducation').innerHTML=p.programme
    ? '🎓 '+escapeHtml(p.programme)+' — British Management University'+(p.study_years?', '+escapeHtml(p.study_years):'')+
      ' <span style="color:var(--t3)">(auto-filled from your profile)</span>'
    : '<span style="color:var(--t3)">Your programme hasn\'t been added to your profile yet.</span>';
  document.getElementById('cvPvEdu').innerHTML='<div class="cv-pv-exp"><div class="cv-pv-exp-title">'+escapeHtml(p.programme||'British Management University')+'</div>'+
    (p.programme?'<div class="cv-pv-exp-meta">British Management University'+(p.study_years?' · '+escapeHtml(p.study_years):'')+'</div>':'')+'</div>';

  keepOnly('[data-group]',function(el){return el.dataset.group===ME.group;});
  renderMyClubMeetings();
}
/* ── profile picture ── */
function handleAvatarUpload(e){
  const file=e.target.files[0];
  e.target.value='';
  if(file) savePicture('photo',file,320,320);
}
function removeAvatarPhoto(){ savePicture('photo',null); }
/* ── banner (cover) customization ── */
let BANNER_PRESETS=[];
function openBannerModal(){
  openModal('Change banner',
    '<div class="form-row"><label class="form-label">Preset colours</label><div class="cust-color-row">'+
      BANNER_PRESETS.map(function(g){return '<div class="cust-color-swatch" style="width:48px;height:32px;border-radius:8px;background:'+escapeHtml(g)+'" onclick="applyBannerPreset('+jsArg(g)+')"></div>';}).join('')+
    '</div></div>'+
    '<div class="form-row"><label class="form-label">Or upload a custom image</label><input class="form-input" type="file" accept="image/*" onchange="handleBannerUpload(event)"></div>'
  );
}
async function applyBannerPreset(gradient){
  closeModal();
  const problem=await saveCard({cover:gradient});
  if(problem) addNotification('⚠️',problem,function(){});
}
function handleBannerUpload(e){
  const file=e.target.files[0];
  closeModal();
  if(file) savePicture('cover',file,1200,400);
}
/* ── CALENDAR: ADD EVENT ── */
function openAddEventModal(){
  openModal('Add an event',
    '<div class="form-row"><label class="form-label">Event title</label><input class="form-input" id="evTitle" type="text" placeholder="e.g. Study group meetup"></div>'+
    '<div class="form-2col"><div class="form-row"><label class="form-label">Date</label><input class="form-input" id="evDate" type="date" value="'+isoDate(appToday())+'"></div><div class="form-row"><label class="form-label">Time</label><input class="form-input" id="evTime" type="time" value="12:00"></div></div>'+
    '<div class="form-row"><label class="form-label">Location</label><input class="form-input" id="evLoc" type="text" placeholder="e.g. Library 3rd floor"></div>'+
    '<div class="pg-action" onclick="submitNewEvent()">Add to calendar</div>'
  );
}
async function submitNewEvent(){
  const val=function(id){ return document.getElementById(id).value.trim(); }, title=val('evTitle');
  if(missing('evTitle')||missing('evDate')) return;
  if(!await shareOr({do:'post',kind:'event',doc:{title:title,date:val('evDate'),time:val('evTime'),place:val('evLoc')}})) return;
  closeModal();
  addNotification('🗓️','Your event "'+title+'" was added to the Calendar',function(){showPage('calendar')});
}
/* What this student added, booked or signed up for. It is saved, so every device shows it. */
function renderMyCalendar(){
  myPosts('event').forEach(function(p){
    const d=p.doc, when=[d.time,d.place].filter(Boolean).join(' · ');
    calRow(dateOf(d.date),d.title,when,'#7C3AED','academic').onclick=function(){
      openModal(d.title,'<div class="td-bio">'+escapeHtml([sharedDay(d.date+'T12:00'),when].filter(Boolean).join(' · '))+'</div>'+
        '<button class="pg-action-outline" style="margin-top:var(--sp-1h)" onclick="closeModal();removeMine('+jsArg(p.id)+')">Delete event</button>');
    };
  });
  myRequests('booking').filter(function(p){return p.status!=='Declined';}).forEach(function(p){
    const at=bookingOf(p);
    if(at) calRow(dateOf(at.date),at.name+' · '+at.time,at.venue+(p.status?'':' · waiting for the sports hall'),at.color,'social').style.cursor='default';
  });
  myRequests('ticket').filter(function(p){return p.status!=='Declined';}).forEach(function(p){
    const t=(DB.su_tickets||[]).find(function(x){return x.id===p.doc.item;});
    if(t) calRow(dateOf(t.date),t.title,t.when_label,'#25356F','social').style.cursor='default';
  });
  (DB.revision_sessions||[]).filter(function(x){return myMark('seat',x.id);}).forEach(function(x){
    calRow(dateOf(x.date),x.title,x.time_label+' · '+x.location,x.color,'academic').style.cursor='default';
  });
}

/* ── MARKETPLACE ── */
function openMktDetail(id){
  const p=sharedPost(id);
  if(!p) return;
  openModal(p.doc.title,
    '<div style="font-size:48px;text-align:center;margin-bottom:var(--sp-1h)">'+(MKT_ICONS[p.doc.category]||'📦')+'</div>'+
    '<div class="plan-price" style="text-align:left">'+escapeHtml(p.doc.price)+'</div>'+
    (p.doc.description?'<div class="td-bio" style="margin-top:var(--sp-1)">'+escapeHtml(p.doc.description)+'</div>':'')+
    '<div class="td-bio" style="margin-top:var(--sp-1)">'+escapeHtml([p.doc.condition&&'Condition: '+p.doc.condition,'Seller: '+sharedName(p.owner),'Posted '+sharedDay(p.at)].filter(Boolean).join(' · '))+'</div>'+
    (isMe(p.owner)
      ?'<button class="pg-action-outline" style="margin-top:var(--sp-1h)" onclick="closeModal();removeMine('+jsArg(id)+')">Sold, or no longer for sale</button>'
      :'<div class="pg-action" style="margin-top:var(--sp-1h)" onclick="closeModal();openDirectChat('+jsArg(p.owner)+')">Message seller</div>'));
}
function openPostListingModal(){
  openModal('Post a listing',
    '<div class="form-row"><label class="form-label">Item title</label><input class="form-input" id="lstTitle" type="text" placeholder="e.g. Casio Scientific Calculator"></div>'+
    '<div class="form-2col"><div class="form-row"><label class="form-label">Price</label><input class="form-input" id="lstPrice" type="text" placeholder="e.g. 80,000"></div><div class="form-row"><label class="form-label">Condition</label><select class="form-select" id="lstCond"><option>Like new</option><option>Excellent</option><option>Good condition</option><option>Minor wear</option></select></div></div>'+
    '<div class="form-row"><label class="form-label">Category</label><select class="form-select" id="lstCat"><option value="textbooks">Textbooks</option><option value="electronics">Electronics</option><option value="clothing">Clothing</option><option value="housing">Housing</option><option value="services">Services</option><option value="other">Other</option></select></div>'+
    '<div class="form-row"><label class="form-label">Description</label><textarea class="form-textarea" id="lstDesc" maxlength="500" placeholder="Anything a buyer should know…"></textarea></div>'+
    '<div class="pg-action" onclick="submitListing()">Post listing</div>'
  );
}
async function submitListing(){
  const val=function(id){ return document.getElementById(id).value.trim(); }, title=val('lstTitle');
  let price=val('lstPrice');
  if(missing('lstTitle')||missing('lstPrice')) return;
  if(/^[\d\s,.]+$/.test(price)) price+=" so'm";
  if(!await shareOr({do:'post',kind:'listing',doc:{title:title,price:price,condition:val('lstCond'),category:val('lstCat'),description:val('lstDesc')}})) return;
  closeModal();
  addNotification('🛒','Your listing "'+title+'" is live on the Marketplace',function(){showPage('marketplace')});
}

/* ── MEDIA ── */
function openMedDetail(el){
  const m=mediaItems().find(function(x){return x.id===el.dataset.id;});
  if(!m||!m.file) return;
  openModal(m.album||'Photo','<img class="med-photo" alt="'+escapeHtml(m.caption||'Photo')+'">'+
    '<div class="td-bio">'+(m.caption?escapeHtml(m.caption)+' · ':'')+'Photo: '+escapeHtml(m.uploader_name)+'</div>'+
    (m.is_mine?'<div class="lf-foot">'+answerPill(m.answer,'Waiting for Media Club')+'<button class="msg-link danger" onclick="closeModal();removeMine('+jsArg(m.id)+')">Delete photo</button></div>':''));
  showMediaFile(document.querySelector('#modalBody .med-photo'),m.file);
}
/* the archive the Media Club loaded, and what students uploaded */
function mediaItems(){
  return sharedPosts('media').filter(function(p){return p.status==='Approved'||(isMe(p.owner)&&p.status!=='Declined');}).map(function(p){
    const by=personById(p.owner)||{};
    return {id:p.id,file:p.id,media_type:'photo',album:p.doc.album,caption:p.doc.caption,width:+p.doc.width,height:+p.doc.height,
      is_mine:isMe(p.owner),answer:p.status,uploader_name:sharedName(p.owner),uploader_initials:by.initials||'',uploader_color:'var(--navy)'};
  }).concat(DB.media_items||[]);
}
function openMediaUploadModal(){
  const albums=mediaItems().map(function(m){return m.album;}).filter(function(n,i,all){return n&&all.indexOf(n)===i;});
  openModal('Upload a photo',
    '<div class="form-row"><label class="form-label">Photo</label><input class="form-input" id="medFile" type="file" accept="image/*"></div>'+
    '<div class="form-row"><label class="form-label">Caption (optional)</label><input class="form-input" id="medCaption" type="text" maxlength="200" placeholder="Say something about this photo…"></div>'+
    '<div class="form-row"><label class="form-label">Album (optional)</label><input class="form-input" id="medAlbum" type="text" maxlength="60" list="medAlbums" placeholder="Choose one, or name a new one"><datalist id="medAlbums">'+albums.map(function(a){return '<option value="'+escapeHtml(a)+'">';}).join('')+'</datalist></div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Media Club looks at each photo first. After that, everyone who is signed in can see it.</div>'+
    '<button class="pg-action" id="medSend" onclick="submitMediaUpload()">Send to Media Club</button>');
}
async function submitMediaUpload(){
  const box=document.getElementById('medFile'), file=box.files[0], btn=document.getElementById('medSend');
  if(missing('medFile')) return;
  let pic=null;
  btn.disabled=true;
  try{ pic=await shrinkWhole(file,1600); }catch(e){}
  if(!pic){ btn.disabled=false; return showProblem('This browser cannot open that picture. Try a JPG or PNG.'); }
  const ok=await shareOr({do:'post',kind:'media',picture:pic.data,doc:{caption:document.getElementById('medCaption').value,album:document.getElementById('medAlbum').value,width:pic.w,height:pic.h}});
  btn.disabled=false;
  if(!ok) return;
  closeModal();
  addNotification('📸','Your photo was sent to Media Club. It appears for everyone once they approve it.',function(){showPage('media')});
}
/* The albums are the ones the photos name. Choosing one shows only its photos; choosing it again shows all. */
let mediaAlbum=null;
function renderMediaAlbums(){
  const box=document.getElementById('mediaAlbums');
  if(!box) return;
  const items=mediaItems().filter(function(m){return m.album;});
  const names=items.map(function(m){return m.album;}).filter(function(n,i,all){return all.indexOf(n)===i;});
  box.innerHTML=names.map(function(n){
    const of=items.filter(function(m){return m.album===n;});
    return '<button type="button" class="med-album" data-album="'+escapeHtml(n)+'" aria-pressed="false" onclick="filterMediaAlbum(this)">'+
      '<img alt="" data-file="'+escapeHtml(of[0].file||'')+'"><span><b>'+escapeHtml(n)+'</b><small>'+of.length+(of.length===1?' photo':' photos')+'</small></span></button>';
  }).join('')||'<div class="td-bio">No albums yet.</div>';
}
function filterMediaAlbum(btn){
  mediaAlbum=mediaAlbum===btn.dataset.album?null:btn.dataset.album;
  document.querySelectorAll('#mediaAlbums .med-album').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.album===mediaAlbum));});
  applyMediaFilter();
}
function showMediaFile(img,id){
  mediaFileUrl(id).then(function(u){ img.src=u; }).catch(function(){ img.alt='This photo is not available right now.'; });
}
/* only when the page is opened: most visits never look at it */
function loadMediaFiles(){
  document.querySelectorAll('#page-media img[data-file]:not([src])').forEach(function(img){
    if(img.dataset.file) showMediaFile(img,img.dataset.file);
  });
}

/* ── JOURNAL ── */
/* ── Journal articles ──
   Issues, campus news, lifestyle and studies all render as the SAME card
   (.st-card, the house component used across Study & Revise) in one grid, so
   the feed keeps one shape and one column rhythm end to end. */
const ART_PILL={issues:'art-news',news:'art-news',lifestyle:'art-life',studies:'art-study'};
function renderArticles(){
  const box=document.getElementById('articlesList');
  if(!box) return;
  box.innerHTML=(DB.journal_articles||[]).map(function(a){
    const pill='<span class="art-pill '+(ART_PILL[a.category]||'art-news')+'">'+escapeHtml(a.label||'')+'</span>';
    const sub=a.authors?escapeHtml(a.authors):escapeHtml(a.meta||'');
    return '<div class="st-card art-item clickable" data-cat="'+escapeHtml(a.category)+'" onclick="openArticle('+jsArg(a.id)+')">'+
      '<div class="st-top"><div class="st-ico" style="background:'+escapeHtml(a.color)+'">'+escapeHtml(a.emoji)+'</div>'+
      '<div><div class="st-course">'+pill+'</div>'+
      '<div class="st-title">'+escapeHtml(a.title)+'</div></div></div>'+
      '<div class="st-desc">'+escapeHtml(a.excerpt||'')+'</div>'+
      '<div class="st-foot"><span class="st-meta">'+sub+'</span>'+
      '<span class="card-link">Read →</span></div></div>';
  }).join('');
  applyArtFilter();
}
function openArticle(id){
  const a=(DB.journal_articles||[]).find(function(x){return x.id===id;});
  if(!a) return;
  if(a.link_page){ showPage(a.link_page); return; }   /* a few rows navigate instead */
  let body='<div class="pg-sub" style="margin:0 0 var(--sp-1h)">'+escapeHtml(a.authors||a.meta||'')+'</div>'+
           '<div class="td-bio" style="white-space:pre-line">'+escapeHtml(a.body||a.excerpt||'')+'</div>';
  /* studies keep their rating + feedback widget — moved into the reader so the
     card itself can stay identical to every other card */
  if(a.category==='studies'){
    body+='<div class="study-foot" style="margin-top:var(--sp-1h)">'+
      '<div class="study-fb"><div class="star-row" data-item="'+escapeHtml(a.id)+'">'+
      [1,2,3,4,5].map(function(n){
        return '<svg class="star'+(n<=myMark('rating',a.id)?' on':'')+'" aria-label="'+n+' of 5" onclick="rateStudy(this,'+n+')" viewBox="0 0 24 24"><polygon points="12 2 15 9 22 9.5 17 14.5 18.5 22 12 18 5.5 22 7 14.5 2 9.5 9 9 12 2"/></svg>';
      }).join('')+
      '</div><div class="fb-count" id="ratingCount">'+escapeHtml(ratingText(a.id))+'</div></div>'+
      '<div class="pg-action-outline" onclick="toggleFeedback(this)">Leave feedback</div></div>'+
      '<div class="fb-box"><textarea class="fb-input" placeholder="Share your thoughts on this study…"></textarea>'+
      '<div class="pg-action fb-submit" onclick="submitFeedback(this,'+jsArg(a.id)+','+jsArg(a.title)+')">Submit feedback</div></div>';
  }
  openModal(a.title, body);
}
/* ── Magazine reader (Journal → Newspaper). Deliberately self-contained: one
   source config + an isolated overlay, so it can be swapped for a native
   journal publisher/reader later without touching the rest of the Journal. */
const MAGAZINE_ISSUES={
  'issue-01':{
    title:'BMU Magazine — Issue 1',
    pdf:'storage/newspaper/bmu-magazine-issue-01.pdf',
    cover:'storage/newspaper/bmu-magazine-issue-01-cover.jpg',
    pages:24
  }
};
function openMagazineReader(id){
  const iss=MAGAZINE_ISSUES[id]; if(!iss) return;
  document.getElementById('magReaderTitle').textContent=iss.title;
  const tab=document.getElementById('magReaderTab'); if(tab) tab.href=iss.pdf;
  document.getElementById('magReaderFrame').src=iss.pdf+'#view=FitH';
  document.getElementById('magReader').classList.add('open');
  document.body.style.overflow='hidden';
}
function closeMagazineReader(){
  const r=document.getElementById('magReader'); if(!r) return;
  r.classList.remove('open');
  document.getElementById('magReaderFrame').src='about:blank';  /* release the ~27MB PDF when closed */
  document.body.style.overflow='';
}

function toggleLsb(){
  const lsb=document.querySelector('.lsb');
  const collapsed=lsb.classList.toggle('collapsed');
  // Swap icon: hamburger <-> arrow-right
  document.getElementById('lsbIcon').innerHTML=collapsed
    ?'<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>'
    :'<polyline points="9 18 15 12 9 6"/>';
  syncMobileBackdrop();
}
/* ── sidebar lists ── every list starts open; the ones a person closes stay closed in this browser */
const NAV_GROUPS_KEY='bmuNavClosed';
function setNavGroup(btn,open){
  btn.setAttribute('aria-expanded',String(open));
  document.getElementById(btn.getAttribute('aria-controls')).hidden=!open;
}
function toggleNavGroup(btn){
  setNavGroup(btn,btn.getAttribute('aria-expanded')!=='true');
  const closed=Array.from(document.querySelectorAll('.nlbl[aria-expanded="false"]')).map(function(b){return b.dataset.nav;});
  try{ localStorage.setItem(NAV_GROUPS_KEY,JSON.stringify(closed)); }catch(e){}
}
(function(){
  let closed=[];
  try{ closed=JSON.parse(localStorage.getItem(NAV_GROUPS_KEY)||'[]'); }catch(e){}
  if(!Array.isArray(closed)) return;
  document.querySelectorAll('.nlbl').forEach(function(b){ if(closed.indexOf(b.dataset.nav)!==-1) setNavGroup(b,false); });
})();
function toggleRsb(){
  const rsb=document.getElementById('rightSidebar');
  const collapsed=rsb.classList.toggle('collapsed');
  const nav=document.getElementById('notifNav');
  if(nav) nav.classList.toggle('active',!collapsed);   /* highlight nav while panel is open */
  syncMobileBackdrop();
}
/* ── mobile off-canvas drawers ── */
function syncMobileBackdrop(){
  const lsbOpen=!document.querySelector('.lsb').classList.contains('collapsed');
  const rsbOpen=!document.getElementById('rightSidebar').classList.contains('collapsed');
  document.getElementById('mobileBackdrop').classList.toggle('show',lsbOpen||rsbOpen);
}
function closeMobileDrawers(){
  const lsb=document.querySelector('.lsb');
  if(!lsb.classList.contains('collapsed')) toggleLsb();
  const rsb=document.getElementById('rightSidebar');
  if(!rsb.classList.contains('collapsed')) toggleRsb();
}
/* swipe-right-to-go-back on the chat pane, mirroring the back button —
   only acts while the mobile single-pane chat view is actually open */
function initChatSwipeBack(){
  const cw=document.querySelector('.groups-layout .chat-win');
  if(!cw) return;
  let startX=null,startY=null;
  cw.addEventListener('touchstart',function(e){
    if(e.touches.length!==1) return;
    startX=e.touches[0].clientX;
    startY=e.touches[0].clientY;
  },{passive:true});
  cw.addEventListener('touchend',function(e){
    if(startX===null) return;
    const dx=e.changedTouches[0].clientX-startX;
    const dy=e.changedTouches[0].clientY-startY;
    startX=null;
    if(dx>70&&Math.abs(dy)<60&&document.querySelector('.groups-layout').classList.contains('chat-open')){
      closeMobileChat();
    }
  },{passive:true});
}

/* ── NOTIFICATIONS (right sidebar) ── */
/* account_id null means everyone; anything else is for that student alone */
/* Two kinds stay after a reload: notes that came with the portal, and answers to what you sent.
   Whether you have read them is saved, so another device agrees. */
function renderNotifications(){
  const list=document.getElementById('notifList');
  list.querySelectorAll('[data-seen]').forEach(function(el){ el.remove(); });
  const answers=SHARED.posts.filter(function(p){return isMe(p.owner)&&p.status&&p.status!=='Cancelled'&&KIND_VIEW[p.kind];}).sort(function(a,b){return b.done-a.done;}).slice(0,20).map(function(p){
    const v=KIND_VIEW[p.kind](p.doc);
    return {id:p.id+':'+p.status+(p.note?':'+p.done:''),icon:v.icon,text:v.title+': '+p.status+(p.note?'. “'+p.note+'”':''),time_label:sharedTime(p.done),link_page:KIND_PAGE[p.kind]||REQUEST_PAGE[p.doc.what],unread:true};
  });
  answers.concat((DB.notifications||[]).filter(function(n){return !n.account_id||isMe(n.account_id);})).forEach(function(n){
    const el=document.createElement('div'), unread=n.unread&&!myMark('seen',n.id);
    el.className='notif-item'+(unread?' unread':'');
    el.dataset.seen=n.id;
    el.onclick=function(){showPage(n.link_page);};
    el.innerHTML='<div class="notif-ico">'+escapeHtml(n.icon)+'</div><div class="notif-body"><div class="notif-text">'+escapeHtml(n.text)+'</div>'+
      '<div class="notif-time">'+escapeHtml(n.time_label)+'</div></div>'+(unread?'<div class="notif-dot"></div>':'');
    list.appendChild(el);
  });
  updateNotifBadge();
}
const KIND_PAGE={lost_found:'helpdesk',feedback:'su',study_feedback:'journal',proposal:'clubs',track:'radio',revision:'study',film:'movieclub',media:'media'};
const REQUEST_PAGE={booking:'gym',plan:'gym',book:'lrc',ticket:'su',community:'volclub'};
function updateNotifBadge(){
  const count=document.querySelectorAll('#notifList .notif-item.unread').length;
  const badge=document.getElementById('notifBadge');
  if(!badge) return;
  if(count>0){badge.textContent=count;badge.style.display='flex';}
  else{badge.style.display='none';}
}
function markAllRead(){
  document.querySelectorAll('#notifList .notif-item.unread').forEach(markNotifRead);
}
function addNotification(icon,text,onClickFn){
  const list=document.getElementById('notifList');
  const div=document.createElement('div');
  div.className='notif-item unread';
  div.onclick=onClickFn;
  div.innerHTML='<div class="notif-ico">'+escapeHtml(icon)+'</div><div class="notif-body"><div class="notif-text">'+escapeHtml(text)+'</div><div class="notif-time">'+escapeHtml(sharedTime(Date.now()))+'</div></div><div class="notif-dot"></div>';
  list.prepend(div);
  updateNotifBadge();
}
function markNotifRead(item){
  if(!item.classList.contains('unread')) return;
  item.classList.remove('unread');
  if(item.dataset.seen) share({do:'mark',kind:'seen',item:item.dataset.seen,value:1});
  const dot=item.querySelector('.notif-dot');
  if(dot) dot.remove();
  updateNotifBadge();
}
document.getElementById('notifList').addEventListener('click',function(e){
  const item=e.target.closest('.notif-item');
  if(item) markNotifRead(item);
});
/* The address says which page is open (app.html#clubs, app.html#club/media), so Back, reload,
   bookmarks and links from the consoles all work. */
function currentRoute(){
  const el=document.querySelector('.page.active,.page-groups-wrap.active'), id=el?el.id.replace('page-',''):'';
  return id==='club'?'club/'+currentClubKey:id;
}
const NAV_PARENT={club:'clubs',movieclub:'clubs',volclub:'clubs'};
function showPage(id){
  const page=document.getElementById('page-'+id);
  if(!page) return;
  const before=currentRoute();
  document.querySelectorAll('.page,.page-groups-wrap').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nl[data-page]').forEach(n=>n.classList.remove('active'));
  const navEl=document.querySelector('.nl[data-page="'+(NAV_PARENT[id]||id)+'"]');
  if(navEl) navEl.classList.add('active');
  page.classList.add('active');
  const now=currentRoute();
  if(now!==before) document.querySelector('.main-area').scrollTop=0;
  if(location.hash!=='#'+now) history[before?'pushState':'replaceState'](null,'','#'+now);
  /* Messages opens on its list, unless Back has returned to an open chat */
  if(id==='groups'&&before!=='groups'&&!(history.state&&history.state.chat)) chatPane().classList.remove('chat-open');
  const name=id==='club'?document.getElementById('clubName'):page.querySelector('.pg-title');
  document.title=(name?name.textContent:'My Profile')+" · Students' BMU";
  markActiveChatRead();
  if(id==='media') loadMediaFiles();
  if(id==='calendar') loadTimetable();
  if(document.documentElement.clientWidth<=768) closeMobileDrawers();
}
/* Opens what the address names; false when it names nothing. */
function openRoute(route){
  const club=/^club\/(.+)$/.exec(route);
  if(club){ if(!clubsData[club[1]]) return false; openClub(club[1]); return true; }
  const chat=/^chat\/(.+)$/.exec(route);      /* from a phone notification */
  if(chat){ openChatLink(chat[1]); return true; }
  if(route==='club'||!/^[a-z]+$/.test(route)||!document.getElementById('page-'+route)) return false;
  showPage(route);
  return true;
}
window.addEventListener('popstate',function(){
  if(!ME) return;
  closeModal(); closeMagazineReader();
  if(!openRoute(location.hash.slice(1))) showAnnouncements();
});
/* The example threads from data/messages.json, keyed by conversation. messenger.js shows
   them above whatever has really been sent. */
let chatMessages={};
/* Shared by every join/apply/sign-up button (.jbtn.join <-> .jbtn.joined)
   across Clubs, Marketplace-adjacent CDC jobs, Calendar clubs mode, Club
   Detail and Volunteers Club — only the two labels differ per use. */
const MONTH_NAMES=['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTH_ABBR=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function getMonthLayout(year,month){
  let startWd=new Date(year,month,1).getDay();
  startWd=(startWd+6)%7;
  const numDays=new Date(year,month+1,0).getDate();
  const prevNumDays=new Date(year,month,0).getDate();
  return {startWd:startWd,numDays:numDays,prevNumDays:prevNumDays};
}
/* The calendar opens on the app's "today". Every event is a row in #calEvents that carries its
   own date, so the dots, the month and the chosen day all read the same rows. */
let calYear=appToday().getFullYear(), calMonth=appToday().getMonth(), calSelectedDay=null;
function dateOf(iso){ const p=iso.split('-').map(Number); return new Date(p[0],p[1]-1,p[2]); }
function notPast(iso){ return !iso||iso>=isoDate(appToday()); }
function isoDate(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function calRow(date,title,detail,color,cat){
  const row=document.createElement('div');
  row.className='ev-row'; row.dataset.date=isoDate(date); row.dataset.cat=cat||'academic';
  row.innerHTML='<div class="ev-db"><div class="ev-mo">'+MONTH_ABBR[date.getMonth()]+'</div><div class="ev-dy">'+date.getDate()+'</div></div>'+
    '<div class="ev-clr"></div><div class="ev-inf"><div class="ev-tit"></div><div class="ev-det"></div></div>';
  row.querySelector('.ev-clr').style.background=color||'var(--navy-ink)';
  row.querySelector('.ev-tit').textContent=title;
  row.querySelector('.ev-det').textContent=detail||'';
  const box=document.getElementById('calEvents');
  box.insertBefore(row,Array.from(box.children).find(function(r){return r.dataset.date>row.dataset.date;})||null);
  return row;
}
function navCalMonth(delta){
  const d=new Date(calYear,calMonth+delta,1);
  calYear=d.getFullYear(); calMonth=d.getMonth(); calSelectedDay=null;
  renderMainCalendar();
}
function renderMainCalendar(){
  const L=getMonthLayout(calYear,calMonth), today=isoDate(appToday()), busy={};
  document.querySelectorAll('#calEvents .ev-row').forEach(function(r){busy[r.dataset.date]=1;});
  let html='';
  for(let i=L.startWd;i>0;i--) html+='<div class="cd other">'+(L.prevNumDays-i+1)+'</div>';
  for(let d=1;d<=L.numDays;d++){
    const iso=isoDate(new Date(calYear,calMonth,d));
    html+='<div class="cd'+(iso===today?' today':'')+(busy[iso]?' has-ev':'')+(d===calSelectedDay?' sel':'')+'" onclick="selDay('+d+')">'+d+'</div>';
  }
  const trailing=(7-((L.startWd+L.numDays)%7))%7;
  for(let i=1;i<=trailing;i++) html+='<div class="cd other">'+i+'</div>';
  document.getElementById('calDays').innerHTML=html;
  document.getElementById('calMonthLabel').textContent=MONTH_NAMES[calMonth]+' '+calYear;
  applyCalFilter();
}
function selDay(day){
  calSelectedDay=calSelectedDay===day?null:day;   /* the same day again clears it */
  document.querySelectorAll('#calDays .cd:not(.other)').forEach(function(c,i){c.classList.toggle('sel',i+1===calSelectedDay);});
  applyCalFilter();
}
function switchCalMode(mode){
  document.querySelectorAll('.calmode-content').forEach(c=>c.classList.remove('active'));
  document.getElementById('calmode-'+mode).classList.add('active');
  document.querySelectorAll('.mode-btn').forEach(b=>b.classList.remove('active'));
  document.querySelector('.mode-btn[onclick*="\''+mode+'\'"]').classList.add('active');
}
function switchPTab(name){
  document.querySelectorAll('.ptab').forEach(t=>t.classList.remove('active'));
  document.querySelector('.ptab[data-pt="'+name+'"]').classList.add('active');
  document.querySelectorAll('.ptab-content').forEach(c=>c.classList.remove('active'));
  document.getElementById('ptab-'+name).classList.add('active');
}
document.querySelectorAll('.tab').forEach(t=>{
  t.addEventListener('click',function(){
    const g=this.dataset.g;
    document.querySelectorAll('.tab[data-g="'+g+'"]').forEach(x=>x.classList.remove('active'));
    this.classList.add('active');
  });
});

/* ── MAP ── */
const MAP_PLACES={'Library':[15,20],'Main Building':[41,44],'Student Union':[70,22],'Sports Complex':[78,59],'Innovation Hub':[16,66],'Dormitory':[66,84]};
/* Saying which building you are in. Only friends see it, and it ends by itself after three hours. */
function renderPlaces(){
  const here=sharedPosts('place').filter(function(p){return MAP_PLACES[p.doc.place];}), mine=here.find(function(p){return isMe(p.owner);});
  const seen={};
  document.querySelectorAll('#mapCanvas .map-pin').forEach(function(el){ el.remove(); });
  document.getElementById('mapCanvas').insertAdjacentHTML('beforeend',here.map(function(p){
    const at=MAP_PLACES[p.doc.place], n=seen[p.doc.place]=(seen[p.doc.place]||0)+1, me=isMe(p.owner);
    return '<div class="map-pin'+(me?' pin-me':'')+'" style="left:'+(at[0]+(n-1)*5)+'%;top:max('+at[1]+'%,62px)"><div class="pin-dot"><span>'+escapeHtml((accountFor(p.owner)||{}).initials||'')+'</span></div>'+
      '<div class="pin-label">'+escapeHtml(me?'You':shortName(sharedName(p.owner)))+'</div></div>';
  }).join(''));
  document.getElementById('mapLegendMe').style.display=mine?'':'none';
  const btn=document.getElementById('locBtn');
  btn.classList.toggle('sharing',!!mine);
  btn.lastChild.textContent=mine?'You are at '+mine.doc.place:'Say where I am';
  document.getElementById('mapFriends').innerHTML=here.filter(function(p){return !isMe(p.owner);}).map(function(p){
    return '<div class="on-item on-item-link" onclick="openPerson('+jsArg(p.owner)+')"><div class="on-av" style="background:var(--navy)">'+escapeHtml((accountFor(p.owner)||{}).initials||'')+'</div>'+
      '<div><div class="on-name">'+escapeHtml(sharedName(p.owner))+'</div><div class="on-st">'+escapeHtml(p.doc.place)+' · since '+escapeHtml(sharedTime(p.at).split(', ')[1])+'</div></div></div>';
  }).join('')||'<div class="cv-pv-empty" style="padding:0 var(--sp-2)">None of your friends have said where they are right now.</div>';
}
function openPlaceModal(){
  const mine=myPosts('place')[0];
  openModal('Where are you?','<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Only your friends see this, on the map, for three hours. The app never reads your phone\'s location.</div>'+
    Object.keys(MAP_PLACES).map(function(n){ return '<button class="on-item on-item-link" style="width:100%;text-align:left" onclick="setPlace('+jsArg(n)+')">📍&nbsp; '+escapeHtml(n)+(mine&&mine.doc.place===n?' ✓':'')+'</button>'; }).join('')+
    (mine?'<button class="pg-action-outline" style="margin-top:var(--sp-1h)" onclick="closeModal();shareOr({do:\'remove\',id:'+jsArg(mine.id)+'})">Stop showing where I am</button>':''));
}
async function setPlace(name){ if(await shareOr({do:'post',kind:'place',doc:{place:name}})) closeModal(); }
/* The next few campus-wide events, beside the map. */
function renderMapEvents(){
  const today=isoDate(appToday());
  const next=(DB.calendar_events||[]).filter(function(e){
    return (!e.group_code||e.group_code===ME.group)&&isoDate(eventDate(e))>=today;
  }).sort(function(a,b){return eventDate(a)-eventDate(b);}).slice(0,4);
  document.getElementById('mapEvents').innerHTML=next.map(function(e){
    return '<div class="ev-row" onclick="openCalendarEvent('+jsArg(e.id)+')"><div class="ev-db"><div class="ev-mo">'+escapeHtml(e.month_abbr)+'</div><div class="ev-dy">'+e.day+'</div></div>'+
      '<div class="ev-clr" style="background:'+escapeHtml(e.accent_color)+'"></div><div class="ev-inf"><div class="ev-tit">'+escapeHtml(e.title)+'</div><div class="ev-det">'+escapeHtml(e.time_label)+'</div></div></div>';
  }).join('')||'<div class="cv-pv-empty">Nothing is planned yet.</div>';
}

/* ── JOURNAL ── */
/* Shared by every page's sub-tab bar (Journal, HelpDesk, Career Centre, Club
   Detail, Gym, Learning Centre, Volunteers Club): swap the active content
   pane + the active pill in the matching .tab[data-g] group. scopeSel scopes
   the queries to one page when several pages reuse the same data-g value. */
function switchTab(scopeSel,contentClass,group,idPrefix,name){
  const root=scopeSel?document.querySelector(scopeSel):document;
  root.querySelectorAll('.'+contentClass).forEach(c=>c.classList.remove('active'));
  document.getElementById(idPrefix+name).classList.add('active');
  root.querySelectorAll('.tab[data-g="'+group+'"]').forEach(t=>t.classList.remove('active'));
  const tabBtn=root.querySelector('.tab[data-g="'+group+'"][onclick*="\''+name+'\'"]');
  if(tabBtn){
    tabBtn.classList.add('active');
    /* on a phone the bar scrolls sideways, and the tab may be past its edge */
    const bar=tabBtn.parentElement;
    bar.scrollLeft=tabBtn.offsetLeft-bar.offsetLeft-(bar.clientWidth-tabBtn.offsetWidth)/2;
  }
}
/* The Journal is one fused feed — the magazine hero, then issues + articles
   behind a single category filter. Older callers pass legacy tab names
   ('newspaper', 'studies', …); map them onto that filter. */
const J_TAB_TO_CAT={newspaper:'issues',issues:'issues',news:'news',
                    lifestyle:'lifestyle',studies:'studies',articles:'all',announcements:'all'};
function goToJournal(tab){
  goToArticles(J_TAB_TO_CAT[tab]||'all');
}
function showAnnouncements(){
  showPage('journal');                 /* land on the Journal, whole feed */
}
function goToArticles(cat){
  showPage('journal');
  const tabs=document.querySelectorAll('#artFilterTabs .tab');
  const idx={all:0,issues:1,news:2,lifestyle:3,studies:4}[cat||'all']||0;
  filterArticles(cat||'all', tabs[idx]);
}
let artFilter='all';
function filterArticles(cat,btn){
  artFilter=cat;
  document.querySelectorAll('#artFilterTabs .tab').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyArtFilter();
}
function applyArtFilter(){
  applyCollectionFilter(document.getElementById('articlesList'),'.art-item',
    function(el){return artFilter==='all'||el.dataset.cat===artFilter;},
    'No articles in this category yet.');
}

/* ── BMU Radio — real audio player over the storage/music tracks ── */
let radioIdx=-1;
let radioLoading=false, radioLoadTimer=null;
function radioTracks(){ return DB.radio_tracks||[]; }
function radioSrc(t){ return 'storage/music/'+encodeURIComponent(t.file); }
function renderRadioPlaylist(){
  const box=document.getElementById('radioPlaylist');
  if(!box) return;
  box.innerHTML=radioTracks().map(function(t,i){
    const tag=(t.kind&&t.kind!=='original')?'<span class="rt-kind">'+escapeHtml(t.kind)+'</span>':'';
    return '<div class="rt-row" id="rt-'+i+'" onclick="radioPlayIndex('+i+')">'+
      '<div class="rt-lead"><span class="rt-num">'+(i+1)+'</span><span class="rt-eq"><i></i><i></i><i></i></span></div>'+
      '<div class="rt-body"><div class="rt-title">'+escapeHtml(t.title)+tag+'</div><div class="rt-artist">'+escapeHtml(t.artist)+'</div></div>'+
    '</div>';
  }).join('');
}
function radioPlayIndex(i){
  const tracks=radioTracks(); if(!tracks[i]) return;
  const a=document.getElementById('radioAudio');
  if(radioIdx===i){ toggleRadioPlay(); return; }   /* tapping the current track toggles */
  radioIdx=i;
  const pf=document.getElementById('radioProgress');
  if(pf) pf.style.width='0%';           /* else the last track's fill implies playback */
  a.src=radioSrc(tracks[i]);
  const p=a.play(); if(p&&p.catch) p.catch(function(){});
  updateRadioUI();
}
function toggleRadioPlay(){
  const a=document.getElementById('radioAudio');
  if(radioIdx<0){ radioPlayIndex(0); return; }
  if(a.paused){ const p=a.play(); if(p&&p.catch) p.catch(function(){}); } else a.pause();
}
function stopRadio(){
  const a=document.getElementById('radioAudio');
  a.pause(); a.removeAttribute('src'); a.load();
  radioIdx=-1;
  document.getElementById('radioProgress').style.width='0%';
  document.getElementById('radioNowTitle').textContent='BMU Radio';
  document.getElementById('radioTrack').textContent='Tap play to tune in · student picks';
  updateRadioUI();
}
function radioNext(){ const n=radioTracks().length; if(n) radioPlayIndex(radioIdx<0?0:(radioIdx+1)%n); }
function radioPrev(){ const n=radioTracks().length; if(n) radioPlayIndex(radioIdx<0?0:(radioIdx-1+n)%n); }
function updateRadioUI(){
  const a=document.getElementById('radioAudio');
  if(!a) return;
  const t=radioTracks()[radioIdx];
  /* play() flips paused=false synchronously, long before audio is audible — so
     'loading' has to be its own state or the UI claims to be playing silence. */
  const loading=radioIdx>=0 && radioLoading;
  const playing=radioIdx>=0 && !a.paused && !loading;
  const btn=document.getElementById('radioBtn');
  if(btn){
    btn.classList.toggle('loading',loading);
    btn.innerHTML=(playing||loading)
      ?'<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'
      :'<svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
  }
  /* the header keeps the controls within reach on every page */
  document.getElementById('miniRadio').hidden=!t;
  if(t){
    document.getElementById('mrTitle').textContent=t.title;
    const mp=document.getElementById('mrPlay');
    mp.innerHTML=btn.innerHTML;
    mp.setAttribute('aria-label',playing||loading?'Pause the radio':'Play the radio');
    document.getElementById('radioNowTitle').textContent=t.title;
    document.getElementById('radioTrack').textContent=(loading?'Buffering · ':playing?'Now playing · ':'Paused · ')+t.artist;
  }
  document.querySelectorAll('.rt-row').forEach(function(r,i){
    r.classList.toggle('active', i===radioIdx);
    r.classList.toggle('playing', i===radioIdx && playing);
    r.classList.toggle('loading', i===radioIdx && loading);
  });
}
function initRadio(){
  const a=document.getElementById('radioAudio');
  if(!a) return;
  /* Gate the spinner behind a short delay: a cached track resolves in <100ms and
     would otherwise strobe. */
  function setLoading(on){
    clearTimeout(radioLoadTimer);
    if(on){ radioLoadTimer=setTimeout(function(){ radioLoading=true; updateRadioUI(); },200); }
    else { radioLoading=false; updateRadioUI(); }
  }
  a.addEventListener('loadstart', function(){ setLoading(true); });
  a.addEventListener('waiting',   function(){ setLoading(true); });
  a.addEventListener('playing',   function(){ setLoading(false); });   /* actually audible */
  a.addEventListener('play', updateRadioUI);
  a.addEventListener('pause', function(){ setLoading(false); });
  a.addEventListener('ended', radioNext);
  /* without these the spinner sticks forever on a 404 or an aborted load */
  ['error','emptied','abort','stalled'].forEach(function(ev){
    a.addEventListener(ev,function(){
      if(ev==='error'){
        const t=radioTracks()[radioIdx];
        addNotification('🎶','Couldn\'t load "'+((t&&t.title)||'track')+'"',function(){showPage('radio');});
      }
      if(ev!=='stalled') setLoading(false);
    });
  });
  a.addEventListener('timeupdate', function(){
    const f=document.getElementById('radioProgress');
    if(f&&a.duration) f.style.width=(a.currentTime/a.duration*100)+'%';
  });
}
function switchRadioTab(name){switchTab('#page-radio','svc-tab-content','radio','radio-',name);}

/* ── Track requests — students ask the studio to play something, ranked by votes ── */
/* an arrow with a count: one vote each, tap again to take it back */
function voteBox(id){
  const on=myMark('vote',id);
  return '<div class="req-vote'+(on?' voted':'')+'" aria-pressed="'+!!on+'" aria-label="Vote" onclick="castVote('+jsArg(id)+')">'+
    '<svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg><span class="req-votes">'+markCount('vote',id)+'</span></div>';
}
function castVote(id){ return shareOr({do:'mark',kind:'vote',item:id,value:myMark('vote',id)?0:1}); }
function byVotes(kind){
  return sharedPosts(kind).filter(function(p){return p.status!=='Declined'||isMe(p.owner);})
    .sort(function(a,b){return markCount('vote',b.id)-markCount('vote',a.id)||b.at-a.at;});
}
function renderTrackRequests(){
  document.getElementById('trackRequestsList').innerHTML=byVotes('track').map(function(p){
    return '<div class="req-item">'+voteBox(p.id)+
      '<div class="req-body"><div class="req-target">'+escapeHtml(p.doc.title)+' — '+escapeHtml(p.doc.artist)+'</div>'+
      '<div class="req-topic">'+escapeHtml(p.doc.note||('Requested by '+(isMe(p.owner)?'you':sharedName(p.owner))))+'</div></div>'+
      '<div style="text-align:right;flex-shrink:0">'+answerPill(p.status,'Queued')+(isMe(p.owner)?'<br>'+takeBack(p):'')+'</div></div>';
  }).join('')||'<div class="cv-pv-empty">No requests yet — be the first to ask for a track.</div>';
}
async function submitTrackRequest(){
  const ids=['reqTrackTitle','reqTrackArtist','reqTrackNote'], val=ids.map(function(id){return document.getElementById(id).value.trim();});
  if(missing('reqTrackTitle')||missing('reqTrackArtist')) return;
  if(!await shareOr({do:'post',kind:'track',doc:{title:val[0],artist:val[1],note:val[2]}})) return;
  ids.forEach(function(id){ document.getElementById(id).value=''; });
  addNotification('🎶','Your request for "'+val[0]+'" was sent to the studio',function(){showPage('radio');switchRadioTab('requests');});
}

/* ── Studio chat — direct line to whoever is on air ── */
function renderRadioChat(){
  const log=document.getElementById('radioChatLog'), end=log.scrollHeight-log.scrollTop-log.clientHeight<40;
  log.innerHTML=sharedPosts('radio_chat').slice().reverse().map(function(p){
    return radioChatRow(isMe(p.owner),sharedName(p.owner),p.doc.text,sharedTime(p.at));
  }).join('')||'<div class="cv-pv-empty">Nobody has written yet. Everyone here can read what you send.</div>';
  if(end) log.scrollTop=log.scrollHeight;
}
function radioChatRow(self,author,text,time){
  return '<div class="rc-msg'+(self?' me':'')+'">'+
    '<div class="rc-who">'+escapeHtml(self?'You':author)+' · '+escapeHtml(time)+'</div>'+
    '<div class="rc-bubble">'+escapeHtml(text)+'</div></div>';
}
async function sendRadioChat(){
  const inp=document.getElementById('radioChatInput'), text=inp.value.trim();
  if(!text) return;
  inp.value='';
  if(!await shareOr({do:'post',kind:'radio_chat',doc:{text:text}})){ inp.value=text; return; }
  const log=document.getElementById('radioChatLog');
  log.scrollTop=log.scrollHeight;
}
function ratingText(id){
  const r=markCount('rating',id);
  return r?(r.sum/r.n).toFixed(1)+' of 5 · '+r.n+(r.n===1?' rating':' ratings'):'No ratings yet';
}
async function rateStudy(starEl,val){
  const row=starEl.closest('.star-row'), id=row.dataset.item;
  if(!await shareOr({do:'mark',kind:'rating',item:id,value:val})) return;
  row.querySelectorAll('.star').forEach(function(x,i){ x.classList.toggle('on',i<val); });
  document.getElementById('ratingCount').textContent=ratingText(id);
}
function toggleFeedback(btn){
  btn.closest('.study-foot').nextElementSibling.classList.toggle('open');
}
async function submitFeedback(btn,id,title){
  const box=btn.closest('.fb-box'), ta=box.querySelector('.fb-input');
  if(!ta.value.trim()){ ta.focus(); return; }
  if(!await shareOr({do:'post',kind:'study_feedback',doc:{item:id,title:title,text:ta.value}})) return;
  ta.value='';
  box.classList.remove('open');
  addNotification('💬','Your comment was sent to the Newspaper Club, who run the Journal',function(){});
}

/* ── HELPDESK ── */
function switchHDTab(name){switchTab('#page-helpdesk','svc-tab-content','hd','hd-',name);}
let lfCurrentType='Lost';
function setLFType(btn,type){
  document.querySelectorAll('#lfTypeToggle .fmt-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  lfCurrentType=type;
}
async function submitLostFound(){
  const val=function(id){ return document.getElementById(id).value.trim(); }, type=lfCurrentType, name=val('lfItemName');
  if(missing('lfItemName')||missing('lfLocation')) return;
  if(!await shareOr({do:'post',kind:'lost_found',doc:{type:type,title:name,category:val('lfCategory'),location:val('lfLocation'),
    date:val('lfDate')||isoDate(appToday()),description:val('lfDesc'),contact:val('lfContact')}})) return;
  ['lfItemName','lfLocation','lfDate','lfDesc'].forEach(function(id){ document.getElementById(id).value=''; });
  addNotification('🔎','Your '+type.toLowerCase()+'-item report for "'+name+'" was submitted',function(){showPage('helpdesk');switchHDTab('lf');});
  switchHDTab('lf');
}

/* ── CAREER DEVELOPMENT CENTRE ── */
function switchCDCTab(name){switchTab('#page-career','svc-tab-content','cdc','cdc-',name);}
function toggleSaveJob(id){ return shareOr({do:'mark',kind:'job',item:id,value:myMark('job',id)?0:1}); }
function addCVExperience(){
  const list=document.getElementById('cvExpList');
  const div=document.createElement('div');
  div.className='cv-exp-item';
  div.innerHTML='<span class="cv-exp-remove" onclick="this.parentElement.remove();renderCVPreview()">✕</span>'+
    '<div class="form-row"><label class="form-label">Job title</label><input class="form-input cv-exp-title-input" type="text" placeholder="e.g. Marketing Intern" oninput="renderCVPreview()"></div>'+
    '<div class="form-2col"><div class="form-row"><label class="form-label">Company</label><input class="form-input cv-exp-company-input" type="text" placeholder="Company name" oninput="renderCVPreview()"></div>'+
    '<div class="form-row"><label class="form-label">Dates</label><input class="form-input cv-exp-dates-input" type="text" placeholder="e.g. Jun 2025 – Aug 2025" oninput="renderCVPreview()"></div></div>'+
    '<div class="form-row"><label class="form-label">Description</label><textarea class="form-textarea cv-exp-desc-input" placeholder="What did you do?" oninput="renderCVPreview()"></textarea></div>';
  list.appendChild(div);
  renderCVPreview();
}
function addCVSkill(){
  const inp=document.getElementById('cvSkillInput');
  if(missing('cvSkillInput')) return;
  addSkill(inp.value.trim());
  inp.value='';
  renderCVPreview();
  keepCV();
}
function addSkill(text){
  document.getElementById('cvSkillsList').insertAdjacentHTML('beforeend','<span class="cv-skill"><span class="sk-label">'+escapeHtml(text)+
    '</span><span class="sk-x" aria-label="Remove" onclick="this.parentElement.remove();renderCVPreview();keepCV()">✕</span></span>');
}
function renderCVPreview(){
  const name=document.getElementById('cvName').value.trim()||'Your Name';
  const role=document.getElementById('cvRole').value.trim()||'Target role';
  const email=document.getElementById('cvEmail').value.trim();
  const phone=document.getElementById('cvPhone').value.trim();
  document.getElementById('cvPvName').textContent=name;
  document.getElementById('cvPvRole').textContent=role;
  document.getElementById('cvPvContact').textContent=[email,phone].filter(Boolean).join('  ·  ')||'Email and phone';

  const expBlocks=[...document.querySelectorAll('#cvExpList .cv-exp-item')];
  const expHTML=expBlocks.map(b=>{
    const t=b.querySelector('.cv-exp-title-input').value.trim();
    const c=b.querySelector('.cv-exp-company-input').value.trim();
    const d=b.querySelector('.cv-exp-dates-input').value.trim();
    const desc=b.querySelector('.cv-exp-desc-input').value.trim();
    if(!t && !c) return '';
    return '<div class="cv-pv-exp"><div class="cv-pv-exp-title">'+escapeHtml(t||'Job title')+(c?' · '+escapeHtml(c):'')+'</div><div class="cv-pv-exp-meta">'+escapeHtml(d||'Dates')+'</div>'+(desc?'<div class="cv-pv-exp-desc">'+escapeHtml(desc)+'</div>':'')+'</div>';
  }).filter(Boolean).join('');
  document.getElementById('cvPvExp').innerHTML=expHTML||'<div class="cv-pv-empty">No experience added yet</div>';

  const skills=[...document.querySelectorAll('#cvSkillsList .cv-skill .sk-label')].map(s=>s.textContent);
  document.getElementById('cvPvSkills').innerHTML=skills.length?skills.map(s=>'<span class="pill p-navy">'+escapeHtml(s)+'</span>').join(''):'<div class="cv-pv-empty">No skills added yet</div>';
}
function downloadCV(){
  window.print();
}
/* The CV is saved a moment after you stop typing. Only you can read it. */
let cvTimer=null, cvSaved='';
function cvText(){
  const val=function(id){ return document.getElementById(id).value; };
  return JSON.stringify({name:val('cvName'),role:val('cvRole'),email:val('cvEmail'),phone:val('cvPhone'),
    jobs:Array.from(document.querySelectorAll('#cvExpList .cv-exp-item')).map(function(b){
      return ['title','company','dates','desc'].map(function(k){return b.querySelector('.cv-exp-'+k+'-input').value;}); }),
    skills:Array.from(document.querySelectorAll('#cvSkillsList .sk-label')).map(function(x){return x.textContent;})});
}
function keepCV(){
  clearTimeout(cvTimer);
  cvTimer=setTimeout(async function(){
    const text=cvText(), note=document.getElementById('cvKept');
    if(text===cvSaved) return;
    note.textContent='Saving…';
    const problem=await share({do:'post',kind:'cv',doc:{text:text}});
    if(!problem) cvSaved=text;
    note.textContent=problem?'Not saved: '+problem:'Saved. Only you can see it.';
  },1500);
}
function loadCV(){
  const kept=myPosts('cv')[0];
  if(kept){
    const c=JSON.parse(kept.doc.text);
    [['cvName',c.name],['cvRole',c.role],['cvEmail',c.email],['cvPhone',c.phone]].forEach(function(x){ document.getElementById(x[0]).value=x[1]; });
    document.getElementById('cvExpList').innerHTML='';
    c.jobs.forEach(function(j){
      addCVExperience();
      const b=document.getElementById('cvExpList').lastElementChild;
      ['title','company','dates','desc'].forEach(function(k,i){ b.querySelector('.cv-exp-'+k+'-input').value=j[i]; });
    });
    c.skills.forEach(addSkill);
  }
  renderCVPreview();
  cvSaved=cvText();
  clearTimeout(cvTimer);
  /* every field and button of the form ends in renderCVPreview() */
  document.getElementById('cdc-cv').addEventListener('input',keepCV);
  document.getElementById('cdc-cv').addEventListener('click',keepCV);
}

/* ── CLUB DETAIL ── */
let clubsData={};
let currentClubKey=null;
function openClub(key){
  const c=clubsData[key];
  if(!c) return;
  currentClubKey=key;
  drawClub(key);
  switchClubTab('about');
  showPage('club');
}
function drawClub(key){
  const c=clubsData[key];
  document.getElementById('clubCover').style.background=c.logo_url?'var(--accent-lt)':c.gradient;
  const pic=document.getElementById('clubEmoji');
  pic.textContent=c.logo_url?'':c.emoji;
  if(c.logo_url){ const i=new Image(); i.src=c.logo_url; i.alt=''; pic.appendChild(i); }
  document.getElementById('clubName').textContent=c.name;
  document.getElementById('clubCategory').textContent=c.category;
  document.getElementById('clubMemberCount').textContent=memberLabel(c.members);
  document.getElementById('clubDesc').textContent=c.desc||'No description yet.';
  document.getElementById('clubSchedule').innerHTML='<div class="tt-time">'+escapeHtml(c.schedule||'No times announced yet')+'</div><div class="tt-course">'+(c.schedule?'Meeting time':'')+'</div><div class="tt-meta">'+escapeHtml(c.location)+'</div>';
  const modCard=document.getElementById('clubModLinkCard');
  if(c.moderates){
    modCard.style.display='block';
    document.getElementById('clubModLinkText').innerHTML='<b>'+escapeHtml(c.name)+'</b> '+escapeHtml(c.moderates.label)+'.';
    document.getElementById('clubModLinkBtn').onclick=function(){
      const t=c.moderates.tab;
      if(t==='radio') showPage('radio');
      else if(t==='quiz') showPage('quiz');
      else if(t==='archive') showPage('media');
      else goToJournal(t);                    /* newspaper → the Journal feed, Issues filter */
    };
  } else {
    modCard.style.display='none';
  }
  document.getElementById('clubFeedList').innerHTML=c.posts.map(p=>
    '<div class="lf-item"><div class="lf-thumb" style="color:#fff;'+escapeHtml(avatarStyle(p.grad))+';font-family:\'Space Grotesk\',sans-serif;font-weight:700">'+escapeHtml(p.init)+'</div><div class="lf-body"><div class="lf-title">'+escapeHtml(p.name)+'</div><div class="lf-meta">'+escapeHtml(p.time)+'</div><div class="lf-desc">'+escapeHtml(p.text)+'</div></div></div>'
  ).join('')||'<div class="cv-pv-empty">No posts yet.</div>';
  document.getElementById('clubMembersList').innerHTML=c.team.map(m=>
    '<div class="on-item"><div class="on-av" style="'+escapeHtml(avatarStyle(m.grad))+'">'+escapeHtml(m.init)+'</div><div><div class="on-name">'+escapeHtml(m.name)+'</div><div class="on-st">'+escapeHtml(m.role)+'</div></div></div>'
  ).join('')||'<div class="cv-pv-empty">No team listed yet.</div>';
  drawClubJoin(document.getElementById('clubJoinBtn'),key);
}
function switchClubTab(name){switchTab('#page-club','svc-tab-content','clubdetail','club-',name);}
/* ME.clubIds is the one list of your clubs: the cards, the club's own page and the Calendar follow it */
function drawClubJoin(btn,id){
  const on=ME.clubIds.indexOf(id)!==-1;
  btn.className='jbtn '+(on?'joined':'join');
  btn.textContent=on?'✓ Joined':'Join';
}
async function toggleClubJoin(btn,id){
  id=id||currentClubKey;
  btn.disabled=true;
  await shareOr({do:'mark',kind:'club',item:id,value:ME.clubIds.indexOf(id)===-1?1:0});
  btn.disabled=false;
  drawClubJoin(document.getElementById('clubJoinBtn'),currentClubKey);
}

/* ── GYM ── */
function switchGymTab(name){switchTab('#page-gym','svc-tab-content','gym','gym-',name);}
let gymCurrentPlan={key:'monthly',name:'Monthly Unlimited',price:180000};
function selectGymPlan(key,name,price){
  gymCurrentPlan={key:key,name:name,price:price};
  document.querySelectorAll('.plan-card').forEach(p=>p.classList.remove('current'));
  document.getElementById('plan-'+key).classList.add('current');
}
async function askForPlan(){
  const ok=await sendRequest('sports','plan',gymCurrentPlan.key,gymCurrentPlan.name,gymCurrentPlan.price.toLocaleString('en-US')+' so\'m. Nothing has been paid.');
  if(ok) addNotification('🏋️','You asked the sports hall for '+gymCurrentPlan.name+'. Nothing is charged here.',function(){showPage('gym');switchGymTab('sub');});
}
function renderGymPlan(){
  const all=myRequests('plan'), now=all.find(function(p){return p.status!=='Declined';});
  document.getElementById('gymPlanName').textContent=now?now.doc.title:'No membership yet';
  document.getElementById('gymPlanStatus').textContent=!now?'Choose a plan below':now.status?'Confirmed by the sports hall on '+sharedDay(now.done):'Waiting for the sports hall';
  document.getElementById('gymAsk').style.display=now&&!now.status?'none':'';
  document.getElementById('gymRequests').innerHTML=all.map(function(p){ return mineRow(p,'Membership'); }).join('')||'<div class="cv-pv-empty">Nothing yet.</div>';
}

/* ── Sports Centre · facility booking ── */
const FAC_CAT_LABEL={court:'Court',pitch:'Pitch',pool:'Pool',studio:'Studio'};
/* the seven days from today */
function nextWeek(){
  return [0,1,2,3,4,5,6].map(function(n){
    const t=appToday(), d=new Date(t.getFullYear(),t.getMonth(),t.getDate()+n);
    return {date:d,d:d.getDate(),mo:MONTH_ABBR[d.getMonth()],dow:d.toLocaleDateString('en-GB',{weekday:'short'})};
  });
}
let facFilter='all';
function renderSportFacilities(){
  const grid=document.getElementById('facilitiesList');
  if(!grid) return;
  grid.innerHTML=(DB.sport_facilities||[]).map(function(f){
    return '<div class="st-card" data-cat="'+escapeHtml(f.category)+'">'+
      '<div class="st-top"><div class="st-ico" style="background:'+escapeHtml(f.color)+'">'+escapeHtml(f.emoji)+'</div>'+
      '<div><div class="st-title">'+escapeHtml(f.name)+'</div><div class="st-course">'+escapeHtml(f.venue)+'</div></div></div>'+
      '<div class="st-desc">👥 '+escapeHtml(f.capacity)+'<br>🕑 '+escapeHtml(f.open_from)+'–'+escapeHtml(f.open_to)+' · hourly slots<br>💳 '+escapeHtml(f.price_label)+'</div>'+
      '<div class="st-foot"><span class="st-meta">'+escapeHtml(FAC_CAT_LABEL[f.category]||f.category)+'</span>'+
      '<button class="jbtn join" onclick="openFacilityBooking('+jsArg(f.id)+')">Book a slot</button></div></div>';
  }).join('');
  applyFacFilter();
}
function renderGymClasses(){
  const rows=DB.sport_classes||[];
  document.getElementById('gymClasses').innerHTML=DAY_ORDER.map(function(d){
    const of=rows.filter(function(c){return c.day===d;}).sort(function(a,b){return a.time<b.time?-1:1;});
    return !of.length?'':'<div class="tt-day"><div class="tt-day-hd">'+WEEK_DAYS[d][0]+'</div>'+of.map(function(c){
      return '<div class="tt-class" style="border-left-color:'+escapeHtml(c.color)+'"><div class="tt-time">'+escapeHtml(c.time+' – '+c.until)+'</div><div class="tt-course">'+escapeHtml(c.title)+'</div><div class="tt-meta">'+escapeHtml(c.place||'')+'</div></div>';
    }).join('')+'</div>';
  }).join('')||'<div class="cv-pv-empty">No classes are planned.</div>';
}
function applyFacFilter(){
  applyCollectionFilter(document.getElementById('facilitiesList'),'.st-card',
    function(el){return facFilter==='all'||el.dataset.cat===facFilter;},
    'No facilities in this category.');
}
function filterFacilities(cat,btn){
  facFilter=cat;
  document.querySelectorAll('#facFilterTabs .tab').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyFacFilter();
}
let fbId=null, fbDays=[], fbDayIdx=0, fbSlot=null;
function facSlotsFor(f){
  const from=parseInt(f.open_from,10), to=parseInt(f.open_to,10), out=[];
  for(let h=from;h<to;h++) out.push((h<10?'0':'')+h+':00');
  return out;
}
function openFacilityBooking(id){
  const f=(DB.sport_facilities||[]).find(function(x){return x.id===id;});
  if(!f) return;
  fbId=id; fbDays=nextWeek(); fbDayIdx=0; fbSlot=null;
  const days=fbDays.map(function(day,i){
    return '<div class="fb-day'+(i===0?' active':'')+'" onclick="selectFacilityDay('+i+',this)">'+day.dow+'<small>'+day.mo+' '+day.d+'</small></div>';
  }).join('');
  openModal('Book · '+f.name,
    '<div class="pg-sub" style="margin:0 0 var(--sp-1)">'+escapeHtml(f.emoji)+' '+escapeHtml(f.venue)+' · '+escapeHtml(f.price_label)+'</div>'+
    '<div class="td-label" style="margin-bottom:6px">Choose a day</div>'+
    '<div class="fb-days">'+days+'</div>'+
    '<div class="td-label" style="margin-bottom:6px">Choose a time</div>'+
    '<div class="fb-slot-grid" id="fbSlotGrid"></div>'+
    '<button class="pg-action" id="fbConfirmBtn" style="width:100%;justify-content:center;opacity:.5;pointer-events:none" onclick="confirmFacilityBooking()">Select a time to book</button>');
  renderFbSlots();
}
function selectFacilityDay(i,el){
  fbDayIdx=i; fbSlot=null;
  document.querySelectorAll('.fb-day').forEach(function(d){d.classList.remove('active');});
  if(el) el.classList.add('active');
  renderFbSlots();
  resetFbConfirm();
}
function renderFbSlots(){
  const f=(DB.sport_facilities||[]).find(function(x){return x.id===fbId;});
  const grid=document.getElementById('fbSlotGrid');
  if(!f||!grid) return;
  const day=isoDate(fbDays[fbDayIdx].date), key=function(t){ return fbId+'|'+day+'|'+t; };
  const now=new Date(Date.now()+5*36e5).toISOString();
  grid.innerHTML=facSlotsFor(f).map(function(t){
    if(myRequests('booking').some(function(p){return p.doc.item===key(t)&&p.status!=='Declined';})) return '<div class="slot booked">'+t+' ✓</div>';
    if(day+'T'+t<=now) return '<div class="slot booked">'+t+'<div class="slot-note">Over</div></div>';
    if(SHARED.taken.indexOf(key(t))!==-1) return '<div class="slot booked" title="Already booked">'+t+'<div class="slot-note">Taken</div></div>';
    return '<div class="slot" onclick="pickFacilitySlot(this,'+jsArg(t)+')">'+t+'</div>';
  }).join('');
}
function pickFacilitySlot(el,t){
  document.querySelectorAll('#fbSlotGrid .slot').forEach(function(s){s.classList.remove('sel');});
  el.classList.add('sel');
  fbSlot=t;
  const btn=document.getElementById('fbConfirmBtn');
  btn.textContent='Confirm booking · '+t;
  btn.style.opacity=''; btn.style.pointerEvents='';
}
function resetFbConfirm(){
  const btn=document.getElementById('fbConfirmBtn');
  if(!btn) return;
  btn.textContent='Select a time to book';
  btn.style.opacity='.5'; btn.style.pointerEvents='none';
}
async function confirmFacilityBooking(){
  if(!fbSlot||!fbId) return;
  const f=(DB.sport_facilities||[]).find(function(x){return x.id===fbId;}), day=fbDays[fbDayIdx], time=fbSlot;
  const ok=await sendRequest('sports','booking',fbId+'|'+isoDate(day.date)+'|'+time,f.name,day.dow+' '+day.d+' '+day.mo+', '+time+' · '+f.venue);
  if(!ok) return renderFbSlots();
  closeModal();
  fbSlot=null;
  addNotification('🏟️','You asked for '+f.name+' · '+day.mo+' '+day.d+' · '+time,function(){showPage('gym');switchGymTab('book');});
}
/* what a booking request is about, from its item: facility|day|time */
function bookingOf(p){
  const x=(p.doc.item||'').split('|'), f=(DB.sport_facilities||[]).find(function(y){return y.id===x[0];});
  return f&&x[2]?{name:f.name,venue:f.venue,color:f.color,date:x[1],time:x[2]}:null;
}
function renderBookings(){
  const rows=myRequests('booking').filter(function(p){ const at=bookingOf(p); return at&&notPast(at.date); });
  document.getElementById('myBookingsList').innerHTML=rows.map(function(p){ return mineRow(p,p.doc.detail||''); }).join('')||
    '<div class="ev-row" style="cursor:default"><div class="ev-inf"><div class="ev-tit" style="color:var(--t3)">No bookings yet</div><div class="ev-det">Ask for a time below. It appears here and on your Calendar.</div></div></div>';
}

/* ── LEARNING RESOURCE CENTRE ── */
let libraryCatalog=[];
let lrcActiveTag='all';
function renderLibrary(){
  const q=(document.getElementById('lrcSearchInput').value||'').toLowerCase();
  const list=libraryCatalog.filter(function(b){
    const matchesTag=lrcActiveTag==='all'||b.tags.indexOf(lrcActiveTag)!==-1;
    const matchesQ=!q||b.title.toLowerCase().indexOf(q)!==-1||b.author.toLowerCase().indexOf(q)!==-1||b.tags.some(function(t){return t.toLowerCase().indexOf(q)!==-1});
    return matchesTag&&matchesQ;
  });
  const grid=document.getElementById('lrcCatalog');
  if(!list.length){grid.innerHTML='<div style="color:var(--t3);font-size:var(--fs-sm);padding:var(--sp-2) 0">No materials match your search.</div>';return;}
  grid.innerHTML=list.map(function(b){
    const tagPills=b.tags.map(function(t){return '<span class="pill p-navy">'+escapeHtml(t)+'</span>'}).join('');
    let actionBtn;
    const asked=myRequests('book').find(function(p){return p.doc.item===b.id&&p.status!=='Declined';});
    if(asked) actionBtn='<button class="jbtn joined" disabled style="opacity:.7;cursor:default">'+(asked.status?'✓ Ready for you':'✓ Requested')+'</button>';
    else if(b.action==='borrowed') actionBtn='<button class="jbtn joined" disabled style="opacity:.7;cursor:default">'+(b.status==='On loan'?'On loan':'✓ Borrowed')+'</button>';
    else if(b.action==='read') actionBtn='<button class="pg-action-outline" onclick="goToJournal('+jsArg(b.journalTab)+')">Read in Journal</button>';
    else actionBtn='<button class="jbtn join" onclick="borrowBook('+jsArg(b.id)+')">Request</button>';
    return '<div class="job-item"><div class="job-hd"><div class="job-logo" style="background:'+escapeHtml(b.color)+'">'+escapeHtml(b.emoji)+'</div><div class="job-info"><div class="job-title">'+escapeHtml(b.title)+'</div><div class="job-company">'+escapeHtml(b.author)+' · '+escapeHtml(b.format)+'</div><div class="job-tags">'+tagPills+'</div></div></div><div class="job-foot"><div class="job-deadline">'+escapeHtml(b.status)+'</div>'+actionBtn+'</div></div>';
  }).join('');
}
function filterLibrary(){renderLibrary();}
function filterLibraryTag(el){
  document.querySelectorAll('#lrcTagBar .tab').forEach(function(t){t.classList.remove('active')});
  el.classList.add('active');
  lrcActiveTag=el.dataset.tag;
  renderLibrary();
}
async function borrowBook(id){
  const b=libraryCatalog.find(function(x){return x.id===id;});
  if(await sendRequest('lrc','book',id,b.title,b.author)) addNotification('📚','You asked the library for "'+b.title+'"',function(){showPage('lrc');switchLRCTab('rentals');});
}
function renderLoans(){
  document.getElementById('lrcRentalsList').innerHTML=myRequests('book').map(function(p){ return mineRow(p,'Book request'); }).join('')+
    (DB.library_loans||[]).filter(function(l){return l.account_id===ME.id;}).map(function(l){
      return '<div class="ev-row" style="cursor:default"><div class="ev-db"><div class="ev-mo">'+escapeHtml(l.due_month)+'</div><div class="ev-dy">'+l.due_day+'</div></div>'+
        '<div class="ev-clr" style="background:#2563EB"></div><div class="ev-inf"><div class="ev-tit">'+escapeHtml(l.title)+'</div>'+
        '<div class="ev-det">Due '+escapeHtml(l.due_month)+' '+l.due_day+' · <span style="color:var(--t2)">'+escapeHtml(l.left_label)+'</span></div></div></div>';
    }).join('')||'<div class="ev-row" style="cursor:default"><div class="ev-inf"><div class="ev-tit" style="color:var(--t3)">Nothing requested</div><div class="ev-det">Books you ask for in the Library tab appear here.</div></div></div>';
}
function switchLRCTab(name){switchTab('#page-lrc','svc-tab-content','lrc','lrc-',name);}

/* ── MOVIE CLUB ──
   A real ballot, not an upvote list: the server keeps one film per student, so voting for
   another one moves the vote. The list is the club's own, then what students put forward. */
function movieVote(){ return Object.keys(SHARED.mine.film||{})[0]||null; }
function movieNominees(){
  return (DB.movie_nominees||[]).concat(sharedPosts('film').filter(function(p){return !p.status;}).map(function(p){
    return {id:p.id,title:p.doc.title,year:p.doc.year||'',director:'Suggested by '+(isMe(p.owner)?'you':sharedName(p.owner)),genre:'Student pick',
      synopsis:p.doc.why||'',mine:isMe(p.owner)&&p,emoji:'🎞️',color:'linear-gradient(135deg,#374151,#25356F)'};
  })).map(function(m){ return Object.assign({},m,{votes:markCount('film',m.id)}); });
}
function renderMovieVote(){
  const box=document.getElementById('movieBallot');
  if(!box) return;
  const rows=movieNominees().sort(function(a,b){return b.votes-a.votes;});
  const total=rows.reduce(function(t,m){return t+m.votes;},0), picked=movieVote();
  const myVote=rows.some(function(m){return m.id===picked;})&&picked;   /* the film may have been taken off the ballot */
  const lead=rows.length?rows[0].votes:0;
  box.innerHTML=rows.map(function(m){
    const pct=total?Math.round(m.votes/total*100):0;
    const mine=myVote===m.id;
    const leading=m.votes===lead&&lead>0;
    return '<div class="mv-row'+(mine?' voted':'')+'" onclick="castMovieVote('+jsArg(m.id)+')">'+
      '<div class="mv-poster" style="background:'+escapeHtml(m.color)+'">'+escapeHtml(m.emoji)+'</div>'+
      '<div class="mv-body">'+
        '<div class="mv-hd"><span class="mv-title">'+escapeHtml(m.title)+'</span>'+
          '<span class="mv-year">'+escapeHtml(String(m.year))+'</span>'+
          (leading?'<span class="st-tag">Leading</span>':'')+'</div>'+
        '<div class="mv-meta">'+escapeHtml(m.director)+' · '+escapeHtml(m.genre)+'</div>'+
        '<div class="mv-syn">'+escapeHtml(m.synopsis||'')+'</div>'+(m.mine?takeBack(m.mine):'')+
        '<div class="progress-track mv-bar"><div class="progress-fill" style="width:'+pct+'%"></div></div>'+
      '</div>'+
      '<div class="mv-tally"><div class="mv-count">'+m.votes+'</div><div class="mv-pct">'+pct+'%</div>'+
        '<div class="mv-pick">'+(mine?'✓ Your vote':'Vote')+'</div></div>'+
    '</div>';
  }).join('');
  const note=document.getElementById('movieVoteNote');
  if(note){
    const club=(DB.clubs||[]).find(function(c){return c.id==='movie';})||{};
    note.textContent='One vote each — tap another film to move it. Next screening: '+
      ([club.schedule,club.location].filter(Boolean).join(' · ')||'not announced yet')+'.';
  }
  const tot=document.getElementById('movieVoteTotal');
  if(tot) tot.textContent=total+' vote'+(total===1?'':'s')+' cast'+(myVote?' · you have voted':' · you have not voted yet');
}
async function castMovieVote(id){
  const pick=movieNominees().find(function(m){return m.id===id;}), again=movieVote()===id;   /* tapping your own choice withdraws it */
  if(!pick||!await shareOr({do:'mark',kind:'film',item:id,value:again?0:1})||again) return;
  addNotification('🎬','You voted for "'+pick.title+'" as the next screening',function(){showPage('movieclub');});
}
async function submitFilmSuggestion(){
  const ids=['filmTitle','filmYear','filmWhy'], val=ids.map(function(id){return document.getElementById(id).value.trim();});
  if(missing('filmTitle')||missing('filmYear')) return;
  if(!await shareOr({do:'post',kind:'film',doc:{title:val[0],year:val[1],why:val[2]}})) return;
  await share({do:'mark',kind:'film',item:myPosts('film')[0].id,value:1});     /* your suggestion carries your vote */
  ids.forEach(function(id){ document.getElementById(id).value=''; });
  addNotification('🎞️','"'+val[0]+'" was added to the ballot',function(){showPage('movieclub');});
}

/* ── VOLUNTEERS CLUB ── */
function switchVolTab(name){switchTab('#page-volclub','svc-tab-content','vol','vol-',name);}
/* Joining a community is a request to the Volunteers Club, who see it in their console. */
function renderCommunities(){
  document.getElementById('communitiesList').innerHTML=(DB.communities||[]).map(function(c){
    const mine=myRequests('community').find(function(p){return (p.doc.item===c.id||p.doc.title===c.title)&&p.status!=='Declined';});
    return '<div class="lf-item"><div class="lf-thumb">'+escapeHtml(c.emoji)+'</div><div class="lf-body"><div class="lf-hd"><div class="lf-title">'+escapeHtml(c.title)+'</div></div>'+
      '<div class="lf-meta">'+escapeHtml(c.about)+'</div><div class="lf-foot"><div class="lf-poster">'+escapeHtml(c.meets)+'</div>'+
      '<button class="jbtn '+(mine?'joined':'join')+'" onclick="'+(mine?'removeMine('+jsArg(mine.id)+')':'askCommunity('+jsArg(c.id)+')')+'">'+(!mine?'Ask to join':mine.status?'✓ Member':'✓ Asked')+'</button></div></div></div>';
  }).join('')||'<div class="cv-pv-empty">No communities are listed yet.</div>';
}
function askCommunity(id){
  const c=(DB.communities||[]).find(function(x){return x.id===id;});
  if(c) sendRequest('volunteers','community',id,c.title,'Wants to join');
}


/* ── STUDENTS' UNION ── */
function switchSUTab(name){switchTab('#page-su','svc-tab-content','su','su-',name);}
function renderSUContacts(){
  const wrap=document.getElementById('suClubContacts');
  wrap.innerHTML=Object.keys(clubsData).map(function(key){
    const c=clubsData[key];
    const lead=c.team&&c.team[0];
    if(!lead) return '';
    return '<div class="on-item on-item-link" onclick="openClub('+jsArg(key)+')"><div class="on-av" style="'+escapeHtml(avatarStyle(lead.grad))+'">'+escapeHtml(lead.init)+'</div><div><div class="on-name">'+escapeHtml(lead.name)+'</div><div class="on-st">'+escapeHtml(lead.role)+' · '+escapeHtml(c.name)+'</div></div></div>';
  }).join('')||'<div class="cv-pv-empty">No club leaders have been added yet.</div>';
}
async function submitSUFeedback(){
  if(missing('fbMessage')) return;
  const box=document.getElementById('fbMessage'), anon=document.getElementById('fbAnon'), cat=document.getElementById('fbCategory').value;
  if(!await shareOr({do:'post',kind:'feedback',anonymous:anon.checked,doc:{category:cat,text:box.value}})) return;
  addNotification('🗳️','Your '+cat.toLowerCase()+' feedback was sent to the SU'+(anon.checked?' without your name':''),function(){showPage('su');switchSUTab('feedback');});
  box.value=''; anon.checked=false;
}
function renderMyFeedback(){
  document.getElementById('myFeedback').innerHTML=myPosts('feedback').map(function(p){ return mineRow(p,p.doc.text); }).join('');
}
function changeTicketQty(btn,delta){
  const span=btn.parentElement.querySelector('.ticket-qty-val');
  let v=parseInt(span.textContent,10)+delta;
  if(v<1) v=1;
  if(v>10) v=10;
  span.textContent=v;
}
async function reserveTicket(btn,t){
  const box=btn.parentElement.querySelector('.ticket-qty-val'), n=parseInt(box.textContent,10), total=n*t.price_value;
  const cost=total?total.toLocaleString('en-US')+" so'm to pay the SU":'Free';
  if(!await sendRequest('su','ticket',t.id,n+' × '+t.title,cost)) return;
  addNotification('🎟️','You reserved '+n+(n>1?' tickets':' ticket')+' for "'+t.title+'". '+(total?'Pay the SU to get '+(n>1?'them':'it')+'.':''),function(){showPage('su');switchSUTab('tickets');});
}
function renderMyTickets(){
  document.getElementById('myTicketsList').innerHTML=myRequests('ticket').map(function(p){ return mineRow(p,p.doc.detail||''); }).join('')||
    '<div class="ev-row" style="cursor:default"><div class="ev-inf"><div class="ev-tit" style="color:var(--t3);font-weight:500">No tickets reserved yet</div></div></div>';
}

/* ════════════════════════════════════════════════════════════
   COLLECTION RENDERERS + FILTERS
   Every filterable collection renders from its data table and
   carries the field its filter keys on, so the filter bars are
   real rather than decorative.
   ════════════════════════════════════════════════════════════ */
function setEmptyState(container,shown,message){
  let el=container.querySelector('.filter-empty');
  if(shown>0){ if(el) el.remove(); return; }
  if(!el){ el=document.createElement('div'); el.className='filter-empty'; container.appendChild(el); }
  el.textContent=message;
}
function applyCollectionFilter(container,sel,matchFn,emptyMsg){
  if(!container) return;
  let shown=0;
  container.querySelectorAll(sel).forEach(function(el){
    const ok=matchFn(el);
    el.style.display=ok?'':'none';
    if(ok) shown++;
  });
  setEmptyState(container,shown,emptyMsg);
}

/* ── Clubs ── */
const MOD_TAB_LABEL={quiz:'Quiz',archive:'Media',newspaper:'Newspaper',radio:'Radio'};
let clubsFilter='all';
function renderClubsGrid(){
  renderMyProposals();
  const grid=document.getElementById('clubsGrid');
  if(!grid) return;
  grid.innerHTML=(DB.clubs||[]).map(function(c){
    const go=c.target_page?'showPage('+jsArg(c.target_page)+')':'openClub('+jsArg(c.id)+')';
    const mod=c.moderates_tab?'<div class="club-mod-tag">Runs: '+escapeHtml(MOD_TAB_LABEL[c.moderates_tab]||c.moderates_tab)+'</div>':'';
    return '<div class="club-card" data-cat="'+escapeHtml(c.category)+'" onclick="'+go+'">'+
      clubTile(c)+
      '<div class="club-body"><div class="club-name">'+escapeHtml(c.name)+'</div>'+mod+
      '<div class="club-desc">'+escapeHtml(c.description)+'</div>'+
      '<div class="club-foot"><div class="club-mems">'+escapeHtml(memberLabel(c.members))+'</div>'+
      '<button class="jbtn '+(ME.clubIds.indexOf(c.id)!==-1?'joined':'join')+'" onclick="event.stopPropagation();toggleClubJoin(this,'+jsArg(c.id)+')">'+(ME.clubIds.indexOf(c.id)!==-1?'✓ Joined':'Join')+'</button>'+
      '</div></div></div>';
  }).join('');
  applyClubsFilter();
}
function applyClubsFilter(){
  applyCollectionFilter(document.getElementById('clubsGrid'),'.club-card',
    function(c){return clubsFilter==='all'||c.dataset.cat===clubsFilter;},
    'No clubs in this category yet.');
}
function filterClubs(cat,btn){
  clubsFilter=cat;
  document.querySelectorAll('#page-clubs .tab[data-g="clubs"]').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyClubsFilter();
}

/* ── Marketplace ── */
let mktFilter='all';
const MKT_ICONS={textbooks:'📘',electronics:'⌨️',clothing:'👕',housing:'🏠',services:'🛠️'};
function renderMarketplace(){
  document.getElementById('mktGrid').innerHTML=sharedPosts('listing').map(function(p){
    const seller=personById(p.owner)||{};
    return '<div class="mkt-card" data-cat="'+escapeHtml(p.doc.category||'other')+'" onclick="openMktDetail('+jsArg(p.id)+')">'+
      '<div class="mkt-img" style="background:var(--accent-lt)">'+(MKT_ICONS[p.doc.category]||'📦')+'</div>'+
      '<div class="mkt-body"><div class="mkt-title">'+escapeHtml(p.doc.title)+'</div>'+
      '<div class="mkt-price">'+escapeHtml(p.doc.price)+'</div>'+
      '<div class="mkt-row"><div class="mkt-cond">'+escapeHtml(p.doc.condition||'')+'</div>'+
      '<div class="mkt-seller"><div class="mkt-av">'+escapeHtml(seller.initials||'')+'</div>'+escapeHtml(shortName(sharedName(p.owner)))+'</div>'+
      '</div></div></div>';
  }).join('');
  applyMktFilter();
}
function applyMktFilter(){
  applyCollectionFilter(document.getElementById('mktGrid'),'.mkt-card',
    function(c){return mktFilter==='all'||c.dataset.cat===mktFilter;},
    'No listings in this category yet.');
}
function filterMkt(cat,btn){
  mktFilter=cat;
  document.querySelectorAll('#page-marketplace .tab[data-g="mkt"]').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyMktFilter();
}

/* ── Media ── */
let mediaFilter='all';
function renderMediaGrid(){
  const grid=document.getElementById('mediaGrid');
  if(!grid) return;
  grid.innerHTML=mediaItems().map(function(m,i){
    const gid='mg'+(i+1);
    const badge=m.media_type==='video'?'<div class="vid-badge">▶ '+escapeHtml(m.duration)+'</div>':'';
    const play=m.media_type==='video'?'<svg class="med-play" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>':'';
    const picture=m.file?'<img data-file="'+escapeHtml(m.file)+'" alt="'+escapeHtml(m.caption||'')+'">':
      '<svg viewBox="0 0 1 1"><defs><linearGradient id="'+gid+'" x1="0" y1="0" x2="1" y2="1">'+
      '<stop offset="0%" stop-color="'+escapeHtml(m.gradient_from)+'"/><stop offset="100%" stop-color="'+escapeHtml(m.gradient_to)+'"/>'+
      '</linearGradient></defs><rect width="1" height="1" fill="url(#'+gid+')"/></svg>';
    return '<div class="med-item" data-ratio="'+(m.width/m.height||1)+'" data-id="'+escapeHtml(m.id)+'" data-album="'+escapeHtml(m.album||'')+'" data-media="'+escapeHtml(m.media_type)+'" data-mine="'+(m.is_mine?'1':'0')+'" onclick="openMedDetail(this)">'+
      picture+badge+
      '<div class="med-over">'+play+'<div class="med-uploader">'+
      '<div class="med-uploader-av" style="background:'+escapeHtml(m.uploader_color)+'">'+escapeHtml(m.uploader_initials)+'</div>'+escapeHtml(m.uploader_name)+
      '</div></div></div>';
  }).join('');
  renderMediaAlbums();
  applyMediaFilter();
  if(document.getElementById('page-media').classList.contains('active')) loadMediaFiles();
}
function applyMediaFilter(){
  applyCollectionFilter(document.getElementById('mediaGrid'),'.med-item',function(el){
    if(mediaAlbum&&el.dataset.album!==mediaAlbum) return false;
    if(mediaFilter==='all') return true;
    if(mediaFilter==='mine') return el.dataset.mine==='1';
    return el.dataset.media===mediaFilter;
  },mediaFilter==='mine'?'You have not uploaded anything yet.':'Nothing here yet.');
  layoutMedia();
}
/* Rows of whole photos: every row fills the width, and each photo keeps its own shape.
   Of all the ways to break the list into rows, this takes the one whose heights are closest to the target. */
function layoutMedia(){
  const grid=document.getElementById('mediaGrid'), width=Math.floor(grid.getBoundingClientRect().width);   /* clientWidth can round up, and the last photo of a row no longer fits */
  if(!width) return;
  const items=Array.from(grid.querySelectorAll('.med-item')).filter(function(el){return el.style.display!=='none';});
  const ratio=items.map(function(el){return Number(el.dataset.ratio)||1;});
  const gap=4, target=width<600?150:270;
  const best=[{cost:0}];
  for(let end=1;end<=items.length;end++){
    let sum=0;
    for(let start=end-1;start>=0;start--){
      sum+=ratio[start];
      const height=(width-gap*(end-start-1))/sum, cost=best[start].cost+Math.pow(Math.log(height/target),2);
      if(!best[end]||cost<best[end].cost) best[end]={cost:cost,start:start,height:height};
      if(height<target/3) break;
    }
  }
  for(let end=items.length;end>0;end=best[end].start){
    /* one or two photos alone would otherwise be blown up to fill the page */
    const height=Math.min(best[end].height,target*2);
    for(let i=best[end].start;i<end;i++){
      items[i].style.width=Math.floor(ratio[i]*height*100)/100-.01+'px';
      items[i].style.height=height+'px';
    }
  }
}
/* also runs when the page is opened, since a hidden page has no width */
new ResizeObserver(layoutMedia).observe(document.getElementById('mediaGrid'));
function filterMedia(kind,btn){
  mediaFilter=kind;
  document.querySelectorAll('#page-media .tab[data-g="med"]').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyMediaFilter();
}

/* ── Calendar events ── */
let calFilter='all';
function filterCalEvents(cat,btn){
  calFilter=cat;
  document.querySelectorAll('#page-calendar .tab[data-g="cal"]').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyCalFilter();
}
function applyCalFilter(){
  const month=isoDate(new Date(calYear,calMonth,1)).slice(0,7);
  const day=calSelectedDay?month+'-'+String(calSelectedDay).padStart(2,'0'):null;
  let shown=0;
  document.querySelectorAll('#calEvents .ev-row').forEach(function(r){
    const ok=(calFilter==='all'||r.dataset.cat===calFilter)&&(day?r.dataset.date===day:r.dataset.date.slice(0,7)===month);
    r.style.display=ok?'':'none';
    if(ok) shown++;
  });
  document.getElementById('calEventsHd').textContent=(day?MONTH_NAMES[calMonth]+' '+calSelectedDay+', ':MONTH_NAMES[calMonth]+' ')+calYear;
  const empty=document.getElementById('calEventsEmpty');
  empty.textContent=day?'No events on this day.':calFilter==='all'?'No events this month.':'No events of this kind this month.';
  empty.style.display=shown?'none':'';
}

/* ── HelpDesk Lost & Found ── */
let lfFilter='all';
function filterLF(status,btn){
  lfFilter=status;
  document.querySelectorAll('#page-helpdesk .tab[data-g="lf"]').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyLFFilter();
}
function applyLFFilter(){
  applyCollectionFilter(document.getElementById('lfList'),'.lf-item',
    function(i){return lfFilter==='all'||i.dataset.status===lfFilter;},
    'Nothing reported in this category right now.');
}

/* ── Career vacancies ── */
let jobFilter='all';
function filterJobs(kind,btn){
  jobFilter=kind;
  document.querySelectorAll('#page-career .tab[data-g="jobs"]').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyJobFilter();
}
function applyJobFilter(){
  applyCollectionFilter(document.getElementById('jobList'),'.job-item',
    function(j){return jobFilter==='all'||j.dataset.job===jobFilter;},
    'No vacancies in this category right now.');
}

/* ── Calendar events ── */
function eventDate(e){ return new Date(e.year,MONTH_ABBR.indexOf(e.month_abbr),e.day); }
function openCalendarEvent(id){
  const e=(DB.calendar_events||[]).find(function(x){return x.id===id;});
  if(!e) return;
  if(e.link_page){ showPage(e.link_page); if(e.link_tab) goToJournal(e.link_tab); return; }
  openModal(e.title,'<div class="td-bio">'+escapeHtml(e.day+' '+e.month_abbr+' '+e.year+' · '+e.time_label)+(e.detail?'<br>'+escapeHtml(e.detail):'')+
    (e.link_url?'<br><a href="'+escapeHtml(e.link_url)+'" target="_blank" rel="noopener">Read the announcement</a>':'')+'</div>');
}
function renderCalendarEvents(){
  document.getElementById('calEvents').innerHTML='';
  (DB.calendar_events||[]).forEach(function(e){
    /* a class belongs to one group; everything else is campus-wide */
    if(e.group_code&&e.group_code!==ME.group) return;
    const row=calRow(eventDate(e),e.title,e.time_label,e.accent_color,e.category);
    row.onclick=function(){openCalendarEvent(e.id);};
  });
  renderWeekAhead();
  renderMyCalendar();
  renderMainCalendar();
  renderMapEvents();
}

/* ── Journal announcements ── */

/* ── Lost & Found ── */
function renderLostFound(){
  document.getElementById('lfList').innerHTML=sharedPosts('lost_found').map(function(p){
    const d=p.doc, mine=isMe(p.owner);
    return '<div class="lf-item" data-status="'+escapeHtml(d.type)+'"><div class="lf-thumb">'+(LF_ICONS[d.category]||'📦')+'</div><div class="lf-body">'+
      '<div class="lf-hd"><div class="lf-title">'+escapeHtml(d.title)+'</div><span class="pill '+(p.status||d.type==='Found'?'p-green':'p-red')+'">'+escapeHtml(p.status||d.type)+'</span></div>'+
      '<div class="lf-meta">📍 '+escapeHtml(d.location+(d.date?' · '+sharedDay(d.date+'T12:00'):''))+'</div><div class="lf-desc">'+escapeHtml(d.description||'')+'</div>'+
      '<div class="lf-foot"><div class="lf-poster">Posted by '+escapeHtml(mine?'you':sharedName(p.owner))+(p.status?' · Handled by '+escapeHtml(sharedName(p.by)):'')+'</div>'+
      /* the person who posted it is the one who knows; nothing is left to do once the desk has closed it */
      (mine?takeBack(p):p.status?'':'<button class="pg-action-outline" onclick="openDirectChat('+jsArg(p.owner)+')">'+(d.type==='Lost'?'I found this':'This is mine')+'</button>')+
      '</div></div></div>';
  }).join('');
  applyLFFilter();
}

/* ── Vacancies ── */
function renderJobs(){
  const host=document.getElementById('jobList');
  if(!host) return;
  host.innerHTML='';
  (DB.jobs||[]).filter(function(j){return notPast(j.deadline);}).forEach(function(j){
    const el=document.createElement('div');
    el.className='job-item'; el.dataset.job=j.job_type;
    el.innerHTML='<div class="job-hd"><div class="job-logo"></div>'+
      '<div class="job-info"><div class="job-title"></div><div class="job-company"></div><div class="job-tags"></div></div>'+
      '<div class="job-save'+(myMark('job',j.id)?' saved':'')+'" aria-label="Save this vacancy" aria-pressed="'+!!myMark('job',j.id)+'" onclick="toggleSaveJob('+jsArg(j.id)+')"><svg viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/></svg></div></div>'+
      '<div class="job-desc"></div>'+
      '<div class="job-foot"><div class="job-deadline"></div>'+(j.link_url?'<a class="pg-action-outline" href="'+escapeHtml(j.link_url)+'" target="_blank" rel="noopener noreferrer">Apply</a>':'')+'<button class="jbtn join" onclick="switchCDCTab(\'chat\')">Ask the Career Centre</button></div>';
    const logo=el.querySelector('.job-logo');
    logo.style.background=j.logo_gradient; logo.textContent=j.logo_letter;
    el.querySelector('.job-title').textContent=j.title;
    el.querySelector('.job-company').textContent=j.company;
    const tags=el.querySelector('.job-tags');
    (j.tags||[]).forEach(function(t){
      const s=document.createElement('span'); s.className='pill '+t.cls; s.textContent=t.text; tags.appendChild(s);
    });
    el.querySelector('.job-desc').textContent=j.description;
    el.querySelector('.job-deadline').textContent=j.deadline_label;
    host.appendChild(el);
  });
  applyJobFilter();
}

/* ── Students' Union ── */
function renderSUTeam(){
  const host=document.getElementById('suTeamList');
  if(!host) return;
  host.innerHTML=(DB.su_team||[]).length?'':'<div class="cv-pv-empty">The team has not been added yet.</div>';
  (DB.su_team||[]).forEach(function(m){
    const el=document.createElement('div');
    el.className='on-item on-item-link';
    el.innerHTML='<div class="on-av"></div><div><div class="on-name"></div><div class="on-st"></div></div>';
    const av=el.querySelector('.on-av'); av.style.cssText=avatarStyle(m.gradient); av.textContent=m.initials;
    el.querySelector('.on-name').textContent=m.name;
    el.querySelector('.on-st').textContent=m.role;
    el.onclick=function(){openDirectChat(m.id);};
    host.appendChild(el);
  });
}
function renderSUElections(){
  const host=document.getElementById('suElectionsList');
  if(!host) return;
  host.innerHTML=(DB.su_elections||[]).length?'':'<div class="cv-pv-empty">No elections have been recorded yet.</div>';
  (DB.su_elections||[]).forEach(function(e){
    const card=document.createElement('div');
    card.className='elect-card';
    card.innerHTML='<div class="elect-year"></div>'+
      '<div class="on-item"><div class="on-av"></div><div><div class="on-name"><span class="win-name"></span> '+
      '<span class="pill p-green">🏆 Winner</span></div><div class="on-st"></div></div></div>'+
      '<div class="elect-also"><b>Also stood:</b> <span class="also-txt"></span></div>';
    card.querySelector('.elect-year').textContent=e.year_label;
    const av=card.querySelector('.on-av'); av.style.cssText=avatarStyle(e.winner_gradient); av.textContent=e.winner_initials;
    card.querySelector('.win-name').textContent=e.winner_name;
    card.querySelector('.on-st').textContent=e.ticket_name;
    card.querySelector('.also-txt').textContent=e.also_stood;
    host.appendChild(card);
  });
}
function renderSUTickets(){
  const host=document.getElementById('suTicketsList');
  if(!host) return;
  const open=(DB.su_tickets||[]).filter(function(t){return notPast(t.date);});
  host.innerHTML=open.length?'':'<div class="cv-pv-empty">No tickets are on sale right now.</div>';
  open.forEach(function(t){
    const card=document.createElement('div');
    card.className='fund-card';
    card.innerHTML='<div class="fund-hd"><div class="fund-emoji"></div><div><div class="fund-title"></div><div class="fund-org"></div></div></div>'+
      '<div class="fund-desc"></div>'+
      '<div class="fund-foot"><div class="ticket-price"></div><div class="ticket-qty">'+
      '<button class="ticket-qty-btn" onclick="changeTicketQty(this,-1)">−</button>'+
      '<span class="ticket-qty-val">1</span>'+
      '<button class="ticket-qty-btn" onclick="changeTicketQty(this,1)">+</button>'+
      '<button class="jbtn join"></button></div></div>';
    card.querySelector('.fund-emoji').textContent=t.emoji;
    card.querySelector('.fund-title').textContent=t.title;
    const left=t.capacity?Math.max(0,t.capacity-(SHARED.sold[t.id]||0)):null;
    card.querySelector('.fund-org').textContent=t.when_label+(left===null?'':left?' · '+left+' left':' · Sold out');
    card.querySelector('.fund-desc').textContent=t.description;
    card.querySelector('.ticket-price').textContent=t.price_label;
    const buy=card.querySelector('.jbtn');
    buy.textContent=left===0?'Sold out':'Reserve'; buy.disabled=left===0;
    buy.onclick=function(){ reserveTicket(buy,t); };
    host.appendChild(card);
  });
}

/* ════════════════════════════════════════════════════════════
   STUDY & REVISE
   ════════════════════════════════════════════════════════════ */
function switchStudyTab(name){switchTab('#page-study','svc-tab-content','study','study-',name);}

const COURSE_SHORT={
  'Strategic Management':'Strategy','Corporate Finance':'Finance','Marketing Fundamentals':'Marketing',
  'Business Analytics':'Analytics','Business Economics':'Economics','Business Law & Ethics':'Law'
};

/* ── Materials (filter by kind + course) ── */
let matKind='all', matCourse='all';
function renderMaterials(){
  const grid=document.getElementById('materialsList');
  if(!grid) return;
  grid.innerHTML=(DB.study_materials||[]).map(function(m){
    return '<div class="st-card" data-kind="'+escapeHtml(m.kind)+'" data-course="'+escapeHtml(m.course)+'">'+
      '<div class="st-top"><div class="st-ico" style="background:'+escapeHtml(m.color)+'">'+escapeHtml(m.emoji)+'</div>'+
      '<div><div class="st-course">'+escapeHtml(COURSE_SHORT[m.course]||m.course)+'</div>'+
      '<div class="st-title">'+escapeHtml(m.title)+'</div></div></div>'+
      '<div class="st-desc">'+escapeHtml(m.description)+'</div>'+
      '<div class="st-foot"><span class="st-meta">'+escapeHtml(m.format)+' · '+escapeHtml(m.meta)+'</span>'+
      '<button class="pg-action-outline" onclick="openMaterial(this)">Open</button></div></div>';
  }).join('');
  renderMatChips();
  applyMatFilter();
}
function renderMatChips(){
  const box=document.getElementById('matCourseChips');
  if(!box) return;
  const courses=['all'].concat([...new Set((DB.study_materials||[]).map(function(m){return m.course;}))]);
  box.innerHTML=courses.map(function(c){
    return '<div class="chip-f'+(c===matCourse?' active':'')+'" onclick="filterMaterialsCourse('+jsArg(c)+',this)">'+
      (c==='all'?'All courses':escapeHtml(c))+'</div>';
  }).join('');
}
function applyMatFilter(){
  applyCollectionFilter(document.getElementById('materialsList'),'.st-card',function(el){
    return (matKind==='all'||el.dataset.kind===matKind)&&(matCourse==='all'||el.dataset.course===matCourse);
  },'No materials match this filter yet.');
}
function filterMaterials(kind,btn){
  matKind=kind;
  document.querySelectorAll('#matKindTabs .tab').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyMatFilter();
}
function filterMaterialsCourse(course,btn){
  matCourse=course;
  document.querySelectorAll('#matCourseChips .chip-f').forEach(function(c){c.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyMatFilter();
}
function openMaterial(btn){
  const card=btn.closest('.st-card');
  const title=card.querySelector('.st-title').textContent;
  const desc=card.querySelector('.st-desc').textContent;
  const meta=card.querySelector('.st-meta').textContent;
  openModal(title,'<div class="pg-sub" style="margin:0 0 var(--sp-1)">'+escapeHtml(meta)+'</div>'+
    '<div class="td-bio">'+escapeHtml(desc)+'</div>'+
    '<div class="pg-sub" style="margin:var(--sp-1h) 0 0">The file has not been added to the portal yet. Look for it in Moodle.</div>');
}

/* ── Flashcards ── */
function renderFlashDecks(){
  const grid=document.getElementById('flashDecksList');
  if(!grid) return;
  grid.innerHTML=(DB.flashcard_decks||[]).map(function(d){
    const n=(DB.flashcards||[]).filter(function(c){return c.deck_id===d.id;}).length;
    return '<div class="st-card clickable" onclick="openDeck('+jsArg(d.id)+')">'+
      '<div class="st-top"><div class="st-ico" style="background:'+escapeHtml(d.color)+'">'+escapeHtml(d.emoji)+'</div>'+
      '<div><div class="st-course">'+escapeHtml(COURSE_SHORT[d.course]||d.course)+'</div>'+
      '<div class="st-title">'+escapeHtml(d.title)+'</div></div></div>'+
      '<div class="st-desc">'+escapeHtml(d.description)+'</div>'+
      '<div class="st-foot"><span class="st-meta">'+n+' cards</span><span class="st-tag">Study</span></div></div>';
  }).join('');
}
let deckCards=[], deckPos=0;
function openDeck(deckId){
  const deck=(DB.flashcard_decks||[]).find(function(d){return d.id===deckId;});
  deckCards=(DB.flashcards||[]).filter(function(c){return c.deck_id===deckId;});
  deckPos=0;
  if(!deck||!deckCards.length) return;
  openModal(deck.title,
    '<div class="flash-viewer">'+
      '<div class="flash-stage"><div class="flash-card" id="flashCard" onclick="flipFlash()">'+
        '<div class="flash-face flash-front"><div class="flash-label">Term</div><div class="flash-text" id="flashFront"></div><div class="st-meta">tap to flip</div></div>'+
        '<div class="flash-face flash-back"><div class="flash-label">Definition</div><div class="flash-text" id="flashBack"></div></div>'+
      '</div></div>'+
      '<div class="flash-nav"><button class="pg-action-outline" onclick="stepFlash(-1)">‹ Prev</button>'+
        '<span class="flash-count" id="flashCount"></span>'+
        '<button class="pg-action-outline" onclick="stepFlash(1)">Next ›</button></div>'+
    '</div>');
  showFlash();
}
function showFlash(){
  const c=deckCards[deckPos];
  document.getElementById('flashCard').classList.remove('flipped');
  document.getElementById('flashFront').textContent=c.front;
  document.getElementById('flashBack').textContent=c.back;
  document.getElementById('flashCount').textContent=(deckPos+1)+' / '+deckCards.length;
}
function flipFlash(){ document.getElementById('flashCard').classList.toggle('flipped'); }
function stepFlash(d){
  deckPos=(deckPos+d+deckCards.length)%deckCards.length;
  showFlash();
}

/* ── Practice: quizzes + exams ── */
/* The Quiz page's featured quiz renders from data, so its advertised question
   count can never drift from the questions it actually asks. */
function renderFeaturedQuiz(){
  const box=document.getElementById('quizFeatured');
  if(!box) return;
  /* the newest one that has questions */
  const q=(DB.academic_quizzes||[]).filter(function(x){return x.kind==='general'&&(DB.quiz_questions||[]).some(function(y){return y.quiz_id===x.id;});}).pop();
  box.style.display=q?'':'none';
  if(!q) return;
  const n=(DB.quiz_questions||[]).filter(function(x){return x.quiz_id===q.id;}).length;
  box.innerHTML='<div style="padding:var(--sp-1h) var(--sp-2) var(--sp-2h)">'+
    '<div class="quiz-hero"><div>'+
      '<div class="issue-num">'+escapeHtml(q.week_label||"This week's quiz")+'</div>'+
      '<div class="card-title" style="margin-top:var(--sp-h)">'+escapeHtml(q.title)+'</div></div>'+
      '<div class="pg-action" onclick="startAcademicQuiz('+jsArg(q.id)+')">Start quiz</div></div>'+
    '<div class="quiz-meta-row">'+
      '<div class="quiz-meta"><b>'+n+'</b>Questions</div>'+
      '<div class="quiz-meta"><b>'+escapeHtml(q.duration_label||'—')+'</b>Duration</div>'+
      '<div class="quiz-meta"><b>'+markCount('quiz',q.id)+'</b>Played</div>'+
      '<div class="quiz-meta"><b>'+escapeHtml(q.prize_label||'—')+'</b>Top prize</div>'+
    '</div></div>';
}
/* Leaderboard renders from data so a finished quiz can actually move it. */
function renderQuizLeaderboard(){
  const box=document.getElementById('quizLeaderboard');
  if(!box) return;
  const people={};
  (DB.people||[]).forEach(function(p){people[p.id]=p;});
  const rows=SHARED.scores;
  box.innerHTML=rows.map(function(r,i){
    const p=people[r.account_id]||accountFor(r.account_id)||{name:r.account_id,initials:'?'};
    const me=isMe(r.account_id);
    const av=avatarStyle(p.avatar_gradient);
    return '<div class="lb-row'+(i<3?' top':'')+(me?' me':'')+'">'+
      '<div class="lb-rank">'+(i+1)+'</div>'+
      '<div class="on-av"'+faceAttr(r.account_id)+' style="'+escapeHtml(av)+'">'+facePhoto(r.account_id)+escapeHtml(p.initials||'')+'</div>'+
      '<div class="lb-name">'+escapeHtml(p.name)+(me?'<span class="lb-you">You</span>':'')+'</div>'+
      '<div class="lb-score">'+r.points+' pts</div></div>';
  }).join('')||'<div class="cv-pv-empty">Nobody has scored yet. Play a quiz to be the first.</div>';
}
function renderQuizzes(){
  const grid=document.getElementById('quizzesList');
  if(!grid) return;
  /* Study & Revise lists course quizzes; the club's general quiz lives on the Quiz page */
  grid.innerHTML=(DB.academic_quizzes||[]).filter(function(q){return q.kind!=='general';}).map(function(q){
    const n=(DB.quiz_questions||[]).filter(function(x){return x.quiz_id===q.id;}).length;
    return '<div class="st-card clickable" onclick="startAcademicQuiz('+jsArg(q.id)+')">'+
      '<div class="st-top"><div class="st-ico" style="background:'+escapeHtml(q.color)+'">'+escapeHtml(q.emoji)+'</div>'+
      '<div><div class="st-course">'+escapeHtml(COURSE_SHORT[q.course]||q.course)+'</div>'+
      '<div class="st-title">'+escapeHtml(q.title)+'</div></div></div>'+
      '<div class="st-desc">'+escapeHtml(q.description)+'</div>'+
      '<div class="st-foot"><span class="st-meta">'+n+' questions</span><span class="st-tag">'+escapeHtml(q.difficulty)+'</span></div></div>';
  }).join('');
}
function renderExams(){
  const grid=document.getElementById('examsList');
  if(!grid) return;
  grid.innerHTML=(DB.practice_exams||[]).map(function(e){
    return '<div class="st-card">'+
      '<div class="st-top"><div class="st-ico" style="background:'+escapeHtml(e.color)+'">'+escapeHtml(e.emoji)+'</div>'+
      '<div><div class="st-course">'+escapeHtml(COURSE_SHORT[e.course]||e.course)+'</div>'+
      '<div class="st-title">'+escapeHtml(e.title)+'</div></div></div>'+
      '<div class="st-desc">'+escapeHtml(e.description)+'</div>'+
      '<div class="st-foot"><span class="st-meta">'+escapeHtml(e.duration_label)+' · '+e.question_count+' Q</span>'+
      '<button class="pg-action-outline" data-exam="'+escapeHtml(e.id)+'" onclick="startExam(this)">Open</button></div>'+
      '<span class="st-tag" style="align-self:flex-start;background:'+(e.kind==='demo_exam'?'var(--red-lt);color:var(--red)':'var(--blue-lt);color:var(--blue)')+'">'+(e.kind==='demo_exam'?'Demo exam':'Practice test')+'</span></div>';
  }).join('');
}
function startExam(btn){
  const e=(DB.practice_exams||[]).find(function(x){return x.id===btn.dataset.exam;});
  const quiz=(DB.academic_quizzes||[]).find(function(q){return q.kind!=='general'&&q.course===e.course;});
  openModal(e.title,'<div class="td-bio">The questions of this paper have not been added to the portal yet.'+(quiz?' You can practise the same course with a short quiz.':'')+'</div>'+
    (quiz?'<button class="pg-action" style="margin-top:var(--sp-1h)" onclick="startAcademicQuiz('+jsArg(quiz.id)+')">Start the '+escapeHtml(quiz.title)+' quiz</button>':''));
}

/* quiz runner (shared by Journal quiz too) */
let quizItems=[], quizIndex=0, quizScore=0, quizTitle='', quizPlayed='';
function startAcademicQuiz(quizId){
  const quiz=(DB.academic_quizzes||[]).find(function(q){return q.id===quizId;});
  quizItems=(DB.quiz_questions||[]).filter(function(x){return x.quiz_id===quizId;})
    .map(function(x){return {q:x.question,a:x.options,correct:x.correct_index};});
  quizTitle=quiz?quiz.title:'Quiz';
  quizIndex=0; quizScore=0; quizPlayed=quizId;
  renderQuizItem();
}
function renderQuizItem(){
  if(quizIndex>=quizItems.length){
    /* ten points a correct answer; only the best result of each quiz counts, so playing again cannot pile them up */
    const earned=quizScore*10, better=earned>myMark('quiz',quizPlayed);
    if(better) shareOr({do:'mark',kind:'quiz',item:quizPlayed,value:earned});
    openModal(quizTitle+' — complete',
      '<div class="td-bio">You scored <b>'+quizScore+' / '+quizItems.length+'</b>'+
      (better?' — <b>'+earned+' pts</b> on the campus leaderboard.':earned?'. Your best result is '+myMark('quiz',quizPlayed)+' pts, and that is the one that counts.':'.')+'</div>'+
      '<div class="pg-action" style="width:100%;justify-content:center;margin-top:var(--sp-1h)" onclick="closeModal();showPage(\'quiz\')">View leaderboard</div>');
    addNotification('🧠','You scored '+quizScore+'/'+quizItems.length+' on '+quizTitle+(better?' ('+earned+' pts)':''),function(){showPage('quiz');});
    return;
  }
  const it=quizItems[quizIndex];
  openModal(quizTitle+' · '+(quizIndex+1)+' of '+quizItems.length,
    '<div class="td-bio" style="margin-bottom:var(--sp-1h)">'+escapeHtml(it.q)+'</div>'+
    it.a.map(function(opt,i){return '<div class="on-item on-item-link" onclick="answerQuizItem('+i+')"><div>'+escapeHtml(opt)+'</div></div>';}).join(''));
}
function answerQuizItem(i){
  if(i===quizItems[quizIndex].correct) quizScore++;
  quizIndex++;
  renderQuizItem();
}

/* ── Podcasts ── */
function renderPodcasts(){
  const box=document.getElementById('podcastsList');
  if(!box) return;
  box.innerHTML=(DB.study_podcasts||[]).map(function(p){
    return '<div class="pod-item" data-id="'+escapeHtml(p.id)+'">'+
      '<div class="pod-play" style="background:'+escapeHtml(p.color)+';cursor:default">'+escapeHtml(p.emoji||'🎧')+'</div>'+
      '<div class="pod-body"><div class="pod-title">'+escapeHtml(p.title)+'</div>'+
      '<div class="pod-meta">'+escapeHtml(COURSE_SHORT[p.course]||p.course)+' · '+escapeHtml(p.episode_label)+' · '+escapeHtml(p.duration_label)+' · '+escapeHtml(p.host)+'</div>'+
      (p.audio_url?'<audio controls preload="none" style="width:100%" src="'+escapeHtml(p.audio_url)+'"></audio>':'<div class="pod-meta">The recording has not been added yet.</div>')+'</div></div>';
  }).join('');
}

/* ── Revision sessions + requests ── */
let revKind='all';
const REV_KIND={
  revision:{cls:'official',label:'Official'},
  club_session:{cls:'club',label:'Club session'},
  su_session:{cls:'su',label:'SU'}
};
function renderRevisionSessions(){
  const box=document.getElementById('revSessionsList');
  if(!box) return;
  box.innerHTML=(DB.revision_sessions||[]).filter(function(s){return notPast(s.date);}).map(function(s){
    const dow=(s.date_label.split(',')[0]||'').trim();
    const mine=!!myMark('seat',s.id), left=s.capacity-markCount('seat',s.id), full=left<=0&&!mine;
    const rk=REV_KIND[s.kind]||REV_KIND.revision;
    return '<div class="rev-item" data-kind="'+escapeHtml(s.kind)+'">'+
      '<div class="rev-date"><div class="rev-dow">'+escapeHtml(dow)+'</div><div class="rev-day" style="color:'+escapeHtml(s.color)+'">'+s.day+'</div></div>'+
      '<div class="rev-body"><div class="rev-title">'+escapeHtml(s.title)+'</div>'+
      '<div class="rev-meta">'+escapeHtml(s.time_label)+' · '+escapeHtml(s.location)+'</div>'+
      '<div class="rev-sub">'+escapeHtml(s.host_name)+' · '+escapeHtml(COURSE_SHORT[s.course]||s.course)+'</div>'+
      '<div class="rev-foot">'+
        '<span class="rev-kind '+rk.cls+'">'+rk.label+'</span>'+
        '<span class="rev-seats">'+(left<=0?'Full':left+' seats left')+'</span>'+
        '<button class="jbtn '+(full||mine?'joined':'join')+'" onclick="registerRevision('+jsArg(s.id)+')"'+(full?' disabled style="opacity:.6;cursor:default"':'')+'>'+(full?'Full':mine?'✓ Registered':'Register')+'</button>'+
      '</div></div></div>';
  }).join('');
  applyRevFilter();
}
function applyRevFilter(){
  applyCollectionFilter(document.getElementById('revSessionsList'),'.rev-item',
    function(el){return revKind==='all'||el.dataset.kind===revKind;},
    'No sessions of this kind scheduled yet.');
}
function filterRevisions(kind,btn){
  revKind=kind;
  document.querySelectorAll('#revKindTabs .tab').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyRevFilter();
}
async function registerRevision(id){
  const s=(DB.revision_sessions||[]).find(function(x){return x.id===id;}), on=!myMark('seat',id);
  if(await shareOr({do:'mark',kind:'seat',item:id,value:on?1:0})&&on) addNotification('🗓️','You registered for "'+s.title+'"',function(){showPage('study');switchStudyTab('revisions');});
}
function renderRevisionRequests(){
  document.getElementById('revRequestsList').innerHTML=byVotes('revision').map(function(p){
    return '<div class="req-item">'+voteBox(p.id)+
      '<div class="req-body"><div class="req-target">'+escapeHtml(p.doc.target)+'</div><div class="req-topic">'+escapeHtml(p.doc.topic||'')+'</div></div>'+
      '<div style="text-align:right;flex-shrink:0"><div class="req-scope">'+escapeHtml(SCOPE_LABEL[p.doc.scope]||'')+'</div>'+answerPill(p.status,'Open')+
      (isMe(p.owner)?'<br>'+takeBack(p):'')+'</div></div>';
  }).join('')||'<div class="cv-pv-empty">No requests yet.</div>';
}
async function submitRevisionRequest(){
  const val=function(id){ return document.getElementById(id).value.trim(); }, target=val('reqTarget');
  if(missing('reqTarget')) return;
  if(!await shareOr({do:'post',kind:'revision',doc:{scope:val('reqScope'),target:target,topic:val('reqTopic')}})) return;
  document.getElementById('reqTarget').value='';
  document.getElementById('reqTopic').value='';
  addNotification('📨','Your revision request for "'+target+'" was sent to the Students\' Union',function(){showPage('study');switchStudyTab('revisions');});
}

/* ── Lecturers ── */
function renderLecturers(){
  const grid=document.getElementById('lecturersList');
  if(!grid) return;
  grid.innerHTML=(DB.lecturers||[]).map(function(l){
    return '<div class="st-card">'+
      '<div class="st-top"><div class="st-ico" style="background:'+escapeHtml(l.gradient)+'">'+escapeHtml(l.initials)+'</div>'+
      '<div><div class="st-title">'+escapeHtml(l.name)+'</div><div class="st-course">'+escapeHtml(l.title)+'</div></div></div>'+
      '<div class="st-desc">📧 '+escapeHtml(l.email)+'<br>📍 '+escapeHtml(l.office)+'<br>🕑 '+escapeHtml(l.office_hours)+'</div>'+
      '<div class="st-foot"><span class="st-meta">'+escapeHtml(l.course)+'</span>'+
      '<a class="pg-action-outline" href="mailto:'+escapeHtml(String(l.email).split('@').map(encodeURIComponent).join('@'))+'">Email</a></div></div>';
  }).join('')||'<div class="cv-pv-empty">No lecturers have been added yet.</div>';
}

/* ── Jeopardy ── */
let jeoRoom=null;      /* the room this board plays for */
function renderJeopardyRooms(){
  const color={Strategy:'#25356F','Corporate Finance':'#16A34A',Marketing:'#7C3AED',Analytics:'#0EA5E9'};
  const rooms=sharedPosts('room');
  if(jeoRoom&&!rooms.some(function(r){return r.id===jeoRoom;})) jeoRoom=null;
  document.getElementById('jeoRoomsList').innerHTML=rooms.map(function(r){
    const players=SHARED.rooms[r.id]||[], inside=players.some(function(x){return isMe(x.user);}), mine=isMe(r.owner);
    return '<div class="st-card">'+
      '<div class="st-top"><div class="st-ico" style="background:'+(color[r.doc.theme]||'#1E293B')+'">🎯</div>'+
      '<div><div class="st-title">'+escapeHtml(r.doc.name)+'</div><div class="st-course">'+escapeHtml((r.doc.theme||'Mixed')+' · host '+(mine?'you':sharedName(r.owner)))+'</div></div></div>'+
      '<div class="st-desc">'+players.slice(0,8).map(function(x){ return escapeHtml((isMe(x.user)?'You':shortName(sharedName(x.user)))+' '+x.points); }).join(' · ')+'</div>'+
      '<div class="st-foot"><span class="jeo-room-players">'+(r.doc.open==='yes'?'':'<span class="st-tag">Code '+roomCode(r)+'</span>')+' 👥 '+players.length+'</span>'+
      (mine?'<button class="msg-link danger" onclick="removeMine('+jsArg(r.id)+')">Close room</button>':inside?'<button class="msg-link" onclick="shareOr({do:\'leaveRoom\',id:'+jsArg(r.id)+'})">Leave</button>':'')+
      (jeoRoom===r.id?'<span class="st-tag">Playing</span>':'<button class="jbtn join" onclick="joinRoom('+jsArg(r.id)+')">'+(inside?'Play':'Join')+'</button>')+'</div></div>';
  }).join('')||'<div class="cv-pv-empty">No open rooms right now. Create one to start a game.</div>';
  document.getElementById('jeoBoardName').textContent=jeoRoom?'Board for '+sharedPost(jeoRoom).doc.name:'Solo board';
}
/* the first six characters of a private room's id; the server opens the room for them */
function roomCode(r){ return r.id.slice(0,6).toUpperCase(); }
/* A new board, and the points on it are shown to everyone in the room. */
async function joinRoom(id){
  if(!await shareOr({do:'mark',kind:'room',item:id,value:0})) return;
  jeoRoom=id; jeoScore=0; jeoDone={};
  renderJeopardyRooms(); renderJeopardyBoard();
}
function openCreateRoom(){
  openModal('Create a Jeopardy room',
    '<div class="form-row"><label class="form-label">Room name</label><input class="form-input" id="roomName" type="text" placeholder="e.g. Finance Finals Face-off"></div>'+
    '<div class="form-row"><label class="form-label">Theme</label><select class="form-select" id="roomTheme"><option>Strategy</option><option>Corporate Finance</option><option>Marketing</option><option>Analytics</option><option>Mixed</option></select></div>'+
    '<div class="form-row"><label class="form-label">Visibility</label><select class="form-select" id="roomVis"><option value="public">Public — anyone can join</option><option value="private">Private — join by code</option></select></div>'+
    '<div class="pg-action" style="width:100%;justify-content:center" onclick="createRoom()">Create room</div>');
}
async function createRoom(){
  const val=function(id){ return document.getElementById(id).value.trim(); }, name=val('roomName'), open=val('roomVis')==='public';
  if(missing('roomName')) return;
  if(!await shareOr({do:'post',kind:'room',doc:{name:name,theme:val('roomTheme'),open:open?'yes':''}})) return;
  const r=myPosts('room')[0];
  await joinRoom(r.id);
  closeModal();
  if(open) return addNotification('🎯','Your public room "'+name+'" is open for two days',function(){showPage('study');switchStudyTab('jeopardy');});
  openModal('Private room created',
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Share this code so friends can join "'+escapeHtml(name)+'". The room is open for two days.</div>'+
    '<div class="login-help-creds"><div><span>Room code</span><b id="newRoomCode">'+roomCode(r)+'</b><button type="button" class="dcc-copy" onclick="copyRoomCode(this)">Copy</button></div></div>');
}
function copyRoomCode(btn){
  const text=document.getElementById('newRoomCode').textContent;
  const done=function(){ btn.textContent='Copied'; btn.classList.add('copied'); setTimeout(function(){btn.textContent='Copy';btn.classList.remove('copied');},1400); };
  if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(function(){legacyCopy(text,done);});
  else legacyCopy(text,done);
}
function openJoinPrivateRoom(){
  openModal('Join a private room',
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Enter the 6-character code a friend shared with you.</div>'+
    '<div class="form-row"><input class="form-input" id="joinCode" type="text" maxlength="6" placeholder="ABC123" style="text-transform:uppercase;letter-spacing:.2em;text-align:center;font-family:\'Space Grotesk\',sans-serif;font-weight:700"></div>'+
    '<div class="pg-action" style="width:100%;justify-content:center" onclick="joinPrivateRoom()">Join room</div><div class="login-error" id="joinErr">No open room has that code.</div>');
}
async function joinPrivateRoom(){
  const code=document.getElementById('joinCode').value.trim(), err=document.getElementById('joinErr');
  if(missing('joinCode')) return;
  const problem=await share({do:'enterRoom',code:code});
  if(problem){ err.textContent=problem; err.classList.add('show'); return; }
  closeModal();
  const r=sharedPosts('room').find(function(x){return roomCode(x)===code.toUpperCase();});
  if(r) joinRoom(r.id);
}

let jeoScore=0, jeoDone={};
function renderJeopardyBoard(){
  const board=document.getElementById('jeoBoard');
  if(!board) return;
  const clues=DB.jeopardy_clues||[];
  const cats=[];
  clues.forEach(function(c){ if(cats.indexOf(c.category)===-1) cats.push(c.category); });
  board.style.gridTemplateColumns='repeat('+cats.length+',minmax(120px,1fr))';
  board.innerHTML=cats.map(function(cat){
    const color=(clues.find(function(c){return c.category===cat;})||{}).category_color||'#25356F';
    const cells=clues.filter(function(c){return c.category===cat;}).sort(function(a,b){return a.points-b.points;})
      .map(function(c){
        const done=jeoDone[c.id];
        return '<div class="jeo-cell'+(done?' done':'')+'" onclick="openClue('+jsArg(c.id)+')">'+(done?'✓':c.points)+'</div>';
      }).join('');
    return '<div class="jeo-col"><div class="jeo-cat" style="background:'+escapeHtml(color)+'">'+escapeHtml(cat)+'</div>'+cells+'</div>';
  }).join('');
  updateJeoScore();
}
function updateJeoScore(){ const el=document.getElementById('jeoScore'); if(el) el.textContent=jeoScore+' pts'; }
function openClue(id){
  const c=(DB.jeopardy_clues||[]).find(function(x){return x.id===id;});
  if(!c||jeoDone[id]) return;
  openModal(c.category+' · '+c.points,
    '<div class="td-bio" style="font-size:var(--fs-xl);text-align:center;margin-bottom:var(--sp-2)">'+escapeHtml(c.clue)+'</div>'+
    '<div id="clueReveal" style="display:none;text-align:center;margin-bottom:var(--sp-1h)"><div class="st-course">Answer</div>'+
      '<div class="flash-text" style="font-size:var(--fs-xl)">'+escapeHtml(c.answer)+'</div></div>'+
    '<div id="clueActions"><div class="pg-action" style="width:100%;justify-content:center" onclick="revealClue('+jsArg(id)+')">Reveal answer</div></div>');
}
function revealClue(id){
  const c=(DB.jeopardy_clues||[]).find(function(x){return x.id===id;});
  document.getElementById('clueReveal').style.display='block';
  document.getElementById('clueActions').innerHTML=
    '<div class="login-help-actions">'+
      '<button class="pg-action" onclick="scoreClue('+jsArg(id)+',true)">I got it (+'+c.points+')</button>'+
      '<button class="pg-action-outline" onclick="scoreClue('+jsArg(id)+',false)">Missed it</button>'+
    '</div>';
}
function scoreClue(id,got){
  const c=(DB.jeopardy_clues||[]).find(function(x){return x.id===id;});
  if(got) jeoScore+=c.points;
  jeoDone[id]=true;
  if(got&&jeoRoom) shareOr({do:'mark',kind:'room',item:jeoRoom,value:jeoScore});
  closeModal();
  renderJeopardyBoard();
}

/* ════════════════════════════════════════════════════════════
   DATA LAYER
   Loads the JSON tables in /data and assembles them into the
   shapes the UI renders from. They are static files today; when
   the Supabase backend lands only fetchTable() changes — every
   shape produced below stays identical, so no UI code moves.
   Table definitions live in docs/SCHEMA.md.
   ════════════════════════════════════════════════════════════ */
/* DB lives in core.js — shared by both pages */
const DATA_TABLES=['config','people','clubs','club_posts','club_team','conversations','messages',
  'library_items','marketplace_items','media_items',
  'calendar_events','journal_posts','lost_found','jobs','su_team','su_elections','su_tickets',
  'study_materials','flashcard_decks','flashcards','academic_quizzes','quiz_questions',
  'practice_exams','study_podcasts','revision_sessions','revision_requests','lecturers',
  'jeopardy_clues','jeopardy_rooms','sport_facilities','sport_classes','communities','radio_tracks','track_requests','radio_chat','quiz_leaderboard','journal_articles','movie_nominees','orgs','org_members','accounts',
  'canteen_weeks','canteen_menu','canteen_services','cafeteria_items','catering_stock',
  'profiles','profile_posts','conversation_members','notifications','library_loans'];

async function loadData(){
  const both=await Promise.all([
    Promise.all(DATA_TABLES.map(fetchTable)),
    fetchBrandSvg('crest-navy.svg'),
    fetchBrandSvg('crest-white.svg')
  ]);
  DATA_TABLES.forEach(function(t,i){DB[t]=both[0][i];});
  DB.all_clubs=DB.clubs;
  BMU_CREST_NAVY=both[1];
  BMU_CREST_WHITE=both[2];
  assembleViews();
}

/* One conversation as the signed-in student sees it, or null if it is not theirs.
   'members' threads need a membership row; 'everyone' is campus-wide; 'support' is open
   to all but starts empty, because each student has a private thread with the desk. */
let myConversations=[];
function conversationForMe(c){
  const members=(DB.conversation_members||[]).filter(function(m){return m.conversation_id===c.id;});
  const mine=members.find(function(m){return isMe(m.account_id);});
  if(c.audience==='members'&&!mine) return null;
  const view=Object.assign({},c,{unread:mine?mine.unread:0});
  if(c.preview_account_id){
    const from=accountFor(c.preview_account_id);
    view.preview=(isMe(c.preview_account_id)?'You':(from?from.name.split(' ')[0]:''))+': '+c.preview;
  }
  if(c.audience==='support'&&!(DB.messages||[]).some(function(m){return m.conversation_id===c.id&&isMe(m.thread_account_id);})){
    view.preview='Say hello 👋'; view.time_label='';
  }
  if(c.category==='personal'){
    const other=members.find(function(m){return !isMe(m.account_id);});
    const p=other&&personById(other.account_id);
    if(p){
      view.other_id=p.id;
      /* the row is written from one side; from the other it is named after its author */
      if(p.name!==c.title){ view.title=p.name; view.icon=p.initials; view.gradient=p.avatar_gradient; view.meta=p.role||p.id; }
    }
  }
  return view;
}

/* Joins the normalized tables into the denormalized shapes the
   render code expects — the same job a Supabase client does after
   a multi-table query. */
function assembleViews(){
  layLists();
  const cfg=DB.config||{};
  const auth=cfg.auth_demo||{};
  LOGIN_CREDENTIALS={id:(auth.student_id||'').toLowerCase(),password:auth.password||''};
  BANNER_PRESETS=cfg.banner_presets||[];
  CUST_COLORS=cfg.avatar_gradients||[];

  assembleClubs();
  ME=buildMe();
  if(!ME) return;   /* bootstrap() sends an unknown session back to sign-in */

  myConversations=(DB.conversations||[]).map(conversationForMe).filter(Boolean);
  chatMessages={};
  myConversations.forEach(function(c){
    chatMessages[c.id]={
      date:c.date_label,
      messages:(DB.messages||[]).filter(function(m){
        /* a support desk is one conversation row but a private thread per student */
        return m.conversation_id===c.id&&(!m.thread_account_id||isMe(m.thread_account_id));
      }).map(function(m){
        return isMe(m.account_id)?{me:true,text:m.text,time:m.time_label}
                        :{sender:m.sender_name,init:m.sender_initials,grad:m.sender_gradient,text:m.text,time:m.time_label};
      })
    };
  });

  bmuDirectory=(DB.people||[]).filter(function(p){return !isMe(p.id);}).map(function(p){
    return {id:p.id,email:p.email,name:p.name,init:p.initials,grad:p.avatar_gradient};
  });

}
function assembleLibrary(){
  libraryCatalog=(DB.library_items||[]).map(function(b){
    const row={id:b.id,emoji:b.emoji,color:b.color,title:b.title,author:b.author,format:b.format,
               tags:b.tags,status:b.status,action:b.action};
    if(b.action==='borrowed'&&!(DB.library_loans||[]).some(function(l){return isMe(l.account_id)&&l.title===b.title;})) row.status='On loan';
    if(b.journal_tab) row.journalTab=b.journal_tab;
    return row;
  });
}
/* also after somebody changed a club or joined one */
function assembleClubs(){
  /* the clubs coordinator's changes, and without the clubs they have hidden */
  DB.clubs=clubsWithEdits().filter(function(c){return !c.hidden;});
  clubsData={};
  DB.clubs.forEach(function(c){
    clubsData[c.id]={
      name:c.name,emoji:c.emoji,gradient:c.gradient,logo_url:c.logo_url,category:c.category,members:c.members,
      desc:c.description,schedule:c.schedule,location:c.location,
      moderates:c.moderates_label?{label:c.moderates_label,tab:c.moderates_tab}:null,
      posts:sharedPosts('club_post').filter(function(p){return p.desk===c.id;}).map(function(p){
        const by=personById(p.owner)||{};
        return {name:sharedName(p.owner),init:by.initials||'',grad:by.avatar_gradient||'var(--navy)',time:sharedTime(p.at),text:p.doc.text};
      }).concat((DB.club_posts||[]).filter(function(p){return p.club_id===c.id;}).map(function(p){return {name:p.author_name,init:p.author_initials,grad:p.author_gradient,time:p.time_label,text:p.text};})),
      team:(DB.club_team||[]).filter(function(t){return t.club_id===c.id;})
        .map(function(t){return {name:t.name,role:t.role,init:t.initials,grad:t.gradient};})
    };
  });
}

/* ── BOOTSTRAP ──
   Everything that used to run at parse time now runs here, once
   the data it depends on has actually loaded. */
/* ── Food on campus ──────────────────────────────────────────────────────────
   Two kitchens, and they do not feed the same people. The Canteen counter serves
   lunch and dinner on weekdays to anyone, paid. Layered on top is a SET menu for
   students living in the dormitory — free, because it is part of the dorm fee — published a
   week ahead as one sheet. That sheet is dinner-only Monday to Friday and adds lunch
   at the weekend, when there are no classes.

   Who sees what matters here: a student who does not live in the dorm has no reason to
   see the residents' sheet and in practice never does, so the page resolves the
   signed-in account and hides the menu behind that rather than showing it to all. */
function foodViewer(){
  const ss=getSession();
  const acct=ss?accountFor(ss.account_id):null;
  /* No session identity (or a staff console session wandering in) → treat as a
     non-resident, which is the safe default: it reveals nothing. */
  return {account:acct, resident:!!acct&&acct.residence==='dorm'};
}
function switchFoodTab(name){ switchTab('#page-food','svc-tab-content','food','food-',name); }

/* the published week, only while it covers today: an old sheet is not today's menu */
function liveWeek(){
  return publishedWeeks().find(function(w){return weekCovers(w,appToday());})||null;
}
function weekServices(weekId){
  const order={mon:0,tue:1,wed:2,thu:3,fri:4,sat:5,sun:6};
  return (DB.canteen_menu||[]).filter(function(m){return m.week_id===weekId;})
    .slice().sort(function(a,b){
      if(order[a.day]!==order[b.day]) return order[a.day]-order[b.day];
      return a.service==='lunch'?-1:1;   /* lunch sits above dinner within a day */
    });
}
function dishLine(d){
  return '<div class="fd-dish"><span class="fd-en">'+escapeHtml(d.en)+'</span>'+
         '<span class="fd-ru">'+escapeHtml(d.ru)+'</span></div>';
}
/* One served sitting. `lead` renders it as the hero card on the Today tab. */
function serviceCard(svc,week,lead){
  const out=serviceSoldOut(svc.id);
  const staples=(week&&week.staples)||[];
  const parts=[];
  if(svc.mains.length)  parts.push('<div class="fd-group"><div class="fd-glabel">Main</div>'+svc.mains.map(dishLine).join('')+'</div>');
  if(svc.sides.length)  parts.push('<div class="fd-group"><div class="fd-glabel">Sides</div>'+svc.sides.map(dishLine).join('')+'</div>');
  if(svc.salads.length) parts.push('<div class="fd-group"><div class="fd-glabel">Salad</div>'+svc.salads.map(dishLine).join('')+'</div>');
  if(staples.length)    parts.push('<div class="fd-group"><div class="fd-glabel">Always served</div>'+staples.map(dishLine).join('')+'</div>');
  return '<div class="fd-card'+(lead?' lead':'')+(out?' out':'')+'">'+
    '<div class="fd-hd">'+
      '<div><div class="fd-day">'+escapeHtml(svc.day_en)+'</div>'+
      '<div class="fd-when">'+(svc.service==='lunch'?'Lunch':'Dinner')+' · '+escapeHtml(svc.serves_from)+'–'+escapeHtml(svc.serves_to)+'</div></div>'+
      '<div class="fd-tags">'+
        (svc.hit?'<span class="fd-tag hit">Hit</span>':'')+
        (out?'<span class="fd-tag out">Sold out</span>':'')+
        '<span class="fd-tag halls">1 free set</span>'+
      '</div>'+
    '</div>'+
    '<div class="fd-body">'+parts.join('')+'</div>'+
    (svc.service==='lunch'&&svc.reason_en?'<div class="fd-note">'+escapeHtml(svc.reason_en)+'</div>':'')+
  '</div>';
}

function renderFoodToday(){
  const head=document.getElementById('foodTodayHead');
  const box=document.getElementById('foodToday');
  if(!head||!box) return;
  const v=foodViewer(), week=liveWeek(), key=appTodayKey();
  const d=appToday();
  const nice=d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  const counter=(DB.canteen_services||[]).filter(function(x){return !x.on_sheet&&x.org_id==='canteen';});
  const isWeekend=(key==='sat'||key==='sun');

  /* Everyone gets the counter: it is the service that is actually open to them. */
  let html='<div class="fd-today-hd"><div><div class="fd-today-date">'+escapeHtml(nice)+'</div>'+
    '<div class="pg-sub" style="margin:0">'+(v.resident
      ? 'You live in the dormitory, so the set meal is yours at no charge.'
      : 'Everything open to you today. The Canteen counter is yours as normal — only the set weekly sheet is for dorm residents.')+
    '</div></div></div>';

  html+='<div class="card-hd" style="padding-left:0;padding-right:0"><div class="card-title">Open to everyone</div></div><div class="study-grid">';
  if(isWeekend){
    html+='<div class="cv-pv-empty">The counter does not run its weekday service at the weekend.</div>';
  } else {
    counter.forEach(function(sv){
      html+='<div class="st-card"><div class="st-top">'+
        '<div class="st-ico" style="background:linear-gradient(135deg,#7C2D12,#EA580C)">'+(sv.name.indexOf('lunch')>-1?'\u{1F35D}':'\u{1F372}')+'</div>'+
        '<div><div class="st-course">'+escapeHtml(sv.from)+'–'+escapeHtml(sv.to)+'</div>'+
        '<div class="st-title">'+escapeHtml(sv.name)+'</div></div></div>'+
        '<div class="st-desc">'+escapeHtml(sv.blurb)+'</div>'+
        '<div class="st-foot"><span class="st-meta">'+escapeHtml(sv.cost_note)+'</span>'+
        '<span class="st-tag">Everyone</span></div></div>';
    });
  }
  html+='</div>';

  /* The residents' sheet, gated. */
  html+='<div class="card-hd" style="padding-left:0;padding-right:0;margin-top:var(--sp-2)">'+
        '<div class="card-title">Set meal for dorm residents</div></div>';
  if(!v.resident){
    html+='<div class="fd-locked">'+
      '<div class="fd-locked-ico">\u{1F3E0}</div>'+
      '<div><div class="fd-locked-t">Published a week ahead — to dorm residents</div>'+
      '<div class="fd-locked-d">Students living in the campus dormitory get a set menu a week in advance, included in their dorm fee. '+
      'You can eat at the Canteen exactly as usual — lunch and dinner on weekdays, paid at the counter. '+
      'There is just no menu published to you beforehand, so what is on is what you find when you get there.</div></div></div>';
  } else {
    const todays=weekServices(week?week.id:'').filter(function(m){return m.day===key;});
    if(!todays.length){
      html+='<div class="cv-pv-empty">'+(week?'Nothing on the sheet for today.':'This week\'s menu has not been published yet.')+'</div>';
    } else {
      html+='<div class="fd-grid">'+todays.map(function(m){return serviceCard(m,week,true);}).join('')+'</div>';
    }
    html+='<div class="fd-note" style="margin-top:var(--sp-1)">One set each, free — a main, a side, a salad, bread and a drink, '+
      'covered by your dorm fee. The sheet goes out a week ahead so you know what your set will be. '+
      'You can still order off the counter instead, or on top: that part is paid on the spot.</div>';
  }
  head.innerHTML=''; box.innerHTML=html;
}

function renderFoodWeek(){
  const note=document.getElementById('foodWeekNote');
  const picker=document.getElementById('foodWeekPicker');
  const box=document.getElementById('foodWeek');
  if(!box) return;
  const v=foodViewer();
  if(!v.resident){
    note.textContent='';
    picker.innerHTML='';
    box.innerHTML='<div class="fd-locked">'+
      '<div class="fd-locked-ico">\u{1F3E0}</div>'+
      '<div><div class="fd-locked-t">The weekly sheet goes out to dorm residents</div>'+
      '<div class="fd-locked-d">It lists the set meals covered by the dorm fee, published a week ahead. '+
      'The Canteen counter is open to you as normal — you just order from what is on that day rather than from a sheet. '+
      'If you do live in the dormitory and this looks wrong, the Canteen keeps the register.</div></div></div>';
    return;
  }
  const weeks=publishedWeeks();
  const current=weeks.some(function(w){return w.id===foodWeekId;})?foodWeekId:(liveWeek()||weeks[0]||{}).id;
  picker.innerHTML=weeks.map(function(w){
    return '<div class="tab'+(w.id===current?' active':'')+'" data-g="fweek" onclick="pickFoodWeek('+jsArg(w.id)+',this)">'+
      escapeHtml(weekStart(w))+(liveWeek()===w?' · now':'')+'</div>';
  }).join('');
  const week=weeks.find(function(w){return w.id===current;});
  if(!week){ note.textContent=''; box.innerHTML='<div class="cv-pv-empty">No menu has been published yet.</div>'; return; }
  note.innerHTML='Published by <b>'+escapeHtml(week.published_by)+'</b> for the week of '+escapeHtml(weekStart(week))+
    '. '+escapeHtml(week.cost_note||'')+(liveWeek()?'':' <b>This is an older sheet. This week\'s has not been published yet.</b>');
  const svcs=weekServices(week.id);
  box.innerHTML='<div class="fd-grid">'+svcs.map(function(m){return serviceCard(m,week,false);}).join('')+'</div>';
}
let foodWeekId=null;
function pickFoodWeek(id){ foodWeekId=id; renderFoodWeek(); }

let cafeFilter='all';
function filterCafe(v,btn){
  cafeFilter=v;
  const bar=document.getElementById('cafeFilterTabs');
  if(bar) bar.querySelectorAll('.tab').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyCafeFilter();
}
function applyCafeFilter(){
  const grid=document.getElementById('cafeGrid');
  if(!grid) return;
  applyCollectionFilter(grid,'.st-card',function(el){
    return cafeFilter==='all'||el.dataset.cat===cafeFilter;
  },'Nothing in this category today.');
}
function renderCafeteria(){
  const grid=document.getElementById('cafeGrid');
  const note=document.getElementById('foodCafeNote');
  if(!grid) return;
  const svc=(DB.canteen_services||[]).find(function(x){return x.org_id==='cafeteria';});
  if(note&&svc) note.innerHTML='<b>'+escapeHtml(svc.days)+' '+escapeHtml(svc.from)+'–'+escapeHtml(svc.to)+'</b> · '+escapeHtml(svc.blurb);
  grid.innerHTML=(DB.cafeteria_items||[]).map(function(i){
    const on=cafeAvailable(i);
    return '<div class="st-card'+(on?'':' out')+'" data-cat="'+escapeHtml(i.category)+'">'+
      '<div class="st-top"><div class="st-ico" style="background:linear-gradient(135deg,#25356F,#B45309)">'+escapeHtml(i.emoji)+'</div>'+
      '<div><div class="st-course">'+escapeHtml(i.price_label)+'</div>'+
      '<div class="st-title">'+escapeHtml(i.name)+'</div></div></div>'+
      '<div class="st-foot"><span class="st-meta">'+(on?'Available now':'Off the counter today')+'</span>'+
      (on?'':'<span class="st-tag">Sold out</span>')+'</div></div>';
  }).join('');
  applyCafeFilter();
}

function renderFoodServices(){
  const box=document.getElementById('foodServices');
  if(!box) return;
  const v=foodViewer();
  box.innerHTML=(DB.canteen_services||[]).map(function(sv){
    const mine=(sv.audience==='all')||v.resident;
    return '<div class="st-card">'+
      '<div class="st-top"><div class="st-ico" style="background:'+(sv.org_id==='cafeteria'
        ?'linear-gradient(135deg,#25356F,#B45309)':'linear-gradient(135deg,#7C2D12,#EA580C)')+'">'+
        (sv.org_id==='cafeteria'?'☕':'\u{1F372}')+'</div>'+
      '<div><div class="st-course">'+escapeHtml(sv.days)+' · '+escapeHtml(sv.from)+'–'+escapeHtml(sv.to)+'</div>'+
      '<div class="st-title">'+escapeHtml(sv.name)+'</div></div></div>'+
      '<div class="st-desc">'+escapeHtml(sv.blurb)+'</div>'+
      '<div class="st-foot"><span class="st-meta">'+escapeHtml(sv.cost_note)+'</span>'+
      '<span class="st-tag'+(sv.audience==='dorm'?' halls':'')+'">'+
        (sv.audience==='dorm'?'Dorm only':'Everyone')+'</span></div></div>';
  }).join('');
}

function renderFood(){
  renderFoodToday();
  renderFoodWeek();
  renderCafeteria();
  renderFoodServices();
}

/* ── moderate this page ──────────────────────────────────────────────────────
   Every org declares the student page it runs
   (orgs.student_page), so a page knows which console sits behind it; if the
   signed-in person holds a position there, a Moderate control appears there and
   opens the console. If they do not, the control is not rendered at all rather
   than shown and refused — the button was previously wired to showPage('clubs'),
   which went somewhere unrelated for everybody. */
function orgBehindPage(pageId){
  return (DB.orgs||[]).find(function(o){
    return o.portal==='org'&&o.student_page===pageId;
  })||null;
}
function refreshModerationControls(){
  const ss=getSession();
  document.querySelectorAll('.mod-open').forEach(function(btn){
    const page=btn.closest('.page,.page-groups-wrap');
    const org=page?orgBehindPage(String(page.id||'').replace('page-','')):null;
    const allowed=!!(ss&&org&&hasConsole(ss.account_id,org.id));
    btn.style.display=allowed?'':'none';
    if(!allowed){ btn.onclick=null; return; }
    btn.title='Open the '+org.name+' console';
    btn.onclick=function(){ chooseConsole(org.id); };
  });
}

/* Lists that hold examples until the office gives the real ones. */
const EXAMPLE_NOTES={
  'gym-schedule':'These classes are examples. Ask at the sports hall for the real times.',
  'gym-sub':'These prices are examples. Asking for a plan here charges nothing.',
  'cdc-vac':'These vacancies are examples, so there is nothing to apply for yet.',
  'lrc-library':'These books are examples of the catalogue.',
  'vol-communities':'These communities are examples. Volunteers Club decides which ones really run.'
};
/* Who answers what is sent from a page. Until somebody from that office can sign in, the page says so. */
const DESK_NOTES={'hd-chat':'helpdesk','hd-lf':'helpdesk','hd-report':'helpdesk','cdc-chat':'career','gym-book':'sports','gym-sub':'sports',
  'lrc-library':'lrc','lrc-rentals':'lrc','vol-communities':'volunteers','radio-requests':'podcast','radio-chat':'podcast','su-feedback':'su','su-tickets':'su'};
function renderNotes(){
  document.querySelectorAll('.page-note').forEach(function(n){ n.remove(); });
  const add=function(id,text){
    const note=document.createElement('div');
    note.className='confid-note info page-note';
    note.textContent='ℹ️ '+text;
    document.getElementById(id).prepend(note);
  };
  Object.keys(DESK_NOTES).forEach(function(id){
    const org=(DB.orgs||[]).find(function(o){return o.id===DESK_NOTES[id];});
    if(org&&SHARED.staffed.indexOf(org.id)===-1) add(id,'Nobody from '+org.name+' has an account here yet. What you send is saved, and they will see it when they join.');
  });
  Object.keys(EXAMPLE_NOTES).forEach(function(id){ if(!EXAMPLE_LISTS[id]||hasExamples(EXAMPLE_LISTS[id])) add(id,EXAMPLE_NOTES[id]); });
}
/* the line goes when the office has replaced or removed every example */
const EXAMPLE_LISTS={'gym-schedule':'sport_classes','cdc-vac':'jobs','lrc-library':'library_items','vol-communities':'communities'};

/* Draws everything that people share. Runs at the start and after every change, so it only
   touches lists: never a form somebody may be typing in. */
let drawn=false, listsDrawn=null;
function drawShared(){
  if(!drawn) return;
  /* what the offices keep seldom changes, and drawing it again would take away what somebody is choosing there */
  const now=JSON.stringify([SHARED.listsAt||0,SHARED.sold,SHARED.staffed]);
  if(now!==listsDrawn){
    listsDrawn=now;
    assembleLibrary();
    renderNotes(); renderSUElections(); renderSUTickets(); renderArticles(); renderQuizzes(); renderSportFacilities(); renderGymClasses();
  }
  assembleClubs();
  const me=buildMe(), had=ME.hats;
  ME.clubIds=me.clubIds;
  if(JSON.stringify(me.hats)!==JSON.stringify(had)) positionsChanged(me.hats,had);
  renderProfile(); renderMyClubMeetings(); renderClubsGrid(); renderSUContacts();
  if(currentClubKey&&clubsData[currentClubKey]) drawClub(currentClubKey);
  renderNotifications();
  renderMarketplace(); renderMediaGrid(); renderPlaces(); renderLostFound(); renderJobs();
  renderCalendarEvents();
  renderBookings(); renderGymPlan(); renderLibrary(); renderLoans(); renderMovieVote(); renderCommunities();
  renderMyFeedback(); renderMyTickets();
  renderTrackRequests(); renderRadioChat(); renderRevisionSessions(); renderRevisionRequests();
  renderFeaturedQuiz(); renderQuizLeaderboard(); renderJeopardyRooms(); renderFood();
}
/* Somebody gave this person a position, changed it or took it away while the page was open. */
function positionsChanged(now,before){
  ME.hats=now;
  renderAccountMenu('app'); refreshModerationControls();
  now.forEach(function(h){
    if(!hasConsole(h.account_id,h.org_id)||before.some(function(b){return b.org_id===h.org_id&&b.level===h.level;})) return;
    addNotification('🔑','You are now '+h.position+' at '+DB.orgs.find(function(o){return o.id===h.org_id;}).name+'. Access level: '+levelLabel(h.level)+'.',function(){ chooseConsole(h.org_id); });
  });
}
function inboxNews(e){
  const org=(DB.orgs||[]).find(function(o){return o.id===e.desk;});
  if(org) addNotification('📥','Something new is waiting for '+org.name,function(){ chooseConsole(org.id); });
}

async function bootstrap(){
  try{
    await loadData();
  }catch(err){
    console.error('[Students BMU] data load failed:',err);
    document.body.innerHTML='<div style="padding:2rem;font-family:Inter,system-ui,sans-serif;text-align:center">'+
      '<h1 style="font-size:1.1rem">Could not load app data</h1>'+
      '<p style="color:#58617A;font-size:.9rem">'+(SERVER?'The server did not answer. Check your connection and reload the page.':'Open this over http(s) — a copy opened straight from disk cannot fetch its data files.')+'</p></div>';
    return;
  }
  if(!ME){ logout(); return; }
  /* staff have a console and no student portal */
  if(!hasStudentAccount(ME.id)){ location.replace('org.html'); return; }
  renderIdentity();
  renderProfile();
  renderPersonalBlocks();
  initMessenger(ME.id);
  initPeople();
  initBirthdays();
  renderSUTeam();
  applyThemeMode(themeMode);
  loadCV();
  renderMaterials();
  renderFlashDecks();
  initSudoku();
  renderExams();
  renderPodcasts();
  renderLecturers();
  renderJeopardyBoard();
  renderRadioPlaylist();
  initRadio();
  drawn=true;
  drawShared();
  moveOldChanges(false);
  initChatSwipeBack();
  renderAccountMenu('app');
  refreshModerationControls();
  let asked=location.hash.slice(1);
  try{ asked=asked||sessionStorage.getItem('bmuGoTo')||''; sessionStorage.removeItem('bmuGoTo'); }catch(e){}
  if(!openRoute(asked)) showAnnouncements();   /* land on the main page */
}
bootstrap();
