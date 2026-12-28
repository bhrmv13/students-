/* Profiles other people can see, and friends. The server keeps one card per person: headline,
   bio, photo and cover. DB.cards holds them all, and DB.friendship the signed-in student's
   friends, the people they asked, and those waiting for their answer. */

function cardOf(id){ return (DB.cards||[]).find(function(c){return c.id===id;})||null; }
function setCard(card){
  DB.cards=(DB.cards||[]).filter(function(c){return c.id!==card.id;}).concat(card);
  if(ME&&isMe(card.id)&&!DESK){ ME.headline=card.headline||ME.role; ME.bio=card.bio||null; renderIdentity(); renderProfile(); }
  paintFaces(card.id);
}
/* Saves only what is in change. Returns what went wrong, or null. */
async function saveCard(change){
  if(!SERVER){ /* demo mode: until the page is reloaded */
    const local=Object.assign({id:ME.id,headline:'',bio:'',photo:null,cover:null},cardOf(ME.id),change);
    ['photo','cover'].forEach(function(k){ if(/^\/9j/.test(change[k]||'')) local[k]='data:image/jpeg;base64,'+change[k]; });
    setCard(local);
    return null;
  }
  try{
    const r=await serverPost('profile',Object.assign({token:readToken()},change));
    if(r.error) return r.error;
    setCard(r.card);
    return null;
  }catch(e){ return 'Could not reach the server. Nothing was saved.'; }
}

/* ── pictures ── */
const pictureUrls=new Map();     /* picture id -> its address, once loaded */
function isPicture(ref){ return /^[0-9a-f]{32}$/.test(ref||'')||/^data:image\/jpeg;/.test(ref||''); }
async function loadPicture(ref){
  if(ref.indexOf('data:')===0) pictureUrls.set(ref,ref);
  if(!pictureUrls.has(ref)){
    await null;     /* the messenger, which fetches files, starts later in the same step */
    pictureUrls.set(ref,await fileUrl({id:ref,type:'image/jpeg'}));
  }
  return pictureUrls.get(ref);
}
/* An avatar is a box with initials. faceAttr() says whose it is, so that a photo can be laid over
   it when it arrives or changes; facePhoto() is that photo if it is already here. */
function faceAttr(id){ return id?' data-face="'+escapeHtml(id)+'"':''; }
function facePhoto(id){
  const ref=(id&&cardOf(id)||{}).photo;
  if(!isPicture(ref)) return '';
  if(pictureUrls.has(ref)) return '<img class="face" alt="" src="'+escapeHtml(pictureUrls.get(ref))+'">';
  loadPicture(ref).then(function(){ paintFaces(id); }).catch(function(){ /* the initials stay */ });
  return '';
}
function paintFaces(id){
  document.querySelectorAll('[data-face]').forEach(function(el){
    if(el.dataset.face!==id) return;
    el.querySelectorAll('.face').forEach(function(img){ img.remove(); });
    el.insertAdjacentHTML('afterbegin',facePhoto(id));
  });
}
/* A cover is a picture or one of the portal's own colours. Anything else shows the usual one. */
function paintCover(el,cover){
  el.dataset.cover=cover||'';
  el.style.background=typeof BANNER_PRESETS!=='undefined'&&BANNER_PRESETS.indexOf(cover)!==-1?cover:'';
  if(isPicture(cover)) loadPicture(cover).then(function(url){
    if(el.dataset.cover===cover) el.style.background='center/cover url("'+url+'")';
  }).catch(function(){});
}
/* Cut to shape and made small. That also leaves out the place and device a camera writes into a photo. */
async function shrinkPicture(file,w,h){
  const img=await createImageBitmap(file), k=Math.max(w/img.width,h/img.height);
  const cv=document.createElement('canvas'), g=cv.getContext('2d');
  cv.width=w; cv.height=h;
  g.fillStyle='#fff'; g.fillRect(0,0,w,h);
  g.imageSmoothingQuality='high';
  g.drawImage(img,(w-img.width*k)/2,(h-img.height*k)/2,img.width*k,img.height*k);
  let data=cv.toDataURL('image/jpeg',0.85);
  if(data.length>400000) data=cv.toDataURL('image/jpeg',0.6);
  return data.split(',')[1];
}
async function savePicture(slot,file,w,h){
  let data=null;
  try{ if(file) data=await shrinkPicture(file,w,h); }
  catch(e){ addNotification('⚠️','This browser cannot open that picture. Try a JPG or PNG.',function(){}); return; }
  const problem=await saveCard(slot==='photo'?{photo:data}:{cover:data});
  if(problem) addNotification('⚠️',problem,function(){});
}

/* ── friends ── */
function friendship(){ return DB.friendship||(DB.friendship={friends:ME.friendIds,asked:[],waiting:[]}); }
function setFriendship(f){
  const old=friendship();
  DB.friendship={friends:f.friends,asked:f.asked,waiting:f.waiting};
  ME.friendIds=f.friends;
  f.waiting.forEach(function(id){ if(old.waiting.indexOf(id)===-1) notifyFriend('👋',id,' wants to be your friend'); });
  f.friends.forEach(function(id){ if(old.asked.indexOf(id)!==-1) notifyFriend('🤝',id,' is now your friend'); });
  renderProfile();
  document.querySelectorAll('[data-friend]').forEach(function(el){ el.innerHTML=friendButtons(el.dataset.friend); });
}
function notifyFriend(icon,id,text){
  addNotification(icon,chatPerson(id).name+text,function(){ showPage('profile'); switchPTab('friends'); });
}
async function setFriend(id,on){
  const f=friendship(), without=function(ids){ return ids.filter(function(x){return x!==id;}); };
  if(!SERVER){
    const agreed=on&&f.waiting.indexOf(id)!==-1;
    setFriendship({friends:without(f.friends).concat(agreed?id:[]),asked:without(f.asked).concat(on&&!agreed?id:[]),waiting:without(f.waiting)});
    return;
  }
  try{
    const r=await serverPost('friend',{token:readToken(),id:id,on:on});
    if(r.error) addNotification('⚠️',r.error,function(){}); else setFriendship(r);
  }catch(e){ addNotification('⚠️','Could not reach the server. Please try again.',function(){}); }
}
function endFriendship(id){
  confirmChat('Remove '+chatPerson(id).name+' from your friends?','Remove',function(){ setFriend(id,false); });
}
function friendButtons(id){
  const f=friendship(), has=function(k){ return f[k].indexOf(id)!==-1; };
  const button=function(cls,label,call){ return '<button class="'+cls+'" onclick="'+call+'">'+label+'</button>'; };
  if(isMe(id)||(accountFor(id)||{}).kind!=='student') return '';
  if(BLOCKED.has(id)) return '<span class="friend-meta">You blocked this person</span>';
  if(has('friends')) return button('msg-link danger','Remove friend','endFriendship('+jsArg(id)+')');
  if(has('asked')) return button('msg-link','Take back request','setFriend('+jsArg(id)+',false)');
  if(has('waiting')) return button('pg-action','Accept','setFriend('+jsArg(id)+',true)')+button('msg-link danger','Decline','setFriend('+jsArg(id)+',false)');
  return button('pg-action','Add friend','setFriend('+jsArg(id)+',true)');
}
function friendSlot(id){ return '<div class="friend-acts" data-friend="'+escapeHtml(id)+'">'+friendButtons(id)+'</div>'; }
function renderFriendsTab(){
  const f=friendship();
  const known=function(ids){ return ids.map(personById).filter(Boolean); };
  const rows=function(title,ids){
    const people=known(ids);
    return people.length?'<div class="form-label">'+title+'</div>'+people.map(function(p){
      return '<div class="friend-row">'+personRow(chatPerson(p.id))+friendSlot(p.id)+'</div>'; }).join(''):'';
  };
  const friends=known(f.friends);
  document.getElementById('ptab-friends').innerHTML=
    '<div class="friends-hd"><button class="pg-action" onclick="openAddFriendModal()">Add friends</button><span class="friend-meta">Friends can see each other\'s birthday.</span></div>'+
    rows('Waiting for your answer',f.waiting)+rows('You asked',f.asked)+
    (friends.length?'<div class="friends-grid">'+friends.map(function(p){
      const c=chatPerson(p.id);
      return '<div class="friend-item" onclick="openPerson('+jsArg(p.id)+')"><div class="friend-av"'+faceAttr(p.id)+' style="'+escapeHtml(avatarStyle(c.grad))+'">'+facePhoto(p.id)+escapeHtml(c.init)+'</div>'+
        '<div><div class="friend-name">'+escapeHtml(p.name)+'</div><div class="friend-meta">'+escapeHtml((cardOf(p.id)||{}).headline||p.role||'')+'</div></div></div>';
    }).join('')+'</div>':profileEmpty('No friends yet. Use Add friends to find people by name or BMU ID.'));
}
function openAddFriendModal(){
  openModal('Add friends','<div class="form-row"><label class="form-label" for="friendQuery">Name, BMU ID or email</label><input class="form-input" id="friendQuery" type="text" placeholder="e.g. '+exampleStudentId()+'"></div><div id="friendResults"></div>');
  const box=document.getElementById('friendQuery'), out=document.getElementById('friendResults');
  box.oninput=function(){
    out.innerHTML=directoryMatches(box.value).map(function(p){ return '<div class="friend-row">'+personRow(p)+friendSlot(p.id)+'</div>'; }).join('')
      ||'<div class="cv-pv-empty">No student found with that name, BMU ID or email</div>';
  };
  box.oninput(); box.focus();
}

/* ── someone's profile ── */
function openPerson(id){
  if(!DESK&&isMe(id)){ closeModal(); showPage('profile'); return; }
  const p=chatPerson(id), card=cardOf(id)||{};
  openModal(p.name,'<div class="person-cover"></div>'+
    '<div class="person-av"'+faceAttr(id)+' style="'+escapeHtml(avatarStyle(p.grad))+'">'+facePhoto(id)+escapeHtml(p.init)+'</div>'+
    '<div class="p-role">'+escapeHtml(card.headline||p.role||'')+'</div>'+
    '<div class="friend-meta">'+escapeHtml(id)+'</div>'+
    '<div class="p-bio'+(card.bio?'':' is-empty')+'">'+escapeHtml(card.bio||'No bio yet.')+'</div>'+
    (DESK?'':'<div class="person-acts">'+(personById(id)?'<button class="pg-action" onclick="closeModal();openDirectChat('+jsArg(id)+')">Message</button>':'')+friendSlot(id)+'</div>'));
  paintCover(document.querySelector('.person-cover'),card.cover);
}
/* A photo opens its owner's profile, unless it is part of something that already does its own thing. */
document.addEventListener('click',function(e){
  const face=e.target.closest('[data-face]');
  if(face&&!face.closest('[onclick]:not(#modalOverlay),.gr,.on-item-link,.p-av,.person-av')) openPerson(face.dataset.face);
});
function initPeople(){
  friendship().waiting.forEach(function(id){ notifyFriend('👋',id,' wants to be your friend'); });
}
