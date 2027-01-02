/* Messenger. Loaded before app.js and org.js, which call initMessenger() once the tables are in.
   In the portal it is the Messages page; in a desk's console it is that desk's student chats.

   One screen, two places a message can go:
   - the messenger server (server/), when config.app.messenger_url is set: live, between devices
   - this browser (localStorage), when it is not. The screen says which one it is.
   Both answer in the same words (see server/src/campus.js), so everything below receive() is shared.
   The example threads from data/ are drawn above the real messages and are never sent anywhere. */

/* the order of chats in which nobody has written yet; the others are sorted by their last message */
const CHAT_ORDER=['personal','academic','official','community','clubs','support'];
const QUICK_REACTIONS=['👍','❤️','😂','😮','😢','🎉'];   /* the server accepts only these */
const COMPOSER_EMOJI=['🙂','😀','😂','😊','😍','😎','🤔','😅','😢','😮','😴','🥳','👍','👎','👏','🙏','💪','👋','❤️','🔥','🎉','✅','📚','☕'];
const CHAT_MAX=4000;
const MAX_FILE=5*1024*1024;
const PHOTO_TYPES=['image/jpeg','image/png','image/webp','image/gif'];   /* the only types ever shown as a picture */
const GROUP_GRAD='linear-gradient(135deg,#25356F,#3C50A0)';

let bmuDirectory=[];         /* every other student; filled by assembleViews() */
let CUST_COLORS=[];
let CHATS=new Map();         /* id -> chat, see newChat(). A Map, because ids arrive from outside */
let activeChat=null;
let MY_ID='';                /* who is writing: a student, or a member of staff */
let DESK=null;               /* in a console: the support conversation it answers, e.g. 'helpdesk' */
let BLOCKED=new Set();
let chatActiveCat='all';
let onlineIds=new Set();
let typingIn=new Map();      /* chat id -> Map of user id -> when it lapses */
const net={url:'',ws:null,state:'local',tries:0,timer:null,beat:null,alive:true,token:null};

/* ── people ── */
function chatPerson(id){
  const p=personById(id)||{}, a=accountFor(id)||{};
  const name=p.name||a.name||id;
  return {id:id,name:name,init:p.initials||a.initials||name.slice(0,2).toUpperCase(),
          grad:isMe(id)?null:(p.avatar_gradient||GROUP_GRAD),role:p.role||''};
}
/* whose photo stands for a chat: the other person in a 1:1, the student at a desk */
function chatFace(c){ return c.kind==='dm'?dmOther(c):(c.kind==='support'&&DESK?c.id.split(':')[2]:''); }
/* the picture laid over the initials or emoji: a person's photo, or a club's own logo */
function chatPicture(c,who){ return /^assets\/[\w./-]+$/.test(c.logo||'')&&!chatPrefs(c.id).color?'<img class="face" alt="" src="'+escapeHtml(c.logo)+'">':facePhoto(who); }
function firstName(id){ return isMe(id)?'You':chatPerson(id).name.split(' ')[0]; }
function dmId(other){ return 'dm:'+[MY_ID,other].sort().join(':'); }
function initialsOf(title){
  return String(title).trim().split(/\s+/).map(function(w){return Array.from(w)[0]||'';}).join('').slice(0,3).toUpperCase();
}

/* ── per-chat choices (nickname, colour, mute), kept in this browser per student ── */
const CHAT_PREFS_KEY='bmuChatPrefs';
function readStore(key){ try{ return JSON.parse(localStorage.getItem(key)||'{}')||{}; }catch(e){ return {}; } }
function writeStore(key,v){ try{ localStorage.setItem(key,JSON.stringify(v)); return true; }catch(e){ return false; } }
function chatPrefs(id){ return (readStore(CHAT_PREFS_KEY)[MY_ID]||{})[id]||{}; }
function setChatPrefs(id,change){
  const all=readStore(CHAT_PREFS_KEY);
  const mine=all[MY_ID]=all[MY_ID]||{};
  mine[id]=Object.assign({},mine[id],change);
  writeStore(CHAT_PREFS_KEY,all);
}

/* ── the chats ── */
function newChat(o){
  return Object.assign({id:'',kind:'room',cat:'community',title:'',icon:'',grad:GROUP_GRAD,meta:'',
    seedKey:null,seedPreview:'',seedTime:'',seedUnread:0,order:0,
    owner:null,reads:{},lastRead:0,unread:0,last:null,joined:true,
    msgs:[],more:false,loaded:false,asked:false,pending:[],draft:'',reply:null,edit:null,kept:'',attach:null,divider:0,jump:0,told:false},o);
}
function buildChats(){
  CHATS=new Map();
  if(DESK){ Object.keys(chatMessages).forEach(ensureSupport); return; }
  let n=0;
  myConversations.forEach(function(c){
    let id=c.id, kind='room';
    if(c.category==='personal'&&c.other_id){ id=dmId(c.other_id); kind='dm'; }
    else if(c.audience==='support'){ id='support:'+c.id+':'+MY_ID; kind='support'; }
    const seen=chatPrefs(id).seen;
    CHATS.set(id,newChat({id:id,kind:kind,cat:c.category,title:c.title,icon:c.icon,grad:c.gradient,
      /* the counts in the data are examples; nobody is counted as online unless they are */
      meta:String(c.meta||'').replace(/ · \d+ online$/,'').replace(/^(Online now|Active .* ago)$/,''),
      seedKey:c.id,seedPreview:c.preview,seedTime:c.time_label,seedUnread:seen?0:(c.unread||0),order:n++}));
  });
  (DB.clubs||[]).forEach(function(c){
    const d=clubsData[c.id];
    CHATS.set('club-'+c.id,newChat({id:'club-'+c.id,kind:'club',cat:'clubs',title:c.name,icon:c.emoji,logo:c.logo_url||'',grad:c.gradient,
      meta:memberLabel(c.members),seedPreview:(d&&d.posts&&d.posts[0])?d.posts[0].text:(c.description||''),seedTime:'Club',order:n++}));
  });
}
/* one student's chat with this desk, seen from the desk */
function ensureSupport(student){
  const id='support:'+DESK+':'+student;
  if(!CHATS.get(id)){
    const p=chatPerson(student), seed=chatMessages[student];
    CHATS.set(id,newChat({id:id,kind:'support',cat:'support',title:p.name,icon:p.init,grad:p.grad,meta:[p.id,p.role].filter(Boolean).join(' · '),
      seedKey:student,seedPreview:seed?seed.messages[seed.messages.length-1].text:''}));
  }
  return CHATS.get(id);
}
/* what a message says in one line, with or without words */
function messageLine(m){
  return m.text||(m.file?(isPhoto(m.file)?'📷 Photo':'📎 '+m.file.name):'');
}
/* A warning belongs where the person is looking: over the chat, which covers the bell on a phone. */
function chatWarn(text){
  let box=document.getElementById('chatToast');
  if(!box){ box=document.createElement('div'); box.id='chatToast'; box.className='chat-toast'; box.setAttribute('role','alert'); document.body.appendChild(box); }
  box.textContent=text; box.classList.add('show');
  clearTimeout(box.timer);
  box.timer=setTimeout(function(){ box.classList.remove('show'); },4000);
}
function chatTitle(c){ return chatPrefs(c.id).nickname||c.title; }
/* people are round; groups, clubs and offices have the outline of the BMU shield */
function crestShape(c){ return c.kind==='dm'||c.cat==='support'?'':' shield'; }
function chatUnread(c){ return c.unread+c.seedUnread; }
function isLocal(){ return !net.url; }
/* Other pages name a chat by conversation id or by a person's chat_key. */
function findChat(key){
  return CHATS.get(key)||CHATS.get('support:'+key+':'+MY_ID)||null;
}
function ensureDm(personId){
  const id=dmId(personId);
  if(!CHATS.get(id)){
    const p=chatPerson(personId);
    CHATS.set(id,newChat({id:id,kind:'dm',cat:'personal',title:p.name,icon:p.init,grad:p.grad,order:-1}));
  }
  return CHATS.get(id);
}
function dmOther(c){ return c.id.split(':').slice(1).find(function(x){return !isMe(x);}); }

/* ════════ where messages go ════════ */

function chatSend(op){
  if(isLocal()){ localServer(op); return true; }
  if(net.state!=='on') return false;
  net.ws.send(JSON.stringify(op));
  return true;
}

/* ── this browser ──
   Every student on this browser shares one store, the way catering and the inbox do, so
   two demo accounts can talk to each other here. */
const LOCAL_CHAT_KEY='bmuMessages';
function localStoreRead(){
  const s=readStore(LOCAL_CHAT_KEY);
  return {seq:s.seq||0,groups:s.groups||{},msgs:s.msgs||{},reads:s.reads||{},blocks:s.blocks||{}};
}
function localServer(op){
  const s=localStoreRead();
  const list=s.msgs[op.conv]||[];
  const g=s.groups[op.conv];
  const msg=op.seq&&op.t!=='read'?Object.values(s.msgs).flat().find(function(m){return m.seq===op.seq;}):null;
  if(op.t==='typing'||op.t==='history') return;
  if(op.t==='search'){
    const q=op.q.trim().toLowerCase();
    receive({t:'found',conv:op.conv,q:op.q,msgs:list.filter(function(m){return q&&!m.deleted&&(m.text+'\n'+(m.file?m.file.name:'')).toLowerCase().indexOf(q)!==-1;}).reverse().slice(0,30)});
    return;
  }
  if(op.t==='block'){
    const mine=(s.blocks[MY_ID]||[]).filter(function(id){return id!==op.user;});
    s.blocks[MY_ID]=op.on?mine.concat(op.user):mine;
  }
  if(op.t==='send'){
    const other=op.conv.indexOf('dm:')===0&&dmOther({id:op.conv});
    if(other&&localBlocked(s,other)){ receive({t:'error',conv:op.conv,cid:op.cid,error:'You cannot message this person.'}); return; }
    const m={seq:++s.seq,conv:op.conv,from:MY_ID,at:Date.now(),text:op.text};
    if(op.file) m.file=op.file;
    const q=op.reply&&list.find(function(x){return x.seq===op.reply;});
    if(q) m.reply={seq:q.seq,from:q.from,text:messageLine(q).slice(0,160)};
    list.push(m); s.msgs[op.conv]=list;
    const c=CHATS.get(op.conv);
    c.pending=c.pending.filter(function(p){return p.cid!==op.cid;});
    localRead(s,op.conv,m.seq);
  }
  if(op.t==='edit'&&msg&&isMe(msg.from)){ msg.text=op.text; msg.edited=true; }
  if(op.t==='del'&&msg&&isMe(msg.from)){ msg.deleted=true; if(msg.file) localFile('delete',msg.file.id); delete msg.file; delete msg.text; delete msg.re; delete msg.reply; }
  if(op.t==='react'&&msg){
    msg.re=msg.re||{};
    const who=(msg.re[op.emoji]||[]).filter(function(u){return !isMe(u);});
    if(op.on) who.push(MY_ID);
    if(who.length) msg.re[op.emoji]=who; else delete msg.re[op.emoji];
  }
  if(op.t==='read') localRead(s,op.conv,op.seq);
  const adding=(op.t==='group'||op.t==='gadd')&&op.members.some(function(id){return localBlocked(s,id);});
  if(adding){ chatWarn('Someone you picked cannot be added.'); return; }
  let made=null;
  if(op.t==='group'){
    made='g:'+newCid();
    s.groups[made]={title:op.title,owner:MY_ID,members:[MY_ID].concat(op.members)};
  }
  if(op.t==='gadd'&&g) op.members.forEach(function(id){ if(g.members.indexOf(id)===-1) g.members.push(id); });
  if(op.t==='grename'&&g) g.title=op.title;
  if((op.t==='gremove'||op.t==='gleave')&&g){
    const out=op.t==='gleave'?MY_ID:op.user;
    g.members=g.members.filter(function(id){return id!==out;});
    if(g.owner===out) g.owner=g.members[0];
    if(!g.members.length){ delete s.groups[op.conv]; delete s.msgs[op.conv]; }
  }
  if(!writeStore(LOCAL_CHAT_KEY,s)){
    chatWarn('This browser has no room left, so that was not saved.');
    return;
  }
  localRefresh();
  if(made) receive({t:'made',conv:made});
}
function localBlocked(s,other){
  return (s.blocks[MY_ID]||[]).indexOf(other)!==-1||(s.blocks[other]||[]).indexOf(MY_ID)!==-1;
}
function localRead(s,conv,seq){
  const mine=s.reads[MY_ID]=s.reads[MY_ID]||{};
  mine[conv]=Math.max(mine[conv]||0,seq);
}
function localRefresh(){
  if(!isLocal()) return;
  const s=localStoreRead();
  const mine=s.reads[MY_ID]||{};
  BLOCKED=new Set(s.blocks[MY_ID]||[]);
  if(DESK) Object.keys(s.msgs).forEach(function(id){
    const part=id.split(':');
    if(part[0]==='support'&&part[1]===DESK) ensureSupport(part[2]);
  });
  else {
    Object.keys(s.msgs).forEach(function(id){
      if(id.indexOf('dm:')!==0||CHATS.get(id)||!s.msgs[id].length) return;
      const ids=id.split(':').slice(1);
      if(ids.indexOf(MY_ID)!==-1) ensureDm(ids.find(function(x){return !isMe(x);}));
    });
    Array.from(CHATS.keys()).forEach(function(id){
      if(CHATS.get(id).kind==='group'&&(!s.groups[id]||s.groups[id].members.indexOf(MY_ID)===-1)) dropChat(id);
    });
    Object.keys(s.groups).forEach(function(id){
      if(s.groups[id].members.indexOf(MY_ID)!==-1) upsertGroup(id,s.groups[id].title,s.groups[id].owner);
    });
  }
  Array.from(CHATS.values()).forEach(function(c){
    const before=c.last?c.last.seq:0;
    const list=s.msgs[c.id]||[];
    c.msgs=list; c.loaded=true; c.more=false; c.lastRead=mine[c.id]||0;
    c.last=list[list.length-1]||null;
    c.unread=list.filter(function(m){return m.seq>c.lastRead&&!m.deleted&&!isMe(m.from);}).length;
    c.reads={};
    const people=c.kind==='group'?s.groups[c.id].members:(c.kind==='dm'?c.id.split(':').slice(1)
      :(c.kind==='support'?Object.keys(s.reads).filter(function(u){return s.reads[u][c.id];}):[]));
    people.forEach(function(u){ c.reads[u]=(s.reads[u]||{})[c.id]||0; });
    if(net.started&&c.last&&c.last.seq>before&&!isMe(c.last.from)) announce(c,c.last);
  });
  redraw();
}

/* ── the messenger server ── */
function netConnect(){
  clearTimeout(net.timer);
  if(net.ws||!net.token) return;
  net.state='connecting'; renderNetBar();
  const ws=net.ws=new WebSocket(net.url.replace(/^http/,'ws')+'/ws');
  ws.onopen=function(){
    net.alive=true;
    provenToken(net.token).then(function(token){ ws.send(JSON.stringify({t:'auth',token:token})); }).catch(function(){ ws.close(); });
  };
  ws.onmessage=function(e){
    if(net.ws!==ws) return;
    net.alive=true;
    if(e.data==='pong') return;
    receive(JSON.parse(e.data));
  };
  ws.onclose=function(e){ if(net.ws===ws) netLost(e.code); };
  net.timer=setTimeout(function(){ if(net.ws===ws&&net.state!=='on') netLost(0); },20000);   /* it may hang without an error */
}
/* A phone that slept still thinks it is connected. Ask, and give the server a few seconds to answer. */
function netCheck(){
  if(net.state==='offline'){ netConnect(); return; }
  if(net.state!=='on') return;
  const ws=net.ws;
  net.alive=false;
  ws.send('ping');
  setTimeout(function(){ if(net.ws===ws&&!net.alive) netLost(0); },5000);
}
function netLost(code){
  const old=net.ws;
  net.ws=null;
  if(old){ old.onclose=old.onmessage=null; old.close(); }
  onlineIds.clear(); typingIn.clear();
  Array.from(CHATS.values()).forEach(function(c){ c.asked=false; });
  if(code===4001){ signInAgain(); return; }
  net.state='offline';
  const wait=Math.min(30000,1000*Math.pow(2,net.tries++))*(0.7+Math.random()*0.6);
  net.timer=setTimeout(netConnect,wait);
  redraw();
}
/* ── phone notifications ── */

/* The server leaves the phone alone while its owner is using the portal. A window left open on a desk
   does not count: after two minutes without a touch the phone rings again. */
let lastTouch=Date.now();
function tellLook(){
  if(isLocal()||net.state!=='on') return;
  const on=document.visibilityState==='visible'&&Date.now()-lastTouch<120000;
  if(on!==net.look){ net.look=on; chatSend({t:'look',on:on}); }
}
function touched(){ lastTouch=Date.now(); if(net.look===false) tellLook(); }
/* what has been read, here or on another device, leaves the phone's notification list */
function clearNotices(){
  if(DESK||!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.getRegistration().then(function(reg){ return reg&&reg.getNotifications?reg.getNotifications():[]; }).then(function(all){
    all.forEach(function(n){
      const c=CHATS.get(String(n.tag).slice(5));
      if(n.tag==='chat-signed-out'||(String(n.tag).indexOf('chat-')===0&&(!c||!c.unread))) n.close();
    });
  }).catch(function(){ /* none to close */ });
}
/* A chat named by a notification. One this browser does not know yet arrives when the connection opens. */
function openChatLink(id){
  try{ id=decodeURIComponent(id); }catch(e){ /* as it is */ }
  closeModal();
  showPage('groups');
  if(CHATS.get(id)) selectChat(id);
  else if(net.state!=='on') net.wanted=id;
}
function netBeat(){
  if(net.state!=='on') return;
  tellLook();
  if(!net.alive){ netLost(0); return; }      /* no answer since the last beat */
  net.alive=false;
  net.ws.send('ping');
}
/* ════════ what comes back ════════ */

function upsertGroup(id,title,owner){
  let c=CHATS.get(id);
  if(!c){ c=newChat({id:id,kind:'group',cat:'personal',order:-1}); CHATS.set(id,c); }
  c.title=title; c.icon=initialsOf(title); c.owner=owner;
  return c;
}
function takeView(v){
  let c;
  if(DESK&&v.kind!=='support') return null;      /* the person's own chats are in the portal, not in the console */
  if(v.kind==='group') c=upsertGroup(v.id,v.title,v.owner);
  else if(v.kind==='dm') c=ensureDm(v.id.split(':').slice(1).find(function(x){return !isMe(x);}));
  else if(DESK){ if(v.kind==='support'&&v.id.split(':')[1]===DESK) c=ensureSupport(v.id.split(':')[2]); }
  else c=CHATS.get(v.id);
  if(!c) return null;              /* a room this copy of the portal does not know */
  c.unread=v.unread; c.last=v.last; c.lastRead=v.last_read; c.reads=v.reads||{};
  c.joined=v.joined!==false;
  takeMute(c,v.muted);
  return c;
}
/* Mute belongs to the person, not the browser, so that it also keeps their phone quiet. What was muted
   here before the server knew about it is sent once: null means they have never chosen. */
function takeMute(c,muted){
  const here=!!chatPrefs(c.id).muted;
  if(muted===null&&here) chatSend({t:'mute',conv:c.id,on:true});
  else if(typeof muted==='boolean'&&muted!==here) setChatPrefs(c.id,{muted:muted});
}
function muteChat(id,on){
  if(!isLocal()&&!chatSend({t:'mute',conv:id,on:on})){ chatWarn('You are offline, so this was not changed.'); return; }
  setChatPrefs(id,{muted:on});
}
function dropChat(id){
  CHATS.delete(id);
  if(activeChat===id){
    activeChat=null;
    closeMobileChat();
    const first=orderedChats()[0];
    if(first) selectChat(first.id,true);
  }
}
function putMessage(c,m){
  const i=c.msgs.findIndex(function(x){return x.seq===m.seq;});
  if(i>=0) c.msgs[i]=m;
  else { c.msgs.push(m); c.msgs.sort(function(a,b){return a.seq-b.seq;}); }
}
function receive(e){
  const c=e.conv&&typeof e.conv==='string'?CHATS.get(e.conv):(e.msg?CHATS.get(e.msg.conv):null);
  if(e.t==='hello'){
    net.state='on'; net.tries=0;
    const mine={};
    e.convs.forEach(function(v){ mine[v.id]=true; takeView(v); });
    Array.from(CHATS.values()).forEach(function(x){
      if(isLocal()) return;
      if(x.kind==='group'&&!mine[x.id]){ dropChat(x.id); return; }
      x.loaded=false; x.asked=false; x.jump=0;      /* there may be a gap: see 'history' below */
      x.pending.forEach(function(p){ if(!p.failed) sendPending(x,p); });
    });
    BLOCKED=new Set(e.blocked||[]);
    onlineIds.clear();
    e.online.forEach(function(id){ onlineIds.add(id); });
    net.look=null; tellLook();
    clearNotices();
    if(net.wanted){ const id=net.wanted; net.wanted=null; if(CHATS.get(id)) selectChat(id); }
  }
  else if(e.t==='conv') takeView(e.conv);
  else if(e.t==='gone') dropChat(e.conv);
  else if(e.t==='blocked'){ if(e.on) BLOCKED.add(e.user); else BLOCKED.delete(e.user); }
  else if(e.t==='card'){ setCard(e.card); return; }
  else if(e.t==='shared'){ sharedChanged(); return; }
  else if(e.t==='inbox'){ if(typeof inboxNews==='function') inboxNews(e); return; }
  else if(e.t==='friends'){ if(!DESK) setFriendship(e); return; }
  else if(e.t==='made'){ closeModal(); selectChat(e.conv); return; }
  else if(e.t==='presence'){ if(e.on) onlineIds.add(e.user); else onlineIds.delete(e.user); }
  else if(e.t==='error'){
    const p=c&&e.cid&&c.pending.find(function(x){return x.cid===e.cid;});
    if(p){ p.failed=e.error; p.fileId=null; }
    else if(e.op==='history'&&c){            /* not now: ask once more a little later, and not in a circle */
      setTimeout(function(){ if(c.asked==='refused'){ c.asked=false; if(activeChat===c.id) loadHistory(c,c.loaded); } },10000);
      c.asked='refused';
      return;
    }
    else chatWarn(e.error);
  }
  else if(!c) return;
  else if(e.t==='muted') takeMute(c,e.on);
  else if(e.t==='ack'){
    c.pending=c.pending.filter(function(p){return p.cid!==e.cid;});
    if(!c.last||e.msg.seq>=c.last.seq) c.last=e.msg;
    c.lastRead=Math.max(c.lastRead,e.msg.seq);
    c.unread=0;                          /* the server counts writing in a chat as having read it */
    if(c.loaded) putMessage(c,e.msg);
    if(activeChat===c.id) drawThread(false);
    drawChatList(); drawSupport(); return;
  }
  else if(e.t==='msg'){
    const mine=isMe(e.msg.from);
    if(typingIn.has(c.id)) typingIn.get(c.id).delete(e.msg.from);
    if(c.last&&e.msg.seq<=c.last.seq&&c.msgs.some(function(m){return m.seq===e.msg.seq;})) return;
    /* a brand new chat arrives as 'conv' first, with this message already counted */
    const counted=c.last&&c.last.seq>=e.msg.seq;
    c.last=e.msg;
    if(c.loaded) putMessage(c,e.msg);
    if(!mine&&activeChat===c.id&&!chatAtEnd) chatBelow++;
    if(!mine){ if(!counted) c.unread++; announce(c,e.msg); }
    else { c.unread=0; c.lastRead=e.msg.seq; }
  }
  else if(e.t==='upd'){
    if(c.last&&c.last.seq===e.msg.seq) c.last=e.msg;
    if(e.msg.deleted){
      if(!isMe(e.msg.from)&&e.msg.seq>c.lastRead) c.unread=Math.max(0,c.unread-1);
      if(c.reply&&c.reply.seq===e.msg.seq) c.reply=null;
      if(c.edit&&c.edit.seq===e.msg.seq) endEdit(c);
    }
    /* its quotes say what it says now, and nothing once it is deleted */
    c.msgs.concat(c.last||[]).forEach(function(m){ if(m.reply&&m.reply.seq===e.msg.seq) m.reply.text=e.msg.deleted?'':messageLine(e.msg).slice(0,160); });
    if(c.msgs.some(function(m){return m.seq===e.msg.seq;})) putMessage(c,e.msg);
  }
  else if(e.t==='read'){
    c.reads[e.user]=e.seq;
    if(isMe(e.user)&&e.seq>c.lastRead){
      c.lastRead=e.seq;
      if(!c.last||e.seq>=c.last.seq){ c.unread=0; c.told=false; clearNotices(); }
    }
  }
  else if(e.t==='typing'){
    if(!typingIn.has(c.id)) typingIn.set(c.id,new Map());
    typingIn.get(c.id).set(e.user,Date.now()+4000);
    setTimeout(function(){ drawTyping(); drawChatList(); },4100);
    drawTyping(); drawChatList(); return;
  }
  else if(e.t==='history'){
    c.asked=false;
    const first=!c.msgs.length, el=document.getElementById('chatMsgs');
    if(e.before) c.more=e.more;
    else {
      /* After a lost connection, what is here stays when the new page reaches back to it. When it does not,
         messages are missing in between, so the thread starts again from the latest. */
      const from=e.msgs.length?e.msgs[0].seq:0, old=c.msgs.filter(function(m){return m.seq<from;});
      if(!old.length||c.msgs[c.msgs.length-1].seq<from){ c.msgs=[]; c.more=e.more; }
      else c.msgs=old;
    }
    e.msgs.forEach(function(m){ putMessage(c,m); });
    c.loaded=true;
    if(activeChat===c.id){
      const spot=first||chatAtEnd?null:threadSpot(el);
      drawThread(first);
      if(spot) spot();
      if(c.jump) jumpTo(c.jump);
      loadPhotos(el,c);          /* those that did not arrive before the connection was lost */
    }
    drawSupport();
    markActiveChatRead();
    return;
  }
  else if(e.t==='found'){ drawFound(e); return; }
  redraw();
}
function announce(c,m){
  if(seeing(c)||chatPrefs(c.id).muted||c.told) return;
  c.told=true;                       /* one notification per chat until it is opened */
  const who=c.kind==='dm'||DESK?chatTitle(c):firstName(m.from)+' in '+chatTitle(c);
  addNotification('💬',who+': '+messageLine(m).slice(0,120),function(){ showPage('groups'); selectChat(c.id); });
}

/* ════════ reading ════════ */

function viewing(c){
  if(activeChat!==c.id||document.visibilityState!=='visible') return false;
  if(!document.getElementById('chatLayout').offsetParent) return false;      /* its page is not showing */
  return !onPhone()||chatPane().classList.contains('chat-open');
}
/* on the Messages page, or in the HelpDesk or Career window */
function seeing(c){
  if(viewing(c)) return true;
  if(DESK||c.kind!=='support'||document.visibilityState!=='visible') return false;
  const w=SUPPORT_WINDOWS.find(function(x){return x[0]===c.seedKey;});
  return !!(w&&document.getElementById(w[1]).offsetParent);
}
function markActiveChatRead(){
  Array.from(CHATS.values()).filter(seeing).forEach(markRead);
}
function markRead(c){
  c.told=false;
  if(c.seedUnread){ c.seedUnread=0; setChatPrefs(c.id,{seen:true}); drawChatList(); }
  if(c.unread&&c.loaded&&c.last&&c.last.seq>c.lastRead){
    c.unread=0; c.lastRead=c.last.seq;
    clearNotices();
    drawChatList();
    if(isLocal()){ chatSend({t:'read',conv:c.id,seq:c.lastRead}); return; }
    /* a busy chat needs one receipt for the latest message, not one for each */
    clearTimeout(c.readTimer);
    c.readTimer=setTimeout(function(){ chatSend({t:'read',conv:c.id,seq:c.lastRead}); },400);
  }
}
function updateChatBadge(){
  const b=document.getElementById('chatBadge');
  if(!b) return;
  const n=Array.from(CHATS.values()).reduce(function(t,c){return t+(chatPrefs(c.id).muted?0:chatUnread(c));},0);
  b.textContent=n>99?'99+':n;
  b.style.display=n>0?'':'none';
}

/* ════════ the list ════════ */

function orderedChats(){
  return Array.from(CHATS.values()).sort(function(a,b){
    return (b.last?b.last.at:0)-(a.last?a.last.at:0)||CHAT_ORDER.indexOf(a.cat)-CHAT_ORDER.indexOf(b.cat)||a.order-b.order;
  });
}
function clock(at){ const d=new Date(at); return d.getHours()+':'+String(d.getMinutes()).padStart(2,'0'); }
function dayLabel(at){
  const d=new Date(at), now=new Date();
  const days=Math.round((new Date(now.getFullYear(),now.getMonth(),now.getDate())-new Date(d.getFullYear(),d.getMonth(),d.getDate()))/864e5);
  if(days===0) return 'Today';
  if(days===1) return 'Yesterday';
  return d.getDate()+' '+MONTH_ABBR[d.getMonth()]+(d.getFullYear()===now.getFullYear()?'':' '+d.getFullYear());
}
/* Puts html in el, unless it is already there: most events change nothing in most places, and
   rebuilding a long chat for each of them is what makes a slow phone stutter. */
function paint(el,html){
  if(el.painted===html) return false;
  el.innerHTML=el.painted=html;
  return true;
}
/* who is writing in a chat right now */
function typersIn(c){
  const t=typingIn.get(c.id);
  return t?Array.from(t.keys()).filter(function(u){return t.get(u)>Date.now();}):[];
}
function typingLabel(c){
  const who=typersIn(c);
  return !who.length?'':(c.kind==='dm'?'typing…':who.map(firstName).slice(0,2).join(', ')+(who.length>1?' are':' is')+' typing…');
}
/* text waiting to be sent in a chat that is not on the screen */
function draftOf(c){
  if(activeChat!==c.id) return c.draft;
  return !onPhone()||chatPane().classList.contains('chat-open')||c.edit?'':document.getElementById('chatInput').value.trim();
}
function previewOf(c){
  const draft=draftOf(c);
  if(draft) return 'Draft: '+draft;
  const p=c.pending[c.pending.length-1];
  if(p) return 'You: '+messageLine(p);
  if(!c.last) return c.seedPreview||(c.kind==='club'?'No posts yet':'Say hello 👋');
  const text=c.last.deleted?'Message deleted':messageLine(c.last);
  return (c.kind==='dm'&&!isMe(c.last.from)?'':firstName(c.last.from)+': ')+text;
}
function drawChatList(){
  const list=document.getElementById('chatList');
  if(!list) return;
  const scroll=list.scrollTop;
  const html=orderedChats().map(function(c){
    const pref=chatPrefs(c.id), n=chatUnread(c), typing=typingLabel(c), draft=draftOf(c);
    const who=pref.color?'':chatFace(c);
    const dot=c.kind==='dm'&&onlineIds.has(dmOther(c))?'<div class="on-dot" style="background:var(--green)"></div>':'';
    const when=c.last?(dayLabel(c.last.at)==='Today'?clock(c.last.at):dayLabel(c.last.at)):c.seedTime;
    return '<div class="gr'+(activeChat===c.id?' active':'')+'" role="button" tabindex="0" data-chat="'+escapeHtml(c.id)+'" data-cat="'+c.cat+'">'+
      '<div class="gr-ico'+crestShape(c)+'"'+faceAttr(who)+' style="position:relative;'+escapeHtml(avatarStyle(pref.color||c.grad))+'">'+chatPicture(c,who)+escapeHtml(c.icon)+dot+'</div>'+
      '<div class="gr-body"><div class="gr-line"><div class="gr-name">'+escapeHtml(chatTitle(c))+(pref.muted?' 🔕':'')+(c.kind==='dm'&&BLOCKED.has(dmOther(c))?' 🚫':'')+'</div>'+
      '<div class="gr-time">'+escapeHtml(when)+'</div></div>'+
      '<div class="gr-line"><div class="gr-prev'+(typing?' typing':(draft?' draft':''))+'">'+escapeHtml(typing||previewOf(c))+'</div>'+
      (n?'<div class="gr-badge'+(pref.muted?' muted':'')+'" aria-label="'+n+' unread">'+(n>99?'99+':n)+'</div>':'')+'</div></div></div>';
  }).join('')+'<div id="chatPeople"></div>';
  if(paint(list,html)) list.scrollTop=scroll;
  applyChatFilters();
  updateChatBadge();
}
function filterChats(cat,btn){
  chatActiveCat=cat;
  document.querySelectorAll('#chatFilterTabs .tab').forEach(function(t){t.classList.remove('active');});
  if(btn) btn.classList.add('active');
  applyChatFilters();
}
/* On a phone, a swipe across the list goes to the next filter, as in Telegram. */
function initChatFilterSwipe(){
  const list=document.getElementById('chatList');
  let from=null;
  list.addEventListener('touchstart',function(e){ from=e.touches.length===1?e.touches[0]:null; },{passive:true});
  list.addEventListener('touchend',function(e){
    if(!from) return;
    const to=e.changedTouches[0], dx=to.clientX-from.clientX, dy=to.clientY-from.clientY;
    from=null;
    if(Math.abs(dx)<60||Math.abs(dx)<Math.abs(dy)*2) return;
    const now=document.querySelector('#chatFilterTabs .tab.active');
    const next=now&&(dx<0?now.nextElementSibling:now.previousElementSibling);
    if(!next) return;
    next.click();
  },{passive:true});
}
/* The filters do not always fit: the edge fades while there are more, and a mouse wheel moves them. */
function initChatTabs(){
  const el=document.getElementById('chatFilterTabs');
  function edge(){ el.classList.toggle('more',el.scrollWidth-el.clientWidth-el.scrollLeft>4); }
  el.addEventListener('scroll',edge,{passive:true});
  el.addEventListener('wheel',function(e){ if(el.scrollWidth>el.clientWidth&&!e.deltaX){ el.scrollLeft+=e.deltaY; e.preventDefault(); } },{passive:false});
  el.addEventListener('click',function(e){ const t=e.target.closest('.tab'); if(t) t.scrollIntoView({block:'nearest',inline:'center',behavior:'smooth'}); });
  new ResizeObserver(edge).observe(el);
}
function searchChats(){ applyChatFilters(); }
/* A search also finds students you have not written to yet. */
function applyChatFilters(){
  const q=(document.getElementById('chatListSearchInput').value||'').toLowerCase().trim();
  let any=false;
  document.querySelectorAll('#chatList .gr[data-cat]').forEach(function(el){
    const show=(q||chatActiveCat==='all'||el.dataset.cat===chatActiveCat)&&
      (!q||el.querySelector('.gr-name').textContent.toLowerCase().indexOf(q)!==-1);
    el.style.display=show?'':'none';
    if(show) any=true;
  });
  const people=q&&!DESK?directoryMatches(q).filter(function(p){return !CHATS.has(dmId(p.id));}).slice(0,20):[];
  document.getElementById('chatPeople').innerHTML=people.length?'<div class="gs-lbl">Students</div>'+people.map(function(p){
    return '<div class="gr" role="button" tabindex="0" data-person="'+escapeHtml(p.id)+'"><div class="gr-ico"'+faceAttr(p.id)+' style="'+escapeHtml(avatarStyle(p.grad))+'">'+facePhoto(p.id)+escapeHtml(p.init)+'</div>'+
      '<div class="gr-body"><div class="gr-name">'+escapeHtml(p.name)+'</div><div class="gr-prev">'+escapeHtml(p.id)+'</div></div></div>';
  }).join(''):(any?'':'<div class="gp-none">'+(q?'Nothing found for “'+escapeHtml(q)+'”':'No chats here yet')+'</div>');
}

/* ════════ the thread ════════ */

function selectChat(id,quiet){
  const c=CHATS.get(id);
  if(!c) return;
  const inp=document.getElementById('chatInput');
  const old=CHATS.get(activeChat);
  if(old!==c){
    if(old){ old.draft=old.edit?old.kept:inp.value.trim(); old.edit=null; }
    inp.value=c.draft; c.draft='';
    chatBelow=0;
  }
  activeChat=id;
  c.divider=c.unread?c.lastRead:0;
  c.showSeedDivider=c.seedUnread;
  if(!quiet) openMobileChat();
  drawHeader(); drawThread(true); drawComposer(); drawChatList();
  loadHistory(c);
  markActiveChatRead();
  if(!quiet&&matchMedia('(hover:hover)').matches&&c.kind!=='club') inp.focus();   /* on a phone this would throw the keyboard up */
}
/* The latest messages, or with older the ones before those already here. */
function loadHistory(c,older){
  if(isLocal()||c.kind==='club'||net.state!=='on'||c.asked) return;
  if(c.loaded&&!(older&&c.more)) return;
  if(!c.loaded&&!c.last&&(c.kind==='dm'||c.kind==='support')){ c.loaded=true; return; }   /* the server has no such chat yet */
  c.asked=true;
  chatSend({t:'history',conv:c.id,before:older&&c.msgs.length?c.msgs[0].seq:undefined,far:!!c.jump});
}
function drawHeader(){
  const c=CHATS.get(activeChat);
  if(!c) return;
  const ico=document.getElementById('chatIco');
  const who=chatPrefs(c.id).color?'':chatFace(c);
  ico.innerHTML=chatPicture(c,who)+escapeHtml(c.icon);
  if(who) ico.dataset.face=who; else delete ico.dataset.face;
  ico.style.cssText=avatarStyle(chatPrefs(c.id).color||c.grad);
  ico.className='chat-hd-ico'+crestShape(c);
  document.getElementById('chatName').textContent=chatTitle(c);
  let meta=c.meta;
  if(c.kind==='dm'){
    const p=chatPerson(dmOther(c));
    meta=onlineIds.has(p.id)?'Online now':(net.state==='on'&&!c.joined?'Has not joined the messenger yet':(p.role||p.id));
  }
  if(c.kind==='group'){ const n=Object.keys(c.reads).length; meta=n+(n===1?' member':' members'); }
  const typing=typingLabel(c), box=document.getElementById('chatMeta');
  box.textContent=typing||meta;
  box.classList.toggle('live',!!typing||meta==='Online now');
}
/* Links are the one bit of formatting. Everything, links included, is escaped piece by piece. */
function messageHtml(text){
  let out='', at=0;
  String(text||'').replace(/https?:\/\/[^\s<>"']+/g,function(url,i){
    const clean=url.replace(/[.,!?;:)\]]+$/,'');
    out+=escapeHtml(text.slice(at,i))+'<a href="'+escapeHtml(clean)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(clean)+'</a>';
    at=i+clean.length;
    return url;
  });
  return out+escapeHtml(String(text||'').slice(at));
}
function avatarHtml(p){ return '<div class="msg-av"'+faceAttr(p.id)+' style="'+escapeHtml(avatarStyle(p.grad))+'">'+facePhoto(p.id)+escapeHtml(p.init)+'</div>'; }
function isPhoto(f){ return PHOTO_TYPES.indexOf(f.type)!==-1; }
function sizeLabel(n){ return n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB'; }
/* Pictures get their final size at once, so the thread does not jump when they load. */
function fileHtml(f){
  if(!isPhoto(f)) return '<button class="msg-file" data-act="file"><span>📎</span><span><b>'+escapeHtml(f.name)+'</b>'+escapeHtml(sizeLabel(Number(f.size)))+'</span></button>';
  const w=Number(f.w)||240, h=Number(f.h)||180, k=Math.min(1,240/w,280/h);
  return '<button class="msg-img" data-act="file" style="width:'+Math.max(60,Math.round(w*k))+'px;height:'+Math.max(40,Math.round(h*k))+'px"><img data-file="'+escapeHtml(f.id||'')+'" alt="'+escapeHtml(f.name)+'"></button>';
}
/* at a desk, what a colleague has read says nothing about the student */
function isRead(c,m){
  return Object.keys(c.reads).some(function(u){ return !isMe(u)&&c.reads[u]>=m.seq&&(!DESK||u===c.id.split(':')[2]); });
}
/* One message. first and last are its place in a run by the same person: the picture and the name
   go above the first, the time below the last. A 1:1 needs neither picture nor name. */
function rowHtml(o){
  const side=!o.me&&!o.solo;
  return '<div class="msg'+(o.me?' me':'')+(o.first?' first':'')+(o.last?' last':'')+(o.cls||'')+'"'+(o.attr||'')+'>'+
    (side?(o.first?avatarHtml(o.person):'<div class="msg-av none"></div>'):'')+
    '<div class="msg-col">'+(side&&o.first?'<div class="msg-sender">'+escapeHtml(o.person.name)+'</div>':'')+
    '<div class="msg-line"><div class="msg-bubble'+(o.bubble||'')+'">'+o.body+(o.extra?'<div class="msg-res">'+o.extra+'</div>':'')+'</div>'+(o.tools||'')+'</div>'+
    (o.foot?'<div class="msg-t">'+o.foot+'</div>':'')+'</div></div>';
}
function seedHtml(c){
  if(c.kind==='club'){
    const d=clubsData[c.id.slice(5)];
    if(!d||!d.posts.length) return '';
    return '<div class="date-sep">Recent</div>'+d.posts.map(function(p){
      return rowHtml({first:true,last:true,person:{name:p.name,init:p.init,grad:p.grad},body:messageHtml(p.text),foot:escapeHtml(p.time)});
    }).join('');
  }
  const data=chatMessages[c.seedKey];
  if(!data||!data.messages.length) return '';
  const list=data.messages, unreadAt=c.showSeedDivider?Math.max(0,list.length-c.showSeedDivider):-1;
  /* does message i carry on from the one before it? */
  function goesOn(i){ const a=list[i-1], b=list[i]; return !!(a&&b)&&i!==unreadAt&&!!a.me===!!b.me&&(b.me||a.sender===b.sender); }
  return '<div class="date-sep">'+escapeHtml(data.date)+'</div>'+list.map(function(m,i){
    return (i===unreadAt?'<div class="unread-sep"><span>New messages</span></div>':'')+
      rowHtml({me:m.me,solo:c.kind==='dm',first:!goesOn(i),last:!goesOn(i+1),
        person:m.me?chatPerson(MY_ID):{name:m.sender,init:m.init,grad:m.grad},body:messageHtml(m.text),foot:goesOn(i+1)?'':escapeHtml(m.time)});
  }).join('');
}
function quoteHtml(q){
  return '<button class="msg-quote" data-act="jump" data-seq="'+Number(q.seq)+'"><b>'+escapeHtml(isMe(q.from)?'You':chatPerson(q.from).name)+'</b><span>'+escapeHtml(q.text||'Message not available')+'</span></button>';
}
function reactionsHtml(m){
  const re=m.re||{};
  return Object.keys(re).map(function(e){
    const mine=re[e].some(isMe);
    return '<button class="msg-re'+(mine?' mine':'')+'" data-act="react" data-seq="'+Number(m.seq)+'" data-emoji="'+escapeHtml(e)+'" aria-pressed="'+mine+'" title="'+escapeHtml(re[e].map(firstName).join(', '))+'">'+escapeHtml(e)+' '+re[e].length+'</button>';
  }).join('');
}
function contentHtml(m){
  const text=messageHtml(m.text);
  return (m.file?fileHtml(m.file):'')+(m.file&&text?'<span class="msg-cap">'+text+'</span>':text);
}
/* a photo with no words carries its time on the picture; one to three emoji alone are drawn large */
function bubbleClass(m){
  if(m.file) return isPhoto(m.file)?(m.text?' photo':' photo bare'):'';
  return !m.reply&&/^(?:\p{Extended_Pictographic}[\p{Emoji_Modifier}\uFE0F]*\s*){1,3}$/u.test(m.text||'')?' big':'';
}
function liveHtml(c){
  const solo=c.kind==='dm', list=c.msgs;
  const newAt=c.divider?list.findIndex(function(m){return m.seq>c.divider&&!isMe(m.from);}):-1;
  function goesOn(i){ const a=list[i-1], b=list[i]; return !!(a&&b)&&i!==newAt&&a.from===b.from&&b.at-a.at<6e5&&dayLabel(a.at)===dayLabel(b.at); }
  /* "Read" stands once, under the last of your messages that was read; "Sent" under your latest */
  let lastMine=-1, lastRead=-1;
  list.forEach(function(m,i){ if(isMe(m.from)&&!m.deleted){ lastMine=i; if(isRead(c,m)) lastRead=i; } });
  let html='';
  list.forEach(function(m,i){
    const me=isMe(m.from), day=dayLabel(m.at);
    if(!i||dayLabel(list[i-1].at)!==day) html+='<div class="date-sep">'+day+'</div>';
    if(i===newAt) html+='<div class="unread-sep"><span>New messages</span></div>';
    const state=i===lastRead?'Read':(i===lastMine?'Sent':''), last=!goesOn(i+1);
    const row={me:me,solo:solo,first:!goesOn(i),last:last,person:chatPerson(m.from),attr:' data-seq="'+Number(m.seq)+'"',foot:last||state?clock(m.at)+(state?' · '+state:''):''};
    if(m.deleted){ row.body='Message deleted'; row.bubble=' gone'; }
    else {
      row.body=(m.reply?quoteHtml(m.reply):'')+contentHtml(m)+(m.edited?'<span class="msg-ed">edited</span>':'');
      row.bubble=bubbleClass(m);
      row.extra=reactionsHtml(m);
      row.tools='<button class="msg-more" data-act="menu" data-seq="'+Number(m.seq)+'" aria-label="Message actions">⋯</button>';
    }
    html+=rowHtml(row);
  });
  c.pending.forEach(function(p){
    html+=rowHtml({me:true,solo:solo,first:true,last:true,person:chatPerson(MY_ID),cls:p.failed?' failed':' waiting',attr:' data-cid="'+escapeHtml(p.cid)+'"',bubble:bubbleClass(p),
      body:contentHtml(p),foot:!p.failed?(p.busy?'Sending the file…':'Waiting to send…')
        :'<span class="msg-fail">'+escapeHtml(p.failed)+' <button class="msg-link" data-act="retry" data-cid="'+escapeHtml(p.cid)+'">Try again</button> <button class="msg-link" data-act="discard" data-cid="'+escapeHtml(p.cid)+'">Remove</button></span>'});
  });
  if(c.kind==='support'&&c.msgs.length&&isLocal()&&!DESK) html+='<div class="date-sep">Demo mode: the desk sees this only in this same browser.</div>';
  return html;
}
function threadHtml(c){
  /* the example messages belong above the very first real one */
  const top=c.more?'<div class="date-sep"><button class="msg-link" data-act="older">Load older messages</button></div>':seedHtml(c);
  const live=!c.loaded&&!c.msgs.length&&c.last&&!isLocal()?'<div class="date-sep">Loading messages…</div>':liveHtml(c);
  return (top+live)||(c.kind==='club'?'<div class="chat-none">No posts yet</div>':'')||'<div class="chat-none"><span>👋</span><b>No messages yet</b>Say hello to start the conversation</div>';
}
function drawThread(toEnd){
  const c=CHATS.get(activeChat), el=document.getElementById('chatMsgs');
  if(!c||!el) return;
  const nearEnd=chatAtEnd;
  const top=el.scrollTop;
  if(paint(el,threadHtml(c)+'<div id="chatTyping"></div>')) loadPhotos(el,c);
  drawTyping();
  if(!el.clientHeight){ el.due=el.due||(toEnd?'open':nearEnd&&'end'); return; }   /* its page is not showing: see showThreads() */
  el.scrollTop=toEnd||nearEnd?el.scrollHeight:top;
  if(toEnd) toUnread(el);
  threadScrolled();
}
function toUnread(el){ const sep=el.querySelector('.unread-sep'); if(sep) el.scrollTop=Math.max(0,sep.offsetTop-60); }
/* A thread drawn while its page was hidden could not be scrolled. It is, when the page appears. */
function showThreads(){
  ['chatMsgs'].concat(DESK?[]:SUPPORT_WINDOWS.map(function(w){return w[1];})).forEach(function(id){
    const el=document.getElementById(id);
    if(!el||!el.due||!el.clientHeight) return;
    el.scrollTop=el.scrollHeight;
    if(el.due==='open') toUnread(el);
    el.due='';
    if(id==='chatMsgs') threadScrolled();
  });
}
/* Remembers the message at the top of the view. The answer puts it back there after a redraw. */
function threadSpot(el){
  const top=el.getBoundingClientRect().top;
  const row=Array.from(el.querySelectorAll('.msg[data-seq]')).find(function(r){return r.getBoundingClientRect().bottom>top;});
  if(!row) return null;
  const seq=row.dataset.seq, at=row.getBoundingClientRect().top;
  return function(){
    const now=el.querySelector('.msg[data-seq="'+seq+'"]');
    if(now) el.scrollTop+=now.getBoundingClientRect().top-at;
  };
}
/* ── where the reader is in the thread ── */
let chatAtEnd=true, chatBelow=0;     /* chatBelow: messages that came while reading further up */
function threadScrolled(){
  const el=document.getElementById('chatMsgs'), c=CHATS.get(activeChat), left=el.scrollHeight-el.scrollTop-el.clientHeight;
  if(!el.clientHeight) return;
  chatAtEnd=left<80;
  if(chatAtEnd) chatBelow=0;
  document.getElementById('chatDown').classList.toggle('show',left>240||chatBelow>0);
  document.getElementById('chatDownN').textContent=chatBelow||'';
  if(c&&c.loaded&&c.more&&!c.asked&&el.scrollTop<60&&left>0) loadHistory(c,true);
}
function chatToEnd(){ const el=document.getElementById('chatMsgs'); el.scrollTo({top:el.scrollHeight,behavior:'smooth'}); }
function drawTyping(){
  const box=document.getElementById('chatTyping'), c=CHATS.get(activeChat);
  if(!box||!c) return;
  const who=typersIn(c), el=document.getElementById('chatMsgs');
  box.innerHTML=who.length?'<div class="msg first typing">'+(c.kind==='dm'?'':avatarHtml(chatPerson(who[0])))+
    '<div class="msg-col"><div class="msg-bubble typing-bubble" aria-label="Typing"><i></i><i></i><i></i></div></div></div>':'';
  if(chatAtEnd) el.scrollTop=el.scrollHeight;
  drawHeader();
}
/* Redraws from state. The input keeps its text because it is never rebuilt. */
function redraw(){
  if(!net.started) return;
  renderNetBar();
  if(!CHATS.get(activeChat)&&CHATS.size){ selectChat(orderedChats()[0].id,true); return; }   /* a desk's first question */
  drawHeader(); drawThread(false); drawComposer(); drawSupport();
  const c=CHATS.get(activeChat);
  if(c) loadHistory(c);
  if(!DESK) SUPPORT_WINDOWS.forEach(function(w){ loadHistory(findChat(w[0])); });
  markActiveChatRead();
  drawChatList();
}
function renderNetBar(){
  const bar=document.getElementById('chatNet');
  if(!bar) return;
  const say={local:'Demo mode: messages stay in this browser.',connecting:'Connecting…',offline:'No connection. Trying again…'}[net.state];
  bar.innerHTML=say||''; bar.style.display=say?'':'none';
}
function drawComposer(){
  const c=CHATS.get(activeChat), box=document.getElementById('chatInput');
  if(!c) return;
  const blocked=c.kind==='dm'&&BLOCKED.has(dmOther(c));
  const closed=c.kind==='club'?'Only the club posts here.':(blocked?'blocked':'');
  document.getElementById('chatComposer').style.display=closed?'none':'';
  const note=document.getElementById('chatClosed');
  note.style.display=closed?'':'none';
  note.innerHTML=closed==='blocked'?'You blocked this person. <button class="msg-link" onclick="setBlocked(false)">Unblock</button>':escapeHtml(closed);
  const ctx=document.getElementById('chatContext'), on=c.edit||c.reply;
  ctx.style.display=on||c.attach?'':'none';
  ctx.innerHTML=(on?'<div class="chat-ctx-row"><div><b>'+(c.edit?'Editing your message':'Replying to '+escapeHtml(isMe(on.from)?'yourself':chatPerson(on.from).name))+'</b><span>'+escapeHtml(messageLine(on))+'</span></div>'+
      '<button class="msg-link" onclick="clearChatContext()">Cancel</button></div>':'')+
    (c.attach?'<div class="chat-ctx-row"><div><b>'+(isPhoto(c.attach)?'📷 ':'📎 ')+escapeHtml(c.attach.name)+'</b><span>'+escapeHtml(sizeLabel(c.attach.size))+'</span></div>'+
      '<button class="msg-link" onclick="clearAttachment()">Remove</button></div>':'');
  growChatInput();
}
function growChatInput(){
  const box=document.getElementById('chatInput'), c=CHATS.get(activeChat);
  document.getElementById('chatSend').classList.toggle('ready',!!(box.value.trim()||(c&&c.attach&&!c.edit)));
  box.style.height='auto';
  if(box.scrollHeight) box.style.height=Math.min(box.scrollHeight+3,140)+'px';
}
/* What was being written before an edit comes back after it. */
function startEdit(c,m){
  const box=document.getElementById('chatInput');
  if(!c.edit) c.kept=box.value;
  c.edit=m; c.reply=c.attach=null;
  box.value=m.text;
  drawComposer(); box.focus();
}
function endEdit(c){
  if(!c.edit) return;
  c.edit=null;
  if(activeChat===c.id) document.getElementById('chatInput').value=c.kept;
  else c.draft=c.kept;
}
function clearChatContext(){
  const c=CHATS.get(activeChat);
  endEdit(c);
  c.reply=null;
  drawComposer();
}

/* ════════ on a phone ════════
   The open chat covers the whole screen, as in any messaging app. It is a step in the browser's history,
   so the phone's own Back button or gesture returns to the list instead of leaving Messages. */
function onPhone(){ return matchMedia('(max-width:768px),(max-height:500px) and (pointer:coarse)').matches; }   /* as in app.css */
function chatPane(){ return document.querySelector('.groups-layout'); }
function openMobileChat(){
  const on=chatPane().classList.contains('chat-open');
  chatPane().classList.add('chat-open');
  if(onPhone()&&!on) history.pushState({chat:true},'',location.href);
}
function closeMobileChat(){
  if(history.state&&history.state.chat&&chatPane().classList.contains('chat-open')) history.back();   /* popstate below closes it */
  else chatPane().classList.remove('chat-open');
  document.getElementById('chatInput').blur();
}
/* The keyboard covers part of the page without making it smaller; visualViewport knows what is left. */
function fitPhoneChat(){
  const v=window.visualViewport, st=document.documentElement.style;
  if(!v||v.scale>1.01) return;
  st.setProperty('--chat-h',v.height+'px'); st.setProperty('--chat-top',v.offsetTop+'px');
  if(chatAtEnd){ const el=document.getElementById('chatMsgs'); el.scrollTop=el.scrollHeight; }
}
/* Back first closes a photo or window that is open over the chat. Added as this file loads, so that it
   runs before the portal's own handler, which would close both. */
window.addEventListener('popstate',function(e){
  if(!net.started||!onPhone()||!chatPane().classList.contains('chat-open')||!document.getElementById('modalOverlay').classList.contains('open')) return;
  if(history.state&&history.state.chat) return;
  e.stopImmediatePropagation();
  closeModal();
  history.pushState({chat:true},'',location.href);
});
function initPhoneChat(){
  if(history.state&&history.state.chat) history.replaceState(null,'',location.href);   /* a reload opens on the list */
  window.addEventListener('popstate',function(){
    closePop();
    chatPane().classList.toggle('chat-open',!!(history.state&&history.state.chat));
    drawChatList();
    markActiveChatRead();
  });
  if(window.visualViewport){
    visualViewport.addEventListener('resize',fitPhoneChat);
    visualViewport.addEventListener('scroll',fitPhoneChat);
    fitPhoneChat();
  }
}
/* Touch: hold a message for its actions, pull it to the left to answer it. */
function initThreadTouch(){
  const el=document.getElementById('chatMsgs');
  let row=null, x=0, y=0, dx=0, hold=null, held=false;
  function messageAt(t){ const m=t.closest('.msg[data-seq]'), c=CHATS.get(activeChat); return m&&c?{row:m,c:c,m:messageOfRow(c,m)}:null; }
  function openAt(t){ const at=messageAt(t); if(at&&at.m&&!at.m.deleted){ messageMenu(at.c,at.m,at.row.querySelector('.msg-bubble'),true); return true; } return false; }
  function rest(){ clearTimeout(hold); if(row){ row.style.transform=''; row.classList.remove('pulled'); } row=null; dx=0; }
  el.addEventListener('touchstart',function(e){
    rest(); held=false;
    if(e.touches.length!==1) return;
    x=e.touches[0].clientX; y=e.touches[0].clientY;
    const target=e.target;
    row=target.closest('.msg[data-seq]');
    if(row) hold=setTimeout(function(){ held=openAt(target); if(held&&navigator.vibrate) navigator.vibrate(12); rest(); },450);
  },{passive:true});
  el.addEventListener('touchmove',function(e){
    if(!row) return;
    dx=e.touches[0].clientX-x;
    const dy=Math.abs(e.touches[0].clientY-y);
    if(Math.abs(dx)>10||dy>10) clearTimeout(hold);
    if(dy>30&&dy>-dx){ rest(); return; }
    if(dx<-12&&-dx>dy){ row.style.transform='translateX('+Math.max(-72,dx)+'px)'; row.classList.toggle('pulled',dx<-52); }
  },{passive:true});
  el.addEventListener('touchend',function(e){
    const at=row&&dx<-52?messageAt(row):null;
    rest();
    if(held) e.preventDefault();                       /* the press opened the menu; it is not also a tap */
    if(at&&at.m&&!at.m.deleted&&document.getElementById('chatComposer').style.display!=='none') replyTo(at.c,at.m);
  });
  el.addEventListener('touchcancel',rest);
  el.addEventListener('contextmenu',function(e){
    if(document.getElementById('chatPop')&&held){ e.preventDefault(); return; }
    if(e.target.closest('a')||String(getSelection())) return;      /* the browser's own menu is the useful one */
    if(openAt(e.target)) e.preventDefault();
  });
}

/* ════════ writing ════════ */

function newCid(){ return Array.from(crypto.getRandomValues(new Uint8Array(12)),function(b){return b.toString(16).padStart(2,'0');}).join(''); }
async function sendPending(c,p){
  p.failed=null;
  if(p.busy) return;                       /* its file is still on the way */
  if(p.file&&!p.fileId){
    if(!isLocal()&&net.state!=='on') return;
    p.busy=true; redraw();
    try{ p.fileId=await storeFile(c.id,p.file); }
    catch(e){ if(e.refused||isLocal()) p.failed=e.message||'The file could not be saved.'; }
    p.busy=false;
    if(!p.fileId){
      /* the connection dropped: the next hello tries again; if it is still up, say so */
      if(!p.failed&&net.state==='on') p.failed='The file could not be sent.';
      redraw(); return;
    }
  }
  const op={t:'send',conv:c.id,cid:p.cid,text:p.text,reply:p.reply||undefined};
  if(p.file) op.file=isLocal()?fileMeta(p.file,p.fileId):p.fileId;
  chatSend(op);
}
function sendTo(c,text,reply,file){
  const p={cid:newCid(),text:text,reply:reply?reply.seq:null,file:file||null};
  c.pending.push(p);
  sendPending(c,p);
}
function tooLong(text){
  if(text.length<=CHAT_MAX) return false;
  chatWarn('That message is too long. The limit is '+CHAT_MAX+' characters.');
  return true;
}
function sendMsg(){
  const c=CHATS.get(activeChat), box=document.getElementById('chatInput');
  const text=box.value.trim();
  if(!c||(!text&&(!c.attach||c.edit))||tooLong(text)) return;
  if(c.edit){
    if(!chatSend({t:'edit',conv:c.id,seq:c.edit.seq,text:text})){
      chatWarn('No connection, so the edit was not saved.');
      return;
    }
    endEdit(c);
  } else {
    const reply=c.reply, file=c.attach;
    c.reply=c.attach=null;
    sendTo(c,text,reply,file);
    box.value='';
  }
  c.divider=0; c.showSeedDivider=0;
  typingSent=0;
  drawComposer(); drawThread(true); drawChatList();
  box.focus();
}

/* ── photos and files ── */
function fileMeta(f,id){ return {id:id,name:f.name,type:f.type,size:f.size,w:f.w,h:f.h}; }
/* Photos are made smaller, which also leaves behind the place and device a camera writes into them. */
async function shrinkPhoto(file){
  const img=await createImageBitmap(file);
  const k=Math.min(1,1600/Math.max(img.width,img.height));
  const cv=document.createElement('canvas');
  cv.width=Math.max(1,Math.round(img.width*k)); cv.height=Math.max(1,Math.round(img.height*k));
  const g=cv.getContext('2d');
  g.fillStyle='#fff'; g.fillRect(0,0,cv.width,cv.height);   /* a jpeg has no transparency */
  g.drawImage(img,0,0,cv.width,cv.height);
  const blob=await new Promise(function(done){ cv.toBlob(done,'image/jpeg',0.85); });
  return {name:file.name.replace(/\.[^.]*$/,'')+'.jpg',type:'image/jpeg',size:blob.size,w:cv.width,h:cv.height,blob:blob};
}
async function attachFile(file){
  const c=CHATS.get(activeChat);
  if(!file||!c||c.edit) return;
  let f=null;
  if(/^image\//.test(file.type)&&file.type!=='image/gif') try{ f=await shrinkPhoto(file); }catch(e){ /* not a picture this browser can open: send it as a file */ }
  if(!f) f={name:file.name,type:file.type||'application/octet-stream',size:file.size,blob:file};
  if(!f.size||f.size>MAX_FILE){
    chatWarn(f.size?'A file can be up to 5 MB.':'That file is empty.');
    return;
  }
  c.attach=f;
  if(activeChat===c.id){ drawComposer(); document.getElementById('chatInput').focus(); }
}
function clearAttachment(){ CHATS.get(activeChat).attach=null; drawComposer(); }
function chatPaste(e){
  const file=e.clipboardData&&e.clipboardData.files[0];
  /* Word and Excel put a picture of the text beside the text itself */
  if(file&&!e.clipboardData.getData('text/plain')){ e.preventDefault(); attachFile(file); }
}
/* Demo mode keeps files in IndexedDB, because localStorage is far too small for them. */
function localFile(how,id,blob){
  return new Promise(function(done,fail){
    const open=indexedDB.open('bmuFiles',1);
    open.onupgradeneeded=function(){ open.result.createObjectStore('files'); };
    open.onerror=function(){ fail(open.error); };
    open.onsuccess=function(){
      const db=open.result, tx=db.transaction('files',how==='get'?'readonly':'readwrite'), st=tx.objectStore('files');
      const q=how==='get'?st.get(id):(how==='put'?st.put(blob,id):st.delete(id));
      tx.oncomplete=function(){ db.close(); done(q.result); };
      tx.onerror=tx.onabort=function(){ db.close(); fail(tx.error); };
    };
  });
}
async function storeFile(conv,f){
  if(isLocal()){ const id=newCid(); await localFile('put',id,f.blob); return id; }
  const q=new URLSearchParams({conv:conv,name:f.name,type:f.type,w:f.w||'',h:f.h||''});
  const res=await fetch(net.url+'/api/file?'+q,{method:'POST',headers:{Authorization:'Bearer '+await provenToken(net.token)},body:f.blob});
  const d=await res.json();
  if(!d.id) throw Object.assign(new Error(d.error||'The file could not be sent.'),{refused:true});
  return d.id;
}
const fileUrls=new Map();        /* file id -> promise of a blob: address */
function fileUrl(f){
  if(f.blob) return Promise.resolve(f.url=f.url||URL.createObjectURL(f.blob));
  if(!fileUrls.has(f.id)){
    const job=(async function(){
      let data;
      if(isLocal()) data=await localFile('get',f.id);
      else {
        const res=await fetch(net.url+'/api/file/'+encodeURIComponent(f.id),{headers:{Authorization:'Bearer '+await provenToken(net.token)}});
        if(res.ok) data=await res.arrayBuffer();
      }
      if(!data) throw new Error('missing');
      /* the type is ours, not the sender's: a page or an svg must never open as one */
      return URL.createObjectURL(new Blob([data],{type:isPhoto(f)?f.type:'application/octet-stream'}));
    })();
    fileUrls.set(f.id,job);
    job.catch(function(){ fileUrls.delete(f.id); });
  }
  return fileUrls.get(f.id);
}
function messageOfRow(c,row){
  if(row.dataset.cid) return c.pending.find(function(p){return p.cid===row.dataset.cid;});
  return c.msgs.find(function(m){return m.seq===Number(row.dataset.seq);});
}
function loadPhotos(box,c){
  box.querySelectorAll('.msg-img img').forEach(function(img){
    const m=img.getAttribute('src')?null:messageOfRow(c,img.closest('.msg'));
    if(m&&m.file) fileUrl(m.file).then(function(u){ img.src=u; }).catch(function(){ img.alt='Photo not available: '+m.file.name; });
  });
}
async function openFile(f){
  let url;
  try{ url=await fileUrl(f); }
  catch(e){ chatWarn('That file is not available right now.'); return; }
  const a=document.createElement('a');
  a.href=url; a.download=f.name;
  if(!isPhoto(f)){ a.click(); return; }
  a.className='msg-link'; a.textContent='Save photo';
  openModal(f.name,'<img class="chat-photo" alt="">');
  const body=document.getElementById('modalBody');
  body.firstChild.src=url;
  body.appendChild(a);
}

let typingSent=0;
function chatInputChanged(){
  growChatInput();
  const c=CHATS.get(activeChat);
  if(c&&!isLocal()&&!c.edit&&Date.now()-typingSent>3000&&document.getElementById('chatInput').value.trim()){
    typingSent=Date.now();
    chatSend({t:'typing',conv:c.id});
  }
}
function chatInputKey(e){
  /* isComposing: Enter that only accepts a word from an input method is not "send" */
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&!matchMedia('(pointer:coarse)').matches){   /* on a phone Enter is a new line */ e.preventDefault(); sendMsg(); }
  const c=CHATS.get(activeChat);
  if(e.key==='Escape'&&c&&(c.edit||c.reply)){ e.stopPropagation(); clearChatContext(); }
}
/* The HelpDesk and Career pages show the student's two support chats in their own windows. */
const SUPPORT_WINDOWS=[['helpdesk','hdMsgs','hdInput'],['careeradvisor','cdcMsgs','cdcInput']];
function drawSupport(){
  if(DESK) return;
  SUPPORT_WINDOWS.forEach(function(w){
    const el=document.getElementById(w[1]), c=findChat(w[0]);
    if(!el||!c) return;
    const atEnd=!el.painted||el.scrollHeight-el.scrollTop-el.clientHeight<80, spot=atEnd?null:threadSpot(el);
    if(!paint(el,threadHtml(c))) return;
    loadPhotos(el,c);
    el.onclick=function(e){ threadAct(e,c,el); };
    if(!el.clientHeight) el.due='end';
    else if(spot) spot(); else el.scrollTop=el.scrollHeight;
  });
}
function sendSupport(key){
  const box=document.getElementById(SUPPORT_WINDOWS.find(function(w){return w[0]===key;})[2]);
  const text=box.value.trim();
  if(!text||tooLong(text)) return;
  sendTo(findChat(key),text);
  box.value='';
  const el=document.getElementById(SUPPORT_WINDOWS.find(function(w){return w[0]===key;})[1]);
  el.scrollTop=el.scrollHeight;
  redraw();
}
function sendHelpDeskMsg(){ sendSupport('helpdesk'); }
function sendCDCMsg(){ sendSupport('careeradvisor'); }

/* ── acting on a message ── */
function openPop(anchor,html,onClick){
  closePop();
  const pop=document.createElement('div');
  pop.className='chat-pop'; pop.id='chatPop'; pop.innerHTML=html;
  document.body.appendChild(pop);
  if(onPhone()&&matchMedia('(pointer:coarse)').matches){      /* a sheet at the bottom, within reach of the thumb */
    document.activeElement.blur();
    pop.classList.add('sheet');
  } else {
  const a=anchor.getBoundingClientRect(), w=pop.offsetWidth, h=pop.offsetHeight;
  pop.style.left=Math.max(8,Math.min(a.left,document.documentElement.clientWidth-w-8))+'px';
  pop.style.top=(a.top-h-6>8?a.top-h-6:Math.min(a.bottom+6,innerHeight-h-8))+'px';
  }
  pop.onclick=function(e){ const b=e.target.closest('button'); if(b){ closePop(); onClick(b); } };
  const first=pop.querySelector('button'); if(first) first.focus();
}
function closePop(){
  const p=document.getElementById('chatPop');
  if(!p) return;
  p.removeAttribute('id');
  if(!p.classList.contains('chat-lift')||matchMedia('(prefers-reduced-motion:reduce)').matches){ p.remove(); return; }
  p.classList.add('down');                 /* the message settles back; the chat is usable at once */
  setTimeout(function(){ p.remove(); },170);
}
document.addEventListener('pointerdown',function(e){ if(!e.target.closest('#chatPop')) closePop(); });
document.addEventListener('keydown',function(e){ if(e.key==='Escape') closePop(); });

function insertChatEmoji(btn){
  openPop(btn,'<div class="chat-pop-emoji">'+COMPOSER_EMOJI.map(function(e){return '<button data-e="'+e+'">'+e+'</button>';}).join('')+'</div>',function(b){
    const box=document.getElementById('chatInput');
    box.setRangeText(b.dataset.e,box.selectionStart,box.selectionEnd,'end');
    box.focus();
    chatInputChanged();
  });
}
function replyTo(c,m){
  const box=document.getElementById('chatInput');
  c.reply=m;
  endEdit(c);
  drawComposer(); box.focus();
}
/* everything about the open chat, behind one button */
function openChatMenu(btn){
  const c=CHATS.get(activeChat);
  if(!c) return;
  const muted=chatPrefs(c.id).muted;
  openPop(btn,'<button data-do="info">'+(c.kind==='dm'?'About this chat':'People')+'</button>'+(c.kind==='club'?'':'<button data-do="find">Search messages</button>')+
    '<button data-do="mute">'+(muted?'Unmute':'Mute')+'</button><button data-do="look">Nickname and colour</button>',function(b){
    switch(b.dataset.do){
      case 'info': showChatParticipants(); break;
      case 'find': focusChatSearch(); break;
      case 'mute': muteChat(c.id,!muted); redraw(); break;
      case 'look': openChatCustomize();
    }
  });
}
function openNewMenu(btn){
  openPop(btn,'<button data-do="chat">New message</button><button data-do="group">New group</button>',function(b){
    if(b.dataset.do==='chat') openAddChatModal(); else createNewGroup();
  });
}
function act(c,op){
  if(!chatSend(op)) chatWarn('No connection. Please try again in a moment.');
}
const ACTION_ICONS={
  reply:'<path d="M9 14L4 9l5-5"/><path d="M4 9h9a7 7 0 017 7v4"/>',
  copy:'<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4z"/>',
  del:'<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>'
};
function messageMenu(c,m,anchor,held){
  const mine=isMe(m.from);
  function item(what,label,cls){ return '<button data-do="'+what+'"'+(cls?' class="'+cls+'"':'')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+ACTION_ICONS[what]+'</svg>'+label+'</button>'; }
  const faces='<div class="chat-pop-emoji">'+QUICK_REACTIONS.map(function(e){return '<button data-do="react" data-e="'+e+'"'+(((m.re||{})[e]||[]).some(isMe)?' class="on"':'')+'>'+e+'</button>';}).join('')+'</div>';
  const actions=item('reply','Reply')+(m.text?item('copy','Copy text'):'')+
    (mine?(m.text?item('edit','Edit'):'')+item('del','Delete for everyone','danger'):'')+
    '<div class="chat-pop-when">'+dayLabel(m.at)+' '+clock(m.at)+(mine?(isRead(c,m)?' · Read':' · Sent'):'')+'</div>';
  function done(b){
    switch(b.dataset.do){
      case 'react': toggleReaction(c,m,b.dataset.e); break;
      case 'reply': replyTo(c,m); break;
      case 'copy': if(navigator.clipboard) navigator.clipboard.writeText(m.text).catch(function(){}); break;
      case 'edit': startEdit(c,m); break;
      case 'del': confirmChat('Delete this message for everyone?','Delete',function(){ act(c,{t:'del',conv:c.id,seq:m.seq}); });
    }
  }
  if(held&&matchMedia('(pointer:coarse)').matches) liftMessage(anchor,mine,faces,actions,done);
  else openPop(anchor,faces+actions,done);
}
/* A held message rises out of the chat: a copy of it stays clear while the rest fades back, with the
   reactions above it and the actions below. Only transform and opacity move, and nothing is blurred,
   so a slow phone keeps up. The copy goes wherever all three parts fit on the screen. */
function liftMessage(bubble,mine,faces,actions,done){
  closePop();
  document.activeElement.blur();
  const from=bubble.getBoundingClientRect(), H=window.innerHeight, W=document.documentElement.clientWidth;
  const lift=document.createElement('div');
  lift.id='chatPop'; lift.className='chat-lift'+(mine?' me':''); lift.setAttribute('role','dialog'); lift.setAttribute('aria-label','Message actions');
  lift.innerHTML='<div class="lift-veil"></div><div class="lift-faces">'+faces+'</div><div class="lift-msg msg'+(mine?' me':'')+'"></div><div class="lift-acts chat-pop">'+actions+'</div>';
  const copy=bubble.cloneNode(true), msg=lift.children[2], top=lift.children[1], acts=lift.children[3];
  copy.style.width=from.width+'px';
  msg.appendChild(copy);
  document.body.appendChild(lift);
  const gap=10, edge=16, faceH=top.offsetHeight, actH=acts.offsetHeight;
  const h=Math.min(from.height,Math.max(56,H-faceH-actH-2*gap-2*edge));
  const y=Math.max(edge+faceH+gap,Math.min(from.top,H-edge-actH-gap-h));
  function side(el,w){ el.style[mine?'right':'left']=Math.max(8,Math.min(mine?W-from.right:from.left,W-w-8))+'px'; }
  msg.style.cssText='top:'+y+'px;left:'+from.left+'px;height:'+h+'px;--from:'+(from.top-y)+'px';
  msg.classList.toggle('cut',h<from.height);
  top.style.top=(y-gap-faceH)+'px'; side(top,top.offsetWidth);
  acts.style.top=(y+h+gap)+'px'; side(acts,acts.offsetWidth);
  lift.onclick=function(e){
    const b=e.target.closest('[data-do]');
    closePop();
    if(b) done(b);
  };
  lift.classList.add('up');
}
function toggleReaction(c,m,emoji){
  const mine=((m.re||{})[emoji]||[]).some(isMe);
  act(c,{t:'react',conv:c.id,seq:m.seq,emoji:emoji,on:!mine});
}
function threadClick(e){ const c=CHATS.get(activeChat); if(c) threadAct(e,c,document.getElementById('chatMsgs')); }
/* box: the Messages page, or the HelpDesk or Career window */
function threadAct(e,c,box){
  const b=e.target.closest('[data-act]');
  if(!b) return;
  const seq=Number(b.dataset.seq), m=c.msgs.find(function(x){return x.seq===seq;});
  const p=c.pending.find(function(x){return x.cid===b.dataset.cid;});
  switch(b.dataset.act){
    case 'menu': if(m) messageMenu(c,m,b); break;
    case 'react': if(m) toggleReaction(c,m,b.dataset.emoji); break;
    case 'jump': jumpTo(seq,c,box); break;
    case 'file': { const x=messageOfRow(c,b.closest('.msg')); if(x) openFile(x.file); break; }
    case 'older': loadHistory(c,true); break;
    case 'retry': if(p){ sendPending(c,p); redraw(); } break;
    case 'discard': c.pending=c.pending.filter(function(x){return x!==p;}); redraw();
  }
}
function jumpTo(seq,c,box){
  c=c||CHATS.get(activeChat);
  const el=(box||document.getElementById('chatMsgs')).querySelector('.msg[data-seq="'+Number(seq)+'"]');
  if(!el&&c.more&&c.msgs[0]&&c.msgs[0].seq>seq){ c.jump=seq; loadHistory(c,true); return; }
  c.jump=0;
  if(!el) return;
  el.scrollIntoView({block:'center'});
  el.classList.add('flash');
  setTimeout(function(){ el.classList.remove('flash'); },1600);
}

/* ════════ windows ════════ */

function confirmChat(question,label,fn){
  openModal('Are you sure?','<div class="pg-sub" style="margin:0 0 var(--sp-2)">'+escapeHtml(question)+'</div>'+
    '<div style="display:flex;gap:var(--sp-1)"><button class="pg-action" id="chatYes">'+escapeHtml(label)+'</button><button class="msg-link" onclick="closeModal()">Cancel</button></div>');
  document.getElementById('chatYes').onclick=function(){ closeModal(); fn(); };
}
function focusChatSearch(){
  const c=CHATS.get(activeChat);
  if(!c||c.kind==='club') return;
  openModal('Search in '+chatTitle(c),'<input class="form-input" id="chatFind" type="search" placeholder="Word or phrase" aria-label="Search this chat"><div id="chatFound" style="margin-top:var(--sp-1h)"></div>');
  const box=document.getElementById('chatFind');
  let wait=null;
  box.oninput=function(){
    clearTimeout(wait);
    wait=setTimeout(function(){
      if(!box.value.trim()){ document.getElementById('chatFound').innerHTML=''; return; }
      act(c,{t:'search',conv:c.id,q:box.value});
    },250);
  };
  box.focus();
}
function drawFound(e){
  const out=document.getElementById('chatFound'), box=document.getElementById('chatFind');
  if(!out||!box||box.value!==e.q||e.conv!==activeChat) return;
  out.innerHTML=e.msgs.length?e.msgs.map(function(m){
    return '<div class="on-item on-item-link" role="button" tabindex="0" data-seq="'+Number(m.seq)+'"><div style="min-width:0"><div class="on-name">'+escapeHtml(isMe(m.from)?'You':chatPerson(m.from).name)+
      ' · '+dayLabel(m.at)+' '+clock(m.at)+'</div><div class="on-st">'+escapeHtml(messageLine(m).slice(0,200))+'</div></div></div>';
  }).join(''):'<div class="cv-pv-empty">Nothing found in the messages sent here</div>';
  out.onclick=function(ev){ const r=ev.target.closest('[data-seq]'); if(r){ closeModal(); jumpTo(Number(r.dataset.seq)); } };
}

/* ── starting a chat ── */
function personRow(p,extra){
  return '<div class="on-av"'+faceAttr(p.id)+' style="'+escapeHtml(avatarStyle(p.grad))+'">'+facePhoto(p.id)+escapeHtml(p.init)+'</div><div style="flex:1;min-width:0"><div class="on-name">'+escapeHtml(p.name)+(isMe(p.id)?' (you)':'')+'</div><div class="on-st">'+escapeHtml(extra||p.id)+'</div></div>';
}
function directoryMatches(q){
  q=q.toLowerCase().trim();
  return bmuDirectory.filter(function(e){ return !q||[e.id,e.email,e.name].some(function(v){return String(v||'').toLowerCase().indexOf(q)!==-1;}); });
}
function openAddChatModal(){
  openModal('Add chat','<div class="form-row"><label class="form-label" for="addChatQuery">Name, BMU ID or email</label><input class="form-input" id="addChatQuery" type="text" placeholder="e.g. '+exampleStudentId()+'"></div><div id="addChatResults"></div>');
  const box=document.getElementById('addChatQuery'), out=document.getElementById('addChatResults');
  box.oninput=function(){
    const hits=directoryMatches(box.value);
    out.innerHTML=hits.length?hits.map(function(e){return '<div class="on-item on-item-link" role="button" tabindex="0" data-id="'+escapeHtml(e.id)+'">'+personRow(e,e.id+' · '+(e.email||''))+'</div>';}).join('')
      :'<div class="cv-pv-empty">No student found with that name, BMU ID or email</div>';
  };
  out.onclick=function(ev){ const r=ev.target.closest('[data-id]'); if(r){ closeModal(); openDirectChat(r.dataset.id); } };
  box.oninput(); box.focus();
}
/* Your 1:1 with someone, wherever in the portal it was asked for. */
function openDirectChat(personId){
  if(isMe(personId)){ showPage('profile'); return; }
  if(!personById(personId)) return;
  const c=ensureDm(personId);
  showPage('groups');
  selectChat(c.id);
}
function goToChat(key){
  const p=(DB.people||[]).find(function(x){return x.chat_key===key;});
  if(p){ openDirectChat(p.id); return; }
  showPage('groups');
  const c=findChat(key);
  if(c) selectChat(c.id);
}
function pickPeople(title,label,skip,withName,done){
  const picked={};
  openModal(title,(withName?'<div class="form-row"><label class="form-label" for="grpName">Group name</label><input class="form-input" id="grpName" type="text" maxlength="60" placeholder="e.g. Finance project"></div>':'')+
    '<div class="form-row"><label class="form-label" for="grpFind">People</label><input class="form-input" id="grpFind" type="text" placeholder="Search by name or BMU ID"></div>'+
    '<div id="grpList" class="chat-pick"></div><div class="login-error" id="grpErr"></div><button class="pg-action" id="grpGo">'+label+'</button>');
  const list=document.getElementById('grpList'), find=document.getElementById('grpFind'), err=document.getElementById('grpErr');
  find.oninput=function(){
    list.innerHTML=directoryMatches(find.value).filter(function(e){return skip.indexOf(e.id)===-1;}).map(function(e){
      return '<label class="on-item on-item-link">'+personRow(e)+'<input type="checkbox" value="'+escapeHtml(e.id)+'"'+(picked[e.id]?' checked':'')+'></label>';
    }).join('')||'<div class="cv-pv-empty">Nobody to add</div>';
  };
  list.onchange=function(e){ if(e.target.checked) picked[e.target.value]=true; else delete picked[e.target.value]; };
  document.getElementById('grpGo').onclick=function(){
    const name=withName?document.getElementById('grpName').value.trim():'';
    const ids=Object.keys(picked);
    const problem=withName&&!name?'Give the group a name.':(!ids.length?'Pick at least one person.':null);
    if(problem){ err.textContent=problem; err.classList.add('show'); return; }
    if(!done(name,ids)){ err.textContent='No connection. Please try again in a moment.'; err.classList.add('show'); }
  };
  find.oninput();
  (withName?document.getElementById('grpName'):find).focus();
}
function createNewGroup(){
  pickPeople('New group','Create group',[],true,function(name,ids){ return chatSend({t:'group',title:name,members:ids}); });
}
function openChatPerson(){
  const c=CHATS.get(activeChat);
  if(c&&chatFace(c)) openPerson(chatFace(c)); else showChatParticipants();
}
function showChatParticipants(){
  const c=CHATS.get(activeChat);
  if(!c) return;
  let ids=[];
  if(c.kind==='dm') ids=c.id.split(':').slice(1);
  else if(c.kind==='group'||c.kind==='support') ids=Array.from(new Set([MY_ID].concat(DESK?c.id.split(':')[2]:[],Object.keys(c.reads))));
  else if(c.kind==='room') ids=(DB.conversation_members||[]).filter(function(m){return m.conversation_id===c.id;}).map(function(m){return m.account_id;});
  const open=c.kind==='room'&&(DB.conversations||[]).some(function(x){return x.id===c.id&&x.audience==='everyone';});
  const owner=c.kind==='group'&&isMe(c.owner);
  openModal(chatTitle(c),
    (c.meta?'<div class="pg-sub" style="margin:0 0 var(--sp-1h)">'+escapeHtml(c.meta)+'</div>':'')+
    (open?'<div class="cv-pv-empty">Every student can read and write here.</div>'
      :ids.map(function(id){
        const p=chatPerson(id);
        return '<div class="on-item">'+personRow(p,(id===c.owner&&c.kind==='group'?'Runs the group':(onlineIds.has(id)?'Online now':p.role||id)))+
          (owner&&!isMe(id)?'<button class="msg-link danger" data-do="remove" data-id="'+escapeHtml(id)+'">Remove</button>':'')+'</div>';
      }).join(''))+
    (c.kind==='group'?'<div style="display:flex;flex-wrap:wrap;gap:var(--sp-1);margin-top:var(--sp-2)">'+
      (owner?'<button class="pg-action" data-do="add">Add people</button><button class="pg-action" data-do="rename">Rename</button>':'')+
      '<button class="msg-link danger" data-do="leave">Leave group</button></div>':'')+
    (c.kind==='dm'?'<button class="msg-link'+(BLOCKED.has(dmOther(c))?'">Unblock':' danger">Block')+' '+escapeHtml(chatPerson(dmOther(c)).name)+'</button>':''));
  if(c.kind==='dm') document.querySelector('#modalBody > .msg-link').onclick=function(){ closeModal(); setBlocked(!BLOCKED.has(dmOther(c))); };
  document.getElementById('modalBody').onclick=c.kind!=='group'?null:function(e){
    const b=e.target.closest('[data-do]');
    if(!b) return;
    if(b.dataset.do==='add') pickPeople('Add people','Add to group',ids,false,function(_,more){
      const ok=chatSend({t:'gadd',conv:c.id,members:more}); if(ok) closeModal(); return ok; });
    if(b.dataset.do==='remove') confirmChat('Remove '+chatPerson(b.dataset.id).name+' from the group?','Remove',function(){ act(c,{t:'gremove',conv:c.id,user:b.dataset.id}); });
    if(b.dataset.do==='leave') confirmChat('Leave '+c.title+'? You will stop seeing its messages.','Leave',function(){ act(c,{t:'gleave',conv:c.id}); });
    if(b.dataset.do==='rename'){
      openModal('Rename group','<div class="form-row"><label class="form-label" for="grpNew">Group name</label><input class="form-input" id="grpNew" maxlength="60" value="'+escapeHtml(c.title)+'"></div><button class="pg-action" id="grpSave">Save</button>');
      document.getElementById('grpSave').onclick=function(){
        const t=document.getElementById('grpNew').value.trim();
        if(t){ closeModal(); act(c,{t:'grename',conv:c.id,title:t}); }
      };
    }
  };
}

function setBlocked(on){
  const c=CHATS.get(activeChat), op={t:'block',user:dmOther(c),on:on};
  if(on) confirmChat('Block '+chatPerson(op.user).name+'? Neither of you can write in your private chat until you unblock. You still see each other in groups.','Block',function(){ act(c,op); });
  else act(c,op);
}
/* ── how a chat looks to you ── */
let custSelectedColor=null;
function openChatCustomize(){
  const c=CHATS.get(activeChat);
  if(!c) return;
  const cust=chatPrefs(c.id);
  custSelectedColor=cust.color||null;
  openModal('Customize chat',
    '<div class="form-row"><label class="form-label" for="custNickname">Nickname</label><input class="form-input" id="custNickname" type="text" maxlength="60" value="'+escapeHtml(cust.nickname||'')+'" placeholder="'+escapeHtml(c.title)+'"></div>'+
    '<div class="form-row"><label class="form-label">Icon colour</label><div class="cust-color-row">'+
      CUST_COLORS.map(function(x){return '<div class="cust-color-swatch'+(x===cust.color?' sel':'')+'" style="background:'+escapeHtml(x)+'" onclick="pickCustColor(this,'+jsArg(x)+')"></div>';}).join('')+
    '</div></div>'+
    '<div class="form-row" style="display:flex;align-items:center;gap:var(--sp-1)"><input type="checkbox" id="custMute"'+(cust.muted?' checked':'')+' style="width:16px;height:16px"><label for="custMute" style="font-size:var(--fs-sm);color:var(--t2)">Mute notifications for this chat</label></div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Only you see these. The nickname and colour stay in this browser.</div>'+
    '<div class="pg-action" onclick="saveChatCustomization('+jsArg(c.id)+')">Save</div>');
}
function pickCustColor(el,color){
  const on=el.classList.contains('sel');
  document.querySelectorAll('.cust-color-swatch').forEach(function(s){s.classList.remove('sel');});
  if(!on) el.classList.add('sel');      /* a second click goes back to the usual colour */
  custSelectedColor=on?null:color;
}
function saveChatCustomization(id){
  setChatPrefs(id,{nickname:document.getElementById('custNickname').value.trim()||null,color:custSelectedColor});
  const mute=document.getElementById('custMute').checked;
  if(mute!==!!chatPrefs(id).muted) muteChat(id,mute);
  closeModal();
  redraw();
}

/* ════════ start ════════ */

function chatLayoutHtml(desk){
  return `<div class="groups-panel">
  <div class="gp-hd"><div class="pg-title">${desk?'Students':'Messages'}</div>${desk?'':`<button class="gp-new" onclick="openNewMenu(this)" title="New message or group" aria-label="New message or group"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4z"/></svg></button>`}</div>
  <div class="gp-si"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg><input type="search" id="chatListSearchInput" placeholder="${desk?'Search':'Search chats and students'}" aria-label="Search" autocomplete="off" oninput="searchChats(this.value)"></div>
  ${desk?'':`<div class="chat-tabs" id="chatFilterTabs">
    <button class="tab active" onclick="filterChats('all',this)">All</button>
    <button class="tab" onclick="filterChats('personal',this)">Personal</button>
    <button class="tab" onclick="filterChats('academic',this)">Academic</button>
    <button class="tab" onclick="filterChats('clubs',this)">Clubs</button>
    <button class="tab" onclick="filterChats('official',this)">Official</button>
    <button class="tab" onclick="filterChats('community',this)">Community</button>
  </div>`}
  <div class="chat-net" id="chatNet" role="status" style="display:none"></div>
  <div class="gp-list" id="chatList"></div>
</div>
<div class="chat-win">
  <div class="chat-hd">
    <button class="chat-hd-btn chat-back-btn" onclick="closeMobileChat()" aria-label="Back to all chats"><svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg></button>
    <button class="chat-hd-who" onclick="openChatPerson()" title="About this chat">
      <span class="chat-hd-ico" id="chatIco"></span>
      <span class="chat-hd-txt"><span class="chat-hd-name" id="chatName"></span><span class="chat-hd-meta" id="chatMeta"></span></span>
    </button>
    <button class="chat-hd-btn" onclick="openChatMenu(this)" title="More" aria-label="More"><svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></svg></button>
  </div>
  <div class="chat-body">
    <div class="chat-msgs" id="chatMsgs"></div>
    <button class="chat-down" id="chatDown" onclick="chatToEnd()" aria-label="Go to the latest message"><svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg><span id="chatDownN"></span></button>
  </div>
  <div class="chat-ctx" id="chatContext" style="display:none"></div>
  <div class="chat-closed" id="chatClosed" style="display:none"></div>
  <div class="chat-inp" id="chatComposer">
    <input type="file" id="chatFile" hidden onchange="attachFile(this.files[0]);this.value=''">
    <button class="chat-inp-btn" onclick="document.getElementById('chatFile').click()" title="Attach a photo or file" aria-label="Attach a photo or file"><svg viewBox="0 0 24 24"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg></button>
    <textarea class="chat-inp-box chat-inp-grow" id="chatInput" rows="1" maxlength="4000" placeholder="Message" aria-label="Message" oninput="chatInputChanged()" onkeydown="chatInputKey(event)" onpaste="chatPaste(event)"></textarea>
    <button class="chat-inp-btn chat-emoji" onclick="insertChatEmoji(this)" title="Emoji" aria-label="Insert emoji"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg></button>
    <button class="chat-send" id="chatSend" aria-label="Send" onclick="sendMsg()"><svg viewBox="0 0 24 24"><line x1="12" y1="20" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg></button>
  </div>
</div>`;
}
/* who: the account writing. desk: in a console, the support conversation it answers. */
function initMessenger(who,desk){
  MY_ID=who; DESK=desk||null;
  document.getElementById('chatLayout').innerHTML=chatLayoutHtml(DESK);
  net.url=SERVER;
  buildChats();
  const list=document.getElementById('chatList');
  if(!DESK){ initChatFilterSwipe(); initChatTabs(); }
  list.onclick=function(e){ const r=e.target.closest('.gr'); if(!r) return;
    if(r.dataset.person){ document.getElementById('chatListSearchInput').value=''; openDirectChat(r.dataset.person); }
    else selectChat(r.dataset.chat);
  };
  /* rows made with role=button answer the keyboard too */
  document.addEventListener('keydown',function(e){
    if((e.key==='Enter'||e.key===' ')&&e.target.matches('.gr[role=button],.on-item[role=button]')){ e.preventDefault(); e.target.click(); }
  });
  const box=document.getElementById('chatMsgs');
  box.onclick=threadClick;
  /* however its page or tab is opened, the thread is then placed and counted as read */
  const shown=new ResizeObserver(function(){ showThreads(); markActiveChatRead(); });
  shown.observe(box);
  if(!DESK) SUPPORT_WINDOWS.forEach(function(w){ const el=document.getElementById(w[1]); if(el) shown.observe(el); });
  box.onscroll=threadScrolled;
  /* pressing Send must not take the focus from the message box, or the keyboard would drop after every message */
  document.getElementById('chatSend').onpointerdown=document.getElementById('chatSend').onmousedown=function(e){ e.preventDefault(); };
  initThreadTouch();
  initPhoneChat();
  box.ondragover=function(e){ e.preventDefault(); };
  box.ondrop=function(e){ e.preventDefault(); if(document.getElementById('chatComposer').style.display!=='none') attachFile(e.dataTransfer.files[0]); };
  if(net.url){
    ['pointerdown','keydown','wheel','touchmove'].forEach(function(t){ document.addEventListener(t,touched,{passive:true,capture:true}); });
    if(!DESK&&'serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message',function(e){ if(e.data&&e.data.chat) openChatLink(e.data.chat); });
  }
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='visible') lastTouch=Date.now();
    tellLook();
    if(document.visibilityState!=='visible') return;
    markActiveChatRead();
    netCheck();
  });
  window.addEventListener('online',netCheck);
  window.addEventListener('storage',function(e){ if(e.key===LOCAL_CHAT_KEY) localRefresh(); });
  if(net.url){
    net.token=readToken();
    net.state='connecting';
    setInterval(netBeat,30000);
  }
  localRefresh();
  net.started=true;
  const first=orderedChats()[0];
  if(first) selectChat(first.id,true);     /* chosen, but the phone still opens on the list */
  else document.getElementById('chatComposer').style.display='none';
  redraw();
  netConnect();
}
