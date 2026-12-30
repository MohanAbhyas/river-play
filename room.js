const roomEngine=typeof module!=='undefined'&&module.exports
 ? require('./poker.js')
 : {humanTurnMs,prepareContest,otherStacks,collectBotPots,botFinalists,observeAggression,observeRivals,botIdentity,botDelay,streetDelay,formats,gameAt,tournament,deal,bot,act,options}
const roomBlinds=typeof module!=='undefined'&&module.exports?require('./circuit.js').BLINDS:BLINDS
// Shared by the LAN server and the browser host.
const roomKey=()=>Array.from(globalThis.crypto.getRandomValues(new Uint8Array(24)),byte=>byte.toString(16).padStart(2,'0')).join('')
function roomRandomInt(min,max){
 if(max===undefined){max=min;min=0}
 const range=max-min,limit=2**32-(2**32%range),sample=new Uint32Array(1)
 do{globalThis.crypto.getRandomValues(sample)}while(sample[0]>=limit)
 return min+sample[0]%range
}
function roomCheck(ok,message){if(!ok)throw new Error(message)}
// English and Hindi table language. Check common disguises without matching
// harmless embedded words such as "class", "pass" and "Scunthorpe".
function checkTableLanguage(text){
 const clean=text.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}]/gu,'')
  .replace(/[013457@$!]/g,c=>({'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','@':'a','$':'s','!':'i'})[c])
 const words=clean.replace(/[^a-z]+/g,' ').trim(),joined=words.replace(/\b(?:[a-z] ){2,}[a-z]\b/g,s=>s.replaceAll(' ','')).replace(/\b(fu ck|sh it|bi tch)\b/g,s=>s.replace(' ',''))
 const blocked=/f+u+c+k+|s+h+i+t+|b+i+t+c+h+|a+s+s+h+o+l+e+|m+a+d+a+r+c+h+o+d+|b+[ae]+h?[ae]?n+c+h+o+d+|c+h+u+t+i+y+a+|n+i+g+g+[ae]+r*|f+a+g+g+o+t+/
 roomCheck(!blocked.test(joined)&&!/(^| )(ass|dick|cunt|bastard|whore|slut|prick|pussy|randi|bhosdike)( |$)/.test(words)&&
  !/मादरचोद|बहनचोद|चूतिया|भोसड़ीके/.test(text),'Please remove offensive language.')
}

// Ephemeral clips stay out of exports, history and recovery checkpoints.
const roomSounds=new WeakMap()
function soundLibrary(table){
 if(!roomSounds.has(table))roomSounds.set(table,{rev:roomKey(),items:[],last:new Map()})
 return roomSounds.get(table)
}
function soundRequest(table,msg,now){
 const player=table.players[table.index(msg.token)],host=msg.token===table.host
 const lib=soundLibrary(table)
 const clip=lib.items.find(c=>c.id===msg.id)
 if(msg.task==='submit'){
  roomCheck(['Fold','Check','Call','Bet','Raise to','All in'].includes(msg.action),'Choose an action.')
  roomCheck(typeof msg.samples==='string'&&msg.samples.length>=800&&msg.samples.length<=32000&&
   msg.samples.length%4===0&&/^[a-zA-Z0-9+/]+={0,2}$/.test(msg.samples),'Invalid recording.')
  roomCheck(now-(lib.last.get(player.token)??-Infinity)>=1500,'Wait a moment before sharing again.')
  lib.last.set(player.token,now)
  lib.items=lib.items.filter(c=>c.owner!==player.token||c.action!==msg.action)
  lib.items.push({owner:player.token,name:player.name,id:roomKey(),action:msg.action,samples:msg.samples,approved:false})
 }else{
  roomCheck(clip,'Recording unavailable.')
  if(msg.task==='listen'){
   roomCheck(host||clip.approved||clip.owner===msg.token,'Awaiting host review.')
   if(host)clip.previewed=true
   return {samples:clip.samples}
  }
  if(msg.task==='approve'){
   roomCheck(host&&clip.previewed,'The host must preview this recording first.')
   clip.approved=true
  }else{
   roomCheck(msg.task==='remove'&&(host||msg.token===clip.owner),'Cannot remove this recording.')
   lib.items=lib.items.filter(c=>c!==clip)
  }
 }
 lib.rev=roomKey()
 return {ok:true}
}
function soundUpdates(table,token,rev){
 const lib=soundLibrary(table)
 if(rev===lib.rev)return
 const host=token===table.host
 return {rev:lib.rev,items:lib.items.filter(c=>host||c.owner===token||c.approved)
  .map(({name,id,action,approved})=>({name,id,action,approved}))}
}
function nickname(value){
 const name=typeof value==='string'?value.trim():''
 roomCheck(/^[\p{L}\p{N} _-]{1,12}$/u.test(name),'Choose a name of 1–12 letters, numbers, spaces or dashes.')
 checkTableLanguage(name)
 return name
}
class Room{
 constructor(){
  this.host=roomKey();this.revision=0;this.reset()
 }
 reset(){
  roomSounds.delete(this)
  this.chatRev=0;this.chat=[];this.chatAt=new Map();this.invite=roomKey();this.players=[];this.game=null;this.phase='lobby';this.deadline=0;this.revision++
 }
 registration(now){
  if(!this.lateLevels||!this.fieldGames)return null
  const until=this.started+this.lateLevels*this.seconds*1000
  const waiting=this.pendingSeats.length
  const free=Math.max(0,Math.min(18-this.players.length,this.maxEntries-this.entries-waiting))
  const open=!this.regClosed&&this.phase==='playing'&&now<until&&free>0
  return {open,free:open?free:0,waiting,level:this.lateLevels,ms:Math.max(0,until-now)}
 }
 closeRegistration(){
  if(this.regClosed)return
  this.regClosed=true
  this.revision++
 }
 // Add new chips only between hands, after the previous archive is complete.
 seatPending(t){
  if(!this.pendingSeats?.length)return
  let added=0
  while(this.pendingSeats.length){
   const seat=t.game.stacks.indexOf(0)
   if(seat<0)break
   const player=this.players[this.pendingSeats.shift()]
   t.names[seat]=player.name
   if(t.game.rivalStats)t.game.rivalStats[seat]=null
   t.game.stacks[seat]=this.initialChips
   delete t.places[seat]
   added++
  }
  if(!added)return
  this.entries+=added
  for(const r of this.results)r.place+=added
  for(const table of this.fieldGames)for(const seat in table.places)table.places[seat]+=added
  this.prizes=friendsPrizes(this.entries,this.paidPlaces,this.tableCount)
  this.seatTable(t)
  t.generation++
 }
 join(token,name,now=Date.now()){
  const host=token===this.host
  roomCheck(host||token===this.invite,'Invalid invitation.')
  if(host&&this.players.length)return this.host
  const late=this.phase!=='lobby'
  roomCheck(!late||this.registration(now)?.open,'Registration closed or full. Existing players can resume their seat.')
  roomCheck(this.players.length<(this.direct?18:9),'Tournament started or full.')
  roomCheck(host?!this.players.length:this.players.length>0,'Host must open the table first.')
  name=nickname(name)
  roomCheck(!this.players.some(p=>p.name.toLowerCase()===name.toLowerCase()),'That name is taken.')
  const player={name,token:host?token:roomKey()}
  if(late){
   this.pendingSeats.push(this.players.length)
   this.history.push([]);this.historyOffsets.push(0)
  }
  this.players.push(player);this.revision++
  return player.token
 }
 index(token){
  const i=this.players.findIndex(p=>p.token===token)
  roomCheck(i>=0,'Seat no longer available. Rejoin with the current invitation.')
  return i
 }
 start({seats,depth,seconds,bots,layout='sapphire',adaptive=false,tables=1,split=false,paid=0,lateLevels=0,format='holdem',anteMode='bba'},now){
  roomCheck(this.phase==='lobby'&&this.players.length,'Already started.')
  roomCheck(Number.isInteger(paid)&&paid>=0&&paid<=90,'Invalid places.')
  roomCheck([1,2,3,5,10].includes(tables),'Choose a supported number of tables.')
  roomCheck(typeof format==='string'&&Object.hasOwn(roomEngine.formats,format)&&['bba','on','off'].includes(anteMode),'Choose a valid game and ante.')
  roomCheck([0,1,2,3,5].includes(lateLevels)&&(!lateLevels||this.direct),'Invalid late registration.')
  this.lateLevels=lateLevels;this.regClosed=false;this.pendingSeats=[]
  this.maxEntries=seats*tables
  roomCheck(typeof adaptive==='boolean','Invalid adaptive setting.')
  this.botBook={}
  roomCheck(['sapphire','garnet','jade','onyx'].includes(layout),'Invalid final table layout.')
  this.layout=layout
  this.adaptive=adaptive
  this.format=format;this.anteMode=anteMode
  this.initialChips=depth*20
  this.entries=this.players.length+bots+(tables===2&&!split&&!(this.direct&&this.players.length>2)?seats:0)
  this.prizes=friendsPrizes(this.entries,paid,tables)
  if(lateLevels){
   roomCheck(!split,'Use balanced tables for late registration.')
   this.entries=this.players.length+bots
   roomCheck(this.entries<this.maxEntries&&this.players.length<18,'Leave a seat open for late registration.')
   this.prizes=friendsPrizes(this.entries,paid,tables)
  }
  if(lateLevels||tables>2||this.direct&&this.players.length>2)return this.startField({seats,depth,seconds,bots,tables,paid},now)
  roomCheck(!split||(tables===2&&this.players.length===2&&bots>=2),'Separate tables require two humans and at least two bots.')
  const featuredBots=split?Math.ceil(bots/2):bots
  const count=(split?1:this.players.length)+featuredBots
  roomCheck([8,9].includes(seats)&&[20,50,100].includes(depth)&&[60,180,300,600,900].includes(seconds),'Invalid structure.')
  roomCheck(Number.isInteger(bots)&&bots>=0&&count>=2&&count<=seats,'Choose 2 to '+seats+' total players.')
  const entries=split?this.players.length+bots:count+(tables===2?seats:0)
  roomCheck(Number.isSafeInteger(paid)&&paid>=0&&paid<entries&&(tables===2||paid===0),'Choose a practice payout line below the starting field size.')
  this.paidPlaces=paid
  this.tableCount=tables
  const g=roomEngine.tournament(depth,0,seats)
  g.types=Array.from({length:seats},()=>roomRandomInt(5))
  this.names=Array(seats).fill('')
  this.seats=Array.from({length:count},(_,i)=>Math.floor(i*seats/count))
  this.seats.forEach((seat,i)=>{
   const human=split?i===0&&this.players[0]:this.players[i]
   if(human)this.names[seat]=human.name
   else this.setBot(seat,i-(split?1:this.players.length),g)
  })
  g.stacks=g.stacks.map((n,i)=>this.names[i]?n:0)
  g.button=(this.seats[roomRandomInt(count)]+seats-1)%seats
  this.matchId=roomKey();this.history=this.players.map(()=>[]);this.historyOffsets=this.players.map(()=>0)
  this.game=g;this.seconds=seconds;this.started=now;this.places={}
  this.side=null
  this.split=null
  this.sideBusts=[]
  if(split){
   this.seats[1]=-1
   const child=new Room()
   const guest=this.players[1]
   child.host=guest.token
   child.join(child.host,guest.name)
   child.start({layout,adaptive,format,anteMode,seats,depth,seconds,bots:bots-featuredBots},now)
   child.splitChild=true
   child.fieldAtDeal={entries,left:entries,paid,final:false}
   child.seats.slice(1).forEach((seat,i)=>child.setBot(seat,featuredBots+i,child.game))
   this.split=child
  }else if(tables===2){
   this.side=roomEngine.tournament(depth,0,seats)
   this.side.types=Array.from({length:seats},()=>roomRandomInt(5))
   this.side.names=Array.from({length:seats},(_,seat)=>{
    const bot=roomEngine.botIdentity(bots+seat)
    this.side.types[seat]=bot.type
    return bot.name
   })
   this.dealSide(now)
  }
  this.newHand(now)
 }
 setBot(seat,index,game){
  const bot=roomEngine.botIdentity(index)
  game.types[seat]=bot.type;this.names[seat]=bot.name
 }
 // A field owns the roster and standings. Each table runs a normal Room hand
 // engine, with its own clock for actions and a shared blind schedule.
 startField({seats,depth,seconds,bots,tables,paid},now){
  const count=this.players.length+bots
  roomCheck([8,9].includes(seats)&&[20,50,100].includes(depth)&&[60,180,300,600,900].includes(seconds),'Invalid structure.')
  roomCheck(Number.isInteger(bots)&&bots>=0&&count>=tables*2&&count<=seats*tables&&(tables<=2||count>(tables-1)*seats),'Choose a field that fits the tables.')
  roomCheck(Number.isInteger(paid)&&paid>=0&&paid<count&&(tables>1||!paid),'Choose a valid payout line.')
  this.started=now;this.seconds=seconds;this.paidPlaces=paid;this.tableCount=tables
  this.matchId=roomKey();this.history=this.players.map(()=>[]);this.historyOffsets=this.players.map(()=>0)
  this.results=[];this.phase='playing'
  this.fieldGames=Array.from({length:tables},(_,index)=>{
   const t=new Room()
   t.layout=this.layout;t.adaptive=this.adaptive
   t.format=this.format;t.anteMode=this.anteMode;t.fieldChild=true;t.splitChild=true;t.holdAtAward=true;t.number=index+1
   t.started=now;t.seconds=seconds;t.places={};t.generation=1
   const game=t.game=roomEngine.tournament(depth,0,seats)
   game.types=Array.from({length:seats},()=>roomRandomInt(5))
   t.names=Array(seats).fill('')
   for(let i=index;i<count;i+=tables){
    const seat=Math.floor(i/tables)
    if(this.players[i])t.names[seat]=this.players[i].name
    else t.setBot(seat,i-this.players.length,game)
   }
   game.stacks=game.stacks.map((x,i)=>t.names[i]?x:0)
   game.button=roomRandomInt(t.names.filter(Boolean).length)
   this.seatTable(t)
   t.newHand(now,{entries:count,left:count,paid,final:tables===1})
   return t
  })
  this.revision++
 }
 seatTable(t){
  t.players=this.players.filter(p=>t.names.includes(p.name))
  t.seats=t.players.map(p=>t.names.indexOf(p.name))
  t.history=t.players.map(()=>[])
 }
 fieldLocation(i){
  const name=this.players[i].name
  return this.fieldGames.find(t=>t.names.includes(name))
 }
 fieldView(token,now,rev){
  const viewer=this.index(token),local=this.fieldLocation(viewer)
  const t=local||this.fieldGames[0]
  const result=t.view(local?token:null,now,rev===this.revision?t.revision:undefined)
  result.rev=this.revision
  if(rev===this.revision)return result
  const other=this.fieldGames.reduce((n,a)=>n+(a===t?0:a.liveCount()),0)
  const bubble=!!other&&other+t.liveCount()===this.paidPlaces+1
  return {...result,viewer,owner:token===this.host,hostIndex:this.fieldChild?-1:this.index(this.host),players:this.players.map(p=>p.name),
   turn:result.turn&&t.number+':'+result.turn,watching:!local,
   finish:this.results.find(r=>r.name===this.players[viewer].name)?.place,
   field:{table:t.number,side:other,sideBusts:this.results.filter(r=>!t.names.includes(r.name)),
    final:this.tableCount>1&&!other,paid:this.paidPlaces,bubble,waiting:!!other&&t.phase==='award'&&(bubble||this.regrouping)}}
 }
 tickField(now){
  if(this.phase==='finished')return
  const games=this.fieldGames
  for(const t of games){
   const rev=t.revision
   t.externalLive=games.reduce((n,a)=>n+(a===t?0:a.liveCount()),0)
   t.tick(now,this.botBook)
   if(t.revision===rev)continue
   this.revision++
   if(t.phase!=='award')continue
   for(const seat of t.game.order)if(!t.game.stacks[seat])this.results.push({name:t.names[seat],place:t.places[seat]})
   t.history.forEach((list,i)=>{
    if(t.game.order.includes(t.seats[i]))this.history[this.index(t.players[i].token)].push(...list)
    list.length=0
   })
   if(games.length===1&&t.liveCount()===1&&!this.pendingSeats?.length){
    const winner=t.game.stacks.findIndex(Boolean)
    t.places[winner]=1
    t.phase=this.phase='finished';t.ended=now
    return
   }
  }
  const total=games.reduce((n,t)=>n+t.liveCount(),0)
  const ready=t=>t.phase==='award'&&now>=t.deadline
  const pending=this.pendingSeats?.length||0
  const needed=Math.ceil((total+pending)/games[0].game.stacks.length)
  const counts=games.map(t=>t.liveCount())
  this.regrouping=games.length>1&&(needed<games.length||Math.max(...counts)-Math.min(...counts)>1||Math.min(...counts)<2)
  if(games.length>1&&(this.regrouping||total===this.paidPlaces+1)){
   if(!games.every(ready))return
   for(const t of games)this.seatPending(t)
   if(this.regrouping){
    if(needed<games.length&&this.lateLevels)this.closeRegistration()
    const num=Math.max(...games.map(t=>t.game.num))
    const sorted=()=>games.slice().sort((a,b)=>a.liveCount()-b.liveCount())
    function move(from,to){
     const src=from.game.order.find(s=>from.game.stacks[s])??from.game.stacks.findIndex(Boolean)
     const dest=to.game.stacks.indexOf(0)
     roomCheck(src>=0&&dest>=0,'Invalid table balance.')
     to.game.stacks[dest]=from.game.stacks[src];from.game.stacks[src]=0
     if(to.game.rivalStats)to.game.rivalStats[dest]=from.game.rivalStats[src]
     to.game.types[dest]=from.game.types[src];to.names[dest]=from.names[src]
    }
    while(games.length>needed){
     const from=games.pop()
     while(from.liveCount())move(from,sorted()[0])
    }
    let list=sorted()
    while(list.at(-1).liveCount()-list[0].liveCount()>1){
     move(list.at(-1),list[0]);list=sorted()
    }
    for(const t of games){
     t.names=t.names.map((name,i)=>t.game.stacks[i]?name:'')
     t.places={};t.generation++;t.game.num=num
     this.seatTable(t)
    }
    this.regrouping=false
   }
  }
  for(const t of games)if(ready(t)){
   this.seatPending(t)
   const left=games.reduce((n,a)=>n+(ready(a)?a.game.stacks.filter(Boolean).length:a.liveCount()),0)
   t.newHand(now,{entries:this.entries,left,paid:this.paidPlaces,final:games.length===1});this.revision++
  }
 }
 liveCount(){
  if(!this.game)return 0
  return ['award','finished'].includes(this.phase)?this.game.stacks.filter(Boolean).length:this.game.order.length
 }
 otherLive(){
  return this.split?.liveCount()??(this.side?(this.side.done?this.side.stacks.filter(Boolean).length:this.side.order.length):0)
 }
 onBubble(){
  const here=this.liveCount(),other=this.otherLive()
  // A one-player table must wait for a merge while the other table keeps playing.
  return this.paidPlaces>0&&here>1&&other>1&&here+other===this.paidPlaces+1
 }
 releaseBubble(now){
  if(!this.onBubble()||this.phase!=='award'||now<this.deadline)return false
  const child=this.split
  if(child){
   if(child.phase!=='award'||now<child.deadline)return false
   child.holdAtAward=false
   child.newHand(now)
  }else{
   if(!this.side.done||now<this.side.deadline)return false
   this.dealSide(now)
  }
  this.holdAtAward=false
  this.newHand(now)
  return true
 }
 tickSplit(now){
  const child=this.split
  if(!child)return
  child.externalLive=this.liveCount()
  child.parentEntries=this.entries;child.parentPaid=this.paidPlaces
  const hostSeat=this.seats[0],guestSeat=child.seats[0]
  const reserved=Number(!this.game.stacks[hostSeat]&&this.phase==='award')+Number(!child.game.stacks[guestSeat]&&child.phase==='award')
  const combined=this.liveCount()+child.liveCount()+reserved
  this.holdAtAward=combined<=this.game.stacks.length
  child.holdAtAward=this.holdAtAward||this.onBubble()
  const rev=child.revision
  child.tick(now,this.botBook)
  if(child.revision!==rev){
   this.revision++
   const queue=child.history[0]
   this.history[1].push(...queue.splice(0))
  }
  if(this.phase!=='award'||child.phase!=='award'||!this.holdAtAward||now<this.deadline||now<child.deadline)return
  const childHero=child.seats[0]
  const arrivals=child.game.order.filter(seat=>child.game.stacks[seat]||seat===childHero)
  const open=this.game.stacks.map((stack,i)=>!stack&&i!==this.seats[0]?i:-1).filter(i=>i>=0)
  if(open.length<arrivals.length){
   // Spectator seats are reserved until the field shrinks further.
   this.holdAtAward=child.holdAtAward=false
   return
  }
  for(const [index,seat] of arrivals.entries()){
   const destination=open[index]
   this.game.stacks[destination]=child.game.stacks[seat]
   if(this.game.rivalStats)this.game.rivalStats[destination]=child.game.rivalStats[seat]
   this.game.types[destination]=child.game.types[seat]
   this.names[destination]=child.names[seat]
   delete this.places[destination]
   if(seat===childHero){
    this.seats[1]=destination
    if(child.places[seat])this.places[destination]=child.places[seat]
   }
  }
  for(const [seat,place] of Object.entries(child.places)){
   if(Number(seat)!==childHero)this.sideBusts.push({name:child.names[seat],place})
  }
  this.game.num=Math.max(this.game.num,child.game.num)
  this.split=null
  this.holdAtAward=false
  this.newHand(now)
 }
 turnId(){
  return this.phase==='turn'?[this.generation||0,this.splitChild?2:1,this.game.num,this.game.events.length,this.game.discards?.length||0,this.game.actor].join('/'):''
 }
 dealTable(g,level,bb,now){
  if(this.adaptive)g.rivalStats??=[]
  g.variant=roomEngine.gameAt(this.format,level+1)
  const ante=this.anteMode==='bba'?'bba':this.anteMode!=='off'&&level>=2?Math.round(bb/10):0
  roomEngine.deal(g,bb,ante,roomRandomInt)
  const next=roomBlinds[level+1]||bb,bba=ante==='bba'
  g.blindClock={left:(level+1)*this.seconds-(now-this.started)/1000,next,bba,ante:bba?0:ante,
   nextAnte:!bba&&this.anteMode!=='off'&&level>=1?Math.round(next/10):0}
  roomEngine.prepareContest(g,g===this.side?g.names:this.names,this.prizes||[],[],g===this.side?2:this.number||1)
 }
 dealSide(now){
  const level=this.level(now),bb=roomBlinds[level]
  this.side.initial=this.side.stacks.slice()
  this.dealTable(this.side,level,bb,now)
  this.side.deadline=now+1100
 }
 tickSide(now){
  const side=this.side
  if(!side||now<side.deadline)return
  if(side.done){
   const featuredPlayers=this.game.stacks.filter((stack,i)=>stack||this.seats.slice(0,this.players.length).includes(i)).length
   // The featured table receives these players once both hands are settled.
   if(this.onBubble()||this.game.stacks.length>=featuredPlayers+side.stacks.filter(Boolean).length)return
   this.dealSide(now)
   return
  }
  roomEngine.bot(side)
  side.deadline=now+(side.done?4400:500+roomEngine.botDelay(side))
  if(side.done){
   roomEngine.collectBotPots(this.botBook,side)
   roomEngine.observeRivals(side)
   const out=side.order.filter(seat=>!side.stacks[seat])
   const featuredCount=this.phase==='award'?this.game.stacks.filter(Boolean).length:this.game.order.length
   const remaining=featuredCount+side.stacks.filter(Boolean).length
   out.forEach(seat=>this.sideBusts.push({name:side.names[seat],place:remaining+1+out.filter(other=>side.initial[other]>side.initial[seat]).length}))
   if(out.length)this.revision++
  }
 }
 mergeTables(){
  const side=this.side
  if(!side?.done)return false
  const remaining=side.order.filter(seat=>side.stacks[seat]>0)
  const open=this.game.stacks.map((stack,i)=>stack===0&&!this.seats.slice(0,this.players.length).includes(i)?i:-1).filter(i=>i>=0)
  // Keep eliminated human seat indices reserved for spectator history.
  if(open.length<remaining.length)return false
  remaining.forEach((seat,i)=>{
   const destination=open[i]
   this.game.stacks[destination]=side.stacks[seat]
   if(this.game.rivalStats)this.game.rivalStats[destination]=side.rivalStats[seat]
   this.game.types[destination]=side.types[seat]
   this.names[destination]=side.names[seat]
   delete this.places[destination]
  })
  this.side=null
  return true
 }
 level(now){return Math.min(roomBlinds.length-1,Math.floor((now-this.started)/(1000*this.seconds)))}
 set(phase,now,delay){
  if(phase==='action'){
   this.actionId=roomKey()
   this.audioLimit=now+8000
   delay=Math.max(delay,1150)
  }
  this.phase=phase;this.deadline=now+delay;this.revision++
 }
 newHand(now,fieldAtDeal){
  const g=this.game,level=this.level(now),bb=roomBlinds[level]
  this.revealId=roomKey()
  g.shown={}
  this.initial=g.stacks.slice()
  const away=this.splitChild?this.externalLive:this.otherLive()
  this.fieldAtDeal=fieldAtDeal||{entries:this.parentEntries??this.entries,left:this.initial.filter(Boolean).length+(away||0),
   paid:this.parentPaid??this.paidPlaces,final:!away}
  this.equityField=null
  this.dealTable(g,level,bb,now)
  this.visible=0;this.set('deal',now,1600)
 }
 isHuman(seat){return this.seats.indexOf(seat)<this.players.length&&this.seats.includes(seat)}
 proceed(now,book=this.botBook){
  const g=this.game
  if(g.done&&this.visible<g.board.length&&!['showdown','street'].includes(this.phase))
   return this.set('showdown',now,1700)
  if(this.visible<g.board.length){
   this.visible=this.visible?this.visible+1:3
   return this.set('street',now,roomEngine.streetDelay(this.visible,g.done))
  }
  if(!g.done)return this.set('turn',now,this.isHuman(g.actor)?roomEngine.humanTurnMs(g):roomEngine.botDelay(g))
  if(book)roomEngine.collectBotPots(book,g)
  roomEngine.observeRivals(g)
  const alive=g.order.filter(i=>g.stacks[i])
  const out=g.order.filter(i=>!g.stacks[i]&&!this.places[i])
  const sideRemaining=this.split?.liveCount()??this.externalLive??(this.side?(this.side.done?this.side.stacks.filter(Boolean).length:this.side.order.length):0)
  for(const i of out)this.places[i]=alive.length+sideRemaining+1+out.filter(j=>this.initial[j]>this.initial[i]).length
  if(alive.length===1&&!this.side&&!this.split&&!this.splitChild){this.ended=now;this.places[alive[0]]=1;this.set('finished',now,0)}
  else this.set('award',now,4400)
  // Archive the same filtered cards each seat actually saw.
  // Clone all already-filtered views together. Shared public actions,
  // boards and standings need only one snapshot per deal.
  const views=this.players.map((player,i)=>{
   if(this.split&&i===1)return null
   const {game,seat,names}=this.view(player.token,now)
   return {game,seat,names,fieldAtDeal:this.fieldAtDeal,equityField:this.equityField,dealReads:g.dealReads}
  })
  structuredClone(views).forEach((view,i)=>{if(view)this.history[i].push(view)})
 }
 prepareTables(){
  const tables=this.fieldGames||[this,...(this.split?[this.split]:[])]
  const games=tables.map(t=>t.game)
  if(this.side)games.push(this.side)
  for(const [index,t] of tables.entries()){
   const away=roomEngine.otherStacks(games,t.game)
   roomEngine.prepareContest(t.game,t.names,this.prizes,away,t.number||index+1)
   if(t.fieldAtDeal?.left===t.game.order.length+away.length&&this.prizes?.length>1)
    t.equityField??={prizes:this.prizes.slice(),away}
  }
  if(this.side)roomEngine.prepareContest(this.side,this.side.names,this.prizes,roomEngine.otherStacks(games,this.side),2)
 }
 tick(now,book=this.botBook){
  if(!this.splitChild&&(this.fieldGames||this.game)&&this.phase!=='finished')this.prepareTables()
  if(this.fieldGames)return this.tickField(now)
  if(!this.game||this.phase==='finished')return
  this.tickSplit(now)
  this.tickSide(now)
  if(this.side&&this.phase==='award'&&now>=this.deadline&&this.mergeTables())return this.newHand(now)
  if(this.releaseBubble(now))return
  if(now<this.deadline)return
  if(this.phase==='award'){
   if(this.holdAtAward)return
   if(!this.onBubble()&&this.game.stacks.filter(Boolean).length>=2)return this.newHand(now)
   return
  }
  if(this.phase!=='turn')return this.proceed(now,book)
  const g=this.game
  const discard=!!g.discards?.length
  if(this.isHuman(g.actor)&&!discard){
   roomEngine.act(g,roomEngine.options(g).cost?'fold':'call')
   g.events.at(-1).timeout=true
  }else roomEngine.bot(g)
  this.set(discard?'discard':'action',now,g.events.at(-1).a==='raise'?850:520)
 }
 // A reveal is scoped to one local table and one deal, including redeals.
 canReveal(seat){
  const g=this.game
  if(!g?.done||!['award','finished'].includes(this.phase)||!g.order.includes(seat)||!g.hole[seat]?.length||g.shown?.[seat])return false
  return g.out[seat]||g.order.filter(i=>!g.out[i]).length===1
 }
 command(token,msg,now){
  const i=this.index(token)
  if(msg.op==='reveal'){
   const t=this.fieldGames?this.fieldLocation(i):this.split&&i===1?this.split:this
   roomCheck(t&&msg.matchId===this.matchId&&msg.deal&&msg.deal===t.revealId,'Hand changed. Your cards stayed private.')
   const seat=t.seats[t.index(token)]
   roomCheck(t.canReveal(seat),'Cards are already visible or action is still open.')
   t.game.shown[seat]=true
   roomEngine.observeAggression(t.game,seat)
   if(t.phase==='award')t.deadline=Math.max(t.deadline,now+2200)
   if(t!==this)t.revision++
   this.revision++
   return
  }
  if(this.fieldGames&&msg.op==='move'){
   const t=this.fieldLocation(i)
   roomCheck(t&&msg.turn===t.number+':'+t.turnId()&&t.phase==='turn','Turn changed. Check the current table.')
   t.command(token,{...msg,rev:t.revision},now)
   this.revision++
   return
  }
  if(msg.op==='move'&&this.split&&i===1){
   this.split.command(token,msg,now)
   this.revision++
   return
  }
  roomCheck(this.revision===msg.rev||(msg.op==='move'&&msg.turn&&msg.turn===this.turnId()),'Table changed. Check the latest action.')
  if(msg.op==='start'&&token===this.host)return this.start(msg,now)
  if(msg.op==='closeRegistration'&&token===this.host&&this.registration(now)?.open){
   this.closeRegistration();return
  }
  if(msg.op==='rematch'&&token===this.host&&this.phase==='finished'){
   this.fast=false;this.fastTime=0;this.requestDeal=false;this.dealVote=this.dealResult=null;this.retryAt=0
   this.fieldGames=null;this.game=null;this.history=[];this.historyOffsets=[];this.matchId=null
   this.phase='lobby';this.deadline=0;this.revision++;return
  }
  if(msg.op==='remove'&&this.phase==='lobby'&&Number.isInteger(msg.index)&&msg.index>=0&&this.players[msg.index]&&this.players[msg.index].token!==this.host&&(token===this.host||msg.index===i)){
   const lib=soundLibrary(this),owner=this.players[msg.index].token
   lib.items=lib.items.filter(c=>c.owner!==owner);lib.last.delete(owner);lib.rev=roomKey()
   this.players.splice(msg.index,1);this.revision++;return
  }
  const g=this.game
  roomCheck(msg.op==='move'&&this.phase==='turn'&&g.actor===this.seats[i],'Wait for your turn.')
  roomCheck(['fold','call','raise','discard'].includes(msg.action),'Invalid action.')
  const discard=msg.action==='discard'
  roomEngine.act(g,msg.action,msg.to)
  this.set(discard?'discard':'action',now,g.events.at(-1).a==='raise'?850:520)
 }
 view(token,now,rev){
  if(this.fieldGames)return this.fieldView(token,now,rev)
  const viewer=this.fieldChild&&token===null?-1:this.index(token),base={rev:this.revision,ms:Math.max(0,this.deadline-now)}
  const g=this.game
  if(g){
   base.level=this.level(this.phase==='finished'?this.ended:now)+1
   base.blindMs=this.phase==='finished'||base.level===roomBlinds.length?0:Math.max(0,this.started+base.level*this.seconds*1000-now)
  }
  const bubble=this.onBubble()
  if(this.split&&viewer===1){
   const child=this.split.view(token,now,rev===this.revision?this.split.revision:undefined)
   if(rev===this.revision)return {...child,rev:this.revision}
   return {...child,rev:this.revision,viewer,owner:token===this.host,hostIndex:this.fieldChild?-1:this.index(this.host),players:this.players.map(p=>p.name),
    field:{table:2,side:this.liveCount(),sideBusts:[],final:false,paid:this.paidPlaces,bubble,waiting:bubble&&child.phase==='award'}}
  }
  if(rev===this.revision)return base
  Object.assign(base,{viewer,owner:token===this.host,hostIndex:this.fieldChild?-1:this.index(this.host),phase:this.phase,players:this.players.map(p=>p.name)})
  if(this.game)base.field={table:this.splitChild?2:1,side:this.otherLive(),sideBusts:this.sideBusts,final:!this.splitChild&&(this.tableCount===1||this.tableCount===2&&!this.side&&!this.split),paid:this.paidPlaces,bubble,waiting:bubble&&this.phase==='award'}
  if(!g)return base
  const seat=viewer===-1?-1:this.seats[viewer],ended=['award','finished'].includes(this.phase)
  const show=g.done&&(ended||this.phase==='showdown'||this.phase==='street')&&g.order.filter(i=>!g.out[i]).length>1
  const turn=this.phase==='turn'&&g.actor===seat
  // Copy only public fields. Never serialize the deck, other hands, tokens or future streets.
  return {...base,layout:this.layout,adaptive:this.adaptive,seat,revealDeal:this.canReveal(seat)?this.revealId:null,shown:ended?Object.keys(g.shown||{}).map(Number):[],actionId:this.phase==='action'?this.actionId:null,turn:this.turnId(),names:this.names,places:this.places,choices:turn?roomEngine.options(g):null,
   game:{format:this.format,variant:g.variant,discardSeats:g.discards?.slice(),discarding:!!g.discards?.length,num:g.num,bb:g.bb,order:g.order,out:g.out,button:g.button,high:g.high,
    actor:this.phase==='turn'?g.actor:-1,stage:this.phase==='turn'||ended?'':this.phase,
    visible:this.visible,board:g.board.slice(0,this.visible),events:g.events,
    stacks:g.stacks.map((s,j)=>s-(g.done&&!ended?g.awards[j]:0)),
    showdown:show,saved:ended,done:ended,awards:ended?g.awards:undefined,
    hole:g.hole.map((cards,j)=>g.order.includes(j)&&(seat===j||ended&&g.shown?.[j]||show&&!g.out[j])?cards:[])}}
 }
}
// Voluntary handoff works at a hand boundary. End a completed hand before handing
// control over, then deal new cards under the successor's authority.
function handoffRoom(current,successor,now){
 roomCheck(current.players.length===2&&current.players.some(player=>player.token===successor)&&current.host!==successor,'Connect the guest first.')
 roomCheck(!current.side&&!current.split,'Pass hosting after the final table assembles.')
 roomCheck(['lobby','award','finished'].includes(current.phase),'Wait until the hand is settled.')
 const next=structuredClone(current)
 delete next.chatAt
 const reverse=next.players[1].token===successor
 if(reverse)next.players.reverse()
 next.host=successor
 next.revision++
 if(next.game){
  if(reverse){next.seats.reverse();next.history.reverse();next.historyOffsets?.reverse()}
  // Previous private cards for the departing host stay on that host's device.
  for(const hand of next.history[1]){
   const live=hand.game.order.filter(seat=>!hand.game.out[seat])
   if(live.length<2||!live.includes(hand.seat))hand.game.hole[hand.seat]=[]
  }
  const live=next.game.order.filter(seat=>!next.game.out[seat])
  next.game.hole=next.game.hole.map((cards,seat)=>
   seat===next.seats[0]||(live.length>1&&live.includes(seat))?cards:[])
  next.game.d=[]
  next.deadline=now+4400
 }
 return next
}
function recoveryRoom(current,successor,now){
 if(current.fieldGames){
  roomCheck(current.host!==successor&&current.players.some(p=>p.token===successor),'Invalid successor.')
  const snapshot=structuredClone({...current,chatAt:undefined,history:current.players.map(()=>[]),
   historyOffsets:current.history.map((list,i)=>current.historyOffsets[i]+list.length)})
  snapshot.host=successor
  snapshot.elapsed=now-current.started
  for(const t of snapshot.fieldGames){
   delete t.chatAt
   scrubRecoveryTable(t,-1)
  }
  return snapshot
 }
 // Recovery sends the latest four filtered hands per seat. Slice before
 // cloning or redacting, without mutating the host archive or full handoff.
 const recent=current.history?{...current,
  history:current.history.map(hands=>hands.slice(-4)),
  historyOffsets:current.history.map((hands,i)=>(current.historyOffsets?.[i]||0)+Math.max(0,hands.length-4))
 }:current
 const multiTable=current.split||current.side
 let next
 if(multiTable){
  roomCheck(current.players.length===2&&current.players.some(player=>player.token===successor)&&current.host!==successor,'Connect the guest first.')
  next=structuredClone(recent)
  delete next.chatAt
  next.host=successor
  next.revision++
  next.recoveryClock={startedAgo:now-current.started}
  const successorIndex=current.index(successor)
  const successorOwnsSide=!!current.split&&successorIndex===1
  scrubRecoveryTable(next,successorOwnsSide?-1:next.seats[successorIndex])
  if(next.split){
   delete next.split.chatAt
   scrubRecoveryTable(next.split,successorOwnsSide?next.split.seats[0]:-1)
  }
  if(next.side){
   const side=next.side
   if(!side.done){
    side.stacks=side.initial.slice()
    side.button=(side.button+side.stacks.length-1)%side.stacks.length
    side.num--
    side.redealOnRecovery=true
   }
   side.hole=side.hole.map(()=>[])
   side.d=[]
   if(side.redealOnRecovery){side.board=[];side.events=[];side.paid=side.stacks.map(()=>0)}
  }
  for(const [index,hands] of next.history.entries()){
   if(index===successorIndex)continue
   for(const hand of hands)scrubCompletedCards(hand.game,-1,hand.seat)
  }
 }else next=handoffRoom(recent,successor,now)
 return next
}
function scrubCompletedCards(game,keep,restrictTo){
 const live=game.order.filter(seat=>!game.out[seat])
 game.hole=game.hole.map((cards,seat)=>
  seat===keep||(restrictTo!==undefined&&seat!==restrictTo)||(live.length>1&&live.includes(seat))?cards:[])
}
function scrubRecoveryTable(table,keep){
 const game=table.game
 game.d=[]
 if(table.phase==='award'||table.phase==='finished'){
  scrubCompletedCards(game,keep)
  return
 }
 // An in-flight hand is rolled back to its starting stacks and button.
 table.redealOnRecovery=true
 game.stacks=table.initial.slice()
 game.button=(game.button+game.stacks.length-1)%game.stacks.length
 game.num--
 game.board=[]
 game.events=[]
 game.paid=game.stacks.map(()=>0)
 game.hole=game.stacks.map(()=>[])
}
function restoreRecoveryRoom(snapshot,now,previousRevision=0){
 const next=Object.assign(Object.create(Room.prototype),snapshot)
 next.chatAt=new Map()
 next.revision=Math.max(next.revision,previousRevision+1)
 if(next.fieldGames){
  next.started=now-next.elapsed
  for(const t of next.fieldGames){
   Object.setPrototypeOf(t,Room.prototype)
   t.started=next.started;t.generation++;t.deadline=now+3000
   if(t.redealOnRecovery){delete t.redealOnRecovery;t.newHand(now)}
  }
  return next
 }
 if(!next.recoveryClock){next.deadline=now+3000;return next}
 next.started=now-next.recoveryClock.startedAgo
 delete next.recoveryClock
 const restore=table=>{
  table.generation=(table.generation||0)+1
  table.deadline=now+3000
  if(table.redealOnRecovery){
   delete table.redealOnRecovery
   table.newHand(now)
  }
 }
 if(next.split){
  next.split=Object.assign(Object.create(Room.prototype),next.split)
  next.split.started=next.started
  restore(next.split)
 }
 if(next.side){
  next.side.deadline=now+3000
  if(next.side.redealOnRecovery){
   delete next.side.redealOnRecovery
   next.dealSide(now)
  }
 }
 restore(next)
 return next
}
function friendsPrizes(entries,paid,tables){
 // Sponsored virtual freeroll. No entry deduction or cash conversion.
 const n=tables===1?Math.min(entries,3):paid||1
 const weights=n===3?[50,30,20]:Array.from({length:n},(_,i)=>1/(i+1))
 const total=weights.reduce((a,b)=>a+b,0)
 const prizes=weights.map(w=>Math.floor(w/total*entries*100))
 prizes[0]+=entries*100-prizes.reduce((a,b)=>a+b,0)
 return prizes
}
function tournamentSummary(r){
 const tables=r.fieldGames||[r,...(r.split?[r.split]:[])]
 const remaining=tables.reduce((v,t)=>v+t.liveCount(),0)+(r.side?r.otherLive():0)
 const humans=tables.flatMap(t=>t.players.filter((p,i)=>{
  const seat=t.seats[i]
  return seat>=0&&t.game.order.includes(seat)&&(!['award','finished'].includes(t.phase)||t.game.stacks[seat])
 }).map(p=>p.name))
 return {entries:r.entries,remaining,humans,tables:tables.length+Number(!!r.side),
  average:Math.round(r.entries*r.initialChips/remaining),prizes:r.prizes}
}
function friendsBotReport(r){
 const t=lastTable(r)
 if(!t)return
 const standings=[...(r.results||[]),...(r.sideBusts||[])]
 for(const [seat,place] of Object.entries(t.places))standings.push({name:t.names[seat],place})
 // A split produces no champion. Show the agreed deal's stack order.
 if(r.dealResult)r.dealResult.forEach((row,index)=>standings.push({name:row.name,place:index+1}))
 return roomEngine.botFinalists(r.botBook,standings,!!r.dealResult)
}
function lastTable(r){
 if(r.fieldGames)return r.fieldGames.length===1?r.fieldGames[0]:null
 return r.side||r.split?null:r
}
function offerSplit(r,now){
 const t=lastTable(r)
 if(!t||t.phase!=='award'||!r.requestDeal)return
 const stacks=t.game.stacks,live=stacks.map((x,i)=>x?i:-1).filter(i=>i>=0)
 const voters=tournamentSummary(r).humans
 r.requestDeal=false
 if(!voters.length||live.length<2)return
 const prizes=r.prizes.slice(0,live.length)
 const calculate=typeof module!=='undefined'&&module.exports?require('./training.js').prizeEquity:prizeEquity
 const rows=live.map(i=>({name:t.names[i],chips:stacks[i],amount:Math.floor(calculate([stacks[i],...stacks.filter((_,j)=>i!==j)],prizes))}))
 rows.sort((a,b)=>b.chips-a.chips)
 rows[0].amount+=prizes.reduce((a,b)=>a+b,0)-rows.reduce((s,x)=>s+x.amount,0)
 r.dealVote={id:roomKey(),rows,voters,yes:[],until:now+35000}
 r.revision++
}
function finishCommand(r,msg,now){
 const player=r.players[r.index(msg.token)],t=lastTable(r)
 roomCheck(r.matchId&&r.matchId===msg.matchId&&r.phase!=='finished','This tournament has changed.')
 const reg=r.registration(now)
 roomCheck(!reg?.open&&!reg?.waiting,'Wait for registration and seating to finish.')
 const {humans}=tournamentSummary(r)
 if(msg.op==='fast'){
  roomCheck(!humans.length,'A human is still playing.')
  r.fast=true
 }else if(msg.op==='offer'){
  roomCheck(t&&humans.includes(player.name)&&!r.dealVote&&!r.requestDeal&&now>=(r.retryAt||0),'Offer unavailable.')
  r.requestDeal=true
  offerSplit(r,now)
 }else{
  const vote=r.dealVote
  roomCheck(vote&&vote.id===msg.vote&&vote.voters.includes(player.name)&&typeof msg.yes==='boolean','Vote unavailable.')
  if(!msg.yes){
   r.dealVote=null;r.retryAt=now+60000;t.deadline=now+1500
  }else{
   if(!vote.yes.includes(player.name))vote.yes.push(player.name)
   if(vote.yes.length===vote.voters.length){
    r.dealResult=vote.rows;r.dealVote=null
    t.phase=r.phase='finished';r.ended=t.ended=now;t.deadline=now
    t.revision++
   }
  }
 }
 r.revision++
}
function tickTournament(r,msg,now){
 if(r.lateLevels&&r.fieldGames&&!r.regClosed&&!r.registration(now).open)r.closeRegistration()
 if(r.dealVote){
  if(now<r.dealVote.until)return
  r.dealVote=null;r.retryAt=now+60000;r.revision++
  lastTable(r).deadline=now+1500
 }
 if(r.fast){
  // Bound each burst so the tab still handles input and recovery heartbeats.
  for(let k=0;k<160&&r.phase!=='finished';k++){
   r.fastTime=Math.max(now,r.fastTime||0)+1500
   r.tick(r.fastTime)
  }
  return
 }
 if(msg.reading&&r.players.some(p=>p.token===msg.token)){
  const viewer=r.index(msg.token)
  const table=r.fieldGames?r.fieldLocation(viewer)||r.fieldGames[0]:r.split&&viewer===1?r.split:r
  if(table.phase==='action'&&msg.reading===table.actionId)
   table.deadline=Math.max(table.deadline,Math.min(now+850,table.audioLimit))
 }
 r.tick(now)
 if(r.requestDeal)offerSplit(r,now)
}
function roomRequest(room,msg,now){
 tickTournament(room,msg,now)
 let token=msg.token
 if(msg.op==='voice')return soundRequest(room,msg,now)
 if(msg.op==='join')token=room.join(token,msg.name,now)
 else if(msg.op==='chat'||msg.op==='react'){
  const player=room.players[room.index(token)]
  const reaction=msg.op==='react'
  const text=typeof msg.text==='string'?msg.text.trim():''
  if(reaction)roomCheck(['Nice hand','Good luck','Good game','Congratulations'].includes(text),'Choose a table reaction.')
  else roomCheck(text.length>0&&text.length<=240,'Enter a message of up to 240 characters.')
  if(!reaction)checkTableLanguage(text)
  roomCheck(now-(room.chatAt.get(token)??-Infinity)>=1000,'Wait a moment before sending again.')
  room.chatAt.set(token,now)
  room.chatRev=roomKey().slice(0,16)
  room.chat.push({name:player.name,text,...(reaction?{reaction:true}:{})})
  if(room.chat.length>30)room.chat.shift()
 }
 else if(['offer','vote','fast'].includes(msg.op))finishCommand(room,msg,now)
 else if(msg.op!=='poll')room.command(token,msg,now)
 const result=room.view(token,now,msg.op==='poll'?msg.rev:undefined)
 if(room.game||room.fieldGames){
  result.matchId=room.matchId
  if(result.game){
   result.summary=tournamentSummary(room)
   if(room.phase==='finished')result.botReport=friendsBotReport(room)
   result.registration=room.registration(now)
   result.waitingSeat=!!room.pendingSeats?.includes(result.viewer)
   result.fast=!!room.fast
   result.vote=room.dealVote
   result.deal=room.dealResult
   result.canOffer=!!lastTable(room)&&!room.requestDeal&&!room.dealVote&&now>=(room.retryAt||0)
   result.requestDeal=room.requestDeal
   if(result.phase==='award'&&result.summary.tables>1){
    const here=room.fieldGames?.find(t=>t.number===result.field.table)||(result.field.table===2?room.split:room)
    result.field.waiting=!!(result.field.waiting||here?.holdAtAward&&!here.fieldChild||here?.liveCount()===1)
   }
  }
  const from=msg.matchId===room.matchId&&Number.isSafeInteger(msg.after)&&msg.after>=0?msg.after:0
  const index=room.index(token),history=room.history[index]
  const localFrom=Math.max(0,from-(room.historyOffsets?.[index]||0))
  if(localFrom<history.length)result.completed=history.slice(localFrom,localFrom+50)
 }
 if(msg.op==='join')result.token=token
 // Clients acknowledge the chat snapshot separately from table actions.
 // A missed response or an older client still receives the complete list.
 if(msg.chatRev===undefined||msg.chatRev!==room.chatRev){
  result.chat=room.chat
  result.chatRev=room.chatRev
 }
 if(msg.op==='poll'&&msg.chatRev!==undefined&&!result.phase&&!result.completed&&
    msg.matchId===result.matchId)delete result.matchId
 result.sounds=soundUpdates(room,token,msg.soundRev)
 return result
}

if(typeof module!=='undefined'&&module.exports){
 module.exports={Room,roomRequest,roomCheck,handoffRoom,recoveryRoom,restoreRecoveryRoom}
}
