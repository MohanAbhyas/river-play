// Friends snapshots use physical seats. Training records use seat zero for the viewer.
// Re-run the public betting sequence before accepting a completed hand. Hidden cards
// cannot affect an uncontested pot. A contested settlement must have every live hand.
async function importFriendsHand({game:a,names,seat,matchId,playedAt,fieldAtDeal,equityField,dealReads}){
 const requireHand=ok=>{if(!ok)throw Error('Invalid Friends hand. Use an unmodified completed-hand export.')}
 const chips=v=>Number.isSafeInteger(v)&&v>=0&&v<=180000
 const n=names?.length,validSeat=i=>Number.isInteger(i)&&i>=0&&i<n
 const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y)
 requireHand(a?.done&&a.saved&&Array.isArray(names)&&[8,9].includes(n)&&names.every(s=>typeof s==='string'&&s.length<=64)&&validSeat(seat))
 requireHand([a.stacks,a.awards,a.hole,a.out].every(x=>Array.isArray(x)&&x.length===n))
 requireHand(a.stacks.every(chips)&&a.awards.every(chips)&&Number.isSafeInteger(a.num)&&a.num>0&&validSeat(a.button))
 requireHand(Number.isSafeInteger(a.bb)&&a.bb>0&&a.bb<=300000&&a.bb%2===0&&Array.isArray(a.order)&&a.order.length>=2&&a.order.every(validSeat))
 requireHand(Array.isArray(a.events)&&a.events.length>0&&a.events.length<5000&&Array.isArray(a.board)&&[0,3,4,5].includes(a.board.length))
 if(!a.order.includes(seat))return null // spectating after elimination
 requireHand(['holdem','omaha','pineapple','crazy'].includes(a.variant??'holdem'))
 const paid=Array(n).fill(0)
 for(const e of a.events){
  requireHand(validSeat(e.i)&&chips(e.x)&&Array.isArray(e.b))
  paid[e.i]+=e.x
 }
 const start=a.stacks.map((v,i)=>v+paid[i]-a.awards[i])
 requireHand(start.every(chips)&&start.some(Boolean)&&sum(start)<=180000)
 const alive=a.order.filter(i=>!a.out[i])
 const known=[...a.board],shown={}
 const map=i=>(i+n-seat)%n,rotate=values=>values.slice(seat).concat(values.slice(0,seat))
 for(let i=0;i<n;i++){
  const publicCards=alive.length>1&&alive.includes(i)
  const cards=a.hole[i]
  const early=a.variant==='crazy'&&(a.board.length<4||a.events.some(e=>e.i===i&&e.a==='fold'&&e.b.length<=3))
  const count=a.variant==='omaha'?4:early?3:2
  requireHand(Array.isArray(cards)&&cards.length===(publicCards||i===seat?count:0))
  known.push(...cards)
  if(publicCards&&i!==seat)shown[map(i)]=cards.slice()
 }
 requireHand(known.every(c=>deck().includes(c))&&new Set(known).size===known.length)
 // Pineapple history starts with the two retained cards. Discards stay private.
 const sim={variant:a.variant==='omaha'?'omaha':'holdem',stacks:start.slice(),button:(a.button+n-1)%n,num:0}
 const ante=a.events.some(e=>e.bba)?'bba':a.events.some(e=>e.ante)?Math.round(a.bb/10):0
 deal(sim,a.bb,ante,()=>0)
 requireHand(same(sim.order,a.order))
 // Forced posts may put everyone all-in. Re-run that settlement with the real board.
 sim.hole=a.hole.map(cs=>cs.slice())
 if(sim.done){
  sim.done=false;sim.stacks=start.map((s,i)=>s-sim.paid[i]);sim.board=[];sim.d=a.board.slice()
  advance(sim)
 }else sim.d=a.board.slice()
 const events=[]
 for(const [k,e] of a.events.entries()){
  if(!sim.events[k]){
   requireHand(!sim.done&&sim.actor===e.i&&['fold','call','check','raise'].includes(e.a))
   act(sim,e.a==='check'?'call':e.a,e.to)
  }
  const actual=sim.events[k]
  requireHand(['i','a','x','ante','bba','to','cost','pot','stack'].every(key=>e[key]===actual[key])&&same(actual.b,e.b))
  if(e.timeout)requireHand(['check','fold'].includes(e.a))
  events.push({...actual,i:map(e.i),...(e.timeout?{timeout:true}:{})})
 }
 requireHand(sim.done&&sim.events.length===events.length&&same(sim.board,a.board)&&same(sim.out,a.out)&&same(sim.awards,a.awards)&&same(sim.stacks,a.stacks))
 const row={source:'Friends',...(a.variant?{variant:a.variant}:{}),num:a.num,bb:a.bb,order:a.order.map(map),players:rotate(names),hole:a.hole[seat].slice(),board:a.board.slice(),
  start:rotate(start),awards:rotate(a.awards),net:a.awards[seat]-paid[seat],shown,events}
 if(matchId!==undefined){
  requireHand(typeof matchId==='string'&&/^[a-f0-9]{48}$/.test(matchId))
  row.tournament=matchId
  row.id='friends-'+matchId+'-'+seat+'-'+a.num
 }else{
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(row)))
  row.id='friends-legacy-'+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
 }
 if(fieldAtDeal){
  const {entries,left,paid,final}=fieldAtDeal
  if([entries,left,paid].every(Number.isSafeInteger)&&left>=row.order.length&&left<=entries&&paid>=0&&paid<entries&&typeof final==='boolean')
   row.fieldAtDeal={entries,left,paid,final}
 }
 if(equityField&&reviewUtility(null,{...row,equityField}))row.equityField={prizes:equityField.prizes,away:equityField.away}
 if(Array.isArray(dealReads)&&dealReads.length===n)row.dealReads=rotate(cleanReads(dealReads))
 if(Number.isSafeInteger(playedAt)&&playedAt>0&&playedAt<=Date.now()+60000)row.playedAt=playedAt
 return row
}

// Only public decisions enter this model. A replay reference stays in the coach,
// while the rival receives only aggregate evidence from previously finished hands.
function riverReview(hands,source){return betFoldReview(hands,source,5)}
function betFoldReview(hands,source,boardSize){
 const groups=new Map(),seen=new Set()
 if(!['Friends','Practice','Gambit'].includes(source))return []
 for(const h of hands){
  if(h.variant&&h.variant!=='holdem'||h.source!==source||!h.id||seen.has(h.id)||!Array.isArray(h.order)||!h.order.includes(0))continue
  seen.add(h.id)
  const live=new Set(h.order)
  if(live.size!==h.order.length)continue
  let checked=false
  for(const [index,e] of h.events.entries()){
   if(e.a==='post')continue
   if(e.timeout||!live.has(e.i))break
   if(e.b.length>boardSize)break
   if(e.b.length<boardSize){
    if(e.a==='fold')live.delete(e.i)
    continue
   }
   if(live.size!==2||!live.has(0))break
   if(!checked&&e.i===0&&e.a==='check'){checked=true;continue}
   const reply=h.events[index+1]
   if(e.i===0||e.a!=='raise'||e.cost!==0||!(e.pot>0&&e.x>0&&e.stack>e.x))break
   if(!reply||reply.i!==0||reply.timeout||reply.b.length!==boardSize||reply.cost!==e.x||
    reply.pot!==e.pot+e.x||!(reply.stack>e.x)||!['fold','call','raise'].includes(reply.a))break
   const ratio=e.x/e.pot
   const band=[[.25,.4],[.4,.6],[.6,.85],[.85,1.1]].find(([lo,hi])=>ratio>=lo&&ratio<hi)
   if(!band)break
   const key=[groupSize(h.order.length),checked,band[0]].join('/')
   if(!groups.has(key))groups.set(key,{source,key,tableGroup:groupSize(h.order.length),checked,band,folds:0,examples:[]})
   const group=groups.get(key)
   group.folds+=Number(reply.a==='fold')
   group.examples.push({id:h.id,index:index+1,action:reply.a,price:reply.cost/(reply.pot+reply.cost)})
   break
  }
 }
 return Array.from(groups.values(),group=>{
  const n=group.examples.length,p=group.folds/n,z=1.96
  const lower=(p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n)
  // A zero-equity bluff risks B to win P. Use the most expensive end of the bin.
  const threshold=group.band[1]/(1+group.band[1])
  const signal=n>=20&&lower>threshold
  return {...group,n,rate:p,lower,threshold,signal}
 })
}
function rivalBrief(groups){
 return groups.filter(group=>group.signal).map(({key,n,folds})=>({key,n,folds,hypothesis:'review-river-folds'}))
}

// Simulator awards include any unmatched top contribution. Text histories can
// instead supply the explicit uncalled-bet receipts from the source transcript.
function handReceipts(hand){
 if(Array.isArray(hand.returns))return hand.returns.filter(receipt=>
  Number.isSafeInteger(receipt?.i)&&receipt.i>=0&&Number.isFinite(receipt.x)&&receipt.x>0)
 if(!['Practice','Friends'].includes(hand.source)||!Array.isArray(hand.awards))return []
 const contributions=new Map()
 for(const event of hand.events){
  if(event.bba)continue
  contributions.set(event.i,(contributions.get(event.i)||0)+event.x)
 }
 const highest=[...contributions].sort((a,b)=>b[1]-a[1])
 if(!highest.length)return []
 const [seat,paid]=highest[0],other=highest[1]?.[1]||0
 const excess=paid-other
 return excess>0&&hand.awards[seat]>=excess?[{i:seat,x:excess}]:[]
}

function bustedSeats(hand){
 if(![hand.order,hand.start,hand.awards].every(Array.isArray))return []
 return hand.order.filter(seat=>{
  const start=hand.start[seat],award=hand.awards[seat]
  if(!Number.isFinite(start)||start<=0||!Number.isFinite(award)||award<0)return false
  const paid=hand.events.filter(event=>event.i===seat).reduce((total,event)=>total+event.x,0)
  const returned=Array.isArray(hand.returns)
   ? handReceipts(hand).filter(receipt=>receipt.i===seat).reduce((total,receipt)=>total+receipt.x,0)
   : 0
  return start+award+returned-paid===0
 })
}

function matchingHistory(hands,filters){
 const matches=(name,query)=>String(name??'').toLowerCase().includes(query.toLowerCase())
 return hands.map((hand,index)=>({hand,index})).filter(({hand})=>{
  const dealt=Array.isArray(hand.order)?hand.order:null
  const players=Array.isArray(hand.players)?hand.players:[]
  const playerMatch=!filters.player||players.some((name,seat)=>matches(name,filters.player)&&(!dealt||dealt.includes(seat)))
  const bustedMatch=!filters.busted||bustedSeats(hand).some(seat=>matches(players[seat],filters.busted))
  return playerMatch&&bustedMatch&&(!filters.source||hand.source===filters.source)
   &&(!filters.tournament||matches(hand.tournament,filters.tournament))
   &&(!filters.number||String(hand.num)===filters.number)
 })
}

// A bounded extra betting frequency based on prior, comparable decisions.
// The policy reads public betting state and the aggregate report.
function adaptiveRiverBet(game,brief,rng=Math.random){
 return adaptiveStreetBet(game,brief,5,rng)
}
function adaptiveStreetBet(game,brief,boardSize,rng=Math.random){
 if(game.done||game.actor===0||game.board.length!==boardSize)return null
 const live=game.order.filter(seat=>!game.out[seat])
 if(live.length!==2||!live.includes(0))return null
 const actions=game.events.filter(event=>event.b.length===boardSize)
 const checked=actions.length===1&&actions[0].i===0&&actions[0].a==='check'
 if(actions.length&&!checked)return null
 const pot=sum(game.paid),limit=options(game)
 if(!limit.raise||limit.cost||pot<=0)return null
 for(const entry of brief){
  const [table,check,band]=entry.key.split('/')
  if(Number(table)!==(game.practiceTableGroup??groupSize(game.order.length))||check!==String(checked))continue
  const floor=Number(band),ceiling={'0.25':.4,'0.4':.6,'0.6':.85,'0.85':1.1}[band]
  const target=Math.max(limit.min,Math.round(pot*(floor+ceiling)/2))
  if(!(target/pot>=floor&&target/pot<ceiling&&target<limit.max&&target<game.stacks[0]))continue
  return rng()<(boardSize===5?.15:.12)*(entry.pressure??1)?{target,n:entry.n,folds:entry.folds}:null
 }
 return null
}

function refreshRivalEvidence(rival,hands){
 rival.brief=recentRivalBrief(hands,'Practice',5)
 rival.turn=recentRivalBrief(hands,'Practice',4)
 rival.flop=recentRivalBrief(hands,'Practice',3)
 rival.skills=recentSkillBrief(hands,'Practice')
}
function completeRivalHand(game,hand){
 if(!game.rival?.pending?.length)return
 const reviewed=[]
 for(const entry of game.rival.pending){
  const event=hand.events[entry.index]
  if(event?.i===0&&['fold','call','raise'].includes(event.a)&&event.cost>0){
   reviewed.push({...entry,action:event.a,price:event.cost/(event.pot+event.cost)})
  }
 }
 if(reviewed.length)hand.rival=reviewed
 game.rival.pending=[]
}

// Flag a narrow, reproducible preflop review spot. This is a range discussion,
// so the finding stays separate from the result audit.
function premiumThreeBetSpot(hand){
 if(!Array.isArray(hand.order)||!hand.order.includes(0)||!(hand.bb>0))return null
 const [a,b]=hand.hole.map(card=>card[0])
 if(!(a===b&&'QKA'.includes(a))&&[a,b].sort().join('')!=='AK')return null
 const pre=hand.events.filter(event=>!event.b.length&&event.a!=='post')
 const hero=pre.find(event=>event.i===0)
 if(!hero||hero.timeout||!['fold','call'].includes(hero.a))return null
 const entries=pre.slice(0,pre.indexOf(hero)).filter(event=>event.a!=='fold')
 const open=entries[0]
 if(entries.length!==1||open.a!=='raise'||open.timeout||
  open.to<2*hand.bb||open.to>3.5*hand.bb||hero.cost<=0||
  Math.min(open.stack,hero.stack)<25*hand.bb)return null
 return {index:hand.events.indexOf(hero),position:position(hand.order,0),
  openedFrom:position(hand.order,open.i),size:open.to/hand.bb,depth:Math.floor(Math.min(open.stack,hero.stack)/hand.bb)}
}

// Grade only a closing heads-up call against the opponent's revealed cards.
// The evidence is conditional on this holding and on chip value.
function closingCallAudit(hand){
 if(!Array.isArray(hand.order)||!hand.order.includes(0)||!hand.shown||hand.board.length!==5)return null
 const event=hand.events.at(-1)
 if(event?.i!==0||event.a!=='call'||event.timeout||event.x<=0||event.x!==event.cost||
  ![3,4,5].includes(event.b.length)||(event.b.length<5&&event.stack!==event.x))return null
 const live=hand.order.filter(seat=>!hand.events.some(move=>move.i===seat&&move.a==='fold'))
 if(live.length!==2||!live.includes(0))return null
 const villain=live.find(seat=>seat!==0),their=hand.shown[villain]
 if(!Array.isArray(their)||their.length!==2||hand.hole.length!==2)return null
 const known=[...hand.hole,...their,...hand.board]
 if(new Set(known).size!==known.length||known.some(card=>!deck().includes(card)))return null
 const paid=new Map()
 for(const move of hand.events.slice(0,-1))paid.set(move.i,(paid.get(move.i)||0)+move.x)
 const cap=(paid.get(0)||0)+event.x
 if((paid.get(villain)||0)<cap)return null
 const eligible=[...paid.values()].reduce((total,amount)=>total+Math.min(cap,amount),0)
 const before=event.b
 if(!before.every((card,i)=>hand.board[i]===card))return null
 const remaining=deck().filter(card=>![...hand.hole,...their,...before].includes(card))
 const compare=board=>Math.sign(score(hand.hole.concat(board))-score(their.concat(board)))
 let equity=0,count=0
 const run=board=>{equity+=(1+compare(board))/2;count++}
 if(before.length===5)run(before)
 else if(before.length===4)remaining.forEach(card=>run([...before,card]))
 else remaining.forEach((card,i)=>remaining.slice(i+1).forEach(other=>run([...before,card,other])))
 equity/=count
 const required=event.x/(eligible+event.x)
 const difference=equity-required,band=.01
 const lost=compare(hand.board)<0
 const reading=difference<-band?'review':lost&&difference>band?'variance':Math.abs(difference)<=band?'close':'sound'
 return {equity,required,lost,reading,index:hand.events.length-1}
}

// Select evidence from the whole recorded event. The review distinguishes
// descriptive counts from hands that warrant a closer look.
function eventCoaching(hands){
 const actions={fold:0,check:0,call:0,bet:0,raise:0}
 const entries={spots:0,limps:0},blind={spots:0,folds:0}
 const allSpots=[]
 for(const [handIndex,hand] of hands.entries()){
  let first=null
  for(const [index,event] of hand.events.entries()){
   if(event.i!==0||event.timeout||event.a==='post')continue
   const action=event.a==='raise'&&event.b.length&&!event.cost?'bet':event.a
   if(Object.hasOwn(actions,action))actions[action]++
   first??=index
  }
  if(first===null)continue
  if(hand.variant&&hand.variant!=='holdem'){
   const omaha=hand.variant==='omaha'
   if(hand.variant==='crazy'){
    const index=hand.events.findIndex(e=>!e.i&&!e.timeout&&e.b.length>=4)
    if(index>=0)allSpots.push({handIndex,index,priority:1,title:'Crazy Pineapple',tip:'These are the two cards you kept. Reassess your draw against opponents who also saw the flop with three cards.'})
    continue
   }
   allSpots.push({handIndex,index:first,priority:1,title:omaha?'Pot-limit Omaha':'Pineapple (archive)',
    tip:omaha?'Use exactly two hole cards. Check which draws can make the nuts and how much you can raise after calling.':'Replay starts after your discard. Consider how often opponents who kept their best two cards can dominate your pair.'})
   continue
  }
  const event=hand.events[first]
  const prior=hand.events.slice(0,first)
  if(!event.b.length&&hand.order?.includes(0)&&!['BB','SB','BTN/SB'].includes(position(hand.order,0))&&prior.every(e=>e.a==='post'||e.a==='fold')){
   entries.spots++
   if(event.a==='call'){
    entries.limps++
    allSpots.push({handIndex,index:first,priority:3,title:'First-in limp',tip:'Compare a raise with a fold here. Raising a strong opening range gives you a chance to win the blinds immediately and builds the pot when you have an advantage. Use a tighter range in early position.'})
   }
  }
  if(!event.timeout&&hand.order?.includes(0)&&position(hand.order,0)==='BB'){
   const opener=prior.find(move=>move.a==='raise')
   if(opener&&Math.min(hand.start[0],hand.start[opener.i])>=15*hand.bb){
    const read=blindDefense([hand],opener.i)[0]
    if(read&&['CO','BTN','BTN/SB','SB'].includes(read.pos)){
     blind.spots++
     if(read.a==='fold'){
      blind.folds++
      allSpots.push({handIndex,index:first,priority:2,title:'Big blind defense',tip:'Against this small late-position open, compare a fold with defending selected suited or connected hands. Check the opener’s range, price, stack depth, and payout pressure.'})
     }
    }
   }
  }
  if(hand.source==='Gambit'&&!hand.order){
   const index=hand.events.findIndex((event,i)=>event.i===0&&!!recordedBetSpot(hand,i))
   if(index>=0)allSpots.push({handIndex,index,priority:4,title:'Recorded heads-up bet',
    tip:'Compare your response with the recorded price. Practice keeps the pot and visible cards using an assumed stack when the recording omitted it.'})
  }
  const premium=premiumThreeBetSpot(hand)
  if(premium)allSpots.push({handIndex,index:premium.index,priority:6,title:'Value 3-bet candidate',tip:'At '+premium.depth+' BB effective, compare your line with a value 3-bet against the '+premium.openedFrom+' open. Consider position, a tighter opening range, and payout pressure.'})
  // Save full enumeration for closing calls on the river or all-in on the turn.
  if(hand.events.at(-1)?.b.length>=4){
   const audit=closingCallAudit(hand)
   if(audit&&(audit.reading==='review'||audit.reading==='variance')){
    allSpots.push({handIndex,index:audit.index,priority:audit.reading==='review'?7:5,
     title:'Closing call at showdown',
     tip:'Against the hand shown, you had '+Math.round(audit.equity*100)+'% equity and needed '+Math.round(audit.required*100)+'%. Use this comparison alongside the opponent’s likely range and tournament pressure.'})
   }
  }
  const priced=hand.events.findIndex(move=>move.i===0&&move.b.length>=3&&move.cost>0&&!move.timeout&&move.a!=='post')
  const index=priced>=0?priced:first
  allSpots.push({handIndex,index,priority:1,title:'Review this decision',
   tip:priced>=0?'Compare the call price with the range you expect, and account for position, future bets, and payout pressure.':'Compare the starting hand with an opening or defending range for this position and stack depth.'})
 }
 const patterns=[]
 if(entries.spots)patterns.push('First in outside the blinds, you limped '+entries.limps+' of '+entries.spots+' times. '+(entries.limps?'Review when a raise or fold gives you a clearer plan.':'Keep comparing your opening range by position and stack depth.'))
 if(blind.spots)patterns.push('Big blind · '+blind.folds+' folds in '+blind.spots+' chances against small late-position opens. '+(blind.spots>=8&&blind.folds/blind.spots>=.75
  ? 'Practice defending a few stronger suited and connected hands after checking the price and the opening range.'
  : 'Keep reviewing the price and range in these spots before changing your defense.'))
 for(const [size,streetName] of [[3,'Flop'],[5,'River']]){
  const groups=[...new Set(hands.map(hand=>hand.source))].flatMap(source=>betFoldReview(hands,source,size))
  const group=[...groups].sort((a,b)=>Number(b.signal)-Number(a.signal)||b.n-a.n)[0]
  if(!group)continue
  patterns.push(streetName+' · '+group.folds+' folds in '+group.n+' comparable hands. '+(group.signal
   ? 'Check which marginal hands have enough equity to defend against this size.'
   : 'Keep tracking similar bets before widening your defense.'))
  if(group.signal)for(const example of group.examples.filter(spot=>spot.action==='fold').slice(0,2)){
   const handIndex=hands.findIndex(hand=>hand.id===example.id)
   if(handIndex>=0)allSpots.push({handIndex,index:example.index,priority:4,title:streetName+' defense',
    tip:size===3?'Check your clean outs and backdoors, and account for future bets before continuing.':'Count credible bluffs and value hands, check blockers, and compare the range with your call price.'})
  }
 }
 const keys=new Set(),spots=[]
 for(const spot of allSpots.sort((a,b)=>b.priority-a.priority||Math.abs(hands[b.handIndex].net)-Math.abs(hands[a.handIndex].net))){
  const key=spot.handIndex+'/'+spot.index
  if(keys.has(key))continue
  keys.add(key);spots.push(spot)
  if(spots.length===5)break
 }
 return {actions,patterns,spots}
}

// Rebuild the decision using the same legal action prefix and public board.
// Everything the player could not see is dealt from a fresh deck.
function buildRivalPractice(hand,index){
 if(!Array.isArray(hand.start)||!Array.isArray(hand.order)){
  if(hand.source==='Gambit')return practiceImportedGambit(hand,index)
  throw Error('This hand is missing the starting stacks or seat order needed for practice.')
 }
 const target=hand.events[index],size=hand.start.length
 if(target?.i!==0||target.a==='post'||!hand.order.includes(0))throw Error('No playable decision here.')
 const game=tournament(50,0,size)
 game.stacks=hand.start.slice()
 game.button=(hand.order[0]+size-1)%size
 game.types=Array.from({length:size},(_,seat)=>seat%5)
 game.variant=hand.variant==='omaha'?'omaha':'holdem'
 const ante=hand.events.some(event=>event.bba)?'bba':hand.events.some(event=>event.ante)?Math.round(hand.bb/10):0
 deal(game,hand.bb,ante)
 game.payoutSpot=hand.payoutSpot
 const known=new Set([...hand.hole,...target.b])
 const remaining=mix(deck().filter(card=>!known.has(card)))
 game.hole=hand.start.map((_,seat)=>seat===0?hand.hole.slice():remaining.splice(0,hand.hole.length))
 game.d=[...target.b,...remaining]
 for(const [i,event] of hand.events.slice(0,index).entries()){
  if(game.events[i]){
   if(event.a!=='post'||event.i!==game.events[i].i||event.x!==game.events[i].x)throw Error('The forced bets could not be reconstructed.')
   continue
  }
  if(game.done||game.actor!==event.i)throw Error('The action order could not be reconstructed.')
  act(game,event.a==='check'?'call':event.a,event.to)
 }
 if(game.done||game.actor!==0||game.board.join()!==target.b.join()||
  sum(game.paid)!==target.pot||options(game).cost!==target.cost)throw Error('The original decision could not be reconstructed.')
 return game
}
function runPracticeRival(game,briefs){
 for(let step=0;!game.done&&game.actor!==0;step++){
  if(step>=150)throw Error('Practice reached the action limit.')
  const size=game.board.length,brief=briefs[size]||[]
  const adaptation=[3,4,5].includes(size)?adaptiveStreetBet(game,brief,size):null
  const skill=adaptation?null:adaptiveSkillMove(game,briefs.skills)
  if(adaptation||skill)act(game,skill?.action||'raise',(adaptation||skill).target)
  else bot(game)
 }
}

// Recorded opening bet and immediate response with two players still in.
function recordedBetSpot(hand,index){
 const target=hand.events[index],bet=hand.events[index-1],size=target?.b?.length
 const seats=hand.order||hand.players?.map((_,seat)=>seat)
 if(!seats||!target||target.i!==0||target.timeout||!bet||bet.i===0||bet.timeout||
  ![3,4,5].includes(size)||bet.b.join()!==target.b.join()||
  !['bet','raise'].includes(bet.a)||bet.cost!==0||bet.x<=0||bet.pot<=0||
  bet.x!==target.cost||target.pot!==bet.pot+bet.x||!['fold','call','raise'].includes(target.a))return null
 const prior=hand.events.slice(0,index)
 const folded=new Set(prior.filter(event=>event.a==='fold').map(event=>event.i))
 const live=seats.filter(seat=>!folded.has(seat))
 if(live.length!==2||!live.includes(0)||!live.includes(bet.i))return null
 const thisStreet=prior.slice(0,-1).filter(event=>event.b.length===size)
 if(thisStreet.length&&(thisStreet.length!==1||thisStreet[0].i!==0||thisStreet[0].a!=='check'))return null
 return {target,bet,prior,seats,live,checked:thisStreet.length===1}
}
function practiceImportedGambit(hand,index){
 const spot=recordedBetSpot(hand,index)
 if(!spot||hand.players.length>9)throw Error('This Gambit spot needs a recorded heads-up postflop bet and matching call price.')
 const {target,bet,prior,seats,checked}=spot
 const paid=hand.players.map((_,seat)=>prior.reduce((sum,event)=>sum+(event.i===seat?event.x:0),0))
 if(paid.some((value,seat)=>!spot.live.includes(seat)&&value>Math.max(paid[0],paid[bet.i]))||sum(paid)!==target.pot||!Number.isSafeInteger(target.pot)||target.pot>10000000||
  paid.some(value=>!Number.isSafeInteger(value)||value<0))throw Error('The recorded pot could not be reconstructed.')
 const bigBlind=Number.isSafeInteger(hand.bb)&&hand.bb>0?hand.bb:1
 const behind=Math.max(target.cost*2,target.pot*2,bigBlind*20)
 const remaining=mix(deck().filter(card=>![...hand.hole,...target.b].includes(card)))
 const order=checked?[bet.i,0]:[0,bet.i]
 const size=hand.players.length
 const game=tournament(50,0,size)
 Object.assign(game,{order,actor:0,button:order[0],bb:bigBlind,high:bet.x,min:Math.max(bigBlind,bet.x),
  done:false,d:remaining,hole:hand.players.map((_,seat)=>seat===0?hand.hole.slice():remaining.splice(0,2)),
  stacks:hand.players.map((_,seat)=>spot.live.includes(seat)?behind:0),
  out:hand.players.map((_,seat)=>!spot.live.includes(seat)),paid,
  board:target.b.slice(),bet:hand.players.map((_,seat)=>seat===bet.i?bet.x:0),
  acted:hand.players.map((_,seat)=>seat===bet.i?bet.x:null),events:prior.map(event=>({...event})),
  practiceTableGroup:groupSize(seats.length),practiceAssumption:'Starting stacks were unavailable. This heads-up drill assumes '+behind+' chips behind for each player and keeps the recorded board, pot and call price.'})
 game.practiceStart=behind+paid[0]
 if(options(game).cost!==target.cost||seats.length<2)throw Error('The recorded call price could not be reconstructed.')
 return game
}
function gambitFoldGroups(hands,size){
 const groups=new Map(),seen=new Set()
 for(const hand of hands){
  if(hand.order||seen.has(hand.id))continue
  seen.add(hand.id)
  for(const [index,event] of hand.events.entries()){
   if(event.i!==0||event.b.length!==size)continue
   const spot=recordedBetSpot(hand,index)
   if(!spot)continue
   const ratio=spot.bet.x/spot.bet.pot
   const band=[[.25,.4],[.4,.6],[.6,.85],[.85,1.1]].find(([lo,hi])=>ratio>=lo&&ratio<hi)
   if(!band)break
   const key=[groupSize(spot.seats.length),spot.checked,band[0]].join('/')
   const group=groups.get(key)||{key,band,checked:spot.checked,tableGroup:groupSize(spot.seats.length),transcript:true,examples:[],threshold:band[1]/(1+band[1])}
   group.examples.push({id:hand.id,index,action:event.a,price:event.cost/(event.pot+event.cost)})
   groups.set(key,group)
   break
  }
 }
 return [...groups.values()]
}
function scoreFoldWindow(examples,group){
 const n=examples.length,folds=examples.filter(example=>example.action==='fold').length
 if(!n)return {n,folds,signal:false,excess:0}
 const p=folds/n,z2=1.96**2
 const lower=group.transcript?p-Math.sqrt(Math.log(20)/(2*n)):
  (p+z2/(2*n)-Math.sqrt(z2*(p*(1-p)/n+z2/(4*n*n))))/(1+z2/n)
 const excess=lower-group.threshold
 return {n,folds,signal:n>=(group.transcript?25:20)&&excess>0,excess}
}
function recentFoldEvidence(hands,source,size){
 const records=hands.filter(hand=>hand.source===source).slice(0,300)
 const groups=betFoldReview(records,source,size)
 if(source==='Gambit')groups.push(...gambitFoldGroups(records,size))
 return groups.map(group=>{
  const width=group.transcript?25:20
  const examples=group.examples.slice(0,width)
  return {...group,size,examples,current:scoreFoldWindow(examples,group),
   prior:scoreFoldWindow(group.examples.slice(width,2*width),group)}
 })
}
function recentRivalBrief(hands,source,size){
 return recentFoldEvidence(hands,source,size).filter(group=>group.current.signal).map(group=>({
  key:group.key,n:group.current.n,folds:group.current.folds,
  pressure:Math.max(.25,Math.min(1,group.current.excess/.20))
 }))
}
function gambitRivalBrief(hands,size){
 return recentRivalBrief(hands,'Gambit',size)
}
function personalizedPlan(hands,source,completed=[]){
 const fresh=(hand,index)=>!completed.includes(JSON.stringify([source,hand.id,index]))
 const eligible=new Map()
 for(const hand of hands){
  if((!hand.variant||hand.variant==='holdem')&&hand.source===source&&!eligible.has(hand.id))eligible.set(hand.id,hand)
 }
 const priorities=[]
 for(const group of [3,4,5].flatMap(size=>recentFoldEvidence(hands,source,size))){
  if(group.size!==4&&!group.current.signal&&!group.prior.signal)continue
  const next=group.size===4?group.examples.filter(e=>eligible.has(e.id)&&fresh(eligible.get(e.id),e.index)):[]
  const pool=next.length?next:group.examples
  const drill=pool.find(example=>example.action==='fold')||pool[0]
  const hand=eligible.get(drill?.id)
  if(!hand)continue
  const easing=!group.current.signal&&group.prior.signal
  const title=group.size===4?'Turn defense':group.size===3?'Review folds to flop bets':'Review folds to river bets'
  const correction=group.size===4?'Compare the price with your clean outs and showdown value. Plan which rivers you can call, raise or fold before continuing.':group.size===3
   ?'Pick a marginal hand with usable outs. Compare a fold with calling at this price after accounting for position and future bets.'
   :'Pick a marginal bluff catcher. Count credible bluffs and value hands at this price, then check how your cards block both.'
  priorities.push({kind:group.size===4?'turn':'fold',title,context:cohortLabel(group),hand,index:drill.index,current:group.current,prior:group.prior,easing,active:group.current.signal,
   correction,goal:'Use the same price and range checklist for your next five comparable decisions.',
   rank:group.current.signal?2+group.current.excess:0})
 }
 // First-in limps stay an observational review item. They do not drive bot bets.
 const openers=[...eligible.values()].filter(hand=>hand.order?.includes(0))
 const opportunities=[]
 for(const hand of openers){
  const index=hand.events.findIndex(event=>event.i===0&&event.a!=='post')
  const event=hand.events[index]
  if(!event||event.timeout||event.b.length||['BB','SB','BTN/SB'].includes(position(hand.order,0))||
   !hand.events.slice(0,index).every(move=>move.a==='post'||move.a==='fold'))continue
  opportunities.push({hand,index,limped:event.a==='call',position:position(hand.order,0),group:groupSize(hand.order.length)})
 }
 const cohorts=new Map()
 for(const spot of opportunities){
  const key=spot.group+'/'+spot.position
  if(!cohorts.has(key))cohorts.set(key,[])
  cohorts.get(key).push(spot)
 }
 for(const spots of cohorts.values()){
  const recent=spots.slice(0,12),old=spots.slice(12,24)
  const folds=recent.filter(spot=>spot.limped).length
  if(recent.length<6||folds<3)continue
  const drill=recent.find(spot=>spot.limped)
  priorities.push({kind:'limp',title:'Review first-in limps',context:drill.position+' · '+coachingTableLabel(drill.group),
   hand:drill.hand,index:drill.index,current:{n:recent.length,folds},prior:{n:old.length,folds:old.filter(spot=>spot.limped).length},
   correction:'Compare the recorded limp with a raise or fold using your position and stack depth.',
   goal:'Write a raise-or-fold plan before the next five unopened opportunities from this position.',rank:1+folds/recent.length})
 }
 const guidance={
  barrel:['Turn double barrel','turn checks','Did the turn favor your range or complete their draws? Compare betting for value or as a semi-bluff with checking for showdown.','Name worse hands that call, better hands that fold and the rivers where you would continue.'],
  value:['River value betting','checks with strong hands','Name two worse hands that could call. Compare a small value bet with a larger polarized size and plan your response to a raise.','Consider a check when worse hands rarely call or a trap has more value.'],
  bluff:['River bluff selection','high-card bets','Name a better hand that folds and a value hand you represent. Prefer blockers to calls and leave missed draws unblocked.','Compare giving up with a bluff. A high card can still have showdown value.'],
  threeBet:['Value 3-bet decisions','passive premium decisions','Compare a value 3-bet with the recorded call or fold. Check the opener, position, stack depth and payout pressure.','Review the case for raising before your next five similar premium-hand decisions.'],
  blind:['Big blind defense','big blind folds','Price the defense against this small late-position open. Compare suited hands that can realize equity with weaker holdings that still belong in your folding range.','Choose your call, 3-bet and fold candidates before looking at the result.'],
  sizing:['Small flop bet sizing','bets below one-third pot','Compare your small flop bet with checking or sizing up. Explain which worse hands call and how the board and position affect protection.','Name the job of your bet before picking the size in five comparable spots.']
 }
 const skills=decisionSkillGroups(hands,source)
 for(const group of skills){
  const active=skillSignal(group,group.current),earlier=skillSignal(group,group.prior)
  const minimum=group.kind==='threeBet'?4:6
  if(['riverBet','pressure'].includes(group.kind))continue
  if(!active&&!earlier&&group.current.n<minimum&&!['value','bluff','barrel'].includes(group.kind))continue
  const [title,countLabel,correction,goal]=guidance[group.kind]
  const latest=group.examples.slice(0,group.current.n)
  const drill=(['value','bluff','barrel'].includes(group.kind)&&latest.find(e=>fresh(e.hand,e.index)))||(active?latest.find(example=>example.flag):latest.find(example=>!example.flag))||latest[0]
  priorities.push({kind:group.kind,key:group.key,title,countLabel,context:group.context,hand:drill.hand,index:drill.index,
   current:group.current,prior:group.prior,easing:!active&&earlier,active,correction,goal,
   rank:active?2+group.current.folds/group.current.n:earlier?.5:0})
 }
 for(const stage of ['bubble','final']){
  const spots=[...eligible.values()].filter(h=>h.payoutSpot?.stage===stage).map(payoutDecision).filter(Boolean)
  if(!spots.length)continue
  const {hand,index,stacks,villain,refund}=spots.slice(0,10).find(e=>fresh(e.hand,e.index))||spots[0],event=hand.events[index]
  const {prizes,away}=hand.payoutSpot
  const label=stage==='bubble'?'Money bubble':'Final table'
  const count=rows=>({n:rows.length,folds:rows.filter(r=>r.hand.events[r.index].a==='call').length})
  priorities.push({kind:stage,title:label+' ICM',countLabel:'all-in calls',hand,index,rank:1,
   current:count(spots.slice(0,10)),prior:count(spots.slice(10,20)),
   context:(hand.order.length+away.length)+' left · '+prizes.length+' paid · '+event.stack+' chips behind',
   goal:'Estimate the win probability needed to call. Consider the shortest stacks and the next payout jump.',
   correction:'Compare the value of folding with the payouts you expect after winning or busting.',
   field:stacks,villain,refund, ...payoutLesson(stacks,villain,event,prizes,refund)})
 }
 const focus=skillBrief(skills)
 for(const item of priorities){
  const signal=focus.find(s=>s.kind==='pressure'&&item.kind===s.key||
   s.kind==='riverBet'&&['value','bluff'].includes(item.kind)&&s.key===item.key)
  if(signal)item.rivalNote=signal.kind==='pressure'?'The rival may shove more often from the small blind after repeated short-stack folds at this stage.':'The rival may call modest river bets more often after frequent bets in this position.'
 }
 const ranked=priorities.sort((a,b)=>b.rank-a.rank)
 // Keep each expanded skill visible even when several fold cohorts rank higher.
 const selected=[...new Set([...ranked.slice(0,3),...['threeBet','blind','sizing','value','bluff','bubble','final','turn','barrel']
  .map(kind=>ranked.find(item=>item.kind===kind)).filter(Boolean)])]
 return selected.sort((a,b)=>b.rank-a.rank)
}
function coachingTableLabel(size){
 return ({2:'heads-up',3:'3 players',4:'4–6 players',7:'7+ players'})[size]||size+' players'
}
function cohortLabel(group){
 return coachingTableLabel(group.tableGroup)+' · '+Math.round(group.band[0]*100)+'% to under '+Math.round(group.band[1]*100)+'% pot · '+(group.checked?'after checking':'facing first bet')
}

function coachingTrends(hands){
 const buckets=new Map(),seen=new Set()
 function add(key,label,mistake){
  if(!buckets.has(key))buckets.set(key,{label,answers:[]})
  buckets.get(key).answers.push(Number(mistake))
 }
 for(const hand of hands){
  if(hand.variant&&hand.variant!=='holdem'||seen.has(hand.id))continue
  seen.add(hand.id)
  const first=hand.events.findIndex(event=>event.i===0&&event.a!=='post')
  const opening=hand.events[first]
  if(opening&&!opening.timeout&&!opening.b.length&&hand.order?.includes(0)&&
   !['BB','SB','BTN/SB'].includes(position(hand.order,0))&&hand.events.slice(0,first).every(event=>['post','fold'].includes(event.a))){
   add('limp/'+groupSize(hand.order.length),'First-in limps · '+coachingTableLabel(groupSize(hand.order.length)),opening.a==='call')
  }
  for(const [index,event] of hand.events.entries()){
   const size=event.b.length
   if(event.i!==0||![3,4,5].includes(size))continue
   const spot=recordedBetSpot(hand,index)
   if(!spot)continue
   const ratio=spot.bet.x/spot.bet.pot
   const band=ratio>=.25&&ratio<.6?'25–59% pot':ratio>=.6&&ratio<=1.1?'60–110% pot':null
   if(!band)continue
   const seats=groupSize(spot.seats.length),streetName=size===3?'Flop':size===4?'Turn':'River'
   add([size,spot.checked,band,seats].join('/'),streetName+' folds · '+band+' · '+(spot.checked?'after checking':'facing first bet')+' · '+coachingTableLabel(seats),event.a==='fold')
  }
 }
 return [...buckets.values()].map(({label,answers})=>{
  const window=Math.min(8,Math.floor(answers.length/2))
  return {label,n:answers.length,window,recent:sum(answers.slice(0,window)),prior:sum(answers.slice(window,2*window))}
 }).sort((a,b)=>b.n-a.n).slice(0,6)
}

const reviewText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
// Compare the same unseen deals across actions. Only public information
// before the decision enters this estimate. Shown cards are audited separately.
const decisionCache=new WeakMap()
function reviewCards(hand,event){
 const cards=hand.beforeDiscard
 if(hand.variant==='crazy'&&event.b.length<4&&Array.isArray(cards)&&cards.length===3&&
    new Set(cards).size===3&&cards.every(c=>typeof c==='string'&&/^[2-9TJQKA][cdhs]$/.test(c))&&
    hand.hole.every(c=>cards.includes(c)))return cards
 return hand.hole
}
// Outcomes are scored in chips without a ladder. With a public payout
// snapshot, compare expected prizes to folding, expressed in chip equivalents
// at the field's average prize per chip. Keep raw chip EV alongside it.
const historyReads=new WeakMap()
function readSignature(h){return JSON.stringify(historyReads.get(h))}
const readKeys=['width','post','fold','open','threeBet','probe','blindFold','coldFold','probeFold',
 ...['','multi/'].flatMap(p=>[3,4,5].flatMap(s=>['small','large'].map(z=>p+s+z)))]
function cleanReads(rows){
 return rows.map(r=>Object.fromEntries(readKeys.filter(k=>Number.isFinite(r?.[k])&&Math.abs(r[k])<=1).map(k=>[k,r[k]])))
}
// Recover pre-deal observations for old archives. Never carry a profile
// across a missing hand, a replacement seat or an ambiguous player name.
function rebuildPressureHistory(hands){
 const events=new Map()
 for(const h of hands){
  if(!h.tournament||!Number.isInteger(h.num)||!Array.isArray(h.players)||!Array.isArray(h.order)||
     !Array.isArray(h.start)||!Array.isArray(h.awards)||!Array.isArray(h.events)||h.variant&&h.variant!=='holdem')continue
  const key=h.source+'/'+h.tournament
  if(!events.has(key))events.set(key,[])
  events.get(key).push(h)
 }
 for(const group of events.values()){
  let previous=new Map(),num
  for(const h of group.sort((a,b)=>a.num-b.num)){
   const next=new Map(),stats=[],names=h.players
   if(h.num!==num+1)previous.clear()
   num=h.num
   if(h.events.some(e=>!e||!Array.isArray(e.b)||!h.order.includes(e.i))){previous.clear();continue}
   const g={...h,variant:'holdem',done:true,rivalStats:stats}
   const saved=Array.isArray(h.dealReads)?cleanReads(h.dealReads):[]
   const rows=h.start.map((stack,i)=>{
    const name=names[i],last=previous.get(name)
    if(last&&stack&&stack===last.stack&&names.indexOf(name)===names.lastIndexOf(name))stats[i]=last.profile
    return {...pressureReads(g,i),...saved[i]}
   })
   const inferred=rows.some((r,i)=>i&&Object.keys(r).some(k=>!(k in (saved[i]||{}))))
   if((inferred?JSON.stringify(rows):undefined)!==readSignature(h)){
    if(inferred)historyReads.set(h,rows)
    else historyReads.delete(h)
    decisionCache.delete(h);reviewJobs.delete(h)
   }
   observePressure(g)
   const end=h.start.map((stack,i)=>stack+h.awards[i])
   for(const e of h.events)end[e.i]-=e.x
   for(const i of h.order)if(names[i]&&end[i]>0&&names.indexOf(names[i])===names.lastIndexOf(names[i]))
    next.set(names[i],{stack:end[i],profile:stats[i]})
   previous=next
  }
 }
}
// Fill missing tournament context locally. Keep recorded snapshots untouched.
function tournamentModel(hand){
 if(hand.payoutSpot||hand.equityField||!(hand.tournament||hand.fieldAtDeal||hand.source==='Friends')||
    !hand.order?.length||!hand.start||hand.variant&&hand.variant!=='holdem')return hand
 const n=hand.order.length,f=hand.fieldAtDeal||{},left=f.left??n,entries=f.entries??left
 if(!Number.isInteger(left)||left<n||!Number.isInteger(entries)||entries<left||entries>90)return hand
 const paid=f.paid|| (entries>9?Math.max(4,Math.ceil(.15*entries)):Math.min(3,entries-1))
 if(!Number.isInteger(paid)||paid<1||paid>15||paid>entries)return hand
 const weights=paid===3?[50,30,20]:paid===2?[70,30]:Array.from({length:paid},(_,i)=>1/(i+1)**.88)
 const prizes=weights.map(w=>Math.floor(10000*entries*w/sum(weights)))
 prizes[0]+=10000*entries-sum(prizes)
 const away=Array(left-n).fill(Math.max(1,Math.round(sum(hand.start)/n)))
 return {...hand,equityField:{prizes,away},standard:true}
}
// Gauss–Legendre nodes on [0,1], with cubic spacing for short stacks.
// Include the change-of-variable derivative in the integration weights.
const icmNodes=Array.from({length:32},(_,k)=>{
 let z=Math.cos(Math.PI*(k+.75)/32.5),d
 for(let step=0;step<8;step++){
  let prev=0,y=1
  for(let n=1;n<=32;n++)[prev,y]=[y,((2*n-1)*z*y-(n-1)*prev)/n]
  d=32*(prev-z*y)/(1-z*z)
  z-=y/d
 }
 const u=(1+z)/2
 return {log:Math.log1p(-(u**3)),weight:3*u*u/((1-z*z)*d*d)}
})
function reviewUtility(game,hand){
 const p=hand.payoutSpot||hand.equityField
 if(!p||!Array.isArray(p.prizes)||p.prizes.length<1||p.prizes.length>15||
  !Array.isArray(p.away)||!p.away.every(x=>Number.isSafeInteger(x)&&x>0)||
  !p.prizes.every((x,i)=>Number.isSafeInteger(x)&&x>0&&(!i||x<=p.prizes[i-1]))||
  hand.order.length+p.away.length>90||hand.fieldAtDeal&&hand.fieldAtDeal.left!==hand.order.length+p.away.length)return null
 if(!Array.isArray(hand.start)||!hand.start.every(x=>Number.isSafeInteger(x)&&x>=0)||
  !hand.order.includes(0)||hand.order.some(i=>!hand.start[i]))return null
 const pool=sum(p.prizes),chips=sum(hand.start)+sum(p.away)
 if(!Number.isSafeInteger(pool)||!Number.isSafeInteger(chips)||chips<=0)return null
 const memo=new Map(),cash=new Map(),tickets=p.prizes.map(()=>1),scale=chips/pool
 const atDeal={actor:0,order:hand.order,stacks:hand.start,paid:hand.start.map(()=>0),contest:p}
 function at(stacks){
  const field=stacks.concat(p.away)
  const key=field.join()
  if(memo.has(key))return memo.get(key)
  // Exact ICM for small fields. For larger fields integrate the hero's
  // finish distribution via independent exponential arrival times.
  const [hero,...others]=field
  let value=0,itm=0
  // Multiple busts on one deal pay in starting-stack order, splitting ties.
  if(!hero){
   value=finishValue(atDeal,stacks)
   itm=Number(value>0)
  }else if(hand.order.length+p.away.length<=8){
   value=prizeEquity(field,p.prizes)
   itm=prizeEquity(field,tickets)
  }
  else{
   const dist=new Float64Array(p.prizes.length)
   for(let k=0;k<32;k++){
    dist.fill(0);dist[0]=1
    // Cluster nodes near first place for short stacks in large fields.
    const time=icmNodes[k].log/hero
    for(const x of others)if(x){
     const behind=Math.exp(time*x)
     for(let j=dist.length-1;j>0;j--)dist[j]=dist[j]*behind+dist[j-1]*(1-behind)
     dist[0]*=behind
    }
    for(let j=0;j<dist.length;j++){
     const mass=dist[j]*icmNodes[k].weight
     value+=mass*p.prizes[j];itm+=mass
    }
   }
  }
  cash.set(key,Math.min(1,itm))
  memo.set(key,value)
  return value
 }
 return {at,cash:stacks=>cash.get(stacks.concat(p.away).join()),scale,pool,remaining:hand.order.length+p.away.length}
}

// Bounded Hold'em policy rollout. Each player sees only their sampled
// cards, the board so far, public prices and prior reads. Reuse the same
// cards and policy draws across choices for a paired comparison.
// Training only. Build each seat's distribution from its public actions before
// this decision. Likelihoods are heuristics, not observed hand frequencies.
function reviewRange(game,seat,hole){
 const board=game.board
 const steps=rangeSteps(game,seat)
 const pool=deck().filter(c=>!hole.includes(c)&&!board.includes(c))
 const hero=board.length?score(hole.concat(board)):0
 const pairs=[],cdf=[],groups=new Map(),strengths=[]
 const publicRank=board.length===5?score(board):null
 let mass=0,tiedBoard=0,showdown=0
 for(let i=1;i<pool.length;i++)for(let j=0;j<i;j++){
  const pair=[pool[i],pool[j]]
  const weight=rangeWeight(pair,steps)
  pairs.push(pair)
  cdf.push(mass+=weight)
  const [a,b]=pair,cls=a[0]+b[0]+(a[0]===b[0]?'':a[1]===b[1]?'s':'o')
  const value=board.length?score(pair.concat(board)):0
  if(value===publicRank)tiedBoard+=weight
  if(board.length)strengths.push({index:pairs.length-1,value:value/15**5+drawQuality(pair,board)*.65,weight})
  const diff=Math.sign(value-hero)
  if(board.length===5)showdown+=weight*(diff<0?1:diff===0?.5:0)
  const bucket=!board.length?'Likely hands':diff>0?'Beats you':diff<0?'You beat':'Tied'
  const key=bucket+cls
  let group=groups.get(key)
  if(!group)groups.set(key,group={bucket,cls,mass:0,peak:0})
  group.mass+=weight
  if(weight>group.peak){group.peak=weight;group.pair=pair}
 }
 const examples=[]
 for(const group of [...groups.values()].sort((a,b)=>b.mass-a.mass)){
  let row=examples.find(r=>r.bucket===group.bucket)
  if(!row)examples.push(row={bucket:group.bucket,share:0,hands:[]})
  row.share+=group.mass/mass
  if(row.hands.length<2)row.hands.push(board.length?group.pair.join(' '):group.cls)
 }
 const summary={seat,position:position(game.order,seat),actions:rangeActions(steps),examples:steps.length||board.length?examples:[]}
 // Give tied hands the same percentile. Comparing within this seat's
 // range lets strong kickers defend boards where everyone has a pair.
 const percentiles=new Map()
 strengths.sort((a,b)=>a.value-b.value)
 let lower=0
 for(let i=0;i<strengths.length;){
  let j=i,weight=0
  while(j<strengths.length&&strengths[j].value===strengths[i].value)weight+=strengths[j++].weight
  const percentile=(lower+weight/2)/mass
  while(i<j)percentiles.set(pairs[strengths[i++].index],percentile)
  lower+=weight
 }
 return {summary,pairs,cdf,mass,percentiles,boardShare:tiedBoard/mass,riverShare:showdown/mass}
}
function reviewDeals(game,hole,seats,trials,random,onDeal){
 const ranges=seats.map(i=>reviewRange(game,i,hole))
 const pool=deck().filter(c=>!hole.includes(c)&&!game.board.includes(c))
 const hero=game.board.length===5&&score(hole.concat(game.board))
 let equity=0
 for(let t=0;t<trials;t++){
  const used=new Set(),hands=[]
  // Rotate first draw to avoid always giving the same seat priority.
  for(let j=0;j<seats.length;j++){
   const k=(t+j)%seats.length
   const pair=hands[k]=sampleReviewPair(ranges[k],used,random)
   used.add(pair[0]);used.add(pair[1])
  }
  const board=game.board.slice()
  let left=pool.length
  while(board.length<5){
   const k=Math.floor(random()*left),card=pool[k]
   pool[k]=pool[--left];pool[left]=card
   if(!used.has(card))board.push(card)
  }
  const mine=hero||score(hole.concat(board)),others=hands.map(pair=>score(pair.concat(board)))
  if(mine>=Math.max(...others))equity+=1/(1+others.filter(x=>x===mine).length)
  onDeal(hands,mine,others,board,ranges)
 }
 const last=game.events.findLast(e=>seats.includes(e.i)&&['bet','raise','call'].includes(e.a))
 const summaries=ranges.map(r=>r.summary).sort((a,b)=>Number(b.seat===last?.i)-Number(a.seat===last?.i))
 // Every legal heads-up river result is already known. Keep sampled
 // action responses for EV, but report the exact weighted showdown share.
 return {equity:hero&&seats.length===1?ranges[0].riverShare:equity/trials,ranges:summaries}
}

function rolloutEV(game,hand,hole,seats,moves,trials,random){
 const icm=reviewUtility(game,hand),start=game.board.length
 // Suit permutations of the same preflop class must get identical samples.
 if(!start){
  const [hi,lo]=hole.slice().sort((a,b)=>ranks.indexOf(b[0])-ranks.indexOf(a[0]))
  hole=[hi[0]+'c',lo[0]+(hi[1]===lo[1]?'c':'d')]
 }
 const pre=preflopLine(game),first=pre.raises[0]
 const opening=first?priorRange(game,first.i,first):0
 const behind=seats.filter(i=>game.acted[i]===null&&game.stacks[i]).length
 const effective=Math.min(game.stacks[0]+game.bet[0],Math.max(...seats.map(i=>game.stacks[i]+game.bet[i])))
 const previous=game.events.filter(e=>e.a==='raise'&&e.b.length===start).length
 const actions=moves.map(m=>({...m,returns:new Float64Array(trials),folds:0,reraises:0,later:0,chips:0,itm:0,continued:0}))
 const holes=game.hole.slice(),scores=game.stacks.map(()=>0)
 const rolls=new Float64Array(game.stacks.length*8),signals=[]
 const g={...game,hole:holes,[rolloutScores]:scores}
 holes[0]=hole
 const study=start>=3&&seats.length<=2&&!icm&&(!hand.variant||hand.variant==='holdem')
 const response=study&&streetReference(game,0,seats.find(j=>game.bet[j]===game.high),sum(game.paid),options(game).cost,hole,shownBand(hole,game.board),drawQuality(hole,game.board))
 let trial=0,calibrated=false
 const field=reviewDeals(game,hole,seats,trials,random,(pairs,mine,others,board,ranges)=>{
  scores[0]=mine
  seats.forEach((seat,k)=>{holes[seat]=pairs[k];scores[seat]=others[k]})
  signals.length=0
  for(let k=0;k<rolls.length;k++)rolls[k]=random()
  let reference
  function simulate(move){
   // The event log stays read-only. Reset every mutable betting field.
   g.actor=game.actor;g.high=game.high;g.min=game.min;g.done=false;g.finished=false
   g.d=board.slice(start);g.board=game.board.slice()
   g.paid=game.paid.slice();g.out=game.out.slice();g.acted=game.acted.slice()
   g.bet=game.bet.slice();g.stacks=game.stacks.slice()
   let street=start,raises=previous+Number(!!move.aggressive),extra=0
   let callers=move.aggressive?0:pre.callers+Number(!move.fold&&move.x>0)
   let opposed=false,reraised=false,later=false
   act(g,move.fold?'fold':move.aggressive?'raise':'call',game.bet[0]+move.x)
   while(!g.done){
    if(g.out[0]&&!icm)break
    if(street!==g.board.length){street=g.board.length;raises=0;extra=0}
    const i=g.actor,h=holes[i],{cost,min,max,raise}=options(g)
    const pot=sum(g.paid),price=cost/(pot+cost),pos=g.order.indexOf(i)
    let liveCount=0,behind=0,largest=0
    for(const j of g.order)if(j!==i&&!g.out[j]){
     liveCount++
     if(g.acted[j]===null&&g.stacks[j])behind++
     largest=Math.max(largest,g.stacks[j]+g.bet[j])
    }
    const eff=Math.min(max,largest)
    const key=i*8+(!street?0:(street-2)*2)
    const draw=rolls[key+Number(cost>0)]
    const read=game.dealReads?.[i]
    let attack=false,continueHand=true,target
    if(!street){
     const rank=signals[key]??=ringRank(h)
     const width=opening||openWidth(g,i)
     const bb=pos===2||g.order.length===2&&pos===1
     const invested=g.bet[i]>g.bb
     const short=eff<=18*g.bb
     const blocker=h.some(c=>c[0]==='A')&&h[0][1]===h[1][1]
     const risk=Math.max(0,behind-1)*.012
     // Short openers defend wider when a three-bet leaves little behind.
     const cap=raises===0?openWidth(g,i):raises===1?
      (bb?.49:pos===0?.21:.165)+.35*(width-.24)-risk:
      raises===2?(invested?(short?.125:.095)+width*.24:.052):invested?.041:.023
     const sizeFactor=Math.max(.42,Math.min(1.5,Math.pow(.30/Math.max(.06,price),raises===2?.88:1.45)))
     const fold=raises===1&&g.high<=3*g.bb&&g.order.length>2?(bb?read?.blindFold:read?.coldFold):g.order.length===2&&raises===1?read?.fold*.4:0
     const crowd=1+.13*callers+.045*Math.max(0,behind-2)*Number(raises>=2)
     const range=Math.min(1,Math.max(.02,cap*sizeFactor/crowd-(fold||0)))
     continueHand=rank<range*(.86+.28*draw)
     const value=raises===0?openWidth(g,i):raises===1?.038+width*.09:raises===2?(invested?.044:.021):.012
     attack=rank<value*(short?1.45:1)/crowd||blocker&&raises>0&&raises<3&&draw<.12/crowd
     target=raises===0?g.bb*2.35:g.high*(raises===1?(pos===0?3:3.6):2.35)
     if(target>eff*.42)target=eff
    }else{
     if(!signals[key]){
      const info=handContribution(h,g.board)
      signals[key]={...info,drawValue:drawQuality(h,g.board),locked:boardLocked(g.board)}
     }
     const {band,made,drawValue,locked,playsBoard}=signals[key]
     const penalty=(liveCount-1)*.075
     const strength=(band<0?.13:band===0?.38:made>=2?.88:.61)+drawValue*.2-penalty
     const width=read?.post||0
     const bucket=(liveCount>1?'multi/':'')+street+(cost<=Math.max(0,pot-cost)*.5?'small':'large')
     const fold=raises===1&&cost?(read?.[bucket]??(!bucket.startsWith('multi')&&bucket.endsWith('small')?read?.probeFold:0)??0):0
     continueHand=strength+.23*(draw-.5)>price+.045+(raises>1?.18:0)+fold*.55
     if(study&&cost&&raises===1&&i!==0&&liveCount===seats.length&&!fold&&!width){
      const ref=streetReference(g,i,0,pot,cost,h,band,drawValue)
      if(ref){
       calibrated=true
       const threshold=(price+.045-strength)/.23+.5
       continueHand=draw>.75*Math.max(0,Math.min(1,threshold))+.25*ref.fold/100
      }
     }
     // Against a first bet, also defend the strongest part of the
     // action-weighted range. Use a softer threshold in multiway pots.
     if(street===start&&i!==0&&cost&&raises===1&&move.aggressive){
      const percentile=ranges[seats.indexOf(i)].percentiles.get(h)
      const cutoff=(cost/pot)**(1/liveCount)
      if(percentile>cutoff+fold+.12*(.5-draw))continueHand=true
     }
     const bluff=(.11+.18*drawValue+width*.08)/liveCount
     attack=cost?band===1&&made>=2&&draw<.55||drawValue>=1&&draw<.12:
      strength>.5&&draw<.65+width*.1||band<0&&draw<bluff
     // A board-only hand cannot raise for value. On a forced chop,
     // calling never loses chips against a live bet, even a shove.
     if(playsBoard){
      attack=false
      if(locked)continueHand=true
      else if(street===start&&i!==0&&cost){
       const split=ranges[seats.indexOf(i)].boardShare
       if(price<split**liveCount/(1+liveCount))continueHand=true
      }
     }
     target=g.high+(pot+cost)*(street===5?.72:.55)
    }
    // One additional raise on the current street, bet + raise later.
    const bet=attack&&raise&&extra<(street===start?1:2)
    const action=bet?'raise':cost&&!continueHand?'fold':'call'
    if(!street)callers=bet?0:callers+Number(action==='call'&&cost>0)
    if(street===start&&i!==0&&action!=='fold')opposed=true
    if(bet){
     if(street===start)reraised=true
     else later=true
     raises++;extra++
    }
    act(g,action,bet?Math.min(max,Math.max(min,Math.round(target))):undefined)
   }
   const chips=g.stacks[0]-game.stacks[0]
   if(icm&&move===actions[0])reference=icm.at(g.stacks)
   const value=icm?(icm.at(g.stacks)-reference)*icm.scale:chips
   if(icm)move.itm+=icm.cash(g.stacks)
   move.returns[trial]=value
   move.chips+=chips
   if(!opposed&&move.aggressive)move.folds++
   else move.continued+=value
   move.reraises+=Number(reraised)
   move.later+=Number(later)
  }
  for(const m of actions)if(!m.fold||icm)simulate(m)
  trial++
 })
 for(let i=0;i<moves.length;i++){
  const a=actions[i]
  Object.assign(moves[i],{itm:icm?a.itm/trials:null,ev:sum(a.returns)/trials,chipEV:a.chips/trials,returns:a.returns,
   foldRate:a.folds/trials,raiseRate:a.reraises/trials,futureRate:a.later/trials,
   calledEV:a.folds===trials?null:a.continued/(trials-a.folds)})
 }
 return {ranges:field.ranges,calibrated,response,behind,effective,opener:first?.i,equity:field.equity,icm:icm?.remaining,scale:icm?.scale,pool:icm?.pool}
}

// Anchor the call and the 3x raise to the offline chip-EV tree. Preserve
// River's incremental price effect for nearby sizes. Never mix payout
// utility, all-ins or a materially different recorded size with chip EV.
function benchmarkPreflop(game,hand,hole,moves,field){
 if(hand.variant&&hand.variant!=='holdem'||!moves.some(m=>m.aggressive))return
 const ref=preflopReference(game,hole,field.icm?(hand.payoutSpot||hand.equityField):null)
 if(!ref)return
 const multiple=m=>(m.x+game.bet[0])/game.high
 const raises=moves.filter(m=>m.aggressive)
 const base=raises.find(m=>Math.abs(multiple(m)-3)<.001)
 if(!!field.icm!==ref.icm||!base||raises.some(m=>multiple(m)<2.5||multiple(m)>4||m.x>=game.stacks[0])){
  ref.weight=0
  return ref
 }
 const shift=(ref.raise*game.bb-base.ev)*ref.weight
 for(const m of moves){
  if(m.fold)continue
  m.ev+=m.aggressive?shift:(ref.call*game.bb-m.ev)*ref.weight
 }
 return ref
}
function blendLine(ref,game,moves){
 const matched=moves.find(m=>m.aggressive&&m.x+game.bet[0]===ref.target)
 if(ref.raise!==null&&!matched)ref.raise=null
 if(ref.raise===null&&ref.call===null)return
 const shift=matched?(ref.raise*game.bb-matched.ev)*ref.weight:0
 for(const move of moves){
  if(move.fold)continue
  const value=move.aggressive?(move===matched?ref.raise:null):ref.call
  if(value!==null)move.ev+=ref.weight*(value*game.bb-move.ev)
  else if(move.aggressive&&matched&&!ref.jam&&move.x<game.stacks[0]){
   const ratio=(move.x+game.bet[0])/ref.target
   if(ratio>=.8&&ratio<=1.3){move.ev+=shift;ref.nearby=true}
  }
 }
 ref.targetBB=ref.target/game.bb
 return ref
}
function benchmarkReason(ref){
 const bb=x=>(x>0?'+':'')+x.toFixed(2)
 if(ref.line){
  const action=ref.line.length?ref.line.join(' → ')+' → '+ref.to:ref.to+' first in'
  const options=['fold 0']
  if(ref.call!==null)options.push('call '+bb(ref.call))
  if(ref.raise!==null)options.push((ref.jam?'jam':'raise to '+Number(ref.targetBB.toFixed(2))+' BB')+' '+bb(ref.raise))
  return 'GTOpen offline · '+ref.n+' seats · '+ref.depth+' BB · '+(ref.icm?'ICM '+ref.payout.join('/')+' in BB equivalents':'chip EV')+
   '. '+action+'. '+options.join(', ')+' BB. River weights these actions at '+Math.round(ref.weight*100)+'%. '+(ref.nearby?'Nearby raises keep simulated size differences. ':'')+'Missing actions use simulation.'+
   (ref.n>=8?' This model restricts early cold calls and caps reraises.':'')
 }
 const best=Math.max(0,ref.call,ref.raise)
 const alternative=Math.max(0,ref.call)
 const takeaway=ref.raise<alternative-.1?
  (ref.call>0?'Calling':'Folding')+' beats the 3-bet by '+(alternative-ref.raise).toFixed(2)+' BB.':
  ref.raise>alternative+.1?'The 3-bet earns '+(best-alternative).toFixed(2)+' BB more than the best passive line.':
  'The 3-bet is close to the best passive line.'
 return 'GTOpen offline · '+(ref.exact?'matching':'nearby')+' '+ref.n+'-handed '+(ref.icm?'ICM (50/30/20, BB equivalent)':'chip EV')+' model · '+ref.depth+' BB, '+
  (ref.bba?'big blind ante':'no ante')+'. '+ref.from+' opens '+ref.open+' BB, '+ref.to+' responds. Fold 0 BB, call '+
  bb(ref.call)+' BB, 3-bet to '+Number((3*ref.open).toFixed(2))+' BB '+bb(ref.raise)+' BB. '+takeaway+
  (ref.weight?' River weights this reference at '+Math.round(ref.weight*100)+'% for calls and the 3× raise, then simulates size differences.':' Comparison only. River grades this spot separately.')
}

// Spread uses the simulated distribution, independent of benchmark shifts
// to its mean. Under ICM these are payout-equivalent returns.
function rankReturns(moves){
 for(const m of moves){
  const mean=sum(m.returns)/m.returns.length
  let square=0
  for(const x of m.returns)square+=(x-mean)**2
  m.spread=Math.sqrt(square/m.returns.length)
 }
 // Maximize expected payouts when modeled, otherwise chip EV. The spread
 // is descriptive unless expected returns are equal.
 moves.sort((a,b)=>b.ev-a.ev||(b.itm||0)-(a.itm||0)||a.spread-b.spread||a.x-b.x)
}
function acceptsMove(model,move){
 return move===model.best||!!move?.near
}
function pairedError(a,b){
 let total=0,square=0
 const n=a.returns.length
 for(let i=0;i<n;i++){
  const d=a.returns[i]-b.returns[i]
  total+=d;square+=d*d
 }
 const se=Math.sqrt(Math.max(0,square-total*total/n)/(n*(n-1)))
 return se
}
function stackPreference(moves,stack,bb,icm,budget=stackTieBudget){
 const top=moves[0]
 return moves.filter(m=>m.near&&m.x<top.x&&m.spread<top.spread&&m.ev>0&&
  top.ev-m.ev<=budget(stack,bb,top.x-m.x,top.ev,icm)&&
  top.ev-m.ev<=pairedError(top,m))
  .sort((a,b)=>a.spread-b.spread||b.ev-a.ev)[0]||top
}
// Points use the loss as a share of one average prize contribution.
// A 5% loss earns 50 points. Unresolved differences get full credit.
function payoutLoss(model,move){
 return model.icm&&move&&!model.conflict?Math.max(0,model.best.ev-move.ev)*model.entries/(model.scale*model.pool):0
}
function decisionCredit(model,move=model.chosen){
 if(model.conflict||acceptsMove(model,move))return 1
 if(!model.icm)return 0
 return Math.max(0,1-10*payoutLoss(model,move))
}
function payoutFeedback(model,move){
 if(!model.icm||!move||model.conflict)return ''
 const gap=payoutLoss(model,move)
 const safer=model.moves.filter(m=>acceptsMove(model,m)).sort((a,b)=>b.itm-a.itm)[0]
 return Math.round(100*decisionCredit(model,move))+' / 100 points · ITM chance '+evPercent(move.itm)+(move===model.best?'':' vs '+evPercent(model.best.itm)+' for '+model.best.label)+'. '+
  (gap?'Estimated gap over 100 similar decisions · '+evNumber(100*gap)+' entries before fees. '+(move.near?'Within uncertainty, full credit. ':''):'')+
  (safer.itm>model.best.itm+.001?'If cashing matters more, '+safer.label+' reaches the money '+evPercent(safer.itm)+' of the time for an estimated '+evNumber(100*payoutLoss(model,safer))+'% of one entry in EV forgone. ':'')+
  (model.standard?'Assumed payouts · '+model.ladder.prizes.map(x=>evNumber(100*x/model.pool)).join('/')+'%'+(model.ladder.away.length?' with average stacks elsewhere':'')+'.':'')
}
function decisionEV(hand,index){
 const event=hand.events[index]
 if(!event||event.i!==0||event.timeout||event.a==='post')return null
 const hole=reviewCards(hand,event),multi=hand.variant==='omaha'||hand.variant==='crazy'
 const count=hand.variant==='omaha'?4:hand.variant==='crazy'&&event.b.length<4?3:2
 if(hole?.length!==count||hand.variant&&!['holdem','omaha','crazy','pineapple'].includes(hand.variant))return null
 const cached=decisionCache.get(hand)
 if(cached?.has(index))return cached.get(index)
 const original=hand
 hand=tournamentModel(hand)
 let game
 try{game=buildRivalPractice(hand,index)}catch{return null}
 const {cost,raise,min,max}=options(game),pot=sum(game.paid)
 const seats=game.order.filter(i=>i&&!game.out[i])
 if(!seats.length||!pot)return null
 const observations=historyReads.get(original)||hand.dealReads
 if(Array.isArray(observations)&&observations.length===game.stacks.length)game.dealReads=cleanReads(observations)
 const line=(!hand.variant||hand.variant==='holdem')&&lineReference(game,hole,hand.payoutSpot||hand.equityField)
 const moves=[]
 if(cost)moves.push({label:'Fold',x:0,fold:true})
 moves.push({label:cost?'Call '+cost:'Check',x:cost})
 if(raise){
  const targets=new Set(!multi&&!game.board.length&&game.high>game.bb?[3,3.7].map(f=>Math.min(max,Math.max(min,Math.round(game.high*f)))):[.4,.85].map(f=>Math.min(max,Math.max(min,game.high+Math.round((pot+cost)*f)))))
  if(line?.target>=min&&line.target<=max)targets.add(line.target)
  if(event.a==='raise'||event.a==='bet')targets.add(event.to??event.x+game.bet[0])
  for(const target of targets){
   if(!Number.isInteger(target)||target<min||target>max)return null
   moves.push({label:(game.high?'Raise to ':'Bet ')+target,x:target-game.bet[0],aggressive:true})
  }
 }
 const chosen=moves.find(m=>event.a==='fold'?m.fold:!m.fold&&m.x===event.x)
 if(!chosen)return null
 const trials=multi?768:game.board.length===5?1024:!game.board.length&&game.high>game.bb?1536:512,rows=[]
 let seed=17653
 const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
 let field
 if(!multi)field=rolloutEV(game,hand,hole,seats,moves,trials,random)
 else{
 field=variantDeals(game,hole,seats,trials,random,(hands,mine,others)=>{
  const scores=game.paid.map(()=>0)
  scores[0]=mine
  const strength=hands.map((pair,k)=>{
   scores[seats[k]]=others[k]
   // Response strength uses today's board only, never the simulated runout.
   return responseStrength(pair,game.board)
  })
  rows.push({strength,scores})
 },hand.variant==='crazy'&&Array.isArray(hand.beforeDiscard)?hand.beforeDiscard:[])
 const ranks=seats.map((_,k)=>rows.map(row=>row.strength[k]).sort((a,b)=>a-b))
 for(const move of moves){
  const high=Math.max(game.high,game.bet[0]+move.x)
  const costs=seats.map(i=>Math.min(game.stacks[i],high-game.bet[i]))
  // Like riverWager, split the defense across players facing a price.
  const facing=costs.filter(x=>x>0).length
  const cuts=costs.map((x,k)=>{
   if(!x)return -Infinity
   const fraction=(x/(pot+move.x))**(1/facing)
   return ranks[k][Math.floor(trials*Math.min(.97,fraction))]
  })
  let folds=0,calledNet=0
  move.returns=rows.map(({strength,scores})=>{
   if(move.fold)return 0
   const paid=game.paid.slice(),alive=[0]
   paid[0]+=move.x
   seats.forEach((seat,k)=>{
    if(strength[k]>=cuts[k]){alive.push(seat);paid[seat]+=costs[k]}
   })
   if(alive.length===1){folds++;return pot}
   const net=potAwards(game,alive,paid,scores)[0]-move.x
   calledNet+=net
   return net
  })
  move.ev=sum(move.returns)/trials
  move.foldRate=folds/trials
  move.calledEV=folds<trials?calledNet/(trials-folds):null
 }
 }
 const benchmark=line&&line.icm===!!field.icm?blendLine(line,game,moves):benchmarkPreflop(game,hand,hole,moves,field)
 rankReturns(moves)
 const best=moves[0],other=chosen===best?moves[1]:best
 const gap=Math.abs(chosen.ev-other.ev)
 // Avoid grading a marginal offsuit bluff as a missed opportunity when
 // the independent tree strongly prefers a passive action.
 const conflict=!!(benchmark?.weight&&best.aggressive&&benchmark.raise!=null&&(!benchmark.line||benchmark.nearby||benchmark.target===best.x+game.bet[0])&&benchmark.raise+.15<Math.max(0,benchmark.call))
 for(const move of moves){
  move.near=move!==best&&best.ev-move.ev<=Math.max(2*pairedError(best,move),pot*.02)
  if(field.icm)move.prizeEV=move.ev/field.scale
 }
 const close=conflict||(chosen===best?moves[1].near:chosen.near)
 const clearBest=!conflict&&!moves.some(m=>m.near)
 const preferred=conflict?best:stackPreference(moves,game.stacks[0],game.bb,field.icm)
 for(const move of moves)delete move.returns
 const price=cost&&seats.length===1?cost/(botCallPot(game,0,cost)+cost):null
 const pressureLine=best.aggressive?best:chosen.aggressive?chosen:moves.find(m=>m.aggressive)
 let responseShift=0
 if(pressureLine&&!multi&&(game.board.length?!cost:game.high===game.bb&&game.bet[0]+pressureLine.x<=3*game.bb&&game.order.length>2)){
  for(const i of seats)if(game.stacks[i]){
   const r=game.dealReads?.[i]
   const key=game.board.length?(seats.length>1?'multi/':'')+game.board.length+(pressureLine.x<=pot*.5?'small':'large'):game.order[2]===i?'blindFold':'coldFold'
   const shift=r?.[key]??(game.board.length&&seats.length===1&&pressureLine.x<=pot*.5?r?.probeFold:0)??0
   if(Math.abs(shift)>Math.abs(responseShift))responseShift=shift
  }
 }
 const result={ranges:field.ranges,responseShift,standard:!!hand.standard,ladder:field.icm?(hand.payoutSpot||hand.equityField):null,entries:Math.max(field.icm||0,hand.fieldAtDeal?.entries||0,hand.payoutSpot?.prizes.length||hand.equityField?.prizes.length||0),preferred,stack:game.stacks[0],calibrated:field.calibrated,response:field.response,benchmark,conflict,moves,best,chosen,close,clearBest,gap,price,trials,behind:field.behind,effective:field.effective,opener:field.opener,opponents:seats.length,equity:field.equity,icm:field.icm,scale:field.scale,pool:field.pool,rollout:!multi,assumption:game.practiceAssumption}
 if(!cached)decisionCache.set(original,new Map())
 decisionCache.get(original).set(index,result)
 return result
}
function playerDecisions(hand){
 return hand.events.flatMap((e,i)=>e.i===0&&e.a!=='post'&&!e.timeout?[i]:[])
}
function estimateHand(hand,only){
 return (only==null?playerDecisions(hand):[only]).map(i=>{
  try{return [i,decisionEV(hand,i)]}catch{return [i,null]}
 })
}
// One worker per tab, using the same versioned scripts as the page. Keep
// results in memory against the immutable archive records, never in a save.
const reviewScript=typeof document!=='undefined'&&document.currentScript?.src
const reviewJobs=new WeakMap(),pendingReviews=new Map()
let reviewWorker,reviewSequence=0,workerUnavailable=false
if(typeof DedicatedWorkerGlobalScope!=='undefined'&&self instanceof DedicatedWorkerGlobalScope){
 importScripts('poker.js'+location.search,'reads.js'+location.search)
 self.onmessage=({data:{id,hand,only}})=>self.postMessage({id,results:estimateHand(hand,only)})
}
function prepareDecisions(hand,background=false,only){
 if(reviewJobs.has(hand))return reviewJobs.get(hand)
 if(!playerDecisions(hand).length)return Promise.resolve()
 if(!reviewWorker&&!workerUnavailable&&reviewScript&&typeof Worker!=='undefined'){
  try{
   reviewWorker=new Worker(reviewScript)
   reviewWorker.onmessage=({data:{id,results}})=>{
    const job=pendingReviews.get(id)
    if(job){pendingReviews.delete(id);job.finish(results)}
   }
   reviewWorker.onerror=()=>{
    workerUnavailable=true
    reviewWorker.terminate();reviewWorker=null
    for(const job of pendingReviews.values())job.fallback()
    pendingReviews.clear()
   }
  }catch{workerUnavailable=true}
 }
 if(background&&!reviewWorker)return
 const promise=new Promise(resolve=>{
  const snapshot=historyReads.get(hand)
  const finish=results=>{if(snapshot===historyReads.get(hand))decisionCache.set(hand,new Map(results));resolve()}
  const fallback=()=>setTimeout(()=>finish(estimateHand(hand,only)),0)
  if(!reviewWorker)return fallback()
  const id=++reviewSequence
  pendingReviews.set(id,{finish,fallback})
  const {events,start,order,hole,beforeDiscard,variant,source,tournament,bb,players,payoutSpot,equityField,fieldAtDeal,dealReads}=hand
  reviewWorker.postMessage({id,only,hand:{events,start,order,hole,beforeDiscard,variant,source,tournament,bb,players,payoutSpot,equityField,fieldAtDeal,dealReads:historyReads.get(hand)||dealReads}})
 })
 reviewJobs.set(hand,promise)
 return promise
}
// Uncalled chips come back to the bettor. The big blind ante is dead money.
function contestedPot(hand){
 const paid=new Map()
 let total=0
 for(const e of hand.events){
  total+=e.x
  if(!e.bba)paid.set(e.i,(paid.get(e.i)||0)+e.x)
 }
 const [high=0,second=0]=[...paid.values()].sort((a,b)=>b-a)
 return total-high+second
}
function rankedDecisions(hands){
 const all=[],pots=[]
 for(const [handIndex,hand] of hands.entries()){
  const pot=contestedPot(hand),bb=hand.bb>0?pot/hand.bb:null
  const decisions=[]
  for(const index of playerDecisions(hand)){
   const model=decisionEV(hand,index)
   const loss=model&&!model.close&&model.best!==model.chosen?model.gap:0
   const missed=loss>0&&model.best.ev>0&&model.best.x>model.chosen.x
   const row={handIndex,index,pot,bb,model,loss,missed}
   decisions.push(row)
   all.push(row)
  }
  if(decisions.length||hand.events.some(e=>e.i===0&&e.x>0))pots.push({handIndex,pot,bb,decisions})
 }
 const mistakes=all.filter(d=>d.loss>0).sort((a,b)=>b.loss-a.loss)
 const missed=mistakes.filter(d=>d.missed)
 pots.sort((a,b)=>b.pot-a.pot)
 const big=pots.filter((p,i)=>i<3||p.bb>=40)
 return {mistakes,missed,big,all}
}

function decisionResult(hand,index){
 const e=hand.events[index]
 const chips=x=>(x>0?'+':'')+Number(x.toFixed(1)).toLocaleString('en-US')
 const net=Number.isFinite(hand.net)?'Whole hand '+chips(hand.net)+' chips. ':''
 const last=hand.events.at(-1)
 const locked=last.b.length<5&&last.a==='call'&&hand.events.slice(index).every(a=>a.b.length===e.b.length)&&
  (last.stack===last.x||hand.events.some(a=>a.a==='raise'&&a.stack===a.x&&a.b.length===last.b.length))
 const live=hand.order?.filter(i=>!hand.events.some(a=>a.i===i&&a.a==='fold'))
 let luck='This result alone cannot separate luck from play.'
 if(e.a==='fold')luck='Folding ended your chance to win. The unseen outcome is unknown.'
 else if(e.b.length===5)luck='All board cards were known. There was no further draw to get lucky on.'
 else if(locked&&live?.length===2&&live.includes(0)&&hand.board?.length===5){
  const cards=[hand.hole,hand.shown?.[live.find(i=>i)]]
  if(cards[1]?.length===cards[0].length&&[2,4].includes(cards[0].length)&&
    new Set([...cards.flat(),...hand.board]).size===cards[0].length*2+5){
   const share=exposedEquity(cards,e.b)[0][0]
   const actual=exposedEquity(cards,hand.board)[0][0]
   luck='Against the shown cards you had '+(share*100).toFixed(1)+'% equity when betting ended. '+
    (actual===share?'The board delivered your expected share.':actual>share?'The runout helped you.':'The runout hurt you.')
  }
 }
 return '<p>'+net+luck+'</p>'
}
const evNumber=x=>Number(x.toFixed(1)).toLocaleString('en-US')
const evSigned=x=>(x>=.05?'+':'')+evNumber(Math.abs(x)<.05?0:x)
const evPercent=x=>(100*x).toFixed(1)+'%'
function decisionHolding(hand,event){
 const cards=reviewCards(hand,event)
 if(!event.b.length){
  if(cards.length!==2)return cards.length+' starting cards'
  if(cards[0][0]===cards[1][0])return 'Pocket '+cards[0][0]+'s'
  const faces=cards.map(c=>c[0]).sort((a,b)=>ranks.indexOf(b)-ranks.indexOf(a))
  return faces.join('–')+(cards[0][1]===cards[1][1]?' suited':' offsuit')
 }
 const board=event.b
 const rank=cards.length===4||cards.length===3&&board.length===3?omahaRank(cards,board):score(cards.concat(board))
 const type=Math.floor(rank/15**5)
 const name=['High card','One pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush'][type]
 const top='--23456789TJQKA'[Math.floor(rank/15**4)%15]
 const plural=face=>({A:'aces',K:'kings',Q:'queens',J:'jacks',T:'tens'}[face]||face+'s')
 const info=cards.length===2&&handContribution(cards,board)
 const shared=info&&['','pair','two pair','trips','','','full house','quads'][info.community]
 const kicker=info?.kickerOnly&&cards.filter(c=>!board.some(b=>b[0]===c[0])).map(c=>c[0]).sort((a,b)=>ranks.indexOf(b)-ranks.indexOf(a))[0]
 const made=info?.playsBoard?'Playing the board · '+name.toLowerCase():
  info?.kickerOnly?'Shared '+shared+(kicker?' · '+kicker+' kicker':''):
  info?.made===1&&info.community===1?'Shared pair · You add a pair of '+plural(top===ranks[Math.floor(score(board)/15**4)%15-2]?ranks[Math.floor(rank/15**3)%15-2]:top):
  info?.made===1&&info.community===2?'Two pair · You improve a board pair':
  info?.made===1&&info.community===3?'Full house · You add a pair to shared trips':
  type===0?top+' high':type===1?'Pair of '+plural(top):
  type===8&&top==='A'?'Royal flush':[4,5,8].includes(type)?top+'-high '+name.toLowerCase():name
 if(board.length===5||cards.length!==2||type>=4)return made
 const flush=cards.some(c=>[...cards,...board].filter(v=>v[1]===c[1]).length===4)
 return made+(flush?' with a flush draw':drawQuality(cards,board)>0?' with a straight draw':'')
}
function riskStats(m){
 return (m.x?evPercent(m.ev/m.x)+' EV per chip committed':'No extra chips')+
  ' · simulated standard deviation '+evNumber(m.spread)+(m.prizeEV!=null?' chip equivalents':' chips')
}
function payoutShare(value,pool){
 return Number((100*value/pool).toFixed(4))+'%'
}
function payoutExplanation(model){
 const {best,moves,pool}=model
 const chip=moves.reduce((a,b)=>a.chipEV>b.chipEV?a:b)
 const compare=chip!==best&&chip.chipEV>best.chipEV&&best.prizeEV>chip.prizeEV?
  ' '+chip.label+' earns more raw chips but gives up '+payoutShare(best.prizeEV-chip.prizeEV,pool)+' of the prize pool in estimated payout EV.':''
 return 'Payout EV uses the prize ladder and remaining stacks. '+best.label+' ranks first at '+payoutShare(best.prizeEV,pool)+' of the prize pool relative to '+(moves.some(m=>m.fold)?'folding':'checking')+'.'+compare
}
const rangeFaces=text=>!text.includes(' ')?text:text.replace(/([2-9TJQKA])([cdhs])(?= |$)/g,(_,r,s)=>r+'♣♦♥♠'[suits.indexOf(s)])
function rangeText(range){
 return range.examples.map(row=>row.bucket+' '+row.hands.map(rangeFaces).join(', ')).join(' · ')
}
function rangePanel(model){
 if(!model.ranges?.length)return ''
 const row=r=>{
  const title=reviewText(r.position+' · '+r.actions)
  const cards=r.examples.map(item=>{
   const share=item.bucket.endsWith('hands')?'':' '+(item.share<.01?'<1':Math.round(item.share*100))+'%'
   const examples=item.hands.map(rangeFaces).join(', ')
   return '<div class=rangeLine><span>'+reviewText(item.bucket+share)+'</span><b>'+reviewText(examples)+'</b></div>'
  }).join('')
  return '<div class=rangeRead><b>'+title+'</b>'+(cards||'<div>Unfiltered starting range</div>')+'</div>'
 }
 const [first,...rest]=model.ranges
 return '<div class=rangeSample><small>Estimated range · Current hands</small>'+row(first)+
  (rest.length?'<details><summary>Other opponents ('+rest.length+')</summary>'+rest.map(row).join('')+'</details>':'')+'</div>'
}
function decisionReason(hand,index,model){
 const {best,chosen,moves,price,equity}=model
 const e=hand.events[index],holding=decisionHolding(hand,e)
 const passive=moves.find(m=>!m.fold&&!m.aggressive)
 const odds=evPercent(equity)+' equity'+(price?' · '+evPercent(price)+' needed if action ends':'')
 let why
 if(model.conflict)why='The models disagree. No mistake recorded.'
 else if(model.rollout&&boardLocked(e.b))return 'Everyone plays the board. '+(e.cost?'Call to keep your share.':'Betting adds no value.')
 else if(model.close&&acceptsMove(model,passive)&&!e.cost&&best.aggressive)
  why='Checking costs nothing. Betting has no clear edge.'
 else if(model.close)why='Similar estimated returns. Each close option earns full credit.'
 else if(model.icm&&chosen.chipEV>best.chipEV)why='The payout risk outweighs the extra chips.'
 else if(best.fold)why='Calling loses '+(hand.bb?evNumber(-passive.ev/hand.bb)+' BB':evNumber(-passive.ev)+' chips')+(model.icm?' in payout value':'')+' on average.'
 else if(best.aggressive){
  const check=passive.x===0
  const relies=best.calledEV==null||best.calledEV<=passive.ev
  why=relies?'This '+(check?'bet':'raise')+' relies on folds ('+evPercent(best.foldRate)+' estimated).':
   'This size earns value even when opponents continue.'
 }else if(!e.cost)why='Checking keeps your equity without risking more chips.'
 else if(price&&equity>=price&&!model.icm)why='Your equity covers the call price.'
 else why=model.icm?'Calling has the highest estimated payout.':'Calling has the best return after later bets and side pots.'
 return holding+' · '+odds+'. '+why
}
function quizReason(hand,index,model){
 const range=model.ranges?.[0]
 const source=model.benchmark||model.response||model.calibrated?' · GTOpen offline':''
 return decisionReason(hand,index,model)+source+(range?.examples.length?' '+range.position+' estimate · '+rangeText(range):'')
}
function decisionDetails(hand,index,model){
 const e=hand.events[index]
 const {price,equity,best,chosen,moves,opponents,close}=model
 const call=moves.find(m=>!m.aggressive&&!m.fold)
 const info=decisionHolding(hand,e)+'. Estimated equity against '+opponents+' opponent'+(opponents===1?'':'s')+' is '+evPercent(equity)+'. '
 const priceText=price?'Calling '+e.cost+' needs '+evPercent(price)+' to break even if betting ends here. ':''
 const line=best.aggressive?best:chosen.aggressive?chosen:moves.find(m=>m.aggressive)
 const response=line?line.label+' wins immediately '+evPercent(line.foldRate)+' of the time'+
  (line.calledEV===null?'.':' and averages '+evSigned(line.calledEV)+' chips when contested. '):''
 let why
 if(close)why=best.label+' ranks first, but the gap is too small to grade confidently. Small changes in ranges or simulation results could change the order.'
 else if(model.icm){
  const alt=best===chosen?moves[1]:chosen
  why='Compared with '+alt.label+', '+best.label+' preserves an extra '+payoutShare(best.prizeEV-alt.prizeEV,model.pool)+' of the prize pool on average. '
  if(best.fold)why+='Keeping your remaining stack protects your chance of moving up the payout ladder.'
  else if(best.aggressive)why+='This size wins immediately in '+evPercent(best.foldRate)+' of simulated deals.'
  else if(alt.aggressive)why+='Putting in more chips exposes your stack to stronger continuing hands.'
 }
 else if(best.fold)why='Folding costs nothing more. Calling loses '+evNumber(-call.ev)+' chips on average'+(line?' and raising also loses chips.':'.')
 else if(best.aggressive){
  why=best.calledEV>0?'Even when contested, this size earns chips on average. ':
   'Winning the pot immediately pays for the losses when contested. '
  why+=response
  if(chosen.aggressive&&chosen!==best)why+='Your size faces resistance '+evPercent(1-chosen.foldRate)+' of the time'+
   (chosen.calledEV===null?'.':' and averages '+evSigned(chosen.calledEV)+' chips when contested.')
 }else if(!call.x)why='Checking keeps your chance of winning without risking more chips. '+response
 else if(price)why='Calling has the highest simulated return. '+(line?'Raising performs worse against the hands that continue. '+response:'Calling earns '+evNumber(call.ev)+' chips more than folding on average.')
 else why='After accounting for other callers and eligible pots, calling returns '+evNumber(call.ev+call.x)+' chips on average for '+call.x+' more.'+(line?' '+response:'')
 const pressure=model.rollout&&line?' '+line.label+' faces a reraise in '+evPercent(line.raiseRate)+' of simulations. Later streets see betting in '+evPercent(line.futureRate)+'.':''
 const pre=hand.order&&preflopLine(hand,e),last=pre?.raises.at(-1)
 const facing=last?position(hand.order,last.i)+' '+preflopLine(hand,last).kind:''
 const setup=!e.b.length&&model.rollout&&hand.bb&&hand.order?
  position(hand.order,0)+(facing?' facing a '+facing:'')+
  ' · '+evNumber(model.effective/hand.bb)+' BB effective against the largest live stack · '+model.behind+' yet to act. ':''
 if(model.preferred&&model.preferred!==best){
  const safer=model.preferred,extra=best.x-safer.x
  why='Prefer '+safer.label+'. It commits '+extra+' fewer chips ('+evPercent(extra/model.stack)+' of your stack) with lower simulated volatility. '+best.label+' gains only '+evNumber(best.ev-safer.ev)+(model.icm?' payout-equivalent chips':' chips')+' in estimated EV. That gap is within one simulation standard error. Both actions receive credit. '+(close?'':why)
 }
 if(model.conflict)why='River and the offline reference disagree on raising. This decision is excluded from mistakes.'
 const study=model.response?' GTOpen offline · Against a '+model.response.amount+'% pot bet, similar hands in this position folded '+model.response.fold+'% of the time. This is a group average, not a target for this hand.':''
 const policy=model.calibrated?' River used GTOpen fold rates for similar '+(model.opponents===2?'three-way':'heads-up')+' boards in the simulation.':''
 const tendency=model.responseShift&&line?' Earlier hands suggest at least one opponent folds '+(model.responseShift>0?'more':'less')+' often than expected here. '+line.label+' wins immediately in '+evPercent(line.foldRate)+' of simulations. A pure bluff risking '+line.x+' chips needs '+evPercent(line.x/(e.pot+line.x))+' folds to break even before showdown equity and ICM. ':''
 return setup+info+tendency+priceText+payoutFeedback(model,chosen)+' '+(model.icm&&!model.conflict?payoutExplanation(model)+' ':'')+why+pressure+study+policy+(model.benchmark?' '+benchmarkReason(model.benchmark):'')
}
function decisionContext(hand,e){
 const stack=Number.isFinite(e.stack)&&hand.bb>0?' · Stack '+evNumber(e.stack/hand.bb)+' BB':''
 return 'Pot '+reviewText(e.pot??'unknown')+' · '+(e.cost?'Call '+reviewText(e.cost):'Free to check')+stack
}
function decisionPanel(hand,index){
 const event=hand.events[index]
 if(event?.i!==0||event.a==='post')return ''
 if(event.timeout)return '<p>Automatic timeout. No player decision to grade.</p>'
 const model=decisionEV(hand,index)
 const outcome=decisionResult(hand,index)
 if(!model)return '<p>EV unavailable. The recorded cards or betting history cannot reconstruct this decision.</p>'+outcome
 const {chosen,best,moves,close,gap,assumption,trials}=model
 const right=chosen===best
 const verdict=model.conflict?'Models disagree':close?(model.preferred!==best?'Lower risk · '+model.preferred.label:'Too close to call'):right?'Best tested action':'Prefer '+best.label
 const method=model.rollout?(event.b.length===5&&model.opponents===1?'Equity uses all 990 legal hands. Action returns are simulated. ':'')+'Estimated ranges reflect position, earlier action and available reads. Simulations allow one further raise now and a bet and raise per later street. Close calls can reflect sampling uncertainty or similar returns. Opponent behavior is approximate.':'Action-weighted samples with call or fold responses only. No later bets or ICM.'+(hand.variant==='crazy'?' Before the discard, the model picks two cards using flop strength and draws. After it, the model uses two-card hands.':'')
 const check=moves.find(m=>m.label==='Check')
 const title=model.rollout&&boardLocked(event.b)?(event.cost?'Call':'Check')+' · Guaranteed split':
  model.conflict?verdict:close&&acceptsMove(model,check)?'Check · Close decision':
  close&&model.preferred===best?best.label+' · Close decision':right&&!close?best.label+' · '+verdict:verdict
 return '<section class=decisionEV><b>'+title+'</b>'+
  '<p>'+reviewText(decisionReason(hand,index,model))+'</p>'+rangePanel(model)+
  '<p class=note>You chose '+chosen.label+(close?'':hand.bb?' · '+evNumber(gap/hand.bb)+' BB '+(right?'edge':'missed'):'')+(model.icm?' · ICM · '+model.icm+' players left':'')+'</p>'+
  '<details><summary>All tested actions and assumptions</summary>'+
  '<div class=evCompare>'+[chosen,right?moves[1]:best].map((m,i)=>'<div><small>'+(i===0?'You chose':close?'Compare':right?'Next best':'Better choice')+'</small><strong>'+m.label+'</strong><span>EV '+evSigned(m.ev)+(model.icm?' chip equivalents · '+payoutShare(m.prizeEV,model.pool)+' of pool':' chips')+'</span></div>').join('')+'</div>'+
  '<p>'+reviewText(decisionDetails(hand,index,model))+'</p>'+outcome+
  moves.map(m=>'<div class="row spread"><span>'+m.label+(model.icm?' · ITM '+evPercent(m.itm):'')+' · '+riskStats(m)+'</span><b>'+evSigned(m.ev)+(model.icm?' chip equivalents · '+payoutShare(m.prizeEV,model.pool)+' of pool':' chips')+(model.icm||model.benchmark?.weight?' · raw chip EV '+evSigned(m.chipEV):'')+'</b></div>').join('')+
  '<p>Raw chip EV measures average chip change from here. Earlier bets are in the pot. A smaller standard deviation means smaller typical swings. ICM already accounts for elimination risk. River picks the highest estimated payout EV and breaks exact ties by cashing chance, then lower volatility. Close alternatives still earn credit. Without ICM, within one standard error, a lower-risk action can be preferred if it keeps at least 80% of the EV. The gap is capped at 0.1 BB and 1–5% of the extra chips committed, rising with the share of your stack at risk. EV per new chip is descriptive only. Equity is your share if everyone reaches showdown.</p>'+
  '<p>'+trials.toLocaleString('en-US')+' simulated deals. '+method+' Only the listed sizes were tested. Shown cards only explain the result. '+reviewText(assumption||'')+'</p></details></section>'
}

// Only the bounded, public report reaches the Friends client.
function finalistReview(report){
 if(!report)return ''
 const text=reviewText
 const pct=x=>(100*x).toFixed(1)+'%'
 function action(step){
  const [i,s,a,x,cost,pot,all]=step
  const move=a==='raise'?(cost?'raised to ':'bet ')+x:a==='call'?'called '+x:a==='check'?'checked':'folded'
  return ['Preflop','','','Flop','Turn','River'][s]+' · Seat '+(i+1)+' '+move+(all?' all-in':'')+(pot?' into '+pot:'')
 }
 function explain(p){
  const r=p.reason||{},k=p.key
  const advice={
   steal:['The bot widened its small-blind steals after '+r.folds+' folds in '+r.n+' spots.',
    'Compare the extra call with the pot after calling. Mix in defenses with suited, connected hands when stack depth permits.'],
   folds:['Frequent folds ('+r.folds+' of '+r.n+') increased the bot’s bluff frequency.',
    'Check which draws missed. Defend more often with hands that beat those bluffs and leave them available.'],
   caller:['The opponent called '+r.calls+' of '+r.n+' comparable bets. The bot increased its value sizing.',
    'Against this larger size, release weak bluff catchers unless you can identify enough missed draws.'],
   wide:['The opponent led '+r.bets+' times in '+r.n+' opportunities. That widened the bot’s calls.',
    'Check back more weak hands with showdown value. Keep the same bet size for strong hands and selected bluffs.'],
   reveals:['The bot changed its defense using '+r.shown+' weighted public reveals from previous river bets.',
    'Review which hands you show after betting. Avoid a line that consistently reveals only bluffs or only strong hands.'],
   icm:['The bot compared a '+pct(r.price)+' chip threshold with '+pct(r.threshold)+' under ICM.',
    'Before committing, compare the payout cost of busting with the gain from doubling. Look for shorter stacks that can bust first.'],
   three:['The button folded to '+r.folds+' of '+r.n+' earlier heads-up three-bets. The big blind added a reraise.',
    'Review your button opens together with your plan against a reraise. Keep some strong hands in your calling range.'],
   turnPlan:['The bot used a turn search with two possible bet sizes when stacks allowed, then simulated river bets and replies.',
    'Before calling, name the river cards you would continue on and the size you could face.'],
   turnPrize:['The bot compared turn and river betting lines using the final payouts and remaining stacks.',
    'Decide how much of your stack a turn call leaves. Compare the next payout jump with what you can win on the river.'],
   sized:['The bot changed its river decision using '+r.shown+' weighted public reveals in the same bet-size group.',
    'Review which hands you take to showdown with that size. Include both value bets and credible bluffs.'],
   catchPrice:['The bot weighed possible value hands and missed draws against a '+pct(r.price)+' chip price'+(Math.abs(r.threshold-r.price)>.001?' and a '+pct(r.threshold)+' payout-adjusted threshold.':'.'),
    'Identify draws that missed. Which bluffs or value hands are less likely because of the cards in your hand?'],
   overcall:['With multiple opponents all in, the bot compared simulated payouts for calling and folding, including side pots.',
    'Separate the main pot from the side pot. Check who can bust first and which pots you can win.'],
   risk:['The bot declined a large preflop raise because a covering opponent put too much of its payout equity at risk.',
    'Compare the value of waiting with the blinds and antes you will pay. A medium stack may release hands a shorter stack would play.'],
   ladder:['The bot passed on a marginal open because a covering stack could put its next payout at risk.',
    'Look for opportunities to open when the covering stack has already folded.'],
   cover:['The bot widened its opening range because it covered the remaining opponents and a clash could cost them a payout jump.',
    'Compare the raise size with your stack. Decide which hands you can defend before surrendering your blind.'],
   pressure:['The covering stack widened its steals on the bubble while a shorter stack was waiting.',
    'Expect a wider steal range. Compare the payout risk of calling with the cost of repeatedly giving up your blind.'],
   survive:['The bot passed on a marginal shove to protect its stack on the bubble.',
    'Consider which opponents must protect a payout. Apply pressure selectively when you cover them.'],
   protect:['The bot checked to protect a covered stack near a payout jump.',
    'Keep strong hands in your checking range. A check under payout pressure does not guarantee weakness.'],
   shortOpen:['The bot weighed a short-stack open shove or the first call using position, stacks and the cost of a showdown.',
    'Count the players left to act. A shove that works on the button can be too loose from early position.'],
   duel:['The bot compared shoving and calling ranges at the effective blind stacks.',
    'Use the smaller effective stack and include dead antes. A short-stack shove can be much wider than a deep-stack raise.']
  }
  if(Object.hasOwn(advice,r.kind))return advice[r.kind]
  if(!k)return ['The bot had no voluntary decision in this pot.','Track the next blind and ante before your stack loses its fold equity.']
  if(k[2]==='raise')return ['The bot applied pressure by betting or raising. No specific opponent read was recorded.',
   'Before calling, count the extra chips at risk and compare your equity against the entire betting range. Recheck the price if another player can raise.']
  if(k[2]==='call')return ['The bot continued for '+k[3]+' into '+k[5]+'. No specific opponent read was recorded.',
   'Before betting into a caller, identify worse hands that can pay you. Avoid bluffing hands that block the folds you need.']
  return ['No specific opponent read was recorded.','Review the earlier betting for chances to take the lead. A single result does not prove a mistake.']
 }
 function pot(p){
  const [why,fix]=explain(p)
  const cards=cs=>cs.map(c=>c[0]+'♣♦♥♠'[suits.indexOf(c[1])]).join(' ')
  return `<article class=botPot><small>Table ${Number(p.table)} · Hand ${Number(p.num)} · ${text(({holdem:'Hold’em',omaha:'Omaha',crazy:'Crazy Pineapple'})[p.variant]||'Poker')}${p.simulated?' · Simulated finish':''}</small>
   <p><b>${Number(p.pot)} chips · ${(p.pot/p.bb).toFixed(1)} BB</b> · Net ${p.net>0?'+':''}${Number(p.net)} · Seat ${Number(p.seat)+1}</p>
   ${p.board.length||p.cards.length?'<p class=potBoard>'+text([p.board.length?'Board '+cards(p.board):'',p.cards.length?'Shown '+cards(p.cards):''].filter(Boolean).join(' · '))+'</p>':''}
   <p><b>${p.key?text(action(p.key)):'Forced bets'}</b>. ${text(why)}</p>
   <p><b>Counterplay</b> · ${text(fix)}</p>
   <details><summary>Betting sequence · ${p.showdown?'showdown':'won without showdown'}</summary>
   <p class=note>Seats are numbered from the original table. ${p.omitted?'Showing the last 14 selected actions.':''}</p>
   ${p.line.map(e=>'<div'+(e[0]===p.seat?' class=potActor':'')+'>'+text(action(e))+'</div>').join('')}</details></article>`
 }
 return `<section class=botReview><h3>Big pots · Top five</h3>
 <p class=note>${report.split?'An ICM deal ended play. Active players are ordered by chips at the deal. ':''}${report.simulated?'Play after your elimination was simulated separately. ':''}Largest win per bot, plus a strategic hand when available. If the bot never won, its largest loss is shown. Pot totals exclude uncalled chips.</p>
 ${report.finalists.map((f,i)=>`<details class=botFinalist ${i?'':'open'}><summary>#${Number(f.place)} · ${text(f.name)} <span>${f.goal==='prize'?'Prize · ICM':'Title · chip EV'}</span></summary>
 ${f.pots.map(pot).join('')||'<p>No qualifying pot was recorded.</p>'}</details>`).join('')||'<p>No bots finished in the top five.</p>'}</section>`
}
function renderTournamentCoach(root,hands,{source,finish,botReport,reportID,unavailable=0,history=hands,assigned=null,onPracticeComplete}={}){
 const trends=coachingTrends(history)
 const report=eventCoaching(hands)
 const briefs=Object.fromEntries([3,4,5].map(size=>[size,recentRivalBrief(history,source,size)]))
 briefs.skills=recentSkillBrief(history,source)
 let completionReported=false
 let ranking,view,pageStart=0
 // Use the same reconstructed decision as the report. No future cards or
 // action outcomes are shown until the player commits to an answer.
 function retry(target,queue,n=0,hits=0){
  const {handIndex,index,model}=queue[n],hand=hands[handIndex],e=hand.events[index]
  const moves=model.moves.slice().sort((a,b)=>a.x-b.x)
  const history=hand.events.slice(0,index).filter(a=>a.a!=='post').map(a=>
   reviewText(street(a.b)+' · '+(a.i===0?'You':hand.players?.[a.i]||'Seat '+a.i)+' · '+liveLabel(a))).join('<br>')
  target.innerHTML=`<div class=evTrial><small>RETRY ${n+1} / ${queue.length} · ${reviewText(street(e.b))}</small>
    <h3>Which action would you take?</h3>
    <div class=evCards><div>${display(reviewCards(hand,e))}</div><div>${display(e.b)}</div></div>
    <p>${decisionContext(hand,e)}</p>
    ${history?'<details open><summary>Action so far</summary>'+history+'</details>':''}
    <div class=row>${moves.map((m,i)=>'<button data-pick='+i+'>'+m.label+'</button>').join('')}</div>
    <div role=status></div><button data-exit>Back to report</button></div>`
  target.scrollIntoView({block:'start'})
  target.querySelector('[data-exit]').onclick=()=>renderRanking(target)
  const buttons=target.querySelectorAll('[data-pick]')
  buttons.forEach((button,i)=>button.onclick=()=>{
   buttons.forEach(b=>b.disabled=true)
   const pick=moves[i],correct=acceptsMove(model,pick)
   if(correct)hits++
   const feedback=target.querySelector('[role=status]')
   feedback.innerHTML='<h3>'+(correct?'Correct':'Try '+model.best.label)+'</h3>'+
    '<p>You picked '+pick.label+' · '+
    'Score '+hits+' / '+(n+1)+'.</p><p>'+reviewText(decisionReason(hand,index,{...model,chosen:pick,close:correct&&!model.clearBest}))+'</p>'+rangePanel(model)+
    (n+1<queue.length?'<button class=primary>Next decision</button>':'<b>Session complete</b>')
   if(feedback.querySelector('button'))feedback.querySelector('button').onclick=()=>retry(target,queue,n+1,hits)
  })
 }
 function renderRanking(target){
  const {mistakes,missed,big,all}=ranking
  view??=mistakes.length?'mistakes':'big'
  const tabs={mistakes:'EV mistakes',missed:'Missed value',big:'Big pots',all:'All decisions'}
  const list=ranking[view],limit=8,links=[]
  const analyzed=all.filter(row=>row.model).length
  const explanation={
   mistakes:'Ranked by estimated chips lost versus the recommended action. Close decisions are excluded.',
   missed:'Mistakes where putting in more chips had positive EV and beat your choice. These also appear under EV mistakes.',
   big:'All pots of 40 BB or more, plus your three largest pots. Uncalled chips are excluded. Open a hand to review each decision.',
   all:'Every voluntary decision in recorded order. Automatic timeouts are excluded.'
  }
  function card(row,rank){
   const {handIndex,index,model,loss}=row,hand=hands[handIndex],e=hand.events[index]
   const action=model?.chosen.label||liveLabel(e)
   const title=rank?'#'+rank+' · ':''
   const amount=loss&&model.icm?payoutShare(loss/model.scale,model.pool)+' of prize pool missed':loss?evNumber(loss)+' chips of EV lost':model?.close?'Close':model?'Best tested':'Unscored'
   const spot={handIndex,index,tip:model?quizReason(hand,index,model):'This spot lacks a reliable EV estimate.'}
   const id=links.push(spot)-1
   const practice=model&&!(hand.variant==='crazy'&&e.b.length<4)
   return '<article class=evSpot><div class="row spread"><b>'+title+'Hand '+reviewText(hand.num??'—')+' · '+street(e.b)+'</b><strong class="'+(loss?'evLoss':'')+'">'+amount+'</strong></div>'+
    '<div class=evCards><div><small>Your cards</small><div>'+display(reviewCards(hand,e))+'</div></div>'+
    (e.b.length?'<div><small>Board</small><div>'+display(e.b)+'</div></div>':'')+'</div>'+
    '<p>'+decisionContext(hand,e)+(model?'':' · You chose '+reviewText(action))+'</p>'+
    decisionPanel(hand,index)+'<div class=row><button data-replay='+id+'>Replay hand</button>'+
    (practice?'<button data-practice='+id+'>Practice against rival</button>':'')+'</div></article>'
  }
  function potRow(row,i){
   const h=hands[row.handIndex]
   return '<details class=evPot '+(i===0?'open':'')+'><summary>Hand '+reviewText(h.num??'—')+' · Pot '+evNumber(row.pot)+' chips'+
    (row.bb==null?'':' · '+evNumber(row.bb)+' BB')+(Number.isFinite(h.net)?' · You '+evSigned(h.net):'')+'</summary>'+
    (row.decisions.map(d=>card(d)).join('')||'<p>Only forced bets or automatic timeouts. No voluntary decision to grade.</p>')+'</details>'
  }
  const end=Math.min(list.length,pageStart+limit)
  const queue=(mistakes.length?mistakes:all.filter(r=>r.model&&!r.model.close)).slice(0,5)
  const top=mistakes[0]
  target.innerHTML=(top?'<div class=evLead><small>BIGGEST EV LOSS · HAND '+reviewText(hands[top.handIndex].num??'—')+'</small><h3>'+top.model.chosen.label+' → '+top.model.best.label+'</h3><b>'+(top.model.icm?payoutShare(top.loss/top.model.scale,top.model.pool)+' of prize pool missed':evNumber(top.loss)+' chips of estimated EV missed')+'</b></div>':'')+
   (queue.length?'<button class=primary data-retry>Retry '+queue.length+' decision'+(queue.length===1?'':'s')+' without hints</button>':'')+
   '<h3>Your biggest decisions</h3><p>'+analyzed+' of '+all.length+' decisions analyzed · '+mistakes.length+' clear mistake'+(mistakes.length===1?'':'s')+'. Hold’em simulates reraises and later bets. ICM hands use chip equivalents. Other hands use chip EV.</p>'+
   '<div class="row evTabs">'+Object.entries(tabs).map(([key,label])=>'<button data-view="'+key+'" aria-pressed="'+(view===key)+'">'+label+' ('+ranking[key].length+')</button>').join('')+'</div>'+
   '<p class=note>'+explanation[view]+'</p>'+
   (list.slice(pageStart,end).map((row,i)=>view==='big'?potRow(row,i):card(row,view==='all'?0:pageStart+i+1)).join('')||'<p>No matching decisions in this tournament.</p>')+
   (list.length>limit?'<div class="row spread"><button data-step="-1" '+(pageStart?'':'disabled')+'>Previous</button><span>'+(pageStart+1)+'–'+end+' of '+list.length+'</span><button data-step="1" '+(end===list.length?'disabled':'')+'>Next</button></div>':'')
  if(queue.length)target.querySelector('[data-retry]').onclick=()=>retry(target,mix(queue.slice()))
  target.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;pageStart=0;renderRanking(target)})
  target.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{pageStart+=Number(b.dataset.step)*limit;renderRanking(target);target.scrollIntoView({block:'start'})})
  target.querySelectorAll('[data-replay]').forEach(b=>b.onclick=()=>replay(links[Number(b.dataset.replay)]))
  target.querySelectorAll('[data-practice]').forEach(b=>b.onclick=()=>practice(links[Number(b.dataset.practice)]))
 }
 async function analyze(target){
  if(!ranking){
   let done=0
   const progress=target.querySelector('progress'),status=target.querySelector('span')
   await Promise.all(hands.map(async hand=>{
    await prepareDecisions(hand)
    done++
    progress.value=done
    status.textContent=done+' / '+hands.length+' hands'
   }))
   if(!root.contains(target))return
   ranking=rankedDecisions(hands)
  }
  renderRanking(target)
 }
 function overview(){
  root.innerHTML=`<p>${finish?'You finished #'+finish+' · ':''}${hands.length} recorded hand${hands.length===1?'':'s'}.${unavailable?' '+unavailable+' could not be verified.':''}</p>
  <div class=evReview><p role=status>Comparing actions… <span></span></p><progress max="${hands.length||1}" value=0></progress></div>
  <div class=dashboardMetrics>${Object.entries(report.actions).map(([action,count])=>'<div><small>'+action+'</small><b>'+count+'</b></div>').join('')}</div>
  ${botReport?'<div data-bot-review="'+(reportID||'').replace(/[^a-zA-Z0-9-]/g,'')+'">'+(botReport.pending?'<p role=status>Finishing the remaining bot hands…</p>':finalistReview(botReport))+'</div>':''}
  <h3>What to work on</h3>
  <ul>${(report.patterns.length?report.patterns:['Gather more comparable hands by position and bet size. Review close decisions before changing your range.']).map(text=>'<li>'+reviewText(text)+'</li>').join('')}</ul>
  <h3>Progress on recurring decisions</h3>
  <p>Earlier and recent windows use the recorded or imported order within ${reviewText(source)}. A lower rate is a change in behavior. Review the individual hands before drawing a conclusion about decision quality.</p>
  ${trends.length?`<div class=progressRows>${trends.map(trend=>`<div class=line><b>${reviewText(trend.label)}</b>
   <p>${trend.window>=3?'Earlier '+trend.prior+' / '+trend.window+' · Recent '+trend.recent+' / '+trend.window+
      (trend.recent<trend.prior?' · Less frequent':trend.recent>trend.prior?' · More frequent':' · Same frequency'):
      'Need six comparable opportunities · '+trend.n+' recorded'}</p></div>`).join('')}</div>`:'<p>There are no comparable opportunities yet.</p>'}
  `
  analyze(root.querySelector('.evReview'))
 }
 function replay(spot){
  const hand=hands[spot.handIndex]
  let index=spot.index
  function paint(){
   const action=hand.events[index]
   const showResult=index===hand.events.length
   root.innerHTML=`<button id=reviewBack>Back to review</button><h3>Hand ${hand.num??'recorded'} · Replay</h3>
    <p>Your cards</p><div>${display(showResult?hand.hole:reviewCards(hand,action))}</div>
    <p>Board at this step</p><div>${display(showResult?hand.board:action.b,5)}</div>
    <p id=replayAction>${showResult?(Number.isFinite(hand.net)?'Result · '+(hand.net>0?'+':'')+num(hand.net)+' chips':'Result not recorded'):
      street(action.b)+' · '+reviewText(action.i===0?'You':hand.players?.[action.i]||'Opponent '+action.i)+' · '+liveLabel(action)}</p>
    ${showResult?'':decisionPanel(hand,index)}
    <div class=row><button id=replayPrevious ${index===0?'disabled':''}>Previous action</button>
    <span>${index+1} / ${hand.events.length+1}</span>
    <button id=replayNext ${showResult?'disabled':''}>Next action</button></div>
    ${showResult?'<p>'+Object.entries(hand.shown||{}).map(([seat,cards])=>reviewText(hand.players[seat])+': '+display(cards)).join(' · ')+'</p>':''}
     ${!decisionEV(hand,spot.index)||hand.variant==='crazy'&&hand.events[spot.index].b.length<4?'':'<p><button class=primary id=replayPractice>Practice against rival</button></p>'}`
   $('reviewBack').onclick=overview
   $('replayPrevious').onclick=()=>{index--;paint()}
   $('replayNext').onclick=()=>{index++;paint()}
   if($('replayPractice'))$('replayPractice').onclick=()=>practice(spot)
  }
  paint()
 }
 function practice(spot){
  const hand=hands[spot.handIndex]
  let game
  try{game=buildRivalPractice(hand,spot.index)}
  catch(error){
   root.innerHTML='<button id=reviewBack>Back to review</button><p>'+reviewText(error.message)+'</p>'
   $('reviewBack').onclick=overview
   return
  }
  const original=hand.events[spot.index].a
  let chosen='',error=''
  function paint(){
   const offer=game.done?null:options(game)
   root.innerHTML=`<button id=reviewBack>Back to review</button><h3>Hand ${hand.num??'recorded'} · Rival practice</h3>
    <p>${game.practiceAssumption?reviewText(game.practiceAssumption):'Same decision and price. The bots have newly dealt hidden cards.'}</p>
    <div>${display(game.hole[0])}</div><p>${street(game.board)} · Pot ${num(sum(game.paid))}</p><div>${display(game.board,5)}</div>
    ${offer?`<div class=row><button id=practiceFold>Fold</button><button class=primary id=practiceCall>${offer.cost?'Call '+num(offer.cost):'Check'}</button>
     ${offer.raise?`<label>Raise to<input id=practiceSize type=number min=${offer.min} max=${offer.max} value=${offer.min}></label><button id=practiceRaise>Raise</button>`:''}</div>`:
    `<p><b>Practice result</b> · ${num(game.stacks[0]-(game.practiceStart??hand.start[0]))} chips</p><p>Original choice · ${reviewText(original)}. Practice choice · ${reviewText(chosen)}.</p>
     <p>${reviewText(spot.tip)} One simulated runout can vary even when your decision stays the same.</p>
     <button id=practiceRetry>Try again with fresh cards</button>`}
    <p role=status>${reviewText(error)}</p>`
   $('reviewBack').onclick=overview
   if(!offer&&!completionReported){completionReported=true;onPracticeComplete?.()}
   if(offer){
    $('practiceFold').onclick=()=>play('fold')
    $('practiceCall').onclick=()=>play('call')
    if(offer.raise)$('practiceRaise').onclick=()=>play('raise',Number($('practiceSize').value))
   }else $('practiceRetry').onclick=()=>practice(spot)
  }
  function play(action,to){
   const cost=options(game).cost
   try{
    act(game,action,to)
    chosen||=action==='call'&&!cost?'check':action
    runPracticeRival(game,hand.variant&&hand.variant!=='holdem'?{skills:[]}:briefs)
    error=''
   }catch(failure){error=failure.message}
   paint()
  }
  paint()
 }
 if(assigned)practice(assigned)
 else overview()
}

function openResponse(hand){
 if(!hand.order?.includes(0)||!(hand.bb>0))return null
 const index=hand.events.findIndex(event=>event.i===0&&event.a!=='post')
 const choice=hand.events[index]
 if(!choice||choice.timeout||choice.b.length||!['fold','call','raise'].includes(choice.a)||choice.cost<=0)return null
 const entries=hand.events.slice(0,index).filter(event=>!['post','fold'].includes(event.a))
 const open=entries[0]
 if(entries.length!==1||open.a!=='raise'||open.timeout||open.to<2*hand.bb||open.to>3*hand.bb)return null
 const depth=Math.min(open.stack,choice.stack)/hand.bb
 if(!(depth>=20&&depth<=60))return null
 return {index,choice,open,depth:depth<40?'20–39 BB':'40–60 BB',seat:position(hand.order,0),from:position(hand.order,open.i)}
}

function firstFlopSize(hand){
 const index=hand.events.findIndex(event=>event.b.length===3&&['raise','bet'].includes(event.a))
 const bet=hand.events[index]
 if(!bet||bet.i!==0||bet.timeout||bet.cost!==0||!(bet.pot>0&&bet.x>0&&bet.stack>bet.x))return null
 const board=bet.b,prior=hand.events.slice(0,index),order=hand.order
 if(!order)return null
 const live=order.filter(seat=>!prior.some(move=>move.a==='fold'&&move.i===seat))
 const texture=flopSizeTexture(board)
 if(!texture||live.length!==2||!live.includes(0))return null
 const checked=prior.some(move=>move.b.length===3&&move.a==='check')
 return {index,texture,checked,small:bet.x/bet.pot<1/3}
}
function flopSizeTexture(board){
 if(board.length!==3||new Set(board.map(card=>card[0])).size!==3)return null
 const suitCount=new Set(board.map(card=>card[1])).size
 return suitCount===3?'rainbow':suitCount===2?'two-tone':null
}

function decisionSkillGroups(hands,source){
 const groups=new Map(),seen=new Set()
 const add=(kind,key,context,hand,index,flag)=>{
  const keyId=kind+'/'+key
  if(!groups.has(keyId))groups.set(keyId,{kind,key,context,examples:[]})
  groups.get(keyId).examples.push({hand,index,flag})
 }
 for(const hand of hands){
  if(hand.variant&&hand.variant!=='holdem'||hand.source!==source||!hand.id||seen.has(hand.id)||!hand.order||!Array.isArray(hand.start))continue
  seen.add(hand.id)
  const response=openResponse(hand),table=groupSize(hand.order.length)
  if(response){
   const {index,choice,seat,from,depth}=response
   const context=seat+' vs '+from+' · '+depth+' · '+coachingTableLabel(table)
   const [a,b]=hand.hole.map(card=>card[0])
   if(a===b&&'QKA'.includes(a)||[a,b].sort().join('')==='AK'){
    add('threeBet',[table,seat,from,depth].join('/'),context,hand,index,choice.a!=='raise')
   }
   if(seat==='BB'&&['CO','BTN','BTN/SB','SB'].includes(from)){
    add('blind',[table,from,depth].join('/'),context,hand,index,choice.a==='fold')
   }
  }
  const stage=hand.payoutSpot?.stage
  if(stage&&position(hand.order,0)==='BB'){
   const spot=payoutDecision(hand)
   if(spot){
    const move=hand.events[spot.index]
    if(!move.b.length&&move.stack<=10*hand.bb&&position(hand.order,spot.villain)==='SB'&&
     hand.events.slice(0,spot.index).filter(e=>!['post','fold'].includes(e.a)).length===1)
     add('pressure',stage,stage,hand,spot.index,move.a==='fold')
   }
  }
  const turn=streetOpportunity(hand,4)
  if(turn){
   const flop=hand.events.filter(e=>e.b.length===3&&['bet','raise'].includes(e.a))
   if(flop.length===1&&flop[0].i===0){
    add('barrel',table+'/'+turn.checked,'After betting the flop · '+(turn.checked?'after a check':'first to act')+' · '+coachingTableLabel(table),hand,turn.index,!turn.bet)
   }
  }
  const river=streetOpportunity(hand,5)
  if(river){
   const {index,checked,bet}=river,key=table+'/'+checked
   const context='Heads-up river · '+(checked?'after a check':'first to act')+' · '+coachingTableLabel(table)
   // Only this public aggregate goes to the rival.
   add('riverBet',key,context,hand,index,bet)
   if(hand.hole?.length===2){
    const board=hand.events[index].b,{made,band,category,playsBoard}=handContribution(hand.hole,board)
    if(made>=3&&band>0)add('value',key,context,hand,index,!bet)
    if(category===0&&!playsBoard)add('bluff',key,context,hand,index,bet)
   }
  }
  const size=firstFlopSize(hand)
  if(size)add('sizing',[table,size.texture,size.checked].join('/'),
   'Unpaired '+size.texture+' flop · '+(size.checked?'after a check':'first to act')+' · '+coachingTableLabel(table),
   hand,size.index,size.small)
 }
 return [...groups.values()].map(group=>{
  const width=group.kind==='threeBet'?8:20
  const count=rows=>({n:rows.length,folds:rows.filter(spot=>spot.flag).length})
  return {...group,current:count(group.examples.slice(0,width)),prior:count(group.examples.slice(width,2*width))}
 })
}

function skillSignal(group,sample){
 if(!sample.n||['bluff','value','barrel'].includes(group.kind))return false
 if(group.kind==='threeBet')return sample.n>=4&&sample.folds>=3&&sample.folds/sample.n>=.6
 if(group.kind==='sizing')return sample.n>=12&&sample.folds/sample.n>=.75
 return sample.n>=12&&sample.folds/sample.n>=.7
}
function recentSkillBrief(hands,source){
 return skillBrief(decisionSkillGroups(hands,source))
}
function skillBrief(groups){
 return groups.filter(group=>group.kind!=='threeBet'&&skillSignal(group,group.current)).map(group=>{
  const threshold=group.kind==='sizing'?.75:.70
  const {n,folds}=group.current
  return {kind:group.kind,key:group.key,n,folds,pressure:Math.max(.2,Math.min(1,(folds/n-threshold)/(1-threshold)))}
 })
}

function adaptiveSkillMove(game,brief,rng=Math.random){
 if(!brief?.length||game.actor===0||game.done)return null
 const o=options(game),size=game.board.length
 const table=game.practiceTableGroup??groupSize(game.order.length)
 if(size===0&&o.raise&&game.bb>0&&position(game.order,0)==='BB'&&game.order.filter(seat=>!game.out[seat]).length===2){
  const from=position(game.order,game.actor)
  if(!['CO','BTN','BTN/SB','SB'].includes(from)||
   game.events.some(event=>!['post','fold'].includes(event.a)))return null
  const pressure=brief.find(item=>item.kind==='pressure'&&item.key===game.payoutSpot?.stage)
  if(pressure&&from==='SB'&&game.stacks[0]<=10*game.bb&&o.max>=game.stacks[0]+game.bet[0]&&
   game.hole[game.actor].some(card=>card[0]==='A')&&rng()<.12*pressure.pressure)
   return {...pressure,action:'raise',target:o.max}
  const depth=Math.min(game.stacks[game.actor]+game.bet[game.actor],game.stacks[0]+game.bet[0])/game.bb
  if(depth<20||depth>60)return null
  const entry=brief.find(item=>item.kind==='blind'&&item.key===[table,from,depth<40?'20–39 BB':'40–60 BB'].join('/'))
  const target=Math.round(game.bb*2.5)
  if(entry&&target>=o.min&&target<o.max&&rng()<.12*entry.pressure)return {...entry,action:'raise',target}
 }
 if(size===5&&o.cost>0&&o.cost<game.stacks[game.actor]){
  const live=game.order.filter(i=>!game.out[i])
  const moves=game.events.filter(e=>e.b.length===5),bet=moves.at(-1)
  const checked=moves.length===2&&moves[0].a==='check'&&moves[0].i===game.actor
  if(live.length!==2||!live.includes(0)||(!checked&&moves.length!==1)||bet?.i!==0||
   bet.a!=='raise'||bet.cost!==0||bet.stack<=bet.x||bet.x>bet.pot*.65)return null
  const entry=brief.find(item=>item.kind==='riverBet'&&item.key===table+'/'+checked)
  const own=game.hole[game.actor]
  if(entry&&handContribution(own,game.board).made===1&&
   own.some(c=>game.board.some(b=>c[0]===b[0]))&&rng()<.12*entry.pressure)return {...entry,action:'call'}
 }
 if(size===3&&o.cost>0&&o.cost<game.stacks[game.actor]){
  const texture=flopSizeTexture(game.board),bet=game.events.at(-1)
  if(!texture||!bet||bet.i!==0||bet.a!=='raise'||bet.cost!==0||bet.x!==o.cost||
   !(bet.pot>0&&bet.stack>bet.x&&bet.x/bet.pot<1/3))return null
  const live=game.order.filter(seat=>!game.out[seat])
  if(live.length!==2||!live.includes(0))return null
  const previous=game.events.slice(0,-1).filter(event=>event.b.length===3)
  const checked=previous.length===1&&previous[0].i===game.actor&&previous[0].a==='check'
  if(previous.length&&!checked)return null
  const entry=brief.find(item=>item.kind==='sizing'&&item.key===[table,texture,checked].join('/'))
  if(!entry)return null
  // Use the rival's own cards only to identify a plausible marginal defense.
  const own=game.hole[game.actor]
  const ranks=game.board.map(card=>card[0]).sort((a,b)=>'23456789TJQKA'.indexOf(b)-'23456789TJQKA'.indexOf(a))
  const middlePair=own.some(card=>card[0]===ranks[1])
  const flushDraw=own.some(card=>own.concat(game.board).filter(other=>other[1]===card[1]).length===4)
  if((middlePair||flushDraw)&&rng()<.12*entry.pressure)return {...entry,action:'call'}
 }
 return null
}

function streetOpportunity(hand,size){
 const index=hand.events.findIndex(e=>e.b.length===size&&e.i===0)
 if(index<0)return null
 const event=hand.events[index],prior=hand.events.slice(0,index)
 if(event.timeout||event.cost!==0||!(event.pot>0&&event.stack>0)||!['check','raise','bet'].includes(event.a))return null
 const live=hand.order.filter(i=>!prior.some(e=>e.i===i&&e.a==='fold'))
 const moves=prior.filter(e=>e.b.length===size)
 if(live.length!==2||!live.includes(0)||moves.length>1||moves.some(e=>e.timeout||e.a!=='check'))return null
 return {index,checked:!!moves.length,bet:event.a!=='check'}
}

// Closing heads-up call with hero covered. Exclude side pots and missing field data.
function payoutDecision(hand){
 const {away,prizes}=hand.payoutSpot
 if(!hand.start||!hand.order||!Array.isArray(away)||!prizes?.length||hand.order.length+away.length>15)return null
 const stacks=hand.start.slice(),live=new Set(hand.order)
 for(const [index,e] of hand.events.entries()){
  if(e.timeout)return null
  if(e.i===0&&e.cost===stacks[0]&&e.cost>0&&live.size===2&&['fold','call'].includes(e.a)){
   const villain=[...live].find(i=>i!==0)
   const paid=stacks.map((s,i)=>hand.start[i]-s)
   const matched=paid[0]+e.cost
   if(sum(paid)!==e.pot||paid[villain]<matched||paid.some((x,i)=>i!==villain&&x>matched))return null
   return {hand,index,villain,stacks:[...stacks,...away],refund:paid[villain]-matched}
  }
  if(e.a==='fold')live.delete(e.i)
  stacks[e.i]-=e.x
 }
 return null
}

function payoutLesson(stacks,villain,event,prizes,refund){
 const fold=stacks.slice(),win=stacks.slice(),lose=stacks.slice()
 fold[villain]+=event.pot
 win[villain]+=refund
 win[0]+=event.pot-refund
 lose[villain]+=event.pot+event.cost
 lose[0]=0
 const loss=prizeEquity(lose,prizes)
 const threshold=(prizeEquity(fold,prizes)-loss)/(prizeEquity(win,prizes)-loss)
 const percent=x=>(100*x).toFixed(1)+'%'
 return {threshold,tip:'Calling needs '+percent(threshold)+' wins under ICM versus '+percent(event.cost/(event.pot+event.cost-refund))+' in chips. Compare with your equity against the shoving range. Assumes no ties, unchanged other tables and equal skill.'}
}

// Validate optional metadata before it reaches the review, rival or practice engine.
function validHistoryMetadata(h){
 const amount=x=>Number.isFinite(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER
 const seats=a=>Array.isArray(a)&&a.length>=2&&a.length<=10
 const seat=i=>Number.isInteger(i)&&i>=0&&i<10
 if(h.id.length>512||!h.id||h.events.length>500||
   h.num!=null&&(!Number.isSafeInteger(h.num)||h.num<0)||
   h.bb!=null&&(!amount(h.bb)||!h.bb)||
   h.tournament!=null&&typeof h.tournament!=='string')return false
 if(h.players!=null&&(!Array.isArray(h.players)||h.players.length>10||
   !h.players.every(p=>typeof p==='string'&&p.length<=256)))return false
 for(const list of [h.start,h.awards])if(list!=null&&(!seats(list)||!list.every(amount)))return false
 if(h.order!=null&&(!seats(h.order)||!h.order.includes(0)||new Set(h.order).size!==h.order.length||
   !h.order.every(i=>seat(i)&&(!h.start||h.start[i]>0))))return false
 if(!h.events.every(e=>seat(e.i)&&(!h.order||h.order.includes(e.i))&&
   [0,3,4,5].includes(e.b.length)&&[e.x,e.stack??0,e.cost??0,e.to??0,e.pot??0].every(amount)))return false
 if(h.shown!=null&&(typeof h.shown!=='object'||Object.entries(h.shown).some(([i,cards])=>
   !seat(+i)||!Array.isArray(cards)||cards.length>(h.variant==='omaha'?4:2)||cards.some(c=>!deck().includes(c)))))return false
 if(h.returns!=null&&(!Array.isArray(h.returns)||h.returns.some(r=>!seat(r?.i)||!amount(r.x))))return false
 if(h.rival!=null&&(!Array.isArray(h.rival)||h.rival.some(s=>!Number.isInteger(s?.index)||!h.events[s.index]||
   ![3,4,5].includes(s.boardSize)||![s.n,s.folds,s.price].every(amount)||!['call','raise','fold'].includes(s.action))))return false
 if(h.payoutSpot!=null){
  const {stage,away,prizes}=h.payoutSpot
  if(!['bubble','final'].includes(stage)||!h.start||!h.order||!Array.isArray(away)||!away.every(x=>amount(x)&&x>0)||
   !Array.isArray(prizes)||!prizes.length||prizes.length>14||!prizes.every((v,i)=>amount(v)&&v>0&&(!i||prizes[i-1]>=v))||
   (stage==='bubble'?away.length+h.order.length!==prizes.length+1:away.length!==0))return false
 }
 return true
}

if(typeof module!=='undefined'&&module.exports)module.exports.prizeEquity=typeof prizeEquity==='function'?prizeEquity:require('./poker.js').prizeEquity

// Anonymous summaries can cross from the Friends tab to Training without
// transferring a history archive, seat credentials, names or private cards.
function trendStore(mode,work){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('river_ev_training',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('hands',{keyPath:'id'})
  request.onerror=()=>reject(request.error)
  request.onsuccess=()=>{
   const db=request.result
   try{
    const tx=db.transaction('hands',mode),result=work(tx.objectStore('hands'))
    tx.oncomplete=()=>resolve(result?.result)
    tx.onabort=()=>reject(tx.error)
   }catch(e){reject(e)}
   finally{db.close()}
  }
 })
}
function mistakeLabel(e,chosen,best){
  const streetName=['Preflop','','','Flop','Turn','River'][e.b.length]
  const leak=chosen.fold?best.aggressive?'Folding instead of raising':'Folding instead of calling':best.fold?chosen.aggressive?'Raising instead of folding':'Calling instead of folding':
   chosen.aggressive&&best.aggressive?chosen.x>best.x?'Betting too large':'Betting too small':
   chosen.aggressive?'Betting instead of '+(best.x?'calling':'checking'):
   chosen.x?'Calling instead of raising':'Checking instead of betting'
  return streetName+' · '+leak
}
const reviewVersion=16
function tournamentDates(ledger,now=Date.now()){
 const dates=new Map()
 const valid=t=>Number.isSafeInteger(t)&&t>0&&t<=now+60000
 for(const row of ledger){
  const t=Date.parse(row.date)
  if(row.id&&valid(t)&&(row.kind==='entry'||row.kind==='result'&&!dates.has(row.id)))
   dates.set(row.id,t)
 }
 return (record,hand)=>{
  if(valid(hand?.playedAt)&&hand.playedAt!==record.played)return {...record,played:hand.playedAt,tournamentDate:false}
  if(valid(record.played))return record
  const id=record.source==='Friends'?'riverResult.'+(hand?.tournament||/^friends-([a-f0-9]{48})-/.exec(record.id)?.[1]):hand?.tournament
  return dates.has(id)?{...record,played:dates.get(id),tournamentDate:true}:record
 }
}
function trainingHandSummary(hand){
 const {all,mistakes}=rankedDecisions([hand])
 const source=hand.source==='Practice'?'Solo':'Friends'
 const played=Number.isSafeInteger(hand.playedAt)&&hand.playedAt>0&&hand.playedAt<=Date.now()+60000?hand.playedAt:0
 const rows=mistakes.map(({index,model,loss})=>{
  const e=hand.events[index],{chosen,best}=model
  const label=mistakeLabel(e,chosen,best),streetName=label.split(' · ')[0]
  const moves=model.moves.slice().sort((a,b)=>a.x-b.x)
  const context=decisionHolding(hand,e)+' against '+model.opponents+' opponent'+(model.opponents===1?'':'s')+
   '. Estimated showdown equity '+evPercent(model.equity)+'. Pot '+e.pot+' chips · '+(e.cost?'Call '+e.cost:'Free to check')+
   (Number.isFinite(e.stack)?' · Stack '+e.stack:'')+'.'
  const setup=model.benchmark?model.benchmark.to+' vs '+model.benchmark.from+' · '+hand.bb+' chips per BB · '+(model.benchmark.bba?'BB ante':'no ante')+'. ':''
  const ladder=model.ladder
  const payout=ladder?(model.standard?' Assumed payouts ':' Payouts ')+ladder.prizes.join('/')+' units. Starting stacks '+hand.start.join('/')+(ladder.away.length?' · Other tables '+ladder.away.join('/'):'')+'.':''
  const prompt=source+' hand '+(hand.num??'—')+' · '+streetName+'. '+setup+context+payout+' Which action would you take using '+(model.icm?'ICM EV ('+model.icm+' remaining)':'chip EV')+'?'
  const detail=best.label+' gains '+evNumber(loss/hand.bb)+' BB'+(model.icm?' in payout value':'')+' over '+chosen.label+'. '+quizReason(hand,index,model)
  return {label,entryLoss:payoutLoss(model,chosen),loss:loss/hand.bb,prizeLoss:model.icm?loss/model.scale:null,chosen:chosen.label,best:best.label,context,
   quiz:[prompt,moves.map(m=>m.label),moves.indexOf(best),detail,null,hand.id+'/'+index,moves.flatMap((m,i)=>m.near?[i]:[]),moves.map(m=>decisionCredit(model,m))]}
 })
 // Count each decision once per possible mistake, even if hero played it well.
 const opportunities={}
 for(const {model,index} of all){
  if(!model)continue
  const labels=new Set()
  for(const action of model.moves)for(const alternative of model.moves){
   if(action!==alternative)labels.add(mistakeLabel(hand.events[index],action,alternative))
  }
  for(const label of labels)opportunities[label]=(opportunities[label]||0)+1
 }
 const {stage,stack}=readinessContext(hand)
 return {readSignature:readSignature(hand),reads:all.filter(r=>r.model?.responseShift).length,evVersion:reviewVersion,id:hand.id,source,played,rows,
  event:hand.tournament,credit:sum(all.filter(r=>r.model).map(r=>decisionCredit(r.model))),assumed:all.filter(r=>r.model?.standard&&r.model.icm).length,opportunities,stage,stack,priced:all.filter(r=>r.model?.icm).length,n:all.filter(r=>r.model).length,skipped:all.filter(r=>!r.model).length}
}
async function cacheFriendTraining(hand){
 if(!hand)return
 await prepareDecisions(hand)
 const record=trainingHandSummary(hand)
 if(record.n||record.skipped)await trendStore('readwrite',s=>s.put(record))
}
function tournamentTrends(records,filter='All'){
 const days=new Map(),groups=new Map(),sources=new Map(),spots=[]
 const empty=()=>({n:0,count:0,loss:0,skipped:0})
 const total=empty()
 for(const hand of records){
  if(filter!=='All'&&filter!==hand.source)continue
  const day=hand.played?new Date(hand.played+330*60000).toISOString().slice(0,10):''
  if(!days.has(day))days.set(day,empty())
  if(!sources.has(hand.source))sources.set(hand.source,empty())
  const loss=hand.rows.reduce((sum,r)=>sum+r.loss,0)
  for(const stats of [total,days.get(day),sources.get(hand.source)]){
   stats.n+=hand.n;stats.skipped+=hand.skipped;stats.loss+=loss;stats.count+=hand.rows.length
  }
  for(const row of hand.rows){
   const spot={...row,source:hand.source,played:hand.played,day}
   spots.push(spot)
   if(!groups.has(row.label))groups.set(row.label,{label:row.label,loss:0,prizeLoss:0,entryLoss:0,count:0,examples:[]})
   const group=groups.get(row.label)
   group.entryLoss+=row.entryLoss||0;group.loss+=row.loss;group.prizeLoss+=row.prizeLoss||0;group.count++;group.examples.push(spot)
  }
 }
 const daily=[...days].filter(([date,d])=>date&&d.n).sort(([a],[b])=>b.localeCompare(a))
 for(const [,d] of daily)d.rate=100*d.loss/d.n
 const patterns=[...groups.values()].sort((a,b)=>b.prizeLoss-a.prizeLoss||b.loss-a.loss)
 for(const p of patterns)p.examples.sort((a,b)=>(b.prizeLoss||0)-(a.prizeLoss||0)||b.loss-a.loss)
 return {total,sources,daily,undated:days.get(''),patterns,spots}
}
// Older saved quizzes used a single alternate answer index.
function alsoAccepted(question,index){
 const alt=question[6]
 return Array.isArray(alt)?alt.includes(index):Number.isInteger(alt)&&alt===index
}
function tournamentRetries(records,sessions,day,existing=[]){
 const used=new Set(existing.map(q=>q[5]).filter(Boolean))
 for(const [k,session] of Object.entries(sessions||{})){
  if(+k>=day)continue
  session.review.forEach((q,i)=>{if(q[5]&&(session.answers[i]===q[2]||alsoAccepted(q,session.answers[i])))used.add(q[5])})
 }
 const picks=[]
 for(const source of ['Solo','Friends']){
  const recent=records.filter(h=>h.source===source&&h.n).sort((a,b)=>b.played-a.played).slice(0,200)
  const {patterns}=tournamentTrends(recent)
  const ranked=patterns.filter(p=>p.count>1).concat(patterns.filter(p=>p.count===1))
  for(const pattern of ranked){
   const spot=pattern.examples.find(r=>!used.has(r.quiz[5]))
   if(spot){picks.push(spot.quiz);break}
  }
 }
 return picks
}

// Six-max Hold'em cases. Play the setup through the regular engine so every
// position, minimum raise, pot and effective stack is legal at decision time.
const practiceSeats=['Button','Small blind','Big blind','UTG','Hijack','Cutoff']
function patternDeal(pattern,number){
 const [streetName,leak]=pattern.label.split(' · ')
 const size={Preflop:0,Flop:3,Turn:4,River:5}[streetName]
 const example=pattern.examples[number%pattern.examples.length]
 const free=example.chosen==='Check'||example.best==='Check'||example.chosen.startsWith('Bet ')
 const sizing=leak.startsWith('Betting too')
 const pick=a=>a[Math.floor(Math.random()*a.length)]
 const facingOpen=!size&&!free&&!sizing
 const depths=pattern.depths||(facingOpen?[40,20,80,30,60,15,40]:[24,55,16,80,35,45,20])
 const depth=depths[number%depths.length]
 const steal=!size&&leak==='Folding instead of raising'&&number%2===0
 const hero=steal?0:!size&&free?2:[0,2,5,1][number%4]
 const game=tournament(depth,0,6),start=game.stacks.slice()
 game.button=(11-hero)%6
 const study=facingOpen&&number%7!==6
 deal(game,20,study&&[0,2,3,5].includes(number%7)?'bba':0)
 const villainPos=study?(hero===5?4:hero===2?pick([0,1]):pick([4,5])):hero===5?pick([3,4]):hero===0?pick([3,4,5]):pick([3,4,5,0])
 const villain=game.order[villainPos]
 const open=study?[47,44,44,42,50,40][number%7]:pick([40,45,50,60])
 const targetCall=leak.endsWith('of calling')
 const shove=!study&&!free&&!sizing&&(targetCall||leak==='Calling instead of folding')&&Math.random()<.4
 // The opener acts before us. When defending the big blind the action closes.
 while(game.actor!==0){
  if(steal||game.actor!==villain)act(game,'fold')
  else if(!size&&free)act(game,'call')
  else act(game,'raise',!size&&shove?options(game).max:open)
 }
 if(size){
  act(game,'call')
  while(!game.board.length)act(game,'fold')
  while(game.board.length<size)act(game,'call')
  if(free){
   if(game.actor!==0)act(game,'call')
  }else{
   if(game.actor===0)act(game,'call')
   const bet=shove?options(game).max:Math.round(sum(game.paid)*pick(number%2?[.33,.5,.75,1,1.25]:[.5,.75]))
   act(game,'raise',bet)
  }
 }
 const {cost,min,max,raise}=options(game)
 const pot=sum(game.paid),index=game.events.length
 const large=leak==='Betting too large'
 const extra=large?1.5:leak==='Betting too small'?0.22:null
 const target=extra&&raise?Math.min(max,Math.max(min,game.high+Math.round((pot+cost)*extra))):0
 const e={i:0,b:game.board.slice(),cost,pot,stack:game.stacks[0],a:target?'raise':cost?'call':'check',x:target?target-game.bet[0]:cost}
 if(target)e.to=target
 const hand={bb:game.bb,hole:game.hole[0],board:e.b,start,order:game.order,events:[...game.events,e]}
 hand.equityField={prizes:[50,30,20],away:[]}
 let tendency=''
 if(steal||size&&free){
  const tight=number%4<2
  hand.dealReads=start.map(()=>({}))
  if(steal){
   hand.dealReads[game.order[1]].coldFold=tight?.1:-.2
   hand.dealReads[game.order[2]].blindFold=tight?.25:-.2
   tendency=tight?'Both blinds frequently fold to small opens.':'Both blinds defend small opens widely.'
  }else{
   hand.dealReads[villain][size+'small']=tight?.23:-.16
   tendency=tight?'This opponent often folds to bets up to half pot on this street.':'This opponent rarely folds to bets up to half pot on this street.'
  }
 }
 return {hand,index,depth,hero,villainPos,leak,streetName,tendency}
}
function patternBaseline(model,leak){
 const raises=model.moves.filter(m=>m.aggressive).sort((a,b)=>a.x-b.x)
 if(leak.startsWith('Folding'))return model.moves.find(m=>m.fold)
 if(leak.startsWith('Calling')||leak.startsWith('Checking'))return model.moves.find(m=>!m.aggressive&&!m.fold)
 if(leak==='Betting too large')return raises.at(-1)
 return raises[0]
}
function patternResult(previous,spot,choice,now=Date.now()){
 const {model,base,hand}=spot
 const hit=acceptsMove(model,choice)
 const saved=(choice.ev-base.ev)/hand.bb
 const lost=hit?0:(model.best.ev-choice.ev)/hand.bb
 const recent=[...(previous?.recent||[]),Number(hit)].slice(-20)
 return {points:(previous?.points??previous?.hits??0)+decisionCredit(model,choice),entrySaved:(previous?.entrySaved||0)+payoutLoss(model,base)-payoutLoss(model,choice),firstPractice:previous?.firstPractice||now,n:(previous?.n||0)+1,hits:(previous?.hits||0)+Number(hit),recent,
  saved:(previous?.saved||0)+saved,lost:(previous?.lost||0)+lost,
  lastHole:hand.hole.slice().sort().join(''),streak:hit?(previous?.streak||0)+1:0}
}

function patternMastered(score){
 return score?.recent?.length>=10&&sum(score.recent.slice(-10))>=8&&!score.rebuilding
}
function schedulePattern(score,updated,today){
 // Older scores have no dates. Give those mastered patterns a check right away.
 const due=patternMastered(score)&&(score.due??today)<=today
 const rebuilding=(score?.rebuilding||due&&!updated.streak)&&updated.streak<3
 const result={...updated,rebuilding:!!rebuilding}
 if(patternMastered(result))result.due=due||!patternMastered(score)?today+3:score.due
 return result
}
// Keep game types separate. Older Friends summaries may lack legal-action
// counts. In that case use all scored decisions on BOTH sides for that source.
function practiceImpact(records,label,score){
 if(!score?.firstPractice)return []
 return ['Solo','Friends'].map(source=>{
  const hands=records.filter(h=>h.source===source&&h.played&&h.n)
  const matched=hands.every(h=>h.opportunities)
  const empty=()=>({n:0,loss:0,misses:0})
  const before=empty(),after=empty()
  for(const h of hands){
   // Tournament dates cannot order two events on the same Colombo day.
  if(h.tournamentDate&&Math.floor((h.played+19800000)/86400000)===Math.floor((score.firstPractice+19800000)/86400000))continue
  const sample=h.played<score.firstPractice?before:after
   sample.n+=matched?h.opportunities[label]||0:h.n
   for(const row of h.rows)if(row.label===label){
    sample.loss+=row.loss
    sample.misses++
   }
  }
  for(const s of [before,after])s.rate=s.n?100*s.loss/s.n:null
  const ready=Math.min(before.n,after.n)>=10
  const change=before.n&&after.n?after.rate-before.rate:null
  return {source,matched,before,after,change,ready}
 })
}
function dailyPatterns(records,scores={},today,day=today){
 const {patterns}=tournamentTrends(records)
 const festival=day>=12
 const short=day>=7&&day<=10||day===18
 const depths=short?[15,22,18,30]:festival?[20,40,25,60]:day===11?[60,30,18,40]:[40,65,30,80]
 const active=[],checks=[]
 for(const p of patterns){
  const score=scores[p.label]
  const results=practiceImpact(records,p.label,score).filter(r=>r.ready)
  const repeat=results.filter(r=>r.after.misses>=2&&r.change>=0).sort((a,b)=>b.after.loss-a.after.loss)[0]
  const improving=results.length&&results.every(r=>r.change<0)
  if(repeat){
   p.reason=repeat.source+' · '+repeat.after.misses+' repeats after practice · '+evNumber(repeat.after.loss)+' BB lost'
   p.priority=2
  }else{
   p.priority=improving?0:1
   p.reason=improving?'Lower loss rate · maintenance':p.entryLoss?'Estimated prize EV missed · '+p.entryLoss.toFixed(3)+' entries':p.prizeLoss?'Estimated payout EV missed · '+(p.prizeLoss/100).toFixed(2)+' virtual cash':'Recurring loss · BB estimate'
  }
  if(patternMastered(score)&&!repeat){
   if((score.due??today)<=today)checks.push(p)
  }else if(p.count>=2)active.push(p)
 }
 active.sort((a,b)=>b.priority-a.priority||b.entryLoss-a.entryLoss||b.prizeLoss-a.prizeLoss||b.loss-a.loss)
 checks.sort((a,b)=>(scores[a.label].due??today)-(scores[b.label].due??today))
 // Store just the action templates, so resuming never requires tournament history.
 function drill(p,check){
  const examples=p.examples.slice(0,4).map(({chosen,best})=>({chosen,best}))
  return {label:p.label,loss:p.loss,examples,check,depths,reason:check?'Scheduled retention check':p.reason}
 }
 const work=active.slice(0,festival?1:2).flatMap(p=>festival?[drill(p,false)]:[drill(p,false),drill(p,false)])
 if(!festival&&active.length>2){
  const rotation=active.slice(2,5)
  work.push(drill(rotation[((day%rotation.length)+rotation.length)%rotation.length],false))
 }
 return [...checks.slice(0,1).map(p=>drill(p,true)),...work]
}

function readinessContext(hand){
 const depth=hand.start?.[0]/hand.bb
 const stack=depth>0?depth<=15?'≤15 BB':depth<=30?'>15–30 BB':depth<=60?'>30–60 BB':'>60 BB':'Unknown'
 const f=hand.fieldAtDeal
 const stage=f?f.left===2?'Heads-up':f.paid>0&&f.left===f.paid+1?'Bubble':f.final?'Final table':
  f.left<=f.paid?'In the money':f.left>f.entries/2?'Early':'Later':
  hand.payoutSpot?.stage==='bubble'?'Bubble':hand.payoutSpot?.stage==='final'?'Final table':'Unknown'
 return {stage,stack}
}
// Anchor daily snapshots to Colombo midnight, including days before day zero.
// Audit agreement only. The profitable bot exploit scored lower than control.
function playScore(b){
 return b.n?Math.round(100*b.hits/b.n):null
}
function pressureQuiz(day){
 if(day%6===3||day%6===4){
  const tight=day%6===3,fold=tight?42:18
  return ['Heads-up on the river. The pot is 10 BB. Your opponent folds to small bets about '+fold+'% of the time. Your missed draw never wins at showdown. Which line earns more chips?',
   ['Check','Bluff 3.5 BB'],Number(tight),'A 3.5 BB bluff needs 25.9% folds. With '+fold+'% folds it earns '+(tight?'+2.17':'−1.07')+' BB on average. Checking earns zero. Reassess if opponents adjust or a payout jump makes chip risk more expensive.']
 }

 const [risk,pot,spot]=[[2,2.5,'Unopened button with a big blind ante'],[3.5,10,'Heads-up after a check on the river'],[2,1.5,'Unopened cutoff without antes']][day%3]
 const rate=(100*risk/(risk+pot)).toFixed(1)+'%'
 const choices=['20%','70%']
 choices.splice(day%3,0,rate)
 return [spot+'. Risk '+risk+' BB to win '+pot+' BB. If you lose the bet whenever called or raised, how often must everyone fold to break even in chips?',choices,day%3,
 'Risk ÷ (risk + pot) = '+rate+'. Compare with how often all opponents fold together. Tighten up against frequent defenders. This ignores showdown equity, future bets and payout pressure.']
}
function seriesReadiness(records,practice,day){
 const bucket=()=>({n:0,hits:0,lost:0,credit:0,reads:0,entryLoss:0,assumed:0,priced:0,prizeLoss:0,prizeLeaks:new Map(),leaks:new Map()})
 const sources={Training:bucket(),Solo:bucket(),Friends:bucket()}
 const groups=labels=>Object.fromEntries(labels.map(label=>[label,bucket()]))
 const stages=groups(['Early','Later','Bubble','In the money','Final table','Heads-up','Unknown'])
 const stacks=groups(['≤15 BB','>15–30 BB','>30–60 BB','>60 BB','Unknown'])
 const start=Date.UTC(2026,11,29)+(day-13)*86400000-330*60000
 for(let i=day-13;i<=day;i++){
  const log=practice?.[i]
  if(log){sources.Training.n+=log.n;sources.Training.hits+=log.hits;sources.Training.credit+=log.hits}
 }
 const overall=bucket()
 for(const h of records){
  if(!h.n||!h.played||h.played<start||h.played>=start+14*86400000)continue
  for(const b of [overall,sources[h.source],stages[h.stage]||stages.Unknown,stacks[h.stack]||stacks.Unknown]){
   b.reads+=h.reads||0
   b.credit+=h.credit??(h.n-h.rows.length);b.assumed+=h.assumed||0
   b.n+=h.n;b.hits+=h.n-h.rows.length;b.priced+=h.priced||0
   for(const r of h.rows){
    b.entryLoss+=r.entryLoss||0;b.lost+=r.loss
    if(r.entryLoss){
     b.prizeLoss+=r.prizeLoss||0
     b.prizeLeaks.set(r.label,(b.prizeLeaks.get(r.label)||0)+r.entryLoss)
    }
    b.leaks.set(r.label,(b.leaks.get(r.label)||0)+r.loss)
   }
  }
 }
 for(const b of [overall,...Object.values(sources),...Object.values(stages),...Object.values(stacks)]){
  b.score=b===sources.Training&&b.n?Math.round(100*b.credit/b.n):playScore(b)
  b.prizeTop=[...b.prizeLeaks].sort((a,b)=>b[1]-a[1])[0]
  b.top=[...b.leaks].sort((a,b)=>b[1]-a[1])[0]
 }
 let provisional=!overall.n||overall.priced<overall.n
 for(const [name,b] of Object.entries(sources)){
  b.share=name==='Training'||!overall.n?0:b.n/overall.n
  b.needed=name==='Training'?0:Math.max(0,30-b.n)
  if(b.needed)provisional=true
 }
 return {score:overall.score??sources.Training.score,provisional,sources,stages,stacks,overall}
}
