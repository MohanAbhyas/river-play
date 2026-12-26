const roomEngine=typeof module!=='undefined'&&module.exports
 ? require('./poker.js')
 : {botDelay,streetDelay,formats,gameAt,tournament,deal,bot,act,options}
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
  this.chat=[];this.chatAt=new Map();this.invite=roomKey();this.players=[];this.game=null;this.phase='lobby';this.deadline=0;this.revision++
 }
 join(token,name){
  const host=token===this.host
  roomCheck(host||token===this.invite,'Invalid invitation.')
  if(host&&this.players.length)return this.host
  roomCheck(this.phase==='lobby'&&this.players.length<(this.direct?18:9),'Tournament started or full.')
  roomCheck(host?!this.players.length:this.players.length>0,'Host must open the table first.')
  name=nickname(name)
  roomCheck(!this.players.some(p=>p.name.toLowerCase()===name.toLowerCase()),'That name is taken.')
  const player={name,token:host?token:roomKey()}
  this.players.push(player);this.revision++
  return player.token
 }
 index(token){
  const i=this.players.findIndex(p=>p.token===token)
  roomCheck(i>=0,'Seat no longer available. Rejoin with the current invitation.')
  return i
 }
 start({seats,depth,seconds,bots,tables=1,split=false,paid=0,format='holdem',anteMode='bba'},now){
  roomCheck(this.phase==='lobby'&&this.players.length,'Already started.')
  roomCheck(tables===1||tables===2,'Choose one or two tables.')
  roomCheck(typeof format==='string'&&Object.hasOwn(roomEngine.formats,format)&&['bba','on','off'].includes(anteMode),'Choose a valid game and ante.')
  this.format=format;this.anteMode=anteMode
  if(this.direct&&this.players.length>2)return this.startField({seats,depth,seconds,bots,tables,paid},now)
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
  this.seats.forEach((seat,i)=>{this.names[seat]=(split?i===0&&this.players[0].name:this.players[i]?.name)||'Bot · '+(1+i-(split?1:this.players.length))})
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
   child.start({format,anteMode,seats,depth,seconds,bots:bots-featuredBots},now)
   child.splitChild=true
   child.names=child.names.map((name,seat)=>name.startsWith('Bot ·')?'Table 2 '+name:name)
   this.split=child
  }else if(tables===2){
   this.side=roomEngine.tournament(depth,0,seats)
   this.side.types=Array.from({length:seats},()=>roomRandomInt(5))
   this.side.names=Array.from({length:seats},(_,seat)=>'Table 2 bot '+(seat+1))
   this.dealSide(now)
  }
  this.newHand(now)
 }
 // A field owns the roster and standings. Each table runs a normal Room hand
 // engine, with its own clock for actions and a shared blind schedule.
 startField({seats,depth,seconds,bots,tables,paid},now){
  const count=this.players.length+bots
  roomCheck([8,9].includes(seats)&&[20,50,100].includes(depth)&&[60,180,300,600,900].includes(seconds),'Invalid structure.')
  roomCheck(Number.isInteger(bots)&&bots>=0&&count>=tables*2&&count<=seats*tables,'Choose a field that fits the tables.')
  roomCheck(Number.isInteger(paid)&&paid>=0&&paid<count&&(tables===2||!paid),'Choose a valid payout line.')
  this.started=now;this.seconds=seconds;this.paidPlaces=paid;this.tableCount=tables
  this.matchId=roomKey();this.history=this.players.map(()=>[]);this.historyOffsets=this.players.map(()=>0)
  this.results=[];this.phase='playing'
  this.fieldGames=Array.from({length:tables},(_,index)=>{
   const t=new Room()
   t.format=this.format;t.anteMode=this.anteMode;t.fieldChild=true;t.splitChild=true;t.holdAtAward=true;t.number=index+1
   t.started=now;t.seconds=seconds;t.places={};t.generation=1
   const game=t.game=roomEngine.tournament(depth,0,seats)
   game.types=Array.from({length:seats},()=>roomRandomInt(5))
   t.names=Array(seats).fill('')
   for(let i=index;i<count;i+=tables){
    t.names[Math.floor(i/tables)]=this.players[i]?.name||'Bot · '+(i-this.players.length+1)
   }
   game.stacks=game.stacks.map((x,i)=>t.names[i]?x:0)
   game.button=roomRandomInt(t.names.filter(Boolean).length)
   this.seatTable(t)
   t.newHand(now)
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
  const other=this.fieldGames.find(a=>a!==t)
  const bubble=!!other&&other.liveCount()+t.liveCount()===this.paidPlaces+1
  return {...result,viewer,owner:token===this.host,hostIndex:this.fieldChild?-1:this.index(this.host),players:this.players.map(p=>p.name),
   turn:result.turn&&t.number+':'+result.turn,watching:!local,
   finish:this.results.find(r=>r.name===this.players[viewer].name)?.place,
   field:{table:t.number,side:other?.liveCount()||0,sideBusts:this.results.filter(r=>!t.names.includes(r.name)),
    final:this.tableCount>1&&!other,paid:this.paidPlaces,bubble,waiting:!!other&&t.phase==='award'&&(bubble||this.regrouping)}}
 }
 tickField(now){
  if(this.phase==='finished')return
  const games=this.fieldGames
  for(const t of games){
   const rev=t.revision
   t.externalLive=games.find(other=>other!==t)?.liveCount()||0
   t.tick(now)
   if(t.revision===rev)continue
   this.revision++
   if(t.phase!=='award')continue
   for(const seat of t.game.order)if(!t.game.stacks[seat])this.results.push({name:t.names[seat],place:t.places[seat]})
   t.history.forEach((list,i)=>{
    if(t.game.order.includes(t.seats[i]))this.history[this.index(t.players[i].token)].push(...list)
    list.length=0
   })
   if(games.length===1&&t.liveCount()===1){
    const winner=t.game.stacks.findIndex(Boolean)
    t.places[winner]=1
    t.phase=this.phase='finished';t.ended=now
    return
   }
  }
  const [a,b]=games,total=a.liveCount()+(b?.liveCount()||0)
  const ready=t=>t.phase==='award'&&now>=t.deadline
  const merge=b&&total<=a.game.stacks.length
  this.regrouping=!!b&&(merge||Math.abs(a.liveCount()-b.liveCount())>1)
  if(b&&(this.regrouping||total===this.paidPlaces+1)){
   if(!games.every(ready))return
   if(this.regrouping){
    // Reuse busted seats only at a boundary. Eliminated players become
    // spectators without inheriting their replacement's cards or actions.
    const [from,to]=merge||b.liveCount()>a.liveCount()?[b,a]:[a,b]
    const moves=merge?from.liveCount():Math.floor((from.liveCount()-to.liveCount())/2)
    for(let i=0;i<moves;i++){
     const src=from.game.order.find(s=>from.game.stacks[s]),dest=to.game.stacks.indexOf(0)
     to.game.stacks[dest]=from.game.stacks[src]
     to.game.types[dest]=from.game.types[src]
     to.names[dest]=from.names[src]
     from.game.stacks[src]=0
    }
    if(merge)games.pop()
    const num=Math.max(a.game.num,b.game.num)
    for(const t of games){
     t.names=t.names.map((name,i)=>t.game.stacks[i]?name:'')
     t.places={};t.generation++;t.game.num=num
     this.seatTable(t)
    }
    this.regrouping=false
   }
  }
  for(const t of games)if(ready(t)){t.newHand(now);this.revision++}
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
  const hostSeat=this.seats[0],guestSeat=child.seats[0]
  const reserved=Number(!this.game.stacks[hostSeat]&&this.phase==='award')+Number(!child.game.stacks[guestSeat]&&child.phase==='award')
  const combined=this.liveCount()+child.liveCount()+reserved
  this.holdAtAward=combined<=this.game.stacks.length
  child.holdAtAward=this.holdAtAward||this.onBubble()
  const rev=child.revision
  child.tick(now)
  if(child.revision!==rev){
   this.revision++
   const queue=child.history[0]
   this.history[1].push(...queue.splice(0))
  }
  if(this.phase!=='award'||child.phase!=='award'||!this.holdAtAward)return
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
 dealTable(g,level,bb){
  g.variant=roomEngine.gameAt(this.format,level+1)
  const ante=this.anteMode==='bba'?'bba':this.anteMode!=='off'&&level>=2?Math.round(bb/10):0
  roomEngine.deal(g,bb,ante,roomRandomInt)
 }
 dealSide(now){
  const level=this.level(now),bb=roomBlinds[level]
  this.side.initial=this.side.stacks.slice()
  this.dealTable(this.side,level,bb)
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
   this.game.types[destination]=side.types[seat]
   this.names[destination]=side.names[seat]
   delete this.places[destination]
  })
  this.side=null
  return true
 }
 level(now){return Math.min(roomBlinds.length-1,Math.floor((now-this.started)/(1000*this.seconds)))}
 set(phase,now,delay){
  this.phase=phase;this.deadline=now+delay;this.revision++
 }
 newHand(now){
  const g=this.game,level=this.level(now),bb=roomBlinds[level]
  this.initial=g.stacks.slice()
  this.dealTable(g,level,bb)
  this.visible=0;this.set('deal',now,1600)
 }
 isHuman(seat){return this.seats.indexOf(seat)<this.players.length&&this.seats.includes(seat)}
 proceed(now){
  const g=this.game
  if(g.done&&this.visible<g.board.length&&!['showdown','street'].includes(this.phase))
   return this.set('showdown',now,1700)
  if(this.visible<g.board.length){
   this.visible=this.visible?this.visible+1:3
   return this.set('street',now,roomEngine.streetDelay(this.visible,g.done))
  }
  if(!g.done)return this.set('turn',now,this.isHuman(g.actor)?30000:roomEngine.botDelay(g))
  const alive=g.order.filter(i=>g.stacks[i])
  const out=g.order.filter(i=>!g.stacks[i]&&!this.places[i])
  const sideRemaining=this.split?.liveCount()??this.externalLive??(this.side?(this.side.done?this.side.stacks.filter(Boolean).length:this.side.order.length):0)
  for(const i of out)this.places[i]=alive.length+sideRemaining+1+out.filter(j=>this.initial[j]>this.initial[i]).length
  if(alive.length===1&&!this.side&&!this.split&&!this.splitChild){this.ended=now;this.places[alive[0]]=1;this.set('finished',now,0)}
  else this.set('award',now,4400)
  // Archive the same filtered cards each seat actually saw.
  this.players.forEach((player,i)=>{
   if(this.split&&i===1)return
   const {game,seat,names}=this.view(player.token,now)
   this.history[i].push(structuredClone({game,seat,names}))
  })
 }
 tick(now){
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
  if(this.phase!=='turn')return this.proceed(now)
  const g=this.game
  const discard=!!g.discards?.length
  if(this.isHuman(g.actor)&&!discard){
   roomEngine.act(g,roomEngine.options(g).cost?'fold':'call')
   g.events.at(-1).timeout=true
  }else roomEngine.bot(g)
  this.set(discard?'discard':'action',now,g.events.at(-1).a==='raise'?850:520)
 }
 command(token,msg,now){
  const i=this.index(token)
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
  if(msg.op==='rematch'&&token===this.host&&this.phase==='finished'){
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
  if(this.game)base.field={table:this.splitChild?2:1,side:this.otherLive(),sideBusts:this.sideBusts,final:this.tableCount===2&&!this.side&&!this.split,paid:this.paidPlaces,bubble,waiting:bubble&&this.phase==='award'}
  if(!g)return base
  const seat=viewer===-1?-1:this.seats[viewer],ended=['award','finished'].includes(this.phase)
  const show=g.done&&(ended||this.phase==='showdown'||this.phase==='street')&&g.order.filter(i=>!g.out[i]).length>1
  const turn=this.phase==='turn'&&g.actor===seat
  // Copy only public fields. Never serialize the deck, other hands, tokens or future streets.
  return {...base,seat,turn:this.turnId(),names:this.names,places:this.places,choices:turn?roomEngine.options(g):null,
   game:{format:this.format,variant:g.variant,discardSeats:g.discards?.slice(),discarding:!!g.discards?.length,num:g.num,bb:g.bb,order:g.order,out:g.out,button:g.button,high:g.high,
    actor:this.phase==='turn'?g.actor:-1,stage:this.phase==='turn'||ended?'':this.phase,
    visible:this.visible,board:g.board.slice(0,this.visible),events:g.events,
    stacks:g.stacks.map((s,j)=>s-(g.done&&!ended?g.awards[j]:0)),
    showdown:show,saved:ended,done:ended,awards:ended?g.awards:undefined,
    hole:g.hole.map((cards,j)=>g.order.includes(j)&&(seat===j||show&&!g.out[j])?cards:[])}}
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
 const multiTable=current.split||current.side
 let next
 if(multiTable){
  roomCheck(current.players.length===2&&current.players.some(player=>player.token===successor)&&current.host!==successor,'Connect the guest first.')
  next=structuredClone(current)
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
 }else next=handoffRoom(current,successor,now)
 if(!next.history)return next
 next.historyOffsets=next.historyOffsets||[0,0]
 next.history=next.history.map((hands,i)=>{
  const removed=Math.max(0,hands.length-4)
  next.historyOffsets[i]+=removed
  return hands.slice(removed)
 })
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
function roomRequest(room,msg,now){
 room.tick(now)
 let token=msg.token
 if(msg.op==='voice')return soundRequest(room,msg,now)
 if(msg.op==='join')token=room.join(token,msg.name)
 else if(msg.op==='chat'||msg.op==='react'){
  const player=room.players[room.index(token)]
  const reaction=msg.op==='react'
  const text=typeof msg.text==='string'?msg.text.trim():''
  if(reaction)roomCheck(['Nice hand','Good luck','Good game','Congratulations'].includes(text),'Choose a table reaction.')
  else roomCheck(text.length>0&&text.length<=240,'Enter a message of up to 240 characters.')
  if(!reaction)checkTableLanguage(text)
  roomCheck(now-(room.chatAt.get(token)??-Infinity)>=1000,'Wait a moment before sending again.')
  room.chatAt.set(token,now)
  room.chat.push({name:player.name,text,...(reaction?{reaction:true}:{})})
  if(room.chat.length>30)room.chat.shift()
 }
 else if(msg.op!=='poll')room.command(token,msg,now)
 const result=room.view(token,now,msg.op==='poll'?msg.rev:undefined)
 if(room.game||room.fieldGames){
  result.matchId=room.matchId
  const from=msg.matchId===room.matchId&&Number.isSafeInteger(msg.after)&&msg.after>=0?msg.after:0
  const index=room.index(token),history=room.history[index]
  const localFrom=Math.max(0,from-(room.historyOffsets?.[index]||0))
  if(localFrom<history.length)result.completed=history.slice(localFrom,localFrom+50)
 }
 if(msg.op==='join')result.token=token
 result.chat=room.chat
 result.sounds=soundUpdates(room,token,msg.soundRev)
 return result
}

if(typeof module!=='undefined'&&module.exports){
 module.exports={Room,roomRequest,roomCheck,handoffRoom,recoveryRoom,restoreRecoveryRoom}
}
