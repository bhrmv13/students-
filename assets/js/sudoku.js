/* Students' BMU — Sudoku. Puzzles are made in the browser and always have exactly one solution.
   Each level keeps its own unfinished puzzle, in this browser, per signed-in person. */

const SUDOKU_KEY='bmuSudoku';
/* clues: how many numbers to leave. logic: true if simply looking for the only possible
   place or number must be enough, false if it must not be, null for either. */
const SUDOKU_LEVELS={
  easy:{label:'Easy',clues:42,logic:true},
  medium:{label:'Medium',clues:34,logic:true},
  hard:{label:'Hard',clues:29,logic:null},
  expert:{label:'Expert',clues:25,logic:false}
};
const SUDOKU_ALL=0x1FF;                      /* nine bits, one per number */

/* ── the puzzle ── a grid is 81 numbers, row by row, 0 for empty */
const SUDOKU_UNITS=(function(){
  const units=[];
  for(let i=0;i<9;i++){
    const row=[],col=[],box=[];
    for(let j=0;j<9;j++){
      row.push(i*9+j);
      col.push(j*9+i);
      box.push((Math.floor(i/3)*3+Math.floor(j/3))*9+(i%3)*3+j%3);
    }
    units.push(row,col,box);
  }
  return units;
})();
const SUDOKU_PEERS=Array.from({length:81},function(_,c){
  const set=new Set();
  SUDOKU_UNITS.forEach(function(u){ if(u.indexOf(c)!==-1) u.forEach(function(x){ if(x!==c) set.add(x); }); });
  return Array.from(set);
});
function sudokuBits(m){ let n=0; while(m){ m&=m-1; n++; } return n; }
function sudokuShuffle(a){
  for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); const t=a[i]; a[i]=a[j]; a[j]=t; }
  return a;
}
/* The numbers that may still go in a cell, as bits. */
function sudokuOptions(grid,cell){
  let used=0;
  const peers=SUDOKU_PEERS[cell];
  for(let i=0;i<peers.length;i++) if(grid[peers[i]]) used|=1<<(grid[peers[i]]-1);
  return SUDOKU_ALL&~used;
}
/* Counts solutions, stopping at `limit`. The first one found is left in `out`. */
function sudokuSolve(grid,limit,out){
  let best=-1,bestMask=0,bestN=10;
  for(let c=0;c<81;c++){
    if(grid[c]) continue;
    const m=sudokuOptions(grid,c), n=sudokuBits(m);
    if(n<bestN){ best=c; bestMask=m; bestN=n; if(n<2) break; }
  }
  if(best===-1){ if(out&&!out.length) grid.forEach(function(v){out.push(v);}); return 1; }
  const tries=[];
  for(let d=1;d<=9;d++) if(bestMask&(1<<(d-1))) tries.push(d);
  sudokuShuffle(tries);
  let found=0;
  for(let i=0;i<tries.length&&found<limit;i++){
    grid[best]=tries[i];
    found+=sudokuSolve(grid,limit-found,out);
  }
  grid[best]=0;
  return found;
}
/* Can it be finished only by spotting a cell with one option, or a number with one place? */
function sudokuIsSimple(puzzle){
  const g=puzzle.slice();
  let moved=true;
  while(moved){
    moved=false;
    for(let c=0;c<81;c++){
      if(g[c]) continue;
      const m=sudokuOptions(g,c);
      if(sudokuBits(m)===1){ g[c]=Math.log2(m)+1; moved=true; }
    }
    SUDOKU_UNITS.forEach(function(u){
      for(let d=1;d<=9;d++){
        if(u.some(function(c){return g[c]===d;})) continue;
        const spots=u.filter(function(c){return !g[c]&&(sudokuOptions(g,c)&(1<<(d-1)));});
        if(spots.length===1){ g[spots[0]]=d; moved=true; }
      }
    });
  }
  return g.indexOf(0)===-1;
}
function sudokuMake(levelKey){
  const level=SUDOKU_LEVELS[levelKey];
  let puzzle;
  for(let attempt=0;attempt<30;attempt++){
    puzzle=[];
    sudokuSolve(new Array(81).fill(0),1,puzzle);
    let left=81;
    sudokuShuffle(Array.from({length:81},function(_,i){return i;})).forEach(function(c){
      if(left<=level.clues) return;
      const was=puzzle[c];
      puzzle[c]=0;
      if(sudokuSolve(puzzle.slice(),2)===1) left--; else puzzle[c]=was;
    });
    if(level.logic===null||sudokuIsSimple(puzzle)===level.logic) break;
  }
  return puzzle;
}

/* ── the game ── */
let sudokuLevel='easy', sudokuGame=null, sudokuCell=40, sudokuPast=[];

function sudokuStore(){
  try{ return JSON.parse(localStorage.getItem(SUDOKU_KEY)||'{}')||{}; }catch(e){ return {}; }
}
function sudokuMine(){
  const mine=sudokuStore()[ME.id]||{};
  return {level:mine.level,games:mine.games||{},best:mine.best||{}};
}
function sudokuSave(best){
  const all=sudokuStore(), mine=sudokuMine();
  mine.level=sudokuLevel;
  mine.games[sudokuLevel]=sudokuGame;
  if(best!=null) mine.best[sudokuLevel]=best;
  all[ME.id]=mine;
  try{ localStorage.setItem(SUDOKU_KEY,JSON.stringify(all)); }catch(e){}
}
/* A saved puzzle is used only if it still has the right shape. */
function sudokuUsable(g){
  const grid=function(a){
    return Array.isArray(a)&&a.length===81&&a.every(function(v){return Number.isInteger(v)&&v>=0&&v<=9;});
  };
  return !!g&&grid(g.given)&&grid(g.cells)&&
    g.seconds>=0&&g.hints>=0&&g.given.every(function(v,c){return !v||g.cells[c]===v;});
}
function sudokuTime(s){
  const two=function(n){return (n<10?'0':'')+n;};
  const h=Math.floor(s/3600), m=Math.floor(s/60)%60;
  return (h?h+':'+two(m):m)+':'+two(s%60);
}
function sudokuNew(){
  const given=sudokuMake(sudokuLevel);
  sudokuGame={given:given,cells:given.slice(),seconds:0,hints:0,done:false};
  sudokuPast=[];
  sudokuCell=given.indexOf(0);
  sudokuSave();
  renderSudoku();
}
function switchSudokuLevel(key){
  if(sudokuGame) sudokuSave();
  sudokuLevel=SUDOKU_LEVELS[key]?key:'easy';
  const saved=sudokuMine().games[sudokuLevel];
  if(!sudokuUsable(saved)){ sudokuNew(); return; }
  sudokuGame=saved;
  sudokuPast=[];
  sudokuCell=Math.max(0,saved.cells.indexOf(0));
  sudokuSave();
  renderSudoku();
}
function askNewSudoku(){
  const g=sudokuGame;
  if(g.done||g.cells.every(function(v,c){return v===g.given[c];})){ sudokuNew(); return; }
  openModal('Start a new puzzle?',
    '<p style="margin-bottom:var(--sp-2)">Your unfinished '+SUDOKU_LEVELS[sudokuLevel].label.toLowerCase()+' puzzle will be lost.</p>'+
    '<div class="sdk-ask"><button class="pg-action-outline" onclick="closeModal()">Keep playing</button>'+
    '<button class="pg-action" onclick="closeModal();sudokuNew()">New puzzle</button></div>');
}

/* ── moves ── */
function sudokuCanEdit(){ return !sudokuGame.done&&!sudokuGame.given[sudokuCell]; }
function sudokuPut(d){
  sudokuPast.push(sudokuGame.cells.slice());
  sudokuGame.cells[sudokuCell]=d;
}
function sudokuAfterMove(){
  const g=sudokuGame;
  if(g.cells.indexOf(0)===-1&&!sudokuClashes().size){
    g.done=true;
    const best=sudokuMine().best[sudokuLevel];
    /* a puzzle finished with hints does not set a best time */
    sudokuSave(!g.hints&&(best==null||g.seconds<best)?g.seconds:null);
  } else sudokuSave();
  renderSudoku();
}
function sudokuEnter(d){
  const g=sudokuGame;
  if(!sudokuCanEdit()) return;
  sudokuPut(g.cells[sudokuCell]===d?0:d);
  sudokuAfterMove();
}
function sudokuErase(){
  if(!sudokuCanEdit()||!sudokuGame.cells[sudokuCell]) return;
  sudokuPut(0);
  sudokuAfterMove();
}
function sudokuUndo(){
  if(sudokuGame.done||!sudokuPast.length) return;
  sudokuGame.cells=sudokuPast.pop();
  sudokuAfterMove();
}
/* Fills the selected cell, or another one if that is already right. */
function sudokuHint(){
  const g=sudokuGame, answer=[];
  if(g.done) return;
  sudokuSolve(g.given.slice(),1,answer);
  if(g.cells[sudokuCell]===answer[sudokuCell]){
    const open=answer.map(function(_,c){return c;}).filter(function(c){return g.cells[c]!==answer[c];});
    sudokuCell=sudokuShuffle(open)[0];
  }
  sudokuPut(answer[sudokuCell]);
  g.hints++;
  sudokuAfterMove();
}
/* Cells whose number is repeated in their row, column or box. */
function sudokuClashes(){
  const bad=new Set(), cells=sudokuGame.cells;
  cells.forEach(function(v,c){
    if(v&&SUDOKU_PEERS[c].some(function(p){return cells[p]===v;})) bad.add(c);
  });
  return bad;
}

/* ── drawing ── the cells are made once and then updated, so the keyboard keeps its place */
function renderSudoku(){
  const g=sudokuGame, clashes=sudokuClashes(), picked=g.cells[sudokuCell];
  document.querySelectorAll('#sudokuLevels .tab').forEach(function(b){
    const on=b.dataset.level===sudokuLevel;
    b.classList.toggle('active',on);
    b.setAttribute('aria-pressed',on);
  });
  document.querySelectorAll('#sudokuBoard .sdk-cell').forEach(function(el,c){
    const v=g.cells[c], given=!!g.given[c], bad=clashes.has(c);
    el.className='sdk-cell'+(given?' given':'')+(bad?' bad':'')+
      (g.done?'':(c===sudokuCell?' sel':v&&v===picked?' same':SUDOKU_PEERS[sudokuCell].indexOf(c)!==-1?' near':''));
    el.tabIndex=c===sudokuCell?0:-1;
    el.textContent=v||'';
    el.setAttribute('aria-label','Row '+(Math.floor(c/9)+1)+', column '+(c%9+1)+': '+
      (v?v+(given?', given':'')+(bad?', repeated':''):'empty'));
  });
  document.querySelectorAll('#sudokuPad button').forEach(function(b,i){
    const left=9-g.cells.filter(function(v){return v===i+1;}).length;
    b.disabled=g.done||left<=0&&picked!==i+1;
    b.setAttribute('aria-label',(i+1)+', '+Math.max(0,left)+' left');
    b.querySelector('small').textContent=Math.max(0,left);
  });
  document.getElementById('sudokuUndo').disabled=g.done||!sudokuPast.length;
  document.getElementById('sudokuErase').disabled=!sudokuCanEdit()||!picked;
  document.getElementById('sudokuHint').disabled=g.done;
  const best=sudokuMine().best[sudokuLevel];
  document.getElementById('sudokuBest').textContent=best==null?'—':sudokuTime(best);
  document.getElementById('sudokuHints').textContent=g.hints;
  document.getElementById('sudokuClock').textContent=sudokuTime(g.seconds);
  document.getElementById('sudokuStatus').textContent=g.done
    ?'Solved in '+sudokuTime(g.seconds)+(g.hints?' with '+g.hints+(g.hints===1?' hint.':' hints.'):best===g.seconds?'. That is your best time!':'.')
    :clashes.size?'A number is repeated in a row, column or box.':'';
  document.getElementById('sudokuStatus').className='sdk-status'+(g.done?' won':'');
}
function pickSudokuCell(c){ sudokuCell=c; renderSudoku(); }
function sudokuKey(e){
  if(e.altKey) return;
  const k=e.key;
  if((e.ctrlKey||e.metaKey)){
    if(k.toLowerCase()==='z'&&!e.shiftKey){ e.preventDefault(); sudokuUndo(); }
    return;
  }
  const row=Math.floor(sudokuCell/9), col=sudokuCell%9;
  const to={ArrowUp:(row+8)%9*9+col,ArrowDown:(row+1)%9*9+col,
    ArrowLeft:row*9+(col+8)%9,ArrowRight:row*9+(col+1)%9}[k];
  if(to!=null){
    pickSudokuCell(to);
    document.querySelectorAll('#sudokuBoard .sdk-cell')[to].focus();
  }
  else if(/^[1-9]$/.test(k)) sudokuEnter(+k);
  else if(k==='Backspace'||k==='Delete'||k==='0') sudokuErase();
  else return;
  e.preventDefault();
}
function initSudoku(){
  const board=document.getElementById('sudokuBoard'), page=document.getElementById('page-sudoku');
  board.innerHTML=Array.from({length:81},function(_,c){
    return '<button type="button" onclick="pickSudokuCell('+c+')" class="sdk-cell"></button>';
  }).join('');
  document.getElementById('sudokuPad').innerHTML=[1,2,3,4,5,6,7,8,9].map(function(d){
    return '<button type="button" onclick="sudokuEnter('+d+')">'+d+'<small></small></button>';
  }).join('');
  document.getElementById('sudokuLevels').innerHTML=Object.keys(SUDOKU_LEVELS).map(function(k){
    return '<button type="button" class="tab" data-level="'+k+'" onclick="switchSudokuLevel(\''+k+'\')">'+SUDOKU_LEVELS[k].label+'</button>';
  }).join('');
  page.addEventListener('keydown',sudokuKey);
  switchSudokuLevel(sudokuMine().level);
  /* The clock runs only while the puzzle is on screen. */
  setInterval(function(){
    if(sudokuGame.done||document.hidden||!page.classList.contains('active')) return;
    sudokuGame.seconds++;
    document.getElementById('sudokuClock').textContent=sudokuTime(sudokuGame.seconds);
    if(sudokuGame.seconds%5===0) sudokuSave();
  },1000);
}
