const $=id=>document.getElementById(id),main=document.querySelector('main')
const webEdition=document.documentElement?.dataset?.edition==='web'
let savedRiver,savedTurn,turnBase,storageIssue='',writeBlocked=false
// Completed hands are immutable and newest first. Persist the older tail
// once, separately from mutable table state. Every full save is readable
// until a later save publishes a committed batch. Keep the complete list
// available to coaching, reports, imports and exports.
const historyPages=[]
let archivedCount=0,writingPage=null,archiveDisabled=false
function historyTransaction(mode,work){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('river_completed_hands',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('pages')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result
   try{
    const tx=db.transaction('pages',mode)
    const result=work(tx.objectStore('pages'))
    tx.oncomplete=()=>resolve(result)
    tx.onabort=()=>reject(tx.error)
   }catch(error){reject(error)}
   finally{db.close()}
  }
 })
}
function archiveCompleted(){
 const hands=state.hands,end=hands.length-archivedCount
 if(end<48||writingPage||archiveDisabled||writeBlocked||typeof indexedDB==='undefined')return
 const rows=hands.slice(16,end),key=crypto.randomUUID()
 writingPage=historyTransaction('readwrite',store=>store.add(JSON.stringify(rows),key)).then(()=>{
  if(writeBlocked||hands!==state.hands||hands.at(-archivedCount-rows.length)!==rows[0]){
   return historyTransaction('readwrite',store=>store.delete(key))
  }
  historyPages.unshift({key,count:rows.length})
  archivedCount+=rows.length
  // Publish immediately, even if the player stops between hands.
  if(!save()){
   historyPages.shift()
   archivedCount-=rows.length
   return historyTransaction('readwrite',store=>store.delete(key))
  }
 }).catch(()=>{archiveDisabled=true}).finally(()=>{writingPage=null})
}
async function restorePages(data){
 const pages=data.historyPages
 const reads=await historyTransaction('readonly',store=>pages.map(p=>store.get(p.key)))
 const tail=reads.flatMap((request,i)=>{
  const rows=JSON.parse(request.result)
  if(!Array.isArray(rows)||rows.length!==pages[i].count||rows.some(h=>!Array.isArray(h?.events)))throw Error('Invalid hand page')
  return rows
 })
 data.hands=data.hands.concat(tail)
 historyPages.push(...pages)
 archivedCount=tail.length
 delete data.historyPages
}
// The notebook and History share completed actions. A seat transfer
// replaces the affected action array, leaving the original transcript intact.
const eventSources=new WeakMap()
function expandNotebook(data){
 const rows=data.game?.observations
 if(!rows?.some(row=>row.eventSource))return
 const byId=new Map(data.hands.map(hand=>[hand.id,hand]))
 for(const row of rows)if(row.eventSource){
  const source=byId.get(row.eventSource)
  if(!source||source.num!==row.num)throw Error('Missing hand for notebook')
  row.events=source.events
  eventSources.set(row.events,source.id)
  delete row.eventSource
 }
}
function fullSaveJSON(base){
 const data={...state,turnBase:base}
 if(archivedCount){
  data.historyPages=historyPages
  data.hands=state.hands.slice(0,-archivedCount)
 }
 if(g?.observations?.length>=32){
  data.game={...g,observations:g.observations.map(row=>{
   const eventSource=eventSources.get(row.events)
   return eventSource?{...row,events:undefined,eventSource}:row
  })}
 }
 return JSON.stringify(data)
}
// Long events keep a complete save at each deal and settlement. Between
// them only the live game changes. A unique base ties each checkpoint to
// exactly one full save, even if the browser exits before cleanup.
function readProgress(full,turn){
 const data=JSON.parse(full)
 if(data?.turnBase&&turn){
  const checkpoint=JSON.parse(turn)
  if(checkpoint.base===data.turnBase){
   if(!data.game||checkpoint.game?.num!==data.game.num||
      checkpoint.game.field?.id!==data.game.field?.id)throw Error('Invalid checkpoint')
   data.game={...checkpoint.game,observations:data.game.observations}
  }
 }
 return data
}
function storageChanged(){
 return localStorage.river!==savedRiver||localStorage.riverTurn!==savedTurn
}
function recoveryJSON(){
 try{
  const data=readProgress(savedRiver,savedTurn)
  if(data.historyPages){
   const n=data.historyPages.reduce((sum,p)=>sum+p.count,0)
   if(n>archivedCount)return savedRiver
   data.hands=data.hands.concat(state.hands.slice(-n))
   delete data.historyPages
  }
  expandNotebook(data)
  return JSON.stringify(data)
 }
 catch{return savedTurn?JSON.stringify({savedRiver,savedTurn}):savedRiver}
}
function loadRiver(){
 const empty={hands:[],quiz:{}}
 try{savedRiver=localStorage.river;savedTurn=localStorage.riverTurn}
 catch{storageIssue='Storage is unavailable. You can practice temporarily. Export hands before leaving.';return empty}
 if(savedRiver===undefined)return empty
 try{
  const data=readProgress(savedRiver,savedTurn)
  if(!Array.isArray(data?.hands)||!data.quiz||typeof data.quiz!=='object'||
    data.hands.some(h=>!h||!Array.isArray(h.events)||!Array.isArray(h.hole)||!Array.isArray(h.board)))throw Error()
  if(!data.historyPages)expandNotebook(data)
  turnBase=data.turnBase
  delete data.turnBase
  return data
 }catch{
  writeBlocked=true
  storageIssue='This save could not be read. It has been preserved. Download a copy before resetting.'
  return empty
 }
}
// A separate history snapshot can update the review cache without ever
// resuming a table, advancing its clock or writing the active save.
const rescoreOnly=typeof location!=='undefined'&&location.hash==='#rescore'
let state=loadRiver(),g=rescoreOnly?null:state.game
function showMenu(){
 const dialog=document.createElement('dialog')
 dialog.className='riverMenu'
 const groups=[['Play',0,8,10,7],['Learn',11,1,2,5],['Review',3,4,6],['This device',9,12]]
 dialog.innerHTML='<div class="row spread"><strong>♠ River</strong><button id=closeMenu>Close</button></div>'+groups.map(([label,...items])=>
  '<h3>'+label+'</h3><div class=two>'+items.filter(i=>i!==6||!webEdition).map(i=>'<button data-page="'+i+'">'+pages[i]+'</button>').join('')+'</div>').join('')
 document.body.append(dialog)
 dialog.onclick=e=>{
  if(e.target.id==='closeMenu')dialog.close()
  if(e.target.dataset.page!==undefined){dialog.close();page(Number(e.target.dataset.page))}
 }
 dialog.onclose=()=>dialog.remove()
 dialog.showModal()
}
function storageNotice(message){
 storageIssue=message
 const banner=$('saveWarning')
 if(banner){
  banner.hidden=!message
  banner.innerHTML=message?message+' <button onclick="page(12)">Manage data</button>':''
 }
}
function staleSession(){
 writeBlocked=true
 stopClock()
 paused=true
 syncRoomTimer()
 storageNotice('Another tab changed your progress. This tab cannot overwrite it. Export any unsaved hands, then reload.')
}
// During betting and the runout, completed hands and notebook observations
// are unchanged. Reuse their JSON only within that hand. Settlement can
// reassign seats in old observations, so every ordinary save invalidates it.
let handSnapshot
function actionSaveJSON(){
 const {hands,game,...rest}=state
 const {observations,...live}=game
 if(!Array.isArray(observations))return JSON.stringify(state)
 if(handSnapshot?.game!==game||handSnapshot.num!==game.num||
    handSnapshot.hands!==hands||handSnapshot.count!==hands.length||
    handSnapshot.observations!==observations||handSnapshot.seen!==observations.length){
  handSnapshot={game,num:game.num,hands,count:hands.length,observations,seen:observations.length,
   history:JSON.stringify(hands),notebook:JSON.stringify(observations)}
 }
 // Keep one atomic localStorage write with the original save schema.
 function append(object,fields){
  const json=JSON.stringify(object)
  return json.slice(0,-1)+(json==='{}'?'':',')+fields+'}'
 }
 const current=append(live,'"observations":'+handSnapshot.notebook)
 return append(rest,'"game":'+current+',"hands":'+handSnapshot.history)
}
function save(inHand=false,deferResults=false){
 if(rescoreOnly)return false
 if(!inHand){handSnapshot=undefined;turnBase=undefined}
 state.game=g
 if(writeBlocked)return false
 try{
  if(storageChanged()){staleSession();return false}
  if(!inHand&&!deferResults)backupResults()
  if(inHand&&turnBase&&g?.field&&!g.saved){
   const {observations,...game}=g
   const turn=JSON.stringify({base:turnBase,game})
   try{localStorage.riverTurn=turn}
   catch{
    // A second key may not fit near quota. Retry a single complete save
    // without discarding the last valid checkpoint.
    turnBase=undefined
    return save(true)
   }
   savedTurn=turn
  }else{
   // Only clear the previous checkpoint after the full write succeeds.
   const base=!inHand&&g?.field&&!g.saved&&g.num>=32
     ?crypto.randomUUID():undefined
   const next=inHand&&!archivedCount?actionSaveJSON():fullSaveJSON(base)
   localStorage.river=next
   savedRiver=next
   if(!inHand&&deferResults)backupResults()
   turnBase=base
   if(savedTurn!==undefined){
    try{localStorage.removeItem('riverTurn')}catch{return true}
    savedTurn=undefined
   }
  }
  if(storageIssue)storageNotice('')
  return true
 }catch{
  storageNotice('Progress is not saving. Storage is full or blocked. Export your hands before leaving.')
  return false
 }
}
window.addEventListener?.('storage',event=>{
 if(rescoreOnly)return
 if((event.key==='river'||event.key?.startsWith('riverResult.'))&&$('bankHistory'))bankrollPage()
 if(event.key!=='river'&&event.key!=='riverTurn'&&event.key!==null)return
 if(storageChanged())staleSession()
})
const names=['You','Mira','Otis','Kai','Lea','Ash','Dev','Nia','Jin']
const display=(cs,n=0)=>cs.map(c=>'<span class="card '+('hd'.includes(c[1])?'red':'')+'">'+c[0]+'♣♦♥♠'[suits.indexOf(c[1])]+'</span>').join('')+'<span class="card empty"></span>'.repeat(Math.max(0,n-cs.length))
const btn=(label,fn,p=false)=>`<button class="${p?'primary':''}" onclick="${fn}">${label}</button>`
const pages=['Table','Lessons','Hand lab','History','Style','Read drills','Recordings','Bankroll','Friends','Profile','Circuit','Training','Data']
function page(i,...args){
 if(webEdition&&i===6)i=3
 if(i!==0)selectedSeriesEvent=null
 silenceTable();stopClock();if(tableOpen&&g?.field)save();tableOpen=i===0
 if(!tableOpen){syncRoomTimer();tableBlocks.clear()}
 const nav=document.querySelector('nav')
 const compact=[0,11,8]
 if(!compact.includes(i))compact[1]=i
 const items=pages.map((p,k)=>webEdition&&k===6?'':btn(p,'page('+k+')',i===k))
 nav.innerHTML='<div class=fullNav>'+items.join('')+'</div><div class=miniNav>'+compact.map(k=>items[k]).join('')+'<button aria-haspopup=dialog onclick="showMenu()">More ▾</button></div>'
 ;[table,study,lab,historyView,styleView,drills,recordings,bankrollPage,friendsPage,profileView,seriesView,rivalTrainingView,dataView][i](...args)
 for(const item of nav.querySelectorAll?.('.primary')||[])item.setAttribute('aria-current','page')
 document.title=pages[i]+' · River'
 window.scrollTo(0,0)
}
const title=(a,b)=>'<small>'+a+'</small><h1>'+b+'</h1>'
const street=b=>['Preflop','','','Flop','Turn','River'][b.length]
const pct=x=>Math.round(1000*x)/10+'%'
function log(events,index){
 const actors=state.hands[index]?.players
 return events.map((e,k)=>`<div class=line>${street(e.b)} · ${index===undefined?names[e.i]:e.i?safeText(actors?.[e.i]||'Opponent '+e.i):'You'} ${e.bba?'BB ante':e.ante?'ante':e.a==='raise'&&e.b.length&&!e.cost?'bet':e.a}${e.to?' to '+e.to:e.x?' '+e.x:''}${e.timeout?' · timed out':''}
 ${index!==undefined&&!e.i&&e.a!=='post'&&(state.hands[index]?.variant!=='crazy'||e.b.length>=4)?btn('Review','review('+index+','+k+')'):''}</div>`).join('')
}
function hint(){
 let {cost}=options(g)
 const bettor=g.events.findLast(e=>e.a==='raise'&&e.b.length===g.board.length)
 const size=groupSize(g.order.length)
 const ante=g.events.find(e=>e.bba)
 const paid=g.paid.map((x,i)=>i===ante?.i?x-ante.x:x)
 const cap=paid[0]+cost
 const eligible=sum(paid.map(x=>Math.min(x,cap)))+(ante?.x||0)
 const sample=bettor?profile(g.observations||[],bettor.i,size):null
 $('answer').textContent=cost?'You need '+pct(cost/(eligible+cost))+' if this call closes the action with no further bets. Consider raises behind and future costs.':'Checking is free. Before betting, identify worse hands that call or better ones that fold.'
 if(cost&&bettor?.i&&(!g.variant||g.variant==='holdem')){
  const s=sample
  $('answer').textContent+=' '+names[bettor.i]+' · '+(g.board.length===0?
   'First-in opens '+counts(s.open,s.first)+'. Re-raises '+counts(s.three,s.vs)+'. Compare the current action with the matching sample.':
   'Bet when free '+counts(s.bet,s.choices)+'. River bets when free '+counts(s.riverBets,s.river)+'. Which missed draws would take this line?')
  $('answer').textContent+=' '+assessPlan(s,g.plans?.[bettor.i]||0,size)
 }
}
const lessons=[
 ['Price a call','Divide the call by the final pot, including your call. Count only chips you can win. Earlier investments are sunk.','River pot is 600 after a bet. It costs 200 to call. What equity breaks even?',['33%','25%','20%'],1,'200 / 800 = 25%. At 30% equity a call gains 40 chips on average.'],
 ['Count clean outs','On the turn you know six cards. Divide clean outs by 46. Discount cards that also make your opponent a stronger hand.','Nine clean flush outs, one card left. No other way to win. Call a pot-sized shove?',['Call','Fold'],1,'9 / 46 is about 19.6%. A pot-sized bet requires 33.3%.'],
 ['Use position','On the button you act last after the flop. With fewer players left to wake up with a strong hand, more opens become attractive.','At 40 BB with similar opponents, where should your unopened range usually be wider?',['Button','Under the gun'],0,'From early position you must get through more players and often play out of position.'],
 ['Measure effective stacks','In a heads-up pot, the shorter remaining stack limits future betting. Divide it by the pot for the stack-to-pot ratio (SPR).','You have 45 BB, villain has 12 BB and the flop pot is 6 BB. What is the SPR?',['7.5','9.5','2'],2,'12 / 6 = 2. There is little room for multiple large bets.'],
 ['Protect bubble equity','The independent chip model (ICM) estimates payouts from stacks. Losing chips can cost more prize equity than winning the same amount adds.','Three players remain. Two identical tickets. You and the leader have 40 BB each, third has 1 BB. Risk everything calling a fair flip for a tiny chip edge?',['Fold','Call'],0,'Surviving the short stack is highly valuable. Doubling cannot earn a second ticket.'],
 ['Size a bluff','For a zero-equity river bluff, break-even folds equal risk divided by risk plus reward. Choose blockers that remove calls and leave folds.','Bet 300 into 600 with no showdown value. How often must they fold to break even?',['50%','25%','33.3%'],2,'300 / 900 = 33.3%. If they call too often, reduce bluffs and value bet more.'],
 ['Read combinations','A bluff catcher beats bluffs and loses to value. Weight combinations by how often they take this line.','A pot-sized river bet represents eight value combos and two bluffs, equally likely. Your hand beats only bluffs.',['Call','Fold'],1,'You win 20%, below the 33.3% required. Look for missed draws before calling.'],
 ['Plan a short-stack shove','A shove can win uncontested. A call cannot. Account for opponent coverage, payout jumps and players behind.','You risk 10 BB to steal 2.5 BB. If always beaten when called, what fold rate breaks even?',['80%','50%','25%'],0,'10 / 12.5 = 80%. Real hands retain equity when called, reducing the required folds in chip terms.'],
 ['Separate loose from aggressive','Voluntary entry includes limps and calls. Preflop raise frequency shows how often a player takes the initiative. Compare both before assigning a range.','On a six-handed table, Sam enters 31 of 60 hands, raises 4 and calls 14 of 19 postflop bets. What exploit would you test?',['Call every large river bet','Value bet good pairs more often','Bluff more rivers'],1,'Frequent calls can pay off thinner value. The rare raises deserve a separate range. Check which sizes they call.'],
 ['Defend against a wide opener','Compare like positions and prices. A player can be tight early and aggressive on the button.','At 35 BB you face a 2 BB button open in the big blind. No payout pressure. One player opened 16 of 24 buttons, another 4 of 24. Against whom can you test more marginal suited defenses?',['The frequent opener','The selective opener','Both equally'],0,'The price is the same. A wider opening range often gives your marginal holdings more equity. Avoid transferring this read to an early-position shove.'],
 ['Avoid showdown bias','You see only the hands that were exposed. Strong hands often reach showdown and successful bluffs often stay hidden.','A player bet 12 rivers. You saw two showdowns, both sets. What can you conclude?',['They never bluff','They bluff ten times','Both sets are possible value hands'],2,'The other ten hands remain unknown. Record sizes and lines and update gradually.'],
 ['Update a read','A shown hand can disprove a strict range assumption without revealing how often that hand is played.','A previously quiet opponent opens UTG and shows 76s at showdown. What changes?',['Add some suited connectors as a possibility','Treat every open as weak','Ignore the evidence'],0,'Record position, stack and sizing. Test the impact of a few additional combos before making a large change.'],
 ['Respond to overfolding','A pure bluff risking 40 to win 100 needs 40 / 140 or 28.6% folds. Match the board, street and price when estimating folds.','On similar dry flops a player folded 12 of 18 times to small bets. Which experiment fits?',['Always shove the river','Try more small flop bluffs with backdoors','Stop bluffing'],1,'Small bets may buy enough folds. Backdoors add ways to improve. Reassess if they start raising.'],
 ['Watch the sample size','Two calls in two chances can happen by luck. Track opportunities and keep separate notes as the table shrinks.','Your opponent entered four straight hands after the table became heads-up. What is the best next step?',['Label them loose at six-max','Call their next shove','Collect more heads-up decisions'],2,'Heads-up play naturally involves wider ranges. Compare similar situations before making a large adjustment.'],
 ['Budget the whole entry','A practice cap applies to the buy-in plus the fee. Recalculate it after each event. A cap helps you plan your practice and cannot guarantee a profit.','Your virtual balance is $520. Your chosen target is 2%. Which is the largest listed entry within budget?',['$5 + $0.50','$10 + $1','$20 + $2'],0,'The cap is $10.40. The $11 entry would exceed it. A larger prize pool does not change the entry cost.'],
 ['Measure tournament returns','Compare cash prizes with total entry costs. Deposits change the available balance but do not improve tournament returns.','You entered ten $10 + $1 events, won $132 in prizes and added $50 in practice funds. What is your tournament ROI?',['32%','20%','65%'],1,'Your net result is $132 − $110 = $22. Divide by $110 to get 20%. Ten tournaments are too few to estimate a reliable long-run rate.'],
 ['Defend a small flop bet','Look for hands with clean outs, backdoors, or enough showdown value to continue at this price. Account for future bets and position.','On the flop you face 30 into 100. Which is the better way to work on frequent folds?',['Call every two-overcard hand','Review draws and marginal made hands at the same price','Ignore the bet size'],1,'The immediate price is 30 / 160, or 18.75%. Compare how well each hand realizes equity as the board changes.'],
 ['Build a river defense','Review similar hands and identify the weakest calls and strongest folds. Use price, credible bluffs, blockers, and payout pressure.','A rival noticed that you fold often to half-pot river bets. What adjustment should you test first?',['Call every pair','Call with selected bluff catchers when the range supports it','Raise every river'],1,'At half pot you need 25% equity. Test one close hand class in similar low-pressure situations and track what you learn.']
]
function study(i=0){
 let [t,p,q,a]=lessons[i]
 main.innerHTML=title('COURSE  /  '+Object.values(state.quiz).filter(Boolean).length+' OF '+lessons.length+' PASSED',t)+`<div class=grid><section><p>${p}</p><h3>${q}</h3><div class=row>${a.map((v,j)=>btn(v,'grade('+i+','+j+')')).join('')}</div><div id=answer></div></section><section>${lessons.map(([v],j)=>'<div class=line>'+btn((state.quiz[j]?'✓ ':'')+v,'study('+j+')',j===i)+'</div>').join('')}</section></div>`
}
function grade(i,j){
 let ok=lessons[i][4]===j
 state.quiz[i]=ok;save()
 $('answer').innerHTML=(ok?'Correct. ':'Try again. ')+lessons[i][5]+'<p>'+btn('Next lesson','study('+((i+1)%lessons.length)+')')+'</p>'
}
function review(i,k){
 let h=state.hands[i],e=h.events[k]
 if(h.variant==='omaha'){
  omahaLab()
  $('omahaFirst').value=h.hole.join(' ')
  $('omahaSecond').value=Object.values(h.shown||{})[0]?.join(' ')||''
  $('omahaBoard').value=e.b.join(' ')
  $('omahaPot').value=e.pot
  $('omahaCost').value=e.cost
  $('omahaStack').value=e.stack
  return
 }
 page(2,h.hole.join(' '),e.b.join(' '),e.pot,e.cost,e.a)
 $('answer').innerHTML=decisionPanel(h,k)
}
function lab(h='As Kh',b='Ah 7c 2d',pot=600,cost=200,action=''){
 main.innerHTML=title('HEADS-UP APPROXIMATION  /  CHIP EV','Hand lab')+`<div class=grid><section><div id=preview></div>
 ${[['hole','Your cards',h],['board','Board · leave blank preflop',b],['range','Opponent range · blank = random',''],['pot','Eligible pot including their bet',pot],['cost','Cost to call',cost]].map(([id,label,v])=>`<label>${label}<input id=${id} value="${v}" placeholder="${id==='range'?'AA KK AKs AKo QhJh':''}"></label>`).join('')}
 ${btn('Calculate equity','calculate()',true)} ${btn('Omaha rules lab','omahaLab()')}</section><section><small>${action?'RECORDED · '+action.toUpperCase():'STUDY A SPOT'}</small><div id=answer>Estimate your equity first, then check it against a range.</div><p>Each legal combination is equally likely. Use high rank first, s for suited and o for offsuit. Try a tighter range to see if your decision changes.</p><p>Assumes one opponent, no future bets, no rake or payout pressure. Adjust imported pots for side pots. Raises require separate analysis.</p></section></div>`
 preview()
}
function omahaLab(){
 main.innerHTML=title('POT-LIMIT OMAHA','Omaha rules lab')+`<div class=grid>
 <section><h2>Compare a showdown</h2><p>Enter two four-, five- or six-card hands and a five-card board. Use cards like As Kh.</p>
 <label>First hand<input id=omahaFirst value="As Ah 8s 7s"></label>
 <label>Second hand<input id=omahaSecond value="Ks Kd 6h 5h"></label>
 <label>Board<input id=omahaBoard value="Ac Kc 2c 3d 9s"></label>
 ${btn('Compare hands','compareOmaha()',true)}
 <p id=omahaResult role=status></p>${btn('Hold’em lab','lab()')}</section>
 <section><h2>Maximum pot-limit action</h2>
 <label>Pot including the bet you face<input id=omahaPot type=number min=0 step=1 value=150></label>
 <label>Cost to call<input id=omahaCost type=number min=0 step=1 value=50></label>
 <label>Chips behind<input id=omahaStack type=number min=0 step=1 value=500></label>
 ${btn('Calculate maximum','calculatePotLimit()')}<p id=omahaLimit role=status></p></section></div>`
}
function compareOmaha(){
 const result=$('omahaResult')
 try{
  const winner=omahaShowdown(cards($('omahaFirst').value),cards($('omahaSecond').value),cards($('omahaBoard').value))
  result.textContent=winner===0?'Split pot.':(winner>0?'First':'Second')+' hand wins.'
 }catch(error){result.textContent=error.message}
}
function calculatePotLimit(){
 const result=$('omahaLimit')
 try{
  const fields=['omahaPot','omahaCost','omahaStack'].map(id=>$(id).value)
  const [pot,cost,stack]=fields.map(value=>value.trim()===''?NaN:Number(value))
  const maximum=potLimitMaximum(pot,cost,stack)
  result.textContent=maximum<=cost?'Up to '+maximum+' chips to call. No raise available.':
   'You can put in up to '+maximum+' more chips, including the call. Minimum raise rules still apply.'
 }catch(error){result.textContent=error.message}
}
function preview(){
 $('preview').innerHTML=display(cards($('hole').value))+' &nbsp; '+display(cards($('board').value))
}
function calculate(){
 try{
 let p=Number($('pot').value),c=Number($('cost').value)
 if(!(p>0&&c>=0&&Number.isFinite(p+c)))throw Error('Check pot and cost')
 let h=cards($('hole').value),b=cards($('board').value),eq=equity(h,b,$('range').value)
 preview()
 let ev=eq*(p+c)-c
 $('answer').innerHTML='<h2>'+pct(eq)+' equity</h2>'+(b.length===5?'Exact river enumeration':'5,000 simulations · allow about ±1.4 points')+'<p>'+(c?'Need '+pct(c/(p+c))+' · Call EV '+ev.toFixed(1)+' chips. '+(Math.abs(ev)<(b.length===5?1e-8:.015*(p+c))?'Close decision.':ev>0?'Calling beats folding.':'Folding beats calling.'):'Check is free. Compare worse calls with better folds before betting.')+'</p>'
 }catch(e){$('answer').textContent=e.message}
}
function historyView(){
 main.innerHTML=title('LOCAL ARCHIVE','Hand history')+(webEdition?'':videoPanel())+`<section><label>Import file<input type=file accept=".json,.txt,.log" onchange="loadHistoryFile(this)"></label>
 <label>History text or JSON<textarea id=raw placeholder="Paste history text, River JSON or a Friends export"></textarea></label><label>Text import source<select id=textHandSource><option value=History>Hand history</option><option value=Gambit>Gambit</option></select></label>
 ${btn('Import','ingest()',true)} ${btn('Export hands','backup()')}<p id=answer role=status></p></section>
 <section><h2>Filter hands</h2><div class=two>
 <label>Source<select id=historySource onchange="renderHistory()"><option value="">All sources</option></select></label>
 <label>Tournament ID<input id=historyTournament oninput="renderHistory()"></label>
 <label>Hand number<input id=historyNumber type=number min=1 step=1 oninput="renderHistory()"></label>
 <label>Player<input id=historyPlayer oninput="renderHistory()"></label>
 <label>Busted player<input id=historyBusted oninput="renderHistory()"></label></div>
 <p>Older hands may be missing tournament or elimination details.</p></section><div id=historyHands></div>`
 renderHistory()
}
async function loadHistoryFile(input){
 const file=input.files[0],raw=$('raw'),status=$('answer')
 if(!file)return
 if(file.size>8*1024*1024){status.textContent='Choose a hand file under 8 MB.';return}
 try{
  const text=await file.text()
  if(input.files[0]===file&&$('raw')===raw)raw.value=text
 }catch{
  if($('answer')===status)status.textContent='Could not read this file. Try selecting it again.'
 }
}
function renderHistory(limit=50){
 const source=$('historySource'),selected=source.value||''
 const sources=[...new Set(state.hands.map(hand=>hand.source).filter(value=>typeof value==='string'))].sort()
 source.innerHTML='<option value="">All sources</option>'+sources.map(name=>'<option>'+safeText(name)+'</option>').join('')
 source.value=selected
 const filters={
  source:selected,tournament:$('historyTournament').value?.trim(),number:$('historyNumber').value,
  player:$('historyPlayer').value?.trim(),busted:$('historyBusted').value?.trim()
 }
 const matches=matchingHistory(state.hands,filters)
 $('historyHands').innerHTML='<p>'+matches.length+' matching hands</p>'+matches.slice(0,limit).map(({hand:h,index})=>{
  const player=i=>safeText(h.players?.[i]||(i===0?'You':'Seat '+i))
  const receipts=handReceipts(h).map(({i,x})=>`<div class=line>Uncalled bet returned · ${player(i)} received ${x}</div>`).join('')
  const busts=bustedSeats(h).map(player)
  return `<details><summary>${safeText(h.source)}${Number.isSafeInteger(h.num)?' #'+h.num:''}${h.variant?' · '+gameName(h.variant):''} · ${safeText(h.hole.join(' '))} / ${safeText(h.board.join(' '))} · ${safeText(h.net??'Imported')}</summary>
  ${typeof h.tournament==='string'?'<p>Tournament · '+safeText(h.tournament)+'</p>':''}
  ${h.source==='Gambit'?btn('Coach this hand','openGambitCoach('+index+')'):''}${log(h.events,index)}${receipts}${busts.length?'<div class=line>Busted · '+busts.join(', ')+'</div>':''}</details>`
 }).join('')+(matches.length>limit?btn('Show more hands','renderHistory('+(limit+50)+')'):'')
}
function backup(){
 downloadRiver(JSON.stringify(state.hands),'river-hands.json')
}
let historyImportPending=false
async function ingest(){
 if(historyImportPending)return
 historyImportPending=true
 const status=$('answer')
 let spectatorSkips=0,duplicates=0
 try{
 const t=$('raw').value.trim(),json=t.startsWith('[')
 if(!t)throw Error('Select a hand file or paste hand history text first.')
 if(t.length>8*1024*1024)throw Error('Import up to 8 MB at a time.')
 if(t.startsWith('{'))throw Error('Choose an exported hand list. Recovery files cannot be imported here.')
 let rows=json?JSON.parse(t):extract(t)
 if(Array.isArray(rows)&&rows.length>5000)throw Error('Import up to 5,000 hands at a time.')
 if(!json&&!rows.length)throw Error('No hands recognized. Include a hand number, your cards and actions.')
 if(!json&&$('textHandSource')?.value==='Gambit')rows=rows.map(hand=>({...hand,source:'Gambit'})).reverse()
 if(!Array.isArray(rows)||rows.some(h=>!h||typeof h!=='object'))throw Error('Invalid hand archive')
 const friends=rows.some(h=>h?.game)
 if(friends){
  if(!rows.every(h=>h?.game))throw Error('Import Friends and solo archives separately.')
  rows=await Promise.all(rows.map(importFriendsHand))
  spectatorSkips=rows.filter(h=>h===null).length
  rows=rows.filter(Boolean).sort((a,b)=>b.num-a.num)
 }
 const ids=new Set(state.hands.map(h=>h.id)),newRows=[]
 for(let h of rows){
 if(ids.has(h.id)){duplicates++;continue}
 const valid=a=>Array.isArray(a)&&a.every(c=>deck().includes(c))
 if(typeof h.id!=='string'||!valid(h.hole)||!(h.variant==='crazy'?[2,3]:[h.variant==='omaha'?4:2]).includes(h.hole.length)||!valid(h.board)||![0,3,4,5].includes(h.board.length)||new Set([...h.hole,...h.board]).size!==h.hole.length+h.board.length||!Array.isArray(h.events)||!h.events.length||!h.events.every(e=>valid(e.b)&&e.b.every((c,i)=>h.board[i]===c)&&['post','bet','raise','call','fold','check'].includes(e.a)&&[e.x,e.pot??0,e.cost??0,e.to??0,e.i].every(v=>Number.isFinite(v)&&v>=0)))throw Error('Invalid hand record')
 if(!validHistoryMetadata(h))throw Error('Invalid hand details. Check hand numbers, seats, cards and payouts.')
 h.source=['Practice','Friends','Gambit','History'].includes(h.source)?h.source:'Device'
 h.events.forEach(e=>{e.cost??=0;e.pot??=0})
 if(!Number.isFinite(h.net))delete h.net
 ids.add(h.id);newRows.push(h)
 }
 if(newRows.length){
  state.hands.unshift(...newRows)
  if(!save()){
   state.hands.splice(0,newRows.length)
   status.textContent='Storage is full or blocked. Your import input is still here.'
   return
  }
 }
 if(newRows.length)rebuildPressureHistory(state.hands)
 if($('answer')===status){
  renderHistory()
  status.textContent=newRows.length+' new hands · '+duplicates+' duplicates · '+spectatorSkips+' spectator hands skipped.'
 }
 }catch(e){status.textContent=e.message}
 finally{historyImportPending=false}
}
function riverEvidence(source){
 const groups=riverReview(state.hands,source)
 if(!groups.length)return '<section><h2>River fold review</h2><p>No eligible river decisions yet.</p></section>'

 // Match the first record for each hand ID, as riverReview does.
 const handIndices=new Map()
 state.hands.forEach((hand,index)=>{
  if(hand.source===source&&Array.isArray(hand.order)&&hand.order.includes(0)&&!handIndices.has(hand.id)){
   handIndices.set(hand.id,index)
  }
 })
 const tableLabels={2:'2 players',3:'3 players',4:'4–6 players',7:'7+ players'}
 const evidence=groups.map(group=>{
  const [low,high]=group.band.map(pct)
  const checked=group.checked?'You checked first':'You faced the bet without checking first'
  const status=group.signal
   ? 'Potential overfolding. Opponents may bluff more if they expect enough folds to make those bets profitable. Before widening your calls, check the pot odds, consider which value hands and bluffs your cards block, and assess how many credible bluffs your opponent can have.'
   : group.n<20?'Small sample. At least 20 comparable decisions are needed.':'No overfolding signal in this group.'
  const first=group.examples[0]
  const challenge=btn('River challenge','riverChallenge('+handIndices.get(first.id)+','+first.index+','+first.price+')')
  const examples=group.examples.slice(0,3).map(example=>{
   const index=handIndices.get(example.id)
   const hand=state.hands[index]
   const label=Number.isSafeInteger(hand.num)?'#'+hand.num:hand.id
   return '<li>'+btn('Review hand '+safeText(label)+' · '+safeText(example.action),'review('+index+','+example.index+')')+'</li>'
  }).join('')
  return `<div class=line><h3>${tableLabels[group.tableGroup]} · ${low} to under ${high} pot</h3>
 <p>${checked}. <strong>${group.folds} / ${group.n} folds</strong> (${pct(group.rate)}).</p>
 <p>${status}</p>${challenge}<ul>${examples}</ul></div>`
 }).join('')
 return '<section><h2>River fold review</h2><p>Comparable decisions against a first river bet with two players still in the hand.</p>'+evidence+'</section>'
}
function styleView(source='Practice'){
 const [patterns,strategy,evidence,total]=state.buddyScores||[0,0,0,0]
 let rows=state.hands.filter(h=>h.source===source&&(!h.variant||h.variant==='holdem')).map(h=>h.events.filter(e=>!e.i&&!e.b.length&&e.a!=='post')).filter(a=>a.length)
 let n=rows.length,v=rows.filter(a=>a.some(e=>['raise','call','bet'].includes(e.a))).length,r=rows.filter(a=>a.some(e=>e.a==='raise')).length
 main.innerHTML=title('HOLD’EM PREFLOP  /  '+n+' HANDS WITH DECISIONS','Playing style')+`<section><small>POKER BUDDY · ${total} BREAKS</small><p>Reads ${patterns}/${total} · Strategy ${strategy}/${total} · Evidence ${evidence}/${total}</p></section><section><div class=row>${['Practice','Friends','Gambit','History','Device'].map(s=>btn(s,"styleView('"+s+"')",source===s)).join('')}</div>
 <h2>Voluntary entry · ${n?pct(v/n):'—'} &nbsp; Preflop raise · ${n?pct(r/n):'—'}</h2>
 <p>${n<50?'Small sample. Treat this as a review prompt. ':''}${v-r} hands entered without raising. ${v&&r/v<.5?'Review passive entries. Separate big blind defenses from first-in limps. Try raising playable hands when first in outside the blinds.':'Review steals by position. Check whether you fold marginal hands early and open more often on the button.'}</p>${btn('Position drill','page(1,2)')}</section>`
 if(source==='Practice'||source==='Friends')main.innerHTML+=riverEvidence(source)
}

function friendsPage(){
 if(webEdition){
  main.innerHTML=title('EXPERIMENTAL · PRIVATE INVITE','Play with a friend')+`<div class=grid><section><h2>Invite up to 17 trusted friends</h2>
  <p>Share one link. Choose 8 or 9 seats and up to 10 tables with bots. Keep the host tab open.</p>
  <details><summary>Privacy &amp; recovery</summary><p>Play chips only. The host and standby can see private game state. River tries direct play first, then an encrypted public relay. Network services see connection metadata.</p></details>
  <a class=hostLink target="_blank" rel="noopener noreferrer" href="peer.html">Open Friends beta ↗</a>
  <p>Export completed hands before closing the table, then import them in History.</p></section><section>${friendDirectory()}</section></div>`
  return
 }
 main.innerHTML=title('PRIVATE PLAY','Play with friends')+`
 <div class=grid><section><small>HOST A TOURNAMENT</small><h2>Invite people on your network</h2>
 <p>Start a private room and open the host table. Enter your name, then copy the invite from the lobby. Choose how many bots to add once everyone has joined.</p>
 <div id=friendControl>Checking room…</div>
 <p><a href="peer.html" target="_blank" rel="noopener">Open direct browser play prototype ↗</a></p>
 <p class=note>Network mode listens on port 8770 using unencrypted HTTP. Use it only on a trusted home network. Anyone with the invitation can join before you start. Keep the host link private.</p>
 </section><section><small>JOIN A GAME</small><h2>Got an invite?</h2>
 <p>Open the link your friend sent. Reload the same tab to reclaim your seat if the connection drops.</p>
 <p>Up to nine players share timed levels. Each player has 20 seconds preflop and 30 seconds postflop. Practice chips only. Your solo bankroll, coaching and recordings stay separate.</p>
 ${friendDirectory()}
 <details><summary>Alternate launcher</summary><p>Open River Friends.command in the River folder. Keep the Terminal window open during play. Control-C stops that room.</p></details></section></div>`
 manageFriends('status')
}
function friendDirectory(){
 const contacts=Array.isArray(state.contacts)?state.contacts:[]
 return `<details class=friendDirectory><summary>Saved friends on this device</summary>
 <label>Name<input id=contactName maxlength=24></label>
 <label>Note<input id=contactNote maxlength=80 placeholder="Optional"></label>
 ${btn('Save friend','saveFriend()')}<p id=contactStatus role=status></p>
 ${contacts.map((contact,index)=>`<div class="line row friendContact"><div><b>${safeText(contact.name)}</b><div>${safeText(contact.note)}</div></div>${btn('Remove','removeFriend('+index+')')}</div>`).join('')}
 </details>`
}
function changeFriendDirectory(change){
 const before=state.contacts
 state.contacts=[...(before||[])]
 change(state.contacts)
 if(!save()){
  state.contacts=before
  $('contactStatus').textContent='Could not save. Your directory is unchanged.'
  return
 }
 friendsPage()
 document.querySelector('.friendDirectory').open=true
}
function saveFriend(){
 const name=$('contactName').value.trim().slice(0,24),note=$('contactNote').value.trim().slice(0,80)
 if(!name)return $('contactStatus').textContent='Enter a name.'
 if((state.contacts||[]).length>=60)return $('contactStatus').textContent='Remove a saved friend before adding another.'
 if((state.contacts||[]).some(contact=>contact.name.toLowerCase()===name.toLowerCase())){
  $('contactStatus').textContent='A friend with that name is already saved.'
  return
 }
 changeFriendDirectory(contacts=>contacts.push({name,note}))
}
function removeFriend(index){
 changeFriendDirectory(contacts=>contacts.splice(index,1))
}
async function manageFriends(action){
 const el=$('friendControl')
 if(!companion){el.textContent='Launch River.command to use the room controls, or open River Friends.command directly.';return}
 if(action==='stop'&&!confirm('End the game for everyone? The tournament cannot be restored.'))return
 el.textContent='Checking room…'
 try{
  pairKey=await (await fetch('/pair',{headers:{'X-River':'studio'}})).json()
  const info=await api('/friends/'+action,{method:'POST'})
  if(info.error)throw Error(info.error)
  if(info.url){
   el.innerHTML='<p class=tip>Room active · '+(info.mode==='lan'?'Private network':'This Mac only')+'</p><div class=row><a class=hostLink target="_blank" rel="noopener noreferrer">Open host table →</a>'+btn('Stop room', "manageFriends('stop')")+'</div><p class=note>Keep River running. Stopping the room clears the tournament.</p>'
   el.querySelector('a').href=info.url
  }else el.innerHTML='<div class=row>'+btn('Host on private network',"manageFriends('lan')",true)+btn('This Mac only',"manageFriends('local')")+'</div>'
 }catch(err){el.textContent=err.message+' Relaunch River.command or use the alternate launcher.'}
}

function riverChallenge(index,eventIndex,price){
 const hand=state.hands[index],event=hand.events[eventIndex]
 const flop=event.b.length!==5,round=street(event.b)
 main.innerHTML=title('REPLAY CHALLENGE','Facing a '+round.toLowerCase()+' bet')+`<section>
 <p>Your cards</p><div>${display(hand.hole)}</div><p>${round+' board'}</p><div>${display(event.b)}</div>
 <p>Pot after the bet · ${event.pot} chips. Cost to call · ${event.cost} chips.</p>
 <label>Immediate break-even equity to call (%)<input id=challengeEquity type=number min=0 max=100 step=any required></label>
 <label>What would justify widening your calling range?
 <select id=challengeReason required><option value="">Choose a reason</option>
 <option value="bluffs">${flop?'I can realize enough equity after accounting for position and future bets':'Enough credible bluffs at this price, given my blockers'}</option>
 <option value="history">My past fold rate alone</option>
 <option value="size">A larger bet, regardless of the range</option></select></label>
 ${btn('Check answers','gradeRiverChallenge('+price+','+flop+')',true)}
 ${btn('Back to Style',"styleView('"+hand.source+"')")} ${btn('Training','page(11)')}
 <p id=challengeMath role=status></p><p id=challengeStrategy role=status></p></section>`
}
function gradeRiverChallenge(price,flop=false){
 const input=$('challengeEquity'),reason=$('challengeReason').value
 $('challengeMath').textContent=input.value===''||!input.validity.valid
  ? 'Equity · Enter a percentage from 0 to 100.'
  : (Math.abs(Number(input.value)-price*100)<=0.05?'Equity · Correct. ':'Equity · Try again. ')+
    'The break-even equity is '+pct(price)+', calculated as the call divided by the pot after calling.'
 const feedback=flop?'Use the immediate price as a starting point. Account for clean outs, position and future bets before continuing.':
  'Compare credible bluffs and value hands at this price, including how your cards affect those combinations.'
 $('challengeStrategy').textContent=!reason?'Strategy · Choose a reason.':(reason==='bluffs'?'Strategy · Correct. ':'Strategy · Try again. ')+feedback
}

function saveRivalReport(){
 state.lastRival={tournament:g.field.id,reads:g.rivalStats?.[0],attempts:g.rival.attempts,place:g.field.result.place,retired:!!g.field.result.exit}
}
let trainingPlanSource='Practice'
let currentTrainingPlan=[]
function drillKey(source,item){return JSON.stringify([source,item.hand.id,item.index])}
function renderTrainingPlan(){
 const source=trainingPlanSource,root=$('personalPlan')
 const choices=['Practice','Friends','Gambit']
 currentTrainingPlan=personalizedPlan(state.hands,source,state.completedDrills)
 const completed=item=>(state.completedDrills||[]).includes(drillKey(source,item))
 const pending=currentTrainingPlan.findIndex(item=>!completed(item))
 const nextIndex=Math.max(0,pending),next=currentTrainingPlan[nextIndex]
 const saved=new Set(state.hands.filter(h=>h.source===source&&(!h.variant||h.variant==='holdem')).map(h=>h.id)).size
 const collect=source==='Practice'?'Play a solo Hold’em hand.':source==='Friends'?'Import a Friends export under History.':'Paste a hand under History and choose Gambit as the text import source.'
 const empty=`<p>No drill available yet. ${collect} Look for a heads-up turn bet you faced and compare the call price with your clean outs.</p>`
 const cards=currentTrainingPlan.map((item,index)=>{
  const featured=index===nextIndex
  const button=featured?(pending<0?'Replay drill':'Start drill'):'Drill hand '+(item.hand.num??'from history')
  const counts=item.countLabel||(item.kind==='limp'?'limps':'folds')
  const alternative=item.kind==='barrel'?'double barrels':item.kind==='value'?'strong hands bet':item.kind==='bluff'?'high cards checked':item.kind==='threeBet'?'3-bets taken':item.kind==='blind'?'defenses taken':item.kind==='sizing'?'bets at least one-third pot':''
  const progress=alternative?' · Recent '+(item.current.n-item.current.folds)+' / '+item.current.n+' '+alternative:''
  const previous=item.prior.n?' · Earlier '+item.prior.folds+' / '+item.prior.n:''
  const adjusts=['fold','turn','blind','sizing'].includes(item.kind)
  const status=item.easing?(adjusts?'Rival pressure paused for this spot':'Fewer flagged choices'):
   (item.rivalNote||adjusts&&item.active)?'Active rival focus':'Review focus'
  return `<div class="trainingPlanItem${featured?' planNext':''}"><small>${featured?(pending<0?'Completed · ':'Up next · '):''}${status}</small><h3>${safeText(item.title)}</h3>
 <p class=planEvidence>${safeText(item.context)} · Recent ${item.current.folds} / ${item.current.n} ${counts}${previous}${progress}</p>
 ${item.current.n<=5?'<p class="planSample note">'+(item.current.n===1?'Only one decision.':'Small sample.')+' Review the hand before drawing conclusions about your play.</p>':''}
 ${item.rivalNote?'<p class=planScore>'+safeText(item.rivalNote)+'</p>':''}${planAccuracy(source,item.kind)}<p>${safeText(item.correction)}</p><p class="planGoal note"><strong>Next time</strong> · ${safeText(item.goal)}</p>
 <div class=row>${btn(button,'openPlanDrill('+index+')',featured)}
 ${featured?'<span class=note>Hand '+safeText(String(item.hand.num??'from history'))+'</span>':''}
 ${completed(item)?'<span class=note>Drill completed</span>':''}</div></div>`
 })
 const featuredCard=cards.splice(nextIndex,1)[0]
 root.innerHTML=`<div class="row spread"><h2>Your training plan</h2>
 <label>Evidence source<select id=planSource onchange="trainingPlanSource=this.value;renderTrainingPlan()">${choices.map(choice=>'<option '+(choice===source?'selected':'')+'>'+choice+'</option>').join('')}</select></label></div>
 <p class=note>${source} · ${saved} saved Hold’em ${saved===1?'hand':'hands'}. Each drill shows recent decisions in similar spots.</p>
 ${next?'<div class=planGrid>'+featuredCard+cards.join('')+'</div>':empty}
 <details><summary>How to read the evidence</summary><p>Frequencies alone can’t tell you whether a play was correct. Quiz scores count your first estimate per hand. The rival uses public betting patterns only.</p></details>
 <details><summary>How do I unlock more drills?</summary><p>Face a heads-up turn bet or reach a heads-up river with the option to bet and trips or better, or high card. ICM needs a new paid solo bubble or final-table hand where one opponent covers your all-in call. Free games have no payout pressure.</p></details>`
}
function openPlanDrill(index){
 const item=currentTrainingPlan[index],source=trainingPlanSource
 if(!item)return
 const storageKey=drillKey(source,item)
 main.innerHTML=title('POKER BUDDY','Training plan drill')+`<section class=tournamentReviewPanel>
 ${btn('Back to training plan','page(11)')}<p>${safeText(item.goal)}</p>${item.field?'<p>'+safeText(item.context)+' · Opponent behind '+item.field[item.villain]+' · Uncalled excess '+item.refund+' · Other stacks '+item.field.filter((s,i)=>i&&i!==item.villain&&s).join(' / ')+' · Payouts in cents '+item.hand.payoutSpot.prizes.slice(0,item.hand.order.length+item.hand.payoutSpot.away.length).join(' / ')+'</p>':''}
 <div id=planDrill></div><div id=planQuestion></div><p id=planDrillStatus role=status></p></section>`
 renderTournamentCoach($('planDrill'),[item.hand],{source,history:state.hands.filter(hand=>hand.source===source),
  assigned:{...item,handIndex:0,tip:item.tip||item.correction},onPracticeComplete:()=>{
   if(!(state.completedDrills||[]).includes(storageKey)){
    const previous=state.completedDrills
    state.completedDrills=[...(previous||[]),storageKey].slice(-200)
    if(!save()){state.completedDrills=previous;return}
   }
   $('planDrillStatus').textContent='Drill completed. Apply the checklist in your next comparable games.'
  }})
 showPlanQuestion(item,storageKey,source)
}
function rivalTrainingView(){
 const report=state.lastRival
 const reviews=report?state.hands.flatMap((hand,i)=>hand.tournament===report.tournament?
  (hand.rival||[]).map(spot=>({hand,i,spot})):[]):[]
 const latest=reviews.slice(0,6)
 const signals=[]
 for(const [game,label] of [['holdem','Hold’em'],['omaha','Omaha'],['crazy','Crazy Pineapple']]){
  for(const [street,name] of [[3,'flop'],[4,'turn'],[5,'river']]){
   const row=report?.reads?.[game+'/lead/'+street]
   if(!row||row.n<6)continue
   const shown=street===5&&row.shown>=4?' Of those shown river bets, '+Number(row.weak)+' ranked in the bottom 35% and '+Number(row.strong)+' in the top 25% against sampled hands on their boards.':''
   signals.push('<p>'+label+' · You bet first on the '+name+' in '+Number(row.bets)+' of '+Number(row.n)+' heads-up opportunities. '+Number(row.shown)+' bets reached showdown.'+shown+'</p>')
  }
 }
 const reportHTML=latest.map(({hand,i,spot})=>{
  const flop=spot.boardSize!==5
  const advice=flop?'Review a suited hand with clean outs or backdoors at this price. Include position and future bets.':
   'Review a marginal bluff catcher. Compare credible missed draws with value hands and check your blockers.'
  return `<div class=line><h3>Hand ${hand.num} · ${spot.boardSize===4?'Turn':flop?'Flop':'River'}</h3>
 <p>The rival bet after seeing ${spot.folds} folds in ${spot.n} comparable spots from earlier practice hands. You chose ${safeText(spot.action)}. The immediate call price was ${pct(spot.price)}.</p>
 <p>${advice}</p>${btn('Replay this decision','riverChallenge('+i+','+spot.index+','+spot.price+')',true)}</div>`
 }).join('')
 main.innerHTML=title('POKER BUDDY','Training')+`<section id=colombo></section><section id=evTrends></section><section id=personalPlan></section><div class=grid>
 <section class=rivalDebrief><h2>Last rival debrief</h2>
 ${report?`<p>${report.retired?'Retired at':'Finished'} #${report.place} · ${report.attempts} coaching actions · ${reviews.length} responses recorded.</p>${signals.length?'<h3>What opponents saw</h3>'+signals.join(''):''}`:
 '<p>Enable Adaptive rival in tournament setup. Finish the tournament or retire to review the session here.</p>'}
 ${reportHTML||'<p>Comparable evidence builds as you play. Review your call price and range before changing your defense.</p>'}</section>
 <section><h2>Practice a correction</h2>
 <div class=line>${btn('Defend a small flop bet','page(1,16)')}</div>
 <div class=line>${btn('Build a river defense','page(1,17)')}</div>
 <div class=line>${btn('Practice hand reading','page(5)')}</div>
 <div class=line>${btn('Review your folds','page(4)')}</div>
 <div class=line>${btn('Tournament review','tournamentReview()')}</div>
 <div class=line>${btn('Open tournament setup','page(0)',true)}</div></section></div>`
 renderTrainingPlan()
 showColombo()
 loadTournamentTraining()
}

const finishingBots=new Map()
function prepareSoloReport(game){
 const result=game.field?.result
 if(!result||result.exit||finishingBots.has(result.id)||state.botReports?.[result.id])return
 const rounds=soloBotFinish(game)
 const report={pending:true}
 finishingBots.set(result.id,report)
 function batch(){
  const until=performance.now()+12
  do{
   const step=rounds.next()
   if(step.done){
    finishingBots.delete(result.id)
    Object.assign(report,step.value,{pending:false})
    const reports=state.botReports??={}
    reports[result.id]=report
    while(Object.keys(reports).length>10)delete reports[Object.keys(reports)[0]]
    save()
    for(const el of document.querySelectorAll?.('[data-bot-review]')||[]){
     if(el.dataset.botReview===result.id)el.innerHTML=finalistReview(report)
    }
    return
   }
  }while(performance.now()<until)
  setTimeout(batch,0)
 }
 batch()
}
function soloReport(id){
 return state.botReports?.[id]||finishingBots.get(id)
}
function tournamentReview(selected){
 const groups=new Map()
 for(const hand of state.hands){
  if(hand.source==='Gambit'){
   if(!groups.has('gambit'))groups.set('gambit',{label:'Imported Gambit hands',source:'Gambit',hands:[]})
   groups.get('gambit').hands.push(hand)
  }else if(['Practice','Friends'].includes(hand.source)&&typeof hand.tournament==='string'){
   if(!groups.has(hand.tournament))groups.set(hand.tournament,{label:hand.source+' · '+hand.tournament.slice(0,12),source:hand.source,hands:[]})
   groups.get(hand.tournament).hands.push(hand)
  }
 }
 const choices=[...groups.values()]
 const current=choices[selected]||groups.get(state.lastTournamentReview?.id)||choices[0]
 if(!current){
  main.innerHTML=title('POKER BUDDY','Tournament review')+'<p>Play a solo event or import a Friends or Gambit hand to start reviewing.</p>'+btn('Back to training','page(11)')
  return
 }
 main.innerHTML=title('POKER BUDDY','Tournament review')+`<section class=tournamentReviewPanel>
 <label>Review source<select aria-label="Review source" onchange="tournamentReview(Number(this.value))">${choices.map((choice,index)=>
 '<option value="'+index+'" '+(choice===current?'selected':'')+'>'+safeText(choice.label)+'</option>').join('')}</select></label>
 <div id=soloReviewBody></div></section><div class=row>${btn('Training','page(11)')} ${btn('Hand history','page(3)')}</div>`
 const history=state.hands.filter(hand=>hand.source===current.source)
 const reportID=current.source==='Practice'?current.hands[0]?.tournament:undefined
 renderTournamentCoach($('soloReviewBody'),current.hands,{source:current.source,history,reportID,botReport:reportID&&soloReport(reportID)})
}
function openGambitCoach(index){
 const hand=state.hands[index]
 if(hand?.source!=='Gambit')return
 main.innerHTML=title('POKER BUDDY','Gambit hand review')+
  '<section class=tournamentReviewPanel><div id=soloReviewBody></div></section>'+btn('Hand history','page(3)')
 renderTournamentCoach($('soloReviewBody'),[hand],{source:'Gambit',history:state.hands.filter(hand=>hand.source==='Gambit')})
}
let openedSoloReview=null
function scheduleSoloReview(game){
 if(!game.finished||!game.field?.result||!document.createElement||openedSoloReview===game.field.id)return
 prepareSoloReport(game)
 openedSoloReview=game.field.id
 setTimeout(()=>{
  if(!tableOpen||g!==game||!game.finished||document.querySelector('dialog[open]'))return
  const dialog=document.createElement('dialog')
  dialog.className='voicePanel tournamentReviewPanel'
  dialog.innerHTML='<div class="row spread"><h2>Tournament review</h2><button type=button>Close</button></div><div id=soloReviewBody></div>'
  document.body.append(dialog)
  dialog.querySelector('button').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  const history=state.hands.filter(hand=>hand.source==='Practice')
  renderTournamentCoach(dialog.querySelector('#soloReviewBody'),history.filter(hand=>hand.tournament===game.field.id),
   {source:'Practice',finish:game.field.result.place,history,reportID:game.field.id,botReport:soloReport(game.field.id)})
  dialog.showModal()
 },game.visible===5?4500:1200)
}

const profileStorageKey='riverLocalProfile'
function readProfile(){
 try{return JSON.parse(localStorage.getItem(profileStorageKey)||'{}')||{}}
 catch{return {}}
}
function renderProfileAvatar(target,avatar){
 target.replaceChildren()
 if(typeof avatar!=='string'||!/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(avatar))return
 const image=document.createElement('img')
 image.src=avatar
 image.alt='Profile avatar'
 image.width=image.height=160
 target.append(image)
}
async function resizeProfileAvatar(file){
 if(file.size>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){
  throw Error('Choose a JPEG, PNG or WebP image up to 10 MB.')
 }
 const bitmap=await createImageBitmap(file)
 try{
  const canvas=document.createElement('canvas')
  const scale=Math.min(1,160/Math.max(bitmap.width,bitmap.height))
  canvas.width=Math.max(1,Math.round(bitmap.width*scale))
  canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const context=canvas.getContext('2d')
  context.fillStyle='#142128'
  context.fillRect(0,0,canvas.width,canvas.height)
  context.drawImage(bitmap,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/jpeg',0.8)
 }finally{bitmap.close()}
}
function playerDashboard(){
 const walletState=bank(),results=cashStats(walletState)
 const events=state.series?.events||[]
 const points=events.reduce((total,event)=>total+(event.result?.points||0),0)
 const lessonsPassed=Object.values(state.quiz||{}).filter(Boolean).length
 const next=events.filter(event=>!event.cancelled&&!event.game&&!event.result).sort((a,b)=>a.when-b.when).slice(0,3)
 const cards=[
  ['Practice bankroll',dollars(walletState.balance),'Bankroll',7],
  ['Gross practice winnings',dollars(results.gross),'Results',7],
  ['Hands in history',num(state.hands.length),'History',3],
  ['Lessons passed',lessonsPassed+' / '+lessons.length,'Lessons',1],
  ['Solo circuit points',num(points),'Circuit',10]
 ]
 return `<section class=playerDashboard aria-label="Your River progress"><h2>Your River progress</h2>
 <div class=dashboardMetrics>${cards.map(([label,value,link,pageIndex])=>
  `<div><small>${label}</small><b>${value}</b>${btn(link,'page('+pageIndex+')')}</div>`).join('')}</div>
 <h3>Upcoming solo circuit events</h3>
 ${next.length?`<ul>${next.map(event=>`<li>${safeText(event.name)} · ${event.when<=Date.now()?'Ready':new Date(event.when).toLocaleString()}</li>`).join('')}</ul>`:'<p>No events scheduled.</p>'}
 </section>`
}
function profileView(){
 const profile=readProfile()
 main.innerHTML=title('ON THIS DEVICE','Profile')+playerDashboard()+performanceCard(bank())+`<section class=localProfile>
 <p>Save a profile in this browser.</p>
 <label>Display name<input id=profileName maxlength=32></label>
 <label>Bio<textarea id=profileBio maxlength=240 rows=3></textarea></label>
 <label>Avatar<input id=profileFile type=file accept="image/jpeg,image/png,image/webp"></label>
 <div id=profileAvatar class=profileAvatar></div>
 <div class=row><button id=profileSave class=primary>Save profile</button>
 <button id=profileRemove>Remove avatar</button><button id=profileClear>Clear profile</button></div>
 <p id=profileStatus role=status></p></section>`
 const name=$('profileName'),bio=$('profileBio'),fileInput=$('profileFile'),preview=$('profileAvatar')
 const saveButton=$('profileSave'),status=$('profileStatus')
 let avatar=profile.avatar,selection=0
 name.value=typeof profile.name==='string'?profile.name:''
 bio.value=typeof profile.bio==='string'?profile.bio:''
 renderProfileAvatar(preview,avatar)
 fileInput.onchange=async()=>{
  const file=fileInput.files[0]
  if(!file)return
  const current=++selection
  saveButton.disabled=true
  status.textContent='Preparing avatar…'
  try{
   const next=await resizeProfileAvatar(file)
   if(current!==selection)return
   avatar=next
   renderProfileAvatar(preview,avatar)
   status.textContent='Avatar ready. Save profile to keep it.'
  }catch(error){
   if(current===selection)status.textContent=error.message||'Could not open the image.'
  }finally{
   if(current===selection)saveButton.disabled=false
  }
 }
 $('profileRemove').onclick=()=>{
  selection++;avatar=undefined;fileInput.value='';saveButton.disabled=false
  renderProfileAvatar(preview,avatar)
  status.textContent='Save profile to keep this change.'
 }
 saveButton.onclick=()=>{
  try{
   localStorage.setItem(profileStorageKey,JSON.stringify({name:name.value.trim().slice(0,32),bio:bio.value.trim().slice(0,240),avatar}))
   status.textContent='Profile saved.'
  }catch{status.textContent='Storage is full or blocked. Your edits are still here.'}
 }
 $('profileClear').onclick=()=>{
  try{localStorage.removeItem(profileStorageKey)}
  catch{status.textContent='Could not clear the profile. Browser storage is blocked.';return}
  profileView()
  $('profileStatus').textContent='Profile cleared.'
 }
}

var selectedSeriesEvent=null
function updateSeries(change){
 const previous=state.series
 const next=structuredClone(previous||emptySeries())
 change(next)
 state.series=next
 if(save())return true
 state.series=previous
 return false
}
function seriesView(message=''){
 const series=state.series||emptySeries()
 const points=series.events.reduce((total,event)=>total+(event.result?.points||0),0)
 const balances=series.ledger.balances
 const events=[...series.events].sort((a,b)=>a.when-b.when).map(event=>{
  const index=series.events.indexOf(event)
  const status=event.cancelled?'Cancelled':event.result
   ? 'Finished '+(event.result.exit?'by withdrawal':'#'+event.result.place)+' · '+event.result.points+' points'
   :event.game?'In progress':Date.now()<event.when?'Scheduled':'Ready'
  const actions=!event.game&&!event.cancelled
   ? btn('Open event','selectSeriesEvent('+index+')',true)+btn('Cancel','removeSeriesEvent('+index+')'):''
  return `<div class=line><h3>${safeText(event.name)}</h3><p>${new Date(event.when).toLocaleString()} · ${status} · ${event.bounty} winner units</p>${actions}</div>`
 }).join('')
 main.innerHTML=title('SOLO CIRCUIT','Tournament series')+`<div class=grid>
 <section><h2>Events</h2><p>${points} series points · ${balances.player} practice units</p>${events||'<p>No scheduled events.</p>'}
 <details><summary>Unit ledger</summary><p>${series.ledger.supply} fixed units in this browser · ${balances.treasury} in treasury</p>
 ${series.ledger.entries.slice(-20).reverse().map(row=>`<div class=line>${safeText(row.from)} → ${safeText(row.to)} · ${row.amount}</div>`).join('')}</details></section>
 <section><h2>Schedule a solo event</h2>
 <label>Name<input id=seriesName maxlength=48></label>
 <label>Start time<input id=seriesTime type=datetime-local></label>
 <label>Winner units<input id=seriesBounty type=number min=1 max=1000 value=50></label>
 ${btn('Schedule','addSeriesEvent()',true)}<p role=status>${safeText(message)}</p></section></div>`
}
function addSeriesEvent(){
 try{
  const name=$('seriesName').value.trim(),value=$('seriesTime').value
  const when=value?new Date(value).getTime():Date.now(),bounty=Number($('seriesBounty').value)
  if(updateSeries(series=>scheduleSeriesEvent(series,name,when,bounty)))seriesView('Event scheduled.')
 }catch(error){seriesView(error.message)}
}
function removeSeriesEvent(index){
 try{
  if(updateSeries(series=>cancelSeriesEvent(series,series.events[index])))seriesView('Event cancelled.')
 }catch(error){seriesView(error.message)}
}
function selectSeriesEvent(index){
 const event=state.series.events[index]
 if(event.when>Date.now())return seriesView('This event opens at its scheduled time.')
 if(g)return seriesView('Finish or leave your current tournament before opening this event.')
 selectedSeriesEvent=event.id
 page(0)
}
function recordSeriesResult(){
 if(!g.seriesEvent||!g.field?.result)return
 const event=state.series?.events.find(event=>event.id===g.seriesEvent)
 if(event&&!event.result)updateSeries(series=>finishSeriesEvent(series,series.events.find(event=>event.id===g.seriesEvent),g.field.result))
}

// Keep settled events independent of the rotating table save. Page keys are
// UUIDs, so the prefixed range never reads hands or includes live entries.
const backedResults=new Set()
const resultKeys=()=>IDBKeyRange.bound('bank:','bank:~')
function settledRecords(rows){
 const entries=new Map(rows.filter(r=>r.kind==='entry').map(r=>[r.id,r]))
 return rows.filter(r=>r.kind==='result').map(result=>({result,entry:entries.get(result.id)}))
}
function backupResults(){
 const rows=state.wallet?.ledger
 if(!rows||writeBlocked||rescoreOnly||typeof indexedDB==='undefined')return
 if(!rows.some(r=>r.kind==='result'&&!backedResults.has(r.id)))return
 const pairs=settledRecords(rows).filter(({result,entry})=>!backedResults.has(result.id)&&(entry||result.source==='Friends'))
 for(const {result} of pairs)backedResults.add(result.id)
 if(pairs.length)historyTransaction('readwrite',store=>{
  for(const pair of pairs)store.put(pair,'bank:'+pair.result.id)
 }).catch(()=>{for(const {result} of pairs)backedResults.delete(result.id)})
}
function restoreResults(w,records,active){
 const settled=new Set(w.ledger.filter(r=>r.kind==='result').map(r=>r.id))
 const entered=new Set(w.ledger.filter(r=>r.kind==='entry').map(r=>r.id))
 let changed=false
 for(const record of records){
  const {entry,result:r}=record||{}
  if(!r?.id||r.id===active||settled.has(r.id)||r.kind!=='result'||!Number.isSafeInteger(r.amount)||
     r.amount<0||!Number.isFinite(Date.parse(r.date)))continue
  if(r.source!=='Friends'){
   if(entry?.kind!=='entry'||entry.id!==r.id||entry.amount!==-r.cost||
      !Number.isSafeInteger(entry.amount)||!Number.isFinite(Date.parse(entry.date)))continue
   if(!entered.has(r.id))w.ledger.unshift(entry)
  }
  w.ledger.unshift(r)
  settled.add(r.id)
  changed=true
 }
 if(changed)reconcileLedger(w)
 return changed
}
async function loadBankHistory(){
 if(writeBlocked||rescoreOnly||typeof indexedDB==='undefined')return
 const records=[]
 try{
  const request=await historyTransaction('readonly',store=>store.getAll(resultKeys()))
  records.push(...request.result)
 }catch{} // Keep the main ledger usable without IndexedDB.
 if(writeBlocked||storageChanged())return
 const w=state.wallet??=wallet(),count=w.ledger.length
 // Older versions retained a finish in the review. Only recover it with
 // a matching buy-in and a dated final hand. Never infer a prize from chips.
 for(const review of [state.lastTournamentReview,g?.field?.result]){
  if(!review?.id||review.exit)continue
  const entry=w.ledger.find(x=>x.kind==='entry'&&x.id===review.id)
  const hand=state.hands.find(h=>h.tournament===review.id&&h.num===review.hands)
  if(entry&&Number.isFinite(new Date(hand?.playedAt).getTime())&&hand.playedAt>0)
   records.push({entry,result:{...review,kind:'result',amount:review.prize,date:new Date(hand.playedAt).toISOString()}})
 }
 restoreResults(w,records,g?.field?.result?null:g?.field?.id)
 mergeFriendsResults(w)
 if(count!==w.ledger.length)save()
 else backupResults()
}
function startWithHistory(){
 if(typeof indexedDB==='undefined'||writeBlocked||rescoreOnly)return startRiver()
 loadBankHistory().catch(()=>{}).finally(startRiver)
}
function startRiver(){
 if(!writeBlocked&&typeof rebuildPressureHistory==='function')rebuildPressureHistory(state.hands)
 if(storageIssue)storageNotice(storageIssue)
 if(writeBlocked)dataView()
 else if(rescoreOnly){
  main.innerHTML='<section><h2>Recalculate tournament history</h2><div id="evTrends"></div></section>'
  queueMicrotask(loadTournamentTraining)
 }
 else if(typeof location!=='undefined'&&['#bankroll','#export-ledger'].includes(location.hash)){
  page(7)
  if(location.hash==='#export-ledger')$('export-ledger')?.focus()
 }
 else page(typeof location!=='undefined'&&location.hash==='#friends'?8:typeof location!=='undefined'&&location.hash==='#history'?3:typeof location!=='undefined'&&location.hash==='#recordings'?6:0)
}
if(state.historyPages){
 main.textContent='Loading completed hands…'
 restorePages(state).then(()=>{
  expandNotebook(state)
  if(!rescoreOnly&&storageChanged())staleSession()
 }).catch(()=>{
  writeBlocked=true
  storageIssue='Completed hands could not be opened. Your save is preserved. Reload to retry before resetting.'
 }).finally(startWithHistory)
}else startWithHistory()

function planQuestion(item){
 const e=item.hand.events[item.index],pot=e.pot
 if(item.threshold!=null)return {prompt:'What win rate makes calling break even under ICM? Assume no ties.',answer:item.threshold,why:item.tip}
 if(item.kind==='turn')return {prompt:'What immediate equity does this call need, ignoring future bets?',answer:e.cost/(pot+e.cost),why:'Divide the call by the pot after calling. Discount dirty outs and consider river pressure.'}
 const size=Math.min(e.stack,Math.max(item.hand.bb,Math.round(pot*.6)))
 if(['barrel','bluff'].includes(item.kind))return {prompt:'With no showdown equity, how often must a bet of '+size+' into '+pot+' work?',answer:size/(pot+size),why:'Divide the risk by the pot plus the risk. Identify better hands that can fold.'}
 if(item.kind==='value'&&size>=2){
  const small=Math.floor(size/2)
  return {prompt:'Suppose you always win and never face a raise. If '+small+' gets called 80% of the time, how often must '+size+' get called to match its value?',answer:.8*small/size,why:'Compare bet size times call frequency. Then ask which worse hands really call each size.'}
 }
}
function showPlanQuestion(item,key,source){
 const quiz=planQuestion(item)
 if(!quiz)return
 const panel=$('planQuestion')
 panel.innerHTML=`<label>${safeText(quiz.prompt)} <input id=planEstimate type=number min=0 max=100 step=any placeholder="0–100" required> %</label>
 <button id=checkEstimate>Check estimate</button><p role=status id=estimateResult></p>`
 $('checkEstimate').onclick=()=>{
  const input=$('planEstimate')
  if(!input.reportValidity())return
  const correct=Math.abs(input.valueAsNumber-100*quiz.answer)<=1
  const prior=state.planAttempts||[]
  if(!prior.some(row=>row.key===key&&row.kind===item.kind)){
   state.planAttempts=[{source,key,kind:item.kind,correct},...prior].slice(0,500)
   if(!save())state.planAttempts=prior
  }
  $('estimateResult').textContent=(correct?'Within one point. ':'Review this estimate. ')+(quiz.answer*100).toFixed(1)+'% · '+quiz.why
 }
}
function planAccuracy(source,kind){
 const rows=(state.planAttempts||[]).filter(row=>row.source===source&&row.kind===kind)
 const result=list=>list.filter(row=>row.correct).length+' / '+list.length
 return rows.length?'<p class=planScore>First estimates within 1 percentage point · Recent '+result(rows.slice(0,5))+(rows.length>5?' · Earlier '+result(rows.slice(5,10)):'')+'</p>':''
}

function downloadRiver(text,name){
 const link=document.createElement('a')
 const url=URL.createObjectURL(new Blob([text],{type:'application/json'}))
 link.href=url
 link.download=name
 link.click()
 setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function dataView(){
 main.innerHTML=title('PRIVACY & STORAGE','Your data')+`<div class=grid><section>
 <h2>On this browser</h2><p>${state.hands.length} hands · ${savedRiver?Math.ceil(new Blob([savedRiver]).size/1024):0} KB in the last main save.</p>
 <p>Solo play, quizzes, hands and your practice bankroll stay in this browser at this site address. Private browsing, clearing site data or changing addresses can make saves unavailable. Use one solo tab at a time.</p>
 <div class=row>${btn('Export hands','backup()',true)}${btn('Import hands','page(3)')}${btn('Reload','location.reload()')}</div>
 <p>Transfer hands with History. Personal names and shown cards can be included. The hand file excludes your game, ledger, profile, voice clips and quiz progress.</p>
 ${savedRiver!==undefined?btn('Download last save for recovery','downloadRiver(recoveryJSON(),"river-recovery.json")'):''}
 <p class=note>The recovery file is a private diagnostic copy, including any live deck and notes. Keep it private. History only imports hand files.</p>
 <details><summary>Reset solo progress</summary><p>Removes solo hands, contacts, tournaments, quiz progress and the virtual ledger at this address. Profile, voice recordings and Friends data have separate controls.</p>
 <button id=resetSolo>Reset solo progress</button><p role=status id=resetMessage></p></details></section>
 <section><h2>What leaves your device?</h2><p>River has no account or analytics tracker. The site host receives ordinary page requests. Direct play shares game data, chat and connection details with your peer. Optional STUN or relay services receive connection traffic.</p>
 <p>Use virtual chips only. There are no deposits or withdrawals of real money. Coaching is for practice and cannot predict winnings.</p>
 <p>Only import hands you have permission to use. Do not use River for assistance during outside games.</p>
 ${btn('Manage profile','page(9)')} ${btn('Manage voice clips','openVoices()')}</section></div>`
 $('resetSolo').onclick=()=>{
  if(!confirm('Erase solo progress, the current game and local tournament EV summaries? This cannot be undone.'))return
  try{
   if(storageChanged()){staleSession();return}
   const pages=state.historyPages||historyPages
   localStorage.removeItem('river')
   localStorage.removeItem('riverTurn')
   writeBlocked=true
   if(typeof indexedDB!=='undefined')indexedDB.deleteDatabase('river_ev_training')
   if(typeof indexedDB!=='undefined')historyTransaction('readwrite',store=>{store.delete(resultKeys());pages.forEach(p=>store.delete(p.key))}).then(()=>location.reload(),()=>location.reload())
   else location.reload()
  }catch{$('resetMessage').textContent='This browser blocked the reset.'}
 }
}

// Colombo calendar dates are independent of the device time zone.
const colomboStart=Date.UTC(2026,11,29)
const colomboDays=[
 ['Find your baseline',40,'Play 20 hands of Hold’em at a full table. Record position, effective stack and pot for three tough decisions.','You have 48 BB and the only opponent has 32 BB. How deep are you playing?',['48 BB','32 BB','80 BB'],1,'Only 32 BB from each player can go into this pot.'],
 ['Open with a plan',35,'Play 20 hands. Before opening, name the players behind and decide how you will respond to a raise. Compare two early seats with two button spots.','Who acts last after the flop if all nine players stay in?',['Button','Big blind','Under the gun'],0,'Action starts to the left of the button. Acting last lets you see every other choice first.'],
 ['Defend the big blind',30,'Study five blind decisions. Calculate the price before considering position, domination and how often you can reach showdown.','The pot holds 4 BB including your blind. Calling costs 1 BB. What is the immediate price?',['25%','33%','20%'],2,'Divide 1 by the final pot of 5. With streets left, you may need more equity to continue.'],
 ['Read the flop',35,'Study five flops. Name three hands that call a bet and two that fold. Check back once when a bet mainly folds worse hands.','A♠ 8♠ on K♠ 7♠ 2♥. How many unseen spades complete your flush?',['9','8','11'],0,'Four spades are visible. Nine remain, though a flush can still lose by the river.'],
 ['Plan the turn',35,'Review five turn decisions. Name clean outs and the price. Decide which rivers you will call before paying.','Nine clean outs and 46 unseen cards. You must call 10 into 30 with no more betting.',['Call','Fold'],1,'You have about 19.6% against a 25% price. Calling averages about −2.2 chips.'],
 ['Get river value',40,'Open Missed value. For three river spots, name a worse hand that calls and compare two bet sizes. If you lack examples, play 20 hands and tag your river checks.','You always win. Opponents call 20 chips 80% of the time or 50 chips 25% of the time. Which earns more?',['Bet 50','Check','Bet 20'],2,'The small bet adds 16 chips on average. The large bet adds 12.5. The existing pot is yours either way.'],
 ['Catch bluffs',35,'Review five river calls. Count plausible missed draws and value hands. Check whether your cards remove likely bluffs.','A pot-sized river bet leaves 200 in the middle. You call 100 and beat only bluffs. Break-even bluff frequency?',['33⅓%','50%','25%'],0,'Risk 100 to contest 300. You need to win one time in three.'],
 ['Play 15 BB',30,'Deal ten heads-up hands. Count your stack in blinds every hand and decide whether a small raise leaves room to fold. Heads-up ranges are wider than full-ring ranges.','Blinds are 500 / 1,000. You have 15,000 before posting. Depth?',['30 BB','15 BB','10 BB'],1,'Divide by the big blind. Recalculate whenever the level changes.',0],
 ['Survive the bubble',40,'Play ten middle-stack bubble hands. Mark each time the leader covers you. Compare a close call with folding while the short stack is still in.','Four remain and three get paid. Why can a profitable chip call lose prize value?',['Blinds stop','The pot shrinks','Busting forfeits payout chances'],2,'ICM estimates prize shares from stacks and payouts. A covered player may need extra equity to risk elimination.',2],
 ['Apply pressure',35,'Play ten bubble hands as leader. Pick targets who risk elimination. Identify two hands where a short stack can call wider than a middle stack.','You have 42 BB. A player with 6 BB moves all in heads-up. What is the most you can lose from your starting stack this hand?',['6 BB','42 BB','48 BB'],0,'Unmatched chips come back. Count effective stacks before deciding how much pressure a bet creates.',3],
 ['Navigate pay jumps',40,'Play ten six-handed final-table hands. Before each decision, name who covers you and the shortest stack. Review two close calls in payout terms.','You have 22 BB against 41, 8, 16, 33 and 5 BB. How many opponents can bust you this hand?',['One','Two','Three'],1,'Only 41 and 33 BB cover you. A shorter player can still damage your stack.',4],
 ['Dress rehearsal',60,'Play 45 minutes without pausing or looking at advice. Use the 20 / 30 second clock. Spend 15 minutes retrying your three costliest decisions from a completed event.','Facing a bet, which detail should you clarify before counting the price?',['Your previous result','The average stack','The exact amount to call'],2,'Confirm the action and amount with the dealer. Count chips already in the pot separately from the additional call.'],
 ['Travel day reset',20,'Retry three difficult decisions. Aim for two correct with a reason. Check your flight, registration, ID and venue. Set time and spending limits, then rest.','You lose a preflop all-in as an 80% favorite. What does the loss establish?',['A possible runout occurred','The call was wrong'],0,'Even an 80% favorite loses roughly one in five without ties. Judge the price, ranges and payout situation separately.'],
 ['Festival warm-up',10,'Before play, count your stack in BB and confirm blinds, ante and clock rules. At breaks record one hand from memory. After play, review one tough spot and rest.','You sit down with 30,000 at 600 / 1,200. How deep are you?',['50 BB','25 BB','20 BB'],1,'30,000 divided by 1,200 is 25. Update your depth at every level.'],
 ['Recount at breaks',10,'Count your stack by denomination before returning. Write down the next big blind and your depth if you win no pots.','With 48,000 chips, blinds rise from 800 / 1,600 to 1,000 / 2,000. Your new depth?',['30 BB','24 BB','48 BB'],1,'Divide 48,000 by 2,000. Blinds alone can change your decision.'],
 ['Rebuild one hand',10,'After your session, record positions, starting stacks, every bet and board card for one close spot. Rebuild the river pot.','The turn starts with 12 BB. One player bets 6 BB and one calls. River pot?',['24 BB','18 BB','30 BB'],0,'Add both contributions to the 12 BB already in the middle.'],
 ['Price under pressure',10,'Before play, rehearse three common river prices. For each, say how often you need to win and name bluffs that could reach the river.','The pot is 20 BB before a 10 BB bet. How often must you win a closing call?',['50%','33⅓%','25%'],2,'The 10 BB call makes a final pot of 40 BB. Divide 10 by 40.'],
 ['Reset after a setback',10,'Review a loss without looking at the result. Write down the price, likely hands and what you knew before the last card.','You call 8 into 32 with 25% equity, no further betting and no payout pressure. Chip EV?',['−2','+2','+8'],1,'Your average share is 25% of 40, or 10 chips. Subtract the 8-chip call.'],
 ['Review pressure spots',10,'Pick one bubble or final-table hand. List all remaining stacks and payouts before judging a close all-in.','Which input is missing if you know all the stacks but want an ICM estimate?',['Payouts','Last hand winner','Seat numbers'],0,'ICM uses chip stacks and the prize schedule to estimate each player’s share.'],
 ['Festival debrief',15,'Record one good fold, one missed bet and one decision worth repeating. Pick one leak to work on next week.','Which feedback is most useful for the next session?',['Win more pots','Never fold a pair','Count the call price before every river call'],2,'A specific repeatable habit lets you measure improvement independently of short-term results.']
]
function colomboDay(now=Date.now()){
 return Math.floor((now+330*60000-colomboStart)/86400000)
}
function campDrills(session,day){
 return session?session.drills||[]:dailyPatterns(trainingRecords,state.patternScores,colomboDay(),day)
}
function drillPreview(drills){
 if(!drills.length)return ''
 const depths=drills[0].depths
 const range=depths?' · '+Math.min(...depths)+'–'+Math.max(...depths)+' BB':''
 return '<p><b>Personal practice · '+drills.length+(drills.length===1?' hand':' hands')+range+'</b></p>'+drills.map((d,i)=>{
  if(i&&d.label===drills[i-1].label)return ''
  const count=drills.filter(x=>x.label===d.label).length
  return '<p><b>'+(d.check?'Mastery check':count===1?'1 hand':count+' hands')+'</b> · '+safeText(d.label)+'<br>'+evNumber(d.loss)+' BB lost in tournaments'+(d.reason?'<br>'+safeText(d.reason):'')+'</p>'
 }).join('')
}
function showColombo(day){
 const today=colomboDay(),root=$('colombo')
 const date=i=>new Date(colomboStart+i*86400000).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
 const done=Array.isArray(state.colomboDone)?state.colomboDone:[]
 if(day==null)day=Math.min(19,Math.max(0,today))
 const [name,minutes,task]=colomboDays[day]
 const session=state.campSessions?.[day],reviews=session?.review||campReviews(day)
 const drills=campDrills(session,day),count=campHands[day],progress=session?session.answers.length+session.played+(session.drillDone||0):0
 const steps=reviews.length+2+count+drills.length
 const phase=today<0?'Starts 29 Dec':today===12?'1 day to go':today<13?(13-today)+' days to go':today<=19?'Festival week':'Completed calendar'
 const total=Array.from({length:13},(_,i)=>done.includes(i)).filter(Boolean).length
 root.innerHTML=`<div class=campHero data-finish=sapphire><i class=stone aria-hidden=true></i><small>COLOMBO · 11–17 JAN 2027</small>
 <h2>Sri Lanka circuit prep</h2><div>${phase} · ${total} / 13 prep days done</div>
 <progress aria-label="Preparation days completed" value=${total} max=13></progress></div>
 <div id=dailyReadiness></div>
 <details class=campMap><summary>View the full schedule</summary>
 ${colomboDays.map(([title,mins],i)=>'<button onclick="showColombo('+i+')"><b>'+date(i)+'</b><span>'+title+'</span><span>'+(done.includes(i)?'✓':mins+'m')+'</span></button>').join('')}</details>
 <div class=campBody><div class="row spread"><label>Hold’em session<select id=campDay>${Array.from({length:20},(_,i)=>'<option value='+i+' '+(i===day?'selected':'')+'>'+(done.includes(i)?'✓ ':'')+date(i)+(today===i?' · Today':'')+' · '+colomboDays[i][0]+'</option>').join('')}</select></label>
 <b>${minutes} min</b></div>
 <h3>${name}</h3>
 <button class=primary id=campStart>${session?.finished?'View results':session?'Resume training':'Start training for the day'}</button>
 <p>${task}</p>
 <details><summary>Decision checklist for 11 January</summary>
 <p>Before acting, count the effective stack and players behind. On the bubble, identify who covers you and compare payout EV.</p>
 <p>When raising, name the worse hands that call or better hands that fold. Plan your response to a reraise.</p>
 <p>Maximize expected prize money. For example, +25 chips from a raise beats +20 from a call on chip EV, even if the call returns more per chip. At a pay jump, compare payout EV first. The risk of busting is already reflected in ICM. Use smaller swings to break ties.</p>
 <p>After each event, review the largest payout mistakes first. Track net results after entry fees separately from decision quality.</p></details>
 ${drills.length?'<p class=note>'+([7,8,9,10,18].includes(day)?'Short stacks · Count the blinds you risk. Check payout pressure separately from chip EV.':day>=12?'Series routine · One priority hand plus any due check. Name your decision before taking your seat.':day===11?'Dress rehearsal · Recalculate your effective stack as the blinds rise.':'Deep stacks · Plan your response to a raise before acting.')+'</p>':''}
 <div class=row>${btn('Open table','page(0)')}${btn('Review tournament','tournamentReview()')}</div>
 <div class=campQuestion id=campPreview><small>Guided session · ${progress} / ${steps} steps</small>
 <h3>${session?.finished?'Session complete':drills.length||reviews.length?'Start with your mistakes':'Warm up and apply'}</h3>
 ${drillPreview(drills)}
 <p>${reviews.length?reviews.length+' mistake retries · ':''}Warm-up question · ${count?count+' hands with instant feedback · ':''}Final scenario</p>
 <progress value=${progress} max=${steps} aria-label="Daily progress"></progress>
 <p>${reviews.some(q=>q[5])?'Tournament practice · '+reviews.filter(q=>q[5]).map(q=>safeText(q[0].split(' · ')[0])).join(' · '):''}</p>
 <p>${session?campSummary(session):'Your answers and completed hands save automatically. Missed questions and your biggest clear chip EV mistake shape the next session.'}</p>
 ${session?.finished?campNext(day):''}</div>
 <p class=note>Times include independent practice. The guided session tracks in-app exercises only. Dates follow Colombo time. Practice away from live play.</p></div>`
 drawReadiness()
 $('campDay').onchange=e=>showColombo(+e.target.value)
 $('campStart').onclick=async()=>{
  const start=$('campStart')
  if(!session&&trainingLoad){
   start.disabled=true;start.textContent='Checking tournament decisions…'
   await trainingLoad
   if($('campStart')!==start)return
  }
  startCamp(day)
 }
}
// A second, applied decision follows the daily concept and table exercise.
const campCases=[
 ['You have 40 BB. The cutoff opens to 2.5 BB with 23 BB behind. Everyone else folds. What is the effective starting stack?',['23 BB','25.5 BB','40 BB'],1,'Include the opening bet. The cutoff began with 25.5 BB.'],
 ['You open from the cutoff. Only the button calls. Who acts first on the flop?',['You','Button'],0,'You are out of position against the button. Plan for that before opening.'],
 ['You posted 1 BB. A raise to 3 BB leaves 5.5 BB in the middle including antes. How much equity does a closing call need before future betting?',['36.4%','40%','26.7%'],2,'You add 2 BB, not 3. Divide 2 by 7.5.'],
 ['You hold 9♣ 8♣ on 7♣ 6♣ A♥. How many distinct turn cards make a straight or flush?',['17','15','12'],1,'Nine clubs and eight straight outs overlap at 5♣ and T♣. Count each card once.'],
 ['On the turn you have eight clean outs. Calling an all-in costs 6 into 34. No payout pressure.',['Call','Fold'],0,'Eight of 46 cards win, about 17.4%. The price is 6 / 40 or 15%.'],
 ['On the river you hold the nuts. A 10 BB bet gets called 70% of the time. A 20 BB bet gets called 40%. Which size adds more?',['10 BB','20 BB'],1,'The larger size adds 8 BB on average versus 7 BB.'],
 ['A river call needs 25% equity. You beat two equally likely bluff combinations and lose to eight value combinations.',['Call','Fold'],1,'You win two out of ten, or 20%. That falls short of the price.'],
 ['You start with 15 BB on the button heads-up and raise to 2 BB. The big blind shoves for 15 BB. How much more to call?',['13 BB','14.5 BB','15 BB'],0,'The 2 BB is already committed. Recalculate before comparing the price to your range.'],
 ['Four remain and three cash. You have 18 BB against 42, 6 and 24. Who can eliminate you heads-up?',['Only 42','Everyone','42 and 24'],2,'Both larger stacks cover you. Even against 6 BB, losing chips can still affect prize equity.'],
 ['You cover the table. Which opponent risks the largest share of their stack calling a 6 BB bet?',['24 BB','18 BB','6 BB'],2,'The shortest stack risks everything. Their calling range also depends on the price and payout pressure.'],
 ['A pay jump is approaching. Which figure tells you how much prize equity you risk in a close all-in?',['Average stack','ICM estimates after folding, winning and losing'],1,'Compare each payout outcome using all remaining stacks. The average stack hides short stacks.'],
 ['A player says raise. You cannot see the chips. What is the first step?',['Confirm the total with the dealer','Put out a calling chip'],0,'Confirm the amount and whose turn it is before committing any chips.'],
 ['A call averages +2 BB but lost 20 BB today. Which number belongs in your strategy notes as the estimated value?',['−20 BB','+2 BB'],1,'Record the result separately. The estimated average describes the decision under the assumed range.'],
 ['At 600 / 1,200 with a 1,200 big blind ante, how many chips are in the pot before voluntary bets?',['1,800','2,400','3,000'],2,'Add the small blind, big blind and ante.'],
 ['Blinds rise by 25%. You had 20 BB and your chips are unchanged. New depth?',['16 BB','15 BB','25 BB'],0,'Divide 20 by 1.25.'],
 ['The pot is 10 BB. One player bets 4, another raises to 12 and the bettor calls. Final pot?',['38 BB','34 BB','30 BB'],1,'Both players contribute 12 in total. Do not count the first 4 twice.'],
 ['You face a 6 BB river bet into 6 BB. What is the break-even win rate?',['50%','25%','33⅓%'],2,'Call 6 to contest a final pot of 18.'],
 ['You call 5 into 15 and win 20% of the time. Average chip result without ties?',['−1','0','+1'],0,'Your expected share is 4. Subtract the 5-chip call.'],
 ['At a final table a player has 2 BB. You have 20 BB facing a covering shove. What should you check alongside pot odds?',['Previous winner','Pay jumps and all stack sizes'],1,'The short stack can make survival especially valuable.'],
 ['Which note helps reconstruct a difficult hand?',['Lost a big pot','Opponent looked strong','Positions, effective stacks, cards and bet sizes by street'],2,'The betting sequence and stacks let you reconstruct each decision without relying on the result.']
]
const campHands=[20,20,5,5,5,3,5,10,10,10,10,20,0,0,0,0,0,0,0,0]
function campTable(day){
 const spot=colomboDays[day][7]
 if(spot!=null)return endgameSpots[spot]
 if(day>=3&&day<=6)return endgameSpots[1]
 return ['Full ring · 50 BB',Array(9).fill(50),[50,30,20]]
}
// Earlier actions are scripted for these practice spots. Only grade
// decisions after control passes to the player.
function campSetup(day,played,game){
 if(day===2){
  while(game.actor!==game.button)act(game,'fold')
  act(game,'raise',[200,250,300][played%3])
  act(game,'fold')
 }else if(day>=3&&day<=6){
  const boardSize=[3,4,5,5][day-3]
  while(game.board.length<boardSize)act(game,'call')
  if(game.actor!==0)act(game,day===6?'raise':'call',[100,150,300][played%3])
 }
 return game.events.length
}
function campReviews(day){
 const previous=state.campSessions?.[day-1]
 const carry=previous?[previous.loss,...(previous.missed||[]).slice(-2)].filter(Boolean):[]
 const review=[...carry,...tournamentRetries(trainingRecords,state.campSessions,day,carry)]
 if(sum(trainingRecords.map(h=>h.n||0))>=100)review.push(pressureQuiz(day))
 return review
}
function saveCamp(day,session,n=0,hits=0){
 const sessions=state.campSessions,done=state.colomboDone
 if(n)session={...session,graded:(session.graded||0)+n,earned:(session.earned||0)+hits}
 state.campSessions={...sessions,[day]:session}
 if(session.finished)state.colomboDone=[...new Set([...(done||[]),day])]
 if(saveReadiness(n,hits))return true
 state.campSessions=sessions
 state.colomboDone=done
 return false
}
function campSteps(day,session){
 const count=campHands[day]
 return session.review.length+2+count+campDrills(session).length
}
function campSummary(session){
 return (session.graded?Math.round(100*session.earned/session.graded)+' / 100 points · ':'')+(session.drillDone?'Personal practice · '+session.drillHits+' / '+session.drillDone+' correct · '+evSigned(session.drillSaved)+' BB saved · ':'')+session.correct+' / '+session.answers.length+' correct · '+session.played+' hands · '+session.errors+' clear EV misses'
}
function startCamp(day){
 let session=state.campSessions?.[day]
 if(!session){
  session={drills:campDrills(null,day),drillDone:0,drillHits:0,drillSaved:0,review:campReviews(day),answers:[],missed:[],correct:0,played:0,errors:0}
  if(!saveCamp(day,session))return
 }
 const root=$('colombo'),[name,,,q,choices,key,why]=colomboDays[day]
 const questions=[...session.review,[q,choices,key,why],campCases[day]]
 const total=campSteps(day,session),count=campHands[day]
 const progress=session.answers.length+session.played+(session.drillDone||0)
 const drill=session.drills?.[session.drillDone]
 const i=session.answers.length-(session.feedback?1:0)
 const playing=!session.feedback&&i===questions.length-1&&session.played<count
 const stage=drill?drill.check?'Mastery check':'High EV loss practice':playing?'Table practice':i<session.review.length?session.review[i][0]===pressureQuiz(day)[0]?'Fold equity practice':session.review[i][5]?'Tournament retry':'Review a previous mistake':i===session.review.length?'Warm-up':'Apply what you learned'
 root.innerHTML=`<div class=campHero data-finish=sapphire><small>${session.finished?'SESSION COMPLETE':stage}</small>
 <h2>${name}</h2><div id=campCount>${progress} / ${total} steps complete</div>
 <progress id=campMeter value=${progress} max=${total} aria-label="Session progress"></progress></div>
 <div class=campGuide><div id=campWork></div><button id=campPause>${session.finished?'Back to plan':'Pause and save'}</button>
 <p class=note>Answers and finished hands save automatically in this browser. A paused hand is redealt.</p></div>`
 root.scrollIntoView({block:'start'})
 $('campPause').onclick=()=>showColombo(day)
 const work=$('campWork')
 if(drill){
  practicePattern(work,drill,()=>startCamp(day),(right,delta,credit)=>{
   const updated={...session,drillDone:session.drillDone+1,drillHits:session.drillHits+Number(right),drillSaved:session.drillSaved+delta}
   if(!saveCamp(day,updated,1,credit))return false
   $('campCount').textContent=(progress+1)+' / '+total+' steps complete'
   $('campMeter').value=progress+1
   return true
  })
  return
 }
 if(playing){
  const spot=campTable(day)
  work.innerHTML=`<p>Hand ${session.played+1} of ${count} · ${spot[0]} · 1 BB = 100 chips</p>
   <p>${spot[2].length>1?'Practice payouts · '+spot[2].join(' / ')+'% · '+spot[1].length+' players':'Winner takes all · Chip EV'}</p>
   <p class=note>${colomboDays[day][2]} ${day>=2&&day<=6?'Earlier actions are set up for you. Only your decisions count.':''} Stacks reset each hand.</p><div id=endTable></div>`
  let first=0
  startEndgame({spot,played:session.played,button:day===2?7:day===6?0:undefined,
   setup(game){first=campSetup(day,session.played,game)},finish(game,start,players){
   const hand={start,players,bb:game.bb,order:game.order,hole:game.hole[0],board:game.board,events:game.events}
   hand.equityField={prizes:spot[2],away:[]}
   const ranking=rankedDecisions([hand])
   const mistakes=ranking.mistakes.filter(r=>r.index>=first),all=ranking.all.filter(r=>r.index>=first)
   const updated={...session,played:session.played+1,errors:session.errors+mistakes.length}
   const row=mistakes[0]||all.find(r=>r.model&&!r.model.close)||all[0]
   if(mistakes.length&&row.loss>(session.loss?.[4]||0)){
    const {model,index}=row,e=hand.events[index]
    const moves=model.moves.slice().sort((a,b)=>a.x-b.x)
    const history=hand.events.slice(0,index).filter(a=>a.a!=='post').map(a=>street(a.b)+' '+players[a.i]+' '+liveLabel(a)).join(' · ')
    const faces=cards=>cards.map(c=>c[0]+'♣♦♥♠'[suits.indexOf(c[1])]).join(' ')
    const prompt=[street(e.b),faces(hand.hole),faces(e.b),'Pot '+e.pot,'Call '+e.cost,'Stack '+e.stack,history,model.icm?'Which action maximizes payout EV? Prizes '+spot[2].join('/')+'%. Starting stacks '+start.join('/')+'.':'Which action maximizes chip EV?'].filter(Boolean).join(' · ')
    updated.loss=[prompt,moves.map(m=>m.label),moves.indexOf(model.best),
     model.best.label+' over '+model.chosen.label+' · '+quizReason(hand,index,model),row.loss,null,moves.flatMap((m,i)=>m.near?[i]:[]),moves.map(m=>decisionCredit(model,m))]
   }
   const next=$('endNext')
   const graded=all.filter(r=>r.model).length
   if(!saveCamp(day,updated,graded,sum(all.filter(r=>r.model).map(r=>decisionCredit(r.model))))){next.disabled=true;return}
   $('campCount').textContent=(progress+1)+' / '+total+' steps complete'
   $('campMeter').value=progress+1
   next.textContent=updated.played===count?'Final exercise →':'Next hand →'
   next.onclick=()=>startCamp(day)
   next.insertAdjacentHTML('beforebegin',row?'<div class=campFeedback><small>Hand review · '+street(hand.events[row.index].b)+' · chips</small>'+decisionPanel(hand,row.index)+'</div>':'<p>No voluntary decision this hand.</p>')
  }})
  return
 }
 const [prompt,options,answer,reason]=questions[i]
 const picked=session.answers[i]
 const accepted=j=>j===answer||alsoAccepted(questions[i],j)
 const credit=j=>questions[i][7]?.[j]??Number(accepted(j))
 work.innerHTML=`<div class=campQuestion><small>${stage}</small><h3>${safeText(prompt)}</h3>
 <div class=row>${options.map((c,j)=>'<button data-choice='+j+' '+(session.feedback?'disabled':'')+'>'+safeText(c)+'</button>').join('')}</div>
 ${session.feedback?'<p role=status><b>'+Math.round(100*credit(picked))+' / 100 points · '+(accepted(picked)?'Correct.':'You chose '+safeText(options[picked])+'. Correct answer · '+safeText(options[answer])+'.')+'</b> '+safeText(reason)+'</p>':''}</div>`
 work.querySelectorAll('[data-choice]').forEach((button,j)=>button.onclick=()=>{
  const correct=accepted(j)
  const updated={...session,feedback:true,finished:i===questions.length-1,answers:[...session.answers,j],
   correct:session.correct+Number(correct),missed:correct?session.missed:[...session.missed,questions[i]]}
  if(saveCamp(day,updated,1,credit(j)))startCamp(day)
 })
 if(session.finished){
  work.insertAdjacentHTML('beforeend','<h3>Session results</h3><p>'+campSummary(session)+'</p>'+campNext(day))
 }else if(session.feedback){
  work.insertAdjacentHTML('beforeend','<button class=primary id=campContinue>'+(i===session.review.length&&count?'Deal first hand':'Continue')+' →</button>')
  $('campContinue').onclick=()=>{
   if(saveCamp(day,{...session,feedback:false}))startCamp(day)
  }
 }
}
function campNext(day){
 if(day===19)return '<p>Festival complete. Use Tournament review to keep working on your toughest spots.</p>'
 const next=state.campSessions?.[day+1],reviews=next?.review||campReviews(day+1)
 return drillPreview(campDrills(next,day+1))+'<p>Next session · '+colomboDays[day+1][0]+'. '+(reviews.length?'Includes '+reviews.length+' mistake'+(reviews.length===1?'':'s')+' to retry.':'No extra retries scheduled.')+'</p>'+btn('View next session','showColombo('+(day+1)+')')
}

// Reuse the EV worker and index once per hand. Imported Friends exports
// and same-browser summaries share the same immutable hand ID.
let trainingRecords=[],trainingLoad
function loadTournamentTraining(){
 const panel=$('evTrends')
 panel.innerHTML='<h2>Tournament progress</h2><p id=trainingStatus role=status>Checking saved decisions…</p>'
 const status=$('trainingStatus')
 const job=(async()=>{
  let stored=[],warning=''
  try{stored=await trendStore('readonly',s=>s.getAll())}
  catch{warning='Browser storage is unavailable. Only hands in History are included.'}
  const legacy=stored.filter(h=>h.evVersion!==reviewVersion&&h.source==='Friends')
  stored=stored.filter(h=>h.evVersion===reviewVersion)
  const cache=new Map(stored.map(h=>[h.id,h]))
  const records=new Map(stored.filter(h=>h.source==='Friends').map(h=>[h.id,h]))
  const hands=state.hands.filter(h=>h.id&&h.bb>0&&(h.source==='Friends'||h.source==='Practice'&&h.tournament))
  rebuildPressureHistory(hands)
  const updates=[]
  const recover=tournamentDates(mergeFriendsResults({ledger:[...(state.wallet?.ledger||[])],balance:0}).ledger)
  let rebuilt=0
  async function checkpoint(){
   if(!updates.length||writeBlocked)return
   const batch=updates.splice(0)
   try{await trendStore('readwrite',s=>{for(const row of batch)s.put(row)})}
   catch{warning='New results could not be cached. Keep your history to recalculate them.'}
  }
  for(const [i,h] of hands.entries()){
   if(!panel.isConnected)return
   let record=cache.get(h.id)
   if(!record?.opportunities||record.readSignature!==readSignature(h)){
    status.textContent='Analyzing tournament hands · '+(i+1)+' / '+hands.length
    await prepareDecisions(h)
    record=trainingHandSummary(h)
    rebuilt++
    if(rescoreOnly){decisionCache.delete(h);reviewJobs.delete(h)}
    updates.push(record)
   }else if(!record.stage){
    record={...record,...readinessContext(h)}
    updates.push(record)
   }
   const dated=recover(record,h)
   if(dated!==record)updates.push(dated)
   records.set(h.id,dated)
   if(updates.length>=25)await checkpoint()
  }
  for(const [id,row] of records){
   if(row.played||row.source!=='Friends')continue
   const dated=recover(row)
   if(dated!==row){records.set(id,dated);updates.push(dated)}
  }
  await checkpoint()
  if(!panel.isConnected)return
  const missing=legacy.filter(h=>!records.has(h.id)).length
  if(missing)warning+=' '+missing+' older Friends hands need their original history. Reopen Friends review or import the export to include them.'
  trainingRecords=[...records.values()]
  if(rescoreOnly){
   const {total,patterns}=tournamentTrends(trainingRecords,'All')
   const ready=seriesReadiness(trainingRecords,state.readinessLog,colomboDay())
   const rows=patterns.slice(0,5).map(p=>'<li>'+safeText(p.label)+' · '+dollars(p.prizeLoss)+' virtual · '+evNumber(p.loss)+' BB lost</li>').join('')
   panel.innerHTML='<h3>Review complete · '+trainingRecords.length+' hands · '+rebuilt+' recalculated</h3>'+
    '<p>'+sum(trainingRecords.map(h=>h.priced||0))+' ICM decisions · '+sum(trainingRecords.map(h=>h.reads||0))+' with pressure reads · '+sum(trainingRecords.map(h=>h.assumed||0))+' with assumed payouts · '+total.n+' decisions · '+total.count+' clear mistakes · '+evNumber(total.loss)+' BB lost · '+total.skipped+' skipped</p>'+
    '<p>'+['Solo','Friends'].map(source=>{
     const group=trainingRecords.filter(h=>h.source===source)
     return source+' · '+group.filter(h=>h.played).length+' of '+group.length+' dated ('+group.filter(h=>h.tournamentDate).length+' by tournament)'
    }).join(' · ')+'</p>'+
    '<p>Sri Lanka readiness · decision quality · '+(ready.score==null?'Awaiting dated hands':ready.score+' / 100'+(ready.provisional?' · provisional':''))+'</p>'+
    prizeProgress(trainingRecords,colomboDay())+drillPreview(dailyPatterns(trainingRecords,state.patternScores,colomboDay()))+'<ol>'+rows+'</ol><p>'+safeText(warning)+'</p><p>Snapshot of saved hands. You can close this tab.</p>'
   return
  }
  drawTournamentTraining(panel,'All',warning)
  drawReadiness()
  const select=$('campDay')
  if(select&&!$('campStart').disabled)showColombo(+select.value)
 })().catch(()=>{panel.innerHTML='<p>Could not load tournament trends. Reopen Training to retry.</p>'})
 trainingLoad=job
 job.finally(()=>{if(trainingLoad===job)trainingLoad=null})
}
function drawTournamentTraining(panel,filter,warning){
 const {total,sources,daily,undated,patterns}=tournamentTrends(trainingRecords,filter)
 const bb=x=>evNumber(x)+' BB'
 const repeated=patterns.filter(p=>p.count>1)
 const [latest,prior]=daily
 const change=prior?latest[1].rate-prior[1].rate:null
 const date=d=>new Date(d+'T00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
 const maxRate=Math.max(1,...daily.map(([,d])=>d.rate))
 function dayRow([iso,d]){
  return `<div class=trendDay><div class="row spread"><b>${date(iso)}</b><b>${bb(d.rate)} / 100</b></div>
   <div class=trendTrack><div style="width:${100*d.rate/maxRate}%"></div></div>
   <span>${d.count} misses in ${d.n} decisions · ${bb(d.loss)} lost</span></div>`
 }
 function impactPanel(score,results){
  if(!score?.firstPractice)return '<p class=note>'+(score?.n?'Earlier drills were undated. ':'')+'Answer a practice hand to start comparing tournament play.</p>'
  const when=new Date(score.firstPractice).toLocaleString('en-GB',{timeZone:'Asia/Colombo',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
  function sample(title,s){
   return '<div><small>'+title+'</small><b>'+(s.n?bb(s.loss)+' lost':'No sample')+'</b><span>'+s.misses+' misses / '+s.n+'</span><span>'+(s.n?bb(s.rate)+' / 100':'—')+'</span></div>'
  }
  return '<div class=impact><h3>Did practice carry over?</h3><p>First tracked drill · '+when+' Colombo</p>'+results.map(r=>{
   const verdict=r.change===null?'Need play on both sides':Math.abs(r.change)<.05?'Rate unchanged':bb(Math.abs(r.change))+(r.change<0?' less':' more')+' lost per 100'
   return '<section><b>'+r.source+'</b> · '+(r.matched?'Comparable decisions':'All scored decisions · older history')+
    '<div class=impactGrid>'+sample('Before',r.before)+sample('After',r.after)+'</div>'+
    '<strong class="'+(!r.ready?'':r.change<0?'lower':r.change>0?'higher':'')+'">'+verdict+'</strong>'+
    (r.ready?'':'<p class=note>Early sample · 10 decisions needed on each side for training adjustments.</p>')+'</section>'
  }).join('')+'<p class=note>Comparable decisions offered both actions on this street. Only dated hands count. Rates show estimated EV lost in BB per 100 decisions. Cards, stack depth and opponents can change the result.</p></div>'
 }
 function patternRow(p){
  const example=p.examples[0],score=state.patternScores?.[p.label]
  const results=practiceImpact(trainingRecords,p.label,score).filter(r=>filter==='All'||filter===r.source)
  const trend=results.map(r=>r.source+' · '+(!r.ready?'Collecting hands':Math.abs(r.change)<.05?'Flat':bb(Math.abs(r.change))+(r.change<0?' less':' more')+' / 100')).join('<br>')
  const totals=new Map()
  for(const r of p.examples)totals.set(r.day,(totals.get(r.day)||0)+r.loss)
  const recent=daily.slice(0,7).map(([iso])=>date(iso)+' · '+bb(totals.get(iso)||0)).join('<br>')
  return `<details class=trendLeak><summary>${safeText(p.label)}<br><strong>${bb(p.loss)} lost</strong> · ${p.count} ${p.count===1?'time':'times'}${score?.n?'<br>Practice · '+score.hits+' / '+score.n+' correct · '+evSigned(score.saved)+' BB saved':''}${trend?'<br>'+trend:''}</summary>
   ${impactPanel(score,results)}
   <div class=patternStart><button class=primary data-pattern=${patterns.indexOf(p)}>Practice similar hands</button>
   ${patternProgress(state.patternScores?.[p.label])}</div>
   <p>${['Solo','Friends'].map(source=>{const list=p.examples.filter(e=>e.source===source);return list.length?source+' · '+list.length+' for '+bb(list.reduce((a,r)=>a+r.loss,0)):''}).filter(Boolean).join(' / ')}</p>
   ${p.count>1&&recent?'<p><b>Loss by day</b><br>'+recent+'</p>':''}
   <small>Costliest example · ${safeText(example.quiz[0].split(' · ')[0])}</small>
   <h3>${safeText(example.chosen)} → ${safeText(example.best)}</h3>
   <p>${safeText(example.context)}</p><p>${safeText(example.quiz[3])}</p></details>`
 }
 const single=patterns.filter(p=>p.count===1)
 panel.innerHTML=`<div class="row spread"><h2>Tournament progress</h2><button id=trendReload>Refresh</button></div>
 <div class="row evTabs">${['All','Solo','Friends'].map(s=>'<button data-source="'+s+'" aria-pressed="'+(filter===s)+'">'+s+'</button>').join('')}</div>
 ${warning?'<p>'+warning+'</p>':''}
 ${total.n?`<div class=evLead><small>ESTIMATED EV LOST</small><h3>${bb(total.loss)}</h3>
 <b>${total.count} clear mistakes in ${total.n} analyzed decisions</b></div>
 <p>${[...sources].map(([s,d])=>s+' · '+bb(d.loss)+' lost over '+d.n+' decisions').join(' / ')}</p>
 <div class=trendGrid><div><h3>Recurring mistakes</h3>
 ${repeated.map(patternRow).join('')||'<p>No category has appeared twice yet.</p>'}
 ${single.length?'<details><summary>One-time mistakes ('+single.length+')</summary>'+single.map(patternRow).join('')+'</details>':''}
 </div><div><h3>Daily EV loss</h3>
 <p>Big blinds lost per 100 analyzed decisions. Lower is better.</p>
 ${prior?'<p><b>'+ (Math.abs(change)<.05?'Unchanged':bb(Math.abs(change))+(change<0?' less':' more'))+' per 100</b> on '+date(latest[0])+' versus '+date(prior[0])+'.</p>':'<p>Play on two dated days to see your change.</p>'}
 ${daily.slice(0,7).map(dayRow).join('')}
 ${daily.length>7?'<details><summary>Earlier days</summary>'+daily.slice(7).map(dayRow).join('')+'</details>':''}
 ${trainingRecords.some(h=>h.tournamentDate)?'<p>Older hands use Solo registration or Friends result dates when hand times are missing. Same-day estimates are excluded from before/after practice comparisons.</p>':''}
 ${undated?.n?'<p>Undated · '+undated.n+' decisions, '+bb(undated.loss)+' lost. Included in patterns and totals, excluded from daily comparisons.</p>':''}
 </div></div>`:'<p>No scored tournament decisions yet. Play solo or Friends, or import a completed hand archive under History.</p>'}
 <p class=note>${total.skipped?total.skipped+' decisions could not be scored. ':''}EV loss compares your action with the recommended option. Close estimates count toward volume but add no loss. Hold’em includes later bets and reraises. River uses offline GTOpen estimates for selected preflop spots and heads-up or three-way responses after the flop. Payout spots use ICM in BB equivalents. Small samples can swing widely. Days follow Colombo time.</p>
 <details><summary>How this changes training</summary><p>New sessions prioritize mistakes repeated at least twice after practice when the loss rate is flat or higher, even after drill mastery. Lower rates across measured sources move a mistake behind other recurring losses. Within each group, prioritize estimated virtual prize money missed, then BB lost. Hands without a payout estimate still count in BB. Rates need 10 decisions on each side in the same source. Prep targets two patterns with two hands each, plus one rotating hand from the next three patterns. From travel day, focus on one hand for the top pattern. One overdue mastery check comes first, oldest due first. Get 8 of 10 right to schedule a check in three Colombo days. Miss it and rebuild with three consecutive correct answers and 8 of 10 overall. Each session also adds up to one original mistake from each source. Within the most recent 200 scored hands per source, repeated patterns come first, then estimated BB lost. Correctly retried spots retire. Started sessions keep their original questions.</p>
 <p>Friends saves local EV summaries without names or private cards. Refresh after playing in another tab. On another device, export Friends hands and import them under History.</p></details>`
 panel.querySelectorAll('[data-source]').forEach(b=>b.onclick=()=>drawTournamentTraining(panel,b.dataset.source,warning))
 panel.querySelectorAll('[data-pattern]').forEach(button=>button.onclick=()=>{
  const pattern=patterns[+button.dataset.pattern]
  practicePattern(panel,pattern,()=>{
   drawTournamentTraining(panel,filter,warning)
   if($('campDay'))showColombo(+$('campDay').value)
   const back=panel.querySelector('[data-pattern="'+button.dataset.pattern+'"]')
   back.closest('details').open=true
   back.focus()
   back.scrollIntoView({block:'center'})
  })
 })
 $('trendReload').onclick=loadTournamentTraining
 $('trendReload').addEventListener('practiceupdated',()=>drawTournamentTraining(panel,filter,warning))
}

function patternProgress(score){
 if(!score?.n)return '<p>Build consistency · Get 8 of the last 10 decisions right.</p>'
 const last=score.recent.slice(-10),right=sum(last),consistent=patternMastered(score)
 const wait=(score.due??colomboDay())-colomboDay()
 const status=consistent?(wait>0?'Mastery check in '+wait+' day'+(wait===1?'':'s'):'Mastery check due'):score.rebuilding?'Rebuild · Get 3 in a row and 8 / 10':''
 const prior=score.recent.length===20?' · Previous 10 · '+sum(score.recent.slice(0,10))+' / 10':''
 return `<div class=patternProgress><b>${consistent?'Consistent':'Target 8 / 10'} · Latest ${right} / ${last.length}</b>${prior}${status?'<p>'+status+'</p>':''}
 <div class=patternDots aria-hidden=true>${Array.from({length:10},(_,i)=>i>=last.length?'<i>·</i>':last[i]?'<i class=hit>✓</i>':'<i class=miss>×</i>').join('')}</div>
 <p>${score.hits} / ${score.n} correct overall · Streak ${score.streak}</p>
 <b>Practice EV saved · ${evSigned(score.saved)} BB</b><br>
 ${score.points!=null?'<p>'+Math.round(100*score.points/score.n)+' / 100 average · '+evSigned(score.entrySaved)+' entries in practice EV vs repeating the original play</p>':''}
 <span>EV missed vs best · ${evNumber(score.lost)} BB</span></div>`
}
async function nextPatternSpot(pattern,score,active){
 // Mix in counterexamples, including hands where repeating the habit is right.
 const counter=Math.random()<.32
 let fallback
 const number=score?.n||0
 const example=pattern.examples[number%pattern.examples.length]
 for(let attempt=0;attempt<16&&active();attempt++){
  const spot=patternDeal(pattern,number)
  const {hand,index,leak}=spot
  if(hand.hole.slice().sort().join('')===score?.lastHole)continue
  await prepareDecisions(hand,false,index)
  const model=decisionEV(hand,index)
  if(!model?.clearBest)continue
  const base=patternBaseline(model,leak)
  if(!base)continue
  spot.base=base;spot.model=model
  const correction=model.best.label.split(' ')[0]===example.best.split(' ')[0]&&base!==model.best
  if(counter?base===model.best:correction)return spot
  if(!fallback||(!counter&&fallback.base===fallback.model.best))fallback=spot
  if(attempt>=7&&fallback)break
 }
 return fallback
}
function practicePattern(panel,pattern,leave,record){
 const label=pattern.label
 panel.innerHTML=`${record?'<b>'+evNumber(pattern.loss)+' BB lost in tournaments · '+(pattern.check?'Retention test':'Targeted hand')+'</b>':'<div class="row spread"><h2>Practice a mistake</h2><button id=exitPattern>Back to progress</button></div>'}
 <div class=evLead><small>6-MAX HOLD’EM · PAYOUT EV</small><h3>${safeText(label)}</h3></div>
 <div class=patternRound></div><div class=patternStats></div>
 <details><summary>How scoring works</summary><p>Get 8 of the latest 10 decisions right to reach consistency. Only the first answer counts. You can keep going after reaching the target. Progress combines Solo and Friends for this mistake.</p>
 <p>Practice EV saved compares each answer with repeating the old action on the same simulated hand. Small and large sizing use the smallest and largest tested amounts. Other bets and raises use the smaller size. A worse choice subtracts EV. EV missed uses the recommended move. Either accepted answer counts as zero missed.</p>
 <p>These are simulated big blinds, separate from tournament results. Hold’em drills simulate reraises and future bets. GTOpen provides preflop benchmarks and estimates how often opponents fold on similar heads-up and three-way boards. Close estimates are skipped. Any preflop free check is from the big blind.</p></details>`
 const find=id=>panel.querySelector('#'+id)
 const round=panel.querySelector('.patternRound'),stats=panel.querySelector('.patternStats')
 if(!record)find('exitPattern').onclick=leave
 async function next(){
  const score=state.patternScores?.[label]
  stats.innerHTML=patternProgress(score)
  round.innerHTML='<p role=status>Dealing and comparing legal actions…</p>'
  panel.scrollIntoView({block:'start'})
  const spot=await nextPatternSpot(pattern,score,()=>round.isConnected)
  if(!round.isConnected)return
  if(!spot){
   round.innerHTML='<p>No clear comparison in this batch.</p><button>Deal again</button>'
   round.querySelector('button').onclick=next
   return
  }
  const {hand,index,model,base,depth,hero,streetName}=spot,e=hand.events[index]
  const seat=i=>practiceSeats[hand.order.indexOf(i)]
  const log=hand.events.slice(0,index).filter(a=>a.a!=='post'&&a.a!=='fold').map(a=>
   street(a.b)+' · '+(a.i===0?'You':seat(a.i))+' · '+liveLabel(a)).join('<br>')
  const moves=model.moves.slice().sort((a,b)=>a.x-b.x)
  round.innerHTML=`<div class=patternFelt><small>HAND ${(score?.n||0)+1} · ${streetName.toUpperCase()}</small>
   <h3>${practiceSeats[hero]} · ${depth} BB starting stacks</h3>
   ${hand.equityField?'<p>Six left · Practice payouts '+hand.equityField.prizes.join('/')+'% · Maximize payout EV</p>':'<p>Chip EV practice</p>'}
   <div class=evCards><div><small>Your cards</small><div>${display(hand.hole)}</div></div>
   ${e.b.length?'<div><small>Board</small><div>'+display(e.b)+'</div></div>':''}</div>
   <p>Pot ${e.pot} · ${e.cost?'Call '+e.cost:'Free to check'} · Behind ${e.stack}</p></div>
   <p class=note>Blinds 10 / 20${hand.events.some(a=>a.bba)?" · BB ante 20":""} · All amounts in chips · Folds omitted</p>
   <div class=patternHistory>${log||'Unopened pot'}</div>
   ${spot.tendency?'<p><b>Opponent read</b> · '+safeText(spot.tendency)+'</p>':''}
   <h3>What would you do?</h3><div class=row>${moves.map((m,i)=>'<button data-answer='+i+'>'+m.label+'</button>').join('')}</div>
   <div class=patternAnswer id=${record?'dailyAnswer':'patternAnswer'} role=status></div>`
  const answers=round.querySelectorAll('[data-answer]')
  let graded=false
  answers.forEach((button,i)=>button.onclick=()=>{
   if(graded)return
   graded=true
   const score=state.patternScores?.[label]
   const choice=moves[i],right=acceptsMove(model,choice),updated=schedulePattern(score,patternResult(score,spot,choice),colomboDay())
   const previous=state.patternScores
   state.patternScores={...previous,[label]:updated}
   const delta=(choice.ev-base.ev)/hand.bb
   const credit=decisionCredit(model,choice)
   const saved=record?record(right,delta,credit):saveReadiness(1,credit)
   if(saved&&!record)drawReadiness()
   if(!saved)state.patternScores=previous
   answers.forEach((b,k)=>{b.disabled=true;b.classList.toggle('primary',k===i)})
   stats.innerHTML=patternProgress(saved?updated:score)
   const answer=round.querySelector('.patternAnswer')
   answer.innerHTML=`<div class=decisionEV><h3>${right?'Correct · '+choice.label:'Prefer · '+model.best.label}</h3>
    <p>${safeText(decisionReason(hand,index,{...model,chosen:choice,close:right&&!model.clearBest}))}</p>
    ${rangePanel(model)}
    <p class=note>You chose ${choice.label} · ${evNumber(right?0:(model.best.ev-choice.ev)/hand.bb)} BB missed${model.icm?' · Payout adjusted':''}</p>
    <details><summary>Compare all actions</summary>${moves.map(m=>'<p>'+m.label+' · '+evSigned(m.ev)+(model.icm?' chip equivalents · '+payoutShare(m.prizeEV,model.pool)+' of pool':' chips EV')+' · '+riskStats(m)+'</p>').join('')}</details></div>
    ${saved?'':'<p>Progress could not be saved.</p>'}
    ${record?'<button id=drillContinue class=primary>'+(saved?'Continue →':'Retry hand')+'</button>':'<div class=row><button id=dealAnother class=primary>Next hand →</button><button id=finishPattern>Finish practice</button></div>'}`
   if(record){
    find('drillContinue').onclick=leave
    if(saved)$('trendReload')?.dispatchEvent(new Event('practiceupdated'))
   }
   else{
    find('dealAnother').onclick=next
    find('finishPattern').onclick=leave
   }
   answer.scrollIntoView({block:'nearest'})
  })
 }
 next()
}

// Include the training evidence in the same checkpoint as its answer.
function saveReadiness(n,hits){
 if(!n)return save()
 const day=colomboDay(),previous=state.readinessLog,old=previous?.[day]
 state.readinessLog={...previous,[day]:{n:(old?.n||0)+n,hits:(old?.hits||0)+hits}}
 if(save())return true
 state.readinessLog=previous
 return false
}
function prizeProgress(records,today){
 const events=new Map()
 const recent=[{n:0,cost:0},{n:0,cost:0}]
 for(const h of records){
  if(!h.played||!h.priced)continue
  const age=today-colomboDay(h.played)
  if(age<0||age>=14)continue
  const cost=sum(h.rows.map(r=>r.entryLoss||0)),week=recent[Number(age>=7)]
  week.n+=h.priced;week.cost+=cost
  if(h.event){
   const id=h.source+'/'+h.event
   events.set(id,(events.get(id)||0)+cost)
  }
 }
 if(!recent.some(w=>w.n))return ''
 const rate=w=>w.n?evNumber(100*w.cost/w.n)+' entries ('+w.n+' decisions sampled)':'Awaiting hands'
 return '<h3>Prize EV to recover</h3><p>Cost per 100 ICM decisions<br>Last 7 days · '+rate(recent[0])+'<br>Previous 7 days · '+rate(recent[1])+'</p>'+
  (events.size?'<p>Estimated ROI drag before fees · '+evNumber(100*sum([...events.values()])/events.size)+' percentage points per recorded event ('+events.size+' events). This sums missed prize EV in entry units. Hands can be incomplete and different choices change later hands. Net expected ROI is unknown.</p>':'')+
  '<p>Cash confidence · Compare your ITM chances in hand review. River favors a higher chance of cashing on equal payout EV and shows close alternatives.</p>'
}
function drawReadiness(){
 const panel=$('dailyReadiness')
 if(!panel)return
 const today=colomboDay()
 const week=Array.from({length:7},(_,i)=>seriesReadiness(trainingRecords,state.readinessLog,today-6+i))
 const now=week[6],last=week[5]
 const date=i=>new Date(colomboStart+i*86400000).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
 const score=b=>b.score==null?'—':b.score
 const delta=now.score!=null&&last.score!=null&&Object.keys(now.sources).every(k=>!!now.sources[k].n===!!last.sources[k].n)?now.score-last.score:null
 const targets=[]
 function action(b){
  if(!b.top)return ''
  const [label,loss]=b.top
  return '<button data-focus="'+(targets.push(label)-1)+'">Practice · '+safeText(label)+' · '+evNumber(loss)+' BB missed →</button>'
 }
 function rows(groups){
  return Object.entries(groups).map(([name,b])=>!b.n&&name==='Unknown'?'':`<div class=readyLine>
   <div class="row spread"><b>${name}</b><b>${b.n?b.score+' / 100':'No sample'}</b></div>
   ${b.n?'<progress max=100 value='+b.score+' aria-label="'+name+'"></progress><small>'+b.n+' decisions · '+evNumber(b.lost)+' BB lost'+(b.priced?' · '+dollars(b.prizeLoss)+' virtual payout EV missed ('+b.priced+' priced)':'')+(b.n<10?' · Small sample':'')+'</small>'+action(b):''}</div>`).join('')
 }
 const gaps=Object.entries(now.sources).filter(([,b])=>b.needed).map(([s,b])=>b.needed+' more '+s+' '+(s==='Training'?'answers':'decisions'))
 const evidence=Object.entries(now.sources).map(([s,b])=>'<div>'+s+'<b>'+score(b)+'</b><small>'+(b.n?(s==='Training'?evNumber(b.credit)+' / '+b.n+' practice points':(b.n-b.hits)+' misses / '+b.n+' decisions'):'No sample')+'</small></div>').join('')
 const ledger=bank().ledger.filter(r=>{
  const day=colomboDay(Date.parse(r.date))
  return r.kind==='result'&&day>=today-13&&day<=today
 })
 const actual=cashStats({opening:0,ledger})
 const results=ledger.length?'<p><b>Settled results · '+ledger.length+' events</b><br>'+dollars(actual.gross)+' prizes − '+dollars(actual.entries)+' entries including fees = <b>'+signed(actual.net)+' net</b> in virtual cash.'+(actual.entries?' Realized ROI '+evNumber(100*actual.net/actual.entries)+'%.':'')+' Results include luck.</p>':''
 const sample=now.overall
 const cost=sample.n?'<p>'+sample.hits+' of '+sample.n+' tournament decisions had no clear miss. The other '+(sample.n-sample.hits)+' cost an estimated <b>'+evNumber(sample.lost)+' BB</b> ('+evNumber(100*sample.lost/sample.n)+' BB per 100 decisions).</p>':''
 const prizeReport=sample.priced?'<p><b>'+dollars(sample.prizeLoss)+' virtual payout EV missed</b> across '+sample.priced+' of '+sample.n+' decisions with ICM estimates ('+dollars(100*sample.prizeLoss/sample.priced)+' per 100 priced decisions). '+sample.assumed+' use assumed payouts at $100 per entry. Recorded events use their own stakes. These are estimated missed opportunities.</p>':
  sample.n?'<p>Chip EV only. No decisions with complete payout estimates in this window.</p>':''
 const focus=sample.prizeTop?'<p>Start here · Halve this pattern’s cost to save '+evNumber(50*sample.prizeTop[1]/sample.priced)+' entries per 100 ICM decisions. Reduce the number of clear mistakes to raise your score. Then test it in your next tournament.</p><button data-focus="'+(targets.push(sample.prizeTop[0])-1)+'">Practice · '+safeText(sample.prizeTop[0])+' · '+evNumber(sample.prizeTop[1])+' entries →</button>':now.overall.top?'<p>Largest tournament loss over 14 days</p>'+action(now.overall):
  now.overall.n?'<p>No clear misses recorded. Rehearse a bubble decision and identify who covers you.</p>':'<p>Play a Solo or Friends tournament to identify your biggest leak.</p>'
 panel.innerHTML=`<div class="row spread"><b>Sri Lanka readiness · decision quality · ${date(today)}</b><small>14 DAYS</small></div>
 <div class=readyTotal><strong>${score(now)}</strong> / 100 · ${now.score==null?'Awaiting data':now.provisional?'Provisional':'Practice indicator'}
 ${delta==null?'':'<small> · '+(delta>0?'+':'')+delta+' vs yesterday</small>'}</div>
 <p>${sample.n?'<b>'+(sample.n-sample.hits)+' clear mistakes in '+sample.n+' decisions</b> · '+evNumber(100*sample.hits/sample.n)+'% without a clear miss.'+(sample.priced?' Prize EV missed · '+(100*sample.entryLoss/sample.priced).toFixed(2)+' entries missed per 100 ICM decisions.':' Chip-only accuracy.'):'Practice only until you play a tournament.'} Sri Lanka practice goal · 90% of decisions without a clear model miss. Track realized ROI separately. There is no validated profitable score cutoff.</p>
 ${sample.n?'<p><b>Opponent reads</b> · '+sample.reads+' decisions had a fold tendency for the tested opening size or bet. Compare the estimated chance everyone folds with the break-even rate in review. Reassess when opponents start defending.</p>':''}
 ${focus}
 <div class=readySources>${evidence}</div>
 ${gaps.length?'<p>To move beyond provisional, record '+gaps.join(' and ')+' in this window.</p>':''}
 ${results}
 ${prizeProgress(trainingRecords,today)}
 ${prizeReport}
 ${cost}
 <details><summary>Stages, stacks and daily scores</summary>
 <div class=readyWeek>${week.map((b,i)=>'<span>'+date(today-6+i)+'<b>'+score(b)+'</b></span>').join('')}</div>
 <p>Each day shows its trailing 14 days in Colombo time. A dash means no data.</p>
 <h3>Tournament stage</h3>${rows(now.stages)}
 <h3>Starting stack in big blinds</h3>${rows(now.stacks)}
 <p>Early means over half the field remains. Later runs to the bubble. Heads-up and the bubble take precedence over final table. Unknown includes older hands missing context.</p>
 <h3>How to read this score</h3>
 <p>Solo and Friends decisions count equally. Stage and stack scores use the same formula. The score is the percentage without a clear model miss. Drills prioritize repeated losses in entry units across stakes. In 800 matched simulated events per strategy, automatic aggression earned +93.6% ROI against fixed bots and −27.3% against adaptive bots. Selective steals and small heads-up bets earned +49.8% against adaptive bots. Standard play earned +17.5%. These are simulated after-fee results. Live opponents can respond differently. Practice keeps partial credit separately and only sets the headline before tournament data arrives.</p>
 <p>Provisional until 30 decisions per tournament source and complete payout coverage. Only dated records count. Older undated exercises are excluded. Close estimates count as no clear miss. Saved Hold’em hands are rescored with future betting and available ICM data. Past exercise scores are preserved. This score cannot predict winnings.</p></details>`
 panel.querySelectorAll('[data-focus]').forEach(button=>button.onclick=()=>{
  const pattern=tournamentTrends(trainingRecords).patterns.find(p=>p.label===targets[+button.dataset.focus])
  if(!pattern)return
  const trends=$('evTrends')
  practicePattern(trends,pattern,()=>{
   loadTournamentTraining()
   panel.scrollIntoView({block:'start'})
  })
 })
}
