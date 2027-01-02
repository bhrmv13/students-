/* What people share: requests to an office, listings, votes, uploads, club pages, food. The server
   (server/src/shared.js) keeps it and decides who may see what. This file holds the signed-in person's
   view of it, for the portal and the consoles alike.

   Every change goes through share(). The answer is the whole new view, and somebody else's change
   arrives the same way, so a page only ever draws from SHARED: see drawShared() in app.js and org.js. */

const NO_SHARED={posts:[],counts:{},mine:{},taken:[],scores:[],rooms:{},members:{},staffed:[],settings:{},team:null,gives:{}};
let SHARED=NO_SHARED;

function setShared(view){
  if(!view||!view.posts) return;
  /* nothing new: drawing again would only take the keyboard's place on the page away */
  if(JSON.stringify(view)===JSON.stringify(SHARED)) return;
  SHARED=view;
  if(view.team) DB.org_members=view.team;   /* positions can change while the page is open */
  if(typeof drawShared==='function') drawShared();
}
/* Changes something and redraws. Returns what went wrong, or null. */
async function share(change){
  if(!SERVER) return 'This needs the portal\'s server.';
  try{
    const r=await serverPost('shared',Object.assign({token:readToken()},change));
    if(r.error) return r.error;
    if(!r.posts) return 'Something went wrong. Please try again.';
    setShared(r);
    return null;
  }catch(e){ return 'Could not reach the server. Nothing was saved.'; }
}
/* The same for a button: says what went wrong, and tells whether it worked. */
async function shareOr(change){
  const problem=await share(change);
  if(problem) addNotification('⚠️',problem,function(){});
  if(problem&&typeof showProblem==='function') showProblem(problem);
  return !problem;
}
/* Somebody changed something. Everyone hears it at once, so each waits a moment of their own before asking. */
let sharedTimer=null;
function sharedChanged(){
  if(sharedTimer) return;
  sharedTimer=setTimeout(async function(){ sharedTimer=null; await share({}); },300+Math.random()*1200);
}
document.addEventListener('visibilitychange',function(){
  if(document.visibilityState==='visible'&&SHARED!==NO_SHARED) sharedChanged();
});

/* ── reading it ── */
function sharedPosts(kind){ return SHARED.posts.filter(function(p){return p.kind===kind;}); }
function sharedPost(id){ return SHARED.posts.find(function(p){return p.id===id;})||null; }
function myPosts(kind){ return sharedPosts(kind).filter(function(p){return isMe(p.owner);}); }
function myRequests(what){ return myPosts('request').filter(function(p){return p.doc.what===what;}); }
function markCount(kind,item){ return (SHARED.counts[kind]||{})[item]||0; }
function myMark(kind,item){ return (SHARED.mine[kind]||{})[item]||0; }
function setting(org,key,usual){
  const v=(SHARED.settings[org]||{})[key];
  return v===undefined?usual:v;
}
function sharedName(id){ return id?(accountFor(id)||{}).name||'A former student':'Someone, anonymously'; }
function sharedDay(at){ return new Date(at).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'Asia/Tashkent'}); }
function sharedTime(at){ return sharedDay(at)+', '+new Date(at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tashkent'}); }

/* ── how each kind reads in a list ── */
const LF_ICONS={'Electronics':'🎧','ID / Cards':'💳','Bag / Backpack':'🎒','Keys':'🔑','Clothing':'🧥'};
const REQUEST_ICONS={booking:'🏟️',plan:'🏋️',book:'📚',ticket:'🎟️',community:'🤝'};
const KIND_VIEW={
  lost_found:function(d){ return {icon:LF_ICONS[d.category]||'📦',title:d.type+': '+d.title,text:[d.location,d.date&&sharedDay(d.date+'T12:00'),d.description,d.contact&&'Contact: '+d.contact].filter(Boolean).join(' · ')}; },
  listing:function(d){ return {icon:'🛒',title:'Marketplace: '+d.title,text:[d.price,d.condition,d.description].filter(Boolean).join(' · ')}; },
  request:function(d){ return {icon:REQUEST_ICONS[d.what]||'📥',title:d.title,text:d.detail||''}; },
  feedback:function(d){ return {icon:'🗳️',title:'Feedback: '+(d.category||'Other'),text:d.text}; },
  study_feedback:function(d){ return {icon:'💬',title:'Comment on "'+(d.title||d.item)+'"',text:d.text}; },
  track:function(d){ return {icon:'🎶',title:d.title+' — '+d.artist,text:d.note||''}; },
  radio_chat:function(d){ return {icon:'🎙️',title:'Studio chat',text:d.text}; },
  revision:function(d){ return {icon:'📨',title:'Revision request: '+d.target,text:[SCOPE_LABEL[d.scope],d.topic].filter(Boolean).join(' · ')}; },
  film:function(d){ return {icon:'🎞️',title:d.title+(d.year?' ('+d.year+')':''),text:d.why||''}; },
  media:function(d){ return {icon:'📸',title:d.caption||'Photo',text:d.album?'Album: '+d.album:''}; },
  club_post:function(d){ return {icon:'📣',title:'Post on the club page',text:d.text}; },
  proposal:function(d){ return {icon:'🗳️',title:d.name,text:[d.category,d.reason||'No reason given.'].filter(Boolean).join(' · ')}; }
};
const SCOPE_LABEL={course:'Course',module:'Module',semester:'Semester',component:'Component'};
/* the answers a desk can give; the first is the good one. Must match KINDS in server/src/shared.js. */
const KIND_ANSWERS={lost_found:['Resolved'],request:['Confirmed','Declined'],feedback:['Read'],study_feedback:['Read'],
  proposal:['Approved','Declined'],track:['Played','Declined'],revision:['Scheduled','Declined'],film:['Declined'],media:['Approved','Declined']};
function answerPill(status,waiting){
  return '<span class="pill '+(!status?'p-amber':status==='Declined'?'p-red':'p-green')+'">'+escapeHtml(status||waiting||'Waiting')+'</span>';
}
/* a photo somebody sent; the page asks for it by the id of its post */
async function shrinkWhole(file,most){
  const img=await createImageBitmap(file), k=Math.min(1,most/Math.max(img.width,img.height));
  const cv=document.createElement('canvas'), g=cv.getContext('2d');
  cv.width=Math.round(img.width*k); cv.height=Math.round(img.height*k);
  g.fillStyle='#fff'; g.fillRect(0,0,cv.width,cv.height);
  g.imageSmoothingQuality='high'; g.drawImage(img,0,0,cv.width,cv.height);
  /* the server takes up to 400 KB; drawing it again also leaves out the place a camera writes into a photo */
  for(const q of [0.85,0.7,0.5,0.3]){
    const data=cv.toDataURL('image/jpeg',q).split(',')[1];
    if(data.length<530000) return {data:data,w:cv.width,h:cv.height};
  }
  return most>800?shrinkWhole(file,most*0.7):null;
}

/* The photos are kept on the server, so each one is asked for with the person's own sign-in. */
const mediaFiles=new Map();      /* file id -> promise of a blob: address */
function mediaFileUrl(id){
  if(!mediaFiles.has(id)){
    const job=provenToken(readToken()).then(function(token){
      return fetch(SERVER+'/api/file/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+token}});
    }).then(function(res){
      if(!res.ok) throw new Error('HTTP '+res.status);
      return res.arrayBuffer();
    }).then(function(data){ return URL.createObjectURL(new Blob([data],{type:'image/jpeg'})); });
    mediaFiles.set(id,job);
    job.catch(function(){ mediaFiles.delete(id); });
  }
  return mediaFiles.get(id);
}

/* ── catering ──
   What the Canteen and Cafeteria consoles change and the Food page shows. Without a change,
   the rows in data/ stand as they are. */
function liveWeekId(){
  const weeks=DB.canteen_weeks||[], set=setting('canteen','live_week');
  if(weeks.some(function(w){return w.id===set;})) return set;
  return (weeks.find(function(x){return x.status==='live';})||weeks[0]||{}).id;
}
function weekCovers(w,d){
  const p=w.starts_on.split('-').map(Number), days=Math.round((d-new Date(p[0],p[1]-1,p[2]))/864e5);
  return days>=0&&days<7;
}
/* the Monday a menu begins on, as people say it */
function weekStart(w){ return sharedDay(w.starts_on+'T12:00'); }
/* a service the kitchen has run out of: students see it struck through, not hidden */
function serviceSoldOut(id){ return !!setting('canteen','out:'+id,false); }
function cafeAvailable(item){ return !!setting('cafeteria','cafe:'+item.id,item.available); }
function stockQty(row){ return setting(row.org_id,'stock:'+row.id,row.qty); }
function changeSetting(org,key,value){ return shareOr({do:'set',org:org,key:key,value:value}); }

/* ── clubs ──
   The clubs coordinator's changes, laid over the rows of clubs.json. */
function clubsWithEdits(){
  return (DB.all_clubs||DB.clubs||[]).map(function(c){return Object.assign({},c,setting('clubs','club:'+c.id));});
}
function setClubEdit(id,patch){
  return changeSetting('clubs','club:'+id,Object.assign({},setting('clubs','club:'+id),patch));
}
/* Before the server kept these, they stayed in the browser that made them. Sent once, then forgotten. */
async function moveOldChanges(mayEditClubs){
  if(!SERVER) return;
  const s=clubsStore(), mine=(s.proposals||[]).filter(function(p){return isMe(p.by)&&p.status==='Waiting';});
  for(const p of mine){
    if(await share({do:'post',kind:'proposal',doc:{name:p.name,category:p.category,reason:p.reason}})) return;
    s.proposals=s.proposals.filter(function(x){return x!==p;}); saveClubsStore(s);
  }
  if(!mayEditClubs||!s.edits) return;
  for(const id of Object.keys(s.edits)){
    if(!setting('clubs','club:'+id)&&await share({do:'set',org:'clubs',key:'club:'+id,value:s.edits[id]})) return;
    delete s.edits[id]; saveClubsStore(s);
  }
}
