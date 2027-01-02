/* "Student page" in the consoles: the lists an office keeps on the page students see.

   LIST_FORMS says how to ask for each field. Names, and the choices of a list, must match LISTS in
   server/src/lists.js, which checks everything again; the tests compare the two. What a row looks like to
   students is LIST_ROW in shared.js.

   A field: [name, label, kind, more]. Kinds: text, long, number, date, time, link, or a list of [value, label].
   A label ending in * must be filled in. from(row) fills the form for a row that came with the portal. */

const DAY_CHOICES=DAY_ORDER.map(function(d){return [d,WEEK_DAYS[d][0]];});
const LIST_FORMS={
  calendar_events:{name:'Events',one:'event',where:'Calendar',fields:[['title','Event*','text'],['date','Day*','date'],['time_label','Time and place','text','e.g. 18:00, Student Union Hall'],
      ['category','Kind*',[['social','Social'],['academic','Academic'],['deadline','Deadline']]],['detail','More about it','long'],['link_url','Link','link']],
    from:function(r){ return {date:r.year+'-'+pad2(DB_MONTHS.indexOf(r.month_abbr)+1)+'-'+pad2(r.day)}; },
    line:function(r){ return [r.title,[longDay(r.own?r.date:this.from(r).date),r.time_label]]; },when:function(r){ return r.own?r.date:this.from(r).date; }},
  su_tickets:{name:'Tickets',one:'event with tickets',where:"Students' Union, Tickets",fields:[['title','Event*','text'],['emoji','Emoji','text'],['date','Day*','date'],['time','Starts at*','time'],['place','Where*','text'],
      ['description','Description','long'],["price_value","Price in so'm, 0 if free*",'number'],['capacity','How many tickets there are','number','Empty: no limit']],
    from:function(r){ const p=(r.when_label||'').split(' · '); return {time:p[1],place:p[2],capacity:''}; },
    line:function(r){ const n=SHARED.sold[r.id]||0; return [r.emoji+' '+r.title,[r.when_label,r.price_label,n+' reserved'+(r.capacity?' of '+r.capacity:'')]]; },when:function(r){return r.date;}},
  revision_sessions:{name:'Revision sessions',one:'session',where:'Study, Revision',fields:[['title','Topic*','text'],['course','Course','text'],['host_name','Who leads it','text'],['date','Day*','date'],['time','From*','time'],['until','To*','time'],
      ['location','Where*','text'],['capacity','Seats*','number']],
    from:function(r){ const p=(r.time_label||'').split(' – '); return {time:p[0],until:p[1]}; },
    line:function(r){ return [r.title,[r.date_label,r.time_label,r.location,markCount('seat',r.id)+' of '+r.capacity+' seats taken']]; },when:function(r){return r.date;},
    people:function(r){ return SHARED.seats[r.id]||[]; }},
  su_elections:{name:'Elections',one:'election',where:"Students' Union, Elections History",fields:[['year_label','Year*','text'],['winner_name','Who won*','text'],['ticket_name','Post or team','text'],['also_stood','Who else stood','long']],
    line:function(r){ return [r.year_label+': '+r.winner_name,[r.ticket_name]]; }},
  sport_facilities:{name:'Courts and halls',one:'place',where:'Sports, Book',fields:[['name','Name*','text'],['emoji','Emoji','text'],['venue','Where*','text'],['category','Kind*',[['court','Court'],['pitch','Pitch'],['pool','Pool'],['studio','Studio']]],
      ['capacity','How many people','text','e.g. Up to 10 players'],['price_label','Price','text',"e.g. 50,000 so'm an hour"],['open_from','Opens*','time'],['open_to','Closes*','time']],
    line:function(r){ return [r.emoji+' '+r.name,[r.venue,r.open_from+'–'+r.open_to,r.price_label]]; }},
  sport_classes:{name:'Weekly classes',one:'class',where:'Sports, Schedule',fields:[['title','Class*','text'],['day','Day*',DAY_CHOICES],['time','From*','time'],['until','To*','time'],['place','Where','text']],
    line:function(r){ return [r.title,[WEEK_DAYS[r.day][0],r.time+'–'+r.until,r.place]]; }},
  jobs:{name:'Vacancies',one:'vacancy',where:'Career, Vacancies',fields:[['title','Job*','text'],['company','Company*','text'],['job_type','Kind*',[['internship','Internship'],['fulltime','Full-time'],['remote','Remote']]],
      ['place','Where','text','e.g. On-site · Tashkent'],['description','Description','long'],['deadline','Last day to apply*','date'],['link_url','Where to apply','link']],
    from:function(r){ return {place:((r.tags||[])[1]||{}).text}; },
    line:function(r){ return [r.title,[r.company,r.deadline_label]]; },when:function(r){return r.deadline;}},
  library_items:{name:'Catalogue',one:'book',where:'Library',fields:[['title','Title*','text'],['author','Author*','text'],['format','Format*',[['Textbook','Textbook'],['Journal','Journal'],['Report','Report'],['Other','Other']]],
      ['tag','Subject*',['Business','Finance','Tech','History','Research','Journals'].map(function(t){return [t,t];})],['copies','Copies to lend now*','number']],
    from:function(r){ return {tag:(r.tags||[])[0],copies:parseInt(r.status,10)||0}; },
    line:function(r){ return [r.title,[r.author,r.status]]; }},
  journal_articles:{name:'Articles',one:'article',where:'Journal',fields:[['title','Title*','text'],['category','Section*',[['news','News'],['lifestyle','Lifestyle'],['studies','Studies'],['issues','Newspaper issue']]],['authors','Written by','text'],['excerpt','Text*','long']],
    line:function(r){ return [r.title,[r.label,r.authors||r.meta]]; }},
  movie_nominees:{name:'Films on the ballot',one:'film',where:'Movie Club',fields:[['title','Film*','text'],['year','Year*','number'],['director','Director','text'],['genre','Genre','text'],['synopsis','What it is about','long']],
    line:function(r){ const n=markCount('film',r.id); return [r.title+' ('+r.year+')',[r.director,n+(n===1?' vote':' votes')]]; },
    note:'Students\' own suggestions are in the inbox. Removing a film also removes its votes, so after a screening take the film off and everyone can vote again.'},
  communities:{name:'Communities',one:'community',where:'Volunteers Club, Communities',fields:[['title','Name*','text'],['emoji','Emoji','text'],['about','What it does','text'],['meets','When it meets','text']],
    line:function(r){ return [r.emoji+' '+r.title,[r.about]]; }},
  academic_quizzes:{name:'Quizzes',one:'quiz',where:'Quiz',fields:[['title','Title*','text'],['week_label','Week','text','e.g. Week 25'],['duration_label','How long it takes','text','e.g. 8 min'],['prize_label','Top prize','text','e.g. 50 pts']],
    rows:function(r){ return r.kind==='general'; },
    line:function(r){ const n=quizQuestions(r.id).length; return [r.title,[r.week_label,n+(n===1?' question':' questions'),markCount('quiz',r.id)+' played']]; },
    note:'Students see the newest quiz that has questions. A question is worth 10 points, and a quiz can have up to 20.',
    more:['Questions','openQuizQuestions']},
  quiz_questions:{hidden:true,name:'Questions',one:'question',fields:[['quiz_id','','fixed'],['question','Question*','long'],['a','Answer A*','text'],['b','Answer B*','text'],['c','Answer C','text'],['d','Answer D','text'],
      ['correct','Right answer*',[['a','A'],['b','B'],['c','C'],['d','D']]]],
    from:function(r){ const o=r.options||[]; return {a:o[0],b:o[1],c:o[2],d:o[3],correct:'abcd'[r.correct_index]}; },after:function(row){ openQuizQuestions(row.quiz_id); }},
  clubs:{hidden:true,name:'Clubs',one:'club',fields:[['name','Name*','text'],['emoji','Emoji','text'],['category','Kind*',['Academic','Arts & Media','Sports','Others'].map(function(t){return [t,t];})],['description','Description','long'],
      ['schedule','When it meets','text'],['location','Where','text']]},
  canteen_weeks:{hidden:true,name:'Weeks',one:'week',fields:[['starts_on','Monday*','date']]},
  canteen_menu:{hidden:true,name:'Meals',one:'meal',fields:[['week_id','','fixed'],['day','Day*',DAY_CHOICES],['service','Meal*',[['lunch','Lunch'],['dinner','Dinner']]],['serves_from','From*','time'],['serves_to','To*','time'],
      ['mains','Main dishes*','long','One dish on a line: Plov | Плов'],['sides','Sides','long','One on a line'],['salads','Salads','long','One on a line']],
    from:function(r){ return {mains:dishesText(r.mains),sides:dishesText(r.sides),salads:dishesText(r.salads)}; }},
  canteen_services:{name:'Opening hours',one:'service',where:'Food, Services',fields:[['name','Name*','text'],['days','Days*','text','e.g. Mon – Fri'],['from','From*','time'],['to','To*','time'],['cost_note','What it costs','text'],['blurb','Description','long']],
    line:function(r){ return [r.name,[r.days,r.from+'–'+r.to]]; }},
  cafeteria_items:{hidden:true,name:'Counter',one:'item',fields:[['name','Name*','text'],['emoji','Emoji','text'],['category','Kind*',[['hot-drinks','Hot drinks'],['cold-drinks','Cold drinks'],['bakery','Bakery'],['snacks','Snacks'],['hot-food','Hot food']]],
      ["price_value","Price in so'm*",'number']]},
  catering_stock:{hidden:true,name:'Stock',one:'stock line',fields:[['item','Item*','text'],['unit','Counted in*','text','e.g. kg'],['qty','How much there is now*','number'],['par','Should not drop below*','number']],
    from:function(r){ return {qty:stockQty(r)}; }}
};
/* which console keeps which lists; events belong to every one. Must match LISTS on the server. */
const LIST_OFFICE={su:['su_tickets','revision_sessions','su_elections'],sports:['sport_facilities','sport_classes'],career:['jobs'],lrc:['library_items'],newspaper:['journal_articles'],movie:['movie_nominees'],
  volunteers:['communities'],intellectual:['academic_quizzes','quiz_questions'],clubs:['clubs'],canteen:['canteen_weeks','canteen_menu','canteen_services','catering_stock'],cafeteria:['canteen_services','cafeteria_items','catering_stock']};
const DB_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function pad2(n){ return String(n).padStart(2,'0'); }
function officeLists(org){ return (LIST_OFFICE[org]||[]).concat('calendar_events'); }
function mayKeep(list){ return can(list==='catering_stock'?'act':'publish'); }

/* ── the tab ── */
function rowsOf(list){
  const form=LIST_FORMS[list];
  return (DB[list]||[]).filter(function(r){ return (r.org_id||LIST_HOME[list]||ORG.id)===ORG.id&&(!form.rows||form.rows(r)); });
}
let listsShown='';
function renderOrgLists(){
  const now=JSON.stringify([ME.level,setting('clubs','club:'+ORG.id),SHARED.listsAt,SHARED.sold,SHARED.seats,SHARED.counts.seat,SHARED.counts.film,SHARED.counts.quiz]);
  if(now===listsShown) return;
  listsShown=now;
  document.getElementById('orgListsNote').innerHTML='What students see on your page. Changes show there straight away.'+(can('publish')?'':' <b>Only a leader can change it.</b>');
  document.getElementById('orgLists').innerHTML=(ORG.kind==='club'?clubPageCard():'')+officeLists(ORG.id).filter(function(l){return !LIST_FORMS[l].hidden;}).map(listCard).join('');
}
/* what is over goes below what is coming */
function listCard(list){
  const form=LIST_FORMS[list], today=isoDay(appToday()), over=function(r){ return form.when&&form.when(r)<today; };
  const rows=rowsOf(list), by=function(a,b){ return form.when(a)<form.when(b)?-1:1; };
  const open=rows.filter(function(r){return !over(r);}), old=rows.filter(over);
  if(form.when){ open.sort(by); old.sort(by).reverse(); }
  const examples=rows.filter(function(r){return !r.own;});
  return '<div class="card" data-list="'+list+'" style="margin-bottom:var(--sp-1h)"><div class="card-hd"><div><div class="card-title">'+escapeHtml(form.name)+'</div><div class="pg-sub">Students find this under '+escapeHtml(form.where)+'.</div></div>'+
      (mayKeep(list)?'<button class="pg-action" onclick="openRowForm('+jsArg(list)+')">Add '+(/^[aeiou]/.test(form.one)?'an ':'a ')+escapeHtml(form.one)+'</button>':'')+'</div>'+
    (form.note?'<div class="pg-sub" style="padding:0 var(--sp-2) var(--sp-1)">'+escapeHtml(form.note)+'</div>':'')+
    (open.map(function(r){return listRow(list,r);}).join('')||'<div class="cv-pv-empty">Nothing here yet.</div>')+
    (old.length?'<details class="ls-old"><summary>Over ('+old.length+')</summary>'+old.map(function(r){return listRow(list,r);}).join('')+'</details>':'')+
    (mayKeep(list)&&examples.length>1?'<div style="padding:var(--sp-1) var(--sp-2) var(--sp-1h)"><button class="msg-link danger" onclick="removeExamples('+jsArg(list)+')">Remove the '+examples.length+' that came with the portal</button></div>':'')+'</div>';
}
function listRow(list,r){
  const form=LIST_FORMS[list], line=form.line(r), people=form.people?form.people(r):[];
  return '<div class="ct-row"><div class="ct-main"><div class="ct-t">'+escapeHtml(line[0])+'</div><div class="ct-d">'+escapeHtml(line[1].filter(Boolean).join(' · '))+'</div>'+
      (people.length?'<div class="ct-d">'+escapeHtml(people.map(sharedName).join(', '))+'</div>':'')+'</div>'+rowButtons(list,r)+'</div>';
}
function rowButtons(list,r){
  const form=LIST_FORMS[list];
  return !mayKeep(list)?'':(form.more?'<button class="jbtn joined" onclick="'+form.more[1]+'('+jsArg(r.id)+')">'+form.more[0]+'</button>':'')+
    '<button class="jbtn joined" onclick="openRowForm('+jsArg(list)+','+jsArg(r.id)+')">Edit</button><button class="msg-link danger" onclick="removeRow('+jsArg(list)+','+jsArg(r.id)+')">Remove</button>';
}
function saveRows(list,rows){ return shareOr({do:'saveRows',org:ORG.id,list:list,rows:rows}); }

/* ── one row ── */
function formField(f,value){
  const id='lf-'+f[0], v=value===undefined||value===null?'':String(value), kind=f[2], must=/\*$/.test(f[1]), hint=f[3]?' placeholder="'+escapeHtml(f[3])+'"':'';
  if(kind==='fixed') return '<input type="hidden" id="'+id+'" value="'+escapeHtml(v)+'">';
  const input=Array.isArray(kind)?'<select class="form-select" id="'+id+'">'+kind.map(function(k){return '<option value="'+escapeHtml(k[0])+'"'+(k[0]===v?' selected':'')+'>'+escapeHtml(k[1])+'</option>';}).join('')+'</select>'
    :kind==='long'?'<textarea class="form-textarea" id="'+id+'"'+hint+'>'+escapeHtml(v)+'</textarea>'
    :'<input class="form-input" id="'+id+'" type="'+(kind==='link'?'url':kind)+'"'+(kind==='link'?' placeholder="https://"':hint)+(kind==='number'?' min="0" step="1"':'')+' value="'+escapeHtml(v)+'">';
  return '<div class="form-row"><label class="form-label" for="'+id+'">'+escapeHtml(f[1].replace(/\*$/,''))+(must?'':' <span style="color:var(--t3);font-weight:400">(optional)</span>')+'</label>'+input+'</div>';
}
/* start: what a new row already knows, such as the proposal it comes from */
function openRowForm(list,id,start){
  const form=LIST_FORMS[list], row=id&&(DB[list]||[]).find(function(r){return r.id===id;});
  if(!mayKeep(list)||(id&&!row)) return;
  const fill=row?(row.own&&list!=='catering_stock'?row.own:Object.assign({},row,form.from?form.from(row):{})):start||{};
  openModal((row?'Change ':'New ')+form.one,form.fields.map(function(f){return formField(f,fill[f[0]]);}).join('')+
    '<button class="pg-action" onclick="saveRowForm(this,'+jsArg(list)+','+(row?jsArg(id):'null')+')">Save</button>');
}
async function saveRowForm(btn,list,id){
  const form=LIST_FORMS[list], doc={};
  for(const f of form.fields){
    const el=document.getElementById('lf-'+f[0]), v=el.value.trim();
    if(/\*$/.test(f[1])&&!v){ el.focus(); return showProblem('Fill in "'+f[1].replace(/\*$/,'')+'".'); }
    if(v) doc[f[0]]=f[2]==='number'?Number(v):v;
  }
  btn.disabled=true;
  const ok=await saveRows(list,[{id:id||undefined,doc:doc}]);
  /* a line counted by hand since: the number just typed is the newer one */
  if(ok&&list==='catering_stock'&&id) await changeSetting(ORG.id,'stock:'+id,null);
  btn.disabled=false;
  if(ok) form.after?form.after(doc):closeModal();
}
function removeRow(list,id){
  const row=(DB[list]||[]).find(function(r){return r.id===id;}), form=LIST_FORMS[list];
  if(row) confirmChat('Remove "'+(row.title||row.name||row.item||row.question||row.winner_name||row.day_en||'this')+'"? Students will no longer see it.','Remove',async function(){
    if(await saveRows(list,[{id:id}])&&form.after) form.after(row);
  });
}
function removeExamples(list){
  const rows=rowsOf(list).filter(function(r){return !r.own;});
  confirmChat('Remove all '+rows.length+' rows that came with the portal? What you added stays.','Remove all',async function(){
    for(let i=0;i<rows.length;i+=20) if(!await saveRows(list,rows.slice(i,i+20).map(function(r){return {id:r.id};}))) return;
  });
}

/* ── the club's own page ── */
function myClub(){ return clubsWithEdits().find(function(c){return c.id===ORG.id;}); }
function clubPageCard(){
  const c=myClub();
  if(!c) return '';
  return '<div class="card" style="margin-bottom:var(--sp-1h)"><div class="card-hd"><div><div class="card-title">Your club\'s page</div><div class="pg-sub">'+(c.hidden?'The clubs office has hidden this club, so students do not see it now.':'Students find this under Clubs.')+'</div></div>'+
    (can('publish')?'<button class="pg-action" onclick="openClubEditor('+jsArg(c.id)+')">Edit</button>':'')+'</div>'+
    [['When it meets',c.schedule],['Where',c.location],['Members',c.members],['Description',c.description]].map(function(x){
      return '<div class="ct-row"><div class="ct-main"><div class="ct-d">'+x[0]+'</div><div class="ct-t" style="font-weight:400">'+escapeHtml(x[1]===null||x[1]===undefined||x[1]===''?'Not filled in yet':x[1])+'</div></div></div>';
    }).join('')+'</div>';
}

/* ── quiz questions ── */
function quizQuestions(id){ return (DB.quiz_questions||[]).filter(function(q){return q.quiz_id===id;}); }
function openQuizQuestions(id){
  const quiz=(DB.academic_quizzes||[]).find(function(q){return q.id===id;}), rows=quizQuestions(id);
  if(!quiz) return closeModal();
  openModal(quiz.title,(rows.map(function(q){
    return '<div class="ct-row"><div class="ct-main"><div class="ct-t">'+escapeHtml(q.question)+'</div><div class="ct-d">✓ '+escapeHtml(q.options[q.correct_index])+'</div></div>'+rowButtons('quiz_questions',q)+'</div>';
  }).join('')||'<div class="cv-pv-empty">No questions yet. Students see the quiz once it has one.</div>')+
    (rows.length<20?'<button class="pg-action" style="margin-top:var(--sp-1h)" onclick="openRowForm(\'quiz_questions\',null,{quiz_id:'+jsArg(id)+'})">Add a question</button>':''));
}

/* ── a new canteen week ── */
function openWeekForm(){
  const weeks=(DB.canteen_weeks||[]).slice().sort(function(a,b){return a.starts_on<b.starts_on?1:-1;});
  const t=appToday(), monday=new Date(t.getFullYear(),t.getMonth(),t.getDate()-(t.getDay()+6)%7), has=function(d){ return weeks.some(function(w){return w.starts_on===isoDay(d);}); };
  while(has(monday)) monday.setDate(monday.getDate()+7);
  openModal('New week','<div class="form-row"><label class="form-label" for="wkMonday">The week begins on Monday</label><input class="form-input" id="wkMonday" type="date" value="'+isoDay(monday)+'"></div>'+
    '<div class="form-row"><label class="form-label" for="wkCopy">Start from the dishes of</label><select class="form-select" id="wkCopy">'+weeks.map(function(w){return '<option value="'+escapeHtml(w.id)+'">'+escapeHtml(longDay(w.starts_on))+'</option>';}).join('')+'<option value="">Nothing, an empty week</option></select></div>'+
    '<div class="pg-sub" style="margin:0 0 var(--sp-1h)">Students see the week only after you publish it.</div><button class="pg-action" onclick="saveWeekForm(this)">Make the week</button>');
}
async function saveWeekForm(btn){
  const day=document.getElementById('wkMonday').value, from=document.getElementById('wkCopy').value, form=LIST_FORMS.canteen_menu;
  if(!day) return showProblem('Choose a Monday.');
  if((DB.canteen_weeks||[]).some(function(w){return w.starts_on===day;})) return showProblem('There is already a menu for that week.');
  btn.disabled=true;
  if(await saveRows('canteen_weeks',[{doc:{starts_on:day}}])){
    const week=sharedMade[0], meals=(DB.canteen_menu||[]).filter(function(m){return m.week_id===from;}).map(function(m){
      const all=Object.assign({},m,form.from(m),{week_id:week}), doc={};
      form.fields.forEach(function(f){ if(all[f[0]]) doc[f[0]]=all[f[0]]; });
      return {doc:doc};
    });
    orgMenuWeek=week;
    if(!meals.length||await saveRows('canteen_menu',meals)) closeModal();
    renderOrgMenu();
  }
  btn.disabled=false;
}
