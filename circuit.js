// Tournament rules. Money is always integer virtual cents. Chips never convert to cash.
const BLINDS=[20,30,40,60,80,100,150,200,300,400,600,800,1000,1500,2000,3000,4000,6000,8000,10000,15000,20000,30000,40000,60000,80000,100000,150000,200000,300000]
const entrant=id=>id?botIdentity(id-1).name:'You'
function blindInfo(f,level=f.level){
 const bb=BLINDS[Math.min(level-1,BLINDS.length-1)]
 return {level,bb,sb:bb/2,ante:f.antes==='bba'?bb:f.antes&&level>=3?Math.round(bb/10):0}
}
function eventTerms(seats,tables,stake){
 if(![8,9].includes(seats)||![1,2,3,5,10].includes(tables)||!Number.isSafeInteger(stake)||stake<0||stake>10000000)throw Error('Invalid event settings')
 const entries=seats*tables,fee=Math.round(stake*.10),pool=stake*entries
 const paid=tables===1?3:Math.max(4,Math.ceil(entries*.15))
 const weights=tables===1?[50,30,20]:Array.from({length:paid},(_,i)=>1/Math.pow(i+1,.88))
 const prizes=weights.map(w=>Math.floor(pool*w/sum(weights)))
 prizes[0]+=pool-sum(prizes)
 return {entries,tables,seats,stake,fee,cost:stake+fee,pool,prizes}
}
function wallet(opening=100000){
 return {opening,balance:opening,limit:2,ledger:[]}
}
function bookCash(w,kind,amount,details={}){
 if(!Number.isSafeInteger(amount)||amount+w.balance<0||!Number.isSafeInteger(amount+w.balance))throw Error('Insufficient virtual cash or invalid amount')
 w.balance+=amount
 w.ledger.unshift({...details,kind,amount,balance:w.balance,date:new Date().toISOString()})
}
function cashStats(w){
 const results=w.ledger.filter(x=>x.kind==='result')
 const entries=sum(results.map(x=>x.cost)),gross=sum(results.map(x=>x.amount))
 let peak=w.opening,drawdown=0,equity=w.opening
 for(const row of w.ledger.slice().reverse()){
  if(row.kind==='fund'){equity+=row.amount;peak+=row.amount}
  if(row.kind!=='result')continue
  equity+=row.amount-row.cost
  peak=Math.max(peak,equity)
  drawdown=Math.max(drawdown,peak-equity)
 }
 return {results,entries,gross,net:gross-entries,drawdown,roi:entries?(sum(results.filter(x=>x.cost).map(x=>x.amount))-entries)/entries:null}
}
function enterEvent(w,settings){
 const {seats,tables,stake,depth,seconds,antes,breaks}=settings
 const terms=eventTerms(seats,tables,stake)
 if(![20,50,100].includes(depth)||!Number.isInteger(seconds)||seconds<=0)throw Error('Invalid stack or level duration')
 const id=crypto.randomUUID()
 const f={...terms,format:settings.format,id,remaining:terms.entries,level:1,seconds,elapsed:0,total:0,antes,breaks,
  intermission:0,breakDue:false,outs:[],moves:0,news:[],others:[],totalChips:terms.entries*depth*20}
 function build(t){
  const game=tournament(depth,0,seats)
  game.number=t+1
  game.ids=Array.from({length:seats},(_,i)=>t*seats+i)
  game.types=game.ids.map(id=>id?botIdentity(id-1).type:0)
  return game
 }
 const home=build(0)
 for(let i=1;i<tables;i++)f.others.push(build(i))
 home.field=f
 bookCash(w,'entry',-terms.cost,{id,entries:f.entries,fee:f.fee})
 return home
}
function closeEntry(game,w,place,prize,exit=false){
 const f=game.field
 if(f.result)return
 if(w.ledger.some(x=>x.id===f.id&&x.kind==='result'))throw Error('This tournament has already settled.')
 const details={id:f.id,place,entries:f.entries,cost:f.cost,fee:f.fee,exit,hands:game.num,elapsed:f.total}
 bookCash(w,'result',prize,details)
 f.result={...details,prize,profit:prize-f.cost}
 game.finished=true
}
function tickLevel(f,seconds){
 if(!Number.isFinite(seconds)||seconds<=0||f.result||f.breakDue)return
 if(f.intermission){
  f.intermission=Math.max(0,f.intermission-seconds)
  return
 }
 f.total+=seconds
 f.elapsed+=seconds
 while(f.elapsed>=f.seconds&&f.level<BLINDS.length){
  f.elapsed-=f.seconds
  if(f.breaks&&f.level%4===0){f.breakDue=true;f.elapsed=0}
  f.level++
 }
}
// Free practice uses the same payout proportions as a paid event. This
// ladder is only for bot decisions and never enters the player's wallet.
function botLadder(f){
 return f.pool?f.prizes:eventTerms(f.seats,f.tables,10000).prizes
}
function soloContext(home,t){
 prepareContest(t,t.ids.map(id=>id==null?'':entrant(id)),botLadder(home.field),
  otherStacks(tablesOf(home),t),t.number)
}
// Finish a busted player's event on a private copy. No ledger writes,
// clock changes, new player history or mutations to the live tables.
function* soloBotFinish(game){
 const source=game.field
 if(!source.result||source.result.exit)return
 const copy=t=>{
  const {field,observations,plans,notes,rival,...table}=t
  return structuredClone(table)
 }
 const home=copy(game),f=home.field={...source,others:source.others.map(copy),
  book:structuredClone(source.book||{}),outs:source.outs.slice(),news:[],
  result:null,breaks:false,breakDue:false,intermission:0}
 home.simulating=true
 const simulated=f.remaining>1
 rankOuts(home,null,tablesOf(home))
 while(f.remaining>1){
  balance(home)
  tickLevel(f,25)
  for(const t of tablesOf(home))startRound(t,f)
  for(const t of tablesOf(home)){
   soloContext(home,t)
   while(!t.done){bot(t);yield}
  }
  rankOuts(home,null,tablesOf(home))
 }
 const standings=f.outs.map(p=>({name:entrant(p.id),place:p.place}))
 for(const t of tablesOf(home))for(const i of t.order)if(t.stacks[i])standings.push({name:entrant(t.ids[i]),place:1})
 return {...botFinalists(f.book,standings),simulated}
}
function startRound(t,f){
 t.handLevel=f.level
 t.initial=t.stacks.slice()
 t.wait=600+Math.random()*1400
 const level=blindInfo(f)
 t.variant=gameAt(f.format,f.level)
 deal(t,level.bb,f.antes==='bba'?'bba':level.ante)
 const next=blindInfo(f,f.level+1),bba=f.antes==='bba'
 t.blindClock={left:f.seconds-f.elapsed,next:next.bb,bba,ante:bba?0:level.ante,nextAnte:bba?0:next.ante}
}
function tablesOf(home){return [home,...home.field.others]}
function fieldCount(t){return t.stacks.filter(v=>v>0).length}
function reportField(f,message){
 f.news.unshift(message)
 if(f.news.length>18)f.news.length=18
}
// Keep player IDs permanent across table changes. Before reusing a seat,
// detach that player's observations from the seat and store notes by identity.
function swapReadSeat(home,seat,from,to){
 const obs=home.observations
 const rename=(oldKey,newKey)=>{
  for(const h of obs){
   if(!h.order.includes(oldKey))continue
   h.order=h.order.map(v=>v===oldKey?newKey:v)
   h.events=h.events.map(e=>e.i===oldKey?{...e,i:newKey}:e)
   for(const dict of [h.shown,h.predictions]){
    if(dict&&oldKey in dict){dict[newKey]=dict[oldKey];delete dict[oldKey]}
   }
  }
  for(const dict of [home.notes,home.plans]){
   if(dict&&oldKey in dict){dict[newKey]=dict[oldKey];delete dict[oldKey]}
  }
 }
 if(from!=null)rename(seat,1000+from)
 if(to!=null)rename(1000+to,seat)
 if(home.lastRead===seat)home.lastRead=0
}
function transfer(home,src,dst){
 const open=dst.stacks.findIndex((x,i)=>!x&&(dst!==home||home.simulating||i!==0))
 // Move a player approaching the big blind. Keep the user's seat fixed.
 // Several tables can close before another hand is dealt. Include
 // incoming players absent from the previous hand's order as a fallback.
 const eligible=i=>src.stacks[i]&&(src!==home||home.simulating||i!==0)
 const candidates=src.order.filter(eligible)
 if(!candidates.length)for(const seat of src.stacks.keys())if(eligible(seat))candidates.push(seat)
 const i=candidates[Math.min(3,candidates.length-1)]
 if(open<0||i===undefined)throw Error('Invalid table transfer')
 const pid=src.ids[i]
 if(src===home&&!home.simulating)swapReadSeat(home,i,pid,null)
 if(dst===home&&!home.simulating)swapReadSeat(home,open,dst.ids[open],pid)
 if(dst.rivalStats){
  dst.rivalStats[open]=src.rivalStats?.[i]??null
  if(src.rivalStats)src.rivalStats[i]=null
 }
 dst.ids[open]=pid;dst.types[open]=src.types[i];dst.stacks[open]=src.stacks[i]
 src.stacks[i]=0;src.ids[i]=null
 home.field.moves++
 reportField(home.field,entrant(pid)+' moved from table '+src.number+' to '+dst.number)
}
function balance(home){
 const f=home.field
 const need=Math.ceil(f.remaining/f.seats)
 while(f.others.length+1>need){
  const source=f.others.slice().sort((a,b)=>fieldCount(a)-fieldCount(b))[0]
  f.others=f.others.filter(t=>t!==source)
  while(fieldCount(source))transfer(home,source,tablesOf(home).sort((a,b)=>fieldCount(a)-fieldCount(b))[0])
  reportField(f,'Table '+source.number+' closed'+(!f.others.length?' · Final table':''))
 }
 const sorted=()=>tablesOf(home).sort((a,b)=>fieldCount(a)-fieldCount(b))
 let list=sorted()
 while(fieldCount(list.at(-1))-fieldCount(list[0])>1){
  transfer(home,list.at(-1),list[0])
  list=sorted()
 }
}
function openRound(home){
 const f=home.field
 if(f.result||f.intermission||f.breakDue)throw Error('Not ready to deal')
 if(home.rival)for(const t of tablesOf(home))t.rivalStats??=[]
 if(home.num&&f.others.every(t=>t.done))balance(home)
 const stage=f.remaining===f.prizes.length+1?'bubble':!f.others.length&&f.remaining>=3?'final':null
 home.fieldAtDeal={entries:f.entries,left:f.remaining,paid:f.pool>0?f.prizes.length:0,final:!f.others.length}
 home.payoutSpot=null
 if(stage&&f.pool>0){
  // At a hand-for-hand boundary the other tables are settled.
  const away=f.others.flatMap(t=>t.stacks.filter(Boolean))
  if(f.others.every(t=>!t.num||t.done)&&away.length+fieldCount(home)===f.remaining)
   home.payoutSpot={stage,away,prizes:f.prizes.slice()}
 }
 for(const t of tablesOf(home))if(!t.num||t.done)startRound(t,f)
 for(const t of tablesOf(home))soloContext(home,t)
 home.equityField=f.pool&&!home.payoutSpot?{prizes:f.prizes.slice(),away:home.contest.away.slice()}:null
}
function bubble(f){
 return f.pool>0&&f.others.length>0&&f.remaining===f.prizes.length+1
}
function regroup(home){
 const f=home.field,sizes=tablesOf(home).map(t=>t.processed===t.num?fieldCount(t):t.order.length)
 return f.breakDue||bubble(f)||Math.ceil(f.remaining/f.seats)<sizes.length||Math.max(...sizes)-Math.min(...sizes)>1||Math.min(...sizes)<2
}
function moveRivals(home,dt){
 const f=home.field
 if(!f||f.result||home.saved||home.done)return
 for(const t of f.others){
  t.wait-=dt
  while(t.wait<=0){
   if(t.done){
    if(!bubble(f))rankOuts(home,null,[t])
    if(regroup(home))break
    const lag=t.wait
    startRound(t,f);soloContext(home,t);t.wait+=lag
    continue
   }
   const delay=botDelay(t),before=t.board.length
   bot(t)
   t.wait+=delay+500
   for(const street of [3,4,5])if(before<street&&street<=t.board.length)t.wait+=streetDelay(street,t.done)
   if(t.done)t.wait+=4000
   if(t.done&&!bubble(f))rankOuts(home,null,[t])
  }
 }
}
// A hand-for-hand barrier prevents moving anyone in the middle of a pot.
// Multiple busts are ranked by their stacks at the start of the hand.
// Equal stacks share the relevant prizes, odd cents go to the lower ID.
function finishRound(home,w){
 const f=home.field
 if(f.roundSettled===home.num||!home.done)return
 if(!bubble(f))rankOuts(home,null,f.others.filter(t=>t.done))
 if(regroup(home))rankOuts(home,w,tablesOf(home))
 else {
  rankOuts(home,w,[home])
  if(!f.result&&regroup(home))rankOuts(home,w,f.others)
 }
 f.roundSettled=home.num
 if(f.remaining===1&&home.stacks[0])closeEntry(home,w,1,f.prizes[0])
 home.finished=!!f.result
 if(f.breakDue&&!home.finished){f.intermission=30;f.breakDue=false}
}
function rankOuts(home,w,rooms){
 const f=home.field,busts=[]
 for(const t of rooms){
  if(t.processed===t.num)continue
  t.processed=t.num
  while(!t.done)bot(t)
  collectBotPots(f.book??={},t,!!home.simulating)
  if(t.rivalStats)observeRivals(t)
  for(const i of t.order)if(!t.stacks[i])busts.push({id:t.ids[i],start:t.initial[i],table:t.number})
 }
 busts.sort((a,b)=>a.start-b.start||a.id-b.id)
 while(busts.length){
  const same=busts.filter(p=>p.start===busts[0].start)
  busts.splice(0,same.length)
  const last=f.remaining,place=last-same.length+1
  const shared=sum(f.prizes.slice(place-1,last))
  f.remaining-=same.length
  same.forEach((p,j)=>{
   const prize=Math.floor(shared/same.length)+Number(j<shared%same.length)
   f.outs.unshift({...p,prize,place,hand:home.num})
   reportField(f,entrant(p.id)+' out · #'+place+' · Table '+p.table)
   if(p.id===0)closeEntry(home,w,place,prize)
  })
 }
}

if(typeof module!=='undefined')module.exports={BLINDS}
