let focusSeat=0,filterSize=-1
const plans=['Observe','Isolate limps','Defend wider vs small opens','Respect early raises','Value bet thinner','Bluff less','Test small bluffs','Investigate bluff catches']
const counts=(x,n)=>n?pct(x/n)+' · '+x+'/'+n:'—'
function chooseSeat(i){
 focusSeat=i
 renderBook()
 $('book').querySelector?.('[aria-pressed=true]')?.focus({preventScroll:true})
}
// One pass over public actions. Count a limp followed by a raise only once.
function entrySummary(hands,seats,size){
 const rows=new Map(seats.map(i=>[i,{n:0,v:0,r:0,last:-1}]))
 for(const [index,h] of hands.entries()){
  if(size&&groupSize(h.order.length)!==size)continue
  for(const e of h.events){
   if(e.b.length)break
   const row=rows.get(e.i)
   if(!row||e.a==='post')continue
   if(row.last!==index){row.last=index;row.n++;row.entered=row.raised=false}
   if(!row.entered&&(e.a==='call'||e.a==='raise')){row.entered=true;row.v++}
   if(!row.raised&&e.a==='raise'){row.raised=true;row.r++}
  }
 }
 return rows
}
function backToHand(){
 const controls=$('tableControls')
 controls.tabIndex=-1
 controls.focus({preventScroll:true})
 controls.scrollIntoView({block:'end'})
}
function renderBook(){
 if(['omaha','pineapple','crazy'].includes(g.variant)){
  $('book').innerHTML='<small>'+gameName(g.variant)+'</small><p>'+(g.variant==='omaha'?
   'Use exactly two hole cards and three board cards. The maximum raise adds the pot after your call.':
   g.variant==='crazy'?'Bet with three cards preflop and on the flop. Everyone still in the hand discards one before the turn, even if all in.':
   'Discard one card before betting. The remaining two play like Hold’em. Only the retained pair appears in history.')+'</p>'
  return
 }
 const seats=g.order.filter(Boolean)
 if(!seats.includes(focusSeat))focusSeat=seats[0]
 const i=focusSeat
 const n=filterSize===-1?groupSize(g.order.length):filterSize
 const s=profile(g.observations||[],i,n)
 const {tags,tips}=tendencies(s,n<4)
 const metrics=[['Voluntary entry',s.v,s.n],['Preflop raise',s.r,s.n],['Open first in',s.open,s.first],['Late / SB open',s.steal,s.late],['Re-raise vs open¹',s.three,s.vs],['Postflop fold',s.fold,s.faced],['Postflop call',s.call,s.faced],['Bet when checked to or first',s.bet,s.choices],['River bet when free',s.riverBets,s.river]]
 const guess=g.predictions?.[i]
 $('book').innerHTML=`
 <div class=row><small>OPPONENT NOTEBOOK</small>${btn('↑ Back to hand','backToHand()')}${btn('Read drills →','page(5)')}</div>
 <label>Compare completed hands
 <select id=readSize aria-label="Table size" onchange="filterSize=+this.value;renderBook();$('readSize').focus({preventScroll:true})">${[[-1,'Current group · '+({7:'7–9 players',4:'4–6 players',3:'3 players',2:'Heads-up'})[groupSize(g.order.length)]],[7,'7–9 players'],[4,'4–6 players'],[3,'3 players'],[2,'Heads-up'],[0,'All sizes']].map(([v,t])=>'<option value="'+v+'" '+(filterSize===v?'selected':'')+'>'+t+'</option>').join('')}</select></label>
 <p class=note>Entry includes voluntary calls and raises before the flop. Raise counts only hands with a raise. Player buttons show counts until 10 hands.</p>
 <div class=readSeats role=group aria-label="Select an opponent">${Array.from(entrySummary(g.observations||[],seats,n),([j,row])=>{
  const rate=x=>row.n>=10?pct(x/row.n):x+'/'+row.n
  return `<button aria-pressed="${j===i}" class="${j===i?'primary':''}" onclick="chooseSeat(${j})"><b>${names[j]} · ${position(g.order,j)}</b>
  <span>${row.n?'Entry '+rate(row.v)+'<span class=readRaise>Raise '+rate(row.r)+'</span>':'No decisions yet'}</span>
  <span>${row.n} hand${row.n===1?'':'s'}${row.n&&row.n<10?' · Small sample':''}</span></button>`
 }).join('')}</div>
 <div class=readgrid><div><h2>${names[i]} · ${s.n} preflop hand${s.n===1?'':'s'}</h2>
 <div class=metrics>${metrics.map(([t,x,y])=>'<div><small>'+t+'</small><br>'+counts(x,y)+'</div>').join('')}</div>
 <p class=note>¹ First decision facing exactly one raise. Postflop folds and calls count decisions facing a bet. Each rate shows successes / opportunities.</p>
 </div><div>
 <h2>Make a read</h2>
 <label>ADJUSTMENT TO TEST<select onchange="setPlan(this.selectedIndex)">${plans.map((t,j)=>'<option '+(j===(g.plans?.[i]||0)?'selected':'')+'>'+t+'</option>').join('')}</select></label>
 <p class=note id=planCheck>${assessPlan(s,g.plans?.[i]||0,n)}</p>
 <label>WHAT WOULD CHANGE YOUR MIND?<textarea id=note maxlength=350 placeholder="e.g. See a missed draw bet on the river" oninput="setNote(this.value)"></textarea></label>
 ${!g.done&&!g.out[i]&&!guess?`<label>PREDICT THEIR STARTING HAND<select id=guess>${handTypes.map(t=>'<option>'+t+'</option>').join('')}</select></label>${btn('Lock prediction','predict()',true)}`:guess?'<p>Locked · '+handTypes[guess.type]+' · '+street(guess.board)+'</p>':''}
 <p id=record>${s.hits} of ${s.guessed} revealed predictions matched · ${s.pending} unshown</p>
 <details><summary>Compare with coach</summary><h3>${tags.join(' · ')}</h3>${tips.map(t=>'<p>'+t+'</p>').join('')}<p class=note>Rough practice thresholds. Check position and stack size. Short-handed and pooled samples skip entry labels.</p></details>
 </div></div>
 <h3>Showdown evidence · ${s.shows.length}</h3>
 <p>Hands that reach showdown are a selected sample. Folds and uncontested pots reveal no cards.</p>
 ${s.shows.reverse().map((x,index)=>`<details data-evidence="${index}" ${x.num===g.num?'open':''}><summary>#${x.num} · ${x.pos} · ${x.cards.join(' ')} · ${handTypes[handType(x.cards)]}</summary>
${x.num===g.num?evidenceBody(x):''}</details>`).join('')}`
 // Keep every summary searchable. Build the card and action markup only
 // for the current reveal or when the reader opens an older hand.
 function evidenceBody(x){
  return ` <p>${x.guess?'Predicted '+handTypes[x.guess.type]+' on '+street(x.guess.board)+' · Plan: '+plans[x.guess.plan]:''}</p>
 ${display(x.cards)} &nbsp; ${display(x.board)}
 <p>${x.mine.map(e=>street(e.b)+' '+(e.a==='raise'&&!e.cost&&e.b.length?'bet':e.a)+(e.x?' '+((e.to||e.x)/x.bb).toFixed(1)+' BB':'')).join(' → ')}</p>`
 }
 for(const row of $('book').querySelectorAll?.('details[data-evidence]:not([open])')||[]){
  row.ontoggle=()=>{
   if(!row.open)return
   row.ontoggle=null
   row.insertAdjacentHTML('beforeend',evidenceBody(s.shows[row.dataset.evidence]))
  }
 }
 $('book').insertAdjacentHTML('beforeend',defensePanel(n))
 $('note').value=g.notes?.[i]||''
}
function setPlan(p){
 (g.plans??={})[focusSeat]=p
 const size=filterSize===-1?groupSize(g.order.length):filterSize
 $('planCheck').textContent=assessPlan(profile(g.observations||[],focusSeat,size),p,size)
 save()
}
function setNote(t){(g.notes??={})[focusSeat]=t;save()}
function predict(){
 if(g.done||g.out[focusSeat])return
 (g.predictions??={})[focusSeat]={type:$('guess').selectedIndex,board:g.board.slice(),plan:g.plans?.[focusSeat]||0}
 save();renderBook()
}
// Hero beats every listed missed draw and loses to every value combination.
// Draw counts are explicit assumptions to test, never inferred from VPIP.
const valueHands='AcKd AdKh AhKh 7s7h 7s7d 7h7d 9s9d 9s9c 9d9c'.split(' ')
const missedDraws='AhJh JhTh Th8h 8h6h Ah5h QhTh 6h5h AhTh'.split(' ')
const drillHero=['Ks','Qc'],drillBoard=['Kc','7c','2h','9h','3s']
function riverMath(value,miss,bet){
 const range=valueHands.slice(0,value).concat(missedDraws.slice(0,miss)).join(' ')
 const eq=equity(drillHero,drillBoard,range)
 return {range,eq,ev:eq*(100+bet*2)-bet,need:bet/(100+bet*2)}
}
let drill
function newDrill(){
 const bet=mix([33,50,75,100])[0],value=mix([6,7,8,9])[0]
 let miss
 do{miss=1+Math.floor(Math.random()*8)}while(Math.abs(riverMath(value,miss,bet).ev)<2)
 drill={value,miss,bet,wide:Math.random()<.5}
 drills()
}
function drills(){
 if(!drill)return newDrill()
 const {bet,value,miss,wide,answer}=drill
 const m=riverMath(value,miss,bet)
 const stats=state.riverQuiz||[0,0]
 main.innerHTML=title('READ DRILLS  /  '+stats[0]+' OF '+stats[1]+' CORRECT','Would you bluff catch?')+`
 <div class=grid><section>
 <div class=felt><small>RIVER · HEADS-UP</small><div class=board>${display(drillBoard)}</div>${display(drillHero)}<p>Pot before bet 100 · Facing ${bet}</p></div>
 <p>${wide?'This player entered 28 of 50 hands and raised 8.':'This player entered 10 of 50 hands and raised 8.'} They called your flop bet, checked back the turn and bet when you checked the river.</p>
 <p>For this exercise, assume their betting range contains <b>${value} value combos</b> that beat you and <b>${miss} missed draws</b> that you beat. All are equally likely. Ignore payout pressure.</p>
 ${answer===undefined?'<div class=row>'+btn('Fold','riverAnswer(false)')+btn('Call '+bet,'riverAnswer(true)',true)+'</div>':
 `<h2>${answer===(m.ev>0)?'Correct':'Revisit this spot'} · ${m.ev>0?'Call':'Fold'}</h2>
 <p>Your choice was ${answer?'call':'fold'}. Calling returns ${m.ev.toFixed(1)} chips on average relative to folding. You win ${miss} / ${value+miss} = ${pct(m.eq)}. You need ${bet} / ${100+2*bet} = ${pct(m.need)}.</p>
 <p>${wide?'A wide entry range may include many passive calls.':'Even a selective player can arrive here with missed draws.'} Use the combinations that actually bet this river.</p>
 ${btn('Next spot','newDrill()',true)} ${btn('Inspect in lab','inspectRange()')}`}
 </section>
 <section><small>BUILD A RANGE</small><h2>What changes the call?</h2>
 ${answer===undefined?'<p>Make a decision first. Then vary the number of bluffs to find where your decision changes.</p>':`
 <label>MISSED DRAWS<input type=range min=0 max=8 value=${miss} id=bluffs oninput="updateRange()"></label><div id=impact></div>`}
 <h3>Practice reading a table</h3>
 ${lessons.slice(8,14).map(([t],i)=>'<div class=line>'+btn((state.quiz[i+8]?'✓ ':'')+t,'page(1,'+(i+8)+')')+'</div>').join('')}
 </section></div>`
 if(answer!==undefined)updateRange()
}
function updateRange(){
 const b=+$('bluffs').value,m=riverMath(drill.value,b,drill.bet)
 $('impact').innerHTML='<h3>'+b+' bluffs · '+pct(m.eq)+' equity</h3><p>Call EV '+m.ev.toFixed(1)+' chips · '+(Math.abs(m.ev)<1e-6?'Break even':m.ev>0?'Call':'Fold')+'</p><p class=note>'+m.range+'</p>'
}
function inspectRange(){
 const m=riverMath(drill.value,+$('bluffs').value,drill.bet)
 page(2,drillHero.join(' '),drillBoard.join(' '),100+drill.bet,drill.bet)
 $('range').value=m.range;calculate()
}
function riverAnswer(call){
 if(drill.answer!==undefined)return
 drill.answer=call
 const stats=state.riverQuiz??=[0,0]
 stats[1]++
 if(call===(riverMath(drill.value,drill.miss,drill.bet).ev>0))stats[0]++
 save();drills()
}
function defensePanel(size){
 const rows=names.slice(1).map((name,j)=>{
  const hands=blindDefense(g.observations||[],j+1,size)
  const played=hands.filter(r=>r.a!=='fold').length
  const raised=hands.filter(r=>r.a==='raise').length
  return hands.length?`<details><summary>${name} · defended ${counts(played,hands.length)} · ${raised} re-raises</summary>
  ${hands.map(r=>'<div class=line>#'+r.num+' · '+r.pos+' opened '+r.size.toFixed(1)+' BB · '+pct(r.price)+' raw price · you chose '+r.a+'</div>').join('')}</details>`:''
 }).join('')
 return `<h3>Your big blind defense</h3><p>Against first-in opens of 2–3 BB with no other callers. Excludes all-ins. Compare similar positions, stacks and holdings before changing strategy.</p>${rows||'<p>No qualifying hands at this table size yet.</p>'}`
}
function revealFeedback(){
 return Object.entries(g.predictions||{}).map(([id,p])=>{
  const shown=g.observations.at(-1).shown[id]
  return '<div class=line>'+names[id]+' · '+handTypes[p.type]+' → '+(shown?(handType(shown)===p.type?'Matched':'Shown '+handTypes[handType(shown)]):'Unshown, no score')+'</div>'
 }).join('')
}
