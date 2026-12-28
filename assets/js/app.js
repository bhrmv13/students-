function logout(){
  clearSession();
  location.replace('index.html');
}
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'){closeModal();closeMagazineReader();}
});
function openSettingsModal(){
  openModal('Settings',
    '<div class="form-row"><label class="form-label">Account</label>'+
      '<div class="on-item on-item-link" onclick="closeModal();openPasswordChanger()">🔐&nbsp; Change password</div></div>'+
    '<div class="form-row"><label class="form-label">Theme</label><div class="theme-opt-list">'+
      THEME_MODES.map(function(m){
        return '<div class="theme-opt'+(m.key===themeMode?' sel':'')+'" data-mode="'+m.key+'" onclick="applyThemeMode('+jsArg(m.key)+')"><div class="theme-opt-ico">'+m.icon+'</div><div><div class="theme-opt-label">'+m.label+'</div><div class="theme-opt-desc">'+m.desc+'</div></div><div class="theme-opt-check">✓</div></div>';
      }).join('')+
    '</div></div>'
  );
}
/* ── WHO IS SIGNED IN ──
   The one place the portal turns a session into a person. Everything personal reads ME,
   so there is no default student: a field the data does not hold stays null and the
   page shows an empty state for it. Built by buildMe() once the tables have loaded. */
let ME=null;
function personById(id){ return (DB.people||[]).find(function(p){return p.id===id;})||null; }
function isMe(accountId){ return !!ME&&!!accountId&&accountId===ME.id; }
/* "Alex Smirnov" → "Alex S.", the form listings are signed with */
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
  const hats=orgHatsFor(a.id);
  const clubIds=(profile.club_ids||[]).slice();
  hats.forEach(function(h){
    if((DB.clubs||[]).some(function(c){return c.id===h.org_id;})&&clubIds.indexOf(h.org_id)===-1) clubIds.push(h.org_id);
  });
  /* people carries MM-DD; the year is only known where a profile gives it */
  const birthday=person.birthday?((profile.birth_year||'')+'-'+person.birthday):'';
  return {id:a.id,name:a.name,initials:a.initials,email:person.email||null,
    group:person.group_code||null,role:person.role||null,
    headline:profile.headline||person.role||null,bio:profile.bio||null,birthday:birthday,
    profile:profile,hats:hats,clubIds:clubIds,friendIds:friendIdsOf(a.id)};
}
/* The avatar beside your own message, in every chat window. */
function meAvatar(){
  return '<div class="msg-av" style="'+avatarStyle(null)+'">'+escapeHtml(ME.initials)+'</div>';
}
/* ── GROUPS & MESSAGES ── */
function createNewGroup(){
  const name=prompt('Name your new group:');
  if(!name||!name.trim()) return;
  const clean=name.trim();
  const key='grp'+Date.now();
  const grad='linear-gradient(135deg,#0B2444,#16366A)';
  const initials=clean.split(' ').map(function(w){return w[0]}).join('').slice(0,3).toUpperCase();
  const label=document.querySelector('.gp-list .gs-lbl');
  const div=document.createElement('div');
  div.className='gr';
  div.dataset.chat=key;
  div.onclick=function(){ loadChat(div,clean,grad,initials,'You created this group'); };
  div.innerHTML='<div class="gr-ico" style="background:'+grad+'">'+escapeHtml(initials)+'</div><div class="gr-body"><div class="gr-name">'+escapeHtml(clean)+'</div><div class="gr-prev">You created this group</div></div><div class="gr-meta"><div class="gr-time">now</div></div>';
  label.insertAdjacentElement('afterend',div);
  div.click();
}
/* ── Add chat by BMU ID / email — the small + next to "All conversations"
   now does this, distinct from the "New group" action above it. ── */
let bmuDirectory=[];
let addChatMatches=[];
function openAddChatModal(){
  openModal('Add chat',
    '<div class="form-row"><label class="form-label">BMU ID or email</label><input class="form-input" id="addChatQuery" type="text" placeholder="e.g. u050012 or t.bekov@bmu-edu.uz" oninput="renderAddChatResults()" autofocus></div>'+
    '<div id="addChatResults"></div>'
  );
  renderAddChatResults();
}
function renderAddChatResults(){
  const q=(document.getElementById('addChatQuery').value||'').toLowerCase().trim();
  const box=document.getElementById('addChatResults');
  if(!q){box.innerHTML='<div class="cv-pv-empty">Search by BMU ID or email to start a conversation</div>';return;}
  addChatMatches=bmuDirectory.filter(function(e){
    return e.id.toLowerCase().indexOf(q)!==-1||e.email.toLowerCase().indexOf(q)!==-1||e.name.toLowerCase().indexOf(q)!==-1;
  });
  if(!addChatMatches.length){box.innerHTML='<div class="cv-pv-empty">No student found with that BMU ID or email</div>';return;}
  box.innerHTML=addChatMatches.map(function(e,i){
    return '<div class="on-item" style="cursor:pointer" onclick="startDirectChat('+i+')"><div class="on-av" style="background:'+escapeHtml(e.grad)+'">'+escapeHtml(e.init)+'</div><div><div class="on-name">'+escapeHtml(e.name)+'</div><div class="on-st">'+escapeHtml(e.id)+' · '+escapeHtml(e.email)+'</div></div></div>';
  }).join('');
}
function startDirectChat(i){
  const entry=addChatMatches[i];
  if(!entry) return;
  closeModal();
  openDirectChat(entry.id);
}
/* Your 1:1 with someone: the existing thread if you share one, otherwise a new row. */
function openDirectChat(personId){
  if(isMe(personId)){ showPage('profile'); return; }
  const p=personById(personId);
  if(!p) return;
  let conv=myConversations.find(function(c){return c.other_id===personId;});
  if(!conv){
    conv={id:'dm-'+p.id,kind:'chat',category:'personal',title:p.name,icon:p.initials,gradient:p.avatar_gradient,
      meta:p.role||p.id,preview:'Say hello 👋',time_label:'now',unread:0,other_id:p.id};
    myConversations.push(conv);
    const list=document.getElementById('chatList');
    let label=list.querySelector('.gs-lbl[data-sec="personal"]');
    if(!label){
      label=chatSectionLabel(CHAT_SECTIONS.find(function(s){return s.key==='personal';}));
      list.insertBefore(label,list.querySelector('.gs-lbl[data-sec="official"]'));
    }
    label.insertAdjacentElement('afterend',chatRow(conv));
  }
  showPage('groups');
  document.querySelector('.gr[data-chat="'+conv.id+'"]').click();
}
function showChatParticipants(){
  const senders=new Set();
  document.querySelectorAll('#chatMsgs .msg-sender').forEach(function(s){senders.add(s.textContent);});
  senders.add('You');
  const name=document.getElementById('chatName').textContent;
  const meta=document.getElementById('chatMeta').textContent;
  const list=[...senders].map(function(n){
    const init=n.split(' ').map(function(w){return w[0]}).join('').slice(0,2).toUpperCase();
    return '<div class="on-item"><div class="on-av" style="background:var(--navy)">'+escapeHtml(init)+'</div><div><div class="on-name">'+escapeHtml(n)+'</div></div></div>';
  }).join('');
  openModal(name,'<div class="pg-sub" style="margin:0 0 var(--sp-1h)">'+escapeHtml(meta)+'</div>'+list);
}
function focusChatSearch(){
  document.getElementById('chatListSearchInput').focus();
}
/* ── chat list filtering (category tabs + search, combined) ── */
let chatActiveCat='all';
function filterChats(cat,btn){
  chatActiveCat=cat;
  document.querySelectorAll('#chatFilterTabs .tab').forEach(t=>t.classList.remove('active'));
  if(btn) btn.classList.add('active');
  applyChatFilters();
  updateChatBadge();
}
function searchChats(){
  applyChatFilters();
}
function applyChatFilters(){
  const q=(document.getElementById('chatListSearchInput').value||'').toLowerCase().trim();
  const list=document.getElementById('chatList');
  let lastLabel=null,labelHasVisible=false;
  [...list.children].forEach(function(el){
    if(el.classList.contains('gs-lbl')){
      if(lastLabel) lastLabel.style.display=labelHasVisible?'':'none';
      lastLabel=el;labelHasVisible=false;
      return;
    }
    if(!el.classList.contains('gr')) return;
    const matchesCat=chatActiveCat==='all'||el.dataset.cat===chatActiveCat;
    const nameEl=el.querySelector('.gr-name');
    const name=nameEl?nameEl.textContent.toLowerCase():'';
    const matchesQ=!q||name.indexOf(q)!==-1;
    const show=matchesCat&&matchesQ;
    el.style.display=show?'':'none';
    if(show) labelHasVisible=true;
  });
  if(lastLabel) lastLabel.style.display=labelHasVisible?'':'none';
}
/* ── CLUBS & SOCIETIES ── */
function openProposeClubModal(){
  openModal('Propose a new club',
    '<div class="form-row"><label class="form-label">Club name</label><input class="form-input" id="propName" type="text" placeholder="e.g. Chess Club"></div>'+
    '<div class="form-row"><label class="form-label">Category</label><select class="form-select" id="propCategory"><option>Academic</option><option>Sports</option><option>Arts &amp; Media</option><option>Others</option></select></div>'+
    '<div class="form-row"><label class="form-label">Why should BMU have this club?</label><textarea class="form-textarea" id="propDesc" placeholder="Tell the Student Council about your idea…"></textarea></div>'+
    '<div class="pg-action" onclick="submitClubProposal()">Submit proposal</div>'
  );
}
function submitClubProposal(){
  const name=document.getElementById('propName').value.trim();
  if(!name){document.getElementById('propName').focus();return;}
  addNotification('🗳️','Your proposal for "'+name+'" club was submitted for Student Council review',function(){showPage('clubs')});
  closeModal();
}

/* ── PROFILE ── */
function openEditProfileModal(){
  openModal('Edit profile',
    '<div class="form-row"><label class="form-label">Name</label><input class="form-input" id="editName" type="text" value="'+escapeHtml(ME.name)+'"></div>'+
    '<div class="form-row"><label class="form-label">Role / Programme</label><input class="form-input" id="editRole" type="text" value="'+escapeHtml(ME.headline)+'"></div>'+
    '<div class="form-row"><label class="form-label">Bio</label><textarea class="form-textarea" id="editBio" placeholder="A line or two about you">'+escapeHtml(ME.bio)+'</textarea></div>'+
    '<div class="form-row"><label class="form-label">Birthdate</label><input class="form-input" id="editBirthday" type="date" value="'+(/^\d{4}-/.test(ME.birthday)?ME.birthday:'')+'"></div>'+
    '<div class="pg-action" onclick="saveProfileEdit()">Save changes</div>'
  );
}
function saveProfileEdit(){
  ME.name=document.getElementById('editName').value.trim()||ME.name;
  ME.headline=document.getElementById('editRole').value.trim()||null;
  ME.bio=document.getElementById('editBio').value.trim()||null;
  ME.birthday=document.getElementById('editBirthday').value||ME.birthday;
  renderIdentity();
  renderProfile();
  closeModal();
}
/* ── rendering the signed-in student ── */
function fillAvatar(el){
  if(el&&!el.style.backgroundImage) el.textContent=ME.initials;   /* a photo stays put */
}
function renderIdentity(){
  allAvatarEls().forEach(fillAvatar);
  document.querySelector('.lsb-uname').textContent=ME.name;
  document.querySelector('.lsb-role').textContent=ME.role||ME.id;
  document.getElementById('mapMeInitials').textContent=ME.initials;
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
    return '<div class="post"><div class="post-hd"><div class="post-av" style="'+avatarStyle(null)+'">'+escapeHtml(ME.initials)+'</div>'+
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

  document.getElementById('ptab-friends').innerHTML=friends.length?'<div class="friends-grid">'+friends.map(function(f){
    return '<div class="friend-item" onclick="openDirectChat('+jsArg(f.id)+')"><div class="friend-av" style="'+escapeHtml(avatarStyle(f.avatar_gradient))+'">'+escapeHtml(f.initials)+'</div>'+
      '<div><div class="friend-name">'+escapeHtml(f.name)+'</div><div class="friend-meta">'+escapeHtml(f.role||'')+'</div></div></div>';
  }).join('')+'</div>':profileEmpty('No connections yet. Add a chat by BMU ID to get started.');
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

  const keep=function(selector,mine,emptyId){
    let shown=0;
    document.querySelectorAll(selector).forEach(function(el){
      const on=mine(el); el.style.display=on?'':'none'; if(on) shown++;
    });
    if(emptyId) document.getElementById(emptyId).style.display=shown?'none':'';
  };
  keep('[data-group]',function(el){return el.dataset.group===ME.group;});
  keep('.tt-week[data-group]',function(el){return el.dataset.group===ME.group;},'ttEmpty');
  keep('#calmode-clubs [data-club]',function(el){return ME.clubIds.indexOf(el.dataset.club)!==-1;},'calClubsEmpty');
  keep('.map-pin[data-friend]',function(el){return ME.friendIds.indexOf(el.dataset.friend)!==-1;});
  keep('.on-item[data-friend]',function(el){return ME.friendIds.indexOf(el.dataset.friend)!==-1;},'mapFriendsEmpty');

  document.getElementById('lrcRentalsList').innerHTML=(DB.library_loans||[]).filter(function(l){return l.account_id===ME.id;}).map(function(l){
    return '<div class="ev-row" style="cursor:default"><div class="ev-db"><div class="ev-mo">'+escapeHtml(l.due_month)+'</div><div class="ev-dy">'+l.due_day+'</div></div>'+
      '<div class="ev-clr" style="background:#2563EB"></div><div class="ev-inf"><div class="ev-tit">'+escapeHtml(l.title)+'</div>'+
      '<div class="ev-det">Due '+escapeHtml(l.due_month)+' '+l.due_day+' · <span style="color:var(--t2)">'+escapeHtml(l.left_label)+'</span></div></div></div>';
  }).join('')||'<div class="ev-row" id="lrcRentalsEmpty" style="cursor:default"><div class="ev-inf"><div class="ev-tit" style="color:var(--t3)">Nothing borrowed</div><div class="ev-det">Books you borrow from the Library tab appear here.</div></div></div>';
}
/* ── profile picture ── */
function handleAvatarUpload(e){
  const file=e.target.files[0];
  if(!file) return;
  const reader=new FileReader();
  reader.onload=function(ev){setAvatarPhoto(ev.target.result);};
  reader.readAsDataURL(file);
}
function allAvatarEls(){
  return [document.getElementById('pAv'),document.querySelector('.lsb-av')];
}
function setAvatarPhoto(url){
  allAvatarEls().forEach(function(el){
    if(!el) return;
    el.style.backgroundImage='url('+url+')';
    el.textContent='';
  });
  document.getElementById('pAvRemoveBtn').style.display='flex';
}
function removeAvatarPhoto(){
  allAvatarEls().forEach(function(el){
    if(!el) return;
    el.style.backgroundImage='';
    el.textContent=ME.initials;
  });
  document.getElementById('avatarUpload').value='';
  document.getElementById('pAvRemoveBtn').style.display='none';
}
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
function applyBannerPreset(gradient){
  const cover=document.getElementById('pCover');
  cover.style.backgroundImage='none';
  cover.style.background=gradient;
  closeModal();
}
function handleBannerUpload(e){
  const file=e.target.files[0];
  if(!file) return;
  const reader=new FileReader();
  reader.onload=function(ev){
    const cover=document.getElementById('pCover');
    cover.style.background='none';
    cover.style.backgroundImage='url('+ev.target.result+')';
    closeModal();
  };
  reader.readAsDataURL(file);
}
/* ── CALENDAR: ADD EVENT ── */
function openAddEventModal(){
  openModal('Add an event',
    '<div class="form-row"><label class="form-label">Event title</label><input class="form-input" id="evTitle" type="text" placeholder="e.g. Study group meetup"></div>'+
    '<div class="form-2col"><div class="form-row"><label class="form-label">Date</label><input class="form-input" id="evDate" type="date" value="2026-06-12"></div><div class="form-row"><label class="form-label">Time</label><input class="form-input" id="evTime" type="time" value="12:00"></div></div>'+
    '<div class="form-row"><label class="form-label">Location</label><input class="form-input" id="evLoc" type="text" placeholder="e.g. Library 3rd floor"></div>'+
    '<div class="pg-action" onclick="submitNewEvent()">Add to calendar</div>'
  );
}
function submitNewEvent(){
  const title=document.getElementById('evTitle').value.trim();
  if(!title){document.getElementById('evTitle').focus();return;}
  const dateVal=document.getElementById('evDate').value;
  const timeVal=document.getElementById('evTime').value;
  const loc=document.getElementById('evLoc').value.trim();
  let mo='Jun', dy='12';
  if(dateVal){
    const d=new Date(dateVal+'T00:00:00');
    mo=MONTH_ABBR[d.getMonth()]; dy=d.getDate();
    if(d.getFullYear()===2026&&d.getMonth()===5){ CAL_EVENT_DAYS[d.getDate()]=1; renderMainCalendar(); }
  }
  const row=document.createElement('div');
  row.className='ev-row';
  row.dataset.cat='academic'; /* user-added events land in Academic */
  row.style.cursor='default';
  row.innerHTML='<div class="ev-db"><div class="ev-mo">'+mo+'</div><div class="ev-dy">'+dy+'</div></div><div class="ev-clr" style="background:#7C3AED"></div><div class="ev-inf"><div class="ev-tit">'+escapeHtml(title)+'</div><div class="ev-det">'+escapeHtml(timeVal||'All day')+(loc?' · '+escapeHtml(loc):'')+'</div></div>';
  document.getElementById('calEventsExtra').prepend(row);
  applyCalFilter();
  document.getElementById('calEventsEmpty').style.display='none';
  addNotification('🗓️','Your event "'+title+'" was added to the Calendar',function(){showPage('calendar')});
  closeModal();
}

/* ── MARKETPLACE ── */
function openMktDetail(card){
  const title=card.querySelector('.mkt-title').textContent;
  const price=card.querySelector('.mkt-price').textContent;
  const cond=card.querySelector('.mkt-cond').textContent;
  const sellerEl=card.querySelector('.mkt-seller').cloneNode(true);
  sellerEl.querySelector('.mkt-av').remove();
  const seller=sellerEl.textContent.trim();
  const emoji=card.querySelector('.mkt-img').textContent;
  const actionBtn=isMe(card.dataset.seller)
    ?'<div class="pg-action-outline" style="margin-top:var(--sp-1h)">This is your listing</div>'
    :'<div class="pg-action" style="margin-top:var(--sp-1h)" onclick="closeModal();openDirectChat('+jsArg(card.dataset.seller)+')">Message seller</div>';
  openModal(title,
    '<div style="font-size:48px;text-align:center;margin-bottom:var(--sp-1h)">'+escapeHtml(emoji)+'</div>'+
    '<div class="plan-price" style="text-align:left">'+escapeHtml(price)+'</div>'+
    '<div class="td-bio" style="margin-top:var(--sp-1)">Condition: '+escapeHtml(cond)+' · Seller: '+escapeHtml(seller)+'</div>'+
    actionBtn
  );
}
function openPostListingModal(){
  openModal('Post a listing',
    '<div class="form-row"><label class="form-label">Item title</label><input class="form-input" id="lstTitle" type="text" placeholder="e.g. Casio Scientific Calculator"></div>'+
    '<div class="form-2col"><div class="form-row"><label class="form-label">Price</label><input class="form-input" id="lstPrice" type="text" placeholder="e.g. 80,000"></div><div class="form-row"><label class="form-label">Condition</label><select class="form-select" id="lstCond"><option>Like new</option><option>Excellent</option><option>Good condition</option><option>Minor wear</option></select></div></div>'+
    '<div class="pg-action" onclick="submitListing()">Post listing</div>'
  );
}
function submitListing(){
  const title=document.getElementById('lstTitle').value.trim();
  let price=document.getElementById('lstPrice').value.trim();
  if(!title||!price){return;}
  if(!/so.?m/i.test(price)) price+=" so'm";
  const cond=document.getElementById('lstCond').value;
  const emojis=['📦','📘','🎒','⌨️','🖱️','📐'];
  const emoji=emojis[Math.floor(Math.random()*emojis.length)];
  const div=document.createElement('div');
  div.className='mkt-card';
  div.dataset.cat='other';
  div.dataset.seller=ME.id;
  div.setAttribute('onclick','openMktDetail(this)');
  div.innerHTML='<div class="mkt-img" style="background:var(--accent-lt)">'+emoji+'</div><div class="mkt-body"><div class="mkt-title">'+escapeHtml(title)+'</div><div class="mkt-price">'+escapeHtml(price)+'</div><div class="mkt-row"><div class="mkt-cond">'+escapeHtml(cond)+'</div><div class="mkt-seller"><div class="mkt-av">'+escapeHtml(ME.initials)+'</div>'+escapeHtml(shortName(ME.name))+'</div></div></div>';
  document.querySelector('.mkt-grid').prepend(div);
  applyMktFilter();
  addNotification('🛒','Your listing "'+title+'" is live on the Marketplace',function(){showPage('marketplace')});
  closeModal();
}

/* ── MEDIA ── */
function openMedDetail(el){
  const uploaderEl=el.querySelector('.med-uploader').cloneNode(true);
  uploaderEl.querySelector('.med-uploader-av').remove();
  const uploader=uploaderEl.textContent.trim();
  const vid=el.querySelector('.vid-badge');
  const isVideo=!!vid;
  const dur=isVideo?vid.textContent.replace('▶ ',''):null;
  openModal(isVideo?'Video':'Photo',
    '<div style="height:180px;border-radius:var(--rl);background:linear-gradient(135deg,#0B2444,#16366A);display:flex;align-items:center;justify-content:center;font-size:40px;color:#fff;margin-bottom:var(--sp-1h)">'+(isVideo?'▶':'🖼️')+'</div>'+
    '<div class="td-bio">Uploaded by '+escapeHtml(uploader)+(dur?' · '+escapeHtml(dur):'')+'</div>'+
    '<div class="post-acts" style="padding:var(--sp-1h) 0 0"><button class="act-btn" onclick="this.classList.toggle(\'liked\')"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>Like</button></div>'
  );
}
function openMediaUploadModal(){
  openModal('Upload photo/video',
    '<div class="form-row"><label class="form-label">Caption</label><input class="form-input" id="medCaption" type="text" placeholder="Say something about this photo…"></div>'+
    '<div class="pg-action" onclick="submitMediaUpload()"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>Post</div>'
  );
}
function submitMediaUpload(){
  const grid=document.querySelector('.media-grid');
  const gid='mu'+Date.now();
  const colors=[['#0B2444','#16366A'],['#7C3AED','#A855F7'],['#16A34A','#065F46'],['#DC2626','#F97316']];
  const c=colors[Math.floor(Math.random()*colors.length)];
  const div=document.createElement('div');
  div.className='med-item';
  div.dataset.media='photo'; div.dataset.mine='1';
  div.setAttribute('onclick','openMedDetail(this)');
  div.innerHTML='<svg viewBox="0 0 1 1"><defs><linearGradient id="'+gid+'" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="'+c[0]+'"/><stop offset="100%" stop-color="'+c[1]+'"/></linearGradient></defs><rect width="1" height="1" fill="url(#'+gid+')"/></svg><div class="med-over"><div class="med-uploader"><div class="med-uploader-av" style="background:#fff;color:#0B2444">'+escapeHtml(ME.initials)+'</div>You</div></div>';
  grid.prepend(div);
  applyMediaFilter();
  addNotification('📸','Your photo was posted to Media',function(){showPage('media')});
  closeModal();
}
function openAlbumDetail(name,count){
  openModal(name,'<div class="td-bio">'+escapeHtml(count)+' items in this album.</div>');
}
function openNewAlbumModal(){
  openModal('New album','<div class="form-row"><label class="form-label">Album name</label><input class="form-input" id="albName" type="text" placeholder="e.g. Graduation Day"></div><div class="pg-action" onclick="submitNewAlbum()">Create album</div>');
}
function submitNewAlbum(){
  const name=document.getElementById('albName').value.trim();
  if(!name) return;
  const wrap=document.querySelector('.media-sidebar .card > div:last-child');
  const div=document.createElement('div');
  div.style.cssText='display:flex;align-items:center;gap:var(--sp-1);cursor:pointer;padding:var(--sp-h);border-radius:var(--r);transition:background .12s';
  div.onmouseover=function(){this.style.background='var(--bg)'};
  div.onmouseout=function(){this.style.background=''};
  div.onclick=function(){openAlbumDetail(name,0)};
  div.innerHTML='<div style="width:var(--av-md);height:var(--av-md);border-radius:var(--r);background:linear-gradient(135deg,#7C3AED,#A855F7);flex-shrink:0"></div><div><div style="font-weight:600;font-size:var(--fs-lg)">'+escapeHtml(name)+'</div><div style="font-size:var(--fs-xs);color:var(--t3)">0 items</div></div>';
  wrap.prepend(div);
  closeModal();
}

/* ── JOURNAL ── */
function readIssue(title,meta,summary){
  openModal(title,'<div class="pg-sub" style="margin:0 0 var(--sp-1h)">'+escapeHtml(meta)+'</div><div class="td-bio">'+escapeHtml(summary)+'</div>');
}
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
           '<div class="td-bio">'+escapeHtml(a.excerpt||'')+'</div>';
  /* studies keep their rating + feedback widget — moved into the reader so the
     card itself can stay identical to every other card */
  if(a.category==='studies'){
    body+='<div class="study-foot" style="margin-top:var(--sp-1h)">'+
      '<div class="study-fb"><div class="star-row" data-rated="0">'+
      [1,2,3,4,5].map(function(n){
        return '<svg class="star" onclick="rateStudy(this,'+n+')" viewBox="0 0 24 24"><polygon points="12 2 15 9 22 9.5 17 14.5 18.5 22 12 18 5.5 22 7 14.5 2 9.5 9 9 12 2"/></svg>';
      }).join('')+
      '</div><div class="fb-count">'+escapeHtml(a.stats||'')+'</div></div>'+
      '<div class="pg-action-outline" onclick="toggleFeedback(this)">Leave feedback</div></div>'+
      '<div class="fb-box"><textarea class="fb-input" placeholder="Share your thoughts on this study…"></textarea>'+
      '<div class="pg-action fb-submit" onclick="submitFeedback(this)">Submit feedback</div></div>';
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
function openPostMenu(){
  openModal('Post options',
    '<div class="on-item on-item-link" onclick="closeModal();addNotification(\'🔖\',\'Post saved\',function(){})">🔖&nbsp; Save post</div>'+
    '<div class="on-item on-item-link" onclick="closeModal();sharePost()">🔗&nbsp; Copy link</div>'+
    '<div class="on-item on-item-link" onclick="closeModal();addNotification(\'🚩\',\'Thanks — we\\\'ll review this post\',function(){})">🚩&nbsp; Report post</div>'
  );
}
function sharePost(){
  try{ navigator.clipboard.writeText(window.location.href); }catch(e){}
  addNotification('🔗','Post link copied to clipboard',function(){});
}
function openCommentModal(btn){
  const post=btn.closest('.post');
  openModal('Add a comment','<textarea class="form-textarea" id="newComment" placeholder="Write a comment…"></textarea><div class="pg-action" style="margin-top:var(--sp-1h)" id="submitCommentBtn">Post comment</div>');
  document.getElementById('submitCommentBtn').onclick=function(){
    const text=document.getElementById('newComment').value.trim();
    if(!text) return;
    const psc=post.querySelector('.ps-c');
    const n=parseInt(psc.textContent,10)+1;
    psc.textContent=n+' comments';
    closeModal();
  };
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
function closeMobileChat(){
  document.querySelector('.groups-layout').classList.remove('chat-open');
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
function renderNotifications(){
  const list=document.getElementById('notifList');
  list.innerHTML='';
  (DB.notifications||[]).filter(function(n){return !n.account_id||isMe(n.account_id);}).forEach(function(n){
    const el=document.createElement('div');
    el.className='notif-item'+(n.unread?' unread':'');
    el.onclick=function(){showPage(n.link_page);};
    el.innerHTML='<div class="notif-ico">'+escapeHtml(n.icon)+'</div><div class="notif-body"><div class="notif-text">'+escapeHtml(n.text)+'</div>'+
      '<div class="notif-time">'+escapeHtml(n.time_label)+'</div></div>'+(n.unread?'<div class="notif-dot"></div>':'');
    list.appendChild(el);
  });
}
function updateNotifBadge(){
  const count=document.querySelectorAll('#notifList .notif-item.unread').length;
  const badge=document.getElementById('notifBadge');
  if(!badge) return;
  if(count>0){badge.textContent=count;badge.style.display='flex';}
  else{badge.style.display='none';}
}
function markAllRead(){
  document.querySelectorAll('#notifList .notif-item').forEach(n=>{
    n.classList.remove('unread');
    const d=n.querySelector('.notif-dot');
    if(d) d.remove();
  });
  updateNotifBadge();
}
function addNotification(icon,text,onClickFn){
  const list=document.getElementById('notifList');
  const div=document.createElement('div');
  div.className='notif-item unread';
  div.onclick=onClickFn;
  div.innerHTML='<div class="notif-ico">'+escapeHtml(icon)+'</div><div class="notif-body"><div class="notif-text">'+escapeHtml(text)+'</div><div class="notif-time">Just now</div></div><div class="notif-dot"></div>';
  list.prepend(div);
  updateNotifBadge();
}
/* ── friend birthdays — auto-posted as a generic Admin announcement in the
   BMU Family chat, with a matching notification (app's fixed "today" is
   June 12, so Maria's birthday fires on load to demo the feature). ── */
function checkFriendBirthdays(){
  const today='06-12';
  (DB.people||[]).forEach(function(p){
    if(p.birthday!==today) return;
    const msg='🎉 Today is '+p.name+"'s birthday! Join us in wishing them a wonderful year ahead 🎂";
    if(chatMessages.bmufamily) chatMessages.bmufamily.messages.push({sender:'Admin',init:'AD',grad:'linear-gradient(135deg,#071A33,#16366A)',text:msg,time:'08:00'});
    /* the announcement is public; only that person's friends are notified */
    if(ME.friendIds.indexOf(p.id)!==-1) addNotification('🎂','Admin: '+msg,function(){goToChat('bmufamily')});
  });
}
function markNotifRead(item){
  if(!item.classList.contains('unread')) return;
  item.classList.remove('unread');
  const dot=item.querySelector('.notif-dot');
  if(dot) dot.remove();
  updateNotifBadge();
}
document.getElementById('notifList').addEventListener('click',function(e){
  const item=e.target.closest('.notif-item');
  if(item) markNotifRead(item);
});
function showPage(id){
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.page-groups-wrap').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nl').forEach(n=>n.classList.remove('active'));
  const navEl=document.querySelector('[data-page="'+id+'"]');
  if(navEl) navEl.classList.add('active');
  if(id==='groups'){
    document.getElementById('page-groups').classList.add('active');
  } else {
    document.getElementById('page-'+id).classList.add('active');
  }
  if(document.documentElement.clientWidth<=768) closeMobileDrawers();
}
/* ── per-chat message threads (fixes chat window not updating on switch) ── */
let chatMessages={};
let chatCustomizations={};
function renderChatMessages(key,unreadCount){
  unreadCount=unreadCount||0;
  const msgs=document.getElementById('chatMsgs');
  if(key&&key.indexOf('club-')===0){
    const c=clubsData[key.slice(5)];
    if(c&&c.posts&&c.posts.length){
      msgs.innerHTML='<div class="date-sep">Recent</div>'+c.posts.map(function(p){
        return '<div class="msg"><div class="msg-av" style="background:'+escapeHtml(p.grad)+'">'+escapeHtml(p.init)+'</div><div class="msg-col"><div class="msg-sender">'+escapeHtml(p.name)+'</div><div class="msg-bubble">'+escapeHtml(p.text)+'</div><div class="msg-t">'+escapeHtml(p.time)+'</div></div></div>';
      }).join('');
      msgs.scrollTop=0;
      return;
    }
  }
  renderChatInto(msgs,chatMessages[key],unreadCount);
}
function renderChatInto(msgs,data,unreadCount){
  if(!data||!data.messages.length){
    msgs.innerHTML='<div class="chat-none"><div class="date-sep">No messages yet</div><div class="cv-pv-empty" style="text-align:center;padding:var(--sp-2)">Say hello 👋 to start the conversation</div></div>';
    return;
  }
  /* Group consecutive messages from the same sender: a burst reads as one block
     instead of four stamped rows, which is what makes a thread feel like a real
     messenger. The avatar keeps its space (visibility) so bubbles stay aligned. */
  const list=data.messages;
  const firstUnread=unreadCount>0?Math.max(0,list.length-unreadCount):-1;
  msgs.innerHTML='<div class="date-sep">'+escapeHtml(data.date)+'</div>'+list.map(function(m,i){
    const prev=list[i-1];
    const sameSender=prev&&(!!prev.me===!!m.me)&&(prev.me||prev.sender===m.sender);
    const divider=(i===firstUnread)?'<div class="date-sep unread-sep"><span>New messages</span></div>':'';
    const cls='msg'+(m.me?' me':'')+(sameSender?' grouped':'');
    const av=m.me
      ? meAvatar()
      : '<div class="msg-av" style="'+escapeHtml(avatarStyle(m.grad))+'">'+escapeHtml(m.init||'')+'</div>';
    const sender=(!m.me&&!sameSender)?'<div class="msg-sender">'+escapeHtml(m.sender||'')+'</div>':'';
    const tick=m.me?'<span class="msg-tick">✓✓</span>':'';
    return divider+'<div class="'+cls+'">'+av+'<div class="msg-col">'+sender+
      '<div class="msg-bubble">'+escapeHtml(m.text||'')+'</div>'+
      '<div class="msg-t">'+escapeHtml(m.time||'')+tick+'</div></div></div>';
  }).join('');
  msgs.scrollTop=msgs.scrollHeight;
}
function loadChat(el,name,bg,ico,meta){
  document.querySelectorAll('.gr').forEach(g=>g.classList.remove('active'));
  el.classList.add('active');
  const key=el.dataset.chat;
  const cust=chatCustomizations[key]||{};
  const displayName=cust.nickname||name;
  const displayColor=cust.color||bg;
  document.getElementById('chatIco').textContent=ico;
  document.getElementById('chatIco').style.cssText=avatarStyle(displayColor);
  document.getElementById('chatName').textContent=displayName;
  document.getElementById('chatMeta').textContent=meta;
  document.querySelector('.chat-inp-box').placeholder='Message '+displayName+'…';
  /* opening a conversation reads it — clear the badge for real */
  const conv=myConversations.find(function(c){return c.id===key;});
  const hadUnread=conv&&conv.unread?conv.unread:0;
  if(conv&&conv.unread){
    conv.unread=0;
    const badge=el.querySelector('.gr-badge');
    if(badge) badge.remove();
    updateChatBadge();
  }
  renderChatMessages(key,hadUnread);
  document.querySelector('.groups-layout').classList.add('chat-open');
}
/* ── chat customization (nickname, icon colour, mute) ── */
let CUST_COLORS=[];
let custSelectedColor=null;
function openChatCustomize(){
  const row=document.querySelector('.gr.active');
  if(!row||!row.dataset.chat){
    addNotification('🎨','Select a conversation first to customize it',function(){});
    return;
  }
  const key=row.dataset.chat;
  const cust=chatCustomizations[key]||{};
  custSelectedColor=cust.color||null;
  const currentName=document.getElementById('chatName').textContent;
  openModal('Customize chat',
    '<div class="form-row"><label class="form-label">Nickname</label><input class="form-input" id="custNickname" type="text" value="'+escapeHtml(cust.nickname||'')+'" placeholder="'+escapeHtml(currentName)+'"></div>'+
    '<div class="form-row"><label class="form-label">Icon colour</label><div class="cust-color-row">'+
      CUST_COLORS.map(function(c){return '<div class="cust-color-swatch'+(c===cust.color?' sel':'')+'" style="background:'+escapeHtml(c)+'" onclick="pickCustColor(this,'+jsArg(c)+')"></div>';}).join('')+
    '</div></div>'+
    '<div class="form-row" style="display:flex;align-items:center;gap:var(--sp-1)"><input type="checkbox" id="custMute"'+(cust.muted?' checked':'')+' style="width:16px;height:16px"><label for="custMute" style="font-size:var(--fs-sm);color:var(--t2)">Mute notifications for this chat</label></div>'+
    '<div class="pg-action" onclick="saveChatCustomization('+jsArg(key)+')">Save</div>'
  );
}
function pickCustColor(el,color){
  document.querySelectorAll('.cust-color-swatch').forEach(s=>s.classList.remove('sel'));
  el.classList.add('sel');
  custSelectedColor=color;
}
function saveChatCustomization(key){
  const prev=chatCustomizations[key]||{};
  const nicknameInput=document.getElementById('custNickname').value.trim();
  const muted=document.getElementById('custMute').checked;
  const color=custSelectedColor||prev.color||null;
  chatCustomizations[key]={nickname:nicknameInput||null,color:color,muted:muted};
  const displayName=nicknameInput||document.getElementById('chatName').textContent.replace(/ 🔕$/,'');
  document.getElementById('chatName').textContent=displayName;
  document.querySelector('.chat-inp-box').placeholder='Message '+displayName+'…';
  if(color) document.getElementById('chatIco').style.cssText=avatarStyle(color);
  const row=document.querySelector('.gr[data-chat="'+key+'"]');
  if(row){
    const nameEl=row.querySelector('.gr-name');
    nameEl.textContent=displayName+(muted?' 🔕':'');
    if(color){ const ico=row.querySelector('.gr-ico'); ico.style.background=color; ico.style.color=''; ico.style.border=''; }
  }
  addNotification('🎨','Chat customized — changes saved for this session',function(){});
  closeModal();
}
/* key is a conversation id or a person's chat_key. People are resolved first, because the
   same thread is "timur" from one side and Alex's from the other. */
function goToChat(key){
  const p=(DB.people||[]).find(function(x){return x.chat_key===key;});
  if(p){ openDirectChat(p.id); return; }
  showPage('groups');
  const el=document.querySelector('.gr[data-chat="'+key+'"]');
  if(el) el.click();
}
/* Shared by every 1:1/group chat window (Groups & Messages, HelpDesk,
   Career Centre advisor) — appends a timestamped "me" bubble and scrolls. */
function sendChatMsg(inputId,msgsId){
  const inp=document.getElementById(inputId);
  const txt=inp.value.trim();
  if(!txt) return;
  const msgs=document.getElementById(msgsId);
  const none=msgs.querySelector('.chat-none');
  if(none) none.remove();
  const d=document.createElement('div');
  d.className='msg me';
  const t=new Date();
  const ts=t.getHours()+':'+String(t.getMinutes()).padStart(2,'0');
  d.innerHTML=meAvatar()+'<div class="msg-col"><div class="msg-bubble"></div><div class="msg-t">'+ts+'</div></div>';
  d.querySelector('.msg-bubble').textContent=txt;
  msgs.appendChild(d);
  msgs.scrollTop=msgs.scrollHeight;
  inp.value='';
  showTypingThenReply(msgs);
}
/* A reply never arrives instantly in a real messenger — show the typing bubble
   first, then swap it for the message. */
function showTypingThenReply(msgs){
  if(!msgs||msgs.querySelector('.typing')) return;
  const t=document.createElement('div');
  t.className='msg typing';
  t.innerHTML='<div class="msg-av" style="background:var(--t3)">·</div>'+
    '<div class="msg-col"><div class="msg-bubble typing-bubble"><i></i><i></i><i></i></div></div>';
  msgs.appendChild(t);
  msgs.scrollTop=msgs.scrollHeight;
  setTimeout(function(){ if(t.parentNode) t.remove(); },1800);
}
function sendMsg(){sendChatMsg('chatInput','chatMsgs');}
function insertChatEmoji(){
  const inp=document.getElementById('chatInput');
  if(!inp) return;
  inp.value+='🙂';
  inp.focus();
}
/* Shared by every join/apply/sign-up button (.jbtn.join <-> .jbtn.joined)
   across Clubs, Marketplace-adjacent CDC jobs, Calendar clubs mode, Club
   Detail and Volunteers Club — only the two labels differ per use. */
function toggleJoinState(btn,onLabel,offLabel){
  if(btn.classList.contains('join')){btn.classList.replace('join','joined');btn.textContent=onLabel;}
  else{btn.classList.replace('joined','join');btn.textContent=offLabel;}
}
function toggleJoin(btn){toggleJoinState(btn,'✓ Joined','Join');}
const MONTH_NAMES=['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTH_ABBR=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function getMonthLayout(year,month){
  let startWd=new Date(year,month,1).getDay();
  startWd=(startWd+6)%7;
  const numDays=new Date(year,month+1,0).getDate();
  const prevNumDays=new Date(year,month,0).getDate();
  return {startWd:startWd,numDays:numDays,prevNumDays:prevNumDays};
}
const CAL_EVENT_DAYS={5:1,11:1,12:1,13:1,15:1,18:1,20:1,21:1,25:1,28:1};
let calYear=2026, calMonth=5;
function navCalMonth(delta){
  calMonth+=delta;
  if(calMonth<0){calMonth=11;calYear--;}
  else if(calMonth>11){calMonth=0;calYear++;}
  renderMainCalendar();
}
function renderMainCalendar(){
  const L=getMonthLayout(calYear,calMonth);
  const june=(calYear===2026&&calMonth===5);
  let html='';
  for(let i=L.startWd;i>0;i--) html+='<div class="cd other">'+(L.prevNumDays-i+1)+'</div>';
  for(let d=1;d<=L.numDays;d++){
    let cls='cd';
    if(june&&d===12) cls+=' today';
    if(june&&CAL_EVENT_DAYS[d]) cls+=' has-ev';
    html+='<div class="'+cls+'" onclick="selDay(this)">'+d+'</div>';
  }
  const trailing=(7-((L.startWd+L.numDays)%7))%7;
  for(let i=1;i<=trailing;i++) html+='<div class="cd other">'+i+'</div>';
  document.getElementById('calDays').innerHTML=html;
  document.getElementById('calMonthLabel').textContent=MONTH_NAMES[calMonth]+' '+calYear;
  document.getElementById('calEventsHd').textContent='Upcoming — '+MONTH_NAMES[calMonth]+' '+calYear;
  document.getElementById('calEventsJune').style.display=june?'':'none';
  const extraCount=document.getElementById('calEventsExtra').children.length;
  document.getElementById('calEventsEmpty').style.display=(!june&&extraCount===0)?'':'none';
}
let calSelectedDay=null;
function selDay(el){
  document.querySelectorAll('.cd').forEach(d=>d.classList.remove('sel'));
  const day=parseInt(el.textContent,10);
  if(calSelectedDay===day){        /* click the same day again to clear */
    calSelectedDay=null;
  } else {
    el.classList.add('sel');
    calSelectedDay=day;
  }
  applyCalFilter();
}
function switchCalMode(mode){
  document.querySelectorAll('.calmode-content').forEach(c=>c.classList.remove('active'));
  document.getElementById('calmode-'+mode).classList.add('active');
  document.querySelectorAll('.mode-btn').forEach(b=>b.classList.remove('active'));
  document.querySelector('.mode-btn[onclick*="\''+mode+'\'"]').classList.add('active');
}
function toggleClubCal(btn){
  const adding=btn.classList.contains('join');
  toggleJoinState(btn,'✓ Added to Calendar','+ Add to Calendar');
  const title=btn.dataset.evTitle, day=parseInt(btn.dataset.evDay,10);
  if(!title||!day) return;
  const rowId='clubcal-'+day+'-'+title.replace(/\W+/g,'');
  if(adding){
    if(document.getElementById(rowId)) return;
    const row=document.createElement('div');
    row.id=rowId; row.className='ev-row'; row.dataset.cat='social'; row.style.cursor='default';
    row.innerHTML='<div class="ev-db"><div class="ev-mo">Jun</div><div class="ev-dy">'+day+'</div></div>'+
      '<div class="ev-clr" style="background:'+escapeHtml(btn.dataset.evColor||'#0B2444')+'"></div>'+
      '<div class="ev-inf"><div class="ev-tit"></div><div class="ev-det"></div></div>';
    row.querySelector('.ev-tit').textContent=title;
    row.querySelector('.ev-det').textContent=btn.dataset.evDet||'';
    document.getElementById('calEventsExtra').prepend(row);
    CAL_EVENT_DAYS[day]=1;
    addNotification('🗓️','"'+title+'" was added to your Calendar',function(){showPage('calendar')});
  } else {
    const row=document.getElementById(rowId);
    if(row) row.remove();
    if(!document.querySelector('#calEventsExtra .ev-row[data-day="'+day+'"]')) delete CAL_EVENT_DAYS[day];
  }
  renderMainCalendar();
  applyCalFilter();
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
function toggleLocationShare(btn){
  const sharing=btn.classList.toggle('sharing');
  btn.innerHTML=sharing
    ?'<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10a8 8 0 10-16 0c0 6 8 10 8 10z"/><circle cx="12" cy="12" r="3"/></svg>Sharing location'
    :'<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10a8 8 0 10-16 0c0 6 8 10 8 10z"/><circle cx="12" cy="12" r="3"/><line x1="4" y1="4" x2="20" y2="20"/></svg>Location hidden';
  /* actually act on it: hide the "you are here" marker (and its pulsing ring) */
  const mePin=document.querySelector('#mapCanvas .pin-me');
  if(mePin) mePin.style.display=sharing?'':'none';
  const meLegend=document.getElementById('mapLegendMe');
  if(meLegend) meLegend.style.display=sharing?'':'none';
  addNotification(sharing?'📍':'🙈',
    sharing?'Your location is visible to BMU friends on the map':'Location sharing turned off',
    function(){showPage('map');});
}
function focusMapEvent(id){
  document.querySelectorAll('.ev-row').forEach(r=>r.classList.remove('hl'));
  const el=document.getElementById('mapev-'+id);
  if(el){el.classList.add('hl');el.scrollIntoView({block:'nearest'});}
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
  if(tabBtn) tabBtn.classList.add('active');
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

/* ── THERAPIST ──
   Two independent calendars are in play: the THERAPIST'S availability (green-dot days
   below, set by the counsellor) and the STUDENT'S personal Calendar (the lectures/events
   already on the Calendar page). Slot conflict checks are pre-computed here against that
   real Calendar data, so a student can't accidentally double-book over class. */
let therapistSlots={};
let therapistProfiles={};
function viewTherapistProfile(key){
  const p=therapistProfiles[key];
  document.getElementById('tdAv').textContent=p.initials;
  document.getElementById('tdAv').style.background=p.avBg;
  document.getElementById('tdName').textContent=p.name;
  document.getElementById('tdCred').textContent=p.credentials;
  document.getElementById('tdRating').textContent=p.rating;
  document.getElementById('tdStats').innerHTML=p.stats.map(s=>'<div class="td-stat"><b>'+escapeHtml(s.n)+'</b>'+escapeHtml(s.l)+'</div>').join('');
  document.getElementById('tdEducation').innerHTML=p.education.map(e=>'<li>'+escapeHtml(e)+'</li>').join('');
  document.getElementById('tdCerts').innerHTML=p.certifications.map(c=>'<span class="pill p-navy">'+escapeHtml(c)+'</span>').join('');
  document.getElementById('tdSpecialties').innerHTML=p.specialties.map(s=>'<span class="pill p-accent">'+escapeHtml(s)+'</span>').join('');
  document.getElementById('tdBio').textContent=p.bio;
  const panel=document.getElementById('therapistDetail');
  panel.dataset.key=key;
  panel.style.display='block';
  panel.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function closeTherapistProfile(){
  document.getElementById('therapistDetail').style.display='none';
}
function bookFromProfile(){
  const key=document.getElementById('therapistDetail').dataset.key;
  const btn=document.querySelector('.therapist-card[data-therapist="'+key+'"] .jbtn');
  if(btn) btn.click();
  closeTherapistProfile();
  document.querySelector('.cal-card').scrollIntoView({block:'start',behavior:'smooth'});
}
let currentTherapist='amina', currentTherapistName='Dr. Amina Rashidova', currentDay='12', selectedSlot=null;
let therYear=2026, therMonth=5;
let therBookedDays={};
function isTherJune2026(){return therYear===2026&&therMonth===5;}
function navTherMonth(delta){
  therMonth+=delta;
  if(therMonth<0){therMonth=11;therYear--;}
  else if(therMonth>11){therMonth=0;therYear++;}
  renderTherCalendar();
}
function renderTherCalendar(){
  const L=getMonthLayout(therYear,therMonth);
  const june=isTherJune2026();
  let html='';
  for(let i=L.startWd;i>0;i--) html+='<div class="cd other">'+(L.prevNumDays-i+1)+'</div>';
  for(let d=1;d<=L.numDays;d++){
    let cls='cd';
    const isToday=june&&d===12;
    if(isToday) cls+=' today';
    if(june&&therapistSlots[currentTherapist]&&therapistSlots[currentTherapist][String(d)]) cls+=' avail';
    if(therBookedDays[therYear+'-'+therMonth+'-'+d]) cls+=' booked';
    html+='<div class="'+cls+'" onclick="selectTherapistDay(this,'+jsArg(d)+')">'+d+'</div>';
  }
  const trailing=(7-((L.startWd+L.numDays)%7))%7;
  for(let i=1;i<=trailing;i++) html+='<div class="cd other">'+i+'</div>';
  document.getElementById('therapistCalDays').innerHTML=html;
  document.getElementById('therMonthLabel').textContent=MONTH_NAMES[therMonth]+' '+therYear;
}
function selectTherapist(btn,key,name){
  document.querySelectorAll('.therapist-card').forEach(c=>c.classList.remove('active'));
  btn.closest('.therapist-card').classList.add('active');
  currentTherapist=key; currentTherapistName=name;
  document.getElementById('bookingWithName').textContent=name;
  document.getElementById('confirmCard').style.display='none';
  selectedSlot=null;
  renderTherCalendar();
  renderSlots();
}
function selectTherapistDay(el,day){
  document.querySelectorAll('#therapistCalDays .cd').forEach(d=>d.classList.remove('sel'));
  if(!el.classList.contains('today')) el.classList.add('sel');
  currentDay=day;
  document.getElementById('slotsDayLabel').textContent=MONTH_ABBR[therMonth]+' '+day;
  document.getElementById('confirmCard').style.display='none';
  selectedSlot=null;
  renderSlots();
}
function renderSlots(){
  const grid=document.getElementById('slotGrid');
  const slots=isTherJune2026() ? ((therapistSlots[currentTherapist]||{})[currentDay]||[]) : [];
  if(!slots.length){
    grid.innerHTML='<div style="grid-column:1/-1;color:var(--t3);font-size:var(--fs-sm);padding:var(--sp-1) 0">No availability this day — pick a green-marked day on the calendar (June 2026 has this therapist\'s schedule).</div>';
    return;
  }
  grid.innerHTML=slots.map(s=>{
    if(s.conflict) return '<div class="slot conflict" title="'+escapeHtml(s.conflict)+'">'+escapeHtml(s.t)+'<div class="slot-note">⚠ Conflicts with your Calendar</div></div>';
    return '<div class="slot" onclick="pickSlot(this,'+jsArg(s.t)+')">'+escapeHtml(s.t)+'</div>';
  }).join('');
}
function pickSlot(el,time){
  document.querySelectorAll('.slot').forEach(s=>s.classList.remove('sel'));
  el.classList.add('sel');
  selectedSlot=time;
  document.getElementById('confirmTherapist').textContent=currentTherapistName;
  document.getElementById('confirmWhen').textContent=MONTH_NAMES[therMonth]+' '+currentDay+', '+therYear+' · '+time;
  document.getElementById('confirmCard').style.display='block';
  document.getElementById('confirmCard').scrollIntoView({block:'nearest',behavior:'smooth'});
}
function setFormat(btn){
  document.querySelectorAll('.fmt-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
}
/* Single implementation of "this commitment lands on the Calendar", so every
   booking path stays in sync with the June grid instead of each re-deriving it. */
function addToCalendar(day,title,detail,color,cat){
  const cx=document.getElementById('calEventsExtra');
  const dy=parseInt(day,10);
  if(!cx||!dy) return;
  const row=document.createElement('div');
  row.className='ev-row'; row.dataset.cat=cat||'academic'; row.style.cursor='default';
  row.innerHTML='<div class="ev-db"><div class="ev-mo">Jun</div><div class="ev-dy">'+dy+'</div></div>'+
    '<div class="ev-clr" style="background:'+escapeHtml(color||'var(--navy-ink)')+'"></div>'+
    '<div class="ev-inf"><div class="ev-tit"></div><div class="ev-det"></div></div>';
  row.querySelector('.ev-tit').textContent=title;
  row.querySelector('.ev-det').textContent=detail;
  cx.prepend(row);
  CAL_EVENT_DAYS[dy]=1;
  renderMainCalendar();
  if(typeof applyCalFilter==='function') applyCalFilter();
}
function confirmBooking(){
  if(!selectedSlot) return;
  const list=document.getElementById('myAppointments');
  const placeholder=list.querySelector('.ev-row');
  if(placeholder && placeholder.textContent.includes('No appointments')) placeholder.remove();
  const row=document.createElement('div');
  row.className='ev-row';
  row.onclick=function(){showPage('calendar')};
  row.innerHTML='<div class="ev-db"><div class="ev-mo">'+MONTH_ABBR[therMonth]+'</div><div class="ev-dy">'+escapeHtml(currentDay)+'</div></div><div class="ev-clr" style="background:var(--green)"></div><div class="ev-inf"><div class="ev-tit">'+escapeHtml(currentTherapistName)+'</div><div class="ev-det">'+escapeHtml(selectedSlot)+' · Added to your Calendar</div></div>';
  list.prepend(row);
  therBookedDays[therYear+'-'+therMonth+'-'+currentDay]=true;
  renderTherCalendar();
  if(isTherJune2026()) addToCalendar(currentDay,currentTherapistName,selectedSlot+' · Wellbeing appointment','var(--green)','academic');
  document.querySelectorAll('.slot.sel').forEach(s=>{
    s.classList.remove('sel');s.classList.add('booked');
    s.onclick=null;s.textContent=s.textContent+' ✓';
  });
  addNotification('🩺','Your appointment with '+currentTherapistName+' is confirmed for '+MONTH_NAMES[therMonth]+' '+currentDay+', '+therYear+' · '+selectedSlot,function(){showPage('therapist')});
  document.getElementById('confirmCard').style.display='none';
  selectedSlot=null;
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
  if(t){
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
let trackReqVoted={};
function renderTrackRequests(){
  const box=document.getElementById('trackRequestsList');
  if(!box) return;
  const rows=(DB.track_requests||[]).slice().sort(function(a,b){return b.votes-a.votes;});
  if(!rows.length){ box.innerHTML='<div class="cv-pv-empty">No requests yet — be the first to ask for a track.</div>'; return; }
  box.innerHTML=rows.map(function(r){
    const played=r.status==='played';
    return '<div class="req-item">'+
      '<div class="req-vote'+(trackReqVoted[r.id]?' voted':'')+'" onclick="voteTrackRequest(this,'+jsArg(r.id)+')">'+
        '<svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg>'+
        '<span class="req-votes" id="tvotes-'+escapeHtml(r.id)+'">'+r.votes+'</span></div>'+
      '<div class="req-body"><div class="req-target">'+escapeHtml(r.title)+' — '+escapeHtml(r.artist)+'</div>'+
      '<div class="req-topic">'+escapeHtml(r.note||('Requested by '+r.requested_by))+'</div></div>'+
      '<div style="text-align:right;flex-shrink:0">'+
      (played?'<span class="st-tag" style="background:var(--green-lt);color:var(--green)">Played</span>'
             :'<span class="st-tag">Queued</span>')+'</div></div>';
  }).join('');
}
function voteTrackRequest(el,id){
  const r=(DB.track_requests||[]).find(function(x){return x.id===id;});
  if(!r) return;
  if(trackReqVoted[id]){ r.votes--; trackReqVoted[id]=false; el.classList.remove('voted'); }
  else{ r.votes++; trackReqVoted[id]=true; el.classList.add('voted'); }
  document.getElementById('tvotes-'+id).textContent=r.votes;
}
function submitTrackRequest(){
  const t=(document.getElementById('reqTrackTitle').value||'').trim();
  const ar=(document.getElementById('reqTrackArtist').value||'').trim();
  if(!t){ document.getElementById('reqTrackTitle').focus(); return; }
  if(!ar){ document.getElementById('reqTrackArtist').focus(); return; }
  const note=(document.getElementById('reqTrackNote').value||'').trim();
  const id='treq-new-'+((DB.track_requests||[]).length+1);
  (DB.track_requests||[]).push({id:id,title:t,artist:ar,note:note,votes:1,requested_by:'You',status:'queued'});
  trackReqVoted[id]=true;
  renderTrackRequests();
  document.getElementById('reqTrackTitle').value='';
  document.getElementById('reqTrackArtist').value='';
  document.getElementById('reqTrackNote').value='';
  addNotification('🎶','Your request for "'+t+'" was sent to the studio',function(){showPage('radio');switchRadioTab('requests');});
}

/* ── Studio chat — direct line to whoever is on air ── */
function renderRadioChat(){
  const log=document.getElementById('radioChatLog');
  if(!log) return;
  log.innerHTML=(DB.radio_chat||[]).map(function(m){
    return radioChatRow(isMe(m.account_id), m.author, m.text, m.time_label);
  }).join('');
  log.scrollTop=log.scrollHeight;
}
function radioChatRow(self,author,text,time){
  return '<div class="rc-msg'+(self?' me':'')+'">'+
    '<div class="rc-who">'+escapeHtml(self?'You':author)+' · '+escapeHtml(time)+'</div>'+
    '<div class="rc-bubble">'+escapeHtml(text)+'</div></div>';
}
function sendRadioChat(){
  const inp=document.getElementById('radioChatInput');
  const text=(inp.value||'').trim();
  if(!text) return;
  const log=document.getElementById('radioChatLog');
  log.insertAdjacentHTML('beforeend', radioChatRow(true,'You',text,'now'));
  inp.value='';
  log.scrollTop=log.scrollHeight;
  /* the studio replies — no backend, so this is a canned acknowledgement */
  setTimeout(function(){
    log.insertAdjacentHTML('beforeend', radioChatRow(false,'Sabina (on air)','Got it — shout-out coming up after this track! 🎧','now'));
    log.scrollTop=log.scrollHeight;
  }, 1200);
}
/* quiz runner lives in the Study section (startAcademicQuiz) */
function toggleLike(btn){
  const liked=btn.classList.toggle('liked');
  const stats=btn.closest('.post') && btn.closest('.post').querySelector('.ps-l');
  if(!stats) return;
  /* the count is the trailing text node after the reaction bubbles */
  const node=[...stats.childNodes].reverse().find(function(n){return n.nodeType===3&&/\d/.test(n.textContent);});
  if(!node) return;
  const n=parseInt(node.textContent.replace(/[^\d]/g,''),10);
  if(isNaN(n)) return;
  node.textContent=(liked?n+1:n-1)+' reactions';
}
function rateStudy(starEl,val){
  const row=starEl.closest('.star-row');
  row.dataset.rated=val;
  row.querySelectorAll('.star').forEach((s,i)=>s.classList.toggle('on',i<val));
}
function toggleFeedback(btn){
  btn.closest('.study-foot').nextElementSibling.classList.toggle('open');
}
function submitFeedback(btn){
  const box=btn.closest('.fb-box');
  const ta=box.querySelector('.fb-input');
  if(!ta.value.trim()) return;
  const countEl=box.previousElementSibling.querySelector('.fb-count');
  const parts=countEl.textContent.split('·');
  const commentsNum=parseInt(parts[1],10)+1;
  countEl.textContent=parts[0].trim()+' · '+commentsNum+' comments';
  ta.value='';
  box.classList.remove('open');
}

/* ── HELPDESK ── */
function switchHDTab(name){switchTab('#page-helpdesk','svc-tab-content','hd','hd-',name);}
function sendHelpDeskMsg(){sendChatMsg('hdInput','hdMsgs');}
let lfCurrentType='Lost';
function setLFType(btn,type){
  document.querySelectorAll('#lfTypeToggle .fmt-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  lfCurrentType=type;
}
function submitLostFound(){
  const name=document.getElementById('lfItemName').value.trim();
  const loc=document.getElementById('lfLocation').value.trim();
  if(!name||!loc){alert('Please add at least an item name and location.');return;}
  const cat=document.getElementById('lfCategory').value;
  const date=document.getElementById('lfDate').value||'Today';
  const desc=document.getElementById('lfDesc').value.trim();
  const icons={'Electronics':'🎧','ID / Cards':'💳','Bag / Backpack':'🎒','Keys':'🔑','Clothing':'🧥','Other':'📦'};
  const list=document.getElementById('lfList');
  const div=document.createElement('div');
  div.className='lf-item';
  div.dataset.status=lfCurrentType;
  div.innerHTML='<div class="lf-thumb">'+(icons[cat]||'📦')+'</div><div class="lf-body"><div class="lf-hd"><div class="lf-title">'+escapeHtml(name)+'</div><span class="pill '+(lfCurrentType==='Lost'?'p-red':'p-green')+'">'+lfCurrentType+'</span></div><div class="lf-meta">📍 '+escapeHtml(loc)+' · '+escapeHtml(date)+'</div>'+(desc?'<div class="lf-desc">'+escapeHtml(desc)+'</div>':'')+'<div class="lf-foot"><div class="lf-poster">Posted by you</div><button class="pg-action-outline" onclick="switchHDTab(\'chat\')">'+(lfCurrentType==='Lost'?'I found this':'Claim')+'</button></div></div>';
  list.prepend(div);
  applyLFFilter();
  addNotification('🔎','Your '+lfCurrentType.toLowerCase()+'-item report for "'+name+'" was submitted',function(){showPage('helpdesk');switchHDTab('lf');});
  document.getElementById('lfItemName').value='';
  document.getElementById('lfLocation').value='';
  document.getElementById('lfDate').value='';
  document.getElementById('lfDesc').value='';
  switchHDTab('lf');
}

/* ── CAREER DEVELOPMENT CENTRE ── */
function switchCDCTab(name){switchTab('#page-career','svc-tab-content','cdc','cdc-',name);}
function sendCDCMsg(){sendChatMsg('cdcInput','cdcMsgs');}
function toggleSaveJob(el){
  el.classList.toggle('saved');
}
function toggleApplyJob(btn){toggleJoinState(btn,'✓ Applied','Apply');}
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
  const val=inp.value.trim();
  if(!val) return;
  const list=document.getElementById('cvSkillsList');
  const span=document.createElement('span');
  span.className='cv-skill';
  span.innerHTML='<span class="sk-label">'+escapeHtml(val)+'</span><span class="sk-x" onclick="this.parentElement.remove();renderCVPreview()">✕</span>';
  list.appendChild(span);
  inp.value='';
  renderCVPreview();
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

/* ── CLUB DETAIL ── */
let clubsData={};
let currentClubKey=null;
function openClub(key){
  const c=clubsData[key];
  if(!c) return;
  currentClubKey=key;
  document.getElementById('clubCover').style.background=c.gradient;
  document.getElementById('clubEmoji').textContent=c.emoji;
  document.getElementById('clubName').textContent=c.name;
  document.getElementById('clubCategory').textContent=c.category;
  document.getElementById('clubMemberCount').textContent=c.members+' members';
  document.getElementById('clubDesc').textContent=c.desc;
  document.getElementById('clubSchedule').innerHTML='<div class="tt-time">'+escapeHtml(c.schedule)+'</div><div class="tt-course">Next meeting</div><div class="tt-meta">'+escapeHtml(c.location)+'</div>';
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
    '<div class="lf-item"><div class="lf-thumb" style="background:'+escapeHtml(p.grad)+';color:#fff;font-family:\'Space Grotesk\',sans-serif;font-weight:700">'+escapeHtml(p.init)+'</div><div class="lf-body"><div class="lf-title">'+escapeHtml(p.name)+'</div><div class="lf-meta">'+escapeHtml(p.time)+'</div><div class="lf-desc">'+escapeHtml(p.text)+'</div></div></div>'
  ).join('');
  document.getElementById('clubMembersList').innerHTML=c.team.map(m=>
    '<div class="on-item"><div class="on-av" style="background:'+escapeHtml(m.grad)+'">'+escapeHtml(m.init)+'</div><div><div class="on-name">'+escapeHtml(m.name)+'</div><div class="on-st">'+escapeHtml(m.role)+'</div></div></div>'
  ).join('');
  document.getElementById('clubJoinBtn').className='jbtn joined';
  document.getElementById('clubJoinBtn').textContent='✓ Joined';
  switchClubTab('about');
  showPage('club');
}
function switchClubTab(name){switchTab('#page-club','svc-tab-content','clubdetail','club-',name);}
function toggleClubJoin(btn){toggleJoinState(btn,'✓ Joined','Join');}

/* ── GYM ── */
function switchGymTab(name){switchTab('#page-gym','svc-tab-content','gym','gym-',name);}
let gymCurrentPlan={key:'monthly',name:'Monthly Unlimited',price:180000};
function selectGymPlan(key,name,price){
  gymCurrentPlan={key:key,name:name,price:price};
  document.querySelectorAll('.plan-card').forEach(p=>p.classList.remove('current'));
  document.getElementById('plan-'+key).classList.add('current');
  document.getElementById('gymPlanName').textContent=name;
}
function renewGymSub(){
  document.getElementById('gymPlanStatus').textContent='Active · Renews Jul 12, 2026';
  document.getElementById('gymDaysLeft').textContent='30 days left';
  document.getElementById('gymProgressFill').style.width='100%';
  const list=document.getElementById('gymPaymentHistory');
  const row=document.createElement('div');
  row.className='ev-row';
  row.style.cursor='default';
  row.innerHTML='<div class="ev-db"><div class="ev-mo">Jun</div><div class="ev-dy">12</div></div><div class="ev-clr" style="background:var(--green)"></div><div class="ev-inf"><div class="ev-tit">'+escapeHtml(gymCurrentPlan.name)+' — '+gymCurrentPlan.price.toLocaleString()+' so\'m</div><div class="ev-det">Paid · Visa •••• 4242</div></div>';
  list.prepend(row);
  addNotification('🏋️','Your gym subscription was renewed — '+gymCurrentPlan.name,function(){showPage('gym');switchGymTab('sub');});
}

/* ── Sports Centre · facility booking ── */
const FAC_CAT_LABEL={court:'Court',pitch:'Pitch',pool:'Pool',studio:'Studio'};
/* 7-day window from the pinned "today" (2026-06-12, Friday) — all fall in
   June 2026, so a booking also lands on the main Calendar. */
const FAC_DAYS=[
  {d:12,dow:'Fri'},{d:13,dow:'Sat'},{d:14,dow:'Sun'},{d:15,dow:'Mon'},
  {d:16,dow:'Tue'},{d:17,dow:'Wed'},{d:18,dow:'Thu'}];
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
const facBooked={};                 /* key: id|dayIdx|time -> true (this session) */
let fbId=null, fbDayIdx=0, fbSlot=null;
function facSlotsFor(f){
  const from=parseInt(f.open_from,10), to=parseInt(f.open_to,10), out=[];
  for(let h=from;h<to;h++) out.push((h<10?'0':'')+h+':00');
  return out;
}
function openFacilityBooking(id){
  const f=(DB.sport_facilities||[]).find(function(x){return x.id===id;});
  if(!f) return;
  fbId=id; fbDayIdx=0; fbSlot=null;
  const days=FAC_DAYS.map(function(day,i){
    return '<div class="fb-day'+(i===0?' active':'')+'" onclick="selectFacilityDay('+i+',this)">'+day.dow+'<small>Jun '+day.d+'</small></div>';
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
  const busy=(fbDayIdx===0?(f.busy||[]):[]);
  grid.innerHTML=facSlotsFor(f).map(function(t){
    if(facBooked[fbId+'|'+fbDayIdx+'|'+t]) return '<div class="slot booked">'+t+' ✓</div>';
    if(busy.indexOf(t)!==-1) return '<div class="slot booked" title="Already booked">'+t+'<div class="slot-note">Taken</div></div>';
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
function confirmFacilityBooking(){
  if(!fbSlot||!fbId) return;
  const f=(DB.sport_facilities||[]).find(function(x){return x.id===fbId;});
  const day=FAC_DAYS[fbDayIdx];
  facBooked[fbId+'|'+fbDayIdx+'|'+fbSlot]=true;
  const list=document.getElementById('myBookingsList');
  const ph=list.querySelector('.ev-row');
  if(ph&&ph.textContent.indexOf('No bookings')!==-1) ph.remove();
  const row=document.createElement('div');
  row.className='ev-row'; row.style.cursor='default';
  row.innerHTML='<div class="ev-db"><div class="ev-mo">Jun</div><div class="ev-dy">'+day.d+'</div></div>'+
    '<div class="ev-clr" style="background:'+escapeHtml(f.color)+'"></div>'+
    '<div class="ev-inf"><div class="ev-tit"></div><div class="ev-det"></div></div>';
  row.querySelector('.ev-tit').textContent=f.name;
  row.querySelector('.ev-det').textContent=day.dow+' · '+fbSlot+' · Added to your Calendar';
  list.prepend(row);
  const cx=document.getElementById('calEventsExtra');
  if(cx){
    const crow=document.createElement('div');
    crow.className='ev-row'; crow.dataset.cat='social'; crow.style.cursor='default';
    crow.innerHTML='<div class="ev-db"><div class="ev-mo">Jun</div><div class="ev-dy">'+day.d+'</div></div>'+
      '<div class="ev-clr" style="background:'+escapeHtml(f.color)+'"></div>'+
      '<div class="ev-inf"><div class="ev-tit"></div><div class="ev-det"></div></div>';
    crow.querySelector('.ev-tit').textContent=f.name+' · '+fbSlot;
    crow.querySelector('.ev-det').textContent=f.venue;
    cx.prepend(crow); CAL_EVENT_DAYS[day.d]=1; renderMainCalendar();
    if(typeof applyCalFilter==='function') applyCalFilter();
  }
  renderFbSlots();
  resetFbConfirm();
  addNotification('🏟️','Booked '+f.name+' · Jun '+day.d+' · '+fbSlot,function(){showPage('gym');switchGymTab('book');});
  closeModal();
  fbSlot=null;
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
    if(b.action==='borrowed') actionBtn='<button class="jbtn joined" disabled style="opacity:.7;cursor:default">✓ Borrowed</button>';
    else if(b.action==='read') actionBtn='<button class="pg-action-outline" onclick="goToJournal('+jsArg(b.journalTab)+')">Read in Journal</button>';
    else actionBtn='<button class="jbtn join" onclick="borrowBook(this,'+jsArg(b.title)+')">Borrow</button>';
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
function borrowBook(btn,title){
  btn.className='jbtn joined';
  btn.textContent='✓ Borrowed';
  btn.disabled=true;
  btn.onclick=null;
  const list=document.getElementById('lrcRentalsList');
  const none=document.getElementById('lrcRentalsEmpty');
  if(none) none.remove();
  const row=document.createElement('div');
  row.className='ev-row';
  row.style.cursor='default';
  row.innerHTML='<div class="ev-db"><div class="ev-mo">Jul</div><div class="ev-dy">10</div></div><div class="ev-clr" style="background:#2563EB"></div><div class="ev-inf"><div class="ev-tit">'+escapeHtml(title)+'</div><div class="ev-det">Due Jul 10 · <span style="color:var(--t2)">28 days left</span></div></div>';
  list.prepend(row);
  addNotification('📚','You borrowed "'+title+'" — due in 28 days',function(){showPage('lrc');switchLRCTab('rentals');});
}
function switchLRCTab(name){switchTab('#page-lrc','svc-tab-content','lrc','lrc-',name);}

/* ── MOVIE CLUB ──
   A real ballot, not an upvote list: movieVote holds ONE film id, so voting for
   another film moves your vote rather than adding a second one. That single
   scalar (vs. the {id:true} maps used by the revision/track request widgets)
   is the whole one-vote-per-student rule. */
let movieVote=null;
function movieNominees(){ return DB.movie_nominees||[]; }
function movieTotalVotes(){ return movieNominees().reduce(function(t,m){return t+(m.votes||0);},0); }
function renderMovieVote(){
  const box=document.getElementById('movieBallot');
  if(!box) return;
  const rows=movieNominees().slice().sort(function(a,b){return b.votes-a.votes;});
  const total=movieTotalVotes();
  const lead=rows.length?rows[0].votes:0;
  box.innerHTML=rows.map(function(m){
    const pct=total?Math.round(m.votes/total*100):0;
    const mine=movieVote===m.id;
    const leading=m.votes===lead&&lead>0;
    return '<div class="mv-row'+(mine?' voted':'')+'" onclick="castMovieVote('+jsArg(m.id)+')">'+
      '<div class="mv-poster" style="background:'+escapeHtml(m.color)+'">'+escapeHtml(m.emoji)+'</div>'+
      '<div class="mv-body">'+
        '<div class="mv-hd"><span class="mv-title">'+escapeHtml(m.title)+'</span>'+
          '<span class="mv-year">'+escapeHtml(String(m.year))+'</span>'+
          (leading?'<span class="st-tag">Leading</span>':'')+'</div>'+
        '<div class="mv-meta">'+escapeHtml(m.director)+' · '+escapeHtml(m.genre)+'</div>'+
        '<div class="mv-syn">'+escapeHtml(m.synopsis||'')+'</div>'+
        '<div class="progress-track mv-bar"><div class="progress-fill" style="width:'+pct+'%"></div></div>'+
      '</div>'+
      '<div class="mv-tally"><div class="mv-count">'+m.votes+'</div><div class="mv-pct">'+pct+'%</div>'+
        '<div class="mv-pick">'+(mine?'✓ Your vote':'Vote')+'</div></div>'+
    '</div>';
  }).join('');
  const note=document.getElementById('movieVoteNote');
  if(note){
    const club=(DB.clubs||[]).find(function(c){return c.id==='movie';})||{};
    note.textContent='One vote each — tap another film to move it. Voting closes at the screening: '+
      (club.schedule||'')+' · '+(club.location||'')+'.';
  }
  const tot=document.getElementById('movieVoteTotal');
  if(tot) tot.textContent=total+' vote'+(total===1?'':'s')+' cast'+(movieVote?' · you have voted':' · you have not voted yet');
}
function castMovieVote(id){
  const list=movieNominees();
  const pick=list.find(function(m){return m.id===id;});
  if(!pick) return;
  if(movieVote===id){                       /* tapping your own choice withdraws it */
    pick.votes--; movieVote=null;
    renderMovieVote();
    return;
  }
  if(movieVote){                            /* moving a vote must release the old one */
    const prev=list.find(function(m){return m.id===movieVote;});
    if(prev) prev.votes--;
  }
  pick.votes++; movieVote=id;
  renderMovieVote();
  addNotification('🎬','You voted for "'+pick.title+'" as the next screening',function(){showPage('movieclub');});
}
function submitFilmSuggestion(){
  const t=(document.getElementById('filmTitle').value||'').trim();
  if(!t){ document.getElementById('filmTitle').focus(); return; }
  const y=(document.getElementById('filmYear').value||'').trim();
  if(!y){ document.getElementById('filmYear').focus(); return; }
  const why=(document.getElementById('filmWhy').value||'').trim();
  const id='mv-new-'+(movieNominees().length+1);
  movieNominees().push({id:id,title:t,year:y,director:'Suggested by a student',
    genre:'Student pick',synopsis:why||'Put forward by a club member.',
    emoji:'🎞️',color:'linear-gradient(135deg,#374151,#0B2444)',votes:0,suggested_by:'You'});
  castMovieVote(id);                        /* your suggestion carries your vote */
  document.getElementById('filmTitle').value='';
  document.getElementById('filmYear').value='';
  document.getElementById('filmWhy').value='';
  addNotification('🎞️','"'+t+'" was added to the ballot',function(){showPage('movieclub');});
}

/* ── VOLUNTEERS CLUB ── */
function switchVolTab(name){switchTab('#page-volclub','svc-tab-content','vol','vol-',name);}
function pickDonateAmt(el){
  el.parentElement.querySelectorAll('.donate-amt').forEach(function(a){a.classList.remove('sel')});
  el.classList.add('sel');
}
function donateToFund(btn){
  const wrap=btn.parentElement;
  const sel=wrap.querySelector('.donate-amt.sel');
  const amt=sel?parseInt(sel.textContent.replace(/,/g,''),10):10000;
  const card=btn.closest('.fund-card');
  const fill=card.querySelector('.progress-fill');
  const amountsEl=card.querySelector('.fund-amounts span:first-child b');
  const raised=parseInt(amountsEl.textContent.replace(/,/g,''),10)+amt;
  amountsEl.textContent=raised.toLocaleString();
  const goal=parseInt(card.querySelector('.fund-amounts span:last-child').textContent.replace(/[^\d]/g,''),10);
  const pct=Math.min(100,Math.round(raised/goal*100));
  fill.style.width=pct+'%';
  const title=card.querySelector('.fund-title').textContent;
  addNotification('💛','Thanks for donating '+amt.toLocaleString()+' so\'m to "'+title+'"!',function(){showPage('volclub');switchVolTab('fund');});
  if(sel) sel.classList.remove('sel');
}
function toggleVolunteerSignup(btn){toggleJoinState(btn,'✓ Signed up','Volunteer');}

/* ── STUDENTS' UNION ── */
function switchSUTab(name){switchTab('#page-su','svc-tab-content','su','su-',name);}
function renderSUContacts(){
  const wrap=document.getElementById('suClubContacts');
  wrap.innerHTML=Object.keys(clubsData).map(function(key){
    const c=clubsData[key];
    const lead=c.team&&c.team[0];
    if(!lead) return '';
    return '<div class="on-item on-item-link" onclick="openClub('+jsArg(key)+')"><div class="on-av" style="background:'+escapeHtml(lead.grad)+'">'+escapeHtml(lead.init)+'</div><div><div class="on-name">'+escapeHtml(lead.name)+'</div><div class="on-st">'+escapeHtml(lead.role)+' · '+escapeHtml(c.name)+'</div></div></div>';
  }).join('');
}
function submitSUFeedback(){
  const msg=document.getElementById('fbMessage').value.trim();
  if(!msg) return;
  const cat=document.getElementById('fbCategory').value;
  const anon=document.getElementById('fbAnon').checked;
  addNotification('🗳️','Your '+cat.toLowerCase()+' feedback was sent to the SU'+(anon?' anonymously':''),function(){showPage('su');switchSUTab('feedback');});
  document.getElementById('fbMessage').value='';
  document.getElementById('fbAnon').checked=false;
}
function changeTicketQty(btn,delta){
  const span=btn.parentElement.querySelector('.ticket-qty-val');
  let v=parseInt(span.textContent,10)+delta;
  if(v<1) v=1;
  if(v>10) v=10;
  span.textContent=v;
}
function buySUTicket(btn,title,unitPrice){
  const wrap=btn.parentElement;
  const qty=parseInt(wrap.querySelector('.ticket-qty-val').textContent,10);
  const total=qty*unitPrice;
  const card=btn.closest('.fund-card');
  const remainEl=card.querySelector('.fund-days');
  const remain=parseInt(remainEl.textContent.replace(/[^\d]/g,''),10)-qty;
  remainEl.textContent=Math.max(0,remain)+' tickets remaining';
  const totalText=total===0?'Free':total.toLocaleString()+" so'm";
  /* the UI promises this lands in the Calendar — make that true */
  const org=card.querySelector('.fund-org');
  const m=org?org.textContent.match(/([A-Za-z]{3})\s+(\d+),\s*2026/):null;
  if(m&&MONTH_ABBR.indexOf(m[1])===5){
    const dy=parseInt(m[2],10);
    const crow=document.createElement('div');
    crow.className='ev-row'; crow.dataset.cat='social'; crow.style.cursor='default';
    crow.innerHTML='<div class="ev-db"><div class="ev-mo">Jun</div><div class="ev-dy">'+dy+'</div></div>'+
      '<div class="ev-clr" style="background:#25356F"></div>'+
      '<div class="ev-inf"><div class="ev-tit"></div><div class="ev-det"></div></div>';
    crow.querySelector('.ev-tit').textContent=title;
    crow.querySelector('.ev-det').textContent=org.textContent;
    document.getElementById('calEventsExtra').prepend(crow);
    CAL_EVENT_DAYS[dy]=1;
    renderMainCalendar();
    applyCalFilter();
  }
  const list=document.getElementById('myTicketsList');
  const placeholder=list.querySelector('.ev-row');
  if(placeholder&&placeholder.textContent.includes('No tickets')) placeholder.remove();
  const row=document.createElement('div');
  row.className='ev-row';
  row.style.cursor='default';
  row.innerHTML='<div class="ev-db"><div class="ev-mo">×</div><div class="ev-dy">'+qty+'</div></div><div class="ev-clr" style="background:var(--navy)"></div><div class="ev-inf"><div class="ev-tit">'+escapeHtml(title)+'</div><div class="ev-det">'+totalText+' · Added to your Calendar</div></div>';
  list.prepend(row);
  addNotification('🎟️','You bought '+qty+' ticket'+(qty>1?'s':'')+' for "'+title+'"',function(){showPage('su');switchSUTab('tickets');});
  wrap.querySelector('.ticket-qty-val').textContent='1';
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
  const grid=document.getElementById('clubsGrid');
  if(!grid) return;
  grid.innerHTML=(DB.clubs||[]).map(function(c){
    const go=c.target_page?'showPage('+jsArg(c.target_page)+')':'openClub('+jsArg(c.id)+')';
    const mod=c.moderates_tab?'<div class="club-mod-tag">Runs: '+escapeHtml(MOD_TAB_LABEL[c.moderates_tab]||c.moderates_tab)+'</div>':'';
    return '<div class="club-card" data-cat="'+escapeHtml(c.category)+'" onclick="'+go+'">'+
      '<div class="club-cover" style="background:'+escapeHtml(c.gradient)+'">'+escapeHtml(c.emoji)+'</div>'+
      '<div class="club-body"><div class="club-name">'+escapeHtml(c.name)+'</div>'+mod+
      '<div class="club-desc">'+escapeHtml(c.description)+'</div>'+
      '<div class="club-foot"><div class="club-mems">'+escapeHtml(c.members)+' members</div>'+
      '<button class="jbtn joined" onclick="event.stopPropagation();toggleJoin(this)">✓ Joined</button>'+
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
function renderMarketplace(){
  const grid=document.getElementById('mktGrid');
  if(!grid) return;
  grid.innerHTML=(DB.marketplace_items||[]).map(function(m){
    return '<div class="mkt-card" data-cat="'+escapeHtml(m.category)+'" data-seller="'+escapeHtml(m.seller_id)+'" onclick="openMktDetail(this)">'+
      '<div class="mkt-img" style="background:'+escapeHtml(m.bg_color)+'">'+escapeHtml(m.emoji)+'</div>'+
      '<div class="mkt-body"><div class="mkt-title">'+escapeHtml(m.title)+'</div>'+
      '<div class="mkt-price">'+escapeHtml(m.price_label)+'</div>'+
      '<div class="mkt-row"><div class="mkt-cond">'+escapeHtml(m.condition)+'</div>'+
      '<div class="mkt-seller"><div class="mkt-av">'+escapeHtml(m.seller_initials)+'</div>'+escapeHtml(m.seller_name)+'</div>'+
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
  grid.innerHTML=(DB.media_items||[]).map(function(m,i){
    const gid='mg'+(i+1);
    const badge=m.media_type==='video'?'<div class="vid-badge">▶ '+escapeHtml(m.duration)+'</div>':'';
    const play=m.media_type==='video'?'<svg class="med-play" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>':'';
    return '<div class="med-item" data-media="'+escapeHtml(m.media_type)+'" data-mine="'+(m.is_mine?'1':'0')+'" onclick="openMedDetail(this)">'+
      '<svg viewBox="0 0 1 1"><defs><linearGradient id="'+gid+'" x1="0" y1="0" x2="1" y2="1">'+
      '<stop offset="0%" stop-color="'+escapeHtml(m.gradient_from)+'"/><stop offset="100%" stop-color="'+escapeHtml(m.gradient_to)+'"/>'+
      '</linearGradient></defs><rect width="1" height="1" fill="url(#'+gid+')"/></svg>'+badge+
      '<div class="med-over">'+play+'<div class="med-uploader">'+
      '<div class="med-uploader-av" style="background:'+escapeHtml(m.uploader_color)+'">'+escapeHtml(m.uploader_initials)+'</div>'+escapeHtml(m.uploader_name)+
      '</div></div></div>';
  }).join('');
  applyMediaFilter();
}
function applyMediaFilter(){
  applyCollectionFilter(document.getElementById('mediaGrid'),'.med-item',function(el){
    if(mediaFilter==='all') return true;
    if(mediaFilter==='mine') return el.dataset.mine==='1';
    return el.dataset.media===mediaFilter;
  },mediaFilter==='mine'?'You have not uploaded anything yet.':'Nothing here yet.');
}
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
  const june=document.getElementById('calEventsJune');
  const extra=document.getElementById('calEventsExtra');
  let shown=0;
  [june,extra].forEach(function(box){
    if(!box) return;
    box.querySelectorAll('.ev-row').forEach(function(r){
      const catOk=calFilter==='all'||r.dataset.cat===calFilter;
      const dyEl=r.querySelector('.ev-dy');
      const dayOk=!calSelectedDay||(dyEl&&parseInt(dyEl.textContent,10)===calSelectedDay);
      const ok=catOk&&dayOk;
      r.style.display=ok?'':'none';
      if(ok&&box.style.display!=='none') shown++;
    });
  });
  const hd=document.getElementById('calEventsHd');
  if(hd) hd.textContent=calSelectedDay?('Events — Jun '+calSelectedDay):'Upcoming — June 2026';
  /* only speak for the empty state while the month with events is on screen */
  const empty=document.getElementById('calEventsEmpty');
  if(empty&&june&&june.style.display!=='none') empty.style.display=shown?'none':'block';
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

/* ── Chat list (data-driven; club rows derived from the clubs table) ── */
const CHAT_SECTIONS=[
  {key:'academic', label:'📚 Academic groups'},
  {key:'personal', label:'👥 Friends'},
  {key:'official', label:'🏛 Official'},
  {key:'clubs',    label:'🎓 Clubs'},
  {key:'community',label:'🌐 BMU Community'}
];
function chatSectionLabel(sec){
  const lbl=document.createElement('div');
  lbl.className='gs-lbl'; lbl.dataset.sec=sec.key; lbl.textContent=sec.label;
  return lbl;
}
function chatRow(c){
  const el=document.createElement('div');
  el.className='gr';
  if(c.kind!=='shortcut') el.dataset.chat=c.id;
  el.dataset.cat=c.category;
  el.innerHTML='<div class="gr-ico"></div><div class="gr-body"><div class="gr-name"></div>'+
    '<div class="gr-prev"></div></div><div class="gr-meta"><div class="gr-time"></div></div>';
  const ico=el.querySelector('.gr-ico');
  ico.style.cssText=avatarStyle(c.gradient); ico.textContent=c.icon;
  /* presence only means something for a 1:1 chat, not a group or an office */
  if(c.category==='personal'){
    const dot=document.createElement('div');
    dot.className='on-dot'; dot.style.background='var(--green)';
    ico.style.position='relative'; ico.appendChild(dot);
  }
  el.querySelector('.gr-name').textContent=c.title;
  el.querySelector('.gr-prev').textContent=c.preview||'';
  el.querySelector('.gr-time').textContent=c.time_label||'';
  if(c.unread){
    const b=document.createElement('div'); b.className='gr-badge'; b.textContent=c.unread;
    el.querySelector('.gr-meta').appendChild(b);
  }
  if(c.kind==='shortcut'){
    el.onclick=function(){
      showPage(c.target_page);
      if(c.target_page==='helpdesk') switchHDTab(c.target_tab); else switchCDCTab(c.target_tab);
    };
  } else {
    el.onclick=function(){ loadChat(el,c.title,c.gradient,c.icon,c.meta); };
  }
  return el;
}
/* One source of truth for the Messages pip: your own conversations. */
function updateChatBadge(){
  const b=document.getElementById('chatBadge');
  if(!b) return;
  const n=myConversations.reduce(function(t,c){return t+(c.unread||0);},0);
  b.textContent=n;
  b.style.display=n>0?'':'none';
}
function renderChatList(){
  const list=document.getElementById('chatList');
  if(!list) return;
  list.innerHTML='';
  CHAT_SECTIONS.forEach(function(sec){
    let rows;
    if(sec.key==='clubs'){
      rows=(DB.clubs||[]).map(function(c){
        const d=clubsData[c.id];
        return {id:'club-'+c.id,kind:'chat',category:'clubs',title:c.name,icon:c.emoji,
                gradient:c.gradient,meta:c.members+' members',
                preview:(d&&d.posts&&d.posts[0])?d.posts[0].text:c.description,
                time_label:'Club',unread:0};
      });
    } else {
      rows=myConversations.filter(function(c){return c.category===sec.key;});
    }
    if(!rows.length) return;
    list.appendChild(chatSectionLabel(sec));
    rows.forEach(function(c){ list.appendChild(chatRow(c)); });
  });
  /* open the first real conversation so the window reflects data, not markup */
  const first=list.querySelector('.gr[data-chat]');
  if(first){
    first.click();
    const layout=document.querySelector('.groups-layout');
    if(layout) layout.classList.remove('chat-open'); /* don't auto-open the mobile pane */
  }
  applyChatFilters();
  updateChatBadge();
}

/* ── Calendar events ── */
function renderCalendarEvents(){
  const box=document.getElementById('calEventsJune');
  if(!box) return;
  box.innerHTML='';
  (DB.calendar_events||[]).forEach(function(e){
    /* a class belongs to one group; everything else is campus-wide */
    if(e.group_code&&e.group_code!==ME.group){ delete CAL_EVENT_DAYS[e.day]; return; }
    const row=document.createElement('div');
    row.className='ev-row'; row.dataset.cat=e.category;
    row.innerHTML='<div class="ev-db"><div class="ev-mo"></div><div class="ev-dy"></div></div>'+
      '<div class="ev-clr"></div><div class="ev-inf"><div class="ev-tit"></div><div class="ev-det"></div></div>';
    row.querySelector('.ev-mo').textContent=e.month_abbr;
    row.querySelector('.ev-dy').textContent=e.day;
    row.querySelector('.ev-clr').style.background=e.accent_color;
    row.querySelector('.ev-tit').textContent=e.title;
    row.querySelector('.ev-det').textContent=e.time_label;
    row.onclick=function(){
      if(e.link_page){ showPage(e.link_page); if(e.link_tab) goToJournal(e.link_tab); return; }
      openModal(e.title,'<div class="td-bio">'+escapeHtml(e.time_label)+(e.detail?'<br>'+escapeHtml(e.detail):'')+'</div>');
    };
    box.appendChild(row);
  });
  applyCalFilter();
}

/* ── Journal announcements ── */

/* ── Lost & Found ── */
function renderLostFound(){
  const list=document.getElementById('lfList');
  if(!list) return;
  list.innerHTML='';
  (DB.lost_found||[]).forEach(function(i){
    /* set by the HelpDesk console; a resolved item keeps its Lost/Found tab */
    const done=inboxAction('lost_found',i.id);
    const el=document.createElement('div');
    el.className='lf-item'; el.dataset.status=i.status;
    el.innerHTML='<div class="lf-thumb"></div><div class="lf-body">'+
      '<div class="lf-hd"><div class="lf-title"></div><span class="pill '+(done||i.status==='Found'?'p-green':'p-red')+'"></span></div>'+
      '<div class="lf-meta"></div><div class="lf-desc"></div>'+
      '<div class="lf-foot"><div class="lf-poster"></div><button class="pg-action-outline" onclick="switchHDTab(\'chat\')"></button></div></div>';
    el.querySelector('.lf-thumb').textContent=i.icon_emoji;
    el.querySelector('.lf-title').textContent=i.title;
    el.querySelector('.pill').textContent=done?done.status:i.status;
    el.querySelector('.lf-meta').textContent='📍 '+i.location+' · '+i.date_label;
    el.querySelector('.lf-desc').textContent=i.description||'';
    el.querySelector('.lf-poster').textContent='Posted by '+i.posted_by+(done?' · Handled by '+done.handled_by:'');
    /* nothing left to claim or hand in once the desk has closed it */
    const act=el.querySelector('.pg-action-outline');
    if(done) act.remove(); else act.textContent=i.action_label;
    list.appendChild(el);
  });
  applyLFFilter();
}

/* ── Vacancies ── */
function renderJobs(){
  const host=document.getElementById('jobList');
  if(!host) return;
  host.innerHTML='';
  (DB.jobs||[]).forEach(function(j){
    const el=document.createElement('div');
    el.className='job-item'; el.dataset.job=j.job_type;
    el.innerHTML='<div class="job-hd"><div class="job-logo"></div>'+
      '<div class="job-info"><div class="job-title"></div><div class="job-company"></div><div class="job-tags"></div></div>'+
      '<div class="job-save" onclick="toggleSaveJob(this)"><svg viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/></svg></div></div>'+
      '<div class="job-desc"></div>'+
      '<div class="job-foot"><div class="job-deadline"></div><button class="jbtn join" onclick="toggleApplyJob(this)">Apply</button></div>';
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
  host.innerHTML='';
  (DB.su_team||[]).forEach(function(m){
    const el=document.createElement('div');
    el.className='on-item'+(m.chat_key?' on-item-link':'');
    el.innerHTML='<div class="on-av"></div><div><div class="on-name"></div><div class="on-st"></div></div>';
    const av=el.querySelector('.on-av'); av.style.background=m.gradient; av.textContent=m.initials;
    el.querySelector('.on-name').textContent=m.name;
    el.querySelector('.on-st').textContent=m.role;
    if(m.chat_key) el.onclick=function(){goToChat(m.chat_key);};
    host.appendChild(el);
  });
}
function renderSUElections(){
  const host=document.getElementById('suElectionsList');
  if(!host) return;
  host.innerHTML='';
  (DB.su_elections||[]).forEach(function(e){
    const card=document.createElement('div');
    card.className='elect-card';
    card.innerHTML='<div class="elect-year"></div>'+
      '<div class="on-item"><div class="on-av"></div><div><div class="on-name"><span class="win-name"></span> '+
      '<span class="pill p-green">🏆 Winner</span></div><div class="on-st"></div></div></div>'+
      '<div class="elect-also"><b>Also stood:</b> <span class="also-txt"></span></div>';
    card.querySelector('.elect-year').textContent=e.year_label;
    const av=card.querySelector('.on-av'); av.style.background=e.winner_gradient; av.textContent=e.winner_initials;
    card.querySelector('.win-name').textContent=e.winner_name;
    card.querySelector('.on-st').textContent=e.ticket_name;
    card.querySelector('.also-txt').textContent=e.also_stood;
    host.appendChild(card);
  });
}
function renderSUTickets(){
  const host=document.getElementById('suTicketsList');
  if(!host) return;
  host.innerHTML='';
  (DB.su_tickets||[]).forEach(function(t){
    const card=document.createElement('div');
    card.className='fund-card';
    card.innerHTML='<div class="fund-hd"><div class="fund-emoji"></div><div><div class="fund-title"></div><div class="fund-org"></div></div></div>'+
      '<div class="fund-desc"></div><div class="fund-days" style="margin-top:var(--sp-1h)"></div>'+
      '<div class="fund-foot"><div class="ticket-price"></div><div class="ticket-qty">'+
      '<button class="ticket-qty-btn" onclick="changeTicketQty(this,-1)">−</button>'+
      '<span class="ticket-qty-val">1</span>'+
      '<button class="ticket-qty-btn" onclick="changeTicketQty(this,1)">+</button>'+
      '<button class="jbtn join"></button></div></div>';
    card.querySelector('.fund-emoji').textContent=t.emoji;
    card.querySelector('.fund-title').textContent=t.title;
    card.querySelector('.fund-org').textContent=t.when_label;
    card.querySelector('.fund-desc').textContent=t.description;
    card.querySelector('.fund-days').textContent=t.remaining+' tickets remaining';
    card.querySelector('.ticket-price').textContent=t.price_label;
    const buy=card.querySelector('.jbtn');
    buy.textContent=t.action_label;
    buy.onclick=function(){ buySUTicket(buy,t.title,t.price_value); };
    host.appendChild(card);
  });
}

/* ── Support threads that also live on their own pages, from the same table ── */
function renderThreadInto(containerId,conversationId){
  const box=document.getElementById(containerId);
  if(!box) return;
  renderChatInto(box,chatMessages[conversationId],0);
}
function renderSupportThreads(){
  renderThreadInto('hdMsgs','helpdesk');
  renderThreadInto('cdcMsgs','careeradvisor');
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
    '<div class="pg-action" style="width:100%;justify-content:center;margin-top:var(--sp-1h)" onclick="addNotification(\'📚\',\'Opened study material — this is a demo, no file is attached\',function(){});closeModal();">Download / open material</div>');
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
  const q=(DB.academic_quizzes||[]).find(function(x){return x.kind==='general';});
  if(!q){ box.style.display='none'; return; }
  const n=(DB.quiz_questions||[]).filter(function(x){return x.quiz_id===q.id;}).length;
  box.innerHTML='<div style="padding:var(--sp-1h) var(--sp-2) var(--sp-2h)">'+
    '<div class="quiz-hero"><div>'+
      '<div class="issue-num">'+escapeHtml(q.week_label||"This week's quiz")+'</div>'+
      '<div class="card-title" style="margin-top:var(--sp-h)">'+escapeHtml(q.title)+'</div></div>'+
      '<div class="pg-action" onclick="startAcademicQuiz('+jsArg(q.id)+')">Start quiz</div></div>'+
    '<div class="quiz-meta-row">'+
      '<div class="quiz-meta"><b>'+n+'</b>Questions</div>'+
      '<div class="quiz-meta"><b>'+escapeHtml(q.duration_label||'—')+'</b>Duration</div>'+
      '<div class="quiz-meta"><b>'+(q.played||0)+'</b>Played</div>'+
      '<div class="quiz-meta"><b>'+escapeHtml(q.prize_label||'—')+'</b>Top prize</div>'+
    '</div></div>';
}
/* Leaderboard renders from data so a finished quiz can actually move it. */
function renderQuizLeaderboard(){
  const box=document.getElementById('quizLeaderboard');
  if(!box) return;
  const people={};
  (DB.people||[]).forEach(function(p){people[p.id]=p;});
  const rows=(DB.quiz_leaderboard||[]).slice().sort(function(a,b){return b.points-a.points;});
  box.innerHTML=rows.map(function(r,i){
    const p=people[r.account_id]||accountFor(r.account_id)||{name:r.account_id,initials:'?'};
    const me=isMe(r.account_id)?' (you)':'';
    const av=avatarStyle(p.avatar_gradient);
    return '<div class="lb-row'+(i<3?' top':'')+'">'+
      '<div class="lb-rank">'+(i+1)+'</div>'+
      '<div class="on-av" style="'+escapeHtml(av)+'">'+escapeHtml(p.initials||'')+'</div>'+
      '<div class="lb-name">'+escapeHtml(p.name)+me+'</div>'+
      '<div class="lb-score">'+r.points+' pts</div></div>';
  }).join('');
}
/* Every quiz awards points — course practice included. */
function awardQuizPoints(points){
  if(!points) return;
  let row=(DB.quiz_leaderboard||[]).find(function(r){return isMe(r.account_id);});
  if(!row){ row={id:'ql-me',account_id:ME.id,points:0}; (DB.quiz_leaderboard||[]).push(row); }
  row.points+=points*10;                 /* 10 pts a correct answer */
  renderQuizLeaderboard();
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
      '<button class="pg-action-outline" onclick="startExam(this)">'+(e.kind==='demo_exam'?'Start exam':'Start test')+'</button></div>'+
      '<span class="st-tag" style="align-self:flex-start;background:'+(e.kind==='demo_exam'?'var(--red-lt);color:var(--red)':'var(--blue-lt);color:var(--blue)')+'">'+(e.kind==='demo_exam'?'Demo exam':'Practice test')+'</span></div>';
  }).join('');
}
function startExam(btn){
  const card=btn.closest('.st-card');
  const title=card.querySelector('.st-title').textContent;
  openModal(title,'<div class="td-bio" style="margin-bottom:var(--sp-1h)">This is a demo — a full paper would open here in exam mode, timed, one question at a time.</div>'+
    '<div class="pg-action" style="width:100%;justify-content:center" onclick="addNotification(\'📝\','+jsArg('Started: '+title)+',function(){showPage(\'study\');switchStudyTab(\'practice\')});closeModal();">Begin in exam mode</div>');
}

/* quiz runner (shared by Journal quiz too) */
let quizItems=[], quizIndex=0, quizScore=0, quizTitle='';
function startAcademicQuiz(quizId){
  const quiz=(DB.academic_quizzes||[]).find(function(q){return q.id===quizId;});
  quizItems=(DB.quiz_questions||[]).filter(function(x){return x.quiz_id===quizId;})
    .map(function(x){return {q:x.question,a:x.options,correct:x.correct_index};});
  quizTitle=quiz?quiz.title:'Quiz';
  quizIndex=0; quizScore=0;
  renderQuizItem();
}
function renderQuizItem(){
  if(quizIndex>=quizItems.length){
    const earned=quizScore*10;
    awardQuizPoints(quizScore);
    openModal(quizTitle+' — complete',
      '<div class="td-bio">You scored <b>'+quizScore+' / '+quizItems.length+'</b>'+
      (earned?' — <b>+'+earned+' pts</b> on the campus leaderboard.':'.')+'</div>'+
      '<div class="pg-action" style="width:100%;justify-content:center;margin-top:var(--sp-1h)" onclick="closeModal();showPage(\'quiz\')">View leaderboard</div>');
    addNotification('🧠','You scored '+quizScore+'/'+quizItems.length+' on '+quizTitle+(earned?' (+'+earned+' pts)':''),function(){showPage('quiz');});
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
      '<div class="pod-play" style="background:'+escapeHtml(p.color)+'" onclick="togglePodcast(this)">'+
        '<svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg></div>'+
      '<div class="pod-body"><div class="pod-title">'+escapeHtml(p.title)+'</div>'+
      '<div class="pod-meta">'+escapeHtml(COURSE_SHORT[p.course]||p.course)+' · '+escapeHtml(p.episode_label)+' · '+escapeHtml(p.duration_label)+' · '+escapeHtml(p.host)+'</div>'+
      '<div class="pod-bar"><span></span></div></div></div>';
  }).join('');
}
function togglePodcast(btn){
  const item=btn.closest('.pod-item');
  const on=item.classList.toggle('playing');
  btn.innerHTML=on?'<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'
                 :'<svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
  document.querySelectorAll('.pod-item.playing').forEach(function(other){
    if(other!==item){ other.classList.remove('playing'); other.querySelector('.pod-play').innerHTML='<svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>'; }
  });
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
  box.innerHTML=(DB.revision_sessions||[]).map(function(s){
    const dow=(s.date_label.split(',')[0]||'').trim();
    const full=s.registered>=s.capacity;
    const rk=REV_KIND[s.kind]||REV_KIND.revision;
    return '<div class="rev-item" data-kind="'+escapeHtml(s.kind)+'">'+
      '<div class="rev-date"><div class="rev-dow">'+escapeHtml(dow)+'</div><div class="rev-day" style="color:'+escapeHtml(s.color)+'">'+s.day+'</div></div>'+
      '<div class="rev-body"><div class="rev-title">'+escapeHtml(s.title)+'</div>'+
      '<div class="rev-meta">'+escapeHtml(s.time_label)+' · '+escapeHtml(s.location)+'</div>'+
      '<div class="rev-sub">'+escapeHtml(s.host_name)+' · '+escapeHtml(COURSE_SHORT[s.course]||s.course)+'</div>'+
      '<div class="rev-foot">'+
        '<span class="rev-kind '+rk.cls+'">'+rk.label+'</span>'+
        '<span class="rev-seats" id="seats-'+escapeHtml(s.id)+'">'+(full?'Full':(s.capacity-s.registered)+' seats left')+'</span>'+
        '<button class="jbtn '+(full?'joined':'join')+'" onclick="registerRevision(this,'+jsArg(s.id)+')"'+(full?' disabled style="opacity:.6;cursor:default"':'')+'>'+(full?'Full':'Register')+'</button>'+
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
const revRegistered={};
function registerRevision(btn,id){
  if(revRegistered[id]) return;
  const s=(DB.revision_sessions||[]).find(function(x){return x.id===id;});
  if(!s||s.registered>=s.capacity) return;
  s.registered++; revRegistered[id]=true;
  const left=s.capacity-s.registered;
  document.getElementById('seats-'+id).textContent=left>0?left+' seats left':'Full';
  toggleJoinState(btn,'✓ Registered','Register');
  addToCalendar(s.day,s.title,s.time_label+' · '+s.location,s.color,'academic');
  addNotification('🗓️','You registered for "'+s.title+'"',function(){showPage('study');switchStudyTab('revisions');});
}
const SCOPE_LABEL={course:'Course',module:'Module',semester:'Semester',component:'Component'};
let reqVoted={};
function renderRevisionRequests(){
  const box=document.getElementById('revRequestsList');
  if(!box) return;
  const rows=(DB.revision_requests||[]).slice().sort(function(a,b){return b.votes-a.votes;});
  box.innerHTML=rows.map(function(r){
    return '<div class="req-item">'+
      '<div class="req-vote'+(reqVoted[r.id]?' voted':'')+'" onclick="voteRequest(this,'+jsArg(r.id)+')">'+
        '<svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg>'+
        '<span class="req-votes" id="votes-'+escapeHtml(r.id)+'">'+r.votes+'</span></div>'+
      '<div class="req-body"><div class="req-target">'+escapeHtml(r.target)+'</div>'+
      '<div class="req-topic">'+escapeHtml(r.topic||'')+'</div></div>'+
      '<div style="text-align:right;flex-shrink:0"><div class="req-scope">'+escapeHtml(SCOPE_LABEL[r.scope]||r.scope)+'</div>'+
      (r.status==='scheduled'?'<span class="st-tag" style="background:var(--green-lt);color:var(--green)">Scheduled</span>':'<span class="st-tag">Open</span>')+'</div></div>';
  }).join('');
}
function voteRequest(el,id){
  const r=(DB.revision_requests||[]).find(function(x){return x.id===id;});
  if(!r) return;
  if(reqVoted[id]){ r.votes--; reqVoted[id]=false; el.classList.remove('voted'); }
  else{ r.votes++; reqVoted[id]=true; el.classList.add('voted'); }
  document.getElementById('votes-'+id).textContent=r.votes;
}
function submitRevisionRequest(){
  const target=(document.getElementById('reqTarget').value||'').trim();
  if(!target){ document.getElementById('reqTarget').focus(); return; }
  const scope=document.getElementById('reqScope').value;
  const topic=(document.getElementById('reqTopic').value||'').trim();
  const id='req-new-'+((DB.revision_requests||[]).length+1);
  (DB.revision_requests||[]).push({id:id,scope:scope,target:target,topic:topic,votes:1,requested_by:'You',status:'open'});
  reqVoted[id]=true;
  renderRevisionRequests();
  document.getElementById('reqTarget').value='';
  document.getElementById('reqTopic').value='';
  addNotification('📨','Your revision request for "'+target+'" was submitted',function(){showPage('study');switchStudyTab('revisions');});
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
      '<button class="pg-action-outline" onclick="contactLecturer('+jsArg(l.name)+','+jsArg(l.email)+')">Message</button></div></div>';
  }).join('');
}
function contactLecturer(name,email){
  openModal('Contact '+name,'<div class="pg-sub" style="margin:0 0 var(--sp-1h)">'+escapeHtml(email)+'</div>'+
    '<div class="form-row"><label class="form-label">Subject</label><input class="form-input" id="lecSubj" type="text" placeholder="e.g. Question about Lecture 8"></div>'+
    '<div class="form-row"><label class="form-label">Message</label><textarea class="form-textarea" id="lecMsg" placeholder="Write your message…"></textarea></div>'+
    '<div class="pg-action" style="width:100%;justify-content:center" onclick="addNotification(\'✉️\','+jsArg('Message sent to '+name)+',function(){});closeModal();">Send</div>');
}

/* ── Jeopardy ── */
function renderJeopardyRooms(){
  const grid=document.getElementById('jeoRoomsList');
  if(!grid) return;
  grid.innerHTML=(DB.jeopardy_rooms||[]).map(function(r){
    const live=r.status==='in_progress';
    return '<div class="st-card">'+
      '<div class="st-top"><div class="st-ico" style="background:'+escapeHtml(r.color)+'">🎯</div>'+
      '<div><div class="st-title">'+escapeHtml(r.name)+'</div><div class="st-course">'+escapeHtml(r.theme)+' · host '+escapeHtml(r.host)+'</div></div></div>'+
      '<div class="st-foot"><span class="jeo-room-players">'+
        (live?'<span class="jeo-live">Live</span>':'')+' 👥 '+r.players+'/'+r.max_players+'</span>'+
        '<button class="jbtn join" onclick="joinRoom(this,'+jsArg(r.id)+')">'+(live?'Spectate':'Join')+'</button></div></div>';
  }).join('');
}
function joinRoom(btn,id){
  const r=(DB.jeopardy_rooms||[]).find(function(x){return x.id===id;});
  if(!r) return;
  if(r.players<r.max_players && r.status!=='in_progress'){ r.players++; }
  toggleJoinState(btn,'✓ Joined','Join');
  addNotification('🎯','You joined the Jeopardy room "'+r.name+'"',function(){showPage('study');switchStudyTab('jeopardy');});
  renderJeopardyRooms();
}
function openCreateRoom(){
  openModal('Create a Jeopardy room',
    '<div class="form-row"><label class="form-label">Room name</label><input class="form-input" id="roomName" type="text" placeholder="e.g. Finance Finals Face-off"></div>'+
    '<div class="form-row"><label class="form-label">Theme</label><select class="form-select" id="roomTheme"><option>Strategy</option><option>Corporate Finance</option><option>Marketing</option><option>Analytics</option><option>Mixed</option></select></div>'+
    '<div class="form-row"><label class="form-label">Visibility</label><select class="form-select" id="roomVis"><option value="public">Public — anyone can join</option><option value="private">Private — join by code</option></select></div>'+
    '<div class="pg-action" style="width:100%;justify-content:center" onclick="createRoom()">Create room</div>');
}
function createRoom(){
  const name=(document.getElementById('roomName').value||'').trim();
  if(!name){ document.getElementById('roomName').focus(); return; }
  const theme=document.getElementById('roomTheme').value;
  const vis=document.getElementById('roomVis').value;
  const themeColor={Strategy:'#0B2444','Corporate Finance':'#16A34A',Marketing:'#7C3AED',Analytics:'#0EA5E9',Mixed:'#1E293B'}[theme]||'#0B2444';
  const code=vis==='private'?jeopardyCode():null;
  const id='jr-new-'+((DB.jeopardy_rooms||[]).length+1);
  (DB.jeopardy_rooms||[]).unshift({id:id,name:name,host:'You',theme:theme,visibility:vis,players:1,max_players:8,status:'waiting',code:code,color:themeColor});
  renderJeopardyRooms();
  closeModal();
  if(vis==='private'){
    openModal('Private room created',
      '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Share this code so friends can join "'+escapeHtml(name)+'":</div>'+
      '<div class="login-help-creds"><div><span>Room code</span><b id="newRoomCode">'+code+'</b><button type="button" class="dcc-copy" onclick="copyRoomCode(this)">Copy</button></div></div>');
  } else {
    addNotification('🎯','Your public room "'+name+'" is live',function(){showPage('study');switchStudyTab('jeopardy');});
  }
}
function jeopardyCode(){
  const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let n=Math.floor((Date.now()%1000)+(performance.now()%1000)), out='';
  for(let i=0;i<6;i++){ out+=A[n%A.length]; n=Math.floor(n/2)+i*7+13; }
  return out;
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
    '<div class="pg-action" style="width:100%;justify-content:center" onclick="joinPrivateRoom()">Join room</div>');
}
function joinPrivateRoom(){
  const code=(document.getElementById('joinCode').value||'').trim().toUpperCase();
  if(code.length<4){ document.getElementById('joinCode').focus(); return; }
  closeModal();
  addNotification('🎯','Joined private room · code '+code,function(){showPage('study');switchStudyTab('jeopardy');});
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
    const color=(clues.find(function(c){return c.category===cat;})||{}).category_color||'#0B2444';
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
  'therapists','therapist_slots','library_items','marketplace_items','media_items','media_albums',
  'calendar_events','journal_posts','lost_found','jobs','su_team','su_elections','su_tickets',
  'study_materials','flashcard_decks','flashcards','academic_quizzes','quiz_questions',
  'practice_exams','study_podcasts','revision_sessions','revision_requests','lecturers',
  'jeopardy_clues','jeopardy_rooms','sport_facilities','radio_tracks','track_requests','radio_chat','quiz_leaderboard','journal_articles','movie_nominees','orgs','org_members','accounts',
  'canteen_weeks','canteen_menu','canteen_services','cafeteria_items','catering_stock',
  'profiles','profile_posts','conversation_members','notifications','library_loans'];

async function loadData(){
  const both=await Promise.all([
    Promise.all(DATA_TABLES.map(fetchTable)),
    fetchBrandSvg('crest-navy.svg'),
    fetchBrandSvg('crest-white.svg')
  ]);
  DATA_TABLES.forEach(function(t,i){DB[t]=both[0][i];});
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
  const cfg=DB.config||{};
  const auth=cfg.auth_demo||{};
  LOGIN_CREDENTIALS={id:(auth.student_id||'').toLowerCase(),password:auth.password||''};
  BANNER_PRESETS=cfg.banner_presets||[];
  CUST_COLORS=cfg.avatar_gradients||[];

  clubsData={};
  (DB.clubs||[]).forEach(function(c){
    clubsData[c.id]={
      name:c.name,emoji:c.emoji,gradient:c.gradient,category:c.category,members:c.members,
      desc:c.description,schedule:c.schedule,location:c.location,
      moderates:c.moderates_label?{label:c.moderates_label,tab:c.moderates_tab}:null,
      posts:(DB.club_posts||[]).filter(function(p){return p.club_id===c.id;})
        .map(function(p){return {name:p.author_name,init:p.author_initials,grad:p.author_gradient,time:p.time_label,text:p.text};}),
      team:(DB.club_team||[]).filter(function(t){return t.club_id===c.id;})
        .map(function(t){return {name:t.name,role:t.role,init:t.initials,grad:t.gradient};})
    };
  });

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

  libraryCatalog=(DB.library_items||[]).map(function(b){
    const row={emoji:b.emoji,color:b.color,title:b.title,author:b.author,format:b.format,
               tags:b.tags,status:b.status,action:b.action};
    if(b.journal_tab) row.journalTab=b.journal_tab;
    return row;
  });

  therapistProfiles={};
  (DB.therapists||[]).forEach(function(t){
    therapistProfiles[t.id]={initials:t.initials,avBg:t.avatar_gradient,name:t.name,
      credentials:t.credentials,rating:t.rating,stats:t.stats,education:t.education,
      certifications:t.certifications,specialties:t.specialties,bio:t.bio};
  });
  therapistSlots={};
  (DB.therapist_slots||[]).forEach(function(s){
    const day=String(s.day);
    if(!therapistSlots[s.therapist_id]) therapistSlots[s.therapist_id]={};
    if(!therapistSlots[s.therapist_id][day]) therapistSlots[s.therapist_id][day]=[];
    therapistSlots[s.therapist_id][day].push(s.conflict?{t:s.time,conflict:s.conflict}:{t:s.time});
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

function liveWeek(){
  const id=liveWeekId();
  return (DB.canteen_weeks||[]).find(function(w){return w.id===id;})||null;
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
      ? 'You live in the dormitory, so tonight\'s set meal is yours at no charge.'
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
      html+='<div class="cv-pv-empty">Nothing on the sheet for today.</div>';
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
  const weeks=(DB.canteen_weeks||[]).slice().sort(function(a,b){return a.starts_on<b.starts_on?1:-1;});
  const current=foodWeekId||liveWeekId();
  picker.innerHTML=weeks.map(function(w){
    return '<div class="tab'+(w.id===current?' active':'')+'" data-g="fweek" onclick="pickFoodWeek('+jsArg(w.id)+',this)">'+
      escapeHtml(w.label.replace('Week of ',''))+(w.id===liveWeekId()?' · now':'')+'</div>';
  }).join('');
  const week=weeks.find(function(w){return w.id===current;})||weeks[0];
  note.innerHTML='Published by <b>'+escapeHtml(week.published_by)+'</b> for '+escapeHtml(week.label.toLowerCase())+
    '. '+escapeHtml(week.cost_note||'');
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
      '<div class="st-top"><div class="st-ico" style="background:linear-gradient(135deg,#0B2444,#B45309)">'+escapeHtml(i.emoji)+'</div>'+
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
        ?'linear-gradient(135deg,#0B2444,#B45309)':'linear-gradient(135deg,#7C2D12,#EA580C)')+'">'+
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

/* ── switching to a console ──────────────────────────────────────────────────
   Consoles are no longer chosen at the door. You sign in as yourself with your
   BMU ID, land in your own portal, and switch from here — which is the only way
   a person holding several positions can reach more than one of them. The
   authenticator still stands in front of every console: the switch proves which
   hat you are putting on, the code proves it is still you. */
function myConsoles(){
  const ss=getSession();
  return ss?consolesFor(ss.account_id):[];
}
function initConsoleSwitcher(){
  const nav=document.getElementById('consoleSwitchNav');
  if(!nav) return;
  /* nothing to switch to → no dead control */
  nav.style.display=myConsoles().length?'':'none';
}
function openConsoleSwitcher(){
  const ss=getSession(), hats=myConsoles();
  if(!hats.length) return;
  const rows=hats.map(function(h){
    const o=(DB.orgs||[]).find(function(x){return x.id===h.org_id;})||{};
    return '<button class="console-opt" onclick="chooseConsole('+jsArg(h.org_id)+')">'+
      '<span class="console-opt-ico" style="background:'+escapeHtml(o.gradient||'var(--navy)')+'">'+
        escapeHtml(o.emoji||'\u{1F3E2}')+'</span>'+
      '<span><span class="console-opt-n">'+escapeHtml(o.name||h.org_id)+'</span>'+
      '<span class="console-opt-r">'+escapeHtml(h.position)+' · '+levelLabel(h.level)+'</span></span></button>';
  }).join('');
  openModal('Switch account',
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Signed in as <b>'+escapeHtml(ss.name)+
      '</b> · ID '+escapeHtml(ss.account_id)+'. These are the positions your ID carries.</div>'+
    '<div class="console-list">'+
      '<button class="console-opt active" onclick="closeModal()">'+
        '<span class="console-opt-ico" style="background:var(--navy)">\u{1F393}</span>'+
        '<span><span class="console-opt-n">My student account</span>'+
        '<span class="console-opt-r">Where you are now</span></span></button>'+
      rows+
    '</div>'+
    '<div class="login-hint" style="text-align:left;margin-bottom:0">Opening a console asks for your authenticator code.</div>');
}
function levelLabel(l){ return ({1:'Member',2:'Officer',3:'Lead'})[l]||'Member'; }

let PENDING_CONSOLE=null;
function chooseConsole(orgId){
  const ss=getSession();
  const hat=consolesFor(ss.account_id).find(function(h){return h.org_id===orgId;});
  const org=(DB.orgs||[]).find(function(o){return o.id===orgId;});
  if(!hat||!org) return;
  PENDING_CONSOLE={org:org,hat:hat,session:ss};
  openModal('Authenticator',
    '<div class="org-step-badge">'+escapeHtml(org.emoji||'')+' '+escapeHtml(org.name)+'</div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Opening as <b>'+escapeHtml(ss.name)+
      '</b> — '+escapeHtml(hat.position)+'. Enter the 6-digit code from your authenticator app.</div>'+
    '<input class="form-input code-input" id="switchCode" type="text" inputmode="numeric" maxlength="7" '+
      'autocomplete="one-time-code" placeholder="123 456" onkeydown="if(event.key===\'Enter\')confirmConsoleSwitch()">'+
    '<div class="login-error" id="switchErr">That code isn\'t right. Try again.</div>'+
    '<div class="login-hint" style="text-align:left">Demo build — the code is always <b>123 456</b>.</div>'+
    '<button class="pg-action" style="width:100%;justify-content:center" onclick="confirmConsoleSwitch()">Enter console</button>');
  const f=document.getElementById('switchCode'); if(f) f.focus();
}
function confirmConsoleSwitch(){
  const err=document.getElementById('switchErr');
  if(!verifyAuthCode((document.getElementById('switchCode')||{}).value)){
    if(err) err.classList.add('show');
    const f=document.getElementById('switchCode'); if(f) f.select();
    return;
  }
  const c=PENDING_CONSOLE;
  setSession({org:c.org.id,orgName:c.org.name,portal:'org',
              account_id:c.session.account_id,name:c.session.name,initials:c.session.initials,
              position:c.hat.position,level:c.hat.level});
  location.href='org.html';
}

/* ── moderate this page ──────────────────────────────────────────────────────
   The tag does the talking. Every org declares the student page it runs
   (orgs.student_page), so a page knows which console sits behind it; if the
   signed-in person holds that org's tag, a Moderate control appears there and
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
    const allowed=!!(ss&&org&&hasTag(ss.account_id,org.tag));
    btn.style.display=allowed?'':'none';
    if(!allowed){ btn.onclick=null; return; }
    btn.title='Open the '+org.name+' console';
    btn.onclick=function(){ chooseConsole(org.id); };
  });
}

async function bootstrap(){
  try{
    await loadData();
  }catch(err){
    console.error('[Students BMU] data load failed:',err);
    document.body.innerHTML='<div style="padding:2rem;font-family:Inter,system-ui,sans-serif;text-align:center">'+
      '<h1 style="font-size:1.1rem">Could not load app data</h1>'+
      '<p style="color:#58617A;font-size:.9rem">Open this over http(s) — a copy opened straight from disk cannot fetch its data files.</p></div>';
    return;
  }
  if(!ME){ logout(); return; }
  renderIdentity();
  renderProfile();
  renderPersonalBlocks();
  renderNotifications();
  renderClubsGrid();
  renderMovieVote();
  renderMarketplace();
  renderMediaGrid();
  renderChatList();
  renderCalendarEvents();
  renderLostFound();
  renderJobs();
  renderSUTeam();
  renderSUElections();
  renderSUTickets();
  renderSupportThreads();
  applyThemeMode(themeMode);
  renderMainCalendar();
  renderTherCalendar();
  renderSlots();
  renderCVPreview();
  renderLibrary();
  renderSUContacts();
  renderMaterials();
  renderFlashDecks();
  renderQuizzes();
  renderArticles();
  renderFeaturedQuiz();
  renderQuizLeaderboard();
  renderExams();
  renderPodcasts();
  renderRevisionSessions();
  renderRevisionRequests();
  renderLecturers();
  renderJeopardyRooms();
  renderJeopardyBoard();
  renderSportFacilities();
  renderRadioPlaylist();
  initRadio();
  renderTrackRequests();
  renderRadioChat();
  updateNotifBadge();
  checkFriendBirthdays();
  initChatSwipeBack();
  renderFood();
  initConsoleSwitcher();
  refreshModerationControls();
  showAnnouncements();   /* land on the main page */
}
bootstrap();
