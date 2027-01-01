// Poker room UI with a local, virtual bankroll.
const dollars=cents=>(cents<0?'−':'')+'$'+(Math.abs(cents)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const signed=cents=>(cents>0?'+':'')+dollars(cents)
const num=v=>v.toLocaleString('en-US')
const units=[1,5,25,100,500,1000,5000,25000]
const paintColors=['#f5eee1','#df4844','#36ad79','#303748','#945bc1','#e4ab37','#4485d8','#d46098']
function countChips(stack){
 // Leave change for betting. Compact large amounts without losing a unit.
 let left=stack,piles=[]
 for(let j=units.length-1;j>=0;j--){
  const value=units[j]
  let count=Math.floor(left/value)
  if(j>0&&count<15&&piles.length<2)count=count<4?0:count-2
  if(count){piles.push({value,count,color:paintColors[j]});left-=count*value}
 }
 return piles
}
function towers(value){
 return countChips(value).map(p=>`<i class="tower" style="--ink:${p.color};--layers:${p.count}"></i>`).join('')
}
function chipBank(amount,i,x,y,bb,preview){
 if(!amount&&i)return ''
 const desc=names[i]+' · '+num(amount)+' chips · '+(amount/bb).toFixed(1)+' BB'
 const px=i?(x===50?39:50+(x-50)*.735):36
 const py=i?(x===9||x===91?59:49+(y-49)*.61):88
 const hero=i===0&&!g?.watching
 const marker=hero?'<strong>YOUR STACK</strong>':''
 return `<button type="button" class="rack" data-lane="${x===9?"left":x===91?"right":""}" data-owner="${hero?'hero':'rival'}" style="left:${px}%;top:${py}%" title="${desc}" aria-label="${desc}" onclick="inspectStack(${i},${amount},${bb})">${marker}${amount?towers(amount):'<b>ALL IN</b>'}${!preview&&state.countLabels?'<span>'+num(amount)+'</span>':''}</button>`
}
function legend(){
 return '<div class=key>'+units.map((v,i)=>'<span><i style="--ink:'+paintColors[i]+'"></i>'+num(v)+'</span>').join('')+'</div>'
}
const stackPrompt='Select a stack for its value and chip count.'
let stackReadout=stackPrompt,stackTimer
function inspectStack(i,value,bb){
 const el=$('countReadout')
 if(!el)return
 el.innerHTML=stackReadout='<b>'+names[i]+' · '+num(value)+' chips · '+(value/bb).toFixed(1)+' BB</b> &nbsp; '+countChips(value).map(p=>p.count+' × '+num(p.value)).join(' · ')
 clearTimeout(stackTimer)
 stackTimer=setTimeout(()=>{
  stackReadout=stackPrompt
  setClockText('countReadout',stackPrompt)
 },5000)
}
function legended(){
 return '<div class="chipGuide"><div id=countReadout aria-live=polite>'+stackReadout+'</div>'+legend()+'</div>'
}
function syncNames(){
 for(let i=0;i<names.length;i++)names[i]=entrant(g?.ids?.[i]??i)
}
function gameName(variant){
 return variant==='omaha'?'Pot-limit Omaha':variant==='crazy'?'Crazy Pineapple':variant==='pineapple'?'Pineapple (archive)':'NL Hold’em'
}
function tableGame(game){
 const cycle=formats[game.field?.format||game.format]
 return (cycle?.length>1?'Mix · ':'')+gameName(game.variant)
}
function gameLabel(game){
 const format=game.field?.format||game.format
 const cycle=Object.hasOwn(formats,format)?formats[format]:formats.holdem
 const next=cycle[(cycle.indexOf(game.variant)+1)%cycle.length]
 return gameName(game.variant)+(cycle.length>1?' · Next level → '+gameName(next):'')
}
function gameOptions(){
 return `
 <option value=holdem>No-limit Hold’em</option><option value=omaha>Pot-limit Omaha · 4 cards</option>
 <option value=crazy>Crazy Pineapple · after flop</option>
 <optgroup label="Rotate each blind level"><option value=mixed>Hold’em / Omaha</option><option value=fruit>Hold’em / Crazy Pineapple</option>
 <option value=triple>Hold’em / Omaha / Crazy Pineapple</option></optgroup>`
}
function gamePicker(){
 return `<label>GAME<select id=gameFormat>${gameOptions()}</select></label>
 <details class=rulesInfo><summary>Game rules</summary><p class=note>Omaha uses exactly two hole cards and three board cards. Crazy Pineapple keeps three cards through flop betting. Discard one before the turn. Mixes switch on the first deal of each new level.</p></details>
 <details class=rulesInfo><summary>Meet the bots</summary><p>Two fictional opponents take cues from poker pros. The durrrr bot applies pressure in position, inspired by Tom Dwan. The Isildur1 bot reraises often and bets big, inspired by Viktor Blom. These fictional styles have no professional skill rating.</p>
 <p>Seven playing styles vary how often bots enter pots, raise, call and bluff. Before the flop they weigh position, stack depth and earlier raises. After the flop they simulate unseen cards and compare their estimated share of the pot with the price of calling. They bluff less often into a crowd.</p>
 <p>In Hold’em, short-stack bots compare shoving and calling ranges using position, antes and stack sizes. Prize-focused bots also weigh payout jumps. With more than two players, the opening calculation assumes one caller.</p>
 <p>Prize-focused bots protect payout equity with ICM. Title contenders play for chips and can pressure shorter stacks. Review big pots from the top five after the tournament.</p>
 <p>Adaptive rival adjusts to betting frequencies and cards shown at the table. In solo Hold’em it also uses your past practice decisions.</p></details>`
}
function antePicker(){
 return '<option value=bba>Big blind · 1 BB from L1</option><option value=on>Individual · L3+</option><option value=off>None</option>'
}
function discardControls(hand,handler){
 return `<strong>Discard one card ${g.variant==='crazy'?'before the turn':'before betting'}</strong><div class="row discardChoices">${hand.map((c,i)=>`<button onclick="${handler}('discard',${i})">Discard ${display([c])}</button>`).join('')}</div>`
}
function tournamentSettings(){
 return {seats:+$('chairs').value||9,tables:+$('fieldSize').value||1,stake:+$('stake').value||0,depth:+$('depth').value||50,seconds:+$('pace').value||300,format:$('gameFormat')?.value||'holdem',antes:$('antes').value==='bba'?'bba':$('antes').value!=='off',breaks:$('breaks').value!=='off'}
}
function reconcileLedger(w){
 w.ledger.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))
 if(!Number.isSafeInteger(w.opening))return
 let balance=w.opening
 for(let i=w.ledger.length-1;i>=0;i--)w.ledger[i].balance=balance+=w.ledger[i].amount
 w.balance=balance
}
function mergeFriendsResults(w){
 try{
  const updates=[]
  for(const key of Object.keys(localStorage))try{
   if(!/^riverResult\.[a-f0-9]{48}$/.test(key)||w.ledger.some(x=>x.id===key))continue
   const [entries,place,amount,time,split]=JSON.parse(localStorage[key])
   if(!Number.isInteger(entries)||entries<2||entries>90||!Number.isFinite(place)||place<1||place>entries||
    !Number.isSafeInteger(amount)||amount<0||amount>entries*100||!Number.isSafeInteger(time)||time<=0||time>8640000000000000)continue
   updates.push({id:key,entries,place,amount,time,split:!!split})
  }catch{} // One damaged record must not hide other tournaments.
  for(const item of updates.sort((a,b)=>a.time-b.time)){
   bookCash(w,'result',item.amount,{id:item.id,source:'Friends',entries:item.entries,place:item.place,split:item.split,cost:0,fee:0})
   w.ledger[0].date=new Date(item.time).toISOString()
  }
  if(updates.length)reconcileLedger(w)
 }catch{} // Storage may be disabled.
 return w
}
function performanceCard(w){
 const results=w.ledger.filter(x=>x.kind==='result'&&x.entries>1)
 const rating=results.length?Math.round(1000*sum(results.map(x=>x.exit?0:(x.entries-x.place)/(x.entries-1)))/results.length):'—'
 const wins=results.filter(x=>x.place===1&&!x.split&&!x.exit).length
 const friends=results.filter(x=>x.source==='Friends').length
 return `<section class=career><small>TOURNAMENT RECORD · THIS BROWSER</small>
 <h2>${wins} wins · ${results.length} events</h2>
 <b>Finish rating ${rating} / 1,000</b> · ${results.length-friends} solo · ${friends} Friends
 <p class=note>Average fraction of the field you outlasted. First scores 1,000, last or retired scores 0. A split uses the average remaining place.</p></section>`
}
function bank(){
 return mergeFriendsResults(state.wallet??=wallet())
}
function eventLabel(f){return f.tables>1?'MTT · '+f.tables+' tables':'Single table'}
function payoutList(f){
 if(!f.pool)return '<p>Free practice · Play for a finishing position.</p>'
 return '<div class=payoutList>'+f.prizes.map((v,i)=>'<div class="line row"><span>#'+(i+1)+'</span><b>'+dollars(v)+'</b></div>').join('')+'</div>'
}
function riskText(w,cost){
 if(!cost)return 'Free practice. Your bankroll stays unchanged.'
 if(cost>w.balance)return 'Insufficient practice funds. Choose a smaller entry or play for free.'
 const n=Math.floor(w.balance/cost),over=cost>w.limit*w.balance/100
 return pct(cost/w.balance)+' of bankroll · '+n+' entries available. '+(over?'Above your '+w.limit+'% target. Try a lower buy-in.':'Within your '+w.limit+'% practice target.')
}
function lobbyUpdate(){
 previewScene()
 const s=tournamentSettings(),f=eventTerms(s.seats,s.tables,s.stake),w=bank()
 $('lobbyPrice').innerHTML=`<div class="row spread"><small>VIRTUAL CASH</small><b>${dollars(w.balance)}</b></div>
 <div class="row spread"><span>Entry + fee</span><b>${dollars(f.stake)} + ${dollars(f.fee)}</b></div>
 <p class="note ${f.cost>w.limit*w.balance/100?'tip':''}">${riskText(w,f.cost)}</p>
 <button class="primary register" ${f.cost>w.balance?'disabled':''} onclick="start()">${f.cost?'Enter for '+dollars(f.cost):'Deal first hand'} →</button>`
 $('previewStats').innerHTML=`<div><small>PLAYERS</small><b>${f.entries}</b></div><div><small>PRIZE POOL</small><b>${dollars(f.pool)}</b></div><div><small>PLACES PAID</small><b>${f.pool?f.prizes.length:0}</b></div><div><small>FIRST PLACE</small><b>${dollars(f.prizes[0])}</b></div>`
 $('structure').innerHTML=`<details><summary>Prize ladder &amp; blind schedule</summary>${payoutList(f)}
 <p>${s.seconds/60} min levels · ${s.antes==='bba'?'Big blind ante from level 1 · live blind first':s.antes?'Individual antes from level 3':'No ante'} · ${s.breaks?'30-second break every 4 levels':'No breaks'}</p>
 ${levelList({...s,level:1})}</details>`
}
function levelList(f){
 return '<div class=levels>'+BLINDS.map((b,i)=>'<div class="'+(i+1===f.level?'now':'')+'">L'+(i+1)+' &nbsp; '+num(b/2)+' / '+num(b)+(f.antes==='bba'||f.antes&&i>=2?' · '+blindInfo(f,i+1).ante+' ante':'')+'</div>').join('')+'</div>'
}
// Session-only single hands. No shared game, wallet, history or Circuit writes.
const endgameSpots=[
 ['Heads-up · 15 BB',[15,15],[100]],
 ['Heads-up · 50 BB',[50,50],[100]],
 ['Bubble · middle stack',[18,42,6,24],[50,30,20]],
 ['Bubble · chip lead',[42,18,6,24],[50,30,20]],
 ['Final table · six left',[22,41,8,16,33,5],[40,24,15,10,7,4]],
 ['Final table · three left',[12,35,23],[50,30,20]]
]
function endgamePanel(){
 return `<details id=endgame><summary><b>Endgame practice</b> · Heads-up, bubble &amp; final table</summary>
 <p>Play one Hold’em hand at a time. Stacks reset and the button moves each hand. No buy-in or saved results.</p>
 <div class=row><label>Starting spot<select id=endSpot>${endgameSpots.map(([name],i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select></label>
 <label><input type=checkbox style="display:inline;width:auto" id=endAdaptive ${state.rivalEnabled?'checked':''}> Adaptive rivals</label>
 <button id=endStart class=primary onclick="startEndgame()">Deal practice hand</button></div>
 <div id=endTable></div></details>`
}
function startEndgame(session){
 const [label,depths,prizes]=session?.spot||endgameSpots[+$('endSpot').value]
 const root=$('endTable'),game=tournament(50,0,depths.length),bb=100
 const bots=[1,4,2,0,5,3,6,7].slice(0,depths.length-1).map(botIdentity)
 const names=['You',...bots.map(b=>b.name)]
 game.variant='holdem';game.types=[0,...bots.map(b=>b.type)]
 if(session){
  game.num=session.played
  game.button=((session.button??game.num)+depths.length-1)%depths.length
 }else if($('endAdaptive').checked)game.rivalStats=[]
 const chips=x=>+(x/bb).toFixed(2)
 const pct=x=>(x*100).toFixed(1)+'%'
 let lesson=''
 function nextHand(){
  game.stacks=depths.map(x=>x*bb)
  deal(game,bb,'bba')
  session?.setup?.(game)
  prepareContest(game,names,prizes,[],1)
  lesson=''
  run()
 }
 function run(){
  while(!game.done&&game.actor!==0)bot(game)
  if(game.done&&game.rivalStats)observeRivals(game)
  const offer=game.done?null:options(game)
  const live=game.order.filter(i=>!game.out[i])
  const pos=i=>i===game.button?'BTN'+(depths.length===2?' / SB':''):i===(game.order[2]??game.order[1])?'BB':i===game.order[1]?'SB':''
  const log=game.events.filter(e=>e.a!=='post').map(e=>
   street(e.b)+' · '+names[e.i]+' '+liveLabel(e).replace(/\d+$/,n=>chips(+n)+' BB'))
  const net=chips(game.stacks[0])-depths[0]
  root.innerHTML=`<small>${label} · Hand ${game.num} · ${game.rivalStats?'Adaptive':'Fixed'} rivals</small>
  <p class=note>Blinds 0.5 / 1 · BB ante 1 · Payouts ${prizes.join(' / ')}%</p>
  <div class=felt><div class=seats>${game.order.map(i=>`<div class="seat ${game.out[i]?'dim':''}">${names[i]} · ${pos(i)}
   <br>${chips(game.stacks[i])} BB · ${game.out[i]?'folded':game.done?'settled':game.stacks[i]?'bet '+chips(game.bet[i])+' BB':'all in'}
   ${game.done&&i&&live.length>1&&!game.out[i]?'<br>'+display(game.hole[i]):''}</div>`).join('')}</div>
   <div class=board>${display(game.board,5)}</div>
   <small>${street(game.board)} · ${game.done?'Total committed':'Pot'} ${chips(sum(game.paid))} BB</small>
   <div>${display(game.hole[0])}</div></div>
   <div class=log>${log.join('<br>')}</div>
   ${offer?`<div class=row><button id=endFold>Fold</button><button id=endCall class=primary>${offer.cost?'Call '+chips(offer.cost)+' BB':'Check'}</button>
    ${offer.raise?`<label>${game.high?'Raise to':'Bet'} (BB)<input type=number id=endSize step=.01 min=${chips(offer.min)} max=${chips(offer.max)} value=${chips(offer.min)}></label>
    <button id=endRaise>${game.high?'Raise':'Bet'}</button><button id=endJam>All in</button>`:''}</div><div id=endError role=status></div>`:
    `<p><b>${net>0?'+':''}${+net.toFixed(2)} BB</b> · ${game.awards.map((v,i)=>v?names[i]+' received '+chips(v)+' BB':'').filter(Boolean).join(' · ')}</p>
     <p>${lesson||'Review who covered whom before the hand. One outcome cannot tell you whether the play was profitable.'}</p>
     <button id=endNext class=primary>Next hand · rotate button</button>`}`
  if(!offer){
   if(session)session.finish(game,depths.map(d=>d*bb),names)
   else $('endNext').onclick=nextHand
   return
  }
  const logView=root.querySelector('.log')
  logView.scrollTop=logView.scrollHeight
  function play(action,to){
   const cost=offer.cost
   if(cost){
    const pot=botCallPot(game,0,cost),j=live.find(i=>i!==0)
    const risk=live.length===2&&(!game.stacks[j]||cost===game.stacks[0]||game.board.length===5)?
     tournamentPrice(game,0,j,cost,pot):undefined
    lesson='Last decision facing a bet · Calling '+chips(cost)+' BB into '+chips(pot)+' BB needed '+pct(cost/(pot+cost))+' chip equity before future betting.'+
     (risk!==undefined?' With these payouts, a win-or-loss ICM estimate needed '+pct(risk)+' equity. Splits can change that price.':'')
   }
   try{act(game,action,to)}catch(e){$('endError').textContent=e.message;return}
   run()
  }
  $('endCall').onclick=()=>play('call')
  $('endFold').onclick=()=>play('fold')
  if(offer.raise){
   $('endRaise').onclick=()=>play('raise',Math.round(Number($('endSize').value)*bb))
   $('endJam').onclick=()=>play('raise',offer.max)
  }
 }
 nextHand()
}
// Appearance belongs to the viewer, independent of room state and hand saves.
const finalLayouts={sapphire:'Sapphire',garnet:'Garnet',jade:'Jade',onyx:'Onyx'}
function setAppearance(key,value,persist=true){
 const root=document.documentElement
 root.dataset[key]=value
 if(key==='theme'){
  const toggle=document.getElementById('themeToggle')
  if(toggle)toggle.textContent=value==='light'?'☾ Dark':'☀ Light'
 }
 if(persist)try{localStorage.setItem('river.'+key,value)}catch{}
}
function toggleRiverTheme(){
 setAppearance('theme',document.documentElement.dataset.theme==='light'?'dark':'light')
}
if(document.documentElement?.dataset){
 let theme,layout
 try{theme=localStorage.getItem('river.theme');layout=localStorage.getItem('river.layout')}catch{}
 setAppearance('theme',theme==='light'?'light':'dark',false)
 setAppearance('layout',Object.hasOwn(finalLayouts,layout)?layout:'sapphire',false)
}
function layoutPicker(){
 const selected=document.documentElement?.dataset?.layout||'sapphire'
 return `<fieldset class=layoutPicker><legend>FINAL TABLE · GEMSTONE</legend>
 ${Object.entries(finalLayouts).map(([id,name])=>`<label>
 <input type=radio name=finalLayout value="${id}" ${id===selected?'checked':''} onchange="setAppearance('layout',this.value)">
 <span><i data-finish="${id}" aria-hidden=true><em class=stone></em></i>${name}</span></label>`).join('')}</fieldset>`
}
// Static artwork shares the selected table's felt and metal finishes.
function welcomeArt(){
 const card=(angle,x,ink,suit)=>`<g class="introAce" transform="translate(${x} 110) rotate(${angle})" fill="${ink}">
 <rect x="-60" y="-84" width="120" height="168" rx="10" fill="url(#ivory)" stroke="#e1c99d"/>
 <rect x="-55" y="-79" width="110" height="158" rx="7" fill="none" stroke="#ceb585"/>
 ${[0,180].map(turn=>`<g transform="rotate(${turn})"><text x="-41" y="-54" font-size="23">A</text>
 <use href="#${suit}" transform="translate(-41 -43) scale(.22)"/></g>`).join('')}
 <use href="#${suit}"/></g>`
 const chip=(x,y,base,edge)=>`<g transform="translate(${x} ${y}) scale(1 .78)">
 <circle cy="7" r="33" fill="var(--rim)"/>
 <circle r="33" fill="${base}" stroke="${edge}"/>
 <circle r="29" stroke="${edge}" stroke-width="8" stroke-dasharray="11 11.78" fill="none"/>
 <circle r="22" stroke="${edge}" fill="none"/>
 <circle r="19" stroke="${edge}" stroke-dasharray="2 3" fill="none"/>
 <use href="#aceSpade" transform="scale(.42)" fill="${edge}"/></g>`
 return `<div class=welcomeArt aria-hidden=true><svg viewBox="0 0 340 260" text-anchor="middle" font-family="Georgia,serif" font-weight="bold">
 <defs>
 <linearGradient id="ivory" x2=".8" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#f8eed7"/></linearGradient>
 <path id="aceHeart" d="M0 28C-4 20-32 4-32-12C-32-33-8-35 0-19C8-35 32-33 32-12C32 4 4 20 0 28Z"/>
 <path id="aceSpade" d="M0-35C-5-24-33-9-33 7C-33 25-11 28-3 13Q-4 27-15 32H15Q4 27 3 13C11 28 33 25 33 7C33-9 5-24 0-35Z"/>
 </defs>
 ${card(-16,119,'#b2383d','aceHeart')}${card(12,218,'#14292c','aceSpade')}
 ${chip(93,201,'var(--felt)','var(--metal)')}${chip(93,193,'var(--felt)','var(--metal)')}
 ${chip(93,185,'var(--felt)','var(--metal)')}${chip(152,214,'var(--metal)','var(--shade)')}
 </svg></div>`
}
function lobby(){
 syncNames()
 const intro=selectedSeriesEvent?title('RIVER  /  CIRCUIT','Take your seat'):`<div class=welcome>
 <div><small>PLAY CHIPS</small><h1>Take your seat</h1>
 <p>Solo · 8 bots · 3-minute levels</p>
 <div class="two quickOptions"><label>GAME<select id=quickGame>${gameOptions()}</select></label>
 <label>ANTE<select id=quickAnte>${antePicker()}</select></label></div>
 <div class=row><button class=primary id=quickPlay onclick="quickStart()">Quick play →</button>
 ${btn('Play with a friend','page(8)')}${state.hands.length?btn('My training plan','page(11)'):btn('Learn the basics','page(1)')}</div>
 ${openingGuide()}</div>
 ${welcomeArt()}</div>`
 main.innerHTML=intro+(selectedSeriesEvent?'':endgamePanel())+`
 ${selectedSeriesEvent?'':'<button class="phoneToggle customToggle" aria-expanded="false" aria-controls="customSetup" onclick="togglePhone(this)">Custom tournament</button>'}
 <div id=customSetup><div class="eventHeader row spread"><h2>Custom tournament</h2><div class=row><button onclick="setPreset(0)">Single table</button><button onclick="setPreset(1)">Turbo MTT</button><button onclick="setPreset(2)">Deep stack</button><button class=jumpSetup onclick="document.getElementById('fieldSize').focus()">Settings ↓</button></div></div>
 <div class="grid lobby"><div><div class=summaryStrip id=previewStats></div><div id=demo></div>${legended()}<div id=structure></div></div>
 <section class=setup><small>FREEZEOUT</small><h2>Event settings</h2>${layoutPicker()}
 ${gamePicker()}<label>TABLES<select id=fieldSize onchange="lobbyUpdate()"><option value=1>Single table</option><option value=2>MTT · 2 tables</option><option value=3 selected>MTT · 3 tables</option><option value=5>MTT · 5 tables</option><option value=10>MTT · 10 tables</option></select></label>
 <div class=two><label>SEATS<select id=chairs onchange="lobbyUpdate()"><option value=9>9-max</option><option value=8>8-max</option></select></label>
 <label>STACK<select id=depth onchange="lobbyUpdate()"><option value=50>50 BB</option><option value=20>20 BB</option><option value=100>100 BB</option></select></label>
 <label>VIRTUAL BUY-IN <select id=stake onchange="lobbyUpdate()" ${selectedSeriesEvent?'disabled':''}><option value=0>Free</option>${(selectedSeriesEvent?[]:[1,5,10,20,50,100,250,500]).map(v=>'<option value="'+v*100+'" '+(v===10?'selected':'')+'>$'+v+'</option>').join('')}</select></label>
 <label>LEVELS<select id=pace onchange="lobbyUpdate()">${[1,3,5,10,15,20,30].map(n=>'<option value="'+n*60+'" '+(n===5?'selected':'')+'>'+n+' min</option>').join('')}</select></label>
 <label>ANTE<select id=antes onchange="lobbyUpdate()">${antePicker()}</select></label>
 <label>BREAKS<select id=breaks onchange="lobbyUpdate()"><option value=on>Every 4</option><option value=off>Off</option></select></label>
 <label>QUIZZES<select id=interval><option value=5>5 hands</option><option value=3>3 hands</option><option value=10>10 hands</option><option value=0>Off</option></select></label>
 <label>PLAY SPEED<select id=speed>${speeds()}</select></label></div>
 <label><input type=checkbox style="display:inline;width:auto" ${state.rivalEnabled?'checked':''} onchange="state.rivalEnabled=this.checked;save()"> Adaptive rival · learn from bets and shown cards</label>
 <p class=note>Leave off to practice against the baseline. Turn on for opponent reads. Quizzes use Hold’em hands.</p>
 ${selectedSeriesEvent?'<p>Circuit event · Free entry. Winner receives reserved practice units.</p>':''}
 <div id=lobbyPrice></div><button class="register customize" onclick="openVoices()">Customize voices</button></section></div></div>`
 if(!selectedSeriesEvent){
  for(const [quick,custom] of [['quickGame','gameFormat'],['quickAnte','antes']]){
   $(quick).onchange=()=>{$(custom).value=$(quick).value;lobbyUpdate()}
   $(custom).onchange=()=>{$(quick).value=$(custom).value;lobbyUpdate()}
  }
 }
 lobbyUpdate()
}
function tournamentStatus(f){
 if(f.result)return 'Finished · #'+f.result.place
 if(bubble(f))return 'Hand for hand'
 if(f.remaining===1)return 'Champion'
 if(f.pool&&f.remaining===f.prizes.length+1)return 'Money bubble'
 if(f.pool&&f.remaining<=f.prizes.length)return 'In the money'
 if(f.tables>1&&f.remaining<=f.seats)return 'Final table'
 return f.tables===1?'Single table':'In play'
}
const clockFace=seconds=>String(Math.floor(Math.ceil(seconds)/60)).padStart(2,'0')+':'+String(Math.ceil(seconds)%60).padStart(2,'0')
function clockLabel(f){
 if(f.result)return 'Complete'
 if(f.intermission)return 'Break '+clockFace(f.intermission)
 if(f.breakDue)return 'Break next'
 if(f.level===BLINDS.length)return 'Last level'
 return clockFace(Math.max(0,f.seconds-f.elapsed))
}
function blindLabel(f){
 const b=blindInfo(f)
 return 'L'+b.level+' · '+num(b.sb)+' / '+num(b.bb)+(b.ante?' · '+b.ante+(f.antes==='bba'?' BBA':' ante'):'')
}
function tourStrip(){
 const f=g.field
 if(!f)return ''
 const locked=f.prizes[f.remaining-1]||0
 return `<div class="summaryStrip liveStrip" id=tourStrip>
 <div><small id=levelTitle>${blindLabel(f)}</small><b id=countdown>${clockLabel(f)}</b></div>
 <div id=fieldStatus><small>PLAYERS</small><b>${f.remaining} / ${f.entries}</b></div>
 <div id=averageStack><small>AVG STACK</small><b>${num(Math.round(f.totalChips/f.remaining))}</b></div>
 <div id=secured><small>${f.result?'PRIZE':'SECURED'}</small><b>${dollars(f.result?.prize??locked)}</b></div>
 <div><small>VIRTUAL BANK</small><b>${dollars(bank().balance)}</b></div>
 <i id=levelProgress></i></div><div class=clockNote id=clockNote></div>`
}
function fieldRows(){
 const f=g.field
 if(!f)return ''
 return tablesOf(g).map(t=>{
  const last=t.events.at(-1)
  const who=t.ids[last.i]
  const over=t.done&&(t!==g||g.saved)
  const label=t===g?'Your table':over?'Hand complete':entrant(who)+' · '+liveLabel(last)
  return '<div class="fieldRow"><b>T'+t.number+'</b><span>'+label+'</span><small>'+(over?fieldCount(t):t.order.length)+' · H'+t.num+'</small></div>'
 }).join('')
}
function tournamentPanel(){
 const f=g.field
 if(!f)return ''
 const places=f.prizes
 const tips=f.remaining===places.length+1&&f.pool?'One more elimination pays. Compare the cost of busting with the value of doubling. Identify the stacks that cover you.':
  f.remaining<=places.length&&f.remaining>1&&f.pool?'Next pay jump · '+dollars(places[f.remaining-2]-places[f.remaining-1])+'. Consider the other short stacks before risking elimination.':
  'Blinds change on the next deal. The clock runs in background tabs. Your turn lasts 20s preflop and 30s postflop.'
 return `<section class=fieldDesk><p class=note>${tournamentStatus(f)} · ${gameLabel(g)}</p><div class="row spread"><small>FIELD · ${eventLabel(f)}</small><b>${dollars(f.pool)} pool</b></div>
 <p class=note>${tips}</p><div id=fieldRows>${fieldRows()}</div>
 <p class=note>Independent deals · Hand for hand one place before the money while multiple tables remain.</p>
 <details><summary>Prize ladder · ${f.pool?places.length:0} paid</summary>${payoutList(f)}</details>
 <details><summary>Blind schedule</summary>${levelList(f)}</details>
 <details><summary>Field news · ${f.outs.length} out</summary>${f.news.map(n=>'<div class=line>'+n+'</div>').join('')||'<p>No eliminations yet.</p>'}</details>
 <p class=note>${f.news[0]||''}</p></section>`
}
function finalTableBanner(players){
 return `<section class=finalTableBanner aria-label="Final table">
 <div class=finalTableMark aria-hidden=true><i class=stone></i></div>
 <div><h2>Final table</h2><p>${players} ${players===1?'player':'players'} remaining</p></div></section>`
}
const celebratedTournaments=new Set()
function championPanel(key,name,description,actions=''){
 const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const first=!celebratedTournaments.has(key)
 celebratedTournaments.add(key)
 const flakes=first?Array.from({length:18},(_,i)=>
  `<i style="--x:${7+(i*53)%87}%;--delay:${(i%6)*.08}s;--spin:${(i%2?-1:1)*(135+i*13)}deg"></i>`).join(''):''
 return `<section class=championPanel aria-label="Tournament champion">
 <div class=celebrationParticles aria-hidden=true>${flakes}</div>
 <div class=championTrophy aria-hidden=true><svg viewBox="0 0 80 80"><path fill="currentColor" d="M12 25 5 7l21 11L40 2l14 16L75 7l-7 18zM13 28h54v4H13zM18 65h44l6 9H12z"/><path d="M23 33Q5 32 5 40t23 17M57 33q18-1 18 7T52 57" stroke="currentColor" stroke-width="3" fill="none"/></svg><i class=stone></i></div><div class=championDetails>
 <small>TOURNAMENT CHAMPION</small><h2>${escape(name)}</h2><p>${escape(description)}</p>
 ${actions?`<div class=row>${actions}</div>`:''}</div></section>`
}
function atSoloFinalTable(game=g){
 const field=game?.field
 return !!(field&&field.tables>=1&&!field.others.length)
}
function endSummary(){
 const r=g.field?.result
 if(!r)return ''
 if(r.place===1&&!r.exit){
  return championPanel('solo/'+r.id,readProfile().name||'You won',
   'First of '+r.entries+' · Prize '+dollars(r.prize)+' · Net '+signed(r.profit),btn('Tournament review','tournamentReview()',true)+btn('View bankroll','page(7)'))
 }
 return `<section class=result><small>TOURNAMENT COMPLETE</small><h2>${r.exit?'Retired at #'+r.place:'Finished #'+r.place} of ${r.entries}</h2>
 <div class=row>Prize ${dollars(r.prize)} · Entry ${dollars(r.cost)} · Net ${signed(r.profit)} ${btn('Tournament review','tournamentReview()',true)} ${btn('View bankroll','page(7)')}</div></section>`
}
function visibleBank(){
 // A stale tab may read the latest ledger but must never replace a live game.
 try{
  if(localStorage.river!==savedRiver){
   const snapshot=JSON.parse(localStorage.river)
   const latest=snapshot?.wallet
   if(latest?.ledger){
    // A different tab can have a newer game but a shorter ledger.
    const field=snapshot.game?.field
    restoreResults(latest,settledRecords(state.wallet?.ledger||[]),field?.result?null:field?.id)
    return mergeFriendsResults(latest)
   }
  }
 }catch{}
 return bank()
}
function bankrollPage(){
 const w=visibleBank(),stats=cashStats(w)
 const paid=stats.results.filter(r=>r.cost>0)
 const rate=paid.length?pct(paid.filter(r=>r.amount>0).length/paid.length):'—'
 const cap=Math.floor(w.balance*w.limit/100)
 const points=[...w.ledger].reverse().map(r=>r.balance)
 points.unshift(w.opening)
 const low=Math.min(...points),high=Math.max(...points)
 const coords=points.map((v,i)=>(10+580*i/Math.max(1,points.length-1))+','+(high===low?75:140-125*(v-low)/(high-low)))
 const summary=[['Virtual balance',dollars(w.balance)],['Gross winnings',dollars(stats.gross)],['Net results',signed(stats.net)],['ROI',stats.roi==null?'—':pct(stats.roi)],['Cashed',rate]]
 main.innerHTML=title('VIRTUAL CASH  /  TRAINING ONLY','Bankroll')+`
 <div class=summaryStrip>${summary.map(([t,v])=>'<div><small>'+t.toUpperCase()+'</small><b>'+v+'</b></div>').join('')}</div>
 <div class=grid><section><small>AVAILABLE CASH · AFTER EACH TRANSACTION</small>
 <svg viewBox="0 0 600 160" style="width:100%;margin:14px 0" role=img aria-label="Virtual cash balance over time">
 <path d="M10 15H590 M10 75H590 M10 140H590" stroke="#36444b" stroke-dasharray="4 6" />
 <polyline points="${coords.join(' ')}" stroke="#9ce4bf" fill="none" stroke-width="3" stroke-linejoin="round"/>
 ${coords.map(v=>'<circle cx="'+v.split(',')[0]+'" cy="'+v.split(',')[1]+'" r="3" fill="#f5cf87"/>').join('')}</svg>
 <div class="row spread"><span>Low ${dollars(low)}</span><span>High ${dollars(high)}</span></div>
 <p>Completed entry costs ${dollars(stats.entries)} · Largest drawdown after settlement ${dollars(stats.drawdown)}</p>
 <p class=note>ROI uses settled prizes minus entry costs, divided by settled entry costs. Free events and practice deposits do not affect ROI. Cash rate counts paid entries with a prize.</p>
 ${g?.field&&!g.field.result?'<p class=tip>Open entry · '+dollars(g.field.cost)+' already deducted.</p>':''}
 ${btn(g?'Back to table':'Find a tournament','page(0)',true)} <button id="export-ledger" onclick="downloadLedger()">Export ledger</button>
 <details><summary>Import ledger</summary>
 <p class=note>Merge completed events and fund adjustments. Your starting balance and current game stay in place.</p>
 <input type=file aria-label="Ledger JSON file" accept=".json,application/json" onchange="if(this.files.length)this.files[0].text().then(importLedger,()=>alert('Could not read file.'));this.value=''">
 <textarea id=ledgerText aria-label="Paste ledger JSON" placeholder="Or paste ledger JSON"></textarea>
 ${btn('Review merge',"importLedger($('ledgerText').value)")}</details></section>
 <section><small>ENTRY BUDGET</small><h2>${dollars(cap)} per event</h2>
 <p>Choose a practice target including the fee. Compare your available entries before registering. Large fields can go many tournaments between cashes.</p>
 <label>TARGET · % OF BALANCE<input id=budget type=number min=.1 max=100 step=.1 value="${w.limit}"></label>${btn('Save target','changeBudget()')} ${btn('Budget quiz','page(1,14)')}
 <p class=note id=budgetInfo>At this target, a full entry consumes up to ${w.limit}% of your virtual balance.</p>
 <details><summary>Adjust practice funds</summary><p class=note>Virtual funds only. Adjustments stay visible in your ledger.</p><input aria-label="Virtual amount" id=adjust type=number min=.01 max=1000000 step=.01 placeholder="Amount">
 <div class=row>${btn('Add','changeFunds(1)')}${btn('Withdraw','changeFunds(-1)')}</div></details></section></div>
 ${performanceCard(w)}<section id=bankHistory><small>TRANSACTIONS · NEWEST FIRST</small>
 ${w.ledger.map(r=>`<div class="line ledger"><span>${new Date(r.date).toLocaleString()}</span><span>${r.kind==='fund'?'Practice funds':r.kind==='entry'?'Entry · '+r.entries+' players · '+dollars(r.fee)+' fee':(r.source==='Friends'?'Friends · ':'Solo · ')+(r.split?'ICM split · average place':r.exit?'Retired':'Finished')+' #'+r.place+' / '+r.entries+' · net '+signed(r.amount-r.cost)}</span><b>${signed(r.amount)}</b><span>${dollars(r.balance)}</span></div>`).join('')}
 <p>Starting practice balance · ${dollars(w.opening)}</p></section>`
}
function changeBudget(){
 const n=+$('budget').value
 if(n<.1||n>100||!Number.isFinite(n))return alert('Choose 0.1 to 100 percent.')
 bank().limit=Math.round(n*10)/10;save();bankrollPage()
}
function changeFunds(sign){
 const amount=Math.round(+$('adjust').value*100)
 if(!(amount>0&&amount<=100000000))return alert('Enter a positive virtual amount up to $1,000,000.')
 try{bookCash(bank(),'fund',sign*amount);save();bankrollPage()}catch(err){alert(err.message)}
}
function downloadLedger(){
 const a=document.createElement('a')
 a.download='river-bankroll.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(visibleBank(),null,2)],{type:'application/json'}));a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}

let previousTick=0,previousSave=0
function clockEnabled(){
 return g?.field&&!g.field.result&&tableOpen&&!paused&&!g.buddy&&(!g.saved||g.field.intermission>0)
}
function tickRoom(now=performance.now()){
 const elapsed=previousTick?Math.max(0,now-previousTick):0
 previousTick=now
 if(!clockEnabled())return
 const f=g.field,wasBreak=f.intermission,level=f.level
 const before=f.remaining
 tickLevel(f,elapsed/1000)
 if(!wasBreak&&!g.saved)moveRivals(g,elapsed*(g.speed||1))
 if(f.remaining!==before){
  $('fieldStatus').innerHTML='<small>'+tournamentStatus(f)+'</small><b>'+f.remaining+' / '+f.entries+'</b>'
  $('averageStack').innerHTML='<small>AVG STACK</small><b>'+num(Math.round(f.totalChips/f.remaining))+'</b>'
  $('secured').innerHTML='<small>SECURED</small><b>'+dollars(f.prizes[f.remaining-1]||0)+'</b>'
 }
 if(wasBreak&&!f.intermission){
  save();paint();return
 }
 if(level!==f.level||now-previousSave>=5000){save(!g.saved);previousSave=now}
 updateClock()
 checkSoloTurn(now)
 const rows=$('fieldRows')
 if(rows&&f.others.length){
  const html=fieldRows()
  if(rows.innerHTML!==html)rows.innerHTML=html
 }
}
function setClockText(id,value){
 const element=$(id)
 if(element&&element.textContent!==value)element.textContent=value
}
function updateClock(){
 if(!g?.field||!$('countdown'))return
 const f=g.field
 setClockText('countdown',clockLabel(f))
 setClockText('levelTitle',blindLabel(f))
 // Keep the bar's layout fixed while the tournament clock runs.
 const progress=$('levelProgress')
 if(progress?.style){
  const left=f.intermission?f.intermission/30:f.level===BLINDS.length?1:1-f.elapsed/f.seconds
  progress.style.transform='scaleX('+Math.max(0,Math.min(1,left))+')'
 }
 setClockText('clockNote',f.result?'':f.breakDue?'Scheduled break after this hand':f.intermission?'Scheduled break · next deal at '+blindLabel(f):
  paused?'Tournament paused':g.saved?'Clock held between hands':f.level!==g.handLevel?'New blinds start on the next deal · current hand stays at '+g.bb/2+' / '+g.bb:'')
}
function skipBreak(){
 if(!g?.field?.intermission)return
 g.field.intermission=0;save();paint()
}
let roomTimer=null
function syncRoomTimer(){
 syncSoloTurn()
 if(typeof document.addEventListener!=='function')return
 if(clockEnabled()){
  if(roomTimer===null)roomTimer=setInterval(()=>tickRoom(),400)
 }else if(roomTimer!==null){
  clearInterval(roomTimer)
  roomTimer=null
 }
}
if(typeof document.addEventListener==='function'){
 window.addEventListener('pagehide',()=>{if(g?.field&&tableOpen)save()})
}

function quickStart(){
 if(g||selectedSeriesEvent)return
 for(const [id,value] of Object.entries({fieldSize:1,chairs:9,stake:0,depth:50,interval:3,pace:180,speed:1,breaks:'off'}))$(id).value=String(value)
 start()
}

function setPreset(index){
 const [tables,depth,minutes,speed]=[[1,50,5,1],[3,20,1,4],[5,100,10,1]][index]
 for(const [id,value] of Object.entries({fieldSize:tables,depth,pace:minutes*60,speed}))$(id).value=String(value)
 lobbyUpdate()
 if(window.matchMedia?.('(max-width:960px)').matches)$('fieldSize').scrollIntoView({block:'center'})
}

// Amounts are street totals. A pot-sized raise adds the pot after calling.
function sizingTargets(game,offer){
 if(!offer?.raise)return []
 const total=game.events.reduce((chips,event)=>chips+event.x,0)+offer.cost
 const candidates=!game.board.length&&game.high===game.bb?
  [[2,'2 BB'],[2.5,'2½ BB'],[3,'3 BB']].map(([n,label])=>[Math.round(n*game.bb),label]):
  [[1/3,'⅓ pot'],[.5,'½ pot'],[.75,'¾ pot'],[1,'Pot']].map(([n,label])=>[game.high+Math.round(n*total),label])
 const seen=new Set()
 return candidates.filter(([target])=>{
  if(target<offer.min||target>=offer.max||seen.has(target))return false
  seen.add(target)
  return true
 })
}
function sizingButtons(game,offer){
 const choices=sizingTargets(game,offer)
 if(!choices.length)return ''
 return '<div class=sizes aria-label="Set a bet size">'+choices.map(([target,label])=>
  '<button type=button data-bet="'+target+'" aria-label="'+label+', set total to '+target+'" onclick="setBetSize('+target+')" title="Set total to '+target+'">'+label+'</button>').join('')+'</div>'
}
function setBetSize(amount){
 const input=$('size')
 if(!input||amount<+input.min||amount>+input.max)return
 input.value=String(amount)
 actionFeedback('Size set to '+num(amount))
 input.dispatchEvent(new Event('input',{bubbles:true}))
}

// Reuse engine limits and the existing deadline. No separate action timer.
function turnMeter(){
 return '<div class="turnMeter"><b id=turnRemaining role=timer></b><span aria-hidden=true><i></i></span></div>'
}
function drawTurnTime(ms){
 const text=$('turnRemaining')
 if(!text)return
 const seconds=Math.max(0,Math.ceil(ms/1000))
 setClockText('turnRemaining','Your turn · '+seconds+'s')
 const meter=text.parentElement
 if(!meter)return
 const fraction=Math.min(1,Math.max(0,ms/humanTurnMs(g)))
 meter.style.setProperty('--remaining',fraction.toFixed(3))
 meter.classList.toggle('lastSeconds',seconds<=5)
}
function bettingControls(game,o,moveName,draft){
 const call=o.cost?'Call '+num(o.cost)+(o.max<=game.high?' · All in':''):'Check'
 const actions=`<div class=callActions>${o.cost?`<button onclick="${moveName}('fold')">Fold</button>`:''}<button class=primary onclick="${moveName}('call')">${call}</button></div>`
 if(!o.raise)return actions
 const limit=o.potCapped?'Pot':'All in'
 const maxButton=`<button class=maxBet onclick="${moveName}('raise',${o.max})">${limit} · ${num(o.max)}</button>`
 if(o.max===o.min)return `<div class=betActions>${actions}${maxButton}</div>`
 const identity=moveName==='move'?'data-hand='+game.num+' data-action='+game.events.length:''
 return `<div class=betActions>${actions}${sizingButtons(game,o)}
 <div class=raiseActions>
 <input aria-label="Total bet" aria-describedby="betRange" inputmode=numeric type=number id=size ${identity}
  data-committed=${game.high-o.cost} data-pot-capped=${!!o.potCapped}
  min=${o.min} max=${o.max} required value="${draft??o.min}" oninput="syncBetSize()">
 <button class=submitBet onclick="if($('size').reportValidity())${moveName}('raise',+$('size').value)">${game.high?'Raise to':'Bet'}</button>
 ${maxButton}</div>
 <span id=betRange aria-live=polite>Total · ${num(o.min)}–${num(o.max)}</span></div>`
}
function betSizeHint(min,max,total,committed,potCapped){
 const range=num(min)+'–'+num(max)
 if(total===null)return 'Enter a whole number · '+range
 const warning=total===max&&!potCapped?'All in · ':''
 return warning+'Add '+num(total-committed)+' · Total '+range
}
function syncBetSize(){
 const input=$('size')
 if(!input?.validity)return
 const valid=input.validity.valid
 input.setAttribute('aria-invalid',String(!valid))
 const parent=input.closest('.betActions')
 parent.querySelector('.submitBet').disabled=!valid
 setClockText('betRange',betSizeHint(+input.min,+input.max,valid?input.valueAsNumber:null,
  +input.dataset.committed,input.dataset.potCapped==='true'))
 for(const button of parent.querySelectorAll('[data-bet]')){
  button.setAttribute('aria-pressed',String(valid&&Number(button.dataset.bet)===input.valueAsNumber))
 }
}

// Only the opening guide is translated. Keep the English button labels searchable.
const openingGuides={
 en:['English','Quick guide','Choose Quick play to face eight bots. Fold to leave a hand, Check to pass for free or Call to match a bet. Review hands in History on this device.','Use a nickname. Share the link privately with people you trust. The host controls the deck and must keep the tab open. Play chips only.'],
 es:['Español','Guía rápida','Pulsa Quick play para jugar contra ocho bots. Fold abandona la mano, Check pasa sin apostar y Call iguala la apuesta. Revisa tus manos en History en este dispositivo.','Usa un apodo. Comparte el enlace solo con personas de confianza. El anfitrión controla la baraja y debe mantener la pestaña abierta. Solo fichas virtuales.'],
 pt:['Português','Guia rápido','Escolha Quick play para jogar contra oito bots. Use Fold para desistir, Check para passar sem apostar ou Call para pagar a aposta. Reveja as mãos em History neste dispositivo.','Use um apelido. Envie o link apenas a pessoas de confiança. Quem cria a mesa controla o baralho e precisa manter a aba aberta. Apenas fichas virtuais.'],
 fr:['Français','Guide rapide','Choisissez Quick play pour affronter huit robots. Fold pour se coucher, Check pour passer sans miser ou Call pour suivre. Retrouvez vos mains dans History sur cet appareil.','Utilisez un pseudonyme. Partagez le lien uniquement avec des proches de confiance. L’hôte contrôle le paquet et doit garder l’onglet ouvert. Jetons fictifs uniquement.'],
 hi:['हिन्दी','खेलने का तरीका','आठ बॉट के साथ खेलने के लिए Quick play चुनें। हाथ छोड़ने के लिए Fold, बिना दाँव लगाए आगे बढ़ने के लिए Check और दाँव बराबर करने के लिए Call दबाएँ। इसी डिवाइस पर History में पिछले हाथ देखें।','उपनाम चुनें। लिंक सिर्फ़ भरोसेमंद लोगों को भेजें। मेज़बान के पास ताश की गड्डी का नियंत्रण है और उसे टैब खुला रखना होगा। सिर्फ़ आभासी चिप्स से खेलें।'],
 ar:['العربية','دليل سريع','اختر Quick play للعب ضد ثمانية لاعبين آليين. اختر Fold للانسحاب أو Check للتمرير دون رهان أو Call لمجاراة الرهان. راجع الأيدي السابقة في History على هذا الجهاز.','استخدم اسمًا مستعارًا. شارك الرابط فقط مع أشخاص تثق بهم. يتحكم المضيف في أوراق اللعب وعليه إبقاء علامة التبويب مفتوحة. الرقائق افتراضية فقط.']
}
function openingGuide(friends=false){
 let lang
 try{lang=localStorage.getItem('river.guide')}catch{}
 if(!Object.hasOwn(openingGuides,lang))lang=globalThis.navigator?.languages?.map(tag=>tag.split('-')[0]).find(code=>Object.hasOwn(openingGuides,code))||'en'
 const choices=Object.entries(openingGuides).map(([code,[name]])=>`<option lang="${code}" value="${code}" ${lang===code?'selected':''}>${name}</option>`).join('')
 return `<details class="openingGuide" data-topic="${friends?3:2}"><summary><span dir=auto lang="${lang}">${openingGuides[lang][1]}</span> · ${openingGuides[lang][0]}</summary>
 <select aria-label="Guide language" onchange="changeGuide(this)">${choices}</select><p dir=auto lang="${lang}" aria-live=polite>${openingGuides[lang][friends?3:2]}</p></details>`
}
function changeGuide(picker){
 const box=picker.closest('details'),lang=picker.value,guide=openingGuides[lang]
 const title=box.querySelector('summary'),body=box.querySelector('p')
 title.textContent=guide[1]+' · '+guide[0]
 title.lang=body.lang=lang
 title.dir='auto'
 body.textContent=guide[box.dataset.topic]
 try{localStorage.setItem('river.guide',lang)}catch{}
}

// Stage a merge without mutating the current game, balance or transaction rows.
function stageLedger(current,incoming,active){
 const check=ok=>{if(!ok)throw Error('Invalid or conflicting River transactions. Check the ledger export.')}
 const cents=Number.isSafeInteger
 check(cents(incoming?.opening)&&Array.isArray(incoming.ledger))
 const entries=new Map(),results=new Map(),keep=new Set(),funds=new Map()
 const fundKey=r=>Date.parse(r.date)+'/'+r.amount
 // Older adjustments have no IDs. Preserve multiple identical same-millisecond rows.
 for(const r of current.ledger)if(r.kind==='fund'){
  const key=fundKey(r)
  funds.set(key,(funds.get(key)||0)+1)
 }
 let adjustments=0,events=0,skipped=0
 const rows=incoming.ledger.map(r=>{
  check(cents(r?.amount)&&typeof r.date==='string'&&Number.isFinite(Date.parse(r.date)))
  const {kind,amount,date,id,entries:n,fee=0,cost,place}=r
  const row={kind,amount,date:new Date(date).toISOString()}
  if(kind==='fund'){
   check(amount!==0&&Math.abs(amount)<=100000000)
   const key=fundKey(row)
   if(funds.get(key))funds.set(key,funds.get(key)-1)
   else{keep.add(row);adjustments++}
   return row
  }
  check(typeof id==='string'&&id.length>0&&id.length<=128&&Number.isInteger(n)&&n>=2&&n<=90&&cents(fee)&&fee>=0)
  Object.assign(row,{id,entries:n,fee})
  if(kind==='entry'){
   check(!entries.has(id)&&amount<=0&&-amount>=fee)
   entries.set(id,row)
  }else{
   check(kind==='result'&&!results.has(id)&&amount>=0&&cents(cost)&&cost>=fee&&Number.isFinite(place)&&place>=1&&place<=n)
   Object.assign(row,{place,cost})
   if(r.source==='Friends')row.source='Friends'
   for(const key of ['exit','split'])if(typeof r[key]==='boolean')row[key]=r[key]
   for(const key of ['hands','elapsed'])if(Number.isFinite(r[key]))row[key]=r[key]
   results.set(id,row)
  }
  return row
 })
 const localEntries=new Map(current.ledger.filter(r=>r.kind==='entry').map(r=>[r.id,r]))
 const settled=new Set(current.ledger.filter(r=>r.kind==='result').map(r=>r.id))
 for(const [id,result] of results){
  if(id===active||settled.has(id)){skipped++;continue}
  const entry=entries.get(id),existing=localEntries.get(id)
  if(result.source==='Friends')check(!entry&&!existing&&result.cost===0)
  else{
   if(!entry){skipped++;continue}
   for(const charge of [entry,existing].filter(Boolean))
    check(charge.amount===-result.cost&&charge.entries===result.entries&&charge.fee===result.fee)
   if(!existing)keep.add(entry)
  }
  keep.add(result)
  events++
 }
 for(const id of entries.keys())if(!results.has(id))skipped++
 const next={...current,ledger:[...rows.filter(r=>keep.has(r)),...current.ledger.map(r=>({...r}))]}
 reconcileLedger(next)
 if(next.balance<0||next.ledger.some(r=>!cents(r.balance)))throw Error('The merged virtual balance is outside the supported range.')
 return {next,events,adjustments,skipped}
}
function importLedger(text){
 try{
  const previous=bank()
  const {next,events,adjustments,skipped}=stageLedger(previous,JSON.parse(text),g?.field?.result?null:g?.field?.id)
  if(!events&&!adjustments)return alert('No new completed events or fund adjustments. Skipped '+skipped+' events.')
  if(!confirm('Add '+events+' completed events and '+adjustments+' fund adjustments? Skipped '+skipped+' duplicate, active or incomplete events. Virtual balance changes from '+dollars(previous.balance)+' to '+dollars(next.balance)+'.'))return
  state.wallet=next
  if(!save(false,true)){
   state.wallet=previous
   throw Error('Import could not be saved. Check storage and reload before trying again.')
  }
  bankrollPage()
 }catch(error){alert(error instanceof SyntaxError?'Choose a River ledger JSON export.':error.message)}
}
