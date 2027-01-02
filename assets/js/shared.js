/* What people share: requests to an office, listings, votes, uploads, club pages, food. The server
   (server/src/shared.js) keeps it and decides who may see what. This file holds the signed-in person's
   view of it, for the portal and the consoles alike.

   Every change goes through share(). The answer is the whole new view, and somebody else's change
   arrives the same way, so a page only ever draws from SHARED: see drawShared() in app.js and org.js. */

const NO_SHARED={posts:[],counts:{},mine:{},taken:[],scores:[],rooms:{},members:{},staffed:[],settings:{},lists:{},sold:{},seats:{},team:null,gives:{}};
let SHARED=NO_SHARED;

function setShared(view){
  if(!view||!view.posts) return;
  /* nothing new: drawing again would only take the keyboard's place on the page away */
  const newLists=!!view.lists;
  if(!newLists) view.lists=SHARED.lists;      /* left out while they are the same */
  view.sold=view.sold||{}; view.seats=view.seats||{};
  delete view.made;
  if(JSON.stringify(view)===JSON.stringify(SHARED)) return;
  SHARED=view;
  if(view.team) DB.org_members=view.team;   /* positions can change while the page is open */
  if(newLists) layLists();
  if(typeof drawShared==='function') drawShared();
}
/* Changes something and redraws. Returns what went wrong, or null. */
let sharedMade=[];      /* the ids of the rows the last change made */
async function share(change){
  if(!SERVER) return 'This needs the portal\'s server.';
  try{
    const r=await serverPost('shared',Object.assign({token:readToken(),known:SHARED.listsAt},change));
    if(r.error) return r.error;
    if(!r.posts) return 'Something went wrong. Please try again.';
    sharedMade=r.made||[];
    setShared(r);
    return null;
  }catch(e){ return 'Could not reach the server. Nothing was saved.'; }
}
/* The same for a button: says what went wrong, and tells whether it worked. */
async function shareOr(change){
  const problem=await share(change);
  if(problem) addNotification('⚠️',problem,function(){});
  if(problem) showProblem(problem);
  return !problem;
}
/* The same inside an open dialog, where a notice behind it would not be seen. */
function showProblem(text){
  const body=document.getElementById('modalBody');
  if(!document.getElementById('modalOverlay').classList.contains('open')) return;
  let el=body.querySelector('.share-problem');
  if(!el){ el=document.createElement('div'); el.className='login-error show share-problem'; el.setAttribute('role','alert'); body.appendChild(el); }
  el.textContent=text;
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
function myRequests(what){ return myPosts('request').filter(function(p){return p.doc.what===what&&p.status!=='Cancelled';}); }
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
  return '<span class="pill '+(!status?'p-amber':status==='Declined'?'p-red':status==='Cancelled'?'p-gray':'p-green')+'">'+escapeHtml(status||waiting||'Waiting')+'</span>';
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

/* ── what the offices keep on their pages ──
   data/ holds the rows the portal came with. An office's console adds, changes and removes rows
   (server/src/lists.js says which fields each list has), and they are laid over those here, so the
   pages read DB as before. LIST_ROW turns an office's row into the shape its page draws. */
const EV_COLOR={social:'#16A34A',academic:'#2563EB',deadline:'#DC2626'};
const NAVY_GRAD='linear-gradient(135deg,#0B2444,#16366A)';
const WEEK_DAYS={mon:['Monday','Понедельник'],tue:['Tuesday','Вторник'],wed:['Wednesday','Среда'],thu:['Thursday','Четверг'],fri:['Friday','Пятница'],sat:['Saturday','Суббота'],sun:['Sunday','Воскресенье']};
const DAY_ORDER=Object.keys(WEEK_DAYS);
const JOB_KIND={internship:'Internship',fulltime:'Full-time',remote:'Remote'};
const ART_KIND={news:['News','📰','#0EA5E9'],lifestyle:['Lifestyle','🌿','#16A34A'],studies:['Study','🔬','#7C3AED'],issues:['Issue','🗞️','#0B2444']};
function dayOf(iso){ const p=iso.split('-').map(Number); return new Date(p[0],p[1]-1,p[2]); }
function longDay(iso){ return dayOf(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}); }
function somText(n){ return n?n.toLocaleString('en-US')+" so'm":'Free'; }
function initialsOf(name){ return String(name||'').split(/\s+/).map(function(w){return w[0]||'';}).join('').slice(0,2).toUpperCase(); }
/* "Plov | Плов", one dish on a line */
function dishesFrom(text){
  return String(text||'').split('\n').map(function(l){ const p=l.split('|'); return {en:p[0].trim(),ru:(p[1]||'').trim()}; }).filter(function(d){return d.en||d.ru;})
    .map(function(d){ return {en:d.en||d.ru,ru:d.ru}; });
}
function dishesText(list){ return (list||[]).map(function(d){return d.en+(d.ru?' | '+d.ru:'');}).join('\n'); }
/* Each gets (doc, the row it replaces or {}, {id, org, at}). */
const LIST_ROW={
  calendar_events:function(d){ const t=dayOf(d.date); return {year:t.getFullYear(),month_abbr:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][t.getMonth()],day:t.getDate(),
    time_label:d.time_label||'',detail:d.detail||null,accent_color:EV_COLOR[d.category],link_url:d.link_url||null,link_page:null,link_tab:null,group_code:null}; },
  su_tickets:function(d){ return {emoji:d.emoji||'🎟️',when_label:longDay(d.date)+' · '+d.time+' · '+d.place,description:d.description||'',price_label:somText(d.price_value),capacity:d.capacity||null}; },
  revision_sessions:function(d,old){ const t=dayOf(d.date); return {kind:old.kind||'su_session',course:d.course||'',host_name:d.host_name||"Students' Union",day:t.getDate(),
    date_label:t.toLocaleDateString('en-GB',{weekday:'short'})+', '+longDay(d.date),time_label:d.time+' – '+d.until,color:old.color||'#25356F'}; },
  su_elections:function(d){ return {winner_initials:initialsOf(d.winner_name),winner_gradient:NAVY_GRAD,ticket_name:d.ticket_name||'',also_stood:d.also_stood||'nobody else'}; },
  sport_facilities:function(d,old){ return {emoji:d.emoji||'🏟️',capacity:d.capacity||'No limit given',price_label:d.price_label||'Ask for the price',color:old.color||'#0EA5E9',busy:[]}; },
  sport_classes:function(d,old){ return {place:d.place||'',color:old.color||'#0EA5E9'}; },
  jobs:function(d){ return {logo_letter:d.company[0].toUpperCase(),logo_gradient:NAVY_GRAD,description:d.description||'',deadline_label:'Apply by '+longDay(d.deadline),link_url:d.link_url||null,
    tags:[{text:JOB_KIND[d.job_type],cls:'p-navy'}].concat(d.place?[{text:d.place,cls:'p-blue'}]:[])}; },
  library_items:function(d,old){ return {emoji:old.emoji||'📗',color:old.color||'#0B2444',tags:[d.tag],journal_tab:null,action:d.copies?'borrow':'borrowed',
    status:d.copies?d.copies+(d.copies===1?' copy available':' copies available'):'On loan'}; },
  journal_articles:function(d,old,r){ const k=ART_KIND[d.category]; return {emoji:old.emoji||k[1],color:old.color||k[2],label:old.category===d.category&&old.label||k[0],authors:d.authors||null,link_page:null,stats:null,
    meta:old.meta||longDay(new Date(r.at+5*36e5).toISOString().slice(0,10)),body:d.excerpt,excerpt:d.excerpt.length>220?d.excerpt.slice(0,200).replace(/\s+\S*$/,'')+'…':d.excerpt}; },
  movie_nominees:function(d,old){ return {director:d.director||'Movie Club',genre:d.genre||'Film',synopsis:d.synopsis||'',emoji:old.emoji||'🎬',color:old.color||NAVY_GRAD}; },
  communities:function(d){ return {emoji:d.emoji||'🤝',about:d.about||'',meets:d.meets||''}; },
  academic_quizzes:function(d){ return {course:'General knowledge',kind:'general',description:'',difficulty:'Mixed',color:'#1E293B',emoji:'🧠',
    week_label:d.week_label||"This week's quiz",duration_label:d.duration_label||'—',prize_label:d.prize_label||'—'}; },
  quiz_questions:function(d){ const keys=['a','b','c','d'].filter(function(k){return d[k];}); return {options:keys.map(function(k){return d[k];}),correct_index:keys.indexOf(d.correct)}; },
  clubs:function(d,old){ return {emoji:d.emoji||'🎓',gradient:old.gradient||NAVY_GRAD,members:old.members===undefined?null:old.members,description:d.description||'',schedule:d.schedule||null,location:d.location||null}; },
  canteen_weeks:function(d,old){ return {label:'Week of '+d.starts_on,published_by:'BMU Canteen',status:old.status||'draft',cost:'included',
    staples:old.staples||[{en:'Bread',ru:'Хлеб'},{en:'Compote / Tea',ru:'Компот / Чай'}],cost_note:"Residents' meals are included in the dorm fee — nothing to pay at the counter."}; },
  canteen_menu:function(d,old){ return {day_en:WEEK_DAYS[d.day][0],day_ru:WEEK_DAYS[d.day][1],audience:'dorm',hit:!!old.hit,mains:dishesFrom(d.mains),sides:dishesFrom(d.sides),salads:dishesFrom(d.salads)}; },
  canteen_services:function(d,old){ return {audience:old.audience||'all',on_sheet:!!old.on_sheet,cost:old.cost||'paid',cost_note:d.cost_note||'',blurb:d.blurb||''}; },
  cafeteria_items:function(d){ return {emoji:d.emoji||'🍽️',price_label:somText(d.price_value),available:true}; },
  catering_stock:function(){ return {}; }
};
/* whose a row that came with the portal is, where the row does not say so itself */
const LIST_HOME={calendar_events:'su'};
const LIST_BASE={};
function laidOver(list,base){
  const own=(SHARED.lists||{})[list]||[], byId={};
  own.forEach(function(r){ byId[r.id]=r; });
  const ids={}, out=[], draw=function(r,old){
    return Object.assign({},old,r.doc,LIST_ROW[list](r.doc,old,r),{id:r.id,org_id:r.org,own:r.doc});
  };
  base.forEach(function(row){
    const r=byId[row.id], home=row.org_id||LIST_HOME[list];
    ids[row.id]=1;
    if(!r||(home&&home!==r.org)) out.push(row);
    else if(r.doc) out.push(draw(r,row));
  });
  /* a row of its own is complete; one that changed a row the portal no longer has is not worth keeping */
  return out.concat(own.filter(function(r){return r.doc&&!ids[r.id]&&r.id.indexOf('own-')===0;}).map(function(r){return draw(r,{});}));
}
/* Called once the tables are loaded, and whenever an office changed a list. */
function layLists(){
  Object.keys(LIST_ROW).forEach(function(list){
    if(list==='clubs'||!DB[list]) return;                /* clubs have their own, below */
    LIST_BASE[list]=LIST_BASE[list]||DB[list];
    DB[list]=laidOver(list,LIST_BASE[list]);
  });
}
/* still showing something that came with the portal and that no office has touched */
function hasExamples(list){ return (DB[list]||[]).some(function(r){return !r.own;}); }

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
/* What students may see: the week the kitchen published last, and the ones before it. Later ones are still being written. */
function publishedWeeks(){
  const last=(DB.canteen_weeks||[]).find(function(w){return w.id===liveWeekId();});
  return (DB.canteen_weeks||[]).filter(function(w){return last&&w.starts_on<=last.starts_on;}).sort(function(a,b){return a.starts_on<b.starts_on?1:-1;});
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
  return laidOver('clubs',LIST_BASE.clubs=LIST_BASE.clubs||DB.all_clubs||DB.clubs||[]).map(function(c){return Object.assign({},c,setting('clubs','club:'+c.id));});
}
/* the clubs office may also have added a club or changed one that came with the portal */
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
