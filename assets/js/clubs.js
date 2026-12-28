/* Clubs coordinator — the console for the org 'clubs'.

   Every other club console looks inward at one club; this one looks across all of them:
   which are meeting, which have gone quiet, what the student Clubs page says about each,
   and what students have proposed.

   The activity log is the coordinator's own spreadsheet, one tab per club. A copy of the
   numbers ships in data/club_tracker.json and data/club_sessions.json, without names or
   notes, because data/ is public. Importing the .xlsx here reads it in this browser and shows
   leader names and notes. The result is kept on the server for this office, or in this browser
   when the portal has no server. */

function isClubsDesk(){ return !!ORG&&ORG.id==='clubs'; }

/* ── the numbers ──
   Worked out from the session rows, never from the summary boxes at the top of each tab:
   those are formulas that break when a tab is duplicated. */
const DAY_MS=86400000;
function isoDay(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function clubDay(iso){
  if(!iso) return '';
  const p=iso.split('-').map(Number);
  return new Date(p[0],p[1]-1,p[2]).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
}
/* The log is real, so "the last 30 days" is measured from the real date and not from the
   demo's fixed today. The rule is the spreadsheet's own: 4 or more is active, 1 to 3 is low. */
function clubActivity(track,sessions,now){
  const mine=sessions.filter(function(s){return s.tracker_id===track.id;});
  const held=mine.filter(function(s){return s.held;});
  const today=isoDay(now||new Date());
  const from=isoDay(new Date((now||new Date()).getTime()-30*DAY_MS));
  const dated=held.filter(function(s){return s.held_on;}).map(function(s){return s.held_on;}).sort();
  const recent=dated.filter(function(d){return d>=from&&d<=today;}).length;
  const counted=held.filter(function(s){return s.attendance!=null;});
  const avg=counted.length?counted.reduce(function(n,s){return n+s.attendance;},0)/counted.length:null;
  let status='No data';
  if(recent>=4) status='Active';
  else if(recent) status='Low activity';
  else if(dated.length) status='Inactive';
  else if(held.length) status='No dates';
  else if(mine.length) status='Inactive';
  const fix=[];
  const missing=function(n,what){ if(n) fix.push(n+(n===1?' session has no ':' sessions have no ')+what); };
  if(track.roster==null) fix.push('no roster number');
  missing(held.length-dated.length,'date');
  missing(held.length-counted.length,'attendance');
  missing(held.filter(function(s){return s.held_on&&s.hours==null;}).length,'end time');
  return {sessions:mine, held:held.length, cancelled:mine.length-held.length, recent:recent, status:status, fix:fix,
          hours:held.reduce(function(n,s){return n+(s.hours||0);},0),
          avg:avg, turnout:(avg!=null&&track.roster)?Math.round(avg/track.roster*100):null,
          last:dated.length?dated[dated.length-1]:null};
}
function trackerData(){
  const imp=clubImport();
  return imp?{tracker:imp.tracker,sessions:imp.sessions,at:imp.at,by:imp.by}
            :{tracker:DB.club_tracker||[],sessions:DB.club_sessions||[]};
}
function trackedClub(track){
  const c=(DB.clubs||[]).find(function(x){return x.id===track.club_id;});
  return {name:c?c.name:track.name, emoji:c?c.emoji:'🎓'};
}
const STATUS_PILL={'Active':'p-green','Low activity':'p-amber','Inactive':'p-red','No dates':'p-amber','No data':'p-gray'};
function statusPill(s){ return '<span class="pill '+STATUS_PILL[s]+'">'+escapeHtml(s)+'</span>'; }

/* ── overview ── */
function clubsDeskStats(){
  const t=trackerData();
  const acts=t.tracker.map(function(x){return clubActivity(x,t.sessions);});
  return [
    {n:t.tracker.length, l:'Clubs in the activity log'},
    {n:acts.reduce(function(n,a){return n+a.held;},0), l:'Sessions held'},
    {n:acts.filter(function(a){return a.recent>0;}).length, l:'Clubs that met in the last 30 days'},
    {n:clubProposals().filter(function(p){return p.status==='Waiting';}).length, l:'Proposals waiting'}
  ];
}

/* ── activity ── */
function renderClubActivity(){
  const t=trackerData();
  document.getElementById('clubsActNote').innerHTML=(t.at
      ? 'Imported on <b>'+escapeHtml(new Date(t.at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}))+'</b> by '+escapeHtml(t.by)+'. Names and notes from the file '+(SERVER?'are kept on the server, for the clubs office only.':'stay in this browser.')
      : 'The copy that came with the site, without names or notes. Import the spreadsheet to refresh it.')+
    ' Active means 4 or more sessions in the last 30 days, low is 1 to 3.'+(can('act')?'':' <b>Your level is view-only.</b>');
  document.getElementById('clubsActTools').innerHTML=can('act')
    ? '<button class="pg-action" onclick="document.getElementById(\'clubsFile\').click()">Import spreadsheet</button>'+
      (t.at?'<button class="pg-action-outline" onclick="clearClubImport()">Remove imported copy</button>':'')
    : '';
  const rows=t.tracker.map(function(x){return {t:x,a:clubActivity(x,t.sessions),c:trackedClub(x)};})
    .sort(function(p,q){return (q.a.last||'').localeCompare(p.a.last||'')||q.a.held-p.a.held;});
  document.getElementById('clubsActList').innerHTML=rows.map(function(r){
    const a=r.a, bits=[a.held+' held'];
    if(a.cancelled) bits.push(a.cancelled+' cancelled');
    if(a.last) bits.push('last on '+clubDay(a.last));
    return '<button class="ct-row cl-row" onclick="openTrackedClub('+jsArg(r.t.id)+')">'+
      '<span class="ct-main"><span class="ct-t">'+escapeHtml(r.c.emoji+' '+r.c.name)+'</span>'+
        '<span class="ct-d">'+escapeHtml(a.held||a.cancelled?bits.join(' · '):'Nothing logged yet')+'</span>'+
        (a.fix.length&&a.held?'<span class="ct-d cl-fix">To fix in the sheet: '+escapeHtml(a.fix.join(', '))+'</span>':'')+'</span>'+
      '<span class="cl-num"><b>'+(a.avg==null?'—':a.avg.toFixed(1))+'</b>average turnout'+(a.turnout==null?'':', '+a.turnout+'% of roster')+'</span>'+
      statusPill(a.status)+'</button>';
  }).join('')||'<div class="cv-pv-empty">No clubs in the log.</div>';
}
/* only a real t.me address becomes a link; the cell is free text */
function telegramLink(url){
  return /^https:\/\/t\.me\/[\w+\/-]+$/.test(url||'')
    ? '<a class="card-link" href="'+escapeHtml(url)+'" target="_blank" rel="noopener noreferrer">Telegram channel</a>':'';
}
function openTrackedClub(id){
  const t=trackerData();
  const track=t.tracker.find(function(x){return x.id===id;});
  if(!track) return;
  const a=clubActivity(track,t.sessions), c=trackedClub(track);
  const facts=[
    track.leader?'Led by <b>'+escapeHtml(track.leader)+'</b>':'',
    track.mentor?'Mentor <b>'+escapeHtml(track.mentor)+'</b>':'',
    track.roster!=null?'<b>'+escapeHtml(track.roster)+'</b> on the roster':'',
    a.hours?'<b>'+a.hours.toFixed(1)+'</b> hours in total':'',
    telegramLink(track.telegram)
  ].filter(Boolean).join(' · ');
  const rows=a.sessions.slice().sort(function(p,q){return (q.held_on||'').localeCompare(p.held_on||'');});
  openModal(c.name,
    '<div class="cl-facts">'+statusPill(a.status)+' '+facts+'</div>'+
    (rows.length
      ? '<div class="cl-scroll"><table class="cl-table"><thead><tr><th>Date</th><th>Room</th><th>Time</th><th>Came</th><th>Session</th></tr></thead><tbody>'+
        rows.map(function(s){
          return '<tr'+(s.held?'':' class="off"')+'><td>'+escapeHtml(clubDay(s.held_on)||'No date')+'</td><td>'+escapeHtml(s.room||'')+'</td>'+
            '<td>'+escapeHtml([s.starts_at,s.ends_at].filter(Boolean).join('–'))+'</td>'+
            '<td>'+(s.held?escapeHtml(s.attendance==null?'—':s.attendance):'Cancelled')+'</td>'+
            '<td>'+escapeHtml(s.type||'')+(s.notes?'<div class="ct-d">'+escapeHtml(s.notes)+'</div>':'')+'</td></tr>';
        }).join('')+'</tbody></table></div>'
      : '<div class="cv-pv-empty">Nothing logged yet.</div>'));
}

/* ── the student Clubs page ── */
function renderClubsList(){
  document.getElementById('clubsListNote').innerHTML='What students read on the Clubs page. Changes show there straight away, in this browser until the site has a server.'+
    (can('act')?'':' <b>Your level is view-only.</b>');
  document.getElementById('clubsList').innerHTML=clubsWithEdits().map(function(c){
    return '<div class="ct-row"><div class="ct-main"><div class="ct-t">'+escapeHtml(c.emoji+' '+c.name)+'</div>'+
      '<div class="ct-d">'+escapeHtml([c.category,c.schedule,c.location].filter(Boolean).join(' · '))+'</div></div>'+
      (can('act')
        ? '<button class="jbtn joined" onclick="openClubEditor('+jsArg(c.id)+')">Edit</button>'+
          '<button class="jbtn '+(c.hidden?'join':'joined')+'" onclick="toggleClubHidden('+jsArg(c.id)+')">'+(c.hidden?'Show to students':'Hide')+'</button>'
        : '')+
      (c.hidden?'<span class="pill p-red">Hidden</span>':'')+'</div>';
  }).join('');
}
function openClubEditor(id){
  const c=clubsWithEdits().find(function(x){return x.id===id;});
  if(!c||!can('act')) return;
  const field=function(key,label,input){ return '<div class="form-row"><label class="form-label" for="ce-'+key+'">'+label+'</label>'+input+'</div>'; };
  const text=function(key){ return '<input class="form-input" id="ce-'+key+'" type="text" maxlength="120" value="'+escapeHtml(c[key]==null?'':c[key])+'">'; };
  openModal('Edit '+c.name,
    field('schedule','When it meets',text('schedule'))+
    field('location','Where',text('location'))+
    field('members','Members','<input class="form-input" id="ce-members" type="number" min="0" value="'+escapeHtml(c.members==null?'':c.members)+'">')+
    field('description','Description','<textarea class="form-textarea" id="ce-description" maxlength="600">'+escapeHtml(c.description||'')+'</textarea>')+
    '<button class="pg-action" onclick="saveClubEdit('+jsArg(id)+')">Save</button>');
}
function saveClubEdit(id){
  if(!can('act')) return;
  const val=function(k){ return document.getElementById('ce-'+k).value.trim(); };
  const n=parseInt(val('members'),10);
  setClubEdit(id,{schedule:val('schedule'),location:val('location'),description:val('description'),members:n>=0?n:null});
  closeModal();
  renderClubsList();
}
function toggleClubHidden(id){
  if(!can('act')) return;
  const c=clubsWithEdits().find(function(x){return x.id===id;});
  if(c) setClubEdit(id,{hidden:!c.hidden});
  renderClubsList();
}

/* ── proposals from students ── */
function renderClubProposals(){
  document.getElementById('orgInboxNote').innerHTML='New clubs that students have proposed. The student sees your answer on the Clubs page.'+
    (can('act')?'':' <b>Your level is view-only.</b>');
  const list=clubProposals().slice().reverse();
  document.getElementById('orgInbox').innerHTML=list.map(function(p){
    const waiting=p.status==='Waiting';
    return '<div class="lf-item"><div class="lf-thumb">🗳️</div><div class="lf-body">'+
      '<div class="lf-hd"><div class="lf-title">'+escapeHtml(p.name)+'</div><span class="pill '+PROPOSAL_PILL[p.status]+'">'+escapeHtml(p.status)+'</span></div>'+
      '<div class="lf-meta">'+escapeHtml(p.category)+' · proposed by '+escapeHtml(p.by_name)+' on '+escapeHtml(clubDay(isoDay(new Date(p.at))))+'</div>'+
      '<div class="lf-desc">'+escapeHtml(p.reason||'No reason given.')+'</div>'+
      '<div class="lf-foot"><div class="lf-poster">'+(p.handled_by?'Answered by '+escapeHtml(p.handled_by):'Waiting for an answer')+'</div>'+
      (waiting&&can('act')
        ? '<span class="cl-btns"><button class="jbtn joined" onclick="answerProposal('+jsArg(p.id)+',\'Declined\')">Decline</button>'+
          '<button class="jbtn join" onclick="answerProposal('+jsArg(p.id)+',\'Approved\')">Approve</button></span>':'')+
      '</div></div></div>';
  }).join('')||'<div class="cv-pv-empty">No proposals yet.</div>';
}
function answerProposal(id,status){
  if(!can('act')) return;
  updateClubProposal(id,{status:status,handled_by:ME.position});
  renderClubProposals();
  renderOrgOverview();
}

/* ── import ── */
async function importClubFile(input){
  const file=input.files[0];
  input.value='';
  if(!file||!can('act')) return;
  let got;
  try{ got=parseClubTracker(await readXlsx(await file.arrayBuffer()),new Date()); }
  catch(e){
    console.error('[BMU clubs] import failed:',e);
    openModal('Could not read that file','<div class="td-bio">Choose the clubs activity tracker as an Excel file. In Google Sheets: File, Download, Microsoft Excel (.xlsx).</div>');
    return;
  }
  if(!got.tracker.length){
    openModal('No clubs found','<div class="td-bio">None of the tabs in that file has the session log, with a Date and a Held? column. Nothing was changed.</div>');
    return;
  }
  if(!await saveClubImport({at:Date.now(),by:ME.name,tracker:got.tracker,sessions:got.sessions})){
    openModal('Could not keep the import','<div class="td-bio">'+(SERVER?'The server':'This browser')+' would not save the data. Nothing was changed.</div>');
    return;
  }
  renderClubActivity(); renderOrgOverview();
  openModal('Spreadsheet imported','<div class="td-bio"><b>'+got.tracker.length+' clubs</b> and <b>'+got.sessions.length+' sessions</b> read.'+
    (got.skipped.length?' These rows were left out because Held? is empty: '+escapeHtml(got.skipped.join(', '))+'.':'')+'</div>');
}
async function clearClubImport(){
  if(!await saveClubImport(null)) return openModal('Could not remove the copy','<div class="td-bio">Please try again in a moment.</div>');
  renderClubActivity(); renderOrgOverview();
}

/* An .xlsx is a zip of XML files. The browser can already inflate and parse both, so this
   needs no library. Returns [{name, rows}], where rows[r][c] is a string or a number. */
async function readXlsx(buf){
  const v=new DataView(buf), bytes=new Uint8Array(buf), files={};
  let end=buf.byteLength-22;
  while(end>=0&&v.getUint32(end,true)!==0x06054b50) end--;
  if(end<0) throw new Error('not a zip file');
  let p=v.getUint32(end+16,true);
  for(let n=v.getUint16(end+10,true);n>0;n--){
    if(v.getUint32(p,true)!==0x02014b50) throw new Error('damaged zip file');
    const nameLen=v.getUint16(p+28,true);
    files[new TextDecoder().decode(bytes.subarray(p+46,p+46+nameLen))]={method:v.getUint16(p+10,true),size:v.getUint32(p+20,true),at:v.getUint32(p+42,true)};
    p+=46+nameLen+v.getUint16(p+30,true)+v.getUint16(p+32,true);
  }
  const xml=async function(name){
    const f=files[name];
    if(!f) return null;
    const start=f.at+30+v.getUint16(f.at+26,true)+v.getUint16(f.at+28,true);
    const raw=new Blob([bytes.subarray(start,start+f.size)]);
    const text=await new Response(f.method?raw.stream().pipeThrough(new DecompressionStream('deflate-raw')):raw).text();
    return new DOMParser().parseFromString(text,'application/xml');
  };
  const all=function(node,tag){ return node?Array.from(node.getElementsByTagNameNS('*',tag)):[]; };
  const textOf=function(node){ return all(node,'t').map(function(t){return t.textContent;}).join(''); };
  const book=await xml('xl/workbook.xml');
  if(!book) throw new Error('not a spreadsheet');
  const shared=all(await xml('xl/sharedStrings.xml'),'si').map(textOf);
  const target={};
  all(await xml('xl/_rels/workbook.xml.rels'),'Relationship').forEach(function(r){target[r.getAttribute('Id')]=r.getAttribute('Target').replace(/^\/?(xl\/)?/,'xl/');});
  const out=[];
  for(const sheet of all(book,'sheet')){
    const doc=await xml(target[sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')]);
    const rows=[];
    all(doc,'c').forEach(function(c){
      const ref=/^([A-Z]+)(\d+)$/.exec(c.getAttribute('r')||'');
      if(!ref) return;
      const kind=c.getAttribute('t'), val=all(c,'v')[0];
      let x=kind==='inlineStr'?textOf(c):(val?val.textContent:'');
      if(kind==='s') x=shared[Number(x)]||'';
      else if(!kind||kind==='n') x=x===''?'':Number(x);
      if(x==='') return;
      const col=ref[1].split('').reduce(function(n,ch){return n*26+ch.charCodeAt(0)-64;},0)-1;
      (rows[ref[2]-1]=rows[ref[2]-1]||[])[col]=x;
    });
    out.push({name:sheet.getAttribute('name'),rows:rows});
  }
  return out;
}

/* Leaders type dates and times by hand, so these take what is really in the sheet: 21.09.2026,
   21.09 with no year, 2-10, 16;00, "1 h 15 min", and the numbers Excel stores for all of them. */
function readDay(x,now){
  if(typeof x==='number'&&x>20000){
    const d=new Date(Math.round((x-25569)*DAY_MS));
    return d.toISOString().slice(0,10);
  }
  /* 21.09 typed without a year is a decimal number to a spreadsheet; 21.10 loses its zero */
  const m=/(\d{1,2})[.\/-](\d{1,2})(?:[.\/-](\d{4}))?/.exec(typeof x==='number'?x.toFixed(2):String(x||''));
  if(!m) return null;
  const day=Number(m[1]), month=Number(m[2]);
  if(day<1||day>31||month<1||month>12) return null;
  let year=Number(m[3])||now.getFullYear();
  if(!m[3]&&new Date(year,month-1,day)-now>60*DAY_MS) year--;
  return year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
}
function readTime(x){
  if(typeof x==='number'){
    if(x<0||x>=1) return null;
    const min=Math.round(x*1440);
    return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0');
  }
  const m=/^([\d!]{1,2})[:;.](\d{2})$/.exec(String(x||'').trim());   /* "!7:25" is a slipped 17:25 */
  return m?m[1].replace('!','1').padStart(2,'0')+':'+m[2]:null;
}
function readHours(x,from,to){
  if(typeof x==='number') return x>0&&x<24?Math.round(x*100)/100:null;
  const m=/^\s*(\d+(?:[.,]\d+)?)\s*h\s*(?:(\d+)\s*min)?\s*$/i.exec(String(x||''));
  if(m) return Math.round((Number(m[1].replace(',','.'))+Number(m[2]||0)/60)*100)/100;
  if(!from||!to) return null;
  const mins=function(t){ const p=t.split(':').map(Number); return p[0]*60+p[1]; };
  const gap=mins(to)-mins(from);
  return gap>0?Math.round(gap/60*100)/100:null;
}
/* One tab per club: a few boxes on top, then a log under a row that has Date and Held?.
   Columns are found by their heading, so moving one does not break the import. */
function parseClubTracker(sheets,now){
  const out={tracker:[],sessions:[],skipped:[]};
  const clean=function(x){ return String(x==null?'':x).trim(); };
  sheets.forEach(function(sheet){
    const rows=Array.from(sheet.rows,function(r){return r||[];});
    const top=rows.findIndex(function(r){return r.some(function(x){return clean(x)==='Held?';})&&r.some(function(x){return clean(x)==='Date';});});
    if(top===-1) return;
    const head=Array.from(rows[top],clean);
    const cell=function(r,name){ const i=head.indexOf(name); return i===-1?'':r[i]; };
    const box=function(label){
      const r=rows.slice(0,top).find(function(x){return clean(x[1])===label;});
      return r?r[2]:'';
    };
    const known=(DB.club_tracker||[]).find(function(k){return k.tab===clean(sheet.name);});
    const id=known?known.id:'tab-'+clean(sheet.name).toLowerCase();
    const roster=parseInt(box('Participants (roster)'),10);
    out.tracker.push({id:id,club_id:known?known.club_id:null,tab:clean(sheet.name),name:known?known.name:clean(sheet.name),
      roster:isNaN(roster)?null:roster,telegram:clean(box('Telegram channel'))||null,
      leader:clean(box('Club leader'))||null,mentor:clean(box('Mentor'))||null});
    rows.slice(top+1).forEach(function(r,i){
      const heldCell=clean(cell(r,'Held?')).toLowerCase(), day=clean(cell(r,'Date'));
      if(heldCell!=='yes'&&heldCell!=='no'){
        if(day) out.skipped.push(clean(sheet.name)+' row '+(top+2+i));
        return;
      }
      const held=heldCell==='yes';
      const from=readTime(cell(r,'Start')), to=readTime(cell(r,'End'));
      const came=parseInt(cell(r,'Attendance'),10);
      out.sessions.push({id:id+'-'+(top+2+i),tracker_id:id,held_on:readDay(cell(r,'Date'),now),room:clean(cell(r,'Room'))||null,
        starts_at:from,ends_at:to,hours:held?readHours(cell(r,'Duration (h)'),from,to):null,held:held,
        attendance:held&&!isNaN(came)?came:null,type:clean(cell(r,'Type of session'))||null,notes:clean(cell(r,'Notes / topic'))||null});
    });
  });
  return out;
}

function renderClubsDesk(){
  if(!isClubsDesk()) return;
  document.getElementById('orgTabActivity').style.display='';
  document.getElementById('orgTabClubs').style.display='';
  document.getElementById('orgTabInbox').textContent='Proposals';
  renderClubActivity();
  renderClubsList();
}
