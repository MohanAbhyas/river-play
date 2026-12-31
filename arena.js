let turnClock=null,tableOpen=false,paused=false
function stopClock(){clearTimeout(turnClock);turnClock=null}
// Announce only new voluntary actions at this table. A repaint must stay silent.
let speaking=null,voiceIssue=''
if(window.speechSynthesis?.getVoices){
 try{window.speechSynthesis.getVoices()}catch{}
}
function silenceTable(){
 const current=speaking
 speaking=null
 if(current){
  if(current.cancel)return current.cancel()
  current.onend=current.onerror=null
  window.speechSynthesis.cancel()
 }
}
let roomAudio=null
function enableRoomAudio(preview=false){
 if(!companion||(!preview&&!state.voices)||!window.AudioContext)return
 try{
  roomAudio??=new window.AudioContext()
  if(roomAudio.state==='suspended')roomAudio.resume().catch(()=>{})
 }catch{}
}
const botPresentation=new Map(botNames.map((_,index)=>{
 const identity=botIdentity(index)
 return [identity.name,identity]
}))
function speakerBot(id){
 if(g?.voiceKeys)return botPresentation.get(g.voiceKeys[id]?.slice('friend:'.length))
 return id>0?botIdentity(id-1):null
}
// SpeechSynthesisVoice has no gender field. Match known local English voices.
const voiceNames={
 male:/\b(Daniel|Aman|Rishi|Fred|Alex|Aaron|Arthur|Eddy|Gordon|Lee|Oliver|Reed|Rocko|Tom|Nathan|Jamie Male|David|Mark|George|James|Guy|Ryan|Ravi|Sean|Evan)\b/i,
 female:/\b(Samantha|Karen|Moira|Tessa|Flo|Ava|Allison|Fiona|Kate|Kathy|Nicky|Serena|Susan|Victoria|Veena|Zoe|Zira|Hazel|Aria|Jenny|Sonia|Heera|Catherine|Linda|Sandy|Shelley)\b/i
}
function companionVoice(id,bot){
 if(!bot)return id%9
 const slots=bot.gender==='female'?[1,3,5,7,8]:[0,2,4,6]
 return slots[bot.index%slots.length]
}
async function localLine(text,id,settings={},bot=speakerBot(id)){
 if(bot&&(!companion||!window.AudioContext))return voiceStatus('No matching local '+bot.gender+' voice. Choose a voice in Customize voices or open River.command.')
 if(!companion||!window.AudioContext)return voiceStatus('No local English voice. Open River.command or enable a local English voice.')
 enableRoomAudio()
 const controller=new AbortController()
 let source
 const line={cancel(){controller.abort();if(source)source.stop()}}
 speaking=line
 try{
  if(!pairKey)pairKey=await (await fetch('/pair',{headers:{'X-River':'studio'},signal:controller.signal})).json()
  const res=await fetch('/voice/'+companionVoice(id,bot)+'/'+encodeURIComponent(text),{headers:{'X-River-Key':pairKey},signal:controller.signal})
  if(!res.ok)throw Error('Voice unavailable')
  const buffer=await roomAudio.decodeAudioData(await res.arrayBuffer())
  if(speaking!==line)return
  if(roomAudio.state!=='running')throw Error('Audio paused')
  source=roomAudio.createBufferSource()
  source.buffer=buffer
  source.playbackRate.value=Math.min(1.75,(settings.rate||1)*(settings.pitch||1)*(1+((g?.speed||1)-1)*.12))
  source.connect(roomAudio.destination)
  source.onended=()=>{if(speaking===line)speaking=null}
  source.start()
  voiceStatus('')
 }catch{
  if(speaking===line){
   speaking=null
   voiceStatus('Audio unavailable. Check River.command and switch voices off and on.')
  }
 }
}

function speechButton(){
 const on=!!state.voices
 return '<button id="voiceToggle" aria-pressed="'+on+'" onclick="toggleVoices()">Voices '+(on?'on':'off')+'</button>'
}
function voiceStatus(message){
 voiceIssue=message
 if($('voiceIssue'))$('voiceIssue').textContent=message
}
function toggleVoices(){
 state.voices=!state.voices
 save()
 silenceTable()
 voiceStatus('')
 $('voiceToggle').outerHTML=speechButton()
 if(state.voices){enableRoomAudio();sayAtTable('Ready',0)}
}
function tableVoices(synth){
 const preferred=['Daniel','Samantha','Aman','Karen','Rishi','Moira','Fred','Tessa','Flo']
 const priority=v=>{
  const i=preferred.findIndex(n=>v.name===n||v.name.startsWith(n+' ('))
  return i<0?preferred.length:i
 }
 const local=synth.getVoices().filter(v=>v.localService&&/^en([-_]|$)/i.test(v.lang))
 const ordered=local.sort((a,b)=>priority(a)-priority(b)||a.name.localeCompare(b.name))
 const natural=ordered.filter(v=>!/^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Junior|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox)$/.test(v.name))
 return natural.length?natural:ordered
}
// Keep action labels canonical for history, recordings and custom voices.
// Cycle through short declarations independently of the poker RNG.
const tableCadence=new Map()
function spokenAction(text,bot){
 const match=/^(Check|Fold|Call|Raise to|Bet|All in)( \d+)?$/.exec(text)
 if(!match||!bot)return {text,pace:1,pitch:0}
 const n=(tableCadence.get(bot.index)??bot.index*3)+1
 tableCadence.set(bot.index,n)
 const phrases={
  Check:['Check','I check','Check','Check here'],
  Fold:['Fold','I fold','Fold','I’m out'],
  Call:['Call','I call','Call','I’ll call'],
  Bet:['Bet','I bet','Bet','I’ll bet'],
  'Raise to':['Raise to','I raise to','Raise to','Make it'],
  'All in':['All in','I’m all in','All in','All in']
 }
 return {text:phrases[match[1]][n%4]+(match[2]||''),pace:[.97,1.02,1,.95,1.03][n%5],pitch:[0,.02,-.015][n%3]}
}
function sayAtTable(text,id,preview){
 const synth=window.speechSynthesis
 silenceTable()
 const settings=preview||voiceSettings(id)
 const bot=speakerBot(id),seed=bot?.index??id
 const clip=!preview&&clipFor(text,id)
 if(clip)return playClip(clip)
 const delivery=spokenAction(text,!preview&&!settings.uri&&!settings.rate&&!settings.pitch&&bot)
 const fallback=()=>localLine(delivery.text,id,delivery.pace===1?settings:{...settings,rate:delivery.pace})
 if(!synth||!window.SpeechSynthesisUtterance)return fallback()
 try{
  const preferred=settings.uri&&installedVoices().find(v=>v.voiceURI===settings.uri)
  const voices=preferred?[preferred]:tableVoices(synth).filter(v=>!bot||voiceNames[bot.gender].test(v.name))
  if(!voices.length)return fallback()
  const line=new window.SpeechSynthesisUtterance(delivery.text)
  line.voice=voices[seed%voices.length]
  line.lang=line.voice.lang
  const pitch=bot ? (bot.gender==='male' ? .94 : 1.02) : 1
  line.pitch=settings.pitch||pitch+(seed%3)*.02+delivery.pitch
  line.rate=settings.rate||Math.min(1.55,delivery.pace+(seed%4)*.035+((g?.speed||1)-1)*.18)
  line.onend=()=>{if(speaking===line)speaking=null}
  line.onerror=()=>{if(speaking===line){speaking=null;fallback()}}
  speaking=line
  voiceStatus('')
  synth.speak(line)
 }catch{
  speaking=null
  fallback()
 }
}
function canAutoDeal(){
 return g?.saved&&g.done&&!g.buddy&&!g.finished&&!g.field?.intermission&&!g.stage&&state.autoDeal!==false
}
function toggleDeal(){state.autoDeal=state.autoDeal===false;save();paint()}
function dealDelay(){return g.visible===5?4500:Math.max(1800,4000/(g.speed||1))}
function waitForAction(line,until){
 if(!tableOpen||paused)return
 if(line&&speaking===line){
  if(performance.now()<until){
   turnClock=setTimeout(()=>waitForAction(line,until),90)
   return
  }
  silenceTable()
 }
 step()
}

function start(){
 if(g)return
 enableRoomAudio()
 const settings=tournamentSettings(),w=bank()
 const terms=eventTerms(settings.seats,settings.tables,settings.stake)
 if(w.balance<terms.cost)return alert('Choose a lower buy-in.')
 if(terms.cost>w.balance*w.limit/100&&!confirm(riskText(w,terms.cost)+' Enter anyway?'))return
 focusSeat=0;filterSize=-1;paused=false
 if(selectedSeriesEvent){
  const event=state.series.events.find(event=>event.id===selectedSeriesEvent)
  if(!event||event.cancelled||event.game||event.when>Date.now())return alert('This circuit event is unavailable.')
  settings.stake=0
 }
 g=enterEvent(w,settings)
 if(selectedSeriesEvent){
  g.seriesEvent=selectedSeriesEvent
  const event=state.series.events.find(event=>event.id===selectedSeriesEvent)
  event.game=g.field.id
  selectedSeriesEvent=null
 }
 if(state.rivalEnabled){
  g.rival={brief:[],flop:[],attempts:0,pending:[]}
  refreshRivalEvidence(g.rival,state.hands)
 }
 g.breakEvery=+$('interval').value
 g.speed=+$('speed').value||1
 next()
}
function next(){
 if(g.buddy)return renderBuddy()
 if(g.num&&(!g.done||!g.saved||g.finished))return
 if(g.field?.intermission){table();return}
 if(g.field)openRound(g)
 else deal(g)
 syncNames()
 previousTick=performance.now()
 g.beforeDiscard=g.variant==='crazy'?g.hole[0].slice():undefined
 g.stage='deal';g.visible=0;g.saved=false
 focusSeat=g.order.find(i=>i&&!g.out[i])
 save();table()
}
// Keep the deadline across repaints and freeze only for explicit pauses or navigation.
let soloTurn=null
function syncSoloTurn(){
 if(!g?.field||g.done||g.stage||g.actor!==0||g.buddy){soloTurn=null;return}
 const now=performance.now()
 if(soloTurn?.game!==g||soloTurn.hand!==g.num||soloTurn.action!==g.events.length){
  soloTurn={game:g,hand:g.num,action:g.events.length,left:humanTurnMs(g)}
 }
 if(paused||!tableOpen){
  if(soloTurn.end!=null)soloTurn.left=Math.max(0,soloTurn.end-now)
  soloTurn.end=null
 }else{
  soloTurn.end??=now+soloTurn.left
  showSoloTime(soloTurn.end-now)
 }
}
function showSoloTime(ms){
 drawTurnTime(ms)
}
function checkSoloTurn(now=performance.now()){
 if(soloTurn?.end==null||soloTurn.game!==g||paused||!tableOpen||g.done||g.stage||g.actor!==0)return false
 if(now<soloTurn.end){showSoloTime(soloTurn.end-now);return false}
 const discard=!!g.discards?.length
 if(discard)bot(g)
 else{
  act(g,options(g).cost?'fold':'call')
  g.events.at(-1).timeout=true
 }
 afterAction(discard)
 return true
}
function move(a,to){
 if(g.actor!==0||g.done||g.stage||paused||!tableOpen)return
 if(checkSoloTurn())return
 try{act(g,a,to);actionFeedback(a==='discard'?'Card discarded':liveLabel(g.events.at(-1)));afterAction(a==='discard')}catch(e){alert(e.message)}
}
function afterAction(discard=false){
 g.stage=discard?'discard':'action'
 const e=g.events.at(-1)
 if(!discard&&state.voices&&!document.hidden)sayAtTable(liveLabel(e),g.ids?.[e.i]??e.i)
 save(true);paint(true)
}
function settle(){
 if(g.saved)return
 g.saved=true;g.stage=''
 if(g.field)finishRound(g,bank())
 recordSeriesResult()
 const observation=publicHand(g)
 if(!g.variant||g.variant==='holdem')(g.observations??=[]).push(observation)
 const hand={id:crypto.randomUUID(),playedAt:Date.now(),source:'Practice',variant:g.variant,num:g.num,tournament:g.field?.id,order:g.order.slice(),bb:g.bb,start:g.stacks.map((s,i)=>s+g.paid[i]-g.awards[i]),awards:g.awards.slice(),players:names.slice(0,g.stacks.length),hole:g.hole[0],board:g.board,events:g.events,net:g.awards[0]-g.paid[0],shown:{...observation.shown}}
 if(g.beforeDiscard)hand.beforeDiscard=g.beforeDiscard
 if(g.fieldAtDeal)hand.fieldAtDeal=g.fieldAtDeal
 if(g.payoutSpot)hand.payoutSpot=g.payoutSpot
 if(g.equityField)hand.equityField=g.equityField
 if(g.dealReads)hand.dealReads=g.dealReads
 completeRivalHand(g,hand)
 eventSources.set(hand.events,hand.id)
 state.hands.unshift(hand)
 prepareDecisions(hand,true)
 if(g.rival){
  refreshRivalEvidence(g.rival,state.hands)
  if(g.field?.result)saveRivalReport()
 }
 if(g.field?.result){state.lastTournamentReview=g.field.result;prepareSoloReport(g)}
 if(Object.keys(g.predictions||{}).length)focusSeat=Number(Object.keys(g.predictions)[0])
 if(!g.variant||g.variant==='holdem')scheduleBuddy()
 save()
 archiveCompleted()
}
function step(){
 stopClock()
 if(!tableOpen||!g||g.buddy&&g.stage!=='quiz')return
 if(g.stage==='deal')g.stage=g.events.some(e=>e.ante)?'ante':'sb'
 else if(g.stage==='ante')g.stage='sb'
 else if(g.stage==='sb')g.stage='bb'
 else if(g.stage){
  if(g.done&&g.visible<g.board.length&&!['showdown','street'].includes(g.stage)){
   g.stage='showdown'
  }else if(g.visible<g.board.length){
   g.visible=g.visible?g.visible+1:3
   g.stage='street'
  }else if(g.done){
   settle()
   if(g.buddy){g.stage='quiz';save()}
  }else g.stage=''
 }else if(!g.done&&g.actor){
  if(g.variant&&g.variant!=='holdem'){
   const discard=!!g.discards?.length
   bot(g);afterAction(discard);return
  }
  const boardSize=g.board.length
  const adaptation=g.rival&&(boardSize===5?adaptiveRiverBet(g,g.rival.brief):
   boardSize===4?adaptiveStreetBet(g,g.rival.turn||[],4):boardSize===3?adaptiveStreetBet(g,g.rival.flop||[],3):null)
  const skill=g.rival&&!adaptation?adaptiveSkillMove(g,g.rival.skills):null
  if(adaptation||skill){
   if(adaptation)recordReason(g,'folds',{n:adaptation.n,folds:adaptation.folds})
   act(g,skill?.action||'raise',(adaptation||skill).target)
   g.rival.attempts++
   g.rival.last={hand:g.num,boardSize,n:(adaptation||skill).n,folds:(adaptation||skill).folds,kind:skill?.kind}
   if(adaptation)(g.rival.pending??=[]).push({index:g.events.length,boardSize,n:adaptation.n,folds:adaptation.folds})
  }else bot(g)
  afterAction();return
 }
 else return
 if(!g.saved)save(true)
 paint(true)
}
function waitTime(){
 // Keep exposed hands and the runout readable even at fast play speeds.
 if(g.stage==='showdown')return 1700
 if(g.stage==='street'&&g.done)return streetDelay(g.visible,true)
 const delay=g.stage?({deal:1500,sb:420,bb:420,ante:420,discard:400,
  action:g.events.at(-1)?.a==='raise'?750:460,street:streetDelay(g.visible,false)})[g.stage]||500:botDelay(g)
 // Even at 4× give each seat a visible turn and leave its action on screen.
 const floor=g.stage==='action'?430:!g.stage||g.stage==='discard'?280:0
 return Math.max(floor,delay/(g.speed||1))
}
function schedule(){
 stopClock()
 syncRoomTimer()
 if(!tableOpen||paused)return
 if(canAutoDeal()){
  const hand=g.num,game=g
  turnClock=setTimeout(()=>{
   if(tableOpen&&!paused&&g===game&&g.num===hand&&canAutoDeal())next()
  },dealDelay())
  return
 }
 if(g.stage==='quiz'){turnClock=setTimeout(()=>{g.stage='';save();renderBuddy()},4200);return}
 if(g.buddy||g.done&&!g.stage||!g.stage&&!g.actor)return
 const line=g.stage==='action'?speaking:null,until=performance.now()+8000
 turnClock=setTimeout(()=>waitForAction(line,until),waitTime())
}
if(typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{
 if(!tableOpen||!g?.field)return
 tickRoom()
 if(document.hidden){silenceTable();save()}
})
function playToggle(){
 paused=!paused
 if(paused)silenceTable()
 else enableRoomAudio()
 previousTick=performance.now()
 paint()
}
function changeSpeed(v){g.speed=Number(v);save();if(canAutoDeal())paint();else schedule()}
function speeds(v=1){
 return [1,2,4].map(n=>'<option value="'+n+'" '+(n===v?'selected':'')+'>'+['','Natural','Brisk','','Fast'][n]+' · '+n+'×</option>').join('')
}
// Keep the mounted SVG when the same player remains in this seat.
function portraitKey(seat){
 return botPresentation.get(names[seat])?.index??('seat'+seat)
}
function avatar(seat,placeholder=false){
 if(placeholder)return `<svg data-portrait="${portraitKey(seat)}" data-slot="${seat}"></svg>`
 const bot=botPresentation.get(names[seat])
 const i=bot?(bot.index+1)%9:seat
 const skin=['#c27d52','#a65b3c','#895037','#eabd90','#c88253','#f4c399','#9a5b32','#714332','#d59364'][i]
 const hair=['#211c23','#271d29','#302529','#212132','#642c22','#db9e5a','#191e22','#251b29','#3b2728'][i]
 const outfit=bot?(i+Math.floor(bot.index/9))%9:i
 const cloth=['#248775','#b44757','#31679e','#d69b37','#845fa5','#567694','#ae643d','#26787b','#6166a7'][outfit]
 const glasses=[0,3,6].includes(i),long=bot?bot.gender==='female':[1,4,7].includes(i)
 return `<svg data-portrait="${portraitKey(seat)}" viewBox="0 0 100 88" aria-hidden="true">
 <rect x="13" y="15" width="74" height="72" rx="28" fill="#080f14" stroke="#455057" stroke-width="3"/>
 ${long?'<path fill="'+hair+'" d="M19 70Q11 0 49 2Q87 0 81 70Z"/>':''}
 <path d="M8 84Q9 54 38 51H62Q91 54 92 84Z" fill="${cloth}"/>
 <path d="M20 85L24 67L29 84M80 85L76 67L71 84M34 53L50 76L66 53" fill="#0003"/>
 <rect x="41" y="45" width="18" height="17" rx="8" fill="${skin}"/>
 <g class="face"><ellipse cx="50" cy="31" rx="26" ry="28" fill="${hair}"/>
 <path d="M28 30Q16 25 25 41H75Q84 25 72 30Z" fill="${skin}"/>
 <rect x="29" y="13" width="42" height="45" rx="19" fill="${skin}"/>
 <path fill="${hair}" d="${long?'M24 41Q14 4 51 4Q78 3 76 41Q60 26 58 14Q45 28 24 29Z':i%3===0?'M26 34L23 11L30 14L30 4L40 9Q64 -3 75 16L72 35L66 21L37 23L32 18Z':'M25 31Q20 9 46 4Q73 0 76 31L62 16Q50 25 29 24Z'}"/>
 ${bot&&long?'<g fill="#ffda87"><circle cx="26" cy="42" r="2.5"/><circle cx="74" cy="42" r="2.5"/></g>':''}
 ${!long&&(i===2||i===8)?'<path d="M25 25Q24 0 49 0Q75 0 75 25Z" fill="'+cloth+'"/><ellipse cx="55" cy="24" rx="30" ry="5" fill="#242838"/>':''}
 <path d="M35 30L44 29M56 29L65 30" stroke="${hair}" stroke-width="2.6" stroke-linecap="round"/>
 <g class="blink" fill="#181923"><circle cx="40" cy="35" r="2.3"/><circle cx="60" cy="35" r="2.3"/></g>
 ${glasses?'<path d="M30 32H48Q47 47 34 40ZM52 32H70L66 40Q53 47 52 32M48 34H52" fill="#162631" stroke="#222938" stroke-width="2"/><path d="M34 34h9m13 0h8" stroke="#9dcfd2"/>':''}
 ${!long&&[2,6,8].includes(i)?'<path fill="'+hair+'" d="M29 39Q35 46 50 44Q65 46 71 39Q68 59 50 60Q31 58 29 39"/>':''}
 <path d="M49 36L47 42H51" fill="none" stroke="#44211955" stroke-width="2"/>
 <path class="mouth" d="M44 47q6 ${i%2?4:2} 12 0" stroke="#542d28" fill="none" stroke-width="2"/></g>
 <g fill="${skin}" class="hands"><ellipse cx="22" cy="78" rx="10" ry="6"/><ellipse cx="78" cy="78" rx="10" ry="6"/></g></svg>`
}
function liveLabel(e){
 const action={post:e.bba?'BB ante':e.ante?'Ante':'Blind',raise:e.b.length&&!e.cost?'Bet':'Raise to',fold:'Fold',check:'Check',call:'Call'}[e.a]
 return (e.x&&e.stack===e.x?'All in':action)+(e.x?' '+(e.to||e.x):'')
}
function layout(n,i){
 const map={9:[[50,83],[22,81],[9,55],[12,25],[35,14],[65,14],[88,25],[91,55],[78,81]],
 8:[[50,83],[20,78],[9,46],[20,18],[50,13],[80,18],[91,46],[80,78]],
 6:[[50,83],[15,70],[15,26],[50,14],[85,26],[85,70]]}
 return map[n][i]
}
function displayedEvents(game){
 if(game.stage==='deal')return []
 const n=game.events.filter(e=>e.ante).length
 if(game.stage==='ante')return game.events.slice(0,n)
 if(game.stage==='sb')return game.events.slice(0,n+1)
 return game.events
}
// Reconcile the live table in place. Keep controls, focus, scroll positions
// and animated seats alive even as optional panels appear and disappear.
// Keep the acknowledgment outside the reconciled controls. It survives a turn change.
let feedbackTimer
function actionFeedback(text,pending=false,failed=false){
 if(!document.body?.append||!document.createElement)return
 let box=$('actionFeedback')
 if(!box){
  box=document.createElement('div')
  box.id='actionFeedback'
  box.setAttribute('role','status')
  document.body.append(box)
 }
 clearTimeout(feedbackTimer)
 box.className=pending?'pending':failed?'failed':'confirmed'
 box.textContent=(pending?'':failed?'':'✓ ')+text
 box.hidden=false
 feedbackTimer=setTimeout(()=>{box.hidden=true},pending?5500:failed?3200:1550)
}
document.addEventListener?.('click',event=>{
 const target=event.target.closest?.('button,summary,a.hostLink')
 if(!target||target.disabled||target.classList.contains('rack'))return
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
 target.animate?.([{boxShadow:'inset 0 0 0 3px #fff4c6',filter:'brightness(1.35)'},{boxShadow:'inset 0 0 0 0 transparent',filter:'brightness(1)'}],{duration:360})
},true)
function soloActionLog(){
 const ready=!g.stage&&!g.done&&!g.actor&&!paused
 const events=displayedEvents(g)
 return `<small>ACTION LOG</small><div class=log>${log(events)}</div>${ready&&!options(g).discard?btn('Practice hint','hint()')+'<p id=answer></p>':''}`
}
function togglePhone(button){
 const open=button.getAttribute('aria-expanded')!=='true'
 button.setAttribute('aria-expanded',String(open))
 if(open&&button.id==='handTools'){
  const panel=button.parentElement.querySelector('#actionLog')
  if(panel)updateTable(panel,soloActionLog())
  const log=button.parentElement.querySelector('.log')
  if(log)log.scrollTop=log.scrollHeight
 }
}
function phoneToggle(id,label){
 const open=$(id)?.getAttribute?.('aria-expanded')==='true'
 return `<button class=phoneToggle id=${id} aria-expanded="${open}" onclick="togglePhone(this)">${label}</button>`
}
// Keep only the latest seat and stack markup. An identical block can
// retain its mounted nodes without building another detached subtree.
const tableBlocks=new Map()
function tableBlock(key,html,preview){
 if(preview||!document.createElement||!html)return html
 const previous=tableBlocks.get(key)
 if(previous===html){
  return key.startsWith('seat-')?`<div data-seat="${key}" data-keep="${key}"></div>`:
   `<button data-rack="${key}" data-keep="${key}"></button>`
 }
 tableBlocks.set(key,html)
 return html
}
// Only new transfers need geometry. Read the rendered endpoints together so
// mobile rack offsets, split awards and different table shapes use the same path.
function animateTransfers(root){
 if(document.hidden||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
 const pot=root.querySelector('.potLabel')?.getBoundingClientRect()
 if(!pot)return
 const moves=[]
 for(const pile of root.querySelectorAll('[data-transfer]')){
  const rack=root.querySelector('[data-rack="rack-'+pile.dataset.transfer+'"]')||pile.parentElement
  const box=pile.getBoundingClientRect()
  const vector=target=>'translate('+(target.left-box.left+(target.width-box.width)/2)+'px,'+
   (target.top-box.top+(target.height-box.height)/2)+'px)'
  const start=vector(rack.getBoundingClientRect()),end=vector(pot)
  moves.push({pile,start,end})
 }
 for(const {pile,start,end} of moves){
  const award=pile.classList.contains('wonChip')
  const tempo=Number(g?.speed)||1
  pile.animate?.([
   {transform:award?end:start,opacity:0},
   {opacity:1,offset:.12},
   {opacity:1,offset:.82},
   {transform:award?start:end,opacity:0}
  ],{duration:Math.max(180,(award?680:440)/tempo),easing:'cubic-bezier(.24,.6,.36,1)'})
 }
}
function updateTable(root,html){
 if(!document.createElement){root.innerHTML=html;return}
 const template=document.createElement('template')
 template.innerHTML=html
 const key=n=>n.nodeType===1?n.tagName+':'+(n.id||n.getAttribute('data-seat')||n.getAttribute('data-rack')||n.classList[0]||''):n.nodeType
 function sync(target,source){
  if(source.nodeType===1&&source.hasAttribute('data-keep'))return
  if(target.isEqualNode(source))return
  if(source.nodeName==='svg'&&source.hasAttribute('data-slot')&&
    target.getAttribute('data-portrait')===source.getAttribute('data-portrait'))return
  if(target.nodeType===3){target.data=source.data;return}
  if(target.nodeType===1&&source.nodeType===1){
   for(const attr of [...target.attributes]){
    if(!source.hasAttribute(attr.name)&&attr.name!=='open'&&attr.name!=='data-turn')target.removeAttribute(attr.name)
   }
   for(const attr of source.attributes)if(target.getAttribute(attr.name)!==attr.value)target.setAttribute(attr.name,attr.value)
  }
  let at=target.firstChild
  for(const next of [...source.childNodes]){
   if(!at||key(at)!==key(next)){
    let match=at
    while(match&&key(match)!==key(next))match=match.nextSibling
    if(!match){target.insertBefore(next,at);continue}
    // Drop obsolete siblings without detaching an active input.
    while(at!==match){const old=at;at=at.nextSibling;old.remove()}
   }
   sync(at,next)
   at=at.nextSibling
  }
  while(at){const old=at;at=at.nextSibling;old.remove()}
 }
 sync(root,template.content)
 // A new parent (navigation, table change or fresh deal) can insert a
 // placeholder without a matching mounted block. Materialize it once.
 for(const slot of root.querySelectorAll('[data-keep]'))slot.outerHTML=tableBlocks.get(slot.dataset.keep)
 for(const slot of root.querySelectorAll('svg[data-slot]'))slot.outerHTML=avatar(Number(slot.dataset.slot))
 if(html.includes('data-transfer='))animateTransfers(root)
}
let lastScene=null
function oddsSwitch(){
 return `<button id=oddsSwitch role=switch aria-checked="${state.showOdds!==false}" onclick="toggleOdds(this)" title="Show each exposed hand’s equity. Tied pots count proportionally.">All-in odds <i></i></button>`
}
function toggleOdds(button){
 state.showOdds=state.showOdds===false
 button.setAttribute('aria-checked',String(state.showOdds))
 save()
 if(lastScene?.reveal)refreshShowdown()
}
function refreshShowdown(){
 // Updating only the felt preserves the action clock, speech and auto-deal timer.
 updateTable($('felt'),scene(g))
}
let oddsCache
function chooseShowdown(pool,seat){
 oddsCache.pool=pool
 oddsCache.seat=seat
 refreshShowdown()
}
function showdownView(game,seats){
 const board=game.board.slice(0,game.visible),holes=seats.map(i=>game.hole[i])
 const paid=seats.map(i=>sum(game.events.filter(e=>e.i===i&&!e.bba).map(e=>e.x)))
 const key=JSON.stringify([game.num,seats,holes,board,paid])
 if(oddsCache?.key!==key){
  // Nested pools include only contested chips. An unmatched bet is a return.
  const pools=[...new Set(paid)].sort((a,b)=>a-b).map(cap=>
   paid.flatMap((n,i)=>n>=cap?[i]:[])).filter(pool=>pool.length>1)
  const rows=exposedEquity(holes,board,pools)
  oddsCache={key,pools,rows,pool:0}
 }
 const {pool,pools,rows}=oddsCache
 const row=rows[pool],winners=board.length===5?pools[pool].filter(i=>row[i]>0):[]
 // A split may use different hole cards for each winner. Start with the
 // union for this pot, while allowing inspection of a single best five.
 const focus=winners.includes(oddsCache.seat)?oddsCache.seat:undefined
 const selected=focus===undefined?winners:[focus]
 const combinations=selected.map(i=>winningFive(holes[i],board))
 const highlights=[...new Set(combinations.flat())]
 const tier=combinations.length?handTier(score(combinations[0])):-1
 const result=tier>=0?handRibbon(tier):''
 const controls=pools.length===1?'':pools.map((_,k)=>
  `<button aria-pressed="${k===pool}" onclick="chooseShowdown(${k})">${k?'Side '+k:'Main pot'}</button>`).join('')
 const all=winners.length>1?`<button aria-pressed="${focus===undefined}" onclick="chooseShowdown(${pool})">All winners</button>`:''
 const winnerText=all+winners.map(i=>winners.length===1?
  `<b>${names[seats[i]]} · ${exposedHand(game,seats[i])}</b>`:
  `<button aria-pressed="${i===focus}" onclick="chooseShowdown(${pool},${i})">${names[seats[i]]}</button>`).join('')
 const note=state.showOdds===false?'':`<span>${board.length?'Equity':'Estimated equity'} · Ties split</span>`
 const strip=controls||winnerText||note?`<div class="row showdownInfo">${controls}${winnerText?'<small>'+(winners.length>1?'SPLIT POT':'BEST FIVE')+'</small>'+winnerText:note}</div>`:''
 function badge(seat){
  const i=seats.indexOf(seat)
  if(state.showOdds===false||!pools[pool].includes(i))return ''
  const pct=row[i]*100
  const text=pct>0&&pct<.05?'&lt;0.1':pct>99.95&&pct<100?'&gt;99.9':Number(pct.toFixed(1))
  return `<b class=allInOdds>${board.length?'':'≈'}${text}%</b>`
 }
 return {highlights,badge,strip,result,tier}
}
function feltCards(cards,length,show){
 if(!show?.highlights.length)return display(cards,length)
 return cards.map(c=>show.highlights.includes(c)?display([c]).replace('class="card ','class="card bestFive '):display([c])).join('')
}
function exposedHand(game,seat){
 const board=game.board.slice(0,game.visible),hole=game.hole[seat]
 if(board.length<3)return 'Cards up'
 const rank=game.variant==='omaha'?omahaRank(hole,board):score(hole.concat(board))
 return ['High card','Pair','Two pair','Trips','Straight','Flush','Full house','Quads','Straight flush','Royal flush'][handTier(rank)]
}
function handTier(rank){
 const category=Math.floor(rank/15**5)
 return category===8&&Math.floor(rank/15**4)%15===14?9:category
}
function handRibbon(tier){
 const title=['High card','One pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush','Royal flush'][tier]
 const finish=['silver','silver','jade','jade','gold','gold','sapphire','imperial','imperial','royal'][tier]
 const crown=tier>=6?`<svg class=coronet aria-hidden="true" viewBox="0 0 48 30"><path d="M5 23 1 7l10 8 2-11 6 10 5-13 5 13 6-10 2 11L47 7l-4 16zM6 25h36v3H6z"/><path class=gem d="m24 13 4 5-4 4-4-4z"/></svg>`:''
 const wing=tier>=6?`<svg class=filigree aria-hidden="true" viewBox="0 0 48 30"><path d="M47 15C28 17 28 1 3 2c14 4 12 10 29 14-12-1-13-6-27-5 9 2 11 11 31 8-9 4-13 1-21 6 10-1 13 5 32-10Z"/></svg>`:''
 return `<span class="handRibbon ${finish}" data-tier="${tier}">${wing}${crown}${title}${wing}</span>`
}
function winEffect(kind){
 const chips=Array.from({length:kind==='bigPot'?12:8},(_,i)=>
  `<i style="--x:${i%2?100-(i*13%21):i*13%21}%;--delay:${(i*7%12)*.065}s"></i>`).join('')
 return `<div class="winBurst ${kind}" aria-hidden="true">${chips}</div>`
}
function winMoment(game,remaining,events,pot){
 if(game.watching||!game.awards[0]||game.out[0])return ''
 const paid=game.stacks.map(()=>0)
 for(const e of events)paid[e.i]+=e.x
 // Settlement has already added awards back to the stacks.
 const net=game.awards[0]-paid[0]
 if(net<=0)return ''
 const gain=' · +'+num(net)
 if(remaining.some(i=>game.stacks[i]===game.awards[i]))return {kind:'allIn',label:'All-in win'+gain}
 const [largest,second]=paid.sort((a,b)=>b-a)
 return pot-largest+second>=40*game.bb?{kind:'bigPot',label:'Big pot win'+gain}:''
}
function dealerCards(visible){
 const count=visible>=3?visible-2:0
 return `<span class=dealerCards role=img aria-label="Deck and ${count} burn cards">
  <i class=drawPile title="Deck"></i><span class=burnPile title="Burn cards">${'<i></i>'.repeat(count)}</span></span>`
}
function scene(game,preview=false){
 const n=game.stacks.length,done=game.done&&game.saved
 const ev=preview?[]:displayedEvents(game)
 const last=ev.at(-1),remaining=game.order.filter(i=>!game.out[i])
 const reveal=!preview&&remaining.length>1&&(game.showdown||game.done&&(done||game.stage==='showdown'||game.stage==='street'))
 const show=reveal&&(state.showOdds!==false||game.visible===5)?showdownView(game,remaining):null
 const actor=game.done||game.stage||preview?-1:game.actor
 const pot=ev.reduce((s,e)=>s+e.x,0)
 const moment=done&&!preview?winMoment(game,remaining,ev,pot):''
 const prior=lastScene
 const same=(prior?.game===game||game.online&&prior?.game.online)&&prior?.hand===game.num
 const fresh=!preview&&(!same||prior.stage!==game.stage||prior.events!==ev.length||prior.visible!==game.visible)
 const flip=reveal&&(!same||!prior.reveal)
 if(!preview)lastScene={game,hand:game.num,stage:game.stage,events:ev.length,visible:game.visible,reveal}
 const motion=fresh?(game.stage==='deal'?'dealing':game.stage==='street'?'street'+game.visible:''):''
 const final=game.finalTable||atSoloFinalTable(game)
 const chips=!preview&&!done&&pot?'<span class="potRack">'+towers(pot)+'</span>':''
 return `<div id=showdownFelt><div class="room ${final?'finalTableFelt':''} seats${n} ${motion}" data-multi="${game.variant==="omaha"||game.variant==="crazy"}" style="--tempo:${1/(game.speed||1)};--pass:${game.order.length*.054}s"><div class=rail${show?.tier>=6?' data-rank="'+show.tier+'"':''}></div>
 <div class=tableCrest aria-hidden=true><span class=crestSetting><i class=stone></i></span>${final?'FINAL TABLE':'RIVER'}</div>
 ${moment?winEffect(moment.kind):''}<div class=centerfelt><small class="potLabel">${chips}${preview?'RIVER  ·  FREEZEOUT':moment?moment.label:done?'AWARDED · '+num(pot):('POT · '+num(pot))}</small><div class=boardRow>${dealerCards(preview?0:game.visible)}<div class=community>${feltCards(preview?[]:game.board.slice(0,game.visible),5,show)}</div></div>
 <div class=announce>${preview?n+' seats':show?.result|| (done?'Hand complete':game.stage==='showdown'?'All in · Cards up':game.stage==='street'?street(game.board.slice(0,game.visible)):game.stage==='deal'?'Dealing…':game.stage==='discard'?'Card discarded':game.stage==='ante'?last.bba?'Big blind ante':'Posting antes':game.stage?names[last.i]+' · '+liveLabel(last):actor===0&&!game.watching?game.discarding||game.discards?.length?'Choose a discard':'Your move':names[actor]+' is thinking…')}</div></div>
 ${game.order.map(i=>{
  const [x,y]=layout(n,i),fold=game.out[i],won=done&&game.awards[i],turn=i===actor
  const e=ev.findLast(m=>m.i===i)
  const recent=e&&e===last&&['action','sb','bb'].includes(game.stage)
  const faced=!preview&&(game.shownSeats?.includes(i)||i===0&&!game.watching||reveal&&!fold)
  const count=game.variant==='omaha'?4:game.discards?.includes(i)||game.discardSeats?.includes(i)||game.variant==='crazy'&&game.visible<4&&!game.discards?.length&&!game.discarding&&!game.done?3:2
  const stack=game.stacks[i]-(game.done&&!done?game.awards[i]:0)+sum(game.events.filter(m=>m.i===i&&m.a==='post'&&!ev.includes(m)).map(m=>m.x))
  const label=won?'Won '+won:game.shownSeats?.includes(i)?'Shown':reveal&&!fold?exposedHand(game,i):turn?i||game.watching?'Thinking…':'Your turn':fold?'Fold':e&&e.b.length===game.visible?liveLabel(e):position(game.order,i)
  const person=`<div data-seat="seat-${i}" class="person ${turn?'turn':''} ${fold&&!game.shownSeats?.includes(i)?'folded':''} ${won?'won':''} ${recent&&fresh?'acted':''} ${i===0&&!game.watching?'hero':''} ${recent&&game.stage==='action'&&state.voices&&speaking?'talking':''}" style="--left:${x}%;left:${x}%;top:${y}%;--delay:${game.order.indexOf(i)*.09}s;--pitch:${((game.order.indexOf(i)+game.order.length-1)%game.order.length)*.054}s;--dx:${50-x}cqw;--dy:${36-y}cqh" ${preview||game.online||!i?'':'onclick="chooseSeat('+i+');document.getElementById(\'book\').scrollIntoView()"'}>${avatar(i,!preview&&!!document.createElement)}
  <div class="pockets ${count>2?'many':''} ${flip&&i&&faced?'showdown':''}">${fold&&i&&!faced&&(!recent||!fresh)?'':faced?feltCards(game.hole[i],0,show):'<i></i>'.repeat(count)}</div>
  <div class=nameplate>${i===game.button?'<em>D</em>':''}${names[i]}<br><span>${label}</span>${show?.badge(i)||''}</div>
  ${fresh&&(won||recent&&e.x)?`<div class="chip${won?' wonChip':''}" data-transfer="${i}" aria-hidden=true>${towers(won||e.x)}</div>`:''}</div>`
  const rack=chipBank(stack,i,x,y,game.bb,preview).replace('<button ',`<button data-rack="rack-${i}" `)
  return tableBlock('seat-'+i,person,preview)+tableBlock('rack-'+i,rack,preview)
 }).join('')}</div>${show?.strip||''}</div>`
}
function previewScene(){
 const n=+$('chairs').value||9
 $('demo').innerHTML=scene({...tournament(+$('depth').value||50,24,n),finalTable:+$('fieldSize').value===1,events:[],button:0,order:Array.from({length:n},(_,i)=>i),out:[]},true)
}
function table(){
 stopClock()
 if(g?.field?.result)recordSeriesResult()
 if(g?.buddy&&g.stage!=='quiz')return renderBuddy()
 if(!g){syncRoomTimer();tableBlocks.clear();return lobby()}
 syncNames()
 previousTick=performance.now()
 if(g.visible===undefined){g.visible=g.board.length;g.saved=g.done}
 if(!main.querySelector?.('#arena')||!main.querySelector('#book'))main.innerHTML='<div id=arena></div><section id=book></section>'
 renderBook();paint()
}
function paint(actionOnly=false){
 const openPanels=Array.from(document.querySelectorAll?.('.fieldDesk details')||[],el=>el.open)
 const ready=!g.stage&&!g.done&&!g.actor&&!paused
 const bet=$('size')
 const draft=ready&&bet&&bet.dataset?.hand===String(g.num)&&bet.dataset?.action===String(g.events.length)?bet.value:null
 if(bet&&draft===null)bet.remove?.()
 const o=options(g),ended=g.done&&g.saved
 let controls=ended?`<div class=row>${btn(g.buddy?'Take Poker Buddy quiz →':g.finished?'New tournament':'Next hand →',g.buddy?"g.stage='';save();renderBuddy()":g.finished?'g=null;save();table()':'next()',true)} ${btn('Review hand','page(3)')} ${g.awards.map((x,i)=>x?names[i]+' received '+x:'').filter(Boolean).join(' · ')}</div>${revealFeedback()}`:ready?o.discard?discardControls(g.hole[0],'move'):
 bettingControls(g,o,'move',draft):
 paused?'Paused · resume or step through the action.':g.stage==='showdown'||g.done&&g.stage==='street'?'Betting is closed · Watch the board run out.':'Watch the table · choose a player to make a read.'
 if(ready)controls=(g.field?turnMeter():'')+controls
 if(canAutoDeal()&&!paused)controls='<div class="autoNext" style="--dealTime:'+dealDelay()+'ms">Next hand in '+(dealDelay()/1000)+'s</div>'+controls
 if(ended&&g.field?.intermission&&!g.buddy)controls='Scheduled break · '+btn('Skip break','skipBreak()')
 const events=displayedEvents(g)
 const logOpen=$('handTools')?.getAttribute?.('aria-expanded')==='true'
 const actionLog=logOpen?soloActionLog():''
 // At a single active table the toolbar, chip guide and field summary
 // stay mounted while the board, actions and legal choices change.
 if(actionOnly&&!paused&&!ended&&g.field&&!g.field.others.length&&$('actionLog')?.parentElement){
  updateTable($('felt'),scene(g))
  updateTable($('tableControls'),controls)
  if(logOpen)updateTable($('actionLog'),actionLog)
 }else{
 updateTable($('arena'),`${tourStrip()}${endSummary()}${atSoloFinalTable()&&!g.field.result?finalTableBanner(g.field.remaining):''}${g.saved&&g.finished&&g.rival?'<section class=rivalDebrief><h2>Rival debrief</h2><p>'+g.rival.attempts+' coaching actions this tournament.</p>'+btn('Review and practice','page(11)',true)+'</section>':g.saved&&g.rival?.last?`<p class=note>Adaptive rival · The last adjustment was in hand ${g.rival.last.hand}, based on ${g.rival.last.folds} ${g.rival.last.kind==='riverBet'?'river bets':g.rival.last.kind==='sizing'?'small flop bets':'folds'} in ${g.rival.last.n} comparable decisions.</p>`:''}<div class="row toolbar soloBar"><small>${tableGame(g)} · Hand ${g.num}</small>
 ${phoneToggle('soloTools','Settings')}
 <button aria-pressed="${state.autoDeal!==false}" onclick="toggleDeal()">Auto-deal ${state.autoDeal===false?'off':'on'}</button>
 ${oddsSwitch()} ${speechButton()} <button onclick="openVoices()">Customize voices</button>
 <button onclick="state.countLabels=!state.countLabels;save();paint()">${state.countLabels?'Hide counts':'Show counts'}</button>
 <select aria-label="Play speed" onchange="changeSpeed(this.value)">${speeds(g.speed)}</select>
 ${ended&&g.finished?'':btn(paused?'Resume':'Pause','playToggle()')+(!ended&&paused&&(g.actor||g.stage)?btn('Step','step()'):'')}${g.finished&&ended?'':btn('Leave table','leaveGame()')}</div>
 <div id=voiceIssue role=status>${voiceIssue}</div>
 <div class="grid match"><div><div id=felt>${scene(g)}</div><section class=controls id=tableControls>${controls}</section>${legended()}</div>
 <div class=side>${phoneToggle('handTools','Hand log & tournament')}<section id=actionLog>${actionLog}</section>${tournamentPanel()}</div></div>`)
 document.querySelectorAll?.('.fieldDesk details').forEach((el,i)=>el.open=!!openPanels[i])
 }
 if(ready&&o.raise)syncBetSize()
 updateClock()
 if(ended&&g.finished)scheduleSoloReview(g)
 if(logOpen){const l=$('actionLog').querySelector('.log');l.scrollTop=l.scrollHeight}
 if(ended||g.stage==='action'&&g.out[focusSeat]&&events.at(-1)?.i===focusSeat)renderBook()
 schedule()
}
function leaveGame(){
 silenceTable()
 stopClock()
 const f=g.field
 const secured=f?.prizes[f.remaining-1]||0
 const reason=f&&!f.result?'Retire now at the current field position for '+dollars(secured)+' virtual cash? The entry fee stays paid.':'End this tournament? Saved hands will remain.'
 if(confirm(reason)){
  if(f&&!f.result){
   if(g.done&&!g.saved)settle()
   if(!f.result)closeEntry(g,bank(),f.remaining,f.prizes[f.remaining-1]||0,true)
  }
  recordSeriesResult()
  if(g.rival&&g.field?.result)saveRivalReport()
  if(g.field?.result){state.lastTournamentReview=g.field.result;prepareSoloReport(g)}
  g=null;paused=false;save();table()
 }else schedule()
}
