const ranks='23456789TJQKA', suits='cdhs'
const deck=()=>[...ranks].flatMap(r=>[...suits].map(s=>r+s))
function mix(d,draw){
 for(let i=d.length-1;i;i--){
  const j=draw?draw(i+1):Math.floor(Math.random()*(i+1))
  ;[d[i],d[j]]=[d[j],d[i]]
 }
 return d
}
function cards(s){
 const t=s.trim().replace(/10/g,'T').replace(/[ ,]+/g,'')
 if(!/^(?:[2-9TJQKA][cdhs])*$/i.test(t))throw Error('Use cards like As Kh')
 return (t.match(/../g)||[]).map(x=>x[0].toUpperCase()+x[1].toLowerCase())
}
// Bit r represents rank r (2 through ace). The top five ranks retain the
// original base-15 encoding, including zero padding for partial boards.
function highRank(mask){return mask?31-Math.clz32(mask):0}
function straightHigh(mask){
 if(mask&16384)mask|=2 // ace also plays low
 const pairs=mask&(mask<<1)
 return highRank(pairs&(pairs<<2)&(mask<<4))
}
function packRanks(category,a=0,b=0,c=0,d=0,e=0){
 return ((((category*15+a)*15+b)*15+c)*15+d)*15+e
}
function score(cs){
 let seen=0,pairs=0,trips=0,quads=0
 let clubs=0,diamonds=0,hearts=0,spades=0
 let nc=0,nd=0,nh=0,ns=0
 for(let i=0;i<cs.length;i++){
  const card=cs[i],bit=1<<(ranks.indexOf(card[0])+2)
  quads|=trips&bit
  trips|=pairs&bit
  pairs|=seen&bit
  seen|=bit
  switch(card[1]){
   case 'c':clubs|=bit;nc++;break
   case 'd':diamonds|=bit;nd++;break
   case 'h':hearts|=bit;nh++;break
   case 's':spades|=bit;ns++;break
  }
 }
 const flush=nc>=5?clubs:nd>=5?diamonds:nh>=5?hearts:ns>=5?spades:0
 const sf=flush&&straightHigh(flush)
 if(sf)return packRanks(8,sf)
 if(quads)return packRanks(7,highRank(quads),highRank(seen^quads))
 const t=highRank(trips),other=pairs&~(1<<t)
 if(t&&other)return packRanks(6,t,highRank(other))
 const straight=straightHigh(seen)
 if(!flush&&straight)return packRanks(4,straight)
 if(!flush&&trips){
  const rest=seen^trips,k=highRank(rest)
  return packRanks(3,t,k,highRank(rest^(1<<k)))
 }
 if(!flush&&pairs){
  const p=highRank(pairs),q=highRank(pairs^(1<<p))
  const rest=seen^(1<<p)
  if(q)return packRanks(2,p,q,highRank(rest^(1<<q)))
  const k=highRank(rest)
  const next=rest&~(1<<k),j=highRank(next)
  return packRanks(1,p,k,j,highRank(next&~(1<<j)))
 }
 const mask=flush||seen,a=highRank(mask),rest=mask&~(1<<a),b=highRank(rest)
 const lower=rest&~(1<<b),c=highRank(lower),last=lower&~(1<<c),d=highRank(last)
 return packRanks(flush?5:0,a,b,c,d,highRank(last&~(1<<d)))
}
// A five-card rank depends only on the multiset of ranks and whether
// all suits match. Prime products give each multiset a distinct key.
// Cache the existing evaluator's answer for repeated Omaha runouts.
const rankPrime=Object.fromEntries(deck().map(c=>[c,[2,3,5,7,11,13,17,19,23,29,31,37,41][ranks.indexOf(c[0])]]))
const fiveRankCache=new Map()
function cachedFive(a,b,c,d,e){
 const flush=a[1]===b[1]&&a[1]===c[1]&&a[1]===d[1]&&a[1]===e[1]
 const key=rankPrime[a]*rankPrime[b]*rankPrime[c]*rankPrime[d]*rankPrime[e]*(flush?-1:1)
 let value=fiveRankCache.get(key)
 if(value===undefined){
  value=score([a,b,c,d,e])
  fiveRankCache.set(key,value)
 }
 return value
}
// Omaha always plays two hole cards and three community cards.
function omahaRank(hole,board){
 let best=-Infinity
 for(let a=0;a<hole.length-1;a++)for(let b=a+1;b<hole.length;b++){
  for(let x=0;x<board.length-2;x++)for(let y=x+1;y<board.length-1;y++)for(let z=y+1;z<board.length;z++){
   best=Math.max(best,cachedFive(hole[a],hole[b],board[x],board[y],board[z]))
  }
 }
 return best
}
// Showdown calculations receive only exposed hands and the visible board.
// Identical public cards produce the same estimate on every peer, without
// drawing from the game's deck or changing its random sequence.
function exposedEquity(holes,board,pools=[holes.map((_,i)=>i)]){
 const known=new Set([...holes.flat(),...board])
 const unseen=deck().filter(c=>!known.has(c))
 const shares=pools.map(()=>holes.map(()=>0))
 const ranksNow=holes.map(()=>0),full=board.slice()
 let count=0
 const omaha=holes[0].length===4
 function evaluate(){
  count++
  for(let i=0;i<holes.length;i++)
   ranksNow[i]=omaha?omahaRank(holes[i],full):score(holes[i].concat(full))
  for(let k=0;k<pools.length;k++){
   let best=-1,ties=0
   for(const i of pools[k]){
    if(ranksNow[i]>best){best=ranksNow[i];ties=1}
    else if(ranksNow[i]===best)ties++
   }
   for(const i of pools[k])if(ranksNow[i]===best)shares[k][i]+=1/ties
  }
 }
 if(!board.length){
  let seed=57271
  for(const c of unseen)seed=(Math.imul(seed,31)+ranks.indexOf(c[0])*4+suits.indexOf(c[1]))>>>0
  for(let n=0;n<4096;n++){
   for(let j=0;j<5;j++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const k=j+Math.floor(seed/4294967296*(unseen.length-j))
    const card=unseen[k];unseen[k]=unseen[j];unseen[j]=full[j]=card
   }
   evaluate()
  }
 }else if(board.length===3){
  for(let i=0;i<unseen.length;i++)for(let j=0;j<i;j++){
   full[3]=unseen[i];full[4]=unseen[j];evaluate()
  }
 }else if(board.length===4){
  for(const c of unseen){full[4]=c;evaluate()}
 }else if(board.length===5)evaluate()
 else throw Error('Invalid board length')
 return shares.map(row=>row.map(n=>n/count))
}

// Prefer playing the board when two equally ranked combinations exist.
function winningFive(hole,board){
 const omaha=hole.length===4,cards=board.concat(hole)
 const target=omaha?omahaRank(hole,board):score(cards)
 for(let a=0;a<5;a++)for(let b=a+1;b<5;b++)for(let c=b+1;c<5;c++)
  for(let d=omaha?5:c+1;d<cards.length;d++)for(let e=d+1;e<cards.length;e++){
   const five=[cards[a],cards[b],cards[c],cards[d],cards[e]]
   if(score(five)===target)return five
  }
 throw Error('No winning combination')
}
function omahaShowdown(first,second,board){
 const known=[...first,...second,...board]
 if(![4,5,6].includes(first.length)||first.length!==second.length||board.length!==5||
  new Set(known).size!==known.length||known.some(card=>!deck().includes(card))){
  throw Error('Enter matching 4-, 5- or 6-card hands and a five-card board with no duplicates.')
 }
 return Math.sign(omahaRank(first,board)-omahaRank(second,board))
}
function potLimitMaximum(pot,cost,stack){
 if(![pot,cost,stack].every(Number.isSafeInteger)||cost<0||pot<cost||stack<0||
  !Number.isSafeInteger(pot+2*cost))throw Error('Enter valid whole chip amounts. The pot must include the bet you face.')
 return Math.min(stack,pot+2*cost)
}
function equity(h,b,range,N=5000){
 const known=h.concat(b)
 if(h.length!==2||![0,3,4,5].includes(b.length)||new Set(known).size!==known.length)throw Error('Check card counts and duplicates')
 let d=deck().filter(c=>!known.includes(c)), combos=[]
 let patterns=range.trim().toUpperCase().split(/[, ]+/)
 for(let [i,c] of d.entries())for(let a of d.slice(0,i)){
  let key=c[0]+a[0]
  if(!range.trim()||patterns.includes(key)||patterns.includes(key+(c[1]===a[1]?'S':'O'))||patterns.includes((c+a).toUpperCase())||patterns.includes((a+c).toUpperCase()))combos.push([c,a])
 }
 if(!combos.length)throw Error('No matching hands in range')
 let wins=0
 if(b.length===5)N=combos.length
 for(let i=0;i<N;i++){
  let v=combos[b.length===5?i:Math.floor(Math.random()*combos.length)]
  let board=b.slice()
  while(board.length<5){
   let c=d[Math.floor(Math.random()*d.length)]
   if(!v.includes(c)&&!board.includes(c))board.push(c)
  }
  wins+=(1+Math.sign(score(h.concat(board))-score(v.concat(board))))/2
 }
 return wins/N
}
const sum=a=>a.reduce((x,y)=>x+y,0)
function tournament(bb=50,level=8,seats=6){
 return {level,profiles:mix(Array.from({length:seats-1},(_,j)=>j%5)),observations:[],plans:{},stacks:Array(seats).fill(bb*20),button:seats-1,num:0,bb:20,finished:false}
}
const formats={
 holdem:['holdem'],omaha:['omaha'],crazy:['crazy'],
 mixed:['holdem','omaha'],fruit:['holdem','crazy'],triple:['holdem','omaha','crazy']
}
function gameAt(format,level){
 if(format==='pineapple')return 'crazy' // previous solo settings
 const games=Object.hasOwn(formats,format)?formats[format]:formats.holdem
 return games[(level-1)%games.length]
}
function pairPower(h){
 const [a,b]=h.map(c=>ranks.indexOf(c[0])+2).sort((x,y)=>y-x)
 return a/22+b/40+(a===b?.28:h[0][1]===h[1][1]?.065:0)+(a-b===1?.035:0)
}
function deal(g,blind,ante=0,draw){
 delete g.contest
 delete g.blindClock
 g.num++
 g.predictions={}
 g.bb=blind??Math.min(2560,20*2**Math.floor((g.num-1)/(g.level||8)))
 const live=g.stacks.map((v,i)=>v?i:-1).filter(i=>i>=0)
 while(!live.includes(g.button=(g.button+1)%g.stacks.length)){}
 let pos=live.indexOf(g.button),order=live.slice(pos).concat(live.slice(0,pos))
 let sb=order.length===2?order[0]:order[1],bb=order[2]??order[1]
 if(g.variant==='pineapple')g.variant='crazy'
 const count=g.variant==='omaha'?4:g.variant==='crazy'?3:2
 let d=mix(deck(),draw)
 Object.assign(g,{order,d,hole:g.stacks.map(()=>d.splice(0,count)),board:[],paid:Array(g.stacks.length).fill(0),bet:Array(g.stacks.length).fill(0),out:g.stacks.map(v=>!v),events:[],done:false,high:g.bb,min:g.bb,acted:Array(g.stacks.length).fill(null),actor:bb})
 g.discards=[]
 if(ante&&ante!=='bba')for(const i of order){
  const x=Math.min(g.stacks[i],ante)
  g.stacks[i]-=x;g.paid[i]+=x
  g.events.push({i,a:'post',ante:true,x,b:[]})
 }
 for(let i of [sb,bb]){
  let x=Math.min(g.stacks[i],i===sb?g.bb/2:g.bb)
  g.stacks[i]-=x;g.paid[i]+=x;g.bet[i]=x
  g.events.push({i,a:'post',x,b:[]})
 }
 // A short stack covers the live blind first. The ante belongs to the main pot.
 if(ante==='bba'){
  const x=Math.min(g.stacks[bb],g.bb)
  g.stacks[bb]-=x;g.paid[bb]+=x
  if(x)g.events.unshift({i:bb,a:'post',ante:true,bba:true,x,b:[]})
 }
 delete g.dealReads
 if(g.rivalStats)g.dealReads=g.stacks.map((_,i)=>({
  width:aggressionRead(g,i,0),post:aggressionRead(g,i,3),fold:rivalAdjustment(g,i,2*g.bb,sum(g.paid))
 }))
 advance(g)
}
function options(g){
 if(g.discards?.length)return {discard:true,cost:0,raise:false}
 let i=g.actor,max=g.stacks[i]+g.bet[i],cost=Math.min(g.stacks[i],Math.max(0,g.high-g.bet[i]))
 const limit=g.high+sum(g.paid)+cost
 const potCapped=g.variant==='omaha'&&limit<max
 if(potCapped)max=limit
 let raise=(!potCapped||max>=g.high+g.min)&&max>g.high&&(g.acted[i]===null||g.high-g.acted[i]>=g.min)&&g.order.some(j=>j!==i&&!g.out[j]&&g.stacks[j]+g.bet[j]>g.high)
 return {...(potCapped?{potCapped}:{}),max,cost,raise,min:Math.min(max,g.high+g.min)}
}
function act(g,a,to){
 let i=g.actor,{cost,raise,min,max}=options(g)
 if(g.discards?.length){
  if(g.done||a!=='discard'||!Number.isInteger(to)||to<0||to>=3)throw Error('Choose one card to discard')
  g.hole[i].splice(to,1)
  g.discards.shift()
  if(g.discards.length)g.actor=g.discards[0]
  else{g.actor=g.variant==='crazy'?g.button:g.order[2]??g.order[1];advance(g)}
  return
 }
 if(a==='discard')throw Error('Discard phase ended')
 if(g.done||a==='raise'&&(!raise||!Number.isInteger(to)||to<min||to>max))throw Error('Invalid bet size')
 let x=a==='raise'?to-g.bet[i]:a==='fold'?0:cost
 g.events.push({i,a:a==='call'&&!cost?'check':a,x,b:g.board.slice(),pot:sum(g.paid),cost,stack:g.stacks[i],to:a==='raise'?to:undefined})
 if(a==='fold')g.out[i]=true
 if(a==='raise'){g.min=Math.max(g.min,to-g.high);g.high=to}
 g.stacks[i]-=x;g.bet[i]+=x;g.paid[i]+=x;g.acted[i]=g.high
 advance(g)
}
function advance(g){
 let alive=g.order.filter(i=>!g.out[i]),active=alive.filter(i=>g.stacks[i])
 if(alive.length>1){
  if(active.length===1)g.high=Math.max(...alive.filter(i=>i!==active[0]).map(i=>g.bet[i]))
  for(let k=1;k<=g.order.length;k++){
   let i=g.order[(g.order.indexOf(g.actor)+k)%g.order.length]
   if(active.includes(i)&&(g.bet[i]<g.high||active.length>1&&g.acted[i]===null)){g.actor=i;return}
  }
  // Crazy Pineapple keeps three cards through flop betting. Even an
  // all-in player must choose privately before anyone sees the turn.
  if(g.variant==='crazy'&&g.board.length===3&&g.hole[alive[0]].length===3){
   g.discards=g.order.slice(1).concat(g.button).filter(i=>!g.out[i])
   g.actor=g.discards[0]
   return
  }
  if(g.board.length<5){
   // Burn from the opposite end of the shuffle so recorded board prefixes
   // remain replayable. A transcript with just the board has no spare cards.
   if(g.d.length>5-g.board.length)g.d.pop()
   g.board.push(...g.d.splice(0,g.board.length?1:3))
   g.bet.fill(0);g.high=0;g.min=g.bb;g.acted.fill(null);g.actor=g.button
   return advance(g)
  }
 }
 const scores=alive.length>1?g.hole.map((h,i)=>g.out[i]?0:g.variant==='omaha'?omahaRank(h,g.board):score(h.concat(g.board))):[]
 const awards=potAwards(g,alive,g.paid,scores)
 g.awards=awards;g.stacks=g.stacks.map((x,i)=>x+awards[i]);g.done=true
 g.finished=!g.stacks[0]||g.stacks[0]===sum(g.stacks)
}
function potAwards(g,alive,paid,scores){
 let prev=0,awards=Array(g.stacks.length).fill(0)
 const ante=g.events.find(e=>e.bba)
 const livePaid=paid.map((x,i)=>i===ante?.i?x-ante.x:x)
 for(let cap of [...new Set(livePaid)].sort((a,b)=>a-b)){
  if(!cap)continue
  let pot=(cap-prev)*livePaid.filter(x=>x>=cap).length+(prev?0:ante?.x||0)
  prev=cap
  let pool=alive.filter(i=>livePaid[i]>=cap)
  const value=i=>scores[i]||0
  let winners=pool.filter(i=>value(i)===Math.max(...pool.map(value)))
  winners.sort((i,j)=>(i-g.button+g.stacks.length-1)%g.stacks.length-(j-g.button+g.stacks.length-1)%g.stacks.length)
  winners.forEach((i,k)=>awards[i]+=Math.floor(pot/winners.length)+Number(k<pot%winners.length))
 }
 return awards
}
// Independent parameters for entry, raising, calling down and bluffing.
// These are simulator inputs. The notebook only sees the public transcript.
// Text-only training references. Avatars and decisions are fictional.
const botNames='durrrr Aanya João Yuki Isildur1 Nia Kenji Sofía Ravi Maeve Lukas Hana Thabo Zeynep Mateo Noor Min-jun Amina Enzo Valeria Tariq Lucía Hugo Mei Idris Isla Arjun Léa Aziz Chloé Emre Akira Amara Pablo Zofia Omar Mila Bruno Anika Dalia Erik Rina Kofi Freya Wei Miguel Nimal Ada Deniz Zara Noura Theo Aisha Luka Inés Yusuf Soraya Finn Amélie Samir Katya Rohan Jin Carla Leo Sorin Fatima Niko Maya Diego Farah Ren Lila André Sora Imani Leila Ivan Neel Lin Amir Lars Aya Kai Tenzin Esra Aoife Vinh Selin Luca'.split(' ')
// Presentation belongs to the fictional character, independent of playing style.
const femaleBots=new Set('Aanya Yuki Nia Sofía Maeve Hana Zeynep Noor Amina Valeria Lucía Mei Isla Léa Chloé Amara Zofia Mila Anika Dalia Rina Freya Ada Zara Noura Aisha Inés Soraya Amélie Katya Carla Fatima Maya Farah Lila Sora Imani Leila Lin Aya Esra Aoife Selin'.split(' '))
function botIdentity(index){
 const name=botNames[index]||'Seat'+(index+1)
 return {name:name+' · AI',index,goal:[1,2,5,7].includes(index%8)?'prize':'title',gender:femaleBots.has(name)?'female':'male',type:index===0?5:index===4?6:(index*3+Math.floor(index/5))%5}
}
// Independent chip model. Memoize by the subset of opponents still unplaced.
function prizeEquity(stacks,prizes){
 const [hero,...others]=stacks,active=others.filter(x=>x>0)
 if(!hero)return prizes[active.length]||0
 const memo=new Map()
 function visit(mask,total,place){
  if(place>=prizes.length)return 0
  if(memo.has(mask))return memo.get(mask)
  let value=hero/total*prizes[place]
  for(let i=0;i<active.length;i++)if(mask&(1<<i)){
   value+=active[i]/total*visit(mask^(1<<i),total-active[i],place+1)
  }
  memo.set(mask,value)
  return value
 }
 return visit((1<<active.length)-1,stacks.reduce((a,b)=>a+b,0),0)
}
// Goals follow the entrant across table moves. Only a configured tournament
// carries this private context. Hand histories and live views omit it.
const botGoals=new Map(botNames.map((_,i)=>{
 const b=botIdentity(i)
 return [b.name,b.goal]
}))
function prepareContest(g,names,prizes,away,table){
 const notes=g.contest&&g.contest.hand===g.num?g.contest.notes:{}
 g.contest={names,prizes,away,table,hand:g.num,notes}
}
function otherStacks(tables,here){
 return tables.filter(t=>t!==here).flatMap(t=>t.stacks.map((x,i)=>x+(t.done?0:t.paid?.[i]||0)).filter(Boolean))
}
function recordReason(g,kind,data={}){
 if(g.contest)g.contest.notes[g.events.length]={kind,...data}
}
// Exact independent chip model for a closing heads-up call. Exclude
// uncalled excess and leave other tables at their public chip counts.
function tournamentPrice(g,i,j,cost,pot){
 const {prizes,away}=g.contest
 const others=g.stacks.filter((x,k)=>x&&k!==i&&k!==j).concat(away)
 if(!others.length||others.length>13||!prizes[1])return
 const hero=g.stacks[i],villain=g.stacks[j],total=sum(g.paid)
 const fold=prizeEquity([hero,villain+total,...others],prizes)
 const win=prizeEquity([hero+pot,villain+total-pot,...others],prizes)
 const lose=prizeEquity([hero-cost,villain+total+cost,...others],prizes)
 if(win>lose)return Math.max(0,Math.min(1,(fold-lose)/(win-lose)))
}
// A neutral, even-money stack collision estimates the extra equity
// required to risk the effective stack. This is a pressure indicator,
// not the actual price of an open. Include posted chips and away stacks.
function collisionPremium(g,i,j){
 const stacks=g.stacks.map((x,k)=>x+g.paid[k])
 const rest=stacks.filter((x,k)=>x&&k!==i&&k!==j).concat(g.contest.away)
 if(!rest.length||rest.length>13)return 0
 const risk=Math.min(stacks[i],stacks[j])
 const value=delta=>prizeEquity([stacks[i]+delta,stacks[j]-delta,...rest],g.contest.prizes)
 const win=value(risk),lose=value(-risk)
 return win>lose?Math.max(0,(value(0)-lose)/(win-lose)-.5):0
}
// If several players bust together, the larger starting stack places
// higher. Equal starting stacks share the places for the estimate.
function finishValue(g,stacks){
 const {away,prizes}=g.contest,i=g.actor
 const others=stacks.filter((x,k)=>k!==i&&x>0).concat(away)
 if(stacks[i])return prizeEquity([stacks[i],...others],prizes)
 const start=k=>g.stacks[k]+g.paid[k]
 const busted=g.order.filter(k=>!stacks[k])
 const first=others.length+busted.filter(k=>start(k)>start(i)).length
 const tied=busted.filter(k=>start(k)===start(i)).length
 return sum(prizes.slice(first,first+tied))/tied
}
// Price a closing overcall against two to four all-ins. Use the same sampled
// holdings and runout for folding and calling. Cache payout calculations
// by resulting stacks (including side pots, odd chips and tied hands).
function overcallValue(g,h,opponents,cost,trials=192){
 const i=g.actor,unseen=deck().filter(c=>!h.includes(c)&&!g.board.includes(c))
 const paid=g.paid.slice(),before=g.stacks.slice(),cache=new Map()
 paid[i]+=cost;before[i]-=cost
 const live=[i,...opponents],scores=[]
 const ranges=opponents.map(j=>{
  const bets=g.events.filter(e=>e.i===j&&e.a==='raise')
  return {raised:bets.some(e=>!e.b.length),post:bets.some(e=>e.b.length)}
 })
 function value(active,contributions,behind){
  const awards=potAwards(g,active,contributions,scores)
  const stacks=behind.map((x,k)=>x+awards[k]),key=stacks.join(',')
  if(!cache.has(key))cache.set(key,finishValue(g,stacks))
  return cache.get(key)
 }
 let fold=0,call=0
 for(let n=0;n<trials;n++){
  let left=unseen.length
  function take(){
   const k=Math.floor(Math.random()*left),card=unseen[k]
   unseen[k]=unseen[--left];unseen[left]=card
   return card
  }
  const holes=ranges.map(({raised,post})=>{
   for(let attempt=0;;attempt++){
    const pair=[take(),take()]
    if(attempt===6||Math.random()<.12||
       (pairPower(pair)>=(raised?.78:.70)||pair[0][0]===pair[1][0])&&
       (!post||shownBand(pair,g.board)>=0))return pair
    left+=2
   }
  })
  const board=g.board.slice()
  while(board.length<5)board.push(take())
  scores[i]=score(h.concat(board))
  opponents.forEach((j,k)=>scores[j]=score(holes[k].concat(board)))
  fold+=value(opponents,g.paid,g.stacks)
  call+=value(live,paid,before)
 }
 return {fold:fold/trials,call:call/trials}
}
function tournamentChoice(g,h,action,to,cost,pot,opponents){
 const i=g.actor,c=g.contest
 if(!c||botGoals.get(c.names[i])!=='prize'||!c.prizes[1])return action
 const remaining=g.order.length+c.away.length
 if(remaining<3||remaining>Math.max(15,c.prizes.length+2))return action
 if(h.length===2&&g.board.length===5&&score(g.board)===royalFlushScore)return action
 const stack=g.stacks[i],j=opponents[0]
 if(cost&&remaining<=10&&opponents.length>=2&&opponents.length<=4&&opponents.every(k=>!g.stacks[k])&&
    h.length===2&&g.variant==='holdem'&&cost>=stack*.15){
  const {call,fold}=overcallValue(g,h,opponents,cost)
  // Keep the original mixed decision inside a narrow sampling margin.
  if(Math.abs(call-fold)>c.prizes[0]*.005){
   recordReason(g,'overcall')
   return call>fold?'call':'fold'
  }
 }
 if(action==='call'&&cost&&opponents.length===1&&
    (cost===stack||!g.stacks[j]||g.board.length===5&&cost>=stack*.25)){
  const threshold=tournamentPrice(g,i,j,cost,pot)
  const price=cost/(pot+cost)
  if(threshold>price+.005){
   const share=callShare(g,h,opponents,cost,pot)
   recordReason(g,'icm',{threshold,price})
   if(share<threshold)return 'fold'
  }
 }
 // Reconsider a marginal reshove when we have little room to
 // survive a call. Preserve premium hands and urgent short-stack play.
 if(action==='raise'&&h.length===2&&!g.board.length&&cost&&remaining<=15&&
    (remaining<=c.prizes.length+2||remaining<=9&&!c.away.length)&&
    stack>=6*g.bb&&to-g.bet[i]>=stack*.55){
  const cover=opponents.find(k=>g.stacks[k]+g.bet[k]>=stack+g.bet[i])
  const [a,b]=h.map(c=>ranks.indexOf(c[0])+2).sort((x,y)=>y-x)
  if(cover!==undefined&&!(a===b&&a>=10||a===14&&b>=12)){
   const premium=collisionPremium(g,i,cover)
   const thin=a===b?a<7:a===14?b<10:b<12
   if(premium>.10&&(thin||premium>.21)&&Math.random()<Math.min(.9,premium*3.2)){
    recordReason(g,'risk')
    return 'fold'
   }
  }
 }
 // For non-closing bets use a conservative bubble heuristic. Protect
 // medium stacks covered by a rival when a shorter stack is waiting.
 const bubble=remaining===c.prizes.length+1
 const shorter=g.stacks.some((s,k)=>k!==i&&s>0&&s+g.paid[k]<stack*.6)||c.away.some(s=>s<stack*.6)
 const covered=opponents.some(k=>g.stacks[k]+g.bet[k]>=stack+g.bet[i])
 if(bubble&&shorter&&covered&&!g.board.length&&action==='raise'&&
    to-g.bet[i]>=stack*.5&&g.high===g.bb&&cost&&h.length===2&&pairPower(h)<.7){
  recordReason(g,'survive')
  return 'fold'
 }
 if((bubble||remaining<=c.prizes.length)&&shorter&&covered&&action==='raise'&&to-g.bet[i]>=stack*.5&&
    !cost&&g.board.length&&botEquity(h,g.board,g.events,opponents)<.6){
  recordReason(g,'protect')
  return 'call'
 }
 return action
}
// Store bounded public summaries, never private hole cards, deck or tokens.
// Retain the biggest win, a read-driven pot and a fallback for each bot.
function collectBotPots(book,g,simulated=false){
 const c=g.contest
 if(!c||!g.done||!g.awards)return
 const live=g.order.filter(i=>!g.out[i])
 const paid=g.paid.slice(),ante=g.events.find(e=>e.bba)
 if(ante)paid[ante.i]-=ante.x
 const [largest,second]=paid.sort((a,b)=>b-a)
 const pot=sum(g.paid)-largest+second
 const actions=g.events.filter(e=>e.a!=='post')
 if(!pot)return
 for(const i of g.order){
  const name=c.names[i]
  if(!botGoals.has(name))continue
  const own=actions.filter(e=>e.i===i)
  const net=g.awards[i]-g.paid[i]
  if(!net&&!own.length)continue
  const row=book[name]??={}
  const isRead=r=>['caller','folds','steal','reveals','wide','three','sized'].includes(r?.kind)
  const marked=own.findLast(e=>isRead(c.notes[g.events.indexOf(e)]))||own.findLast(e=>c.notes[g.events.indexOf(e)])
  const key=marked||own.findLast(e=>e.a==='raise'||e.a==='call')||own.at(-1)
  const reason=key&&c.notes[g.events.indexOf(key)]
  const win=net>0&&pot>(row.win?.pot||0)
  const special=reason&&net>0&&(!row.special||
   (isRead(reason)!==isRead(row.special.reason)?isRead(reason):pot>row.special.pot))
  const fallback=!row.win&&Math.abs(net)>Math.abs(row.other?.net||0)
  if(!win&&!special&&!fallback)continue
  const line=actions.filter(e=>e.i===i||e.a==='raise'||e.a==='call'||e===actions.at(-1))
  const step=e=>[e.i,e.b.length,e.a,e.to??e.x,e.cost,e.pot,e.x===e.stack&&e.x>0]
  const item={table:c.table,num:g.num,variant:g.variant,bb:g.bb,pot,net,seat:i,simulated,
   board:g.board.slice(),cards:live.length>1&&!g.out[i]?g.hole[i].slice():[],
   line:line.slice(-14).map(step),omitted:line.length>14,
   key:key&&step(key),reason,showdown:live.length>1}
  if(win){row.win=item;delete row.other}
  if(special)row.special=item
  if(fallback&&!win)row.other=item
 }
}
function botFinalists(book,standings,split=false){
 const seen=new Set()
 const finalists=[]
 for(const {name,place} of standings.slice().sort((a,b)=>a.place-b.place)){
  if(!(place>=1&&place<=5)||!botGoals.has(name)||seen.has(name))continue
  seen.add(name)
  const row=book?.[name]||{},pots=[row.win||row.other].filter(Boolean)
  if(row.special&&(row.special.table!==row.win?.table||row.special.num!==row.win?.num))pots.push(row.special)
  finalists.push({name,place,goal:botGoals.get(name),pots})
 }
 return {split,finalists}
}
const personalities=[
 // entry threshold, open aggression, postflop call bias, bluff probability
 [.79,.85,-.09,.025],
 [.70,.91, .00,.105],
 [.55,.28, .25,.025],
 [.58,.86, .05,.36],
 [.735,.55,-.04,.065],
 [.59,.90,.06,.25], // pressure in position
 [.54,.93,.03,.29]  // frequent reraises and larger bets
]
// Match showdown accounting. The big blind ante is dead money, even
// when the blind or caller cannot cover a full live bet.
function botCallPot(g,i,cost){
 const ante=g.events.find(e=>e.bba)
 const live=g.paid.map((x,j)=>j===ante?.i?x-ante.x:x)
 const cap=live[i]+cost
 return (ante?.x||0)+sum(live.map(x=>Math.min(x,cap)))
}

// Use all 990 possible opponent pairs for small heads-up river calls.
// Weight public aggression as in the sampler, retaining a bluff component.
function riverCallEquity(h,board,events,seat,result){
 const unseen=deck().filter(c=>!h.includes(c)&&!board.includes(c))
 const hero=score(h.concat(board))
 const bets=events.filter(e=>e.i===seat&&e.a==='raise')
 const opened=bets.some(e=>!e.b.length),pressure=bets.filter(e=>e.b.length).length
 const minimum=15**5*Math.max(Math.floor(score(board)/15**5)+1,pressure>1?2:1)
 let wins=0,total=0
 for(let a=0;a<unseen.length;a++)for(let b=0;b<a;b++){
  const pair=[unseen[a],unseen[b]],other=score(pair.concat(board))
  if(result&&other>hero)result.beaten=true
  const weak=(opened&&pairPower(pair)<.73)||(pressure&&other<minimum)
  const weight=weak?.2:1
  total+=weight
  wins+=weight*(hero===other?.5:hero>other?1:0)
 }
 return wins/total
}

// When an all-in player cannot win the side pot, estimate the chips
// available against each distinct set of opponents separately.
function callShare(g,h,opponents,cost,pot){
 const ante=g.events.find(e=>e.bba)
 const paid=g.paid.map((x,j)=>x-(j===ante?.i?ante.x:0)+(j===g.actor?cost:0))
 const cap=paid[g.actor]
 const limits=[...new Set([cap,...opponents.filter(j=>!g.stacks[j]&&paid[j]<cap).map(j=>paid[j])])].sort((a,b)=>a-b)
 let lower=0,expected=0
 for(const upper of limits){
  const chips=sum(paid.map(x=>Math.max(0,Math.min(x,upper)-lower)))+(lower?0:ante?.x||0)
  const rivals=opponents.filter(j=>g.stacks[j]||paid[j]>=upper)
  const share=!rivals.length?1:g.board.length===5&&h.length===2&&rivals.length===1
   ?riverCallEquity(h,g.board,g.events,rivals[0])
   :botEquity(h,g.board,g.events,rivals,h.length===4?96:256)
  expected+=chips*share
  lower=upper
 }
 return expected/(pot+cost)
}
// Sample from the unseen deck, never from g.d or another seat's cards.
function botEquity(h,board,events,opponents,trials=h.length===4?24:48){
 const unseen=deck().filter(c=>!h.includes(c)&&!board.includes(c))
 const ranges=opponents.map(i=>{
  const bets=events.filter(e=>e.i===i&&e.a==='raise')
  return {opened:bets.some(e=>!e.b.length),pressure:bets.filter(e=>e.b.length).length}
 })
 const rank=h.length===4?omahaRank:(hole,b)=>score(hole.concat(b))
 const made=board.length===5&&rank(h,board)
 const boardCategory=Math.floor(score(board)/15**5)
 let wins=0
 for(let n=0;n<trials;n++){
  let left=unseen.length
  function take(){
   const k=Math.floor(Math.random()*left),c=unseen[k]
   unseen[k]=unseen[--left];unseen[left]=c
   return c
  }
  const full=board.slice()
  while(full.length<5)full.push(take())
  const hero=made||rank(h,full)
  let ties=1
  for(const {opened,pressure} of ranges){
   let villain
   for(let attempt=0;;attempt++){
    villain=Array.from({length:h.length},take)
    if(attempt>=3||Math.random()<.18)break
    const weakOpen=opened&&h.length===2&&pairPower(villain)<.73
    const weakBet=pressure&&rank(villain,board)<15**5*Math.max(boardCategory+1,pressure>1?2:1)
    if(!weakOpen&&!weakBet)break
    left+=h.length
   }
   const other=rank(villain,full)
   if(other>hero){ties=0;break}
   if(other===hero)ties++
  }
  if(ties)wins+=1/ties
 }
 return wins/trials
}
// Only count genuine opportunities to open an unopened pot or make
// the first heads-up bet on a street. Keep variants and positions apart.
function aggressionKey(g,i,street){
 const late=i===g.button||i===g.order.at(-1)||i===g.order[1]
 return g.variant+'/lead/'+(street|| (late?'late':'early'))
}
function aggressionRow(g,i,street){
 const profile=g.rivalStats[i]??={}
 return profile[aggressionKey(g,i,street)]??={n:0,bets:0,shown:0,weak:0,strong:0}
}
// Grade a shown bet on its original board, never by the eventual result.
// A weak holding can be a draw. Only river air is treated as a pure bluff.
function shownBand(h,board,categoryOnBoard){
 if(!board.length){
  const power=pairPower(h)
  return power<.70?-1:power>=.91?1:0
 }
 const category=Math.floor(score(h.concat(board))/15**5)
 const community=categoryOnBoard??Math.floor(score(board)/15**5)
 const top=Math.max(...board.map(c=>ranks.indexOf(c[0])))
 const pair=h[0][0]===h[1][0]
 const matched=h.filter(c=>board.some(b=>b[0]===c[0]))
 if(category<=community)return -1
 if(category>=3||category>=community+2)return 1
 if(pair&&ranks.indexOf(h[0][0])>=top||matched.some(c=>ranks.indexOf(c[0])===top))return 1
 return 0
}
// Compare a revealed river hand with legal opposing pairs on *its*
// board. Two pair on a double-paired board may be nearly worthless.
// Two deterministic passes pair every unseen card with two partners,
// without consuming randomness from future deals or using hidden cards.
function riverPercentile(h,board){
 const pool=deck().filter(c=>!h.includes(c)&&!board.includes(c))
 let seed=719
 mix(pool,n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(n*seed/2**32)})
 const rank=h.length===4?omahaRank(h,board):score(h.concat(board))
 let wins=0
 for(const offset of [7,19])for(let i=0;i<pool.length;i++){
  const other=h.length===4?omahaRank([0,1,2,3].map(k=>pool[(i+k*offset)%pool.length]),board)
   :score([...board,pool[i],pool[(i+offset)%pool.length]])
  wins+=rank===other?.5:rank>other?1:0
 }
 return wins/(pool.length*2)
}
function betBand(x,pot){
 return x<=pot*.5?'small':x<=pot?'regular':'over'
}
function riverEvidence(g,seat,strength,band){
 const row=g.rivalStats?.[seat]?.[aggressionKey(g,seat,5)]
 if(!row?.ranks||row.shown<4||row.n<8)return null
 const bin=Math.min(9,Math.floor(strength*10))
 const sample=row.bySize?.[band]
 const use=sample?.shown>=4&&sample.bets>=6?sample:row
 const wins=sum(use.ranks.slice(0,bin))+use.ranks[bin]/2
 // Called bets are selected by the defending player. Keep some weight
 // on the baseline even with many observations.
 return {share:wins/use.shown,confidence:.85*use.shown/(use.shown+10),shown:use.shown,sized:use!==row}
}
function observeAggression(g,reveal){
 if(!g.done||!g.rivalStats)return
 const voluntary=reveal!==undefined
 const showdown=g.order.filter(i=>!g.out[i])
 if(voluntary&&(!g.shown?.[reveal]||showdown.length>1&&!g.out[reveal]))return
 let remaining=g.order.length,unopened=true
 for(const e of g.events){
  if(e.a==='post')continue
  const street=e.b.length
  // Omaha and Pineapple use their own river ranks. Do not infer
  // discarded cards or apply two-card opening priors to these games.
  if(g.variant!=='holdem'&&street!==5){
   if(e.a==='fold')remaining--
   continue
  }
  const opportunity=street?remaining===2&&!e.cost:unopened&&e.cost>0
  if(opportunity&&!e.timeout&&(!voluntary||e.i===reveal)){
   const row=aggressionRow(g,e.i,street)
   if(!voluntary)row.n++
   if(e.a==='raise'){
    if(!voluntary)row.bets++
    let sizeRow
    if(street===5&&e.pot>0){
     row.bySize??={}
     sizeRow=row.bySize[betBand(e.x,e.pot)]??={bets:0,shown:0,ranks:Array(10).fill(0)}
     if(!voluntary)sizeRow.bets++
    }
    if(voluntary||showdown.length>1&&!g.out[e.i]){
     let band=street===5?0:shownBand(g.hole[e.i],e.b)
     const weight=voluntary?.25:1
     if(street===5){
      const p=riverPercentile(g.hole[e.i],e.b)
      band=p<.35?-1:p>.75?1:0
      row.ranks??=Array(10).fill(0)
      const bin=Math.min(9,Math.floor(p*10))
      row.ranks[bin]+=weight
      if(sizeRow){sizeRow.ranks[bin]+=weight;sizeRow.shown+=weight}
     }
     row.shown+=weight
     if(band<0)row.weak+=weight
     if(band>0)row.strong+=weight
    }
   }
  }
  if(e.a==='fold')remaining--
  else unopened=false
 }
}
// Positive means wider than the prior. Shrink both sources independently.
// A few selected showdowns must not overwhelm a long betting history.
function aggressionRead(g,seat,street){
 const key=aggressionKey(g,seat,street)
 const row=g.rivalStats?.[seat]?.[key]
 if(!row||row.n<6)return 0
 const prior=street===5?.42:street?.5:key.endsWith('late')?.45:.22
 const frequency=(row.bets-prior*row.n)/(row.n+16)
 const cards=row.shown>=2?(row.weak-.25*row.strong)/(row.shown+8):0
 return Math.max(-1,Math.min(1,frequency*1.8+cards*2))
}
// Track completed public decisions only. Use the zero-equity
// bluff break-even fold rate (1 - minimum defense frequency) as a
// reference, not a solved range. Exclude timeouts and short all-in calls.
function rivalSpot(street,x,pot){
 return street===0?'blind':street+(x<=pot*.5?'small':'large')
}
function observeRivals(g){
 if(!g.rivalStats)return
 observeAggression(g)
 // Only a genuine heads-up button open facing a non-all-in three-bet.
 // No limps, timeouts, or action from earlier tables with more players.
 if(g.done&&g.variant==='holdem'&&g.order.length===2){
  const [open,three,reply]=g.events.filter(e=>!e.b.length&&e.a!=='post')
  if(open?.a==='raise'&&open.i===g.button&&open.to<=3*g.bb&&three?.a==='raise'&&
     three.x<three.stack&&three.to<=5*open.to&&reply?.i===open.i&&!reply.timeout&&
     reply.cost>0&&reply.cost<reply.stack){
   const profile=g.rivalStats[open.i]??={}
   const row=profile['holdem/hu/three']??={n:0,folds:0}
   row.n++
   if(reply.a==='fold')row.folds++
  }
 }
 let remaining=g.order.length,unopened=true
 const bb=g.order[2]??g.order[1],sb=g.order.length===2?g.order[0]:g.order[1]
 for(let k=0;k<g.events.length;k++){
  const e=g.events[k],reply=g.events[k+1]
  if(e.a==='post')continue
  const street=e.b.length
  const steal=!street&&unopened&&e.i===sb&&reply?.i===bb&&e.to<=3*g.bb
  if(remaining>2&&street&&e.a==='raise'&&!e.cost&&e.stack>e.x){
   // Track each response to the initial bet until the price changes.
   for(let m=k+1;m<g.events.length;m++){
    const r=g.events[m]
    if(r.b.length!==street||r.i===e.i)break
    if(!r.timeout&&r.cost>0&&r.cost<r.stack){
     const profile=g.rivalStats[r.i]??={}
     const key=g.variant+'/multi/'+rivalSpot(street,e.x,e.pot)
     const row=profile[key]??={n:0,folds:0,calls:0,expected:0}
     row.n++
     row.expected+=(e.x/(e.pot+e.x))**(1/(remaining-1))
     if(r.a==='fold')row.folds++
     if(r.a==='call')row.calls++
    }
    if(r.a==='raise')break
   }
  }
  if(remaining===2&&e.a==='raise'&&(steal||street&&!e.cost)&&e.pot>0&&
     reply&&reply.i!==e.i&&reply.b.length===street&&!reply.timeout&&
     reply.cost>0&&reply.cost<reply.stack&&e.stack>e.x){
   const profile=g.rivalStats[reply.i]??={}
   const key=g.variant+'/'+rivalSpot(street,e.x,e.pot)
   const row=profile[key]??={n:0,folds:0,calls:0,expected:0}
   row.n++
   row.expected+=e.x/(e.pot+e.x)
   if(reply.a==='fold')row.folds++
   if(reply.a==='call')row.calls++
  }
  if(e.a==='fold')remaining--
  else unopened=false
 }
}
function rivalAdjustment(g,seat,x,pot,multi=false){
 const key=g.variant+(multi?'/multi/':'/')+rivalSpot(g.board.length,x,pot)
 const row=g.rivalStats?.[seat]?.[key]
 if(!row||row.n<4)return 0
 // Shrink small samples and ignore differences under ten percentage points.
 const gap=(row.folds-row.expected)/row.n
 if(Math.abs(gap)<.10)return 0
 if(gap<0&&row.calls/row.n<.55)return 0
 return Math.max(-1,Math.min(1,gap*3*row.n/(row.n+6)))
}
// Local heads-up matchup estimates. Lower triangle in handClass order,
// 12 bits each for outright wins and chops. See tests/duel-equity.cpp.
const duelData=
 '059f4d4ce0fc03cf874f90e74a27c803ef845160d56be5a66b65b003ff825020b280840d7fc4147f641403df854de0a38f52ef8dc2f28d92f39242e5'+
 '03ff814f40aa9bc22b9aa2299a52289f8216a2e21d03ef8350c097a4a18fa4d18da2f190a7e180abb183ab619403ff8150f08aab411daa411daa511c'+
 'ae110db1c115b18123b2612503ef8350f078b000d4af30cfadd0d0b300c3b5b0c6b600d6b630dab6f0d9040f7e518066b3709bb2509bb16097b5408c'+
 'b90092b7a0a2b830a6b920a3ba40a403cf87517058b6606fb5306fb4006fb76063bb2065bae077ba1075bb1075bbb077bce078040f80558042bd0041'+
 'bc2040ba5041bac035be7032bd4045be5045bdb046bee046bfc045c1004603ef8257d0f9123e8644474743f55448c3dc4c02c94c22164ce1854cd112'+
 '4cf0c94df0974d007049403d11ddc4c760cbdc2107ae30a4adc097ae3088ae7078ac906aad2057acb04bad8040aed033b00026af501bcfe0f3051f5c'+
 '7390a64ec7ae4997f966a37469722d6be1596ad0d66b50876c50586c403f6cf02e6ce0246aa01a4ae72b5370d503df8574e0986d45c8730371495800'+
 '6a12266bf1586bb0d66ca0876c70596d503d6df02d6d70226b701967c5715410c56bb5af03ff8174c08682243b83d2288382284a27f46961586940d3'+
 '69b0826a60566a103c6b502c6b802069b0177b13f15320a67fa4177f341c041f7e75907694731a8e81568d91589171564aa7eb6720d4681084687056'+
 '69603d69302b6a202167f0178b72f150c0a08db2f88d62f691f2ec03ff8272606d9d423e9330d59310d696d0d49990d546382d64308664905565203b'+
 '66102b65d02264301793b2284e009397422b9632259ad21a9eb21f03df8474f059a681b299108697d0879bd0869e60859d808646f81a65105765803b'+
 '66b02a67a0206410179c519f4f2099a031969ef19ba3618ca77193ab319903ff8174f04fad613f9b30589b90589e0057a0b0579f7056a0b057473815'+
 '65503b66202967102064d017a291324f9089a6612aa6512daa011aad6122b16128b1013a03ef8375b03fb210ed9c703d9b80409f703da1403ca0b03c'+
 'a1103ba1c03c46e81c65502b65e021645017a800e850207bab10deaa10deaf20ceb180d3b590d8b560e9b5e0eb03ef83757034b610b89dd02d9c602c'+
 '9f402ca2702ca0702ca1302ba1c02ba2d02a47881165002162f018aad0af50406faee0a6ad50a6b16098b5209ab850a2b770b3b8c0b1b990b5040f7f'+
 '748029b880869de0239d1022a04022a26021a19020a10021a1901fa27021a2d02147e80f626018add07f4fb064b1207cb02079b3906eb6a072bac073'+
 'b99088ba1089bae088bb808b03ff8176f01dbf7054a1901ba0801aa2a018a53017a38016a42017a41015a4a017a5e018a6d018476810b4b051536053'+
 'b8104eb6e04eb63041ba703fbd5043bd2057bc9056be4057bef057bfd05803ef8359e0e154474112ce8244654d4993d94ce2d04e420a4d01874e1112'+
 '4e30cf4e60964e206d49b04050c6c75060a34207845f532e63020465f1426870c967508268b05568903b69902c69302266901a129dad7a309d586730'+
 '5447676ef33371d20074314072f0c572b08274105874a03d74502f75b02373901b5586a75d40cd128e7944a5554a23d94d72d550a20c4fe18c515121'+
 '51a0da51209e51107a4d704c5026f611edc3ca209adb2095dd60f4b06079b11071b1b062af3057ae804baec040af8035b0502ab18021b13019d02090'+
 'ca509fd860f4aec07daf806caf5061afa059ad704dae403eaf2035b0302bb15022b0f018d0a0e7cc70e4053f5878b09380a34d7075a24e17c06e3227'+
 '7091566fd0d46f60866ff05870903c71202c7140236ed0187af3037610786ee5a74a07eb6a22276c71556e50d66d50856e60576f603c6f702d6fb022'+
 '6d50186b453d68954e57f0b803df847820878ea22682d43586c2274e87b96d41536ce0d66d50876de0556d503b6f102a6e70216d701786c20175d071'+
 '80f4378352244a67e96971526c40d26b10846c20556c603a6d302a6d801f6ad0167ac4017953fa55609c7e242a03ef83787079998157949325910155'+
 '94e1554fe7ab6af0d26ba0856c10556d403c6cf02b6e00216ad01691113e7510648f831b8d815891f1524a97ea6940d369508369d0556ac03b6aa02a'+
 '6b701f68d0158bf2ed8702f55310908cd30091a2f3041f7d75606c9e70d69d424b9640d59a10d29cb0d54b77e267c08568205469203b6a002b69d01f'+
 '67a01694c0c874d0569da24493b0d596a0d79950d44b37de67a08367e05469303b69c02a69e01f67c01594322893922651a08b9602329a72219df228'+
 '040f8074105ba20089a601b29810859bd0879f00879d908648080564d05566203b66e02b67e01f64601698e07d72504da221a894f0849850839b4085'+
 '9e608746881d63f05764e03a66102966a01e6390159c619c98319a4e80879bd19ba05188a3718ea7619b041f7c76a04da54058ac21509c70569f1056'+
 'a12057a09055a0205549080066303b67802b68401f6620159b905174303ea8114b98b0569bb0559e8055a0d055a0405548080765603a65f02966e01f'+
 '64e015a2913d9eb13a4ef087a23136a6b126a9c12daca138b1513b03df86764040a6b03db121019c903da0903ba2403ba1a03aa1603ba2403c4947fc'+
 '66102b66f0206530179ca03a73d036acc0fc99a03b9d403b9f003ba1a03aa0b03aa1903b48580365a02a66501f63c015a680f8a240f64e9081a610ee'+
 'ab50dcad90e1b1a0e4b570e9b4f0fc03ef83762035a7602eb4d0c69d902da0802ca3402ca1702aa0c02ba1d02aa3502b4947fd6610206430179d702d'+
 '73b02cb050c09a502a9d902aa0602ba2402aa1702aa21029a2c0294817fb65702062e016a990bfa5a0b44e7077a970b3ad30a4b0f0aab400afb720b3'+
 'b760c5b800c5041f7e760029a80024b790989de021a05020a3001fa23020a16020a1f01fa2c020a3a0214937f56330179d9021738022b330929a5022'+
 '9d901fa0501fa2c01fa1101fa1701fa2601fa300204827f9624016ad0091a8f08c4dd070ac7087af9079b2c07cb6d082b95086b92098ba5099bae098'+
 '041f7d78601babe01bbe7066a18019a41017a5f018a45016a47016a46015a4d016a5f017a6b01748f7faa19019756018baa05f9e7016a08016a2e015'+
 'a4e015a44016a41015a4a015a59017a6a01647b7ffb35063af9060514064b30058b2704eb6704db95050bd8056bc2065bd0067be3067be806703ef84'+
 '5bb0c4740548728561124e844993db4dc2d74d620b4e417c4e61124ee0ca4f50974f606c4b903e6f74ed52b0926b832e41e78463c1fb66313c68d0c9'+
 '69407b69105369f03c69d02c69f02267b01a6f24f766631050e07641274060120263313c65e0c968e08368105168703869702b69402165f019128daf'+
 '7c60907465677af33e5327847252007501437450c575108174705775303c75802b75c02374601b6de5245e20b9721565127e7f4943e34d02d050b20e'+
 '50e18350c12051d0d951c0a35210754f104a76930c6e84f952e07641d77c63620166514168d0c96bf0816aa0566c303a6c102a6cf01f6a701750b6f4'+
 '12bda87ef09087d30a77554758473a7672007841417850c677008078705578b03c79702d78b02077a0178192e57cc07875755853b76f72c20074e13d'+
 '7700c575307e76005576d03b78402c77a0227550187205046ed5116150b3125e8449a3ec4d22dc51721a54419054312e54e0e55510ad559085517055'+
 '54b6ac5086fd127db2cca06fdd6075dce072de50ecb4605ab4f050b29045b1303daff037b0e02bb28025b3001db2f018d32066cd2075dba06ed910e9'+
 'b25057b2804fb36046b0e03dafc035b0f02ab1c024b3301eb28017d2706ad0c06dcc906ed490e2b05059b0f04db0d045b1603daef034b0502ab1d024'+
 'b2b01cb25015d190dacd10d1c8a0d605ef437af08392120292720a85b41c5d26df71215570e0d270e08570105671a03b72302b72901f7100168a01de'+
 '78506c8fa2078424145ba6e06d91526f70d16f20836ea0546f903a70402971201f6e70168b41df88f1e176105681a42157b71169b1546bf0d26e2084'+
 '6cc0546de03b6f00286f301e6ca0147d63e77ba3e47a93e058309603ff827b70749b514e9b31529543249811555d86d16f40d36f508370305570503b'+
 '70702b71d01f6e801692513a77e06097a15090d31994d1535c26db6d50d46d40826d00556da03a6e102a6f501f6c201692e13c8f51387560518ef318'+
 '91615158b7026940d36c00836b50556c00396c50296d601e6a80148c72fb8772f78552f455708f905301041f7d79b067a020d5a040d39d12539d40d2'+
 '9fd0d55d06d46af0856bc0546c803b6cc02a6d00206b60159660c97880579dd0d39d12519a60d19c80d25cc6d26b10836b80536c803a6d20296d801f'+
 '6af0159760c39510c575204697d24f96c0d09960d458d70169a0846900536a40396aa0296ac01f69101493d23a9372338ed22b52e08899a2329d0236'+
 '041f7e77805ca38087a30089a5f1bd9f5084a1a086a110835996ff68405569003a6a702a6b00206810159a407f75304d9fb086a211b79b80849eb082'+
 'a1e0835916fb67805668503969502a6a401d66901599a07f95c07f74e03ea111b89880869b80849e20835936fb6770556860386970296a501e675014'+
 '9c11af9881a297e1a25070859f0196a3019aa681a403ff8076d04da54056a4d057acb14d9f1055a22056a0c056a0b05756272b66a03b67402b68601f'+
 '6600169b9053744040a10056a811449b90549e6053a1b056a0705455f72965203866402a66f01e64f0149b7053982050722033a3e14198c0559b2055'+
 '9e5053a0a05455572d64503865502866201d641014a251419db1419ab12c4e2082a2f12ca5f12ea8f12fad213603ef8277603ea6e03fa6b03bb01110'+
 'a1703aa3303aa2703ba2903aa2103c57b71167402b68701f6610159de03a751036a2e03aab910e9e8039a0403ba2f03aa1a039a1f03a56e717667027'+
 '67501e64c0159cb03a99903972d02ca7b1029ad03a9c70399fb03aa2a038a1403856572065802866101d63e013a6d101a151039de0fc4d908ba750ea'+
 'aa10eaad20f2b150f8b4a0fc03ff8076f032a7d02da7502db3b0d6a1702aa47029a2902aa2a02aa2702aa3002a57871767801f6520169e402d75002c'+
 'a3b02bafd0d09e302aa11029a32029a23029a1e029a3202957670c66401f6430159d302d9a002b727024abe0c99a90299dd0299ff029a2802aa19029'+
 'a2b02856371365d01e633015a930d1a580c8a080c74ca087a950b1ad40b9afe0bab3a0bfb750c2b790d7041f7d773026a81023a7b022b670a8a1f020'+
 'a3a020a38020a2501fa1f01fa2d01fa3901f5747176400179df021740021a3d022b1c0a29e401fa0c01ea3c01fa1e01fa1d01ea2d01ea4001f57870f'+
 '62d0169e80239ad01e71801ead80a09b801e9d501da0e01ea2601ea1901da2601da3001e567716629015ac30a0a7909da3a09b4c107cac2089aed089'+
 'b2e091b57094b90096b900aab9d0ab041f7d795019ac1019abc019bdd074a47016a72015a5e015a58016a4b016a56015a67016a70017575711a27019'+
 '75e018a83018b96072a1a016a3d015a5b014a54015a42015a4f016a5d015a6c015572713a200189db017738016b5006c9de016a0c015a32014a59015'+
 'a3d013a4b014a5f014a6901556071fb2c075ae506cab006c50a071aeb058b2705ab5705eb9c05fbb4068bbe079bd2079be2079042f7b59b0ac8533e3'+
 '8663da8643d8120e844af2bc4972024b116d4c11034bd0ba4c80874d005e4cd0347e439c5200817b62007b620b41877462713e65a0ca66007f65e053'+
 '66203c67902967d0206540167f439776a1ea51406978220241673e5fa14062d0c865707f65905264d03666202966e01e6510167e33a974c1ec7301e5'+
 '4ee0544016705ce13f5f00c462407d65405064603965502965b01e63501711cdc77ba07f87b3fa8b21fe8af20554077171d1407220c472107c729052'+
 '72a03b74102d74702072e0188073c25c10958553e284a3e512ae7f4a22c24d92074dc1834dc1164ec0c94ec0944f60684fc03f84d1e47f339b52b06d'+
 '7bb1fd41b76b62613a6560c867e07d68505368503968e02a69901f66b0178451e37e43a87691e350d05641567a5fd13b6280c966107b684050689037'+
 '68a02868b01f660016512700122dbb7e807e94d1f88884028d91fb57d7427531407550c575407d75305175f03b77302c77902175a0198ff1e67bb06d'+
 '8663fe8a41fe54576a7261427490c673a07f74605274503b74f02a76502173f01880b3c08073b65ed09184d3e812be7f4932d64dc20b51d17850e122'+
 '50f0d652c09e52e07752704e8741e884d1e47df3b454005242469f63713d65a0c368e07a6b304d6ab0396c80256c301e69b0155506c95086eb126db4'+
 '81007b9751e697a1e98a13eb66266c78614577b0c579908078005079703a7a002a79c0227990179151b97f50639531e688c3e463f67875b13d7820c6'+
 '77107c76805078103778802978f02076b0169211ce8fc1c27c40588743e76016a471e13b7450c676207a75205176003877602977b01e7460148373af'+
 '82d39880f3ad62308b129e7e4872e04db2075181855431185470e05580af54808455405662460b5df60e5be62c122dbbce3053da8052dae052da1051'+
 'e480cdb7203fb52038b39030b2e029b24025b3901fb4a018b29015d07050cdf051d8e051d8c050e000d0b4d03eb4b037b33031b23029b1c023b2901d'+
 'b3a019b17014cfb04ccf404bcde051d6f04fdad0c9b2c03db37035b3602fb18028b19024b2401db35019b16013cf9050cdf04ccd004ecd604ed5e0c4'+
 'b0503eb0f035b0e02fb15029b0c021b1f01cb25018b01012d6c0c6d2a0cbcf10bdca10bb05ef427f50759db13c9d313c9de13c9c53027105af72a0cf'+
 '73108472f05573103973a02874d01e75101494d1247bd05f99b13d9a313d96f2fe6ea5af7100cf70d08170a05370403871402872c01d72601494c121'+
 '91611f78704d9781409502f96d55ad6d90cf6f90826f10526ed0396f902770f01b70201395d1289281288f112a76103e9382fd6a55ca6970d06c1080'+
 '6e30516d60386e00266f501b6ef0119342df8e22d18cf2cd8a82db583074040f7e7c7064a1c0d0a170cca1b0d0a3024ba270d26f55ab6f10846f7053'+
 '6fb03a70902670701e71801498d0c37be0549e70cc9ee0cca2924a9f00d26fa5a36f50836f805270003970d02770801e70f0139840c39550be778043'+
 '9b40ce9d92449b00d26dd5a96d30846d20526d90366e70276ea01c6ef0129860c194f0c591e0c17500369b42449870d06ab5c369a0826c10546ba039'+
 '6ca0276c401c6d101298d22e99322d94722692b2235530799e2225040f7f7b2058a3c086a3e084a45082ab01c0a45085a350846ea5ad6c90536d1038'+
 '6dc0296ea01d6de0149a107d78f04a9fd084a09082a701b4a0a081a350856e35a26b40536be0386cc0276ce01c6d30139a007f96907d78403c9e0085'+
 'a631b59d5082a090816e659f6ba0516bd0386c90276de01d6d001299f08097d07f94c07b74a02da1a1ac9a60829d00846ba5b869605269e0366a7026'+
 '6b401c6a7012a161ab9c91a39cc19e98219a533071a38190a7619403ff8079f04aa60055a59054a54054b1114fa47055a2f053a330526c55c669703a'+
 '6aa0286be01d6c10149d004f77603ba1b054a22053ace146a0c053a3c052a270546c05c368f0386990266aa01c6ae0139c105197c04f7520319da053'+
 'a9113e9d5050a07054a360516be5be68103868902669a01b69c0129b704e98504d94c05074a029a8e1419a80519cf0529ff0546bd5b567e03868c025'+
 '69e01c698012a6a142a371379f31369ee135506070a5f125aa2126ae2128040f7f78103ea6a03ba5b03ba5203ab53102a2f039a1b038a1903aa1a03a'+
 '69d5e867902968601e68e0149c9039750034a1c03aa1303ab0c1009f9039a20037a11038a1003968f5e866402867901c6740129c603998903773202a'+
 '9e1039acc0f79b90389ec03aa1c037a0a0386915e065b02766201c6630149b703698003794e038716022a860f59880379bb0379eb037a1703667f5e8'+
 '64602665501c657012aa50f7a700f1a290ea9f50e54d206ea790daaa90dfae20e5b210ea040f7f780031a6f02ba6c02ba6802bb7a0dba4b027a2b028'+
 'a29027a25028a2a0276b25d568901e6930149ce02975d029a2b028a2a028b3c0d2a0e029a2e027a22027a1b027a250276aa5cf67901c6790149d0027'+
 '99e02973b0239ed028af00cc9e00279fe027a21028a1d026a1a0276a15cc66401c6670129cd02899102995702771301eab30cb9a90279c60279f9026'+
 'a22027a160266925d765601c659012ad00cba8e0c7a570c8a1d0c24c507aa9f0b1ad20b3b0c0bab490bcb8b0c0041f7c782025a7c021a72020a6e020'+
 'ba60afa4101da3601ea2901da2601da2601ea3001e6b45d06780149e301f759020a3501fa3101db610a7a0e01ea3c01da2401ca1f01ca1901da2a01d'+
 '6a55ca66f0149d501f9a701f72e01a9f601eb2209e9d801ca0401ca2301ca1601ba1801ca2401b6a25cc65a0139d301f99201e96401f709018ae109a'+
 '9a201b9d701b9fa01ca1b01ca1901aa2301c6935d464b012afd0a2ab409da7909ba4809c4a707babb086afe088b2a08cb6808eba3097ba50a9042f7c'+
 '779019a7b018a7b017a70016bd607da47014a2b013a30014a27014a22015a37014a3b01467e5cb9e9017743018a38017a39015b91075a12013a38013'+
 'a2a012a1d014a19013a2d014a3e01366f5c49d20189a80157190159f3014b530719e1013a02013a39013a0f014a14013a2a012a3a0146615c29d5015'+
 '99e0159640156f5013b0606e9ae0139d5012a02012a1c012a07012a22012a3201264f5cdb1a076af5072a9c06ea660684ae075aef056b1705cb5005f'+
 'b7c065bbe069bc6079bd007a041f7d5890a094d2ce9382c993a2c39732c2122e8245d20c47017048210a4880c04890914990624910308b92a752b074'+
 '85614085113d88414541e77462e0ca63008363205364e03964e02865c0206390178cf2967fe13751405f81d13b84513e41b72d6010c462e07c631052'+
 '63903a63a02c64e0206260158af2ac7f51337b713550204980c13940466d5c80c65f907e62b05262803862e02863801e60c0178fb2958291337f4127'+
 '7c912e4e703e3fb5555a90c25d107960805063b03662502663501d635015129dad7cb0759852f794514193b1429671425407786fc0cc71607b711050'+
 '72203a72b02b72f0227010189002c95ab0999332da9302d296c2bf121e854a12074a117f4a41124b10cb4bf09c4c606d4c303d8d41378b42b753b05e'+
 '84c13c88913d42d75d62d0c965d07d65c05366e03966802866f02064a0168d812e8a22b27e713b52404f8441454216685f40c863307f66104f662039'+
 '66002766501e64d01591112b8d22b08251287e812b4f70394255575de0c361307b63b05066c03765e02566d01c66d0155176ed116dd47ec0779ea146'+
 '9962fe9691439a914259872f7360c873c07f73f05275403975802b76402173e01797f12e7a90649442f093513b97413a54a76d71a0ca72207e722054'+
 '72f03b73702a74302070e0179022dd8c42dc5cb0909212de9572d911fe834a32114df17f4e411d4e90da4ec0a55010794e70489091328de1328b12ae'+
 '53a04d87b13d42369b6280cb65e07f69605068d03769002869d01e67401694212390c1248e22a281c13252703e4305526120c763407e66f04f699035'+
 '69c0276a001c6a10135596bd5116e7120dbf81306fa0513c9fd13c9a62fb9ce14066967277c0c778707d77f05378203878502b78f02077301699712b'+
 '7e30599c71419422fa99b13f64c67175f0c775807e75e05076903a76f02a77e01e74101698f12296e1257bd04c93b2e797113e6136917230c573e07e'+
 '73c05374d03774102976101d72a01890f2d78e62c48bb2d05e808a9592d5122e814a62234dc18651511f5170e551e0b252208c52305895713194e120'+
 '90712a8d02bf55303643b57563b0c566907d69f04c6cc0356c30266ca01d6ce0126235f460c6095c563111fdc185106da3012aa27124a2a132a052d7'+
 '78455e7b90c37ad07c7b80527ad0397be0277cc01f7d30159a911b81e05d9eb12a9fc1279ae2d976a5587990c578607c7850507930367910297b301d'+
 '7a50159aa11c98711f7f50469c51299912d475a55175a0c577d07977705177c03478402879101d78d0139b411498411995b12a7c603b9792df71e57a'+
 '7210c473807976c05075703875f02777001c7750129642b69232bb90e29f8fa2ae611072122e8549d21a4dc1835121165440d55490ac55908055b055'+
 '7234fb6fd4fb6ec4fa6bc531128dafcff03ada503cd93039d8403add9038e990bbb8302cb70026b5b023b5b01db4b01bb5e017b3c012cfc03dce903d'+
 'd6d039d5c03cdb4038e500b5b7502cb56026b41022b3601db3c01ab47015b1f011ce5037cc4037ce1039d4503ada2039dff0b5b5202bb50028b37022'+
 'b3b01bb39019b45016b13011cd8038cc6039cab036cef039d90034db80adb2f02ab36027b3a01eb2c01cb20018b34014b08010d21034d13036cf0037'+
 'ce1033ced038d7f0a6b1f029b20024b2601fb3c01bb38018b44011b5400fdc60b1d8c0a8d2f0afcf10a5cb20a6057f507f6063a6f0c3a3b0bfa390c3'+
 'a8b0c3a8323c83147b73408473005173e03973402873f01e73c0139d10b67fa053a0d0c1a050bda560c1a7e23382a47b732083730052738038737027'+
 '74101d73e0149aa0b797b0b57bc0429cb0c0a220c0a2623481246a71608570805270c03870c02771a01c7140139a10b596a0b99420b67910339f10c2'+
 'a092277fc4746d60826fb0516f60376ee02770501c6f60119f30bb9c80b098d0b796b0b975902aa072297e84826a00806c704f6f00356d20256e401a'+
 '6f800f9df2159d422099021296f20e96821a58306703ff807ef054a5d082a5d083a52081aa7082af81b8a6508382f46c70605270803871302971801e'+
 '70a0129bd07d7bb048a1a07fa14080a6c080ab51afa6108481e4706f20546f803870102870d01c6f70139c407d9900787b503c9e6081a3f07eaaf1ab'+
 'a2a08281f4676ef0516fa0376fc02671101c6f70129c007a97e07795c07778202e9fa080a621a49f608280146f6d50526d20376db0276e801b6d1011'+
 'a0e0799ce07b99407d970074748024a541a19d307f7f147969e0516bf0346c20246cd01a6d3010a451a6a0819da0a19b9c219b9b619a553064a7b18f'+
 '040f7f7da04aa7b055a64056a61055aaa053b5a14aa6d053a6405382446f6d903a6dd0286f001d6ea0129df04e7b003ea2a052a20053a6e052b12148'+
 'a65052a510538124706c50396d30276dd01c6da0139c804e99004e78b0339e6051a32051ad013fa2d051a5805080c4676bd0386bf0266d101c6c2011'+
 '9cc05198e04f95105178102aa06050ac913f9f7052a290538094666b70386c30286d101c6c1012a1e04c9ce04f99a04e97005075401fa8d1389d904f'+
 'a0404f7f547769f03769b0246ac0196ba00faa713ea6213aa26136a281309ea13652a067aa6120ae0125040f7e7a703ea7b03ca6603ca6303baa8038'+
 'b8b106a51039a4d039a4f03a80e4816ac0296bd01e6b50149e5038788032a3003ba2303ba69039b4b0fda4b038a35038a3c0387f847c69a0276a801d'+
 '69f0139da03899503776a02a9ed038a2c038b0a0f5a12036a40038a2e0397f647568b02869e01c6930129c40389830379540357410249ef037ac20f3'+
 '9dd037a0b038a370387f347268002668801c686012a060379cb03799503696003773a01cad40ec9c30369eb036a1703680246a68002368d0196a1011'+
 'ae50f9aa60f3a6e0f3a1e0e3a320ea4eb064aaf0d3ae80dbb250e1040f8078f031a7702ba6d02ca60029aa0028bc10cba2f028a2a029a2d028a2c028'+
 '7e049868401f6850149df028763028a2902aa1c02aa5f028b7f0c4a29028a1a027a19026a170267ca49c67201c6710149c202998c02c73a0229e1028'+
 'a21028b330c29f1027a22027a10027a0b0287c549966a01c65b0139cb02a98c02a95002671701d9e6026af00ba9bf0269e8027a16026a0c0267c548e'+
 '65201c6510119fd0269c40269940259520266f9016abe0b49970259c60249fb025a260237d348a640019661010b080bfac90c3a890b9a490b6a1f0ad'+
 '4aa06aaab0a3adf0a7b190acb520af041f7e796025a87020a6d01fa7001eaac01cbd70b1a4701da3001da3a01ea3401da3b01e7f448a6780149e501e'+
 '768020a3601fa2e01ea6c01db970aca3a01ea2401ca1701ca2501ca2101e7e14896680139d701d9a001d74201a9ec01da3101cb4d0a5a0c01ca2c01c'+
 'a1601ba1801ca1801d7e747b65e0139cd01e98b01e95901c71e0179f601bb0b0a09da01b9eb01ca1e01ba1501ba1801c7d447e64d012a0801d9cb01c'+
 '99501c95b01b6fc012adf0989a701a9ce01a9fb019a2c01aa2001a7d848465900fb260a8ae00a4aa009ea5c09fa410954ac074ad0086afb088b3608d'+
 'b75090bba09403ff8278f019a99017a82016a73016ab3014c1907ea4b013a4d013a3a013a3f013a3c014a4f0147b14959fa017762016a41016a3c014'+
 'a6d014bd307aa47013a35012a27013a2a013a26014a3e0147a64909e30159b0015739014a01015a37013b90075a10011a43012a1f011a21011a28012'+
 'a3b01379e48b9d401799a0159640167120139f8012b4a06f9d7012a0a012a28012a1d012a23012a3201379a486a0f0149d201499801295e0136e9011'+
 'b0506b9ac0109d20109fb010a24010a1c010a2e0107e447cb55078b2a074aeb070aa606fa6e0674a406faef056b2605bb52061b93065bd306abd507a'+
 '041f7c59409aa062109f82129fa20ea3f1fea6f208128e8045c18546f11a47b0d148e09a4840724980439781fe55e0658eb0c88cd0c88fa0ca9200c7'+
 '4237a364307f64205365503966902866d01f64c0169591fc86c0bf54405189b0c58c20c68dc0c742476563e07e63a04d65003865802865e02063f018'+
 '9542078760bf8340bd51304288e0c58a20c241d66460907d63d04f64a03764902864901e62a01599a1ee8920b985c0bb8370b650d0378690c5416550'+
 '5ee07961404d64a03764302664801c6580139ce1f28ac0c08820be8300be8190bb4e702c4134395b307d5e704e61103565002563b01d634012128dae'+
 '78c068a0c22698a0ca9850ca9c60c69ec0ca50f79b6d40806da0526ed0396f90296ee01f6d201798220859008a9c420e9ac2129eb206a24212126e83'+
 '46118547411847c0d54900964970744900429310bf9391e75440508a40c58d30c58f80c242575e63407d62e05064e03764d02964a0206370169170c2'+
 '93f1f384e0ba51d0478960c58c00c141a66c5fe07e63104d63003c63702863901f6270149590c495c1f887b0b983b0b75110358880c541d54f5da07d'+
 '61204e63c03564902763901e6570139710c399f1f58740c384a0c582a0ba4f90294144315c007b5e404f61e03664702863b01d63f0134e2721123db8'+
 '7b8066a250cda0d2379b10d19e20c4a1d0c956475470307f6fb05171f0397280297260216fc0179ca0c17c0052a0822597f0c79c30c59f10c4559757'+
 '6fe07f70f04f71c03a72d02a73002070001899521997c20d5ae0849aa2189f8205a1f214123e844a218049e1224a80dc4c00a94c00804bc04e9510c1'+
 '9140c092920353b0478d60c19090c542a68563f07b66005266a03567602767201e64f0159850b894f0bd94e20486a0bd5240338b80c943154e61407c'+
 '62e04f67203766e02566b01d6840139b70bc96d0bc9971f78950bb86f0bb51802c42d42a5f407a61204d63e03567202767b01b67f01253c6ce5116f0'+
 '123dba7f9066a470c9a490c6a16234a170d0a4c0c865966f73607e74805174a03a75802a75b01f7290179d30bc7f0056a1d0c9a0d23c9e90c4a1b0c4'+
 '65f66073b07c73e05374903975702b77001f73a0179ed0c29bd0c07b00419be2349ba0ca9e10c461b68d72b07d71a05372f03873302872d01f713015'+
 '97621b98421f93521b5b50879e620ba0921e129e7e4a218c4e51274d30ed4df0b84ed0884ec05a99d0bc97f0bc9460c09511fd54d0348f70c4442565'+
 '64407967604b6ae0376a80256aa01c6a90139e30bc9b00bf96d0bc9832098930c453102b44e42b62007965304d67c03a6ad0276a801c6af0126085f0'+
 '60c5ed5d461e11edc282d063a580c7a5b0c3a600c4a6422ea6f0c676855d76c07b77705177b0377930277880207950159f90b6810054a350c5a380c4'+
 'a65235a380c877954177c07b77d04f77f03679302678901d7940149e90b69c80ba7ea0479fe0c0a0b2279fe0c775e54b75707e75304e755035767025'+
 '77201b76b0149f50bc9b30c399c0b87c40319eb22a9d40c472356672007b74d05174203874e02575701d7580139c52279ca21397e21d95d2175f506e'+
 'a1d215122e854a21854e51185180d95230ae51f08152705d9fb0b79d10be99b0bd96e0b799c1fd54802944d43864707a67804b6990366d00246cf01a'+
 '6da01170d50071e4f270f4f46d751611fdc185705faab0b8a750bda780bcac70b8aa921f89143f7b30807b60527b40357b10267ba01f7b7014a3e0ab'+
 '856050a540bba480b7a9a0b6ab022488943c7b407a7b60507ba0397bb0297c201d7b9015a050b19d90b2825042a100b7a690b7a6321687a43278d07a'+
 '79604f79403578902779f01d7a4014a070b69c80b59ad0aa7ee034a360b6a3f21685543075407f77a04f77803777502577301c777014a660ada220b0'+
 '9f20b19c40b07da02ba4a20e84644872307a74404b76503576002577001a778011a1020aa131fc9c31fb9961ff9ac1fe60d061129e824991824dd115'+
 '5190cd54809e54308154e0568283f98113fe8023e97f53eb7e13fc128db0cfe028da502ad93029d8a029ddf029e20028e9f0a8b8801fb6b01ab69019'+
 'b62017b64015b35011d0002bd0102bd5a02bd46029d92028ddd028ea10a3b7e020b6801bb68019b6b017b5e014b32011cea029cc4026ce3029d26028'+
 'd76027db6026e510a1b7201fb5801cb52019b4b015b47013b1f010ce5028cb3026c87028ce0029d56028d9d025e000a1b4901fb5701cb42017b41014'+
 'b45013b15010d3b025cf7024ccb025cc2026cf2025da0026dd1097b4201db4c018b57017b48013b42012b5c00ed79026d32025d0f023cfc026cf3022'+
 'd08027d96093b2d01db35019b47016b60014b50011b5400edc10a0dc8097d81093d37099d0b094cdd08c05ff41805056a71079a6c07aa63078ab6078'+
 'af907bb0819e93336772c05173903873a02673401e7270139d40747fd046a67078a35078a7e077ac307baff19f93836072d05273603873d02773b01d'+
 '72e0129d60749ca0777f7039a0b079a46076a9207bafd1a093635c73005273903973b02773401d7260139d40709a107496f0717b602ea17077a5607a'+
 'aa919691935570e05171403671202671001c703012a1e0719e60719ab06f979073787022a3c078aa31919143546db0517020366fc0246f701a705010'+
 'a5e071a240719ed0749c50729a607275901ca9a1938f936b6a30506cb0336f40246d601a6ec010a5a192a5a188a4f189a0718ea0417f9fe18a585059'+
 '042f7b7fb048a83053a69052a6d052ab4051afd052b55149a8a05392936270303971102971701d7100139dc04e7e103fa42052a40052a8004eac1052'+
 'b58140a8805492b36170903970f02771001c7110129d90509a804b7c0030a03050a3d050a86051b1413ea7d0539193566f30396f802770801b6f9011'+
 '9cb04f9a704e96f0507b6027a1604fa5004fb0f137a4a05391c3556f90376ff02870601b6fa012a1304c9da04d9b004c98004b77a01da2c04dad1131'+
 'a2205091834d6df0376da0246e40196ee010a5e04da2804d9ed04c9ba04e98f04a755019abe12ca0205090a35a6a30356cc0256d001a6ce010aa8135'+
 'aa413fa71129a59135a32128a2412255e05bae311d03ef827cd03ca8103aa6e03aa67038ab2037aeb037b910ffa72038a6c03a92c3576d50286e101d'+
 '6d90139e803a7b8035a4503ba2f039a79038aae039b8d0f8a6c037a6b03992f3526dc0286e301d6d60139d10369a90397980299f2037a3f036a71036'+
 'b470f3a69037a5a03891b34a6c20276c901c6c40129c803799003696b0337730229ff037a3c037b0d0f1a30037a6303890f34b6bd0266bc01c6b4011'+
 'a0d0369e00369ad03596b03276a01aa1d034b150eba0d035a3a03791f3496b40266c30196d0010a48036a100369e00369ab03398c035737016ad80e7'+
 '9e2035a1503691035b69f0266a201a6aa010ad60f4ae50eba9d0eba600e4a730e2a320e051405daf10cfb270d7040f807a902ea8402ba6c02ba5d02a'+
 'aa9027ad9028bbc0c5a4a028a4d029a4d02991e35a6ae01e69c0149e402a79a029a4002aa2a027a6b028aa6027bb60c6a49028a49028a4b028914356'+
 '6b001d6a70129d10299ac02c76d0239ef029a2c027a60027b700c4a43027a38026a3c02790a35569b01d68f0129c802799d02895e02874401c9f5025'+
 'a2d027b2f0baa0f026a3c025a2f02790135269401c689012a050279d002599f02795e0257280169f9024af90b49ea025a19024a4e02490e34b67901a'+
 '690010a330279fe0279c802699502896c023725014b0b0b49cb0249f7025a2402691e34d68001a68b011b060c4b0f0c4ac50b7a860b3a5a0b0a630af'+
 '4d605cada0a2b200a4b610aa03ff80782024a7a021a63020a5b01fa9401dad301ebd909ea2401da2601da2801da2c01f8f837966e0149cf02076901f'+
 'a3e01fa1e01ea6501ca9301dbdd09da2301da1f01da1f01da2401e8f737266d0139bc01e99701f73a01e9e701da2a01ca5401db8c099a1c01da0c01c'+
 'a1701ca1401e8e236a65e0139c002098701f95001d7230199ea01ca1701cb4a0939e601da1101ca0b01ba0b01d8de36964b012a0001d9ca01b99401c'+
 '95c01b7010139e8019b1a08c9c301a9f0019a23019a1d01a8ea364656010a2c01c9ed01c9c001d98b01b95301a6dc012ae908799c01b9cd0199f901b'+
 'a3101a8f1369649010b23099b21098ae7092a9b08ca78084a4208249a05fadd078b0707ab4207fb87083041f7e792015a8e016a72015a6f015aaa013'+
 'ae5012c0607da4d013a38013a3a013a3b014a3d0138c93709eb016774016a48016a39015a6b013aab012c02080a47012a39013a34014a3d013a3b014'+
 '8ca3719dd0149b60147420139f9014a33012a6e012bb507ba3f012a25012a24012a26013a280138b63699ce0149a10159680147250129f5012a2f012'+
 'b7a076a0f012a2a011a1e011a21011a210138b0365a080149d601399b01396201270300f9fb011b3106f9dc00f9f900fa26010a22010a1f0118fb357'+
 'a47013a070149d301299401295b0116f300fb0906c9b900f9d600fa0e010a3d011a2c0108f6367b55077b53074b13079acc073a9c067a6506c48e070'+
 'afa058b2205ab6405eba6063be206903ef835ad095a8417aa91179a7917dabc16baf0176af7180124e8345b11f4710d248709949506f4830429f0167'+
 '56c05992008090908193608095707f99208043678b64405364503865c02966e01f63c0169f416a8b807f55c0478f308090407f92407b96307c427786'+
 '64205164c03965502a6660216460169cc17188907c87d07a53c0378d307b8f807a92a07d42368863a04e63403664c02866301e635015a1c16a8d107b'+
 '8970778750795250308b307d8e307f41d55161404d64a03664c02664d01b659012a5515f8e60768b607e87c0798460774f50258b207c40e4335d9051'+
 '61603864d02864901a643014a4118092507a8ee0758bb07b88707684807a4ff01f4213345b904e5f603663102765e01e640012122dbb7a805da9f195'+
 '9db0849d3080a0407fa3c07ea2c08251979a6db0526e80396ff0297020216d3019a0718c59408fa4c18ca3e18aa8117cabe184ae6185123e8745c12a'+
 '4700de4800a948f07c48005397507f9b216e56704a90507f92c07c94c07d96e07e42a79864105065103865d02866a02063b01696707d9a317a893079'+
 '54803b8eb07c91107d91e07e41668f64705063b03864c02866001e62f01599507b9e51718ba08087007d52d02d8c707c8e807d42d54c61304f650037'+
 '64202666901c6500149b6074a061808cf07b89307787907950e0238bc07942a42b5f704d61c03465b02964e01c64d0139b2081a4c16b8f607b8cd077'+
 '87c0788570774e002042733a5cc04e5ff03562b02665501c6440144e4712123db87ae054a5d081a8f1a29cd0809fe07ea4007da2508152878d6d7053'+
 '6e003970202970c0206dd0189f707a791049a6119c9a70829da07b9f507ca2d08151579c6cd0506e10376f20296f80206bf015a0218a9d1181582075'+
 'a13184a4a179a7c17aaaa18c11de8946612d46e0e04900aa48608447e04e95107692d07a99616c54a03a8f407c91d07e93f07f42f68063705062f039'+
 '64002865001e62001699307a95e0789a317189e07953602c8e807c90907a43354b61e04e64b03764202465701c6510159c807e9950769d516b8c0078'+
 '88007550e0258d10794354285f605162703965f02565801c6440139bf07c9ac080a141808e40748a607a8680755020244323345d20505fb036634026'+
 '65901d6480135066f54e470311fdc27da059a6f080a77082a981a8a4007fa64080a5507d62a69070b05471d03b72f02974101f709016a0d0787b604c'+
 'a3d07ea5b19da0707fa3107ca6208263868770505070b03671f0297310207030169f607f9bc07c7b903aa5619e9d1081a0707ba2c08362368c70304e'+
 '70a03771f02972d01e6fa015a0d18d9c418c9b41905aa07da3818aa7a18baa718e11fe8649c1304950f84ac0b84c808e4af05f9bb08099307f96007d'+
 '9aa17054e02f90f07c93a07d43156864704f67c03468202568701d67e0149f80799c50799930799df1788af07953c0268fc07b43d43261304f651038'+
 '68902767f01c6800139e20749ef07f9cd07b9f917e8d007a89907752301e44532a5fc05163503565d02669501c66f0145e86205fc60a5db61711fdc1'+
 '804056a84081a7e07ea8707bae21ada8707ca7907e76855074905175803776602976801f764015a0507c7e304aa4807ca4707da971aea54079a8107c'+
 '76454674005173d03874c02875d01e74f014a0b0799e00787e703ca2107fa991a5a2707aa4608176954473a05173e03775902875b01d754014a0407f'+
 '9de0739b007e7ba030a5719f9f707ea2a07e72a56d72a04f72003772a02673301b731014a3e194a1718c9fa18e9cc18c5cc06da71181aa518c125e81'+
 '4901224e40dc4db0af4f00884f005ca0d0789ee0759ac07d97607c9ea16d54902193a07a44342e65704d67f0336aa0256a20196b2012a0807a9ee079'+
 '9e407c9aa07c9fb1788dc07352701e45032461b04e65d03468a0266b501a6b40107104ff7044e96ff4f56d351e126db2847053aa307ca93081a9907b'+
 'aec07ab261a2aa907f88b44178605178f03a78f02879b01e78e015a2907c81e045a5f079a5807caa307cae819baa307b88242c77f04d77c03b775027'+
 '78c01d774013a2007c9fa07381b037a3307ca7907aadd19aa7107a87642f77a05077903778302779701c76f013a2707b9d807a9b40767d1030a47076'+
 'a97193a3f07d86842a75c05175303776302476b01c750013a67070a330779f906f9d30717c1022a8818ea1907b85244072404b74f03374e02375301d'+
 '751012a7218ca5d184a3b18ca0018c9f01825f2066aaa17b11fe874981174de0d351c0a352d08450f057a2b07ea3407ba050769cf0789b1077a17167'+
 '54401d44f33364504b66e0346ae0266d101a6c70118283fa8213d681c3e48033ea7de3f6127db186904fabf074aaf077aa1073af0072b33073b3118d'+
 '98f32d7b40517aa0377c00277b301d7aa015a3f07185b044aa8074a7a072acb071af0077b2c19197d3397ab0537b30397bd0287ba01b7ac014a33071'+
 'a25071849036a53072a89070acf076b2f18d97d32d7a80507b50397c60287b901b7b1014a2906ea040739e706981602ba57070a99073acf18e95c331'+
 '78904f79a03479802778f01c783014a8006fa4706ca090709dc0717e4021a85073ace17d96632876304f77a03177c02477c01b788011ab6076a8706a'+
 'a53074a2f06a9fc06c7c701eabe18a95433271f04f75e03277102675801c76f011a8a183a7c17aa75181a4b172a2117aa3517561b05711ce88492118'+
 '4da0ce51c09e55607254d05590f2fd91f2f38f93038d23078fa2ef8df300126db3cfe020da301fda401dd8901eddb01ce2301be1b01ceae098b89018'+
 'b85015b84014b83014b3a012cf401ccf601dd5801fd4501ed9401ddd801ce1c01ce9c096b78017b7b014b70013b73012b37011cf101ecac01ecf3020'+
 'd1101dd5101cd8e019dcd01de9d094b80017b85014b6c014b7d012b2e011ce801bca401cc6d01ecd901dd2e01ad7201bdb101be4f093b6d016b62013'+
 'b5c013b57011b1f010d2d01cce301aca901ac9401dcf2019d6a019da6019e1708eb5f014b79013b67011b6100eb6100fd7301bd2c01dcf801ccd501c'+
 'cc801ad0001ada9019de3087b4b014b5f013b7c012b6d010b5600ed5f01ad6c01dd2701dd05019d0a019d0701bd0b01bdab083b37015b4f012b61011'+
 'b73010b6200edd308ddc9090dc908bd7d08bd3e07fd2d07eceb07b053f5981b046a8b04ea8d04da8704cac704bb0a04db1a04db74131a1428572f039'+
 '74302674101d72d0139ed04c80503ca4d04ca4e04ba91049ace04ab1a04db5d133a0128a73303873402674101d72a0139ec0499b50487f102fa4f04b'+
 'a5704ba9304bade04bb6112ca0127b72e03873802773e01d72d0139e904a9b20489b70497f1027a3704aa68049aa504bb5d12d9ff27c72a03873e026'+
 '73f01c734012a240499eb04a9c90479ab0497b401fa3f049a8404ab171279ee27771003871402471f019722010a6a049a310479f50459ca0499a2047'+
 '77b018a6304bb081249f02776df0376ff02570301b704010a7704aa7e048a3e048a150499ec0499d004a75b014b0611f9e12806a80366cd0266fd01b'+
 '6ef010ac3125ab6124aae121aab125a6a11ea68111a5a11957c052041f7d7f703aa8c03aa8e039a74039ab1037ae7037b04037ba00f5a9d03aa1827b'+
 '70702871401e7000149f20367da030a4f038a38039a7c037abb038b02037b930f5a920389fb27670602870c01c6fd0139f00369b90347ca028a0c036'+
 'a53037a84036acd038b8a0f2a8903a9fb27970802770601b6ff0129d80379a10379780367ac022a16036a45035a89038b4a0eea810389ed2726f0026'+
 '6fe01d6eb013a1b0349ea0349b80379840377a5019a33035a67035b4f0eda650379fa26d6f80246f801a6ff011a5a034a220349e60359a8037991032'+
 '76a015a40034b120e2a390379fa26d6da0256e30196e4010a5f035a67036a2b0359ee0359ce0339a8034739014b0d0e2a190379f326f6a10266c901a'+
 '6c8010af30efadc0e7adc0e8a9d0e2aad0e2a6a0e3a5d0db540052b360d103ff817c8031a8402aa85029a73028aaf027ae4029ae6028bcb0c2a7f028'+
 'a80028a0f2786db01e6cc0149e602a7b5027a4a028a33028a6f027aa2027ae6029bb20bea6b027a6d0269fb2706d201e6c90139e50279b202779f023'+
 'a0c028a41026a71027aae027bb10bea68027a6f0279fe26e6d101d6c80139d302799902a97e02778201da02027a37027a70025b6d0baa66026a59028'+
 '9eb2696c301d6ae012a0a0279d20249ae025974027767017a09024a48025b360b3a3c025a6d0269f72616bc01a6bf011a3b027a0c0269d702799a028'+
 '97302275a013a2d025b460b4a19025a4c0259fb2616bf01b6bd010a4a025a3c026a0a0269cd0289b502499d023727013b110ae9f4025a290269ff267'+
 '6a501a69f010b1d0b8aff0b9b040b9ac30b3a990aea9b0b2a570ac4f9054b2609db650a303ff807a7024a7c01fa7701ea5f01faa201dad201eadb01d'+
 'be309aa5201ca5901ea5601fa072736940159df01f78901fa3b01ea2d01ea6e01ca9b01cad101dbd3098a4601ca4801ea4901d9ec2726960149e0021'+
 '9a601e77f01ba0801da2d01ca6101da9901cbcc09aa4201ca4901da4801d9ee26e6970139ca01f99601d96001d7520179ef01ba2401ba5701cb8d092'+
 'a3801ca3101ca3101d9d426a67e0129ff01d9cf01d99b01d96601d72f0149fc019a3501bb5608ca21019a4a01aa3d0199e1264687010a3301c9ff01c'+
 '9c801d98901a965019718011a0101ab270869f701aa2101aa5001b9ed26867b011a3001ba3301d9f701e9c401d99601b96701a708012b310869c801a'+
 '9ff01aa2b01b9ff26467d011b37092b1a093b1e090ad808eaa3087a77083a8f07c4ba059b0a074b47078b8707d042f7b779017a7f016a7f016a66016'+
 'a97014ad5013ad4012c1606fa3a014a38013a3e014a3d0149ab2939e8017763014a3d015a27015a5e014a9c012acc013bfd06da2a012a2a013a2c014'+
 'a2e01399928d9d501599b0167500149ff015a28012a5f013a95012bf806da25012a27013a29013a2e0139922889c801498c0159720157200129e6012'+
 'a26011a59011bc1065a19012a14012a12012a180139862829ff0139c201399001395c0146ff0109ea010a1e010b760639ec010a1d011a17010a13011'+
 '9cd271a38013a010129c90139880129570116ee00f9f900fb4905c9ce00f9fb010a33010a230109cc281a28012a2e0129fd0139bb014984011967010'+
 '6de00eb0f0569a50109d9010a07010a3d0119d0282b5b066b52067b48067afb067acd05ea9505fa6505848f05eaf804ab2e04eb71052bb4059040f7f'+
 '5b1082af6112ae9111add112b21106b4a106b54118b4b122123e8746b0d447c09c478070489043a4610857104894105294b05495f05197d0549ba053'+
 '9b005542579064403e64b02a65d021640017a461018d904f56204090c0519250529470529910509b705342778763e03964a02a65601f642017a26109'+
 '8d004e8a405455e03090e05191c05095005197f0514266ba65103865102865501e641015a710ff8f704c8b205189f04f5350288d205191904f93a050'+
 '43056665103664502765b01b663015ac010190304f8dd04e8af05187004d5210228e505190a04f42942c61703564402864001e64b014a9b11095804b'+
 '91204e8db04c8a30478710494fc01a8de04e4293295f003862002965e01c658012acb11093f05294504d91604b8c904f89904d87604a4f201841126f'+
 '5c60365f302862d01e64e01412adaa7be050b00133a030559fc056a34051a4b054a3c055a5805351e7976d70396e50296fd01f6e3018a7411f5ba085'+
 'aa711faab124ade113b0d116b40123b4812d125e844630de46d0ae48707e48a05198804ea1511157403f9270569470519740529850519bd04f436789'+
 '63a03764f02866501e643015981050a081188c804d55f03092105092905094d05298504e4326b464203a65202865701e6400139c004ca431098d404f'+
 '8c404f54b0268f904e91604f95305443056b64c03965202765d01c6710149e6052a7e10890304c8cc04d88f04d5350218e305291d05243442862c038'+
 '64f02665f01c6620139b5052a9a11690f0508e304d8b204587f04c51101c8ed0524223245f503962e02765b01c6560139d7054aad12194505192104d'+
 '8e90498b10558680524ff0174372625d203760b02564101d65f0124e7721130d9e7c004ca89056ae7141a04054a3b053a6b053a5d053a4f05853f77d'+
 '6e003c6ff02870901e6f0016a1e0547a303fac013f9db051a09053a34050a59051a4d0555317836e20387000296ee01f6d9016a5e12aa181365a6080'+
 'a7212aaab119ade121b1b11cb4912a12ee7945f0ef46d0bd48709247f0629a405196f04f9de11f56503293505195605197004f9800544326ae64a035'+
 '64e02866901e6510169b205398a053a041138cb05155802691205193d05095505043b55c65603865302565601c6710149f104f9c2050a331178e604e'+
 '8ad04653a02290104e91504f43942562503765a02666c01b6690129e304f9ee04fa841108fe04e8d304889c04d52401a8e304c43c32061203563d027'+
 '66f01b6680149de04c9d204ea9e11b9170518ef04e8bf04c88404c4fe0174342605d503660902863a01c65c0135096fc4f5701120dbf7ca04daa1055'+
 'a97053af3143a30054a66052a59050a500515f86bb6e803b70602a70f0206ea017a2504b7b003da55052ab813da0904fa32051a59051a4a0515f46b0'+
 '6db03b6f30286ff01e6d8016a130549cd052782030a7b1349d704fa04051a2d050a510525eb6ba6ce0396de0276f001e6d5014a4f133a0f1399dc124'+
 '580079a7711caa911fad0123b0912812ae7d4630ed4790bb47e09247b0619c604f98a05195704f9ef10f53d02692b04f94904e96705043a561648036'+
 '64e02865f01b6630149f505199d05398e050a151178b904b53602191904d92d05044742462903764c02565901d65b0139f10549e10509b704ca59115'+
 '8d60508a004c51c01d8f404e4453245fe03762c02666a01c6590139e70539c90519ed04da7411e8f70508bd04e8a004c5120184312595e003760b027'+
 '63e01c66b0135be63f5b262a5ac64f125db580f049a9d054a90051a9d052b4713ea8a052a8204fa7c05473f57373203873102a74201f744016a2c052'+
 '7ea039a53053a52054b0313ca55050a7e04fa6805074955f71403872402673501d732015a0d0509e504b7ba032a23050ac6133a2204ea4e050a7f04f'+
 '73d55f70403771e02572401d729014a1a0549d30519b40527b5028ac51329ee04da1b051a4a04f73855670803770e02672601b728013aa1137a71132'+
 'a34123a2612159f06faad118ad211bb1211e122e8549f0db49d0b44b20924bd060a1504c9d804f9be04e99104ea1011054802194504c97604e44442f'+
 '64903567e02468501a686011a0004ea0d0509e504e9ad051a2b1288bc04c52e01b92e04e45231d62003465102468701a687010a030519f7050a06050'+
 '9cc052a6f1138f704c8cc04e51a01544a25e60203363202466601969a0126e350f6da51e6d551b6e4500122dbb83804aabd050aa6050ab0053af6050'+
 'b8a13faaa052ab005488643376403875d02977102076e013a3e05280e03da6f04fa6d051aa704fb38135aa304fa9105087642d74e03775302676301d'+
 '766014a2a04c9f204f7f6033a2c050a70051b03136a6f050a9904d87b42874503774302575801c748012a170529ee0529c104d7e4028a4e04faf7133'+
 'a4504da7104d86d42774403673f02774f01e74f013a7204da2904fa1304c9c10517b001fab412fa1604da4404c86142572403471d02572d01a740011'+
 'acf13ba9d122a5c131a4e12ca3511e5df058ae1113b1411f129e7b4a30d54d30a24e30854ef05ba3c04da3504b9fc04e9c904f9ab04ba5910b53f01c'+
 '96204f44c33364703367e0226aa01b6a9010a2f051a1c04da3304b9f304a9d9049a651148f505053401644525762703564e0276880196bf0108143ef'+
 '80f3e18123da8083f47d6402121dbe84d047ac1050ab304faa3050aec04fb2f050b7313ead004e98833278603b79702878e01f78e014a3b05084903c'+
 'a8604ea8b050aba04dafe04eb79139ac405197a33278103a79302779501d791013a3e04ea1504a821030a5404ea8604aabf04db3a12eac0050970324'+
 '77203877702677a01c775013a3d04ea0b04e9d604c816028a5b04fa9404eb4412fa9005197132777703678402678701e77b013a7304ba52043a0104c'+
 '9e004e7db021a6b048b06127a6704c96132a76003375902575d01b771010abe04ea8a04da46047a2704c9f504d7c0018aee129a4404b961327722035'+
 '74b024750019750010ad5139acc126aae125a8312ba6d119a4a1225cb057b1711211de864ae0d04f40a252a07952105ba57051a4b04fa5304ca12051'+
 '9ec04d9e604ba8110f5260164522556430366750276ab01b6d50118f830e9082ef9032f58ed2f68de2f78c730c12bda886b049acc04bac504dac604c'+
 'b0804ab4304ab4704bb9d122a552657b40397bb0267bd0207a8015a5204985d03ca8e04ca95049ad1048b0b049b4c04cb7912fa482667b40357b5027'+
 '7bb01d7b5014a4404fa1c04585702ea88049aa9047ae1048b1704bb7d125a4525e7b30377b00277c101e7b2014a50044a1e043a1504883f028a74049'+
 'aa7049ae004ab8911ea4025d7a30387af0257b901d7af014a7f04aa62049a1c04ba0604881901ea7e046ac8047b4411fa332577900347950247a5019'+
 '7a7012ac9043a8504aa64046a1f045a100497e8016a9b045b2c11da3a25275f036792026784019791010ad004bae0049aa004aa70044a47048a2a047'+
 '7bb014b3411aa2e25b72e03374b02777e01b77e011aeb11fadf11dadf11ead9118aa1115a91116a8911060c04b124e7c49e0cd4e309352806f56404a'+
 '9d12449d32469ae2379b123e9b222b9ba22d9a523d11cdc7d0a018da8017d97018d98017ddf015e18014e1a015e24015eb908aba6013ba6012ba1013'+
 'b63013cef018cfd016d4e017d4e016d8d015dcf014e18015e10014eac088b9f013b97012b90012b4a011ceb015cb1017ceb017d04015d47015d87015'+
 'dc7014e14014e97087b89012b81011b84011b43010d02015ca7016c6f015cf4016d17013d49013d83013dc5015e98085b8c012b83011b76011b44010'+
 'd38014cee016cb2013c78014ce3013d44012d77011db5011e69079b88010b7d00fb7700fb7100fd65014d24014cdf015cac014ca0014cfb012d77013'+
 'dbc012e2e07bb7600fb8c00fb7700fb6800ed63014d65014d29016ce3015ccf014cd8012d04014db2012def079b6b011b8600fb9200fb7800dd74015'+
 'd5f015d53017d28014d16013cfb013d17013d16015db7073b59011b6b00fb8200fb84010de7082dcd082dc107edc7082d9a077d56077d1c071cfc070'+
 '05ef4382503baaa034a94033a95032ad9031b02031b12032b31033bc00e5ace1ce74302974e01e745014a1103380e02fa60032a5d032aa1030acd02f'+
 'b11031b21031ba90e3aba1cb74702774a01d732013a0102f9c10317fd027a25031a5f031a90030adc030b26032b980e0aaa1c674002674501d733012'+
 '9ef02f9c402f9970307ec01fa60030a6b02eaa6030ae7032b930ddaa81bf74302674601c736011a3602e9fd0309c302f9c70307e3019a5602ea7f02f'+
 'ac802eba90dbab61bc74302474801a74f010a66030a2f0309f20309d602f9bf02d7b4014a5e02fa96030b660d6ab01b772302572801a726010a6d034'+
 'a6d02ea3402fa040319e002e9b502f781012a7d030b570d3aa11bc6ef02571601a713010a8a031a9502fa8302fa4a030a1c02e9f80309e403075d010'+
 'b4f0d4a9b1c06b40256e101b6fe011b120deb000d8af00d7ae30d6af80d1ac00d1aa20ceaae0cd57604a040f807fe02ea9c02aa89027a87027abb026'+
 'af0026afa026b16026bdf0beabf029acc1c571f01d706014a040267e9028a51028a49027a7b025abc025af1026b07026bca0baab5028abd1bc71601e'+
 '7070139f10289b20297d601fa16026a47026a7a026abc025b04027bb80b8aa1026aaa1b870f01c7040119f10289ba0249830277c401ba1c025a58026'+
 'a80025ac5025bae0b9a9e026aa71b770901c700013a190259e50259af0249840267a5016a2b023a5a023a9e024b7e0b2aa5024aac1b070101a705010'+
 'a4d025a130269dc0279be026997022799012a3e023a73024b8c0b1a7d025ab61b070901b706011a4c025a45026a0a0249e30259ca02299e022764011'+
 'a4c023b480afa56025ab61ad6eb01b6e9011a66024a6e024a52027a21025a020239db0289bd02473b010b390aba2f025aa71b66b101b6dc011b260b4'+
 'b100b9b070b3b090adadb0abace0b4a9d0ada8f0a6537050b6509d03ef827d9024a8c020a8301fa7a01eab101dade01cae201baf001cbf2096a9101d'+
 'a9b01eacf1b46d00149f101e7c401da4501da4601da7b01caaa01cadb01bae601cbe6092a8801da8b01cabb1b46d20149d701e9af01d7ab01aa0b01c'+
 'a3e01ba6f01baa401cadf01cbd0093a7001ba7501cab21ac6cd0139d801f9a701d97901d791016a0f01ca3301ca6901baa501cbca091a7501ba7501c'+
 'aa81a76cd013a0e01c9e301c99b01c97d01b775012a0a019a3f01aa7c018b97088a8401aa7001aaa01ac6d8010a3601ba0601c9cb01a9a101b978018'+
 '756010a1001aa4a019b6a086a5801aa8601bab01a36c2010a3701ca3401ba0801d9d001b9ab01997f01974e011a39019b70086a3101ba6501aac01a2'+
 '6c7011a5201da4201da3c01ca1501a9ec0199bb01b99f01a71a010b30084a0c01ba3a01bab41a96ac012b3f08fb2608fb2c08cb1f089af7087ab2083'+
 'abe088a8b07c4f4054b4c071b8b07703ef827af016a8e016a7d015a7e015aa7014adf012ad8013aea013c2d069a7e014a79014a7d015a861bf9f0015'+
 '793014a41015a3f015a64014aa6013ad5012add011c11069a66013a6b014a68014a6d1be9e10159ac015776013a07013a37012a70012a9c012ad6012'+
 'bfa06aa57012a59013a60013a5f1bd9e70169af013974014766013a0e012a3c012a66012a9d011bf106ba57012a57012a5b013a651b8a030149d1014'+
 '99901397301374d00f9f9010a29010a69010bb2063a50011a50010a47011a951a5a2e013a0e0149d101399b01396901073100fa0a010a3e010b7e05e'+
 'a29010a5c010a57011a8f1b8a34011a2c013a030129ce01299101096901172100ea1300fb4b058a0b011a3e011a6f011a991b9a49013a34013a33013'+
 'a060149cf0119a301197301170b00fb5e05b9e9011a18011a4d011aaa1b7b66068b5f066b51064b4a065b01060ad7057aaf058abc0594bf05bb30049'+
 'b7704dbb7052040f7e5b3073b380d0b260cab1f0c9b620b8b950c2b8c0d2b900cab9d0d6129e7b46a09e47207346e042aa50bb57903d95203c94703a'+
 '97903a98503a9c103a9c603b9c503b42879b63b02965101f63d018aa00bf8df03a57803691103b95a03a95903898d0399be0379b303842278163c028'+
 '64c020634016a7b0bf8e50398b003b54e02b91303892503695f0389840399ba0374276a663302964601f62f014ac20b191b0388d503c8a603954e024'+
 '8fa03592f03895603998503743d58c64a02565201c65d014aed0bb90d03b8f20388c003589403751e01e8e503791e03794d03842b42f65002765401b'+
 '64b015ae40d095203991703b8e50358b903488a0365110188f003791d03543432d61b02765a01d64c013afb0c393103b92303b92a0398f00378a5039'+
 '88f0395000168ed03542425d5f702862d01d654013afa0c195503993f03993203e9160388e00368ae03b88903b4db0124261bb5b80255e801d616014'+
 '122dbb7c903eb480e8a2003ba0703aa3e03ba64039a4c039a64039a6503951979a6da0296f30206ca017ab80d45a9080af50d8adf0d2b2d0c5b530ca'+
 'b850d2b890e5b8b0e2120e8745b0aa46d0844740549a103ba5e0d157403292b03996403797303b98a0399cf0399c103743877664602865701e641016'+
 '9a303ba390cd8c303c56202b92f03a9490369580399940359cd03942b6a564602965101e6320159bd037a820c48f603a8bb03d550022925035934035'+
 '96803698903844858265502665e01c6680159e903caa60c38fc03c8f00368b103653801d8fb03692f03696a03843e43d65702765701c65b0159d0035'+
 'ae00cd92003d8e60368ba03387f03651701a8f803791b03742b32662702865d01d64e0139e0039ae30d994b0369150358e50378d203688a0374fd015'+
 '8f403844525360002863701d64f0149ed038af50d595603793a0359290368ed0368b103788403c4ea0124261b05ca0285fd01d6190134e5714121dbd'+
 '7c403faac03db2f0f6a0f03ba4f03ea7503aa5d038a5f036a6e03a5317856f40297020216e6017a4703c7ae032b000ef9e7036a29039a3903aa6f038'+
 'a5503ba6803a52a7816f30266ed0206d2016ab00faa610e9598077a9f0e6ae80d3b150d7b4b0ddb830e7b7c0f5121e864650bf47208f47c0679af03a'+
 '981037a130d755a02894703995c03897d03699e0379d503643e6a664002865501c63f0149d60379aa039a510cc8dd037556024931033953037967038'+
 '9a103544e58365102866801c672014a0503b9d2036a750ce8f00348d503553b01f91403692c03697203844643166502866201d6650149fa0369f603b'+
 'aaf0d191c0338e10378af0375290198f103493703744e32163502666801d66d0139f00389dc039ad00d99390368fd0398d20328830365000148eb035'+
 '45224d60f02663701b6610139e903c9f4039aef0e795d0389450369020388c203489d0334ef0134471af5de02760a01c62c0155156e04f7710121dbd'+
 '7d3041aab041aad039b35107a60039a8003aa6c038a72038a6a03b60f6a670002a70601f6ea015a2e03a7ad035a66039af4100a2c03aa5303ca79037'+
 'a75037a6603760a69c6ec0286f401f6da018a280399ee03d78e02baad0fda04038a15038a4403aa6d039a5f0385fe6aa6e20276f501d6d1015aa70f4'+
 'a640f5a200ec56807eab70e0ad90e7b0c0ebb460eab7a0f2124e814590ce46c0a34790749f20389bc03e987037a1d0d955f02095103796b03798c038'+
 '9a303844c58f64e02666601a67f014a0c0369d80399a5039a480e18dd03854701d93103795503396b03644844266302666001b6760139ec0389fc035'+
 '9d603ca6b0e09020368bf03752701a91303592b03646231b64302766b01e65f0129f50359f10389ef036a9f0df91e0398ea0378a003250b0158f3035'+
 '45425161a02564b01d66c0139fe0389ee0369d503aaed0df9290369010398cc03888a0365030114471a75db02861701e62e0135cc62e5bb62a5ae639'+
 '121dbc7ed03aaab039aa103aa9303ab800faa7d038a6303aa5d038a5c0387175906fc02a71401f718017a380387b9035a6c03ba62039b470f3a46038'+
 'a67035a61034a5a03671858a6f70276f901c6ff014a2903c9e203e794028a19038afe0e8a0a035a41036a64038a5803970f5866df0276fd01b6f6016'+
 'a200389ff0359b403976a024ac10ea9d90359fd037a21036a5a03870c57f6d60256e701d6eb014aca0ebaa20eba660eba360da55906bac10ceaf10d2'+
 'b200d4b510e012de7d4670b646a08e48a0679ff03a9cd03699a03995a035a290cf53701993a03296603397f03444542a64802465301965b0119eb036'+
 '9f70379c003698903aa580cd8b603952b01692103494003644931a62902565401965f0119da0399fa02f9e80379b7037a740d78e70368b402f50b013'+
 '90b03444c25060d02363b01a6660129ef0359d403a9da0379de03bab50ce91d0338e40358920344fc01243d1a75ce02460501963d0116b453e6b851c'+
 '6cb5226a6530113dd981403bac703aab0039a9b03baed038bbe0f6a94038a8d038a8d03987443c73402b73d01e739015a560397de038a7403aa62039'+
 'ab1034b800eea87037a86035a8003886543572702972f01d72b013a460359f703b7c602ba39038a69036b3f0eea52039a86035a7403985f43170f029'+
 '71501d71f013a3403b9ec0389c00367a8021a36039aff0eba31035a51034a7a03885942d70c02671801c711012a6403aa370359f70379d00377b101b'+
 'b0e0e2a03035a30035a5e03787242670802471601b721013b140eaac60e4aac0dea5e0e3a780e358905dae80d1b250d8b4e0da128e7e4b10a749f08e'+
 '4b2061a0d03aa0e0359e00389a8033985036a520ca53601695f03397f03444a32865202468301a683011a19036a0c035a090339dd0369c0032a880c9'+
 '90703152101494903644924c61f02666a019687010a1a03ba14032a0d038a0c0369fe032aab0d29090318ce0374fe01344b1ab5fe02563201965a011'+
 '8063ff7f53ec8003df7f23ef7de3ec129dad83d03eac003cab503aaa703aaee038b26039baa0f5aaf039ab003997e33175c02676501e764014a5f03c'+
 '820032a89039a78037ab2038ae4036bb60efab6038aad03a97a32a75c02975801d75a014a41036a14034806029a3903aa6b039ab0038b780e8aae038'+
 'a9e03697032374902675201b753012a310389fc03a9c90357e7023a3d035a83036b2b0e6a74037a9d03996a31a73602473f01c73c013a6c035a3b038'+
 'a060359d503b7c501da69033b400e3a54034a7b03597431673c02574e01b757011aaa036a70035a32035a0a0359df03479e017b010e1a2e035a61035'+
 '96632772e02471d019743011b0e0e6b2e0ddac50e3aa10deaa50e0a5c0db59e05db1f0ccb5c0cf11be894ac0a04e007f4e105ea46034a34038a31033'+
 'a070359e10339bb036a7f0c353f01397c03645024c65102367f01a6af011a2f034a30034a1503aa33037a000349f7035ac40c79010375140114551a2'+
 '61602365201a67401090b3019112e78e02fa8da2ed8ff2e28f02f2126db3848037acf037ac1039aad038afe037b2a033b39037bc70f1ae0039a5e251'+
 '78002878d01d778015a59034834032a99036a80037abb034af3036b35038bb50ebad3039a4025478802978a01d77f015a54035a1c038825026a59035'+
 'a99035acb036b0c038bb20eaacd038a4025b78902878401d785014a3c034a0903a9db037815020a5d035a8a035ac7037b720e3ad8037a4024e778026'+
 '77901e76d013a73033a52031a170329dd03180901aa6f034aa1036b770e4ab3034a4424b77802377e01c786011a9a035a63031a43036a16033a0a037'+
 '7d2014a89034b3c0dea7d034a4324675a02676101c763010aac035abc035a87039a5c036a29036a0c03279e015b2e0dca62037a3b25672802475c01b'+
 '750010b270e1af60e9b030e9ac10d9ad00d3a920d6a980d55e404cb5f0cd12ce7e4a209c4de07d50d04ca5e036a50038a4b039a48037a2a0389fb038'+
 '9e603aacf0c151d0124521ad63c02566b01a69d0129b52449b42349a822d99f22d9ae22a9962359a5236127db187c03badd034ad8033ad2030b18034'+
 'b3f02eb45032b67030bd50e0b0c1b97c402b7d701d7b9015a5c03288002fa99032aa1033ae0032b0c030b49031b58031bd40dbaf81b47bd0267bf01e'+
 '7b2012a5a031a2102f862029a6a030aa6030acc030b0e02fb55032bc70d8ae01ac7b70287c701d7b0014a5b032a1702f9f8031850020aa7030aa9030'+
 'adf02fb2202fbb20daae91a87bc0277bd01c7ba013aa1030a4e031a2a034a34030841019a9002dac402dafc02fbc00dbaed1ad7bf0227ce01a7cf012'+
 'ac8031a9a034a47034a3f02ea19030813016a9402facc030b8a0d1adb1a67ab0237a701979a011ac502dac802ea9f030a5902ea45030a2202e7ef014'+
 'ac202eb770d5ad51a176a02579d01a789013af102fad8031ad2032aa9034a89033a5702aa350337c4012b750cdaea19e73002576701c783012b260da'+
 'b1c0d6b210ccafd0d2b220ceaf30c3ac60caad30c160b04e123e8449909a4e0071523048a5419da4a195a42199a6018ea5b18ea3b195a4318ca4b188'+
 '121dbdd08017dac015d99014d83013dea012e14013e09013e18011e20013ed806cbad013b99013b61012d00015cfb015d4d013d3f013d97011dcf012'+
 'e0c012e04012e14013eca069b9a012b90011b4b012ce7014cb1015cef012cf9012d4c011d81013dc6011e05011dfc011eb106cb88011b84011b48010'+
 'cd9012ca3015c5b013cd800fd09011d44010d79011dc2010df8011ea006bb73011b74010b36010d35012cf1011caf010c76010cf6011d1c00ed4a00f'+
 'd8900fdcb00feb206bb8c00fb8400db7b010d6c013d2a011ce4010c9f012c78011ceb010d3800fd7700fdba00ee81065b8800fb7b010b6900fd57012'+
 'd5e013d20011ccd012ca2010c9a00fcf600fd7200fdb600fe40060b84010b8a00fb6d00fd65011d62011d63012d13012cec011cd6010cd8010d07011'+
 'db4011e0805bb61010b7800fb8400fd6c012d64012d4d011d45012d2d011d18011d0e012d0e010d11013dc6054b4e010b6000fb6600fdf8066df0061'+
 'dd706adc2068dd3063da7064d72057d44059d06052056f527eb030a9902aa8e028a79028aba028af1027aed028b05028b2e029bed0abb3615a70701f'+
 '6f70149f702a7d5029a52028a41027a87025aba027ae7026af3026b1b028bd60aab2215970901e6f80149e80289b80287c7021a06025a46025a81026'+
 'aa9026af3026b16026bbf0aab0a15670301d6f50149dd0279aa02997e0267b701aa10025a45025a79026aba026b11025ba90aaaf915170201c6f0013'+
 'a1f0259de0279ba02397d0247ae015a56024a5b023a90025ae3026bbc0a5b0a14d70501a70b011a47026a0f0259ec0239ad0279c002279a013a44024'+
 'a74025aba026bcb0a6b1814a70501b70f011a41027a57025a130269da0249cd0249ae02275f011a43025a91027b860a2b131406e901b6e5011a67025'+
 'a5b026a52024a160259f40269d80249be02473c010a7a026b7a09eb071446b401b6d4011a85028a83025a75024a68025a3b026a210259f70269de028'+
 '70b011b7309db0014c67001c68f013b340a2b210a6b110a1af309fb0b09eb180a5add09bac409eac809a53903f040f7f7cd024a8e020a7c01fa6501e'+
 'aad01cad701ead201cae301db0e01ec01084a8e01fb3014e6c00159f101f7b0020a4501ea3601ea7901ca9a01cad201dad001caf601cbed086a8201f'+
 'b2514b6c00159e201e9a201c7a401a9fa01ca4101ca6301ca9a01cad101baee01cbdf082a7101db0d1496b90139ca0219a401d97301d787017a0101a'+
 'a2701ca6001ca9201baee01cbce082a6001db0013f6be013a1601e9d201c99e01b96701d778012a13019a42019a7201aac201abd507da7401ab0b13c'+
 '6d8011a3201da0601c9ca01c99401a97701a75b011a19019a4901aa9101aba607aa7501ab0b13d6c4010a3801ea3a01e9fc01b9c501d9a701b98a019'+
 '756011a2701ba7501abac077a5601cb161396c7011a3f01da3501ca2c01b9f801d9e101b9a501b98d01a71c010a4601cb6f077a2c01cb131396ad012'+
 'a6901da5c01ca4901ea4b01ca3001a9fd01a9da01b9ab01a6e6010b560779fb01bb07140665012b4c07eb4107cb2707db0e07db2007baf0075b00077'+
 'abe072abf06c4ec045ba5064040f7e79a019a8f017a77015a6b015aa8015ad7013acc013ad2014af7014c3705aa76014a7b015afa14b9eb01778f016'+
 'a42016a2e013a71013a97013ad0012aca013ae5013c23058a66014a65014ae414b9e30149ab01576f0159f4013a33014a61012a94013ac5013adb012'+
 'c0b057a55013a59013acf1469cf01699c0159670167550109f8012a29011a5c012a95012ad3012bfb057a4d012a4d012abf146a0e0149d4014997014'+
 '96d012743010a0b010a2e00fa5e010a9b011bef055a48012a4a012b11132a340159fa0149cb0139960139770117350109fe010a34010a7500fbc704f'+
 'a52011a4a010af8143a29014a2e0139f60149c901298801196301071700fa05010a4b010b8c04ea2f012a60012afb144a31012a29014a250149f1012'+
 '9b901399b012969010714011a21011b9604da07012a43012b1113ca4c014a44013a3d014a3b0129fb0139d60119af0129840116dc010b4904a9d4012'+
 'a03012b03149b78055b76052b54056b4f052b42053b1304fae704bae804da950484c0047b8703cbc7041040f7f5b4065b78097b59098b48097b87085'+
 'bc4088bae09cbc609abc909dbd409a11de8946c06f475045abc09256403096402e95902c97002b99f02b9c602a9ba0299cd0299d302a42b78d63c022'+
 '624017aaa09690302c55902a92502894602996302b99002b9ba0299b60289ba02a42d77b64101f629018aae08e8e102c8c902d54202491002c92b02a'+
 '96902898d0289bc0299b402842f6a363c01f620018ae208391602b8d50288a702954101c90702693402895d02698c0269bc02a44858364501b65b015'+
 'b110889290298f80288c702987f02852601c91202892902695902598a02843a45364601c64f014aff09595c02990902a8ed02e8c40288a402950f017'+
 '90302692a02695a02543733364901c64a014b1609794902893502992a0298d802a8d702888f0294f601790202592e02743624a61d01d652013b1a098'+
 '96a02c94a02d9500289150278e40278cc0268980264dc0128f60274301aa5eb01e60f014b2f09895f02d94702b94402a93e02791c0298f30298c502a'+
 '8890284e401442c1455ea01e618015127db27b8034b880aca2902da1002ea4302aa7402ca5302aa6102ca69028a7c02b5167a16e40226c1018aef0a7'+
 '59d067b2909db1209fb50095b89097bad09dbb10a8bb80afbcc0a7122e8446708246d04f9bd02ba8309c56402b92c02a95902998e02b9890279c1027'+
 '9cd0299e802943878364602163501799902da690a68bc02b54702492a02795402795b0299a10279c30289c702843269b64401f62c0169ce028ab208c'+
 '8dd02c8c502d54c01b92402793602696702899b0299c802844057b64c01d65e014a08029aeb09690802c8e402a8c702954f019912025939028960026'+
 '98f02743b45d66101e6660139db02cb080979320268f80268af0268a902a51a0148fc02792702696102644c32365701d6510159eb02bb0d0ac95a02c'+
 '92a0278fc0268c102c88102650f01590502593602644424f63501c64f0149de029b0e0a094802695602c91a0258ee0288c602a89f0244eb0138ed027'+
 '4361ae5fd01d6210159f202ab1f0ac96d02a94a02a95d02792b02b8ec02a8d202989b0284ee01343d1435f701e61b016501704122dba7cd032ab802d'+
 'b7a0bda1802fa4f02aa7a02da6402ca5b02aa6a02aa7502a53e7796f20206e1017a4503279702bb3f0b59e302da1e02aa4d02ba6c028a5e029a69029'+
 'a7602953077b6df0216bc018ad80b4aa40af58c071ace0b2b1309fb490a5b720a6ba90a9bb10bcbb40bc121e874670924630639a702797b02aa210ab'+
 '55b02393c0289610269810279a00269d80279d602a43b69c64b01d6290169d50299b402ba7809b8dc02954401c93d02694402796a0269af0269d2024'+
 '44457165201c65a014a140299d6027ab509e90e0268cd02656401a92d02993e0289690289a002645b44d66201b6630129e00299ed027ada09c90b029'+
 '8db0268be0295300168ef02793d02796b02745932566801d6580139d902c9e5027b0f0a19360278ef0288b502889602550f01590002693102644a24c'+
 '62a01f65c0149db02a9f6027b0a0b895402b91f02590002c8e60278960285010148f60254581a760301c634014a0102b9ec02ab180b8954029965026'+
 '9380239010238c002a88d0274ef01145514360e01d6240154fb7045036ec120dbf7d0031abb02eab002db5e0d1a6002ca8a028a6f02ba6502aa72028'+
 'a7602b61069d7030226e2018a3802d7b502da7b02db290c3a23029a54028a7d02aa69029a69027a7602960c69f6e801f6ce016a4702ca0d02f784026'+
 'ae30c69f6029a2c028a41027a7d028a5d028a720275ff6a66dd01e6b7015ac70cca950cda400c257407fad20aeb110b4b370b6b760b4ba90bfb980cb'+
 '121e8545d09c46c0729e802c9a802b971029a470a655101b9540259670279850279a30269da02745257165701c660013a1802c9ed0299b102ba8b0a7'+
 '8d102b55c0179430299600279780259af02745545666f01c66c0139f8029a1402a9b902bab10a790302a8d802653901692902693f02697802645d32c'+
 '66c0206600129fe02c9f70269e602cad00ad9160278e10268c102452701490302794002845725264d01b670014a040269f90299ef02ab090ab939026'+
 '9100278c802b89f0265000118fc02745e1a560701e6300149f60289fa0249ff029b030c09610279470279070298d10268a402451401146214261901c'+
 '63c0135d16285d062a5a0649123db87f5030ab502caaf029a9f02bba80d0a98028a7e028a71028a6d029a6f02972f57270d01f714015a3302c7c102a'+
 'a69029a74029b5c0cfa64026a75026a63027a69028a6702772357b6fe01d6fd015a3702e9f4028795025a2c029b270c3a28027a42028a72029a5f028'+
 'a670277225746f501d6f7013a1a02a9ea0279c702678601eaeb0c29f1027a1a026a3e025a66027a6002570d5756da01c6ec013b0c0c0acb0c2a890bd'+
 'a4d0b8574073ae60acb0c0adb3e0b2b860b4bba0b6129e804610a0479073a0d0299ee0289bb02598302aa450a953e01b95902497102498e0249ac025'+
 '45a44a65f01a675013a030279fe0299ce02a99b028a780a38fc02254a01393902295402597f02545632466901a6680119fc029a050279f40289ba028'+
 'a970b790b0258ca02751a01292802294502546024564001b6770119f60259e502a9ec02aa06029ad00b291f0248fb0238a502450600e8ff02646819a'+
 '61201a63f0129fc0289f20299ef0259e2027b060ab94602791c0238d602589b0294f301045a13e60b01c63a0126ca5256c051d6c451f6c251512eda4'+
 '7f3031aba02caad02aaa302aae1029bed0c3a70028a77027a76029a7402985145370d01f6fd015a410297c6027a6a029a5c02aa9a028b9e0c2a73027'+
 'a5d029a53026a6d02a83b44a6fe01c6fc015a300289e70297a5023a2a028a6c026b6f0b8a3b026a64027a57026a6002783e44b6fe01d6de014a26029'+
 '9f202a9bb02877f01da23027b290b69f9027a33026a5e026a4e0268344486e101c6df015a6e025a1f0279e50269c4028767019af00af9e9025a12024'+
 'a40025a6a02683d44c6d401a6ec010b430b8b030bbab70b0a830aaa610af55605caec09cb250a3b450a5b860af127e7f46c0904680649f80299f902b'+
 '9d302899c027979028a4b09051901394202596b02599a02644c31365101a6460129f30289ec0299ea0299b9028999024a7d09d8d702650701192a025'+
 '95202744624b62801b658012a0d0259df0279e6024a020289c4025ab30a58fe0278d80244fe00f91502544a1975f401a620012a090289e40249e9026'+
 '9ef0279f6025aea09c9290258f50268b20264fc01144e13861001b63d0127dd4057d741b7d04097d44027c5402125db5803030ac902aaa802aaae028'+
 'ae5029b1b028bd90bea8e027a85027a9702996833773701c728015a3302c802027a8302aa7102aab1027ae1028bde0c1a89028a8b027a95028965332'+
 '72f01d72f013a3802ba030297d4024a34028a79028aa4028b9e0bda8e025a79027a7c02896432c72601d727013a2b0279fb02a9c402e7b901ea3d025'+
 'a74024b5d0b6a50028a86026a7602695c32671101b70d014a5f028a3102a9fe0299c202979f016a41026b360afa33024a67024a8c02597132070801b'+
 '71e010a9b02aa6502aa300279ed0299db02678d016b360ada11026a3a025a6802696b31f70e01a710013b290bab4b0b7ae40b1abe0a7a880aeaac0a3'+
 '580056b0e09eb5309db8a0a6125e804a208149a061a18028a1402aa160249e90289b502399d024a7b09f50b01495f02599102544c24764d01a67f013'+
 'a23028a140289fb02aa0a0259e20259d3023abb0938f302450300f93d02645719762201d64a012a21026a17029a070279f2026a0f0269e702aaf209e'+
 '92e0288e902851300f46813562601c6530128dd3048db3008d22f68da2f08f42e78f12ec125db6826032ac2029ace029aaa029aea027b1b029b1e027'+
 'bf00bbab7029ab7028a4625775e01e745016a57027811026a8e028a7c027abd027ae6027b2302abda0bdaac028ab4027a4324c75601f74d014a40029'+
 'a14025808023a5c028a81027ab4028af0027bd10b9aab026aba025a4824d75d01d74a013a4d02a9ff02b9da0277e201ca4c025a7c026ab7028b990b3'+
 'aa8028a9d025a3723e74801d734013a7b023a3c025a0f0269cf0247d6015a5e022a7c025b670afa88024aac027a3d23e73f01a74b012aac024a75027'+
 'a390289f70279e00247cb016a64026b790b0a5d025a92023a4e24274001b743011aa7023aa9028a76027a3f02ca140259f8025786012b360aca37022'+
 'a73024a4325172901a727011b470b4b330b3b260b3ae40afac80a8ade0a6a940a659f050b52094b8b09d125e834a107a4e5051a50028a3202aa35026'+
 'a36025a180279da0259c0025abe09851f0109770264551a864601d66d013a5a028a41028a30027a2502ba2d027a060279eb025af009d900026520010'+
 '45a13265901d6850119bd2359c02319af23299f23399c2249c421d99922812dda584f032ae6029acd028ac402caf602ab27029b27026b4f029bf60ba'+
 'afd028b141ac796020792017a6702984b027a9b027a95026abf026af3026b28029b46025be70b7aec029b061a679d01e789015a5502aa0702682d021'+
 'a58029a91026ac4025afb025b3b026bdb0b1ae2028ae31a878c01d785014a44029a1a0289ed02782801ba5d024a93026ac2024aff027bd40b3ae7027'+
 'ae91a079201c78b014a7802aa49027a180259fa021801015a70025a9c023adc022ba80abae4024ae819c78101a789012aa3025a72026a49028a27024'+
 '9f6022812012a8b024ab5023baf0aeac4024ae719678401b785012abc028aa6025a7a025a4a024a2a025a080217d3012a8e024b700aaa8c026af2199'+
 '77701a76c011ac8027ab8026ab4028a83024a63024a3a025a1d0257a2010b610a5a71025aeb19a73901975d012b390b4b390acb2c0a7b3b0abafd0a9'+
 'b1e0a6ac60a7acd0a65cc04cb98095125e804a10734e704ba92027a61027a5f02aa5c027a63028a51024a22024a11027aef09653401145c14367c01c'+
 '6a8012a6d18ca65189a3c197a4018fa4818aa5a188a4d187a49187130d9f850031ad902aac8028ac2028afe027b2c028b19026b3b028b5d029c020a9'+
 'b6614c78701f77e016a4c02b83e026a82026a75027abc027af3027b20028b2d023b4f024bfa0a6b5514c79201f778017a5b029a13027825022a45026'+
 'a9a026ac0025af1025b29028b43028bdf0a5b4814178001d773012a4702aa030279d902581b01ba5b024a82024aa7026af4025b45025bce0a8b31144'+
 '78401e773013a83027a4d02ba110269da02a808017aa0023aa8023ad1027b1f025be20a3b4913f78001b788010aa2025a7b025a42026a1b027a1a024'+
 '80f014a84023aa8024af6027bea09db5b13d78801c78a013a9e027ab1025a76025a39028a23024a1f0277d5011a86026acb025baa09db3b13577a01c'+
 '767011ac7028aad024aae028a7b026a51026a1b027a1002779b012aaa024b96099b3813573701c766012adc027ad8027abe026ad4027a9a029a7a025'+
 'a57025a3a023769012b8f09db2d13e6f601c715012b500a1b4609db440a0b2c0a4b370a1b4d097b1409aaef093aee0955af040122e864ab0604dd039'+
 'ab713eac0138ab2134a7912fab4137ab712baa2121aa011da94134127db0d03016dad016d9a014d88015dd5011e18012e00012e07011e19012e2a012'+
 'eea057b9f013b61013cfc015cf6012d54014d3c011d9000fdd3011dfd012dff011e03011e18012ede052b9b012b4f013cf8014cab013cf2011cfd011'+
 'd41010d88010db8010dfd010df2011e05010ecd051b86012b47012cdc011c9e013c42012cd2012cf9010d4700fd7600fdb2010df0011ded011eb7055'+
 'b7f011b33011d2900fcdc013c9f010c5a010cc8010d0f00ed3e00fd7d00ddbf00de0600eeb8052b7600eb6d00fd6c013d27012ce2011c9b012c67010'+
 'ce900ed1900fd4a00fd8900edd900eed504ab8000fb79010d54014d56011d1700fcc2011c9c00fc7400fce300fd4200ed7900fdba00fe9204db89010'+
 'b60010d5e014d49011d4a010d0e012cde00dcb400fc97014cf700fd75010dbf00fe60049b72010b7400fd62012d53013d56010d40011d1500ece900e'+
 'cce011cdf00fd02011db0010e0d044b58010b64011d7d013d69012d56011d44010d5900fd2300dd0d011d0b011cfe011d0c013e1e046b66010b6e010'+
 'e1c04bdfe049df404fdeb04bde204cdf7045dc1046d85043d4103dd5804305bf497c2025a88020a7a020a6f01ea9901ead501dad301cad901eb0001e'+
 'b0a01fc1a071b8c0fa6b30169ed0217a6021a3f01fa3101ea6301caa201cad001daca01caf201eafe01fc03073b730f86ae0159d801f9a101e78c01b'+
 '9f501ea2f01ba5e01ba9201cac201cae801cae801dbec06eb620f46b40149d501e99d01e96f01e7730179f001ba2601ba6001ba8f01cade01cade01d'+
 'bd506eb450f46af0139ff01e9be01b99701e95d01c777013a03018a3d019a66018aba01aaf201bbdc06bb4d0ed6bf012a2901b9ef01d9c101c98f01c'+
 '964019767012a4101ba4b01aa8801aac601bbea06ab590ee6c0012a3401ba3401b9ff01d9c901b9a30199ab019754011a3001ba6301caa101bbee06f'+
 'b6e0e96c0011a3201aa1f01ca2101c9f301c9d101a9b301b99a01c718010a3a01ba7301dbad068b540ed6aa012a5a01fa4701ba4401ca3e01da1501a'+
 '9f001b9c801b9ae01d6f0011a4a01bb9c066b520e8667014a6801ea4e01ca4a01ca4401ca4a01ba2c01d9f801d9d401c9b501c6ed011ba8066b5f0e5'+
 '663014b5806db4b06fb3f06ab2406ab2006ab2d069b3a068afd065af2065aff0644f503103ef8279401aa87017a77016a69016a90014ad4014ac6014'+
 'ace014aed014afa014c46048a76015b470fb9e601877b017a3b015a2a014a5a013aa2012abe013abf013ad8013ae5014c2f047a65016b360f99d7016'+
 '9a90177610159f2014a20012a69013a87012ac0013ad0012ad4013c1a044a54014b220f29c901698b0159630167450129ea012a2e012a4f012a87012'+
 'acf013acc013c05044a41013b0b0f1a000149c10169830139560147390109f9010a18010a53010a91011aca010bf2043a31010b460e1a390139fe012'+
 '9c501299101296001073f0109fe010a37010a67011aa5011bff042a4c012b420f2a15014a1c0149f10149b101397d011960011724010a02010a41012'+
 'a79010bc9040a4d011b450f1a32015a24014a1f0139ed0149b901299301296c01271800fa18010a54012bd5042a2c012b560eba44014a30014a35013'+
 'a160139ee0119c701499f01197e0126db00fa19011b8703b9f6012b490eda51014a4c013a3b014a2a014a2b012a040129da0119b20139850136da010'+
 'b9303da08013b5b0ecb87045b7a047b5e043b4a042b4103eb56043b1f03fb2f03ead703caec0394b5037bd302e03ef825b604db9206fb8e06db6e06d'+
 'ba9060bd9061bd9072be4071be8071bea075c01071125e7f466041af606856b02696502595d0219860219900219d001e9c10219c901e9d20219dc021'+
 '42079661d017ac806e8fe02355d02092f02195001d95d0209a20209b60219b101e9c701e9cb01d43176f61a017ac006b8df01f8b502254f01e91901e'+
 '93301d96e01e98a0209c101d9bc01e9be01f4216aa617014b1405d91501f8ef01f8bc02252b0198fd01c93c01d96301c98301e9bb01c9b901e441574'+
 '63c015b2a0649220238de0218c602088a02151401790b01c92301c94e01d98b01c9bc01c44d44363a012b3b06e95302193a01c8f901f8cc01e8a401e'+
 '51901690c01e92801e96601c99b01d448348648014b3606793f01e95101f9000208e60218bd01d89502050a01490901e93201d96901e440250654014'+
 'b4606b96e01e94501f94202191a01f8df01c8c301f89601f4e30128f801d92f01c42e1a0610013b3206c95802595501f94101f93e01e90d0238f101d'+
 '8c301e89c01e4e101393101f43413a607015b6306c96902295d01f95702094201d94601e91901f8f501c8bf0228d90214df0144380ee619016124db8'+
 '7bf028bc1081a27023a14023a57021a6a020a6301fa62022a67021a6c022a850225207946ab019b0c0815a8059b50077b34075b7a06bba006ebe0073'+
 'bc4083bd3080be5080bf7081125e844580509b1021a8f07256002593b02196b02098301f9a30219c901e9c601f9cd01e9e102143377a61f01799b025'+
 'a980728e101f54401c93501e94b01e96101f99c01c9c101d9c201f9c901e42b69c61a0149d401eada06b8e00228c501e54001891d01e94301d96c01c'+
 '99401c9cb01c9c601c44d5746440149f8022aff06d90e0208e801e8bb01d53c01490601d93b01b95d01c99a01c9c201d43f44a64d0159f8024b3a071'+
 '9200238ed01c8cf01f89a02152e01591201c93101c96b01e99301d45633f6440149e401eb0f07d95b02192a0208f101e8d00208a101e52201190101b'+
 '93901c96c01c45d25465b0149e8021b1a07d95801e95901f92201f8f301d8bd01f89801e4f30138f501d92701d43e19e6170149f7021b3908095f021'+
 '95201f94401d9120208ed01d8c201d89701f4e401094001e44e13a618015a0a024b4707697901d96502195801e95302292701f9000238c10238c2021'+
 '4ec0154450ee6220164e96fa11fdc07c0027abb025ba2091a1d022a52020a6d021a76020a5a01fa6d01da79021a7f02153b7726bc019a3a0247ab022'+
 'b6208c9f9021a29020a3e020a7601fa5c020a6301ea7201fa7c01f5237836b1017b14089aba087576067b08080b3f077b63078b9e085bcb085bca08d'+
 'bd4092bd9094128e8245e0609b802297e023a6107c56001d94a01f96501f98f02099a01f9d301e9d301d9ef02043d6ac6210169e80249ae020a9f073'+
 '8df02253601993301c96101d96c01b99f01a9dd01c9ce01d44a576656016a040209cb01eabb0758fd01d8d302354201493a01c93301b97101a9ac01c'+
 '9d901c45a4376630129ea021a01020afc07792101f8e201e8a302253001391601c94301c96c01d9a701e46a3406600129e10209da020b0d07e93501f'+
 '8ed01b8c701e8a601f50701490b01c93b01b96c01d45324a6560149f80209f601fb1008e96b02093b01a90e01b8d101f88c01e5090138ff01d92b01b'+
 '46719961b0139fa01fa09020b2408d96102196901d92802091201f8b701e88201d4ed01293b01d45913962c014a14023a0201fb2108a96001e96701d'+
 '94a01f93901b8f40218ca01a8c701b4f501445b0e66350135086f84ef707126db27df026ac1023abf022b8d0a2a69020a84021a7901fa73020a7501e'+
 'a7101fa8802061369b6cc016a4b0237a1021a7e020b4c09fa3001fa5a01da8801fa6d01fa6601ea7201ea8701f61369d6c3016a46024a0f02378401e'+
 'b16096a0501fa2301ea5f01da6a01da5f01fa7301da7a01d60469f6b8016aed097aae093a6b091567073afe085b2a086b5f08eb8e090bbd092bcb0a2'+
 'bcf0a711fe8b45506e9fc0219bc01e990021a7207b54601894b01c96d01c98801c9aa01b9e301e9e301d45c569664014a180209e10219ac01ba96084'+
 '8df02254101294201d95601c96d01b9bd01c9df01c45a43965d013a14022a080219e101dabd08191c01b8d301e54d01493201c93b01d98401d9ad01c'+
 '46e33a6690149fa01f9fa01d9e501eaf30899280228fe01d8ca01f52b01390801b94b01c97f01c466249672012a0101f9f30219ef01fb1208d93801f'+
 '90c01c8d001e8a601f51001290001c93001e46019962f013a0501f9f201fa0201fb2009696f01d93e01c90a01c8dd01d89201e50f01393c01d472130'+
 '63c013a050209ff01d9f3022b2909797901f95e01c93e01d9090208cf01d8d002150b01147c0e56410135ca63b5c16305c162e130d9f7e7023abe01f'+
 'ab2020aaf01fbd30a4a7c01fa8201fa7601ea6201ea6a01fa7701e72957a711016a4301d7b1021a77020a74020b8709fa5c01ea8901fa6a01ca6d01d'+
 'a6201da7201e73156f6ef014a380259f501f79f01ca42020b5209ba2001da5d01da6f01da6a01da5e01ea7601c72c56d6ed014a3901f9f90209c9021'+
 '774019b190969ed01ea2101ca3c01ca6801ba5e01da6801c71757a6d8013b3c09baed090aaa08ea6f08b551070afd07db3e088b68086b99090bd208f'+
 'bd909b11ee88465076a0201d9d101c9c001f98301fa5807b54801495d01996801998d0199ab01a9f401a45b42e655013a06022a0f0219ec01e9a201d'+
 'a9007f8e901c53701294c01996b01997c0199c501946032866b012a000209f601f9e501e9b701cac407b8fd0188e101951800e92b019943019981019'+
 '4772416760139fe0219f101b9ee01e9f3020ae708e93c01d8f601b8bb01950e00f90701994201946919563a0149ea01e9ec01f9e901e9ff01db4008b'+
 '93901e90101c8d601c88301b50b01094d01b4691296390139f60209fd01d9ed01d9ed01eb2409b97901994001c91b01e8ed01d8d201d51e01147b0e7'+
 '6480126dc5206b65296de5116bc524119dcd807024acd022ab1021aa701faed01fbfd0a7a8301ea82020a7301ea7901ea7f01e860449709017a3d022'+
 '7c1022a7401fa6c020aa501fbb40a1a7c01ea6701ca6a01da6b01ea7201e84d4406fd013a340219fb0207b801ca3a01da7001bb770a0a5201ca7901c'+
 'a6501da6801da7001e8494406ea014a2b01fa010219b2021788017a2a01db4009aa2801ca3c01ba7e01da6301da5801d84143b6de013a5901ca2401e'+
 '9f901f9d801d76d014b110919fc01aa1d01aa4501aa7601ba7001b8444446e6012b4a0a4b1f09cadb095ab0093a7c09355a077b0b083b2e080b67089'+
 'baf08abdc08e121e82468077a1e01fa030209cd01b9a801d99701ea7108252101296401a97601a99401b9c001b45533d660010a0501f9f601da0701e'+
 '9cb01e9b401ea860848eb02051801194601a96901a97801b45a24a66a0119f401e9ef01c9e401da0501d9c601cac908490301d8d401f50101091e01a'+
 '93b01b465196635012a1001c9fe01f9f401e9dd01da0101caf608b92701c8f701e8b401d4fd01193c01c47912963d0129f701f9f001f9ef01b9f201f'+
 '9e901bb3c08c93e01f91f01c8c601a8d301d4f60114720dd6430127f23fc7eb3f07d640a7db4057ec3ea12cda77e8027ac5022a9f021a99020ae201f'+
 'b0501ec04099a6a01fa6301da7301ea7301f9553426f5016a470217dc021a7a020a6601faa901eaca01ebf5095a6801ea7401ca7101da7701d95133f'+
 '6f5015a2c0229fa0207b201ca2a020a6401da9201dbc4093a5c01da5801ba6301ca5601d94233d6df014a1b0209f30209c201f77c017a3001da6701c'+
 'b7e08da3301da6101ca5701da5c01d93333a6d0014a58020a3301f9e001e9b901d769012a3601cb3e086a1001aa3801ba7101aa6001c94c3346e3011'+
 'a9201fa5b01ca1d0219e901d9bf01b752014b230819ee01aa1d01aa4701ca7201b94933a6e5010b5a08cb5b090b0308dad708caa607ea8b081545052'+
 'b17074b39076b7a07abb107a122e874640649f501f9f10229ee01e9ad01b99e01d97801fa6f07751801194301b97501b99301b45124364f0119fc01c'+
 '9f20209e501f9e901f9c201d9b601ea9c0748c601e4f000f92501b94f01c45818b6170139f70209fb01c9ed01e9dd01e9f101a9cb019ac907990201b'+
 '8c801a4e300f95501c45b1306350109f701f9f201d9dc01c9df01d9e601c9ee021b0b07c91a01d8da01f8ea01d50100f45d0e06370128c73158cd304'+
 '8c630d8b430e8c73058d52f3123db8811027ab9022ac3021aa5021adc01eb0b01fb1601fc05091a9801ca9f01da9d01ea4a255718016a490227ea01f'+
 'a7f021a6c01daa501fad901fb0301fbf8093a8701ca8b01ea8e01ea3c251724013a3b024a1e0207db01da4d01ea7301daa601cad201ebe3092a8501d'+
 'a9001ba9401da3924f716015a2c01f9f20209d801d7ba01ba3d01aa6b01ca9e01cbb708ea8c01aa8001ba7a01ea2e247705014a5f01fa32019a0101f'+
 '9dd020791015a4301ba7701ab86085a5701ba9401aa8701aa2f23e71a012a8901ea5e01ea3701c9f701b9d201c785014a3f019b5a080a2e01aa6e01a'+
 'a9201ca3824770e010a9601da9f01fa5601da1301a9f601c9cb01a773010b5d082a1501ca5401ba7c01ba44245704010b6608db59088b4408db0f080'+
 'ae607ba9c083abb080556054b43071b77074bb2076127e824a1055a1d01ca1c01da1301b9ff01d9f101b9d101699801ca9a07150701295401b98a01b'+
 '45219b633012a2401f9fd01da1501e9f301ca1d01d9f60199c9020adf0778e801e51100f98301c46013364a011a2c01da1401fa1401ca1301ea0001b'+
 'a1d01b9f401cb0307a92201c92001e50d0124690d865d0129c32309a722e9a62319b921b9972259ac21b9b3221121dbd841025ad501fac201eac6020'+
 'ae801eb1a01eb1d01db1e01dc19090add01fad901fb071a475d017a5801f81f01fa89020a8d01eabd01bae401db1e01db1401dc0608dac301dacf01c'+
 'af41a1753015a4e01ea0501d81401ba4d01da7701eaad01bae501eb1301dbfd08fab701babd01eae5196755013a48020a1701e9da0207f6016a5901b'+
 'a7a01daac01cae301bbea08eab601cac201eae519774e014a7a01fa4c01aa0301e9ea01d7dd014a44018a8a019ab901abc2088aba018ab901aae0194'+
 '75e012a9a01ca6201da4401ea0f0209c501c7c6012a5f01aa8701ab92083a9301baca019aec193751011a9601ea9501fa6901ea2a01ca0301b9d901d'+
 '7bb013a77019ba7081a6901ba9f01aaf6191751012aaf021aa101ca9201da5f01ba4001ba1601da1501d78c010b5107ca4f01ba7c01daed19b73f013'+
 'b7f08db6808cb44085b41082b2307faf1080aee081ab9080598051b8106bbb607312ae804a004da6201da4701aa44020a3c01fa3b01ba210199f401f'+
 '9d601eae706c5240109d201d46813a678013a50020a5001ea4701fa4c01ba3f01da4b01ca3701ba0f01db2406d95101e53400f4790e0693013a60196'+
 'a65177a4118ca4a189a33192a4c181a4b180a5e180121dbd832026ac901fac5020aa9020aee01cb1301eb03020b1a01eb3b01cc2c07cace01eb5e144'+
 '74c016a4c01c816021a8f01ea7d01eaba01dadd01db1101eb1401db3b01cc12083ac601fb5b13873a017a4d022a0801f80701ea4001ea7c01eaa501d'+
 'adc01bb0b01bb2001ac0107eab401eb4313874b014a3501aa0801f9bf01f7ee014a4d01ba7301aaa001ead501bb2e01dbed07aaa301db3113973c014'+
 'a6301ea42021a0401f9e001a7de014a5701aa8f01bab101aafc01ac01079abd01bb41131765012a9901ea5d01da190209f301e9e301c7b9014a5501b'+
 'a8601bacc01cbc507aac701bb53128744011a9001da8a01fa6d01ca2301fa1301b9d601e7c8012a6701baad01abd6079a9601db3913873f012a9b01e'+
 'a8701ba8501ea6301da4301ca2901b9ea01b78a011a8901cb9d074a7101db4c12d736013abc01cab101daa901ea9e01ca8901fa5c01ca4601ea1b01a'+
 '751012b83070a3d01cb371326f2013b75077b6a085b5707bb4b07bb4c07eb21074b2c074aea070ae007258f042bcb05e125e844a403fa5a022a4e01e'+
 'a3401da2301da3e01ba3701aa0a01ca0501c9c501fb2905d51d0144650e6687014ac912cab412eaa611da95123aa612ca84128aa3119aa4120a9212a'+
 '121dbc828028acf021abd020ab301ead901eb12020b0b01fb0801eb2701fb46020c2e073bac0f1738017a4b01e813020a81021a7c020aa501eae601d'+
 'b0b01eb0401fb3001fb3501ec2206fba60ec733016a330209ff0217fc01ea3d01ea7201daa801fad101dafb01bb1501eb1901cc0d069b9c0e3733015'+
 'a3901da0d0209d101d7da019a3f01ea6e01caa801aac301eb1201db1b01cbff06bb800ed736014a6c022a4f01e9f601e9c10207d0014a4301aa7e018'+
 'aa901aaf001bb2201bc01068b820e174f012a8a024a6601ea2801c9fb01c9d80197bf012a8f019a8901dad201ab0101bc0b068b900e2750012aa801f'+
 'a9701ea54021a2101ea0801ba0b01c7be011a7701caa501bade01cc1606cb8d0e8753012a96020a9301da8d01da4a01ea2501aa1501aa0001d78e011'+
 'a7101bab301ebd8067b8b0e3735012ab901faa501daa101daa501ca7a01ca5101ea2901ea1301d75b011a7c01cbc4061b880dd6f1014ac101caba01e'+
 'aa401ea9b021aaa01ba8201ba5801fa3401aa0b01e75a011bcc066b8b0db6f6014b8906ab8a065b62068b57068b4c06db55069b5f067b2e062b12067'+
 'b2206659c03112be7b499030b0f0e3b020e4af30daada0dbad80d8aeb0d2af40deae40d3add0cfadc0d811fdc2d07017daf016d9a015d8b012dd7012'+
 'e06011e0e012e01012e08012e21012e2b013f02040b63014cff013cf6014d53013d3f014d8f011dc0011e03012def010dff010e07013e1c013ef103d'+
 'b53013cee014caa015cf0013cf6013d3d010d7a011dbe010df0011de4010df9011e0e011edf03fb44011cde012c98015c59011cdf010cf8010d3000f'+
 'd7b00fdaa010de8011de9010df6011ed003bb33011d20011ce6010c97011c52011cd000fcfb00ed3d00ed7200fdb000edff00edf7010ecd03bb6c00f'+
 'd68013d1e013cd200fc8c010c6100fcd4010d0e00dd4500ed7900edc300fe1000eed6038b6400fd52011d54010d1c011cd400fca800ec7a011ceb010'+
 'd1a00fd4b00fd9000fdd9010eeb038b7300ed5a012d47011d3a012cef011cdf00ec9e00ec84010ce0010d3b00ed7d00fdc9011eaf035b69011d57011'+
 'd46012d36010d35011d1a010ce900dca800ec9b00fceb011d6e010dc200fe5b032b5600fd6c013d68011d42012d41012d4a010d1f011cec00fcd7011'+
 'cd1012d04011dcd011e6e030b65011d7f014d69011d5e011d4b00fd4e00ed5d011d3c00ed18010d1300fd1e011d1a013e82030b75011e2e03ae1a03c'+
 'e0a03bdf9039df7034dfb03be0c036de2034d8d02fd92036dad032062f3b78201ba7e018a6f018a5d017a90015abe014ac0015ace015ad8014af0015'+
 'af3016c54038b700cc9f2018762016a39016a26015a59014a88014ac4014abd013aca014add015ae4015c41036b640c69cc0189a10187500149f0015'+
 'a21013a4d013a8c013ac0013ac0013ac8013ad9014c2a035b500c39c301798a0159610167370149e2013a1b012a4f012a89013ac0012abd013ac6013'+
 'c1b034b3d0c49f10169b10159890139530147290119e2010a1d011a52010a8a010abd011abc011c05032b7c0b2a230139e60129bd013984013956011'+
 '73000e9f2010a2a010a5b011a94011acd012c01032b670c0a26014a270159ee0139b301498701196901172500fa38011a35011a65011aa4013c11031'+
 'b750c1a2c014a1c014a200149e10139b601299901199601271c011a14011a48012a82012c1a031b830c1a3e015a26013a23013a1a0139e20139c2011'+
 '9a201197d0136d6010a12012a49013bca02eb6f0bea49015a32015a2c013a13013a23013a070129d40129ad01497b0136db011a53013bce02fb760bf'+
 'a55017a44015a35014a23014a17012a2c013a0e0139e10119b70129b70146e7011be0030b7e0c3b9a034b82033b78034b6a033b4e031b5402fb54032'+
 'b67031b12030b23030b2102f4c4023041f7e612043bfa041bf803ebd7042bde034c09033c08044c11040c0a044c22042c29044c3c043134e74b54041'+
 '5760189980199910199a50189c50199fb0169f80169f9017a0b017a0f019a1d018434782b4203991901955801795001897201698d0179c80169f1014'+
 '9e10169f50159fa017a0d016423785b2e04191101b8c801b54c01793f01796801598d0149c50159dc0159e40159f10179f1017433699b2702f93301b'+
 '90c01b8cf01854401490501293a0149730149860139c10149c10139c1014472571b690309510179260188e701689a01754d01290901394e013967014'+
 '9970159ce0149c501447444bb5604198f01996301891f0188c901489e01554601092501293b0129770149a80139d6015483334b5b03b98b018979014'+
 '94d0188f90168e70168b901554901292401494e01297f0149ae01446d270b6203d97201a9760199630159100148f50168d40148ab01651d011918015'+
 '9450149770144751afb6404098b01998001596501693a0129340179050148e701489c01651c01395401497e01547c13fb8604599601799901797d017'+
 '94a01395c01793a01390e0198e40128e201852701299a0174780f6b8603b9aa01898e01897b01795a01994a01795201593a01691301390d01691d018'+
 '51301446e0c3127db27e301ec1a053a5801aa54019a71017a90018a79017a92016a83016a98018aa4018aba01852777fb800525e6050bb3047ba5048'+
 'b9a03dbd4040c09043c09052bfd04fc04057c1f054c36053124e839e901ab0f0475620189720189960159b70189c70149fd0159f6014a05015a09015'+
 'a1801642f78c9d3018af504a90601955701896301498c0169940149d80159f30159ef0149fd015a0201643269ea08019af10399140198e601b568013'+
 '91b0139410149850149940149c10139d10149dd01347d568a19018b3003e9490159070158c801755d01391b01295c0159700139ab0139e20129d4014'+
 '48144ca02014b6f03c95f0139180148d601589f01655201292201394501397d0129ae0139dd01347933ca1d016b490539980169610158ff0158ea011'+
 '8ce0165540129260139570139840159b901448826ea23018b4d04d98801697d0159100159030158e00178ac01653701091401595601397a01447e1a5'+
 'a1e019b5c04f99a0179840169570159360159030168f201489b01552d01195801398501547d13ba24019b6b05599401998201895601596d015943016'+
 '9020168d80148e501852901398f0164880f0a3d018b8804c9a601898c01595c01895f01596c01493b0148fa01591801791a01752f01448f0b94dc716'+
 '124db87e601daf701dc1305da60019a84016aa1017a94015a90016a8a016a96016aa6017abc01952b778a7901c7b301abca05ba20019a58016a83015'+
 'a9f016a8b015a85016a91015a97017ab401751d788b5905ab300575cd05db64056b5e049b9604ebd204dc0b04fbf7061c0105ec0c065c1c064126e82'+
 '9ef0189ac01aac90585660149760179930149b20159da0169ff0159f6015a0d016a1601643b6a1a0301a9db019abf04a904019577014947014963014'+
 '9700149ae0139e00129de0139ea013485573a350159fa018b010479340158d001657d01293601296301397f0129b00149e20139ea014487441a0e014'+
 'a1d018b2a04f94c0198ee0148d901355c01292b0139540139880119b30129ed013491338a17015a10016b4a04a95d01590e0138f60138b6014550011'+
 '91901394f01297b0129ab01449b266a0b016a11015b4b05d99201593a0139100118e70158b001654501191401694a01498201149a1aba27017a12018'+
 'b5e05698101695001393b01390f0168d10178ab01653601195b01498c01449513fa30018a28017b7905a9a00169630159670189300169110178e3014'+
 '8ef01853a01398f01449c0e5a36017a3b018b7505d99e01696801598a01698201693401690c01391401591901753b0124970bd4f76fb4ef6f6125db4'+
 '7fa01db07018b00019c07071a92018ab2016a92017a9b017a8c016aa5018aad018aba0165fd6a8a8a01a7cc018ab9018bc406ca5f017a80018aa3016'+
 'a9e014a88015aa3016aa1016ab101560b69fa78018a3b01a7af018b85064a29015a52015a70015a9e015a86015a9c013a9e016abb0165f06a8b5e06b'+
 'b19069ad806259706bb28057b60058b8905dbc9060bed063be8074bf6076c1307312ae7fa1a0189d50169ba018a9205657f01395e012974014991014'+
 '9a30139f70139ee0129f101348a56aa3b018a000169dc015ac20518ee01656a01294d01297601398b0139c10129f50129ea012489442a2a016a40017'+
 '9ed017af205590b0138e901556d01094001395601298c0139c20139f601549e332a2c017a26016a1a017b2b05892b0149080158da01556601191e013'+
 '9610139970149c50134a2267a23016a24016a17015b4705b93f01790c0158ec0158bf01554201191f0139450149710134971a3a2d017a12016a17015'+
 'b5006b96e0159550179170178fc0148bc01155301196001398b0134b4135a29017a2c018a2f014b4407397101897a01295c01392f0178d70178d8016'+
 '53d01199e0134b10e3a3c016a2a01aa30017b6406498801797d01597601796201390401392d01592f01754a0124aa0b85c863d5c26265ab63d12dda6'+
 '7d301aab3018ab2019aa7019c04073a93014a7f015a7c015a67016a67016a84016a8a015708576a540197b9016a85017a77016bc106ea5a015a80015'+
 'a6f014a61015a5c014a6d014a880156eb576a3e01c9f6018787016a3c016b80069a2f013a48014a82013a65013a62014a68014a770146e4571a2d017'+
 '9fd0179c6016765015b3d0689f3011a18013a4d012a69012a4b014a6a012a730156de56db5f074b2506cad506eaa906554606db2e055b5f056b9105e'+
 'bae05fbfc063be8077c03074127e81a190169ed0179bb016984016a8c0545270109500119830119860109ae0109ef0119f101144b4359f8016a01018'+
 '9d50149b4016ab60548eb01452b00f94701195701297a0129ba0129f101146731ca080139f90129f40169cc014af70589050108df01152800f933011'+
 '9490129860139b501047f24f9eb0179f20159e70179fc014b070599130128e70128dd01450f01290001294001397a01146a1949f70159dd0169f1018'+
 '9dd018b410609430149140128d80138a301550801194a011979012474125a110159fe017a000159ee015b4f06896f01095901490e0138dd0128dc012'+
 '50600e9890124780d5a060169ec017a040169fc013b3f07597701297201293601491301491601390c01451600f4810aa6a453368551a68f515691516'+
 '11fdc1801019ad7017aba019ab5018aeb015c3e07aa94015a91016a7f014a85016a86014a9c017831449a560167d5019a7d017a80016aaf014bf5075'+
 'a84016a80012a6c012a6d015a72015a8201481144ca4f019a1301479e017a41016a7c014bba06ea5b015a81014a6e013a71013a6c013a8101580c44a'+
 'a3e018a0e0179cd017779013a36013b8006fa25014a4f012a72013a68010a70012a76013810444a77015a410169ff0139c1012776010b370659f5011'+
 'a32010a3e011a7b012a66011a7a011852437b87078b4906bb0f073ad906da9b06b549065b22053b58057b7f05bbc205ec01067c0107311de8da13011'+
 'a250159d20149a7014978013a7b05053601096701197601199c0119b50119ff011454338a05014a01013a0a0159db0179b7012ad00578ec01452d010'+
 '9450119750119910119c301346a268a040179f00169e50159fb0159ce014aee0588f30138d201351c00e92401194901197d0124671a4a1a0159f1016'+
 '9eb0149f30149fa010b3005e92f0129090138ba01451c00f94c010986012479132a1a0159e80179fd0149f10179e7012b5705d9570139060158df014'+
 '8d301451100f97f0134780e8a15017a010179f3016a0e014a02012b5407398c01395401391401790601490e01452300f4900ba7aa41d79d40579c408'+
 '7a83f67db40211cdc77fa019acb019ab1018aaf016adc016b1f016c2807aa94015a80014a88015a8a017a8501692d337a610197dc018a8b017a77017'+
 'ab3013ae7015c2607ca95013a7f015a74014a79014a84015926339a49019a1001a7b1016a35015a71013aa9014be2073a88013a6c013a71014a62012'+
 'a7001491a336a34015a050159d701677e015a34014a75013ba706fa57014a75012a66013a69014a6301590433da75015a2f014a000179cd019770011'+
 'a3d010b6c065a25012a4c012a72011a65013a6a012951326aa3014a6a014a2e0179f80159c8010765010b39065a0a011a1f012a4c011a79010a73011'+
 '94733bb86070b72077b2a073af406ead9063a9c06953606bb3a056b62057b9c05abe005dc0a063123e80a1f015a07016a0d0159d70149b9014997012'+
 'a9b05752f00f9560119810129af0139ca012457260a0c015a100159fa0169f60169c80149b9013abc0588ec01350d00f93501296401297e0124661a2'+
 'a10016a0b0149fb0179f70139f20149cd015ae205990c0108e70145030109660119860124751359f8015a050149f90149f10139e8015a0a014b1c065'+
 '9460128ef0158f701351300e98b0124820eaa130159fc0199f00159f00169ed0119fe013b5406395d01392b0158fd01490901251601047e0b6898313'+
 '89b32688b3018a72f78cf2ec8d0302125db57e2018ab5019abc018aa5018add013b0e014b05014c3f06aa79014a8c015a8b014a810179fd268a39017'+
 '7c4017a83017a65018aa7014ad9014b00014c1f064a74013a73014a72014a7c0159dd26da3c019a050177c3018a49014a74013a9d014ad4013c20065'+
 'a76013a68014a79014a780129e7267a2b01a9e70179d3016790013a2f012a6e014a9b014be4063a70013a5a012a5a013a630149d5263a5d017a2e015'+
 'a070169c1016774011a39012a5f012ba405da34012a68011a5f010a55011a1c24daa3015a64016a3d0149fb0149c001775e00fa37011b6e05ca15012'+
 'a48013a81013a6b012a17260a8e016a85015a5a016a2d013a000119c801474d00fb500589f9011a24011a50012a81012a1f25ab84066b75060b6d062'+
 'b3305cae7059ae3056a9605153905fb30046b6004cb9e052be0053121e86a090159eb0169ec0169e00169cd014998012983013a8e04950101093d013'+
 '961012994012460199a090149f1017a030179e60139f10139ce0139ab014ae20488d301050201097201199801346e132a020179f1014a000169de017'+
 '9df014a020159ca013afe04990301390301650501099f0134780e3a0c016a02016a0c0139df0179d70159fd013a10014b2e053919013938012928015'+
 '5120114690ba96625294e24795a24693f24698723d98b232991241128dae812019acd015ab8018abe014af2016b21016b16015b21014c42068abc015'+
 'abb016ac6016abb1b0a4f01880b016a83016a84016aaf013ade012b13013b1d014c37065aac013ab3014ab1016ab21ada53017a0a0187e1012a53014'+
 'a7c013ab8013ade013b15013c21065a96011aa5014aa4014aa91aaa37015a120189dc0177c1013a52013a82014aaa013ada013c14067a9c013aad013'+
 'aa1014a9c1a2a6e016a32015a040149e70137a6012a4c012a71011a9a013be205fa99011a8e010a94011ad118ea9a015a72015a2d014a0d0119cd012'+
 '7ad010a48010a7e011bb205da8200faab010aa1012ace1a2a9c015a93014a62017a210149f30139cd01278600fa50012b7b056a55010a8a010ab6013'+
 'ad31a9aa5013a82016a92014a6d016a1e013a060139db01378b011b88058a2b012a61011a8b013adb19fb9c05cb76062b67062b6c060b38057b01054'+
 'af8059aef05656a054b6504bba004dbe204e12ae80a3d015a2f016a1b015a1b016a130149f40149dc0139b3018ac504951b0109b10139d701246713a'+
 'a48018a2b013a27018a1d017a20014a36013a0d0169e5014b1404792901252b0109da0124730e2a47016a3f015a09016a30016a1e014a2d012a3c015'+
 'a1b016b3604c95501596a01453100e4900b2a0d199a08199a06197a0818aa3717aa31184a3d185a4418b120dbe803018ac5019ab9018aa4017ae6015'+
 'b10014b08016b0f015b2d016c60056ab7015abd018b3113da380197ee017a83016a7a016ab3014ae1013b0d013b06014b20015c37053aa4015ab9016'+
 'b2813fa3d01aa140177ca015a3e014a7f012aac012ada014b05014b13013c36054a9f014aa7014b0d13da330179f60149d00177cb012a47012a6d014'+
 'a9f012aca014b15013c12052a83012a95013afa12fa56015a3c013a0b0179cf0167aa011a5400fa6b010a96011adf012c19050a91012a8c013b49127'+
 'a8c014a67015a350139fc0179ec0157ad010a4700fa76012aaf011bec052aa0011a9a011b2f131a82015a87013a50015a1a0169fd0139d601178c011'+
 'a4e012a87010bbc04aa6f013aa9012b34135a85014a87014a93015a66011a300139f50119d501478b00ea5f011bbb046a59013a86013b45137ab4018'+
 'a99013aa7017a98018a58013a39014a060159f0012744010b76049a1b012a53012b3113ab9b052b9704eb77054b6d050b62053b4404db04041b0704c'+
 'ada046569042bb403bbf503e129e84a32018a2e016a23015a06015a0f014a260149f10149f00159a4011b2303d51400f9dc0144700dfa53015a2f019'+
 'a13016a17015a03014a0a016a340149fe0149d1017b4804197101751600f47e0b8a8a12aa7a12ca8b11ca6812ea9b11da86126aa2130a9b12ca94126'+
 '121dbe7f4019ac701bab201aa9a017ace016b14015aff015b04015b26017b26015c5904aab8016b780efa430197e1019a8a018a74015a9c016ada016'+
 'afc015b02013b0d014b1f013c4c047ab1017b740eca220199fa0197cf013a3c015a70013aa1014ac1015b09015b12013b15014c32046a98013b550f2'+
 'a2b0189f50189d60177ae012a41013a73012a94011ac4015afd015afc016c26042a8a015b4b0e5a57014a270139ef0179c00177ac012a3a010a62012'+
 'a99010ad1012b0a011c1f03ea82013b800d6a98015a67017a320149f80179cd0127b4010a4d012a81012ab8012ae5012c26041a8e011b870e8a87016'+
 'a85016a49015a200169de0149d8012789011a50012a83011ab8012bf1040a9a012b7d0e1a98016a8a017a88016a47012a33014a010119cf015793011'+
 'a5e012a9c012c0703da71014b820eaaaa018a92015a87014a7b016a45015a260149fe0149d501474e010a5a013ba703ca3b015b870deac4012aa0016'+
 'a9c014a9a013a8a012a6e012a42011a230139f7015746010bc0039a45013b880e1ba4044ba6045b84048b72042b73044b7a041b46044b5b03cb1b03a'+
 'b10040562031bfa030120e85a34019a2701ba22016a11013a17015a18014a120139fa0169bb0149d3018b4e03750e01246f0b3ae60ddacd0dcac40dc'+
 'aaa0e0ade0dcade0dcad60d4ad40d6ad10dcae50d9120dbf7ed019ac001bab5018aaa017ad7015b00015b02014b0e016b17016b1f016b38017c72037'+
 'ba80c4a4e0177d6017a7c017a62015a9a014ac6015b08014b00014b0d017b17017b26016c60035b900c2a3a016a0c0177bc015a33017a66013a8c013'+
 'aca016aff015afd013b0e016b19014c46036b830bda290179f60189c701879f014a34014a58014a97012ac4013b00013af4014b02013c39033b6c0b9'+
 'a4d017a230169dc0179b10187a3012a29010a5e011a98011ac7012afe010af5012c2b02fba90ada8c013a3f016a260119da0179c8013798011a35010'+
 'a71011aa3011ad9011b0d012c2e032ba50baa97016a82015a55013a230159f10139ca01579b010a7f010a80011aac013ae3012c2f032b990baa8c016'+
 'a82015a7f016a43016a0b0139e7015a0a015788014a5f013a90011abf013c41030bad0baa9c017a8a016a84013a69016a44014a31012a050109d9012'+
 '758011a48013a85014bea02fb9a0b4aa2015a9e017a91015a80015a82016a62012a33016a050179de01474c00fa9f014bf4031bab0b3aa5018a9a016'+
 'a99017a7f015a88016a9a013a5b015a58014a0d014a11013750013c0202ebb10b5bc3033ba2037ba8034b84035b79033b7f033b6f032ba302db3e02c'+
 'b50030b5402e56c021127e7faed0b8afb0b6ad90acad10afb030a0af50afaea0afafc0b2ae80b8b120abb050ad123db9d1a016dea016dd2015dc1014'+
 'dd2012e13012e01011e13011e05012e1d012e2c013e42014ecb03bd4f017d0e014d93013d7a012d8d011dce010dff010dfe011e00010e0d012e18013'+
 'e2d012ebe035d33015cea012cf6013d37012d3f010d82011db3010dfd011de500fdfb011e0e010e1a012ea9038d1e014cd1015c99013ce4010cf5010'+
 'd3d00fd7200edbb00fdeb00fde400fdf5010e0b011e91035d24013ce5012caa014c57011cdc00fd0100dd3300ed7900eda700dded00fdf3010e0500f'+
 'ee2028d67011d2b011cdd011ca5010c5c00ecdb00dcfa00cd4600ed7800ddba00ee0100edfd00eed0038d4f00ed58010d15010ccd010c9200ec5f00d'+
 'cd700ed0f00ed3900dd8200ddc800ee0d00dece038d6c011d58010d55011d1b00ecd700fcb000fc6600dceb00fd0300ed5400ed9900fddb00feea038'+
 'd55011d54012d46010d37012d0400fcc9010c9e00dc6400dce0010d3400fd79010dc2010e97038d6d011d67011d38012d3d011d3e010d1600ece400f'+
 'cbe00dc9500fcf4010d8c011dd9010ea7035d84011d6a012d56011d44013d41011d50010d25012cea011ce000fce700fd06012de8010eb8037d84013'+
 'd74014d6d012d60012d55010d51010d5f010d4100fd1b011d2b010d34011d1c011eca036df9038ddf037ddd031dc4035e0f024dfc035df0038e18035'+
 'dc9034ddd033de4035dec034053f58'
function handClass(hand){
 const [a,b]=hand.map(c=>ranks.indexOf(c[0]))
 return (hand[0][1]===hand[1][1]?a>b:a<b)?a*13+b:b*13+a
}
// Generated from pinned offline GTOpen games by gtopen/pack.cjs.
// Each handClass has [call EV, 3-bet EV, 3-bet frequency] in hundredths.
const gtOpenTables={"20-0":{"HJCO":[-86,-108,0,-184,-302,0,-180,-291,0,-175,-280,0,-186,-299,0,-193,-313,0,-196,-311,0,-180,-306,0,-185,-305,0,-174,-291,0,-151,-270,0,-140,-245,0,-117,-145,0,-157,-245,0,-79,-95,0,-172,-273,0,-158,-259,0,-160,-276,0,-180,-289,0,-179,-308,0,-175,-300,0,-170,-298,0,-165,-285,0,-144,-263,0,-139,-238,0,-107,-138,0,-149,-234,0,-120,-211,0,-25,-67,0,-144,-233,0,-152,-252,0,-172,-270,0,-163,-285,0,-181,-297,0,-177,-293,0,-167,-278,0,-156,-258,0,-127,-229,0,-109,-128,0,-134,-221,0,-125,-193,0,-105,-168,0,8,-28,0,-142,-223,0,-155,-237,0,-155,-255,0,-157,-267,0,-162,-283,0,-160,-266,0,-138,-244,0,-125,-212,0,-96,-113,0,-163,-245,0,-128,-217,0,-123,-184,0,-107,-159,0,27,-2,0,-129,-215,0,-134,-235,0,-145,-245,0,-157,-264,0,-159,-267,0,-134,-239,0,-117,-206,0,-97,-127,0,-160,-254,0,-132,-232,0,-141,-208,0,-123,-172,0,-97,-144,0,28,32,100,-132,-211,0,-143,-225,0,-148,-243,0,-150,-247,0,-140,-241,0,-120,-203,0,-102,-115,0,-139,-247,0,-136,-246,0,-130,-224,0,-114,-189,0,-109,-167,0,-93,-146,0,53,53,0,-127,-209,0,-127,-219,0,-129,-230,0,-125,-220,0,-106,-203,0,-48,-108,0,-145,-243,0,-118,-238,0,-139,-235,0,-123,-202,0,-113,-180,0,-108,-162,0,-76,-151,0,87,87,41,-113,-204,0,-119,-207,0,-109,-196,0,-99,-177,0,-36,-88,0,-143,-243,0,-129,-236,0,-132,-229,0,-128,-217,0,-115,-201,0,-101,-173,0,-79,-158,0,-74,-140,0,130,144,100,-98,-174,0,-88,-164,0,-36,-139,0,5,-37,0,-131,-229,0,-137,-225,0,-131,-217,0,-111,-198,0,-109,-203,0,-98,-177,0,-78,-162,0,-83,-147,0,-12,-113,0,138,220,100,-38,-154,0,-14,-95,0,14,15,100,-122,-203,0,-104,-196,0,-131,-191,0,-101,-177,0,-102,-172,0,-104,-174,0,-81,-160,0,-25,-138,0,0,-99,0,-5,-83,0,192,328,100,12,-36,0,6,65,100,-103,-177,0,-85,-170,0,-100,-164,0,-86,-152,0,-79,-146,0,-94,-143,0,-31,-147,0,-8,-120,0,-9,-74,0,22,-35,0,46,20,0,256,495,100,54,185,100,-92,-86,0,-32,-76,0,-34,-65,0,-19,-48,0,-24,-67,0,-23,-55,0,4,-40,0,11,-26,0,28,25,0,-6,57,100,51,113,100,94,225,100,355,739,100],"HJBTN":[-63,-105,0,-156,-301,0,-152,-290,0,-147,-279,0,-156,-298,0,-163,-312,0,-166,-310,0,-151,-305,0,-156,-302,0,-145,-286,0,-124,-268,0,-114,-244,0,-92,-142,0,-131,-246,0,-22,-91,0,-144,-273,0,-131,-259,0,-133,-275,0,-151,-288,0,-151,-307,0,-147,-299,0,-141,-295,0,-137,-281,0,-117,-261,0,-113,-236,0,-83,-135,0,-124,-234,0,-96,-212,0,-6,-63,0,-118,-233,0,-125,-252,0,-143,-269,0,-135,-284,0,-152,-295,0,-149,-290,0,-138,-274,0,-128,-256,0,-101,-228,0,-84,-124,0,-109,-222,0,-101,-193,0,-82,-168,0,17,-29,0,-116,-222,0,-127,-236,0,-128,-254,0,-129,-266,0,-134,-280,0,-131,-262,0,-110,-242,0,-100,-210,0,-72,-110,0,-136,-244,0,-104,-217,0,-99,-183,0,-84,-159,0,36,3,0,-103,-215,0,-109,-234,0,-118,-244,0,-129,-261,0,-130,-262,0,-107,-237,0,-91,-204,0,-47,-121,0,-132,-253,0,-107,-232,0,-115,-207,0,-98,-170,0,-74,-143,0,38,38,67,-105,-209,0,-116,-223,0,-120,-239,0,-122,-242,0,-113,-239,0,-94,-201,0,-53,-107,0,-114,-246,0,-111,-246,0,-105,-223,0,-90,-188,0,-85,-166,0,-69,-145,0,62,59,0,-101,-207,0,-101,-216,0,-103,-225,0,-99,-218,0,-81,-201,0,-29,-102,0,-119,-242,0,-93,-238,0,-112,-234,0,-97,-200,0,-88,-179,0,-83,-160,0,-32,-150,0,94,94,100,-88,-200,0,-93,-202,0,-83,-193,0,-50,-174,0,-15,-80,0,-117,-240,0,-104,-234,0,-106,-227,0,-102,-214,0,-90,-198,0,-77,-170,0,-54,-156,0,-20,-136,0,119,155,100,-74,-167,0,-35,-159,0,-22,-135,0,15,-26,0,-105,-226,0,-111,-221,0,-104,-214,0,-86,-194,0,-84,-199,0,-73,-173,0,-25,-158,0,-29,-142,0,-2,-109,0,168,241,100,-24,-140,0,-2,-90,0,25,25,97,-97,-201,0,-79,-195,0,-105,-188,0,-77,-175,0,-78,-170,0,-80,-172,0,-28,-158,0,-13,-135,0,7,-99,0,3,-79,0,224,347,100,20,-36,0,25,80,100,-80,-176,0,-49,-170,0,-76,-163,0,-47,-151,0,-24,-145,0,-70,-140,0,-20,-146,0,0,-121,0,0,-73,0,29,-30,0,51,25,0,296,506,100,73,193,100,-58,-82,0,-19,-74,0,-19,-63,0,-7,-47,0,-10,-64,0,-8,-50,0,12,-38,0,19,-20,0,36,36,80,19,72,100,69,126,100,115,232,100,403,737,100],"HJSB":[18,-48,0,-74,-226,0,-70,-216,0,-65,-206,0,-73,-222,0,-77,-234,0,-80,-232,0,-68,-228,0,-72,-228,0,-63,-214,0,-46,-197,0,-41,-174,0,-29,-82,0,-54,-177,0,26,-36,0,-65,-200,0,-52,-187,0,-54,-202,0,-67,-213,0,-67,-231,0,-64,-223,0,-59,-222,0,-55,-209,0,-40,-191,0,-39,-167,0,1,-76,0,-48,-166,0,-25,-147,0,40,-6,0,-42,-164,0,-48,-181,0,-61,-195,0,-54,-209,0,-68,-219,0,-66,-217,0,-56,-202,0,-50,-185,0,-30,-160,0,2,-65,0,-36,-155,0,-28,-129,0,-11,-106,0,62,26,0,-39,-154,0,-48,-166,0,-49,-182,0,-48,-192,0,-52,-208,0,-50,-191,0,-34,-173,0,-27,-143,0,11,-52,0,-58,-173,0,-32,-151,0,-25,-120,0,-12,-97,0,79,52,0,-27,-147,0,-33,-164,0,-40,-172,0,-50,-190,0,-50,-191,0,-33,-168,0,-21,-137,0,12,-64,0,-53,-183,0,-32,-164,0,-38,-140,0,-23,-107,0,7,-82,0,83,83,64,-28,-142,0,-37,-154,0,-40,-170,0,-42,-173,0,-38,-169,0,-28,-135,0,10,-62,0,-38,-177,0,-36,-177,0,-30,-156,0,-16,-124,0,-12,-103,0,11,-84,0,105,103,0,-25,-139,0,-25,-151,0,-27,-158,0,-26,-151,0,2,-135,0,22,-51,0,-43,-172,0,-20,-170,0,-36,-164,0,-21,-134,0,-14,-114,0,0,-97,0,24,-90,0,135,136,100,-15,-137,0,-19,-138,0,1,-129,0,8,-110,0,34,-33,0,-41,-174,0,-30,-168,0,-31,-161,0,-25,-149,0,-17,-135,0,5,-110,0,21,-98,0,26,-80,0,135,186,100,8,-109,0,16,-101,0,25,-78,0,60,14,0,-30,-160,0,-35,-156,0,-29,-148,0,-12,-131,0,-1,-136,0,9,-112,0,23,-99,0,20,-84,0,39,-57,0,167,256,100,23,-83,0,41,-38,0,70,70,83,-23,-137,0,1,-132,0,-30,-125,0,4,-113,0,3,-108,0,2,-110,0,21,-98,0,32,-77,0,48,-49,0,44,-31,0,203,352,100,61,14,0,68,114,100,0,-114,0,16,-109,0,4,-101,0,15,-91,0,22,-85,0,10,-80,0,25,-84,0,43,-66,0,43,-23,0,68,15,0,88,67,0,243,491,100,98,216,100,10,-28,0,27,-21,0,27,-10,0,38,4,0,35,-13,0,37,-3,0,55,5,0,62,21,0,77,70,0,58,103,100,98,155,100,125,250,100,308,697,100],"HJBB":[87,5,0,-1,-159,0,3,-149,0,6,-139,0,-5,-154,0,-11,-165,0,-8,-163,0,-5,-159,0,-6,-160,0,-1,-147,0,1,-132,0,7,-112,0,51,-24,0,16,-114,0,87,17,0,2,-136,0,10,-123,0,1,-137,0,-1,-146,0,-6,-162,0,-2,-154,0,-3,-155,0,0,-143,0,6,-126,0,12,-105,0,53,-18,0,21,-104,0,29,-87,0,93,42,0,17,-102,0,5,-117,0,-3,-129,0,-3,-143,0,-2,-150,0,-7,-150,0,0,-135,0,3,-120,0,11,-98,0,59,-8,0,27,-94,0,48,-69,0,57,-48,0,106,69,0,21,-91,0,15,-102,0,12,-116,0,10,-126,0,1,-141,0,5,-125,0,10,-108,0,29,-81,0,65,5,0,11,-110,0,24,-90,0,51,-59,0,58,-39,0,117,92,0,19,-85,0,12,-101,0,15,-107,0,2,-125,0,2,-124,0,9,-104,0,29,-76,0,57,-6,0,9,-118,0,16,-101,0,28,-78,0,56,-47,0,75,-23,0,124,124,76,31,-79,0,24,-89,0,11,-106,0,8,-107,0,7,-104,0,27,-73,0,62,2,0,17,-113,0,17,-113,0,23,-93,0,48,-63,0,58,-43,0,70,-25,0,134,142,100,41,-75,0,33,-87,0,19,-94,0,26,-87,0,29,-77,0,72,6,0,22,-108,0,19,-107,0,23,-100,0,46,-71,0,52,-53,0,60,-37,0,62,-30,0,148,172,100,32,-76,0,33,-75,0,36,-67,0,43,-54,0,89,25,0,19,-110,0,21,-106,0,21,-99,0,37,-86,0,32,-74,0,54,-49,0,60,-39,0,70,-22,0,168,217,100,54,-49,0,48,-41,0,60,-14,0,115,65,0,23,-98,0,25,-94,0,25,-87,0,43,-70,0,30,-74,0,50,-51,0,58,-39,0,62,-26,0,83,-1,0,191,281,100,56,-24,0,75,16,0,132,102,0,39,-76,0,41,-72,0,44,-63,0,49,-53,0,49,-48,0,45,-49,0,52,-38,0,62,-19,0,78,7,0,90,25,0,218,368,100,92,80,0,149,164,100,46,-56,0,47,-52,0,49,-44,0,54,-34,0,55,-28,0,59,-23,0,57,-26,0,65,-9,0,87,25,0,100,61,0,120,120,84,253,484,100,176,244,100,83,26,0,86,33,0,92,43,0,100,55,0,82,39,0,87,49,0,95,53,0,107,70,0,131,108,0,147,151,100,162,199,100,190,274,100,304,660,100],"COBTN":[-69,-75,0,-171,-278,0,-167,-268,0,-163,-264,0,-173,-284,0,-179,-299,0,-182,-291,0,-166,-285,0,-170,-280,0,-157,-261,0,-137,-242,0,-123,-192,0,-99,-111,0,-144,-223,0,-16,-62,0,-158,-250,0,-146,-242,0,-148,-260,0,-165,-274,0,-166,-287,0,-161,-279,0,-155,-271,0,-148,-255,0,-130,-234,0,-121,-184,0,-89,-104,0,-137,-213,0,-108,-189,0,-1,-38,0,-132,-218,0,-140,-238,0,-156,-256,0,-149,-265,0,-166,-276,0,-163,-268,0,-149,-249,0,-141,-230,0,-109,-177,0,-91,-95,0,-123,-206,0,-115,-176,0,-94,-152,0,24,-14,0,-131,-214,0,-142,-229,0,-143,-241,0,-144,-253,0,-149,-264,0,-144,-244,0,-124,-222,0,-109,-165,0,-80,-84,0,-151,-230,0,-117,-202,0,-112,-169,0,-97,-150,0,45,17,0,-116,-209,0,-123,-223,0,-133,-233,0,-144,-247,0,-143,-246,0,-121,-219,0,-100,-158,0,-46,-94,0,-146,-240,0,-119,-217,0,-127,-194,0,-112,-163,0,-86,-136,0,49,52,100,-118,-199,0,-128,-213,0,-132,-226,0,-132,-226,0,-125,-220,0,-101,-153,0,-49,-82,0,-127,-227,0,-124,-226,0,-116,-204,0,-103,-175,0,-98,-155,0,-80,-134,0,73,82,100,-114,-191,0,-113,-197,0,-112,-201,0,-111,-190,0,-86,-141,0,-21,-72,0,-133,-223,0,-105,-217,0,-125,-215,0,-110,-187,0,-101,-168,0,-94,-150,0,-23,-134,0,117,117,90,-99,-179,0,-101,-172,0,-92,-164,0,-50,-116,0,-5,-54,0,-130,-218,0,-117,-211,0,-118,-205,0,-115,-198,0,-103,-184,0,-89,-157,0,-39,-138,0,-19,-116,0,126,190,100,-81,-137,0,-32,-123,0,-14,-75,0,26,27,100,-115,-201,0,-121,-196,0,-114,-189,0,-98,-176,0,-95,-182,0,-82,-156,0,-22,-134,0,-26,-113,0,3,-80,0,178,280,100,-19,-88,0,5,-33,0,16,64,100,-108,-175,0,-90,-168,0,-116,-164,0,-89,-156,0,-90,-152,0,-90,-154,0,-26,-130,0,-7,-107,0,14,-64,0,11,-29,0,242,389,100,28,23,0,41,122,100,-87,-126,0,-45,-119,0,-83,-114,0,-48,-107,0,-20,-101,0,-76,-94,0,-11,-89,0,11,-64,0,9,-17,0,38,38,33,58,79,100,317,535,100,89,220,100,-76,-53,0,-15,-44,0,-16,-35,0,-3,-6,0,-5,-40,0,1,-27,0,23,-9,0,30,14,0,29,72,100,22,109,100,86,167,100,132,260,100,435,738,100],"COSB":[24,-25,0,-76,-215,0,-72,-205,0,-68,-201,0,-76,-219,0,-80,-232,0,-82,-225,0,-69,-220,0,-73,-216,0,-63,-199,0,-46,-181,0,-37,-136,0,0,-57,0,-56,-165,0,33,-13,0,-66,-189,0,-54,-182,0,-56,-198,0,-70,-210,0,-69,-222,0,-65,-214,0,-59,-210,0,-55,-194,0,-40,-174,0,-35,-128,0,7,-51,0,-50,-155,0,-26,-134,0,46,11,0,-44,-159,0,-50,-177,0,-64,-192,0,-54,-201,0,-69,-211,0,-67,-205,0,-56,-187,0,-50,-170,0,-26,-122,0,8,-41,0,-38,-149,0,-30,-122,0,-4,-100,0,69,33,0,-42,-156,0,-51,-168,0,-50,-180,0,-50,-190,0,-54,-202,0,-51,-183,0,-34,-163,0,-23,-110,0,16,-32,0,-60,-170,0,-33,-146,0,-26,-114,0,-14,-97,0,89,62,0,-30,-151,0,-34,-164,0,-41,-172,0,-51,-186,0,-50,-184,0,-34,-160,0,0,-104,0,19,-40,0,-55,-179,0,-34,-159,0,-40,-136,0,-26,-108,0,7,-84,0,94,93,0,-30,-141,0,-38,-153,0,-42,-167,0,-43,-166,0,-39,-161,0,-23,-99,0,18,-35,0,-39,-168,0,-36,-167,0,-30,-147,0,-17,-120,0,-1,-101,0,13,-82,0,116,120,100,-24,-133,0,-24,-142,0,-25,-143,0,-24,-132,0,12,-88,0,34,-18,0,-43,-164,0,-19,-160,0,-37,-156,0,-22,-131,0,-15,-113,0,2,-95,0,28,-82,0,152,152,93,-3,-125,0,-15,-116,0,6,-108,0,18,-63,0,46,-2,0,-42,-162,0,-30,-156,0,-31,-149,0,-27,-143,0,-18,-130,0,6,-105,0,24,-88,0,29,-67,0,145,215,100,13,-86,0,22,-74,0,35,-28,0,73,73,58,-29,-145,0,-34,-140,0,-27,-134,0,-13,-122,0,1,-127,0,12,-104,0,28,-83,0,25,-63,0,45,-34,0,177,295,100,31,-41,0,51,13,0,60,108,100,-23,-121,0,5,-115,0,-29,-109,0,7,-103,0,6,-99,0,4,-100,0,27,-79,0,39,-56,0,56,-23,0,54,12,0,213,388,100,71,67,0,77,155,100,8,-76,0,24,-70,0,12,-64,0,21,-58,0,30,-52,0,18,-45,0,37,-36,0,54,-19,0,53,24,0,78,63,0,96,115,100,251,514,100,106,238,100,15,-3,0,34,4,0,35,14,0,45,24,0,44,8,0,48,21,0,68,36,0,74,53,0,68,110,100,67,149,100,107,195,100,133,273,100,317,698,100],"COBB":[97,38,0,4,-130,0,8,-121,0,10,-118,0,-2,-133,0,-7,-143,0,-2,-136,0,1,-132,0,-1,-128,0,6,-115,0,8,-101,0,20,-73,0,64,3,0,22,-87,0,98,50,0,7,-107,0,14,-101,0,5,-115,0,3,-124,0,0,-134,0,4,-126,0,2,-123,0,7,-110,0,13,-94,0,26,-66,0,66,9,0,26,-78,0,35,-61,0,103,72,0,21,-81,0,8,-96,0,0,-108,0,2,-116,0,4,-122,0,-3,-118,0,6,-104,0,9,-90,0,24,-60,0,71,19,0,31,-73,0,53,-49,0,62,-29,0,114,92,0,22,-77,0,17,-87,0,16,-96,0,13,-105,0,4,-116,0,9,-100,0,15,-84,0,41,-49,0,78,28,0,14,-90,0,28,-70,0,55,-41,0,61,-26,0,127,127,5,21,-72,0,15,-83,0,18,-89,0,4,-102,0,5,-101,0,14,-81,0,41,-43,0,72,20,0,13,-98,0,20,-81,0,32,-59,0,59,-34,0,77,-12,0,135,148,100,35,-61,0,28,-71,0,14,-84,0,12,-84,0,12,-81,0,41,-38,0,81,33,0,23,-89,0,24,-87,0,28,-69,0,52,-45,0,62,-27,0,75,-10,0,147,173,100,47,-53,0,39,-61,0,27,-64,0,36,-54,0,47,-28,0,94,41,0,28,-83,0,25,-81,0,29,-75,0,50,-53,0,56,-37,0,64,-21,0,69,-10,0,159,203,100,39,-46,0,44,-38,0,47,-31,0,61,-5,0,110,57,0,24,-82,0,26,-76,0,27,-70,0,40,-64,0,35,-53,0,57,-29,0,66,-15,0,77,5,0,179,257,100,64,-9,0,61,-5,0,78,31,0,134,106,0,30,-68,0,32,-63,0,32,-57,0,48,-47,0,34,-52,0,55,-30,0,67,-11,0,73,8,0,93,35,0,199,323,100,71,10,0,90,59,0,148,156,100,47,-47,0,49,-42,0,51,-35,0,55,-31,0,54,-27,0,51,-28,0,63,-8,0,72,13,0,90,39,0,105,56,0,226,397,100,104,104,60,162,194,100,60,-20,0,62,-15,0,63,-8,0,66,-3,0,67,3,0,73,11,0,75,18,0,83,37,0,104,69,0,115,111,0,132,147,100,257,496,100,184,270,100,95,52,0,99,58,0,104,67,0,112,75,0,97,62,0,105,74,0,116,86,0,127,101,0,149,156,100,162,192,100,175,228,100,199,299,100,305,661,100],"BTNSB":[26,-12,0,-82,-222,0,-78,-213,0,-71,-204,0,-80,-223,0,-86,-236,0,-87,-233,0,-75,-227,0,-76,-215,0,-66,-198,0,-48,-175,0,-39,-130,0,6,-44,0,-61,-170,0,39,2,0,-72,-199,0,-58,-186,0,-60,-203,0,-74,-215,0,-73,-232,0,-70,-223,0,-62,-210,0,-57,-195,0,-41,-170,0,-37,-124,0,13,-37,0,-55,-161,0,-30,-141,0,53,25,0,-47,-164,0,-54,-183,0,-68,-199,0,-59,-211,0,-75,-221,0,-71,-207,0,-59,-190,0,-53,-167,0,-28,-118,0,14,-28,0,-40,-150,0,-32,-124,0,1,-102,0,78,59,0,-44,-156,0,-54,-168,0,-53,-184,0,-53,-194,0,-55,-198,0,-51,-179,0,-34,-155,0,-23,-100,0,25,-14,0,-65,-172,0,-37,-149,0,-29,-117,0,0,-95,0,98,96,0,-32,-150,0,-37,-167,0,-44,-174,0,-53,-182,0,-51,-180,0,-34,-149,0,4,-91,0,28,-22,0,-60,-182,0,-38,-162,0,-44,-140,0,-27,-106,0,10,-80,0,66,116,100,-32,-143,0,-42,-155,0,-44,-161,0,-44,-162,0,-41,-150,0,2,-87,0,26,-17,0,-43,-174,0,-40,-174,0,-34,-154,0,-18,-122,0,1,-102,0,15,-81,0,90,144,100,-27,-137,0,-25,-136,0,-26,-141,0,-24,-123,0,17,-77,0,44,4,0,-48,-168,0,-23,-166,0,-41,-163,0,-23,-132,0,-17,-113,0,3,-95,0,29,-84,0,121,186,100,2,-119,0,-1,-116,0,10,-93,0,26,-44,0,58,58,51,-44,-158,0,-32,-154,0,-33,-148,0,-26,-137,0,-18,-123,0,10,-96,0,28,-80,0,33,-60,0,149,258,100,18,-69,0,31,-43,0,47,0,0,51,110,100,-30,-142,0,-36,-139,0,-29,-134,0,3,-116,0,6,-122,0,16,-96,0,32,-78,0,28,-62,0,51,-17,0,182,330,100,40,-17,0,61,32,0,59,139,100,-24,-113,0,7,-108,0,-31,-104,0,12,-93,0,10,-87,0,8,-87,0,31,-68,0,44,-41,0,65,9,0,63,38,0,218,421,100,81,78,0,76,187,100,10,-67,0,27,-62,0,14,-57,0,26,-47,0,35,-38,0,22,-31,0,43,-25,0,63,2,0,64,64,40,85,93,100,104,128,100,258,539,100,105,262,100,23,23,59,43,18,0,44,27,0,55,55,29,54,28,0,58,39,0,78,68,0,68,96,100,69,148,100,66,178,100,107,226,100,133,297,100,320,699,100],"BTNBB":[106,48,0,8,-148,0,12,-139,0,15,-130,0,3,-148,0,-3,-159,0,1,-156,0,4,-151,0,5,-140,0,11,-125,0,15,-105,0,29,-68,0,79,16,0,25,-102,0,108,62,0,10,-127,0,18,-115,0,9,-131,0,7,-141,0,2,-156,0,6,-148,0,7,-136,0,12,-122,0,20,-101,0,34,-62,0,82,22,0,30,-93,0,38,-76,0,114,85,0,26,-94,0,12,-112,0,4,-125,0,5,-138,0,6,-144,0,2,-133,0,11,-117,0,16,-97,0,33,-57,0,87,32,0,36,-83,0,58,-58,0,67,-38,0,127,125,0,29,-87,0,23,-98,0,20,-112,0,18,-120,0,11,-124,0,17,-107,0,24,-86,0,52,-39,0,95,45,0,19,-102,0,32,-82,0,60,-51,0,67,-32,0,138,147,100,27,-82,0,20,-97,0,23,-102,0,11,-110,0,12,-107,0,23,-81,0,52,-31,0,89,38,0,18,-111,0,24,-95,0,36,-72,0,66,-40,0,84,-17,0,145,165,100,40,-74,0,33,-84,0,21,-91,0,19,-90,0,21,-80,0,52,-26,0,96,50,0,27,-104,0,26,-105,0,31,-87,0,58,-56,0,67,-37,0,80,-18,0,156,190,100,51,-67,0,45,-68,0,33,-72,0,44,-55,0,60,-18,0,111,65,0,32,-98,0,27,-98,0,32,-93,0,55,-64,0,61,-46,0,69,-29,0,72,-20,0,169,227,100,45,-51,0,49,-47,0,57,-31,0,78,7,0,126,90,0,30,-90,0,31,-87,0,32,-81,0,48,-69,0,42,-57,0,65,-32,0,73,-19,0,83,3,0,190,294,100,74,-6,0,75,9,0,97,55,0,147,164,100,36,-75,0,37,-72,0,37,-67,0,56,-50,0,42,-56,0,62,-32,0,73,-16,0,78,3,0,103,41,0,208,357,100,84,35,0,106,80,0,157,195,100,55,-48,0,56,-45,0,58,-38,0,64,-29,0,64,-23,0,61,-23,0,71,-6,0,82,15,0,105,56,0,117,82,0,232,432,100,119,119,70,169,231,100,69,-11,0,70,-7,0,72,-1,0,77,9,0,78,17,0,84,25,0,87,29,0,100,50,0,122,97,0,131,134,100,146,164,100,263,526,100,191,290,100,110,66,0,114,72,0,120,82,0,129,95,0,113,81,0,120,92,0,131,121,0,142,144,100,161,201,100,171,230,100,182,263,100,205,319,100,306,665,100],"SBBB":[115,87,0,15,-96,0,19,-89,0,22,-83,0,8,-97,0,2,-108,0,9,-95,0,15,-84,0,19,-68,0,30,-50,0,40,-33,0,60,-1,0,105,76,0,32,-55,0,118,116,0,16,-77,0,26,-68,0,15,-80,0,14,-88,0,13,-92,0,18,-79,0,23,-62,0,31,-45,0,47,-25,0,68,7,0,109,81,0,37,-48,0,46,-32,0,123,134,100,32,-51,0,17,-65,0,8,-77,0,13,-77,0,18,-76,0,15,-60,0,29,-41,0,41,-22,0,66,11,0,114,89,0,43,-41,0,67,-17,0,76,0,0,135,158,100,35,-44,0,30,-52,0,30,-55,0,31,-55,0,27,-51,0,36,-31,0,52,-10,0,89,30,0,122,102,0,24,-57,0,39,-37,0,69,-10,0,76,5,0,147,182,100,33,-37,0,29,-42,0,36,-39,0,25,-38,0,32,-30,0,52,-5,0,90,36,0,115,115,48,23,-64,0,31,-48,0,43,-28,0,75,-1,0,93,21,0,155,205,100,51,-20,0,46,-22,0,37,-21,0,41,-14,0,52,-3,0,92,40,0,122,130,100,37,-49,0,37,-48,0,41,-32,0,70,-6,0,79,12,0,91,29,0,167,241,100,70,3,0,68,12,0,61,12,0,84,30,0,101,51,0,131,150,100,44,-38,0,40,-36,0,45,-31,0,70,-6,0,76,10,0,84,25,0,90,41,0,179,284,100,69,30,0,80,37,0,96,55,0,116,82,0,141,173,100,45,-24,0,48,-19,0,48,-14,0,66,-2,0,59,8,0,83,30,0,94,52,0,106,73,0,193,336,100,104,74,0,109,88,0,129,126,0,154,207,100,55,-6,0,57,-1,0,56,3,0,78,19,0,63,15,0,86,37,0,101,59,0,107,77,0,129,116,0,207,384,100,114,99,0,135,138,100,161,229,100,82,19,0,84,23,0,86,29,0,93,39,0,94,45,0,94,46,0,108,70,0,118,95,0,135,139,100,144,152,100,226,443,100,144,157,100,169,263,100,100,49,0,103,54,0,105,60,0,111,71,0,113,77,0,121,85,0,125,95,0,134,131,0,150,165,100,155,176,100,167,195,100,249,503,100,183,302,100,133,128,0,138,135,0,143,143,77,151,156,100,136,147,100,143,162,100,149,182,100,155,205,100,167,235,100,172,256,100,180,288,100,195,329,100,270,574,100]},"20-1":{"HJCO":[-26,-69,0,-200,-315,0,-195,-303,0,-192,-297,0,-202,-321,0,-211,-339,0,-217,-332,0,-198,-326,0,-202,-316,0,-184,-293,0,-158,-263,0,-144,-217,0,-113,-113,0,-166,-250,0,2,-49,0,-184,-281,0,-169,-270,0,-170,-290,0,-194,-309,0,-197,-325,0,-191,-317,0,-183,-304,0,-172,-284,0,-149,-252,0,-141,-206,0,-100,-102,0,-157,-237,0,-120,-208,0,15,-17,0,-152,-241,0,-159,-264,0,-183,-287,0,-176,-298,0,-198,-313,0,-191,-300,0,-175,-277,0,-163,-249,0,-127,-198,0,-103,-93,0,-139,-228,0,-129,-193,0,-104,-164,0,43,21,0,-150,-236,0,-164,-255,0,-168,-270,0,-171,-286,0,-174,-294,0,-168,-270,0,-143,-239,0,-126,-183,0,-40,-77,0,-173,-257,0,-130,-222,0,-124,-184,0,-106,-162,0,71,60,0,-130,-229,0,-140,-247,0,-154,-260,0,-166,-273,0,-165,-271,0,-137,-232,0,-114,-173,0,-35,-89,0,-169,-270,0,-135,-240,0,-145,-214,0,-126,-178,0,-91,-145,0,70,86,100,-137,-221,0,-150,-239,0,-154,-250,0,-153,-249,0,-144,-235,0,-116,-168,0,-46,-77,0,-147,-255,0,-143,-252,0,-134,-227,0,-117,-193,0,-109,-168,0,-89,-144,0,103,122,100,-134,-214,0,-131,-215,0,-129,-219,0,-127,-200,0,-99,-156,0,-10,-54,0,-154,-252,0,-121,-243,0,-146,-240,0,-129,-209,0,-114,-184,0,-107,-164,0,1,-145,0,170,170,59,-113,-195,0,-115,-190,0,-105,-175,0,-27,-129,0,12,-20,0,-149,-242,0,-132,-232,0,-135,-225,0,-132,-217,0,-114,-198,0,-97,-167,0,-10,-143,0,4,-121,0,241,257,100,-88,-137,0,-13,-124,0,8,-59,0,13,65,100,-130,-220,0,-137,-214,0,-129,-206,0,-109,-190,0,-103,-194,0,-89,-166,0,3,-139,0,-9,-122,0,29,-65,0,329,357,100,5,-87,0,30,-17,0,26,104,100,-121,-186,0,-98,-175,0,-132,-172,0,-97,-161,0,-97,-155,0,-98,-158,0,-6,-130,0,16,-104,0,44,-45,0,39,-13,0,293,478,100,58,22,0,57,167,100,-98,-139,0,-15,-128,0,-93,-124,0,-19,-115,0,2,-107,0,-27,-100,0,10,-89,0,36,-54,0,37,8,0,71,47,0,100,100,79,371,643,100,112,283,100,-34,-46,0,6,-29,0,4,-20,0,18,14,0,18,-20,0,22,-7,0,49,18,0,57,57,41,46,119,100,44,153,100,113,219,100,163,330,100,487,864,100],"HJBTN":[-3,-50,0,-171,-298,0,-166,-286,0,-161,-281,0,-172,-304,0,-180,-322,0,-184,-314,0,-166,-308,0,-169,-298,0,-153,-276,0,-127,-247,0,-113,-201,0,-43,-92,0,-139,-234,0,12,-29,0,-155,-265,0,-139,-255,0,-140,-274,0,-163,-292,0,-163,-308,0,-159,-299,0,-149,-286,0,-141,-267,0,-118,-236,0,-110,-190,0,-30,-82,0,-130,-222,0,-94,-193,0,27,-1,0,-123,-226,0,-131,-249,0,-152,-270,0,-143,-281,0,-166,-295,0,-159,-282,0,-143,-260,0,-132,-232,0,-96,-182,0,-33,-73,0,-113,-213,0,-102,-178,0,-44,-150,0,56,41,0,-121,-221,0,-134,-239,0,-136,-254,0,-139,-268,0,-140,-276,0,-136,-253,0,-111,-223,0,-71,-167,0,-19,-59,0,-146,-241,0,-104,-207,0,-98,-169,0,-46,-147,0,82,82,26,-102,-214,0,-110,-231,0,-123,-243,0,-134,-256,0,-134,-254,0,-106,-216,0,-45,-157,0,-13,-73,0,-140,-254,0,-107,-225,0,-117,-198,0,-98,-163,0,-26,-129,0,37,104,100,-106,-204,0,-119,-221,0,-122,-232,0,-122,-232,0,-113,-219,0,-46,-152,0,-22,-60,0,-117,-239,0,-113,-236,0,-104,-211,0,-65,-178,0,-45,-152,0,-17,-129,0,67,141,100,-102,-196,0,-98,-197,0,-98,-202,0,-95,-183,0,-20,-139,0,11,-30,0,-125,-235,0,-92,-227,0,-116,-223,0,-98,-192,0,-56,-168,0,-41,-148,0,11,-129,0,187,190,100,-59,-177,0,-55,-173,0,-30,-156,0,-9,-109,0,27,7,0,-120,-226,0,-103,-215,0,-105,-208,0,-101,-201,0,-85,-182,0,-29,-151,0,8,-127,0,12,-104,0,150,277,100,-14,-120,0,4,-102,0,20,-42,0,16,92,100,-102,-205,0,-109,-199,0,-100,-190,0,-47,-174,0,-52,-179,0,-20,-150,0,13,-124,0,7,-105,0,37,-51,0,199,371,100,17,-71,0,41,-2,0,28,131,100,-93,-170,0,-31,-160,0,-103,-155,0,-26,-145,0,-27,-139,0,-29,-142,0,10,-114,0,26,-89,0,52,-32,0,49,1,0,259,483,100,68,41,0,52,189,100,-28,-124,0,4,-113,0,-20,-109,0,1,-100,0,11,-91,0,-8,-84,0,21,-75,0,45,-41,0,46,24,0,79,65,0,104,115,100,326,633,100,95,293,100,-16,-27,0,18,-11,0,17,-3,0,31,31,41,30,-4,0,35,12,0,60,45,0,21,81,100,43,144,100,41,179,100,98,239,100,137,337,100,422,839,100],"HJSB":[54,5,0,-60,-227,0,-55,-216,0,-49,-211,0,-59,-231,0,-65,-247,0,-66,-240,0,-52,-235,0,-54,-225,0,-42,-206,0,-19,-177,0,5,-133,0,31,-30,0,-36,-169,0,67,26,0,-46,-196,0,-32,-187,0,-35,-205,0,-51,-220,0,-50,-235,0,-46,-227,0,-37,-216,0,-32,-198,0,1,-167,0,8,-123,0,39,-20,0,-29,-158,0,13,-133,0,82,52,0,-18,-160,0,-26,-181,0,-43,-199,0,-32,-210,0,-51,-223,0,-47,-211,0,-32,-190,0,-23,-162,0,19,-115,0,39,-11,0,-10,-150,0,7,-118,0,27,-92,0,110,86,0,-15,-156,0,-28,-171,0,-27,-185,0,-27,-199,0,-30,-206,0,-26,-185,0,8,-154,0,20,-101,0,51,1,0,-40,-174,0,4,-145,0,10,-108,0,25,-89,0,132,117,0,9,-149,0,4,-165,0,-14,-176,0,-27,-187,0,-25,-184,0,9,-148,0,30,-92,0,53,-11,0,-35,-186,0,3,-160,0,-13,-134,0,11,-101,0,36,-71,0,134,148,100,8,-139,0,-10,-155,0,-15,-165,0,-15,-164,0,4,-150,0,27,-86,0,51,3,0,-13,-174,0,-8,-171,0,8,-147,0,22,-117,0,27,-93,0,42,-70,0,130,181,100,13,-132,0,14,-133,0,16,-137,0,20,-116,0,44,-73,0,71,26,0,-21,-170,0,19,-164,0,-8,-159,0,16,-130,0,23,-108,0,28,-88,0,59,-72,0,163,225,100,27,-116,0,25,-111,0,37,-93,0,51,-47,0,86,59,0,-16,-161,0,7,-152,0,7,-145,0,11,-138,0,22,-121,0,35,-92,0,56,-70,0,61,-50,0,196,304,100,45,-62,0,59,-42,0,75,18,0,85,140,100,9,-142,0,3,-136,0,12,-127,0,28,-114,0,31,-118,0,42,-91,0,62,-67,0,57,-50,0,82,-3,0,233,390,100,69,-13,0,92,55,0,93,176,100,18,-107,0,36,-99,0,11,-92,0,40,-85,0,38,-78,0,35,-80,0,63,-55,0,75,-34,0,97,18,0,94,51,0,271,487,100,115,98,0,110,224,100,37,-63,0,57,-54,0,43,-48,0,54,-41,0,64,-31,0,50,-23,0,72,-17,0,93,13,0,95,76,0,123,123,7,146,162,100,315,616,100,142,312,100,49,31,0,72,44,0,72,53,0,84,69,0,83,50,0,87,66,0,110,89,0,117,124,100,104,185,100,101,220,100,145,268,100,174,351,100,383,798,100],"HJBB":[145,67,0,36,-154,0,41,-143,0,43,-138,0,31,-157,0,24,-171,0,29,-165,0,31,-162,0,32,-152,0,40,-134,0,48,-107,0,62,-64,0,115,38,0,57,-100,0,149,89,0,42,-124,0,49,-117,0,39,-134,0,37,-146,0,32,-161,0,35,-154,0,36,-144,0,43,-127,0,54,-98,0,68,-53,0,118,47,0,63,-90,0,73,-67,0,156,114,0,58,-92,0,45,-111,0,36,-126,0,37,-138,0,36,-149,0,33,-138,0,43,-119,0,51,-91,0,68,-47,0,123,56,0,67,-84,0,91,-53,0,101,-28,0,169,143,0,60,-88,0,54,-101,0,51,-115,0,47,-128,0,39,-135,0,46,-114,0,57,-85,0,84,-33,0,131,69,0,50,-104,0,65,-79,0,94,-43,0,100,-26,0,183,169,0,59,-82,0,53,-97,0,54,-107,0,41,-117,0,43,-114,0,56,-80,0,85,-24,0,125,59,0,48,-115,0,57,-93,0,71,-66,0,98,-37,0,117,-9,0,193,198,100,73,-72,0,64,-86,0,52,-96,0,51,-95,0,55,-81,0,86,-18,0,134,72,0,58,-106,0,59,-103,0,66,-80,0,90,-52,0,101,-29,0,115,-9,0,207,227,100,84,-65,0,78,-67,0,68,-71,0,80,-49,0,94,-6,0,150,92,0,62,-102,0,60,-98,0,65,-90,0,86,-64,0,94,-43,0,103,-25,0,108,-12,0,223,268,100,79,-52,0,84,-47,0,91,-28,0,111,28,0,167,121,0,60,-94,0,64,-87,0,65,-78,0,78,-72,0,75,-57,0,98,-30,0,108,-11,0,119,9,0,249,340,100,110,0,0,110,20,0,136,82,0,194,200,100,68,-77,0,71,-69,0,72,-61,0,88,-50,0,75,-54,0,96,-29,0,110,-7,0,115,9,0,141,53,0,273,417,100,122,51,0,148,117,0,209,233,100,90,-42,0,92,-35,0,96,-26,0,99,-21,0,100,-15,0,97,-17,0,110,6,0,119,25,0,142,73,0,157,106,0,302,498,100,164,163,30,223,272,100,104,0,0,107,8,0,109,16,0,112,22,0,114,30,0,120,40,0,124,49,0,136,74,0,163,133,0,175,174,0,193,212,100,337,605,100,248,342,100,148,95,0,153,105,0,159,114,0,167,127,0,152,112,0,161,126,0,173,143,0,186,170,0,212,238,100,225,273,100,238,309,100,264,376,100,388,760,100],"COBTN":[1,-53,0,-184,-324,0,-179,-312,0,-172,-302,0,-183,-327,0,-193,-346,0,-196,-339,0,-176,-323,0,-179,-314,0,-163,-294,0,-137,-266,0,-121,-212,0,-38,-93,0,-151,-257,0,14,-32,0,-168,-293,0,-149,-276,0,-151,-297,0,-176,-317,0,-176,-333,0,-170,-316,0,-159,-305,0,-151,-287,0,-128,-257,0,-119,-204,0,-35,-83,0,-142,-245,0,-105,-216,0,30,3,0,-133,-247,0,-141,-271,0,-165,-295,0,-155,-305,0,-177,-314,0,-169,-302,0,-153,-280,0,-143,-255,0,-104,-194,0,-39,-72,0,-122,-231,0,-111,-198,0,-42,-168,0,62,62,37,-129,-238,0,-143,-258,0,-145,-273,0,-147,-279,0,-147,-290,0,-143,-268,0,-118,-238,0,-55,-173,0,-17,-56,0,-157,-262,0,-114,-227,0,-84,-189,0,-42,-162,0,92,92,99,-111,-231,0,-118,-248,0,-131,-253,0,-141,-269,0,-141,-269,0,-114,-231,0,-39,-162,0,-6,-67,0,-152,-275,0,-118,-246,0,-129,-220,0,-71,-179,0,-24,-144,0,36,117,100,-115,-221,0,-129,-232,0,-129,-244,0,-130,-245,0,-121,-230,0,-40,-156,0,-20,-46,0,-128,-258,0,-123,-257,0,-115,-232,0,-54,-193,0,-42,-168,0,-17,-143,0,69,159,100,-102,-204,0,-105,-207,0,-105,-213,0,-63,-194,0,-16,-139,0,19,-13,0,-135,-247,0,-100,-238,0,-126,-238,0,-74,-200,0,-48,-176,0,-39,-156,0,13,-133,0,219,222,100,-44,-180,0,-45,-178,0,-27,-154,0,0,-98,0,19,43,100,-128,-239,0,-111,-230,0,-113,-224,0,-107,-211,0,-64,-192,0,-27,-160,0,11,-133,0,16,-105,0,154,313,100,-8,-125,0,9,-99,0,27,-35,0,16,107,100,-110,-219,0,-118,-216,0,-109,-207,0,-40,-185,0,-38,-190,0,-15,-159,0,16,-131,0,11,-108,0,42,-50,0,202,402,100,23,-69,0,48,0,0,27,148,100,-65,-186,0,-30,-177,0,-77,-175,0,-25,-157,0,-25,-150,0,-27,-150,0,12,-122,0,30,-84,0,58,-23,0,55,4,0,267,518,100,75,42,0,52,213,100,-25,-131,0,5,-122,0,-19,-118,0,5,-103,0,16,-93,0,-2,-87,0,26,-71,0,53,-26,0,53,34,0,86,77,0,118,121,100,336,665,100,96,312,100,-17,-26,0,23,-10,0,23,0,0,38,36,0,38,4,0,42,42,38,51,72,100,22,102,100,43,161,100,40,195,100,100,264,100,139,360,100,436,867,100],"COSB":[58,7,0,-62,-252,0,-57,-241,0,-50,-231,0,-59,-253,0,-66,-271,0,-67,-263,0,-52,-252,0,-53,-242,0,-41,-224,0,-19,-198,0,10,-143,0,36,-26,0,-38,-191,0,72,29,0,-48,-223,0,-33,-208,0,-36,-227,0,-53,-245,0,-51,-259,0,-47,-246,0,-36,-234,0,-31,-218,0,2,-190,0,12,-136,0,45,-16,0,-30,-180,0,12,-154,0,88,60,0,-20,-181,0,-27,-203,0,-45,-224,0,-34,-233,0,-51,-243,0,-46,-231,0,-32,-211,0,-24,-186,0,23,-127,0,46,-8,0,-14,-167,0,7,-135,0,28,-107,0,117,103,0,-16,-172,0,-28,-189,0,-27,-202,0,-27,-211,0,-28,-220,0,-24,-200,0,11,-170,0,25,-105,0,59,10,0,-41,-194,0,5,-164,0,12,-126,0,28,-101,0,139,139,93,10,-165,0,6,-181,0,-16,-187,0,-25,-200,0,-23,-200,0,11,-163,0,35,-95,0,62,-1,0,-36,-206,0,3,-181,0,-16,-155,0,13,-116,0,38,-83,0,107,166,100,9,-155,0,-3,-167,0,-15,-177,0,1,-178,0,7,-163,0,33,-89,0,60,21,0,-17,-191,0,0,-191,0,8,-167,0,24,-130,0,29,-105,0,43,-82,0,134,205,100,15,-141,0,18,-142,0,20,-149,0,22,-128,0,51,-72,0,81,52,0,-22,-183,0,20,-177,0,0,-174,0,18,-138,0,26,-115,0,30,-97,0,62,-78,0,168,257,100,32,-121,0,29,-118,0,42,-93,0,60,-35,0,95,103,100,-17,-175,0,10,-167,0,9,-161,0,15,-147,0,26,-130,0,39,-100,0,61,-76,0,66,-51,0,200,334,100,51,-66,0,66,-38,0,84,24,0,90,161,100,12,-157,0,5,-153,0,14,-145,0,32,-124,0,35,-129,0,46,-100,0,66,-74,0,62,-54,0,88,-3,0,235,411,100,76,-12,0,100,56,0,97,197,100,18,-124,0,38,-116,0,12,-111,0,42,-96,0,41,-89,0,39,-89,0,66,-63,0,80,-31,0,104,27,0,102,55,0,276,510,100,123,97,0,116,251,100,41,-69,0,61,-62,0,47,-56,0,60,-42,0,70,-32,0,56,-25,0,80,-13,0,102,28,0,104,85,0,131,121,0,149,166,100,320,637,100,148,333,100,56,36,0,79,49,0,80,61,0,93,80,0,92,62,0,96,96,84,116,125,100,92,153,100,110,209,100,105,240,100,151,296,100,179,374,100,387,815,100],"COBB":[152,78,0,39,-167,0,43,-156,0,47,-147,0,34,-167,0,27,-183,0,32,-175,0,36,-166,0,38,-156,0,46,-139,0,52,-114,0,71,-59,0,127,54,0,60,-112,0,157,97,0,44,-140,0,52,-127,0,42,-146,0,39,-160,0,34,-174,0,39,-161,0,41,-150,0,47,-134,0,57,-108,0,76,-52,0,131,61,0,65,-101,0,74,-81,0,165,127,0,61,-103,0,47,-123,0,38,-141,0,39,-151,0,39,-157,0,37,-146,0,47,-128,0,54,-102,0,76,-46,0,137,72,0,71,-90,0,94,-61,0,104,-37,0,179,161,0,65,-94,0,58,-109,0,55,-122,0,52,-130,0,45,-137,0,53,-117,0,63,-90,0,95,-24,0,145,87,0,54,-113,0,68,-88,0,97,-52,0,105,-30,0,193,193,73,64,-90,0,57,-104,0,60,-108,0,47,-118,0,49,-117,0,63,-83,0,97,-15,0,139,77,0,52,-125,0,59,-105,0,73,-78,0,102,-42,0,122,-13,0,202,218,100,77,-79,0,70,-89,0,59,-97,0,58,-97,0,62,-81,0,98,-8,0,150,97,0,61,-114,0,61,-114,0,68,-91,0,95,-57,0,106,-33,0,119,-13,0,217,255,100,89,-64,0,85,-66,0,74,-71,0,87,-49,0,107,8,0,165,126,0,67,-104,0,64,-103,0,68,-97,0,92,-64,0,100,-42,0,109,-25,0,114,-10,0,233,302,100,87,-46,0,91,-42,0,102,-15,0,127,52,0,181,159,0,66,-96,0,69,-91,0,69,-84,0,85,-71,0,81,-56,0,104,-28,0,115,-8,0,127,16,0,257,371,100,118,7,0,123,37,0,149,102,0,205,226,100,73,-79,0,75,-75,0,76,-68,0,94,-50,0,81,-56,0,103,-28,0,116,-6,0,122,16,0,149,62,0,278,436,100,133,63,0,160,132,0,217,258,100,94,-46,0,96,-42,0,99,-33,0,106,-22,0,106,-15,0,105,-14,0,117,8,0,129,39,0,154,91,0,168,121,0,306,515,100,174,174,9,232,300,100,113,7,0,115,12,0,117,19,0,124,31,0,125,41,0,132,51,0,137,63,0,151,99,0,176,154,0,186,189,100,203,224,100,341,619,100,254,364,100,161,111,0,165,118,0,171,130,0,181,146,0,166,131,0,176,151,0,188,182,0,200,214,100,222,268,100,233,298,100,246,336,100,270,397,100,390,767,100],"BTNSB":[63,9,0,-70,-268,0,-65,-257,0,-57,-249,0,-68,-273,0,-76,-290,0,-76,-279,0,-59,-263,0,-60,-251,0,-47,-230,0,-21,-188,0,13,-133,0,46,-10,0,-45,-204,0,78,40,0,-56,-234,0,-40,-221,0,-43,-241,0,-60,-258,0,-58,-270,0,-52,-252,0,-41,-238,0,-35,-219,0,5,-175,0,16,-121,0,55,-3,0,-37,-193,0,13,-161,0,94,74,0,-27,-193,0,-34,-217,0,-52,-237,0,-41,-243,0,-58,-250,0,-52,-236,0,-37,-213,0,-26,-173,0,28,-113,0,57,8,0,-21,-182,0,7,-146,0,28,-117,0,124,124,17,-23,-188,0,-36,-204,0,-34,-215,0,-32,-221,0,-33,-227,0,-28,-203,0,14,-158,0,30,-92,0,70,29,0,-50,-212,0,3,-175,0,11,-138,0,27,-114,0,157,158,100,9,-180,0,4,-192,0,-21,-195,0,-30,-206,0,-28,-201,0,16,-150,0,42,-77,0,75,24,0,-45,-222,0,2,-190,0,-23,-166,0,12,-129,0,37,-96,0,105,188,100,8,-163,0,-18,-172,0,-13,-180,0,1,-176,0,9,-148,0,42,-65,0,71,44,0,-23,-203,0,-19,-199,0,8,-174,0,24,-139,0,28,-115,0,44,-88,0,135,237,100,16,-142,0,20,-144,0,22,-141,0,29,-103,0,62,-44,0,92,93,100,-27,-192,0,21,-179,0,-2,-178,0,18,-145,0,26,-121,0,31,-99,0,65,-75,0,174,303,100,35,-114,0,35,-97,0,52,-60,0,73,2,0,62,124,100,-22,-180,0,12,-168,0,11,-162,0,16,-152,0,28,-134,0,41,-101,0,64,-74,0,72,-42,0,206,381,100,60,-42,0,76,-11,0,96,57,0,91,179,100,12,-159,0,7,-152,0,16,-144,0,33,-124,0,37,-128,0,49,-95,0,71,-63,0,70,-32,0,98,28,0,245,461,100,87,13,0,113,90,0,99,220,100,22,-112,0,43,-100,0,16,-98,0,48,-82,0,47,-75,0,44,-73,0,75,-36,0,92,4,0,115,59,0,113,84,0,286,562,100,137,134,0,116,277,100,48,-57,0,68,-45,0,53,-41,0,67,-26,0,79,-11,0,65,0,0,92,24,0,115,70,0,70,130,100,99,159,100,123,195,100,332,688,100,149,359,100,66,68,100,91,72,0,91,93,100,85,113,100,104,101,0,62,121,100,85,151,100,95,179,100,110,228,100,107,262,100,153,323,100,182,404,100,394,842,100],"BTNBB":[161,87,0,43,-182,0,47,-172,0,50,-165,0,37,-187,0,30,-201,0,36,-192,0,41,-179,0,45,-164,0,54,-143,0,67,-103,0,87,-46,0,145,80,0,64,-124,0,166,112,0,49,-151,0,57,-141,0,46,-161,0,44,-172,0,39,-186,0,46,-168,0,49,-154,0,57,-135,0,74,-92,0,94,-34,0,149,89,0,69,-114,0,80,-88,0,173,143,0,66,-115,0,51,-138,0,43,-153,0,43,-163,0,46,-165,0,44,-150,0,56,-128,0,70,-88,0,93,-28,0,154,98,0,75,-106,0,99,-70,0,109,-46,0,187,178,0,67,-110,0,62,-124,0,59,-136,0,57,-140,0,52,-144,0,61,-120,0,78,-76,0,114,-6,0,164,116,0,57,-130,0,73,-100,0,101,-62,0,109,-42,0,202,217,100,67,-104,0,60,-117,0,65,-116,0,55,-124,0,59,-118,0,79,-67,0,117,8,0,159,113,0,55,-140,0,65,-115,0,78,-87,0,106,-52,0,126,-23,0,213,249,100,82,-87,0,77,-92,0,66,-99,0,69,-93,0,79,-63,0,121,23,0,168,136,0,65,-127,0,67,-123,0,73,-100,0,99,-67,0,110,-43,0,125,-18,0,229,289,100,97,-66,0,92,-67,0,86,-62,0,108,-20,0,132,46,0,182,166,0,73,-113,0,71,-107,0,75,-101,0,98,-70,0,106,-47,0,116,-25,0,121,-10,0,247,343,100,97,-38,0,109,-17,0,125,22,0,153,89,0,197,212,100,73,-101,0,77,-91,0,78,-85,0,92,-75,0,89,-59,0,113,-27,0,123,-7,0,137,27,0,269,410,100,137,35,0,143,68,0,171,138,0,217,256,100,82,-81,0,86,-72,0,86,-66,0,104,-49,0,92,-54,0,114,-21,0,129,6,0,140,41,0,167,91,0,289,471,100,152,90,0,181,164,0,228,285,100,110,-32,0,113,-23,0,116,-15,0,121,-6,0,123,3,0,122,6,0,137,37,0,152,76,0,174,124,0,186,149,0,316,548,100,194,199,100,239,326,100,130,24,0,133,32,0,135,39,0,141,51,0,145,65,0,154,82,0,161,101,0,175,141,0,197,198,100,206,222,100,221,250,100,350,649,100,260,388,100,178,138,0,183,148,0,188,158,0,198,176,0,185,167,0,193,197,100,204,224,100,215,251,100,233,297,100,243,324,100,254,361,100,276,422,100,390,774,100],"SBBB":[172,139,0,52,-96,0,57,-87,0,60,-80,0,46,-96,0,40,-102,0,51,-80,0,62,-57,0,72,-37,0,94,-10,0,110,24,0,130,75,0,173,161,0,73,-46,0,179,178,0,57,-71,0,67,-60,0,56,-73,0,56,-77,0,56,-74,0,68,-48,0,78,-28,0,97,-2,0,118,34,0,138,86,0,177,172,0,79,-37,0,90,-16,0,188,203,100,76,-39,0,60,-55,0,52,-62,0,59,-56,0,68,-44,0,71,-25,0,96,5,0,114,38,0,137,92,0,183,187,100,85,-30,0,111,1,0,121,21,0,203,234,100,79,-29,0,75,-34,0,78,-29,0,83,-19,0,85,-14,0,105,16,0,126,53,0,161,116,0,192,202,100,65,-47,0,83,-21,0,114,11,0,122,29,0,219,272,100,81,-13,0,80,-9,0,92,5,0,87,7,0,103,22,0,127,65,0,163,131,0,186,202,100,66,-50,0,76,-28,0,91,-4,0,122,26,0,142,54,0,231,314,100,106,23,0,106,31,0,103,34,0,115,49,0,128,77,0,165,148,0,193,224,100,82,-26,0,84,-22,0,91,-3,0,119,28,0,131,52,0,147,78,0,246,362,100,131,64,0,136,72,0,136,81,0,159,117,0,174,174,69,202,245,100,95,-2,0,93,2,0,98,9,0,124,38,0,133,61,0,144,84,0,152,107,0,261,409,100,139,95,0,156,114,0,172,146,0,189,204,100,211,263,100,101,15,0,106,23,0,107,30,0,126,43,0,123,60,0,149,91,0,162,121,0,175,150,0,279,464,100,179,150,0,186,183,0,204,234,100,226,299,100,120,41,0,124,49,0,125,55,0,147,73,0,135,73,0,159,107,0,174,138,0,182,165,0,203,204,100,296,512,100,192,199,100,210,250,100,233,324,100,151,81,0,155,88,0,158,97,0,166,110,0,169,123,0,169,134,0,183,166,0,194,198,100,211,228,100,220,245,100,316,564,100,218,272,100,239,354,100,170,132,0,173,140,0,176,149,0,183,164,0,186,185,0,194,204,100,198,218,100,208,244,100,224,274,100,230,289,100,240,310,100,336,623,100,251,394,100,201,215,100,206,224,100,212,234,100,220,249,100,208,244,100,214,264,100,221,282,100,226,297,100,240,331,100,245,354,100,251,383,100,264,422,100,356,689,100]},"40-0":{"HJCO":[-87,-93,0,-203,-322,0,-197,-310,0,-192,-299,0,-202,-327,0,-211,-346,0,-215,-344,0,-200,-337,0,-204,-337,0,-191,-316,0,-167,-299,0,-152,-266,0,-122,-147,0,-169,-261,0,-76,-73,0,-186,-294,0,-171,-274,0,-174,-297,0,-194,-311,0,-198,-333,0,-193,-324,0,-187,-322,0,-181,-305,0,-158,-282,0,-148,-250,0,-111,-135,0,-161,-248,0,-129,-215,0,-18,-56,0,-155,-247,0,-163,-276,0,-184,-301,0,-179,-313,0,-199,-323,0,-194,-326,0,-182,-302,0,-169,-285,0,-136,-245,0,-111,-123,0,-145,-231,0,-133,-182,0,-111,-153,0,8,1,0,-150,-237,0,-164,-255,0,-169,-274,0,-173,-288,0,-178,-308,0,-174,-287,0,-150,-266,0,-133,-213,0,-99,-105,0,-174,-270,0,-137,-228,0,-128,-173,0,-110,-147,0,30,27,0,-134,-234,0,-145,-260,0,-157,-266,0,-170,-295,0,-171,-294,0,-144,-264,0,-123,-209,0,-99,-126,0,-172,-279,0,-141,-248,0,-147,-219,0,-126,-160,0,-97,-119,0,34,44,100,-138,-220,0,-152,-242,0,-157,-269,0,-159,-272,0,-150,-270,0,-125,-210,0,-103,-114,0,-153,-264,0,-150,-259,0,-140,-237,0,-122,-183,0,-113,-157,0,-94,-127,0,61,66,100,-137,-211,0,-137,-227,0,-140,-243,0,-135,-229,0,-114,-207,0,-43,-107,0,-159,-258,0,-131,-252,0,-151,-246,0,-132,-196,0,-118,-174,0,-111,-153,0,-81,-142,0,97,103,100,-122,-215,0,-126,-205,0,-117,-200,0,-105,-173,0,-28,-83,0,-156,-261,0,-141,-248,0,-143,-244,0,-138,-218,0,-122,-212,0,-105,-167,0,-85,-149,0,-78,-124,0,147,165,100,-103,-159,0,-94,-168,0,-31,-139,0,4,-5,0,-142,-241,0,-147,-232,0,-140,-227,0,-120,-191,0,-116,-211,0,-102,-170,0,-83,-146,0,-85,-128,0,-5,-83,0,226,237,100,-31,-155,0,-11,-96,0,13,42,100,-131,-204,0,-111,-192,0,-138,-188,0,-107,-170,0,-107,-168,0,-109,-174,0,-86,-153,0,-17,-127,0,6,-92,0,-1,-70,0,315,334,100,14,-8,0,34,89,100,-109,-170,0,-89,-158,0,-103,-154,0,-89,-140,0,-79,-135,0,-93,-130,0,-27,-136,0,-4,-111,0,-6,-63,0,25,-8,0,50,50,28,470,487,100,68,194,100,-92,-67,0,-30,-53,0,-31,-41,0,-18,-14,0,-20,-56,0,-17,-44,0,4,-32,0,11,-9,0,27,46,100,22,83,100,51,135,100,113,244,100,454,824,100],"HJBTN":[-82,-84,0,-191,-316,0,-186,-304,0,-180,-293,0,-190,-321,0,-197,-340,0,-201,-337,0,-186,-330,0,-190,-330,0,-177,-307,0,-153,-291,0,-142,-260,0,-113,-139,0,-160,-256,0,-70,-64,0,-175,-289,0,-161,-269,0,-163,-291,0,-181,-305,0,-185,-326,0,-180,-318,0,-174,-316,0,-167,-297,0,-145,-275,0,-139,-244,0,-102,-128,0,-153,-243,0,-122,-211,0,-6,-42,0,-146,-242,0,-153,-271,0,-171,-295,0,-167,-307,0,-185,-316,0,-180,-320,0,-168,-294,0,-155,-277,0,-127,-240,0,-103,-115,0,-138,-226,0,-126,-176,0,-105,-147,0,18,6,0,-141,-232,0,-154,-249,0,-157,-267,0,-160,-281,0,-165,-301,0,-160,-279,0,-137,-258,0,-124,-206,0,-91,-97,0,-164,-264,0,-130,-223,0,-122,-167,0,-105,-141,0,39,39,23,-126,-229,0,-136,-254,0,-146,-259,0,-158,-289,0,-158,-285,0,-132,-256,0,-115,-202,0,-91,-117,0,-161,-273,0,-133,-243,0,-138,-213,0,-119,-153,0,-92,-112,0,39,57,100,-130,-213,0,-141,-234,0,-145,-262,0,-146,-263,0,-137,-261,0,-117,-203,0,-93,-103,0,-144,-258,0,-141,-253,0,-132,-231,0,-114,-176,0,-107,-150,0,-89,-120,0,63,80,100,-128,-202,0,-128,-219,0,-128,-234,0,-124,-220,0,-105,-199,0,-30,-94,0,-150,-251,0,-123,-246,0,-141,-240,0,-124,-189,0,-112,-167,0,-105,-145,0,-77,-135,0,96,116,100,-113,-208,0,-116,-196,0,-106,-191,0,-97,-165,0,-16,-70,0,-147,-255,0,-132,-242,0,-133,-238,0,-129,-211,0,-114,-206,0,-99,-160,0,-80,-142,0,-74,-117,0,146,179,100,-93,-149,0,-84,-159,0,-21,-130,0,15,11,0,-132,-234,0,-136,-224,0,-129,-219,0,-110,-183,0,-107,-204,0,-94,-161,0,-76,-137,0,-78,-118,0,2,-73,0,225,251,100,-74,-136,0,-1,-85,0,19,58,100,-121,-195,0,-103,-184,0,-127,-178,0,-98,-162,0,-98,-159,0,-99,-165,0,-78,-144,0,-10,-118,0,11,-84,0,7,-59,0,333,348,100,22,-4,0,26,103,100,-103,-164,0,-84,-153,0,-97,-147,0,-84,-133,0,-75,-129,0,-88,-123,0,-18,-129,0,3,-104,0,2,-56,0,31,-11,0,54,56,100,415,499,100,107,203,100,-86,-59,0,-19,-46,0,-19,-30,0,-7,-6,0,-11,-48,0,-8,-32,0,13,-21,0,21,-2,0,32,58,100,18,98,100,75,149,100,168,253,100,540,809,100],"HJSB":[17,-46,0,-74,-255,0,-70,-244,0,-65,-234,0,-73,-257,0,-78,-273,0,-82,-270,0,-68,-264,0,-72,-264,0,-62,-249,0,-44,-232,0,-41,-205,0,-25,-94,0,-53,-203,0,28,-26,0,-64,-230,0,-50,-213,0,-52,-232,0,-66,-242,0,-67,-261,0,-63,-253,0,-57,-252,0,-53,-239,0,-36,-218,0,-37,-191,0,2,-84,0,-47,-191,0,-21,-164,0,41,-8,0,-40,-189,0,-46,-214,0,-62,-233,0,-53,-244,0,-68,-250,0,-67,-254,0,-55,-236,0,-48,-219,0,-27,-187,0,3,-71,0,-34,-177,0,-23,-131,0,-3,-106,0,64,25,0,-36,-179,0,-46,-193,0,-47,-209,0,-47,-220,0,-51,-238,0,-47,-222,0,-29,-202,0,-20,-156,0,11,-55,0,-58,-208,0,-29,-173,0,-19,-122,0,-3,-99,0,82,56,0,-24,-176,0,-31,-198,0,-37,-201,0,-48,-227,0,-47,-227,0,-28,-200,0,-12,-153,0,13,-72,0,-52,-216,0,-29,-190,0,-35,-162,0,-17,-108,0,8,-70,0,86,86,20,-25,-161,0,-34,-178,0,-38,-203,0,-39,-207,0,-36,-204,0,-19,-153,0,10,-58,0,-37,-204,0,-34,-199,0,-27,-179,0,-9,-129,0,-3,-105,0,12,-77,0,109,109,80,-20,-150,0,-20,-166,0,-22,-183,0,-19,-167,0,3,-149,0,22,-48,0,-41,-196,0,-16,-193,0,-33,-185,0,-15,-139,0,-6,-120,0,-1,-100,0,24,-92,0,133,143,100,-8,-155,0,-10,-148,0,3,-140,0,9,-117,0,35,-24,0,-39,-200,0,-26,-189,0,-28,-184,0,-20,-160,0,-11,-156,0,5,-114,0,21,-98,0,26,-73,0,182,197,100,12,-104,0,19,-111,0,27,-86,0,61,25,0,-26,-186,0,-31,-176,0,-25,-171,0,-4,-139,0,-1,-157,0,10,-119,0,25,-97,0,22,-79,0,44,-36,0,242,258,100,26,-96,0,43,-50,0,70,80,100,-16,-149,0,3,-139,0,-23,-132,0,7,-118,0,6,-115,0,4,-120,0,24,-101,0,36,-77,0,52,-48,0,48,-32,0,212,343,100,63,-8,0,87,127,100,1,-122,0,18,-112,0,6,-106,0,17,-93,0,24,-89,0,12,-82,0,28,-82,0,45,-65,0,45,-18,0,70,17,0,90,90,55,257,464,100,99,208,100,10,-21,0,28,-10,0,29,3,0,39,21,0,36,-11,0,38,3,0,56,15,0,64,32,0,78,81,100,71,112,100,132,159,100,128,253,100,327,740,100],"HJBB":[87,0,0,-22,-201,0,-17,-190,0,-14,-180,0,-33,-203,0,-41,-216,0,-35,-213,0,-31,-209,0,-34,-209,0,-25,-194,0,-24,-179,0,-23,-155,0,31,-47,0,-5,-153,0,85,19,0,-25,-178,0,-13,-161,0,-26,-180,0,-26,-187,0,-30,-205,0,-26,-198,0,-29,-197,0,-24,-185,0,-15,-165,0,-13,-141,0,34,-38,0,0,-141,0,11,-116,0,86,41,0,-6,-139,0,-28,-163,0,-40,-180,0,-34,-190,0,-28,-195,0,-42,-200,0,-29,-182,0,-26,-166,0,-19,-138,0,42,-25,0,10,-128,0,49,-82,0,59,-59,0,100,79,0,-4,-129,0,-11,-141,0,-12,-156,0,-13,-166,0,-26,-184,0,-21,-169,0,-13,-149,0,15,-107,0,52,-10,0,-20,-157,0,1,-125,0,50,-74,0,57,-52,0,114,106,0,-11,-126,0,-21,-147,0,-10,-149,0,-34,-174,0,-30,-173,0,-19,-149,0,11,-104,0,36,-26,0,-19,-164,0,-11,-141,0,6,-112,0,57,-59,0,89,-23,0,117,126,100,12,-110,0,1,-126,0,-22,-151,0,-23,-155,0,-24,-152,0,6,-104,0,41,-12,0,-3,-153,0,-2,-148,0,0,-129,0,45,-80,0,57,-57,0,77,-30,0,127,147,100,32,-99,0,19,-115,0,-4,-131,0,14,-115,0,11,-100,0,54,-2,0,5,-145,0,-2,-143,0,5,-134,0,44,-89,0,49,-71,0,58,-51,0,58,-45,0,139,179,100,12,-106,0,21,-97,0,26,-90,0,30,-69,0,74,20,0,-3,-149,0,1,-139,0,-1,-134,0,29,-109,0,11,-107,0,50,-66,0,58,-52,0,73,-28,0,160,229,100,55,-55,0,39,-63,0,49,-27,0,102,75,0,5,-135,0,8,-126,0,5,-121,0,40,-89,0,11,-108,0,46,-70,0,60,-50,0,63,-32,0,98,9,0,185,287,100,46,-49,0,62,-2,0,118,118,88,37,-98,0,39,-90,0,42,-81,0,50,-68,0,47,-66,0,39,-71,0,51,-53,0,61,-30,0,85,3,0,101,23,0,218,367,100,81,74,0,133,162,100,39,-75,0,42,-66,0,42,-59,0,49,-47,0,47,-44,0,54,-35,0,52,-36,0,59,-14,0,87,24,0,100,55,0,126,126,68,259,475,100,167,239,100,80,22,0,86,34,0,95,47,0,108,65,0,72,33,0,77,46,0,84,58,0,97,77,0,122,122,59,137,155,100,151,198,100,188,281,100,311,723,100],"COBTN":[-69,-67,0,-188,-314,0,-183,-304,0,-179,-299,0,-189,-329,0,-198,-349,0,-200,-337,0,-183,-324,0,-187,-323,0,-172,-306,0,-147,-271,0,-130,-225,0,-101,-123,0,-156,-252,0,-18,-52,0,-171,-289,0,-158,-275,0,-161,-299,0,-181,-315,0,-183,-327,0,-177,-313,0,-171,-309,0,-162,-297,0,-138,-255,0,-127,-211,0,-90,-113,0,-148,-240,0,-116,-209,0,0,-12,0,-142,-248,0,-150,-280,0,-170,-306,0,-163,-308,0,-182,-313,0,-178,-315,0,-163,-295,0,-149,-260,0,-115,-208,0,-91,-101,0,-134,-229,0,-122,-180,0,-100,-152,0,25,17,0,-141,-246,0,-154,-265,0,-156,-275,0,-158,-283,0,-164,-303,0,-157,-286,0,-132,-246,0,-114,-178,0,-79,-86,0,-162,-270,0,-125,-228,0,-118,-173,0,-102,-153,0,49,49,61,-125,-244,0,-132,-261,0,-143,-261,0,-156,-290,0,-154,-292,0,-127,-244,0,-103,-172,0,-77,-104,0,-159,-279,0,-129,-250,0,-135,-221,0,-118,-166,0,-90,-124,0,49,68,100,-127,-220,0,-138,-236,0,-144,-263,0,-143,-270,0,-133,-249,0,-105,-170,0,-78,-92,0,-140,-256,0,-136,-252,0,-126,-231,0,-110,-182,0,-102,-156,0,-85,-125,0,76,107,100,-122,-199,0,-122,-211,0,-121,-233,0,-116,-198,0,-90,-155,0,-17,-78,0,-144,-244,0,-115,-239,0,-136,-235,0,-119,-190,0,-107,-168,0,-99,-146,0,-67,-129,0,131,148,100,-106,-195,0,-108,-195,0,-96,-167,0,-81,-123,0,-3,-10,0,-142,-246,0,-127,-234,0,-128,-230,0,-125,-210,0,-110,-204,0,-94,-159,0,-72,-133,0,-17,-105,0,187,215,100,-87,-142,0,-73,-122,0,-9,-83,0,26,54,100,-124,-229,0,-129,-222,0,-122,-217,0,-105,-187,0,-101,-207,0,-87,-165,0,-66,-135,0,-69,-116,0,6,-59,0,272,294,100,-59,-96,0,10,-14,0,30,87,100,-113,-175,0,-94,-164,0,-120,-161,0,-92,-149,0,-91,-146,0,-93,-152,0,-67,-121,0,-2,-95,0,20,-45,0,17,6,0,382,393,100,33,29,0,49,131,100,-89,-129,0,-70,-118,0,-84,-115,0,-72,-105,0,-62,-98,0,-75,-90,0,-5,-87,0,16,-63,0,14,14,96,43,48,100,63,93,100,518,582,100,141,228,100,-74,-40,0,-12,-15,0,-13,-2,0,-2,15,100,-1,-22,0,4,-6,0,27,17,0,31,41,100,43,101,100,35,132,100,114,180,100,206,280,100,563,863,100],"COSB":[24,-26,0,-77,-242,0,-73,-232,0,-69,-228,0,-77,-253,0,-82,-269,0,-83,-258,0,-70,-247,0,-73,-249,0,-62,-227,0,-43,-199,0,-32,-156,0,2,-64,0,-56,-189,0,35,-11,0,-66,-219,0,-54,-208,0,-56,-228,0,-70,-239,0,-70,-250,0,-65,-237,0,-59,-237,0,-54,-219,0,-34,-186,0,-29,-143,0,8,-56,0,-48,-178,0,-21,-152,0,48,0,0,-42,-185,0,-50,-212,0,-64,-232,0,-55,-234,0,-69,-236,0,-67,-241,0,-55,-217,0,-46,-189,0,-19,-141,0,10,-45,0,-35,-170,0,-24,-125,0,-1,-100,0,72,26,0,-40,-183,0,-51,-197,0,-50,-206,0,-49,-212,0,-54,-232,0,-50,-210,0,-29,-178,0,-16,-114,0,18,-31,0,-60,-203,0,-30,-168,0,-21,-119,0,-4,-101,0,91,68,0,-27,-180,0,-32,-194,0,-38,-193,0,-51,-220,0,-49,-214,0,-29,-176,0,2,-108,0,21,-46,0,-56,-211,0,-31,-186,0,-37,-159,0,-20,-111,0,7,-72,0,98,98,12,-25,-157,0,-34,-170,0,-41,-196,0,-41,-194,0,-34,-179,0,1,-105,0,20,-33,0,-36,-191,0,-33,-187,0,-26,-169,0,-8,-125,0,-1,-101,0,13,-72,0,117,130,100,-18,-136,0,-18,-151,0,-19,-162,0,-15,-132,0,15,-90,0,37,-21,0,-40,-179,0,-14,-176,0,-33,-171,0,-14,-131,0,-5,-112,0,2,-91,0,29,-76,0,153,168,100,0,-138,0,-2,-129,0,9,-106,0,21,-62,0,49,4,0,-39,-184,0,-25,-174,0,-27,-170,0,-21,-152,0,-11,-148,0,7,-106,0,25,-83,0,31,-58,0,198,225,100,15,-84,0,27,-68,0,40,-25,0,77,85,100,-24,-163,0,-29,-156,0,-22,-152,0,-1,-125,0,2,-143,0,13,-105,0,31,-77,0,27,-61,0,48,-17,0,274,295,100,36,-37,0,55,7,0,84,120,100,-14,-116,0,8,-107,0,-20,-103,0,10,-93,0,9,-90,0,7,-95,0,31,-67,0,43,-44,0,61,-4,0,59,29,0,345,387,100,75,75,1,110,154,100,10,-72,0,27,-63,0,15,-60,0,24,-51,0,33,-45,0,21,-35,0,41,-25,0,58,-10,0,58,49,0,83,87,100,103,126,100,275,535,100,115,232,100,18,12,0,38,18,0,38,36,0,49,51,100,47,13,0,51,26,0,72,43,0,77,65,0,92,124,100,91,154,100,135,196,100,144,277,100,343,762,100],"COBB":[99,24,0,-15,-187,0,-11,-178,0,-9,-173,0,-30,-198,0,-37,-213,0,-29,-201,0,-24,-191,0,-27,-192,0,-17,-174,0,-16,-147,0,-7,-114,0,47,-20,0,1,-139,0,95,39,0,-20,-167,0,-9,-155,0,-23,-176,0,-22,-184,0,-24,-195,0,-19,-182,0,-22,-182,0,-16,-166,0,-7,-134,0,3,-101,0,49,-12,0,7,-129,0,18,-105,0,95,68,0,-3,-134,0,-26,-161,0,-38,-178,0,-29,-181,0,-21,-180,0,-37,-186,0,-23,-165,0,-19,-137,0,-4,-100,0,57,0,0,14,-120,0,55,-76,0,64,-53,0,107,94,0,-3,-131,0,-9,-145,0,-8,-153,0,-8,-158,0,-22,-176,0,-16,-157,0,-7,-126,0,30,-72,0,67,16,0,-16,-151,0,5,-120,0,54,-69,0,59,-53,0,123,123,22,-9,-130,0,-17,-143,0,-5,-139,0,-30,-165,0,-25,-161,0,-12,-124,0,27,-67,0,53,2,0,-14,-158,0,-7,-137,0,10,-109,0,60,-61,0,92,-23,0,129,143,100,18,-106,0,8,-117,0,-17,-142,0,-18,-143,0,-17,-127,0,24,-63,0,62,24,0,4,-140,0,5,-136,0,7,-119,0,50,-76,0,63,-51,0,84,-24,0,141,172,100,42,-83,0,29,-96,0,6,-112,0,26,-79,0,33,-50,0,78,43,0,14,-127,0,6,-127,0,13,-119,0,51,-80,0,55,-61,0,66,-41,0,69,-29,0,151,207,100,22,-86,0,31,-79,0,39,-54,0,52,-21,0,95,70,0,4,-132,0,9,-123,0,5,-119,0,34,-99,0,16,-96,0,56,-54,0,69,-33,0,84,-8,0,172,258,100,66,-31,0,55,-23,0,72,19,0,123,131,100,13,-115,0,16,-107,0,13,-103,0,47,-77,0,17,-95,0,53,-57,0,71,-31,0,74,-15,0,109,32,0,196,327,100,65,-3,0,82,63,0,135,170,100,48,-65,0,50,-58,0,52,-51,0,58,-44,0,55,-40,0,48,-45,0,64,-18,0,74,4,0,101,40,0,120,67,0,228,406,100,98,98,98,147,197,100,57,-33,0,59,-26,0,59,-21,0,65,-13,0,64,-6,0,73,5,0,74,13,0,81,38,0,110,82,0,119,115,0,142,153,100,265,536,100,176,264,100,96,49,0,102,59,0,110,71,0,123,88,0,89,65,0,97,79,0,108,94,0,117,113,0,142,165,100,154,204,100,165,235,100,197,306,100,311,739,100],"BTNSB":[29,-16,0,-80,-268,0,-75,-257,0,-69,-247,0,-78,-275,0,-84,-293,0,-84,-283,0,-72,-274,0,-72,-263,0,-61,-250,0,-43,-222,0,-30,-174,0,9,-65,0,-58,-211,0,42,-2,0,-67,-244,0,-54,-227,0,-56,-249,0,-72,-263,0,-70,-276,0,-66,-265,0,-57,-253,0,-52,-243,0,-35,-209,0,-27,-160,0,16,-55,0,-51,-199,0,-26,-171,0,56,18,0,-42,-201,0,-49,-230,0,-64,-253,0,-55,-257,0,-70,-263,0,-65,-256,0,-53,-240,0,-45,-212,0,-5,-157,0,17,-43,0,-38,-184,0,-27,-138,0,2,-112,0,82,68,0,-39,-194,0,-50,-211,0,-48,-221,0,-48,-231,0,-50,-240,0,-46,-226,0,-27,-193,0,0,-123,0,29,-24,0,-61,-221,0,-33,-185,0,-23,-131,0,2,-108,0,102,100,0,-28,-192,0,-32,-208,0,-39,-210,0,-47,-228,0,-45,-231,0,-26,-189,0,9,-116,0,32,-40,0,-58,-230,0,-35,-204,0,-39,-176,0,-21,-120,0,10,-79,0,100,124,100,-28,-172,0,-37,-188,0,-38,-202,0,-37,-209,0,-31,-190,0,7,-112,0,30,-20,0,-40,-209,0,-37,-207,0,-29,-186,0,-5,-135,0,3,-109,0,15,-83,0,124,157,100,-17,-150,0,-11,-153,0,-14,-176,0,-3,-143,0,22,-101,0,48,17,0,-44,-200,0,-17,-198,0,-36,-192,0,-12,-144,0,0,-124,0,4,-104,0,33,-86,0,188,196,100,6,-142,0,3,-143,0,15,-111,0,30,-63,0,61,64,100,-40,-194,0,-27,-184,0,-28,-180,0,-19,-155,0,1,-150,0,12,-107,0,32,-81,0,37,-58,0,244,259,100,22,-85,0,36,-60,0,51,-24,0,85,116,100,-26,-181,0,-30,-174,0,-23,-169,0,5,-136,0,9,-154,0,19,-113,0,37,-84,0,33,-71,0,56,-14,0,313,327,100,45,-41,0,65,-6,0,84,142,100,-10,-133,0,11,-123,0,-23,-120,0,15,-103,0,14,-98,0,12,-101,0,37,-73,0,50,-45,0,70,9,0,68,56,0,389,415,100,85,59,0,90,186,100,14,-84,0,32,-74,0,19,-70,0,31,-55,0,40,-48,0,28,-38,0,48,-32,0,68,-12,0,69,69,100,92,95,100,110,137,100,285,587,100,120,261,100,26,25,0,47,37,0,48,51,100,59,71,100,58,35,0,62,59,0,83,79,0,89,106,100,97,155,100,84,182,100,120,229,100,150,311,100,351,815,100],"BTNBB":[110,48,0,-12,-188,0,-8,-177,0,-4,-168,0,-25,-194,0,-34,-210,0,-25,-199,0,-21,-194,0,-22,-180,0,-12,-169,0,-11,-144,0,0,-103,0,63,0,0,5,-138,0,107,74,0,-17,-167,0,-4,-151,0,-18,-173,0,-18,-183,0,-20,-193,0,-16,-186,0,-17,-171,0,-11,-163,0,-2,-132,0,11,-88,0,66,9,0,11,-126,0,22,-103,0,108,96,0,3,-128,0,-21,-156,0,-33,-175,0,-25,-178,0,-17,-183,0,-32,-175,0,-17,-160,0,-14,-134,0,4,-87,0,74,36,0,20,-113,0,61,-69,0,71,-46,0,122,126,100,5,-122,0,-3,-136,0,-2,-144,0,-2,-155,0,-15,-160,0,-8,-147,0,0,-117,0,42,-52,0,86,53,0,-12,-146,0,11,-115,0,61,-62,0,68,-42,0,136,151,100,-2,-121,0,-11,-135,0,1,-136,0,-23,-150,0,-18,-152,0,-5,-114,0,39,-46,0,72,40,0,-10,-154,0,-2,-133,0,15,-104,0,68,-51,0,101,-13,0,142,174,100,24,-99,0,13,-115,0,-9,-126,0,-10,-132,0,-9,-113,0,36,-42,0,81,62,0,9,-136,0,10,-133,0,12,-115,0,58,-66,0,71,-41,0,91,-17,0,153,205,100,49,-77,0,38,-78,0,14,-101,0,35,-67,0,46,-32,0,96,85,0,18,-127,0,10,-129,0,17,-120,0,58,-74,0,62,-55,0,73,-37,0,75,-23,0,164,235,100,29,-71,0,38,-70,0,49,-41,0,68,-3,0,114,120,100,11,-119,0,15,-111,0,12,-107,0,44,-82,0,25,-79,0,66,-38,0,79,-15,0,92,8,0,183,294,100,76,-14,0,68,6,0,89,65,0,137,175,100,20,-108,0,23,-101,0,19,-97,0,56,-65,0,25,-84,0,63,-44,0,80,-18,0,82,-4,0,120,49,0,203,354,100,76,46,0,97,88,0,147,198,100,53,-60,0,56,-53,0,58,-46,0,67,-33,0,64,-28,0,58,-30,0,73,-5,0,85,18,0,114,84,0,132,116,0,233,427,100,112,119,100,159,232,100,66,-18,0,69,-10,0,69,-5,0,77,8,0,76,15,0,85,27,0,87,36,0,97,67,0,126,118,0,134,142,100,156,178,100,271,558,100,186,288,100,113,82,0,119,93,0,128,106,0,141,124,0,108,95,0,117,115,0,126,134,100,136,155,100,157,209,100,165,236,100,176,267,100,207,331,100,314,752,100],"SBBB":[131,98,0,10,-100,0,14,-91,0,17,-86,0,-5,-106,0,-13,-116,0,-4,-108,0,3,-96,0,4,-79,0,18,-61,0,23,-45,0,36,-20,0,98,82,0,27,-58,0,127,125,0,2,-87,0,17,-74,0,2,-88,0,4,-92,0,1,-103,0,8,-90,0,9,-73,0,18,-57,0,33,-35,0,47,-7,0,101,90,0,34,-48,0,44,-31,0,128,142,100,23,-56,0,-2,-76,0,-15,-89,0,-5,-92,0,5,-88,0,-10,-78,0,11,-56,0,19,-37,0,40,10,0,109,100,0,43,-39,0,84,-2,0,93,17,0,142,167,100,26,-47,0,19,-56,0,20,-63,0,22,-64,0,11,-63,0,22,-43,0,36,-20,0,82,27,0,121,115,0,10,-65,0,33,-39,0,85,7,0,91,22,0,156,196,100,20,-41,0,11,-54,0,26,-46,0,2,-54,0,12,-46,0,31,1,0,80,31,0,107,111,100,13,-68,0,21,-51,0,39,-26,0,92,19,0,124,52,0,161,216,100,50,-18,0,40,-25,0,18,-32,0,21,-28,0,25,6,0,77,47,0,112,127,100,33,-52,0,33,-52,0,35,-37,0,82,6,0,95,28,0,115,52,0,171,239,100,76,8,0,69,10,0,49,0,0,76,24,0,90,42,0,126,146,100,45,-38,0,35,-41,0,43,-33,0,84,6,0,90,23,0,100,41,0,102,52,0,181,270,100,63,20,0,77,31,0,91,47,0,110,84,0,139,171,100,39,-27,0,43,-21,0,39,-18,0,73,5,0,54,7,0,96,44,0,108,62,0,123,85,0,196,320,100,114,74,0,106,92,0,126,117,0,156,204,100,52,-8,0,54,-4,0,50,-1,0,89,28,0,59,12,0,96,48,0,114,69,0,118,98,0,152,138,0,211,373,100,111,107,0,132,133,100,163,222,100,91,29,0,92,33,0,94,39,0,104,51,0,102,55,0,95,55,0,112,75,0,123,109,0,147,144,0,160,165,100,233,437,100,143,154,100,170,251,100,103,54,0,105,59,0,106,65,0,115,76,0,114,93,0,124,104,0,128,106,0,136,126,0,158,165,100,163,180,100,180,203,100,259,544,100,191,297,100,143,137,0,149,146,0,156,156,63,169,172,100,139,151,100,144,166,100,152,181,100,158,199,100,172,236,100,178,253,100,185,279,100,208,332,100,284,646,100]},"40-1":{"HJCO":[-56,-61,0,-208,-339,0,-201,-326,0,-196,-320,0,-211,-352,0,-222,-374,0,-227,-366,0,-209,-356,0,-212,-354,0,-195,-334,0,-164,-296,0,-146,-251,0,-107,-124,0,-166,-268,0,2,-45,0,-187,-309,0,-169,-292,0,-174,-317,0,-201,-337,0,-205,-355,0,-201,-345,0,-192,-339,0,-182,-324,0,-153,-281,0,-142,-236,0,-93,-112,0,-155,-253,0,-115,-216,0,16,0,0,-149,-260,0,-161,-293,0,-187,-323,0,-181,-329,0,-207,-345,0,-200,-344,0,-183,-321,0,-167,-286,0,-126,-230,0,-95,-101,0,-136,-238,0,-122,-188,0,-93,-154,0,48,45,0,-147,-256,0,-164,-278,0,-169,-293,0,-176,-309,0,-181,-328,0,-174,-310,0,-144,-268,0,-124,-200,0,-80,-81,0,-174,-285,0,-127,-236,0,-117,-180,0,-95,-154,0,77,78,100,-128,-250,0,-140,-273,0,-157,-283,0,-172,-313,0,-173,-317,0,-139,-266,0,-112,-193,0,-80,-101,0,-172,-295,0,-134,-259,0,-141,-230,0,-117,-173,0,-81,-124,0,78,99,100,-133,-232,0,-151,-257,0,-157,-284,0,-159,-292,0,-147,-273,0,-114,-192,0,-83,-84,0,-148,-270,0,-143,-267,0,-131,-242,0,-109,-190,0,-100,-161,0,-77,-128,0,109,139,100,-132,-218,0,-130,-228,0,-132,-250,0,-126,-218,0,-97,-174,0,-8,-44,0,-157,-266,0,-121,-256,0,-147,-255,0,-125,-207,0,-109,-181,0,-100,-158,0,1,-134,0,183,186,100,-113,-213,0,-118,-214,0,-105,-188,0,-87,-136,0,10,10,55,-152,-265,0,-133,-251,0,-135,-247,0,-130,-227,0,-112,-216,0,-92,-169,0,-8,-137,0,2,-113,0,238,260,100,-88,-154,0,-11,-139,0,7,-85,0,46,76,100,-132,-246,0,-139,-240,0,-129,-233,0,-107,-200,0,-103,-218,0,-86,-175,0,2,-140,0,-22,-126,0,29,-60,0,326,345,100,3,-115,0,29,-50,0,54,112,100,-118,-192,0,-94,-178,0,-127,-180,0,-91,-162,0,-91,-159,0,-94,-166,0,-2,-130,0,15,-104,0,43,-44,0,38,-15,0,457,459,100,58,21,0,63,167,100,-92,-144,0,-67,-130,0,-85,-129,0,-68,-116,0,2,-111,0,-75,-104,0,9,-97,0,35,-61,0,36,22,0,72,57,0,98,112,100,650,694,100,145,286,100,-70,-22,0,3,-3,0,1,10,100,15,32,100,16,-25,0,21,13,0,48,44,0,53,73,100,70,132,100,62,162,100,128,226,100,206,346,100,623,1014,100],"HJBTN":[0,-47,0,-189,-331,0,-183,-318,0,-177,-311,0,-191,-344,0,-201,-365,0,-204,-357,0,-187,-348,0,-189,-342,0,-172,-325,0,-145,-287,0,-128,-243,0,-90,-115,0,-152,-260,0,13,-6,0,-170,-302,0,-154,-284,0,-158,-310,0,-182,-328,0,-184,-346,0,-179,-337,0,-169,-327,0,-160,-315,0,-135,-272,0,-124,-228,0,-77,-102,0,-142,-246,0,-106,-209,0,28,20,0,-135,-252,0,-146,-286,0,-169,-315,0,-162,-321,0,-185,-336,0,-177,-332,0,-161,-312,0,-147,-276,0,-110,-221,0,-78,-91,0,-125,-231,0,-112,-181,0,-86,-146,0,58,58,9,-133,-248,0,-148,-269,0,-151,-284,0,-156,-301,0,-159,-317,0,-152,-302,0,-126,-259,0,-107,-191,0,-14,-71,0,-159,-277,0,-116,-230,0,-108,-171,0,-88,-147,0,83,91,100,-116,-243,0,-125,-265,0,-140,-275,0,-152,-302,0,-151,-307,0,-122,-257,0,-96,-183,0,-11,-94,0,-156,-287,0,-122,-252,0,-128,-221,0,-107,-164,0,-37,-116,0,84,114,100,-119,-223,0,-134,-248,0,-138,-272,0,-139,-283,0,-129,-263,0,-98,-182,0,-14,-86,0,-133,-262,0,-129,-259,0,-118,-234,0,-98,-181,0,-90,-152,0,-12,-119,0,119,154,100,-116,-209,0,-114,-216,0,-113,-241,0,-109,-208,0,-81,-164,0,10,-16,0,-141,-258,0,-108,-249,0,-131,-247,0,-111,-198,0,-97,-173,0,-89,-149,0,11,-127,0,176,200,100,-97,-202,0,-100,-205,0,-88,-178,0,-10,-126,0,27,27,66,-135,-254,0,-118,-241,0,-119,-236,0,-115,-215,0,-98,-206,0,-81,-158,0,8,-126,0,12,-102,0,249,278,100,-12,-141,0,3,-122,0,20,-72,0,51,97,100,-116,-238,0,-122,-232,0,-113,-224,0,-93,-192,0,-89,-210,0,-74,-166,0,13,-131,0,7,-117,0,38,-49,0,345,369,100,16,-103,0,42,-41,0,55,135,100,-105,-183,0,-82,-170,0,-112,-169,0,-79,-153,0,-79,-149,0,-82,-157,0,10,-120,0,26,-93,0,52,-34,0,49,-1,0,469,478,100,69,37,0,98,188,100,-80,-136,0,4,-122,0,-73,-121,0,1,-108,0,12,-99,0,-6,-94,0,21,-88,0,46,-55,0,47,37,0,81,75,0,103,129,100,620,702,100,206,295,100,-11,-8,0,17,9,0,15,24,100,27,45,100,30,0,0,34,29,0,61,61,98,60,88,100,69,151,100,70,184,100,173,244,100,279,356,100,710,1007,100],"HJSB":[54,9,0,-56,-243,0,-50,-232,0,-45,-226,0,-55,-254,0,-61,-273,0,-62,-263,0,-48,-256,0,-50,-254,0,-38,-232,0,-10,-202,0,5,-159,0,29,-40,0,-30,-184,0,68,25,0,-42,-219,0,-26,-204,0,-29,-227,0,-47,-241,0,-46,-255,0,-42,-247,0,-31,-243,0,-26,-224,0,0,-188,0,8,-145,0,38,-29,0,-21,-171,0,12,-142,0,82,39,0,-10,-177,0,-19,-207,0,-38,-230,0,-26,-235,0,-46,-244,0,-42,-245,0,-26,-220,0,-15,-190,0,18,-141,0,39,-18,0,-5,-159,0,6,-112,0,27,-83,0,111,79,0,-8,-173,0,-21,-191,0,-19,-203,0,-20,-216,0,-24,-234,0,-18,-212,0,7,-177,0,19,-112,0,50,0,0,-35,-197,0,3,-159,0,10,-103,0,24,-83,0,133,118,0,7,-171,0,2,-189,0,-7,-194,0,-20,-221,0,-18,-217,0,8,-175,0,29,-106,0,53,-24,0,-29,-207,0,2,-180,0,-5,-149,0,10,-95,0,35,-52,0,138,146,100,6,-149,0,-4,-170,0,-6,-195,0,-6,-196,0,3,-180,0,26,-103,0,50,-12,0,-7,-186,0,-3,-183,0,7,-161,0,21,-113,0,26,-86,0,42,-55,0,165,183,100,11,-133,0,13,-145,0,15,-160,0,18,-129,0,44,-87,0,71,19,0,-13,-179,0,18,-177,0,-3,-170,0,15,-126,0,22,-104,0,28,-81,0,58,-65,0,221,227,100,26,-134,0,24,-126,0,36,-103,0,50,-48,0,86,56,0,-9,-181,0,6,-171,0,6,-165,0,10,-145,0,21,-139,0,34,-94,0,56,-69,0,61,-44,0,278,293,100,44,-70,0,58,-56,0,75,1,0,115,141,100,8,-159,0,2,-153,0,11,-147,0,27,-118,0,31,-137,0,42,-95,0,62,-65,0,57,-50,0,82,5,0,359,367,100,69,-25,0,92,36,0,123,180,100,16,-109,0,36,-100,0,10,-94,0,39,-83,0,37,-80,0,35,-86,0,62,-55,0,74,-32,0,96,17,0,94,49,0,439,463,100,115,86,0,117,219,100,37,-65,0,56,-55,0,43,-51,0,54,-41,0,64,-33,0,49,-24,0,72,-19,0,93,11,0,95,73,0,123,121,0,145,167,100,338,629,100,156,307,100,49,44,0,72,51,0,72,69,0,84,91,100,83,49,0,87,63,0,110,90,0,117,125,100,128,185,100,122,219,100,154,266,100,188,355,100,413,867,100],"HJBB":[146,65,0,16,-183,0,21,-171,0,23,-166,0,3,-194,0,-6,-211,0,2,-200,0,6,-196,0,4,-193,0,15,-172,0,18,-143,0,29,-103,0,95,17,0,37,-127,0,144,81,0,14,-160,0,26,-147,0,11,-170,0,10,-181,0,7,-195,0,11,-187,0,9,-183,0,16,-166,0,28,-131,0,40,-89,0,98,27,0,43,-115,0,55,-90,0,146,101,0,34,-121,0,10,-151,0,-3,-172,0,4,-177,0,9,-183,0,-4,-186,0,11,-162,0,17,-132,0,34,-87,0,105,38,0,51,-106,0,92,-58,0,103,-31,0,161,144,0,34,-119,0,27,-135,0,26,-146,0,23,-158,0,10,-176,0,18,-155,0,28,-121,0,68,-57,0,116,55,0,20,-140,0,42,-106,0,93,-49,0,99,-32,0,177,172,0,28,-118,0,19,-135,0,28,-138,0,4,-164,0,9,-160,0,23,-120,0,65,-51,0,102,38,0,21,-150,0,30,-127,0,48,-94,0,98,-42,0,131,-1,0,184,192,100,54,-95,0,42,-114,0,19,-139,0,17,-140,0,18,-124,0,62,-49,0,112,48,0,39,-131,0,40,-129,0,43,-108,0,87,-61,0,101,-34,0,122,-5,0,198,226,100,76,-78,0,65,-91,0,42,-107,0,63,-73,0,73,-34,0,130,75,0,47,-123,0,39,-124,0,47,-114,0,85,-72,0,91,-51,0,102,-29,0,106,-17,0,211,266,100,58,-81,0,67,-73,0,76,-48,0,95,6,0,151,121,0,39,-125,0,44,-116,0,42,-111,0,70,-90,0,53,-87,0,94,-43,0,108,-20,0,122,5,0,238,329,100,105,-18,0,96,-2,0,122,58,0,182,196,100,49,-106,0,52,-98,0,50,-93,0,83,-65,0,54,-85,0,90,-44,0,110,-16,0,113,-1,0,152,52,0,265,398,100,108,28,0,134,86,0,196,234,100,84,-53,0,86,-47,0,89,-38,0,96,-30,0,93,-27,0,86,-33,0,104,-5,0,114,17,0,144,68,0,165,105,0,300,483,100,152,152,63,210,266,100,96,-13,0,99,-5,0,99,1,0,106,10,0,104,16,0,114,28,0,116,35,0,127,62,0,162,121,0,174,166,0,198,210,100,344,624,100,243,341,100,146,93,0,153,104,0,161,116,0,174,134,0,141,100,0,150,120,0,162,145,0,175,175,30,203,235,100,216,270,100,229,306,100,266,383,100,397,832,100],"COBTN":[1,-10,0,-193,-339,0,-186,-326,0,-179,-315,0,-193,-349,0,-205,-373,0,-207,-363,0,-189,-349,0,-191,-340,0,-174,-321,0,-146,-289,0,-125,-235,0,-84,-101,0,-155,-267,0,15,13,0,-173,-312,0,-155,-289,0,-160,-315,0,-186,-338,0,-187,-352,0,-182,-340,0,-171,-327,0,-161,-313,0,-136,-275,0,-122,-223,0,-72,-88,0,-144,-252,0,-106,-215,0,30,39,100,-135,-257,0,-146,-292,0,-172,-325,0,-163,-327,0,-187,-341,0,-179,-334,0,-161,-311,0,-148,-282,0,-107,-215,0,-71,-76,0,-125,-233,0,-111,-184,0,-84,-149,0,63,78,100,-132,-249,0,-149,-273,0,-151,-285,0,-156,-298,0,-159,-312,0,-152,-295,0,-125,-257,0,-103,-179,0,-5,-53,0,-161,-281,0,-117,-233,0,-107,-176,0,-85,-146,0,93,115,100,-116,-244,0,-124,-264,0,-139,-272,0,-151,-297,0,-151,-300,0,-121,-253,0,-91,-170,0,-1,-78,0,-159,-292,0,-124,-257,0,-129,-229,0,-106,-165,0,-21,-116,0,95,138,100,-119,-224,0,-135,-247,0,-137,-266,0,-137,-273,0,-128,-257,0,-93,-167,0,-5,-20,0,-134,-263,0,-130,-262,0,-118,-238,0,-96,-180,0,-88,-151,0,-10,-118,0,137,181,100,-115,-203,0,-111,-207,0,-111,-231,0,-108,-203,0,-21,-147,0,19,16,0,-142,-257,0,-108,-248,0,-131,-249,0,-109,-194,0,-95,-169,0,-88,-146,0,14,-119,0,208,233,100,-94,-191,0,-97,-193,0,-84,-163,0,0,-103,0,30,54,100,-135,-250,0,-118,-238,0,-118,-234,0,-112,-208,0,-95,-198,0,-78,-148,0,12,-115,0,18,-89,0,282,307,100,-4,-126,0,10,-103,0,28,-55,0,57,117,100,-115,-231,0,-122,-228,0,-112,-221,0,-89,-181,0,-85,-200,0,-10,-153,0,17,-118,0,12,-104,0,44,-35,0,378,391,100,24,-87,0,50,-27,0,63,153,100,-105,-183,0,-81,-170,0,-112,-174,0,-40,-148,0,-77,-144,0,-78,-148,0,13,-112,0,32,-79,0,61,-16,0,57,40,0,503,506,100,78,54,0,124,214,100,-76,-126,0,6,-114,0,-15,-113,0,6,-94,0,17,-84,0,0,-78,0,27,-71,0,55,-32,0,52,60,100,87,95,100,112,144,100,626,735,100,234,316,100,-5,9,100,23,29,100,20,41,100,34,65,100,39,37,0,38,60,100,64,90,100,68,117,100,82,173,100,89,201,100,208,271,100,308,379,100,764,1017,100],"COSB":[58,8,0,-61,-280,0,-55,-268,0,-47,-257,0,-59,-288,0,-68,-309,0,-68,-298,0,-50,-288,0,-52,-277,0,-38,-262,0,-8,-232,0,8,-180,0,36,-48,0,-34,-216,0,72,25,0,-46,-256,0,-29,-236,0,-33,-260,0,-51,-278,0,-49,-291,0,-43,-280,0,-33,-266,0,-27,-256,0,1,-220,0,11,-168,0,45,-37,0,-25,-202,0,11,-172,0,88,46,0,-12,-207,0,-22,-239,0,-43,-266,0,-30,-269,0,-49,-279,0,-45,-271,0,-28,-253,0,-15,-224,0,23,-163,0,46,-24,0,-4,-185,0,6,-138,0,27,-107,0,118,96,0,-6,-199,0,-23,-219,0,-20,-230,0,-20,-242,0,-23,-252,0,-17,-238,0,9,-202,0,25,-126,0,59,-2,0,-38,-227,0,3,-187,0,10,-130,0,27,-103,0,140,141,100,9,-196,0,5,-213,0,-4,-218,0,-18,-239,0,-15,-243,0,11,-199,0,36,-118,0,62,-30,0,-33,-237,0,2,-210,0,-6,-179,0,11,-119,0,36,-72,0,145,166,100,8,-175,0,-2,-194,0,-2,-210,0,0,-218,0,6,-201,0,34,-114,0,61,-9,0,-6,-213,0,-2,-213,0,7,-190,0,23,-134,0,28,-106,0,43,-75,0,181,207,100,15,-152,0,18,-155,0,20,-181,0,22,-149,0,51,-96,0,81,23,0,-13,-205,0,19,-202,0,-1,-198,0,17,-145,0,25,-122,0,30,-100,0,63,-79,0,247,252,100,32,-143,0,29,-145,0,43,-113,0,61,-51,0,96,99,100,-7,-197,0,10,-189,0,9,-184,0,14,-157,0,26,-151,0,39,-103,0,61,-74,0,67,-48,0,309,323,100,51,-79,0,66,-55,0,85,-5,0,121,160,100,12,-183,0,5,-179,0,14,-173,0,32,-136,0,36,-155,0,47,-110,0,67,-78,0,63,-63,0,89,1,0,391,399,100,77,-34,0,101,20,0,121,192,100,19,-133,0,38,-124,0,12,-121,0,42,-101,0,42,-97,0,40,-100,0,67,-69,0,82,-37,0,106,22,0,103,44,0,477,494,100,125,79,0,124,239,100,42,-79,0,61,-71,0,47,-67,0,61,-50,0,71,-41,0,57,-31,0,80,-26,0,104,9,0,105,94,0,132,126,0,153,175,100,348,678,100,163,323,100,56,51,0,79,51,0,80,80,59,93,103,100,92,53,0,97,95,0,120,123,100,125,150,100,137,207,100,120,237,100,161,288,100,196,378,100,420,927,100],"COBB":[154,78,0,19,-198,0,24,-186,0,28,-177,0,6,-207,0,-3,-226,0,6,-212,0,11,-204,0,11,-192,0,21,-178,0,24,-152,0,39,-100,0,108,31,0,39,-140,0,152,93,0,15,-178,0,29,-160,0,14,-185,0,13,-197,0,10,-209,0,15,-198,0,15,-184,0,22,-174,0,32,-142,0,48,-89,0,111,39,0,46,-127,0,57,-104,0,155,130,0,37,-134,0,13,-166,0,-1,-188,0,7,-191,0,13,-195,0,1,-189,0,16,-171,0,21,-143,0,43,-86,0,119,53,0,56,-114,0,95,-67,0,107,-40,0,171,164,0,39,-127,0,31,-144,0,31,-153,0,30,-163,0,18,-172,0,26,-157,0,35,-125,0,80,-48,0,132,73,0,24,-151,0,45,-118,0,96,-59,0,105,-36,0,187,192,100,33,-127,0,24,-142,0,35,-142,0,12,-160,0,16,-163,0,31,-122,0,78,-41,0,118,58,0,24,-161,0,32,-140,0,51,-107,0,104,-47,0,137,-4,0,195,217,100,59,-102,0,48,-118,0,27,-133,0,26,-140,0,28,-122,0,77,-36,0,129,89,0,43,-140,0,43,-140,0,46,-119,0,93,-64,0,107,-36,0,128,-9,0,210,255,100,84,-77,0,74,-80,0,50,-105,0,72,-71,0,87,-19,0,146,124,0,53,-128,0,44,-132,0,51,-123,0,93,-72,0,98,-51,0,110,-30,0,114,-14,0,224,296,100,68,-70,0,76,-69,0,89,-36,0,113,29,0,166,168,100,47,-121,0,50,-115,0,48,-110,0,79,-82,0,62,-79,0,103,-33,0,117,-8,0,132,19,0,248,361,100,116,-5,0,111,19,0,137,77,0,193,225,100,56,-108,0,59,-103,0,56,-98,0,92,-63,0,62,-85,0,101,-40,0,119,-11,0,122,6,0,163,67,0,271,425,100,121,40,0,147,127,0,205,251,100,91,-57,0,92,-53,0,95,-44,0,104,-30,0,102,-24,0,97,-27,0,113,0,0,127,31,0,159,92,0,178,119,0,305,505,100,164,164,10,219,289,100,107,-6,0,109,-1,0,110,6,0,118,21,0,118,28,0,128,42,0,131,52,0,144,82,0,176,161,0,186,189,100,209,230,100,348,648,100,249,357,100,159,108,0,166,116,0,175,129,0,189,164,0,156,135,0,167,157,0,178,182,100,190,210,100,214,265,100,225,294,100,238,330,100,271,403,100,398,854,100],"BTNSB":[61,22,0,-71,-276,0,-66,-265,0,-59,-257,0,-70,-287,0,-78,-306,0,-77,-297,0,-61,-282,0,-59,-263,0,-45,-230,0,-6,-199,0,11,-146,0,45,-14,0,-45,-210,0,77,42,0,-56,-249,0,-41,-231,0,-45,-254,0,-62,-270,0,-60,-285,0,-54,-270,0,-41,-248,0,-34,-220,0,3,-183,0,15,-131,0,55,-3,0,-37,-198,0,10,-162,0,94,73,0,-23,-203,0,-35,-233,0,-52,-259,0,-42,-263,0,-59,-270,0,-51,-255,0,-34,-218,0,-10,-189,0,28,-126,0,57,10,0,-10,-183,0,4,-133,0,26,-101,0,126,130,100,-14,-197,0,-37,-215,0,-35,-228,0,-32,-235,0,-34,-237,0,-16,-205,0,13,-166,0,30,-88,0,71,25,0,-50,-225,0,1,-180,0,8,-124,0,24,-100,0,156,170,100,6,-189,0,1,-209,0,-8,-209,0,-25,-223,0,-13,-208,0,15,-162,0,42,-76,0,76,11,0,-46,-233,0,-1,-199,0,-11,-171,0,9,-114,0,36,-66,0,130,196,100,5,-167,0,-4,-183,0,-3,-193,0,0,-182,0,8,-165,0,41,-69,0,72,59,0,-13,-210,0,-5,-205,0,5,-183,0,21,-130,0,26,-101,0,43,-67,0,218,240,100,14,-140,0,20,-134,0,24,-139,0,29,-103,0,62,-42,0,94,99,100,-20,-198,0,19,-189,0,-3,-187,0,16,-137,0,25,-113,0,30,-89,0,64,-65,0,284,298,100,36,-114,0,37,-97,0,53,-61,0,73,-9,0,108,135,100,-8,-183,0,11,-169,0,10,-165,0,15,-141,0,28,-133,0,41,-84,0,66,-52,0,75,-19,0,351,371,100,62,-29,0,78,-9,0,98,48,0,125,186,100,13,-150,0,7,-144,0,18,-138,0,35,-101,0,39,-119,0,52,-72,0,75,-36,0,72,-17,0,101,50,0,432,442,100,89,9,0,116,85,0,132,215,100,22,-100,0,43,-86,0,16,-87,0,49,-66,0,48,-61,0,44,-64,0,77,-23,0,94,11,0,119,67,0,115,118,100,529,556,100,141,141,57,143,263,100,48,-45,0,69,-32,0,54,-30,0,68,-12,0,80,0,0,66,12,0,93,27,0,118,70,0,117,143,100,137,172,100,162,213,100,380,734,100,183,344,100,67,82,100,92,100,100,93,112,100,105,137,100,106,111,100,107,129,100,126,161,100,129,187,100,143,235,100,129,259,100,181,313,100,217,401,100,449,929,100],"BTNBB":[164,98,0,24,-194,0,29,-184,0,32,-178,0,10,-207,0,1,-223,0,10,-211,0,17,-197,0,20,-175,0,35,-147,0,40,-119,0,56,-64,0,127,73,0,45,-135,0,162,127,0,21,-172,0,34,-157,0,19,-180,0,19,-189,0,16,-203,0,23,-186,0,26,-164,0,37,-140,0,51,-104,0,68,-49,0,130,82,0,51,-124,0,64,-96,0,164,149,0,42,-132,0,18,-162,0,5,-182,0,12,-187,0,21,-184,0,11,-170,0,31,-138,0,39,-108,0,62,-47,0,139,96,0,60,-113,0,102,-60,0,113,-33,0,181,184,100,43,-126,0,36,-140,0,36,-151,0,37,-155,0,28,-155,0,40,-125,0,54,-89,0,102,-5,0,153,126,0,28,-150,0,52,-112,0,103,-51,0,110,-31,0,199,223,100,38,-122,0,29,-139,0,42,-132,0,22,-142,0,31,-129,0,49,-85,0,101,5,0,139,116,0,29,-156,0,39,-131,0,57,-97,0,110,-39,0,144,5,0,208,252,100,66,-92,0,57,-104,0,37,-113,0,41,-103,0,45,-84,0,100,15,0,148,139,0,48,-136,0,49,-132,0,53,-112,0,99,-58,0,113,-29,0,136,4,0,223,293,100,94,-59,0,88,-52,0,69,-63,0,96,-20,0,115,42,0,166,178,100,60,-119,0,52,-119,0,60,-110,0,101,-60,0,107,-38,0,119,-12,0,124,3,0,240,342,100,85,-33,0,98,-17,0,115,22,0,141,90,0,184,211,100,57,-103,0,62,-93,0,59,-89,0,90,-62,0,73,-60,0,116,-9,0,131,21,0,150,56,0,264,406,100,139,50,0,135,71,0,162,148,0,207,259,100,71,-76,0,75,-67,0,71,-64,0,108,-28,0,79,-50,0,118,-1,0,138,32,0,144,57,0,184,121,0,286,465,100,143,90,0,170,170,98,216,280,100,109,-20,0,112,-13,0,115,-4,0,124,9,0,122,15,0,116,13,0,137,51,0,152,88,0,182,152,0,199,181,0,317,546,100,185,201,100,227,315,100,126,33,0,129,41,0,130,47,0,139,63,0,140,73,0,152,93,0,158,112,0,171,156,0,200,210,100,208,232,100,229,266,100,357,682,100,255,379,100,178,157,0,185,168,0,194,182,0,209,206,0,177,179,100,185,200,100,197,228,100,207,253,100,227,299,100,236,322,100,246,355,100,278,424,100,398,834,100],"SBBB":[197,185,0,51,-80,0,56,-71,0,62,-63,0,36,-88,0,25,-103,0,39,-80,0,50,-62,0,55,-39,0,75,-17,0,90,10,0,109,51,0,173,171,0,73,-30,0,196,200,100,46,-62,0,64,-46,0,46,-66,0,47,-73,0,47,-72,0,56,-53,0,63,-29,0,77,-10,0,103,24,0,123,65,0,177,178,100,81,-21,0,94,2,0,199,219,100,72,-26,0,43,-52,0,27,-69,0,41,-60,0,55,-50,0,43,-34,0,70,-9,0,88,21,0,116,87,0,186,190,100,92,-9,0,138,34,0,149,55,0,216,248,100,76,-18,0,68,-30,0,71,-27,0,75,-23,0,67,-17,0,84,4,0,108,38,0,160,103,0,198,207,100,55,-41,0,83,-9,0,138,41,0,147,59,0,233,277,100,69,-15,0,61,-18,0,81,-5,0,58,-8,0,74,0,0,103,39,0,159,110,0,183,198,100,57,-47,0,68,-25,0,89,3,0,148,53,0,180,87,0,241,300,100,105,21,0,99,20,0,78,19,0,88,23,0,101,62,0,158,133,0,191,216,100,83,-18,0,84,-14,0,87,3,0,140,48,0,153,71,0,176,96,0,254,340,100,142,65,0,136,73,0,121,64,0,156,99,0,169,158,0,203,243,100,98,3,0,89,2,0,98,11,0,144,53,0,150,70,0,163,92,0,170,113,0,266,384,100,130,89,0,151,104,0,172,131,0,191,194,100,217,263,100,96,21,0,102,29,0,99,33,0,136,58,0,116,60,0,162,102,0,178,129,0,194,178,0,283,446,100,189,172,0,187,184,0,207,230,100,234,299,100,113,41,0,118,49,0,114,52,0,156,83,0,125,65,0,168,105,0,189,145,0,194,181,0,228,228,43,300,500,100,193,194,100,214,241,100,242,319,100,162,90,0,165,96,0,168,104,0,179,115,0,178,121,0,173,126,0,193,172,0,205,200,0,228,239,100,241,255,100,325,583,100,225,263,100,249,349,100,180,132,0,184,139,0,185,158,0,194,169,0,194,181,0,205,198,0,208,214,100,217,239,100,240,277,100,245,287,100,262,312,100,351,673,100,269,401,100,219,230,100,226,239,100,234,250,100,246,267,100,217,245,100,224,262,100,231,284,100,237,300,100,251,332,100,258,351,100,264,379,100,287,438,100,374,759,100]},"80-0":{"HJCO":[-91,-86,0,-212,-341,0,-206,-328,0,-201,-317,0,-211,-358,0,-221,-381,0,-226,-373,0,-211,-363,0,-216,-364,0,-201,-337,0,-175,-316,0,-162,-297,0,-131,-169,0,-178,-280,0,-80,-77,0,-195,-325,0,-180,-297,0,-182,-328,0,-204,-339,0,-208,-359,0,-204,-349,0,-198,-348,0,-190,-328,0,-165,-295,0,-159,-276,0,-119,-158,0,-170,-264,0,-136,-229,0,-20,-68,0,-163,-271,0,-171,-316,0,-194,-348,0,-189,-350,0,-210,-350,0,-206,-366,0,-192,-333,0,-177,-310,0,-146,-278,0,-120,-142,0,-153,-242,0,-139,-167,0,-116,-137,0,7,-3,0,-158,-263,0,-173,-283,0,-178,-298,0,-183,-309,0,-189,-336,0,-184,-313,0,-157,-283,0,-142,-219,0,-106,-119,0,-184,-303,0,-144,-249,0,-135,-162,0,-115,-135,0,30,30,75,-142,-267,0,-153,-297,0,-167,-291,0,-180,-336,0,-181,-329,0,-151,-288,0,-131,-221,0,-107,-152,0,-181,-308,0,-149,-277,0,-156,-240,0,-134,-146,0,-101,-84,0,32,43,100,-147,-234,0,-162,-261,0,-168,-304,0,-170,-306,0,-158,-298,0,-135,-227,0,-111,-140,0,-161,-280,0,-158,-275,0,-149,-258,0,-129,-173,0,-119,-142,0,-100,-101,0,60,66,100,-148,-207,0,-147,-230,0,-150,-262,0,-142,-227,0,-123,-219,0,-44,-128,0,-169,-266,0,-139,-269,0,-160,-259,0,-141,-183,0,-126,-163,0,-120,-139,0,-89,-130,0,99,99,98,-133,-230,0,-136,-210,0,-124,-195,0,-115,-177,0,-29,-98,0,-166,-277,0,-150,-262,0,-152,-263,0,-146,-214,0,-130,-228,0,-113,-157,0,-92,-133,0,-87,-103,0,155,164,100,-111,-143,0,-100,-159,0,-32,-138,0,3,-15,0,-151,-251,0,-156,-242,0,-149,-242,0,-126,-179,0,-123,-224,0,-109,-158,0,-90,-124,0,-93,-110,0,-4,-23,0,241,241,100,-32,-144,0,-12,-100,0,11,30,100,-137,-186,0,-116,-174,0,-145,-171,0,-112,-149,0,-112,-150,0,-114,-163,0,-91,-134,0,-17,-107,0,6,-57,0,0,0,36,355,359,100,13,-50,0,22,82,100,-117,-163,0,-97,-151,0,-112,-149,0,-96,-131,0,-87,-131,0,-102,-121,0,-28,-127,0,-5,-101,0,-6,-26,0,24,4,0,46,68,100,484,566,100,64,200,100,-100,-62,0,-31,-45,0,-32,-15,0,-19,14,100,-21,-64,0,-18,-52,0,4,-38,0,11,-22,0,25,46,100,16,79,100,53,137,100,113,262,100,468,882,100],"HJBTN":[-83,-71,0,-190,-334,0,-184,-321,0,-179,-309,0,-189,-352,0,-198,-374,0,-200,-366,0,-184,-356,0,-188,-358,0,-175,-328,0,-151,-312,0,-142,-293,0,-116,-157,0,-160,-273,0,-26,-62,0,-174,-320,0,-160,-291,0,-162,-322,0,-182,-332,0,-183,-352,0,-178,-342,0,-171,-342,0,-165,-319,0,-143,-290,0,-138,-271,0,-105,-146,0,-152,-257,0,-122,-222,0,-6,-30,0,-146,-265,0,-153,-312,0,-174,-343,0,-166,-344,0,-183,-343,0,-179,-361,0,-166,-324,0,-154,-306,0,-127,-274,0,-105,-129,0,-137,-235,0,-125,-157,0,-105,-127,0,19,10,0,-141,-256,0,-156,-276,0,-157,-291,0,-159,-301,0,-163,-330,0,-158,-304,0,-135,-277,0,-124,-212,0,-93,-106,0,-164,-297,0,-129,-243,0,-121,-151,0,-104,-125,0,37,44,100,-128,-262,0,-135,-291,0,-145,-283,0,-156,-331,0,-156,-320,0,-131,-283,0,-114,-214,0,-93,-138,0,-163,-301,0,-134,-271,0,-140,-232,0,-121,-134,0,-93,-71,0,34,59,100,-131,-224,0,-142,-253,0,-146,-298,0,-147,-296,0,-138,-293,0,-118,-220,0,-98,-125,0,-143,-272,0,-140,-267,0,-131,-250,0,-114,-162,0,-106,-131,0,-90,-88,0,53,83,100,-126,-196,0,-126,-220,0,-126,-252,0,-121,-219,0,-105,-211,0,-30,-111,0,-148,-258,0,-121,-262,0,-140,-251,0,-122,-172,0,-110,-152,0,-105,-127,0,-75,-119,0,86,116,100,-111,-222,0,-113,-199,0,-103,-186,0,-96,-169,0,-15,-81,0,-145,-270,0,-130,-256,0,-132,-256,0,-127,-204,0,-112,-221,0,-98,-146,0,-78,-123,0,-25,-92,0,130,180,100,-90,-130,0,-82,-151,0,-21,-130,0,15,1,0,-130,-241,0,-134,-232,0,-128,-232,0,-108,-167,0,-105,-215,0,-93,-146,0,-74,-111,0,-76,-97,0,3,-15,0,216,259,100,-27,-127,0,-2,-85,0,18,50,100,-119,-177,0,-100,-166,0,-125,-161,0,-96,-139,0,-96,-141,0,-99,-154,0,-76,-125,0,-8,-97,0,12,-37,0,7,7,10,289,372,100,21,-34,0,14,99,100,-102,-156,0,-83,-144,0,-97,-142,0,-83,-123,0,-75,-123,0,-89,-112,0,-18,-119,0,3,-94,0,2,-18,0,31,19,0,43,83,100,371,563,100,72,213,100,-89,-48,0,-19,-21,0,-19,0,35,-8,27,100,-10,-49,0,-8,-28,0,13,-17,0,21,1,0,24,61,100,5,99,100,60,154,100,130,274,100,499,857,100],"HJSB":[17,-29,0,-73,-244,0,-69,-234,0,-63,-223,0,-73,-255,0,-78,-272,0,-81,-266,0,-67,-257,0,-71,-263,0,-60,-244,0,-41,-228,0,-37,-215,0,-20,-108,0,-52,-199,0,28,-19,0,-63,-233,0,-49,-210,0,-51,-234,0,-65,-239,0,-65,-255,0,-62,-246,0,-55,-251,0,-51,-237,0,-34,-210,0,-35,-197,0,2,-99,0,-46,-186,0,-21,-159,0,42,-8,0,-38,-190,0,-45,-226,0,-60,-248,0,-52,-250,0,-67,-246,0,-65,-266,0,-53,-240,0,-46,-222,0,-24,-200,0,3,-83,0,-32,-168,0,-21,-101,0,-2,-76,0,64,27,0,-35,-181,0,-45,-196,0,-45,-207,0,-45,-214,0,-49,-240,0,-46,-223,0,-26,-199,0,-19,-146,0,12,-63,0,-57,-215,0,-27,-174,0,-18,-95,0,-2,-74,0,81,60,0,-23,-186,0,-29,-209,0,-36,-200,0,-47,-242,0,-46,-235,0,-26,-203,0,-11,-148,0,13,-89,0,-51,-218,0,-28,-195,0,-33,-163,0,-16,-79,0,8,-24,0,85,85,30,-23,-154,0,-32,-174,0,-36,-215,0,-37,-217,0,-33,-210,0,-16,-153,0,11,-76,0,-35,-196,0,-32,-192,0,-25,-178,0,-8,-104,0,-2,-77,0,12,-40,0,108,104,0,-19,-127,0,-19,-150,0,-20,-183,0,-16,-150,0,4,-145,0,23,-61,0,-40,-182,0,-15,-188,0,-32,-176,0,-14,-109,0,-5,-94,0,0,-71,0,24,-67,0,136,136,65,-7,-152,0,-9,-136,0,5,-121,0,10,-106,0,36,-32,0,-38,-196,0,-24,-184,0,-26,-184,0,-19,-138,0,-10,-155,0,6,-90,0,21,-70,0,27,-41,0,169,182,100,13,-76,0,20,-92,0,27,-83,0,61,9,0,-24,-178,0,-29,-169,0,-23,-169,0,-2,-114,0,0,-155,0,11,-96,0,25,-67,0,23,-53,0,45,9,0,223,241,100,27,-79,0,43,-66,0,69,47,0,-15,-119,0,4,-111,0,-21,-104,0,8,-87,0,7,-88,0,5,-99,0,25,-75,0,36,-50,0,53,-10,0,49,13,0,209,331,100,62,-23,0,84,113,100,2,-103,0,18,-94,0,6,-90,0,17,-75,0,24,-75,0,12,-62,0,28,-64,0,45,-48,0,45,-2,0,69,15,0,89,89,46,253,452,100,99,190,100,10,-16,0,29,-2,0,29,16,0,39,42,100,36,-17,0,39,-3,0,56,8,0,64,25,0,78,63,0,72,99,100,118,148,100,128,241,100,320,701,100],"HJBB":[86,5,0,-23,-217,0,-19,-206,0,-15,-196,0,-35,-229,0,-43,-245,0,-38,-239,0,-33,-231,0,-36,-238,0,-27,-216,0,-26,-204,0,-26,-191,0,29,-78,0,-7,-173,0,84,14,0,-28,-207,0,-15,-184,0,-28,-208,0,-28,-212,0,-32,-228,0,-28,-220,0,-31,-226,0,-26,-210,0,-17,-186,0,-16,-172,0,32,-69,0,-1,-160,0,10,-134,0,85,29,0,-8,-164,0,-31,-202,0,-43,-224,0,-37,-225,0,-30,-220,0,-45,-243,0,-31,-214,0,-28,-198,0,-22,-177,0,40,-53,0,8,-141,0,49,-72,0,59,-48,0,99,60,0,-6,-156,0,-13,-170,0,-15,-181,0,-15,-188,0,-28,-216,0,-23,-197,0,-15,-175,0,13,-121,0,50,-33,0,-23,-190,0,-1,-149,0,49,-66,0,56,-46,0,113,100,0,-13,-162,0,-23,-185,0,-12,-175,0,-37,-219,0,-32,-209,0,-21,-180,0,9,-123,0,33,-60,0,-21,-192,0,-13,-171,0,4,-137,0,57,-50,0,89,7,0,116,116,29,11,-127,0,0,-149,0,-24,-192,0,-26,-191,0,-27,-188,0,4,-128,0,38,-46,0,-5,-170,0,-4,-165,0,-2,-153,0,44,-75,0,56,-48,0,77,-10,0,126,137,100,31,-99,0,18,-124,0,-5,-157,0,13,-125,0,8,-121,0,51,-29,0,4,-156,0,-4,-163,0,4,-150,0,44,-80,0,48,-65,0,58,-43,0,57,-40,0,138,165,100,10,-129,0,20,-110,0,26,-97,0,28,-82,0,73,-4,0,-5,-171,0,-1,-160,0,-3,-160,0,28,-111,0,9,-131,0,49,-63,0,58,-44,0,73,-15,0,160,207,100,55,-49,0,39,-68,0,47,-49,0,100,36,0,3,-151,0,7,-142,0,3,-143,0,40,-86,0,9,-129,0,45,-69,0,60,-40,0,64,-27,0,100,36,0,184,268,100,44,-56,0,60,-23,0,116,78,0,36,-92,0,39,-85,0,41,-77,0,50,-60,0,47,-62,0,38,-73,0,51,-49,0,61,-25,0,86,20,0,101,45,0,217,356,100,79,9,0,131,144,100,37,-78,0,40,-69,0,40,-65,0,48,-49,0,45,-50,0,52,-36,0,50,-39,0,57,-18,0,86,20,0,98,42,0,125,126,100,259,471,100,166,221,100,79,17,0,85,31,0,94,48,0,107,73,0,70,14,0,75,26,0,83,37,0,95,53,0,120,95,0,135,136,100,149,178,100,188,269,100,311,707,100],"COBTN":[-83,-18,0,-201,-329,0,-196,-317,0,-192,-312,0,-202,-357,0,-210,-380,0,-213,-364,0,-196,-348,0,-200,-349,0,-184,-330,0,-160,-299,0,-145,-260,0,-115,-139,0,-169,-266,0,-16,-16,0,-185,-317,0,-172,-293,0,-174,-326,0,-194,-338,0,-195,-350,0,-189,-335,0,-183,-333,0,-174,-322,0,-152,-278,0,-141,-239,0,-105,-128,0,-161,-251,0,-129,-215,0,0,-5,0,-156,-268,0,-164,-316,0,-184,-350,0,-177,-342,0,-195,-339,0,-191,-354,0,-175,-328,0,-163,-296,0,-129,-243,0,-105,-113,0,-147,-234,0,-135,-158,0,-113,-127,0,25,25,5,-154,-266,0,-167,-288,0,-169,-296,0,-171,-302,0,-176,-328,0,-169,-314,0,-145,-273,0,-128,-186,0,-93,-92,0,-175,-299,0,-139,-243,0,-130,-154,0,-114,-133,0,42,60,100,-137,-272,0,-145,-294,0,-155,-283,0,-168,-329,0,-166,-329,0,-140,-277,0,-117,-185,0,-91,-123,0,-172,-304,0,-143,-272,0,-148,-236,0,-130,-144,0,-101,-80,0,42,76,100,-139,-228,0,-150,-253,0,-156,-295,0,-155,-305,0,-146,-288,0,-118,-189,0,-92,-111,0,-152,-266,0,-149,-262,0,-139,-246,0,-123,-165,0,-114,-134,0,-96,-91,0,67,113,100,-134,-192,0,-134,-209,0,-133,-254,0,-128,-205,0,-103,-169,0,-18,-97,0,-157,-249,0,-128,-251,0,-149,-244,0,-131,-171,0,-118,-152,0,-111,-126,0,-79,-111,0,129,150,100,-118,-207,0,-120,-202,0,-108,-171,0,-95,-131,0,-3,-22,0,-154,-258,0,-139,-243,0,-141,-245,0,-137,-200,0,-122,-215,0,-105,-141,0,-83,-110,0,-15,-77,0,181,219,100,-97,-126,0,-85,-123,0,-9,-87,0,24,49,100,-137,-240,0,-142,-232,0,-134,-233,0,-117,-174,0,-113,-220,0,-99,-152,0,-20,-113,0,-79,-100,0,7,7,61,288,307,100,-15,-101,0,10,-61,0,22,84,100,-126,-163,0,-106,-152,0,-132,-152,0,-104,-133,0,-103,-135,0,-105,-147,0,-79,-109,0,-1,-81,0,20,3,0,14,44,100,404,417,100,33,33,15,47,132,100,-103,-122,0,-83,-111,0,-98,-111,0,-86,-96,0,-20,-93,0,-88,-81,0,-6,-78,0,16,-57,0,12,34,100,40,68,100,51,124,100,467,622,100,127,243,100,-87,-11,0,-13,8,100,-14,24,100,-4,48,100,-1,-16,0,4,-2,0,27,19,0,30,41,100,30,103,100,26,135,100,111,190,100,195,307,100,588,901,100],"COSB":[24,-18,0,-74,-261,0,-70,-251,0,-66,-246,0,-74,-283,0,-79,-301,0,-80,-286,0,-68,-275,0,-70,-278,0,-60,-254,0,-40,-237,0,-29,-203,0,3,-90,0,-53,-212,0,36,-14,0,-63,-253,0,-52,-233,0,-54,-260,0,-68,-267,0,-67,-276,0,-62,-264,0,-56,-266,0,-51,-248,0,-33,-219,0,-27,-185,0,9,-82,0,-47,-200,0,-20,-172,0,48,-10,0,-41,-212,0,-47,-254,0,-61,-279,0,-52,-272,0,-67,-266,0,-64,-284,0,-52,-254,0,-43,-234,0,-17,-190,0,11,-67,0,-34,-185,0,-23,-116,0,0,-90,0,72,24,0,-40,-211,0,-49,-227,0,-48,-231,0,-48,-236,0,-52,-261,0,-47,-241,0,-28,-214,0,-14,-137,0,19,-44,0,-58,-239,0,-29,-194,0,-20,-112,0,-3,-95,0,91,62,0,-27,-216,0,-31,-233,0,-38,-221,0,-48,-263,0,-46,-254,0,-26,-219,0,3,-136,0,22,-70,0,-54,-241,0,-30,-218,0,-37,-185,0,-19,-101,0,7,-40,0,97,85,0,-24,-173,0,-34,-194,0,-38,-234,0,-38,-234,0,-31,-226,0,1,-138,0,21,-56,0,-36,-209,0,-32,-206,0,-25,-194,0,-8,-120,0,0,-90,0,14,-50,0,122,122,56,-17,-136,0,-16,-158,0,-17,-189,0,-13,-150,0,16,-119,0,37,-38,0,-40,-193,0,-13,-199,0,-32,-189,0,-13,-123,0,-4,-105,0,3,-82,0,30,-70,0,148,151,100,1,-158,0,-1,-142,0,10,-121,0,22,-83,0,49,-13,0,-39,-205,0,-24,-194,0,-26,-196,0,-20,-154,0,-10,-169,0,8,-101,0,26,-73,0,32,-42,0,194,209,100,16,-77,0,28,-83,0,40,-45,0,76,53,0,-23,-182,0,-28,-175,0,-21,-176,0,0,-123,0,3,-165,0,14,-102,0,32,-65,0,28,-53,0,49,11,0,255,277,100,37,-57,0,55,-14,0,84,100,100,-13,-119,0,9,-111,0,-19,-107,0,11,-93,0,10,-93,0,8,-104,0,32,-69,0,44,-44,0,62,6,0,60,58,0,231,372,100,75,29,0,97,133,100,11,-83,0,28,-75,0,16,-74,0,25,-61,0,34,-58,0,22,-42,0,41,-35,0,58,-22,0,58,52,0,83,83,41,101,130,100,272,517,100,114,220,100,18,11,0,38,22,0,38,43,100,48,69,100,47,5,0,51,20,0,71,37,0,77,49,0,92,109,100,88,137,100,114,176,100,143,274,100,336,742,100],"COBB":[99,32,0,-17,-199,0,-13,-190,0,-11,-186,0,-32,-221,0,-39,-238,0,-31,-224,0,-26,-214,0,-29,-213,0,-19,-197,0,-18,-175,0,-10,-148,0,45,-42,0,0,-155,0,94,35,0,-23,-193,0,-11,-175,0,-25,-201,0,-24,-206,0,-26,-214,0,-21,-203,0,-24,-202,0,-18,-192,0,-8,-158,0,0,-130,0,47,-34,0,5,-143,0,16,-118,0,94,45,0,-4,-156,0,-28,-196,0,-40,-219,0,-31,-212,0,-23,-205,0,-40,-219,0,-25,-197,0,-21,-172,0,-7,-136,0,55,-20,0,13,-131,0,54,-63,0,64,-39,0,107,81,0,-5,-156,0,-11,-170,0,-10,-174,0,-10,-178,0,-24,-199,0,-18,-187,0,-9,-154,0,28,-84,0,65,-1,0,-19,-181,0,4,-140,0,54,-59,0,59,-44,0,122,111,0,-12,-162,0,-19,-179,0,-7,-165,0,-32,-201,0,-28,-199,0,-15,-159,0,25,-84,0,51,-27,0,-16,-183,0,-9,-163,0,8,-129,0,60,-48,0,93,8,0,128,128,78,17,-120,0,6,-139,0,-19,-174,0,-20,-181,0,-20,-166,0,22,-86,0,60,-13,0,3,-154,0,4,-150,0,5,-139,0,50,-68,0,62,-41,0,84,-3,0,140,156,100,41,-84,0,28,-101,0,4,-139,0,25,-92,0,31,-68,0,76,10,0,13,-137,0,4,-146,0,11,-134,0,51,-70,0,55,-55,0,66,-33,0,68,-24,0,150,182,100,20,-104,0,29,-94,0,38,-65,0,50,-34,0,94,20,0,3,-146,0,7,-137,0,4,-137,0,34,-96,0,14,-114,0,56,-49,0,69,-23,0,84,6,0,171,239,100,66,-28,0,54,-26,0,70,15,0,121,102,0,12,-131,0,15,-123,0,11,-125,0,46,-73,0,15,-117,0,53,-55,0,71,-21,0,74,-10,0,110,54,0,195,309,100,63,-10,0,80,36,0,134,137,100,47,-61,0,49,-55,0,51,-49,0,58,-37,0,55,-39,0,47,-49,0,64,-17,0,74,6,0,101,58,0,120,101,0,227,397,100,96,96,37,146,165,100,56,-34,0,58,-28,0,58,-24,0,64,-13,0,62,-12,0,72,5,0,73,11,0,80,27,0,109,95,0,119,122,100,142,172,100,265,538,100,176,248,100,95,52,0,102,65,0,110,81,0,123,112,0,88,46,0,96,55,0,107,80,0,116,91,0,141,147,100,153,175,100,164,209,100,197,300,100,312,743,100],"BTNSB":[29,-8,0,-78,-292,0,-74,-280,0,-67,-271,0,-76,-311,0,-82,-332,0,-82,-317,0,-69,-303,0,-69,-296,0,-59,-279,0,-40,-256,0,-27,-216,0,10,-89,0,-57,-237,0,42,-6,0,-65,-283,0,-52,-257,0,-55,-287,0,-70,-295,0,-68,-306,0,-64,-293,0,-54,-284,0,-49,-273,0,-32,-238,0,-24,-196,0,18,-80,0,-50,-223,0,-24,-193,0,56,4,0,-41,-234,0,-47,-278,0,-62,-306,0,-53,-299,0,-68,-294,0,-62,-303,0,-50,-278,0,-42,-253,0,-1,-201,0,19,-63,0,-36,-204,0,-27,-131,0,1,-103,0,83,47,0,-37,-228,0,-48,-247,0,-47,-253,0,-46,-258,0,-47,-274,0,-43,-260,0,-24,-225,0,2,-136,0,30,-38,0,-59,-263,0,-31,-215,0,-24,-126,0,1,-104,0,103,92,0,-27,-235,0,-30,-254,0,-36,-240,0,-44,-275,0,-42,-273,0,-23,-229,0,11,-135,0,34,-66,0,-56,-266,0,-33,-240,0,-37,-205,0,-22,-112,0,10,-49,0,102,114,100,-26,-191,0,-34,-212,0,-35,-244,0,-34,-251,0,-28,-235,0,9,-138,0,32,-49,0,-39,-232,0,-35,-230,0,-28,-215,0,-4,-133,0,3,-102,0,16,-60,0,123,145,100,-18,-150,0,-10,-161,0,-10,-203,0,-1,-157,0,24,-123,0,50,-37,0,-43,-215,0,-17,-222,0,-34,-211,0,-12,-137,0,1,-117,0,5,-94,0,34,-79,0,173,181,100,7,-165,0,5,-157,0,17,-122,0,32,-77,0,63,7,0,-38,-216,0,-24,-205,0,-25,-206,0,-18,-156,0,2,-173,0,13,-100,0,33,-70,0,39,-42,0,225,244,100,24,-78,0,37,-70,0,53,-34,0,87,99,100,-23,-199,0,-28,-193,0,-20,-194,0,6,-131,0,10,-176,0,21,-108,0,39,-71,0,35,-63,0,58,16,0,290,315,100,47,-52,0,67,-16,0,92,125,100,-8,-128,0,12,-120,0,-20,-117,0,16,-95,0,16,-94,0,14,-104,0,39,-70,0,51,-41,0,72,24,0,69,80,100,241,411,100,87,38,0,91,163,100,15,-84,0,33,-75,0,20,-74,0,33,-55,0,42,-51,0,29,-36,0,50,-33,0,70,-14,0,70,75,100,94,99,100,105,152,100,284,582,100,123,249,100,27,27,56,48,43,0,49,62,100,60,90,100,60,9,0,64,32,0,84,60,0,91,91,65,96,143,100,88,170,100,123,213,100,152,309,100,348,799,100],"BTNBB":[110,59,0,-14,-201,0,-9,-190,0,-6,-182,0,-27,-219,0,-35,-237,0,-27,-222,0,-21,-214,0,-22,-202,0,-12,-186,0,-11,-169,0,-1,-137,0,62,-20,0,3,-155,0,106,60,0,-19,-196,0,-5,-172,0,-20,-200,0,-19,-205,0,-21,-213,0,-17,-204,0,-17,-192,0,-11,-182,0,-2,-151,0,10,-117,0,66,-12,0,9,-142,0,20,-117,0,107,74,0,1,-152,0,-23,-193,0,-36,-218,0,-27,-210,0,-18,-204,0,-33,-210,0,-18,-187,0,-14,-165,0,3,-123,0,74,6,0,19,-124,0,61,-54,0,71,-30,0,122,117,0,3,-146,0,-4,-162,0,-3,-166,0,-3,-172,0,-15,-183,0,-8,-170,0,1,-139,0,43,-59,0,86,29,0,-14,-178,0,9,-136,0,61,-49,0,68,-30,0,138,150,100,-4,-154,0,-12,-171,0,1,-157,0,-23,-186,0,-18,-182,0,-5,-144,0,40,-58,0,72,3,0,-11,-180,0,-4,-160,0,14,-124,0,69,-35,0,102,24,0,143,166,100,24,-109,0,14,-130,0,-9,-157,0,-10,-162,0,-10,-149,0,36,-61,0,80,18,0,8,-149,0,9,-147,0,11,-134,0,58,-55,0,71,-26,0,93,13,0,154,194,100,50,-69,0,40,-78,0,14,-119,0,36,-73,0,46,-47,0,95,33,0,18,-133,0,9,-144,0,17,-130,0,59,-58,0,64,-41,0,75,-18,0,77,-8,0,165,219,100,30,-85,0,40,-75,0,51,-46,0,69,-12,0,114,85,0,11,-132,0,15,-123,0,12,-124,0,45,-75,0,26,-93,0,68,-23,0,81,2,0,95,30,0,184,276,100,79,0,0,70,-1,0,89,40,0,137,156,100,20,-117,0,23,-110,0,20,-111,0,58,-52,0,26,-95,0,65,-31,0,83,3,0,84,12,0,124,101,0,204,340,100,77,16,0,97,56,0,146,180,100,55,-48,0,58,-42,0,60,-36,0,69,-18,0,67,-16,0,60,-25,0,76,5,0,87,26,0,117,98,0,134,137,100,234,420,100,112,112,64,158,206,100,67,-13,0,70,-6,0,70,-3,0,79,14,0,77,17,0,87,35,0,89,35,0,99,51,0,128,128,100,135,150,100,157,195,100,271,554,100,185,274,100,113,76,0,120,101,0,129,120,0,143,146,100,109,87,0,117,102,0,126,118,0,136,137,100,156,194,100,165,220,100,175,248,100,206,327,100,314,735,100],"SBBB":[130,142,100,8,-102,0,14,-92,0,16,-87,0,-6,-118,0,-14,-132,0,-6,-117,0,2,-105,0,3,-96,0,17,-77,0,23,-67,0,35,-43,0,96,59,0,26,-61,0,126,140,100,2,-98,0,15,-80,0,1,-102,0,3,-103,0,0,-110,0,6,-97,0,8,-88,0,17,-74,0,32,-52,0,46,-27,0,99,65,0,33,-48,0,43,-28,0,127,151,100,23,-62,0,-2,-96,0,-15,-115,0,-6,-107,0,5,-96,0,-10,-104,0,11,-78,0,19,-64,0,39,-30,0,107,99,0,42,-36,0,82,23,0,93,43,0,140,178,100,24,-56,0,18,-67,0,18,-69,0,20,-69,0,9,-80,0,21,-63,0,35,-41,0,81,24,0,119,119,81,9,-81,0,32,-44,0,85,30,0,89,43,0,155,207,100,19,-58,0,9,-72,0,25,-54,0,1,-83,0,11,-75,0,30,-45,0,78,24,0,105,103,0,12,-79,0,19,-63,0,39,-30,0,91,42,0,123,117,0,159,223,100,48,-16,0,39,-29,0,16,-56,0,20,-56,0,25,-50,0,76,22,0,111,118,100,32,-50,0,32,-50,0,34,-38,0,80,28,0,94,54,0,114,110,0,170,247,100,75,24,0,68,13,0,48,-18,0,75,17,0,88,32,0,124,137,100,44,-31,0,34,-42,0,43,-30,0,83,30,0,88,46,0,99,65,0,100,96,0,180,276,100,62,10,0,76,24,0,90,41,0,109,56,0,138,160,100,38,-33,0,42,-26,0,39,-26,0,71,16,0,53,1,0,94,59,0,107,102,0,122,129,100,195,321,100,113,104,0,105,94,0,124,122,0,155,201,100,51,-15,0,53,-9,0,50,-10,0,87,39,0,57,3,0,95,57,0,113,106,0,117,117,21,151,174,100,211,391,100,111,111,11,130,139,100,162,222,100,90,39,0,91,43,0,94,49,0,103,63,0,101,82,0,94,57,0,111,102,0,123,123,96,146,168,100,160,195,100,233,465,100,142,164,100,169,253,100,102,63,0,104,68,0,105,90,0,113,106,0,113,107,0,122,121,0,126,121,0,134,138,100,157,186,100,162,202,100,179,233,100,259,576,100,190,310,100,141,155,100,147,165,100,155,180,100,167,200,100,137,156,100,143,169,100,150,182,100,157,198,100,171,238,100,177,257,100,184,285,100,207,352,100,283,674,100]},"80-1":{"HJCO":[-63,-45,0,-214,-366,0,-208,-352,0,-202,-345,0,-218,-392,0,-229,-419,0,-234,-403,0,-213,-385,0,-219,-389,0,-201,-365,0,-170,-333,0,-151,-288,0,-116,-152,0,-173,-293,0,1,-10,0,-195,-349,0,-176,-322,0,-181,-357,0,-208,-374,0,-212,-388,0,-205,-372,0,-199,-372,0,-188,-356,0,-159,-311,0,-147,-267,0,-101,-139,0,-162,-275,0,-122,-234,0,14,-15,0,-156,-291,0,-169,-342,0,-196,-381,0,-189,-373,0,-213,-375,0,-208,-393,0,-190,-361,0,-173,-330,0,-132,-268,0,-103,-124,0,-143,-255,0,-127,-177,0,-99,-140,0,46,46,17,-154,-288,0,-171,-314,0,-176,-323,0,-181,-332,0,-187,-364,0,-181,-345,0,-150,-302,0,-128,-210,0,-87,-98,0,-182,-326,0,-134,-264,0,-124,-170,0,-102,-145,0,73,84,100,-136,-290,0,-147,-316,0,-163,-308,0,-180,-361,0,-180,-360,0,-145,-306,0,-116,-206,0,-88,-129,0,-179,-332,0,-141,-294,0,-149,-257,0,-124,-162,0,-87,-91,0,75,102,100,-140,-249,0,-157,-277,0,-164,-324,0,-166,-334,0,-153,-318,0,-119,-211,0,-91,-112,0,-154,-290,0,-150,-287,0,-139,-267,0,-115,-182,0,-106,-147,0,-83,-102,0,103,144,100,-137,-212,0,-137,-233,0,-139,-276,0,-132,-231,0,-101,-188,0,-8,-89,0,-161,-274,0,-126,-273,0,-152,-268,0,-129,-191,0,-113,-167,0,-104,-141,0,3,-118,0,184,187,100,-119,-227,0,-123,-221,0,-108,-192,0,-24,-164,0,8,-5,0,-159,-285,0,-140,-270,0,-143,-270,0,-136,-225,0,-119,-234,0,-98,-158,0,-19,-120,0,4,-86,0,248,262,100,-94,-142,0,-10,-146,0,6,-99,0,44,71,100,-139,-262,0,-146,-256,0,-136,-254,0,-112,-193,0,-109,-236,0,-92,-167,0,3,-122,0,-10,-108,0,29,-20,0,348,361,100,4,-120,0,29,-61,0,49,110,100,-123,-186,0,-99,-173,0,-133,-175,0,-95,-152,0,-96,-152,0,-99,-167,0,-8,-122,0,18,-89,0,44,-15,0,36,49,100,485,487,100,58,8,0,58,165,100,-96,-139,0,-35,-124,0,-89,-126,0,-30,-109,0,4,-108,0,-78,-94,0,12,-89,0,38,-56,0,34,40,100,69,78,100,87,137,100,471,732,100,134,293,100,-78,-11,0,1,12,100,-3,28,100,12,58,100,15,-34,0,20,12,0,48,43,0,51,68,100,62,135,100,53,166,100,122,232,100,196,366,100,611,1054,100],"HJBTN":[-2,1,100,-197,-363,0,-190,-348,0,-185,-341,0,-198,-389,0,-208,-416,0,-210,-399,0,-191,-381,0,-195,-387,0,-179,-360,0,-151,-329,0,-134,-287,0,-98,-144,0,-160,-290,0,12,5,0,-178,-347,0,-161,-319,0,-165,-354,0,-189,-370,0,-191,-383,0,-184,-368,0,-176,-369,0,-166,-351,0,-141,-307,0,-130,-264,0,-85,-130,0,-150,-272,0,-114,-230,0,26,18,0,-143,-287,0,-154,-340,0,-177,-379,0,-169,-370,0,-190,-370,0,-184,-392,0,-168,-356,0,-154,-326,0,-116,-266,0,-86,-115,0,-132,-251,0,-119,-170,0,-93,-132,0,55,61,100,-141,-285,0,-156,-310,0,-158,-319,0,-161,-327,0,-166,-361,0,-159,-340,0,-133,-298,0,-113,-205,0,-15,-89,0,-167,-323,0,-124,-260,0,-114,-163,0,-95,-138,0,81,105,100,-124,-287,0,-132,-312,0,-145,-303,0,-158,-360,0,-158,-356,0,-129,-302,0,-101,-201,0,-11,-128,0,-164,-328,0,-129,-291,0,-136,-251,0,-114,-152,0,-20,-81,0,85,124,100,-126,-241,0,-139,-270,0,-144,-321,0,-145,-328,0,-135,-314,0,-103,-205,0,-15,-111,0,-140,-285,0,-136,-282,0,-126,-262,0,-105,-173,0,-96,-138,0,-11,-90,0,124,167,100,-120,-202,0,-119,-225,0,-119,-269,0,-115,-222,0,-86,-182,0,9,-71,0,-146,-268,0,-113,-268,0,-136,-261,0,-116,-182,0,-101,-158,0,-93,-130,0,13,-108,0,187,210,100,-102,-220,0,-104,-212,0,-92,-183,0,-6,-139,0,25,14,0,-142,-281,0,-125,-266,0,-126,-266,0,-121,-218,0,-105,-231,0,-86,-149,0,8,-112,0,14,-75,0,267,286,100,-11,-131,0,3,-131,0,19,-91,0,50,94,100,-123,-256,0,-129,-250,0,-120,-248,0,-99,-184,0,-95,-231,0,-20,-157,0,14,-110,0,9,-97,0,38,21,0,371,385,100,17,-109,0,41,-54,0,56,136,100,-111,-178,0,-88,-165,0,-118,-166,0,-85,-143,0,-85,-145,0,-87,-158,0,10,-112,0,28,-80,0,53,-10,0,45,63,100,499,507,100,68,27,0,101,189,100,-85,-133,0,5,-118,0,-23,-119,0,2,-102,0,14,-97,0,-4,-85,0,23,-81,0,48,-52,0,42,50,100,74,90,100,92,151,100,578,730,100,194,306,100,-13,1,100,13,24,100,10,40,100,23,70,100,29,2,0,34,30,0,59,63,100,58,89,100,67,158,100,74,193,100,178,254,100,272,379,100,717,1033,100],"HJSB":[54,9,0,-54,-273,0,-48,-261,0,-43,-255,0,-53,-296,0,-60,-318,0,-60,-301,0,-44,-286,0,-48,-293,0,-35,-266,0,-9,-243,0,7,-203,0,28,-76,0,-29,-217,0,68,13,0,-40,-263,0,-25,-240,0,-28,-271,0,-45,-280,0,-43,-290,0,-38,-276,0,-30,-280,0,-24,-260,0,2,-225,0,10,-183,0,38,-66,0,-20,-201,0,12,-171,0,82,21,0,-10,-215,0,-18,-261,0,-36,-291,0,-25,-282,0,-43,-276,0,-40,-298,0,-25,-264,0,-13,-240,0,21,-188,0,38,-50,0,-4,-185,0,6,-109,0,27,-79,0,110,61,0,-8,-213,0,-21,-233,0,-19,-238,0,-18,-243,0,-23,-273,0,-18,-250,0,8,-217,0,21,-129,0,49,-26,0,-34,-245,0,3,-196,0,10,-103,0,24,-84,0,132,101,0,7,-219,0,3,-238,0,-4,-225,0,-19,-274,0,-16,-264,0,10,-222,0,32,-128,0,53,-55,0,-29,-249,0,3,-223,0,-5,-185,0,10,-92,0,34,-26,0,139,123,0,7,-173,0,-1,-196,0,-5,-243,0,-4,-243,0,6,-232,0,29,-131,0,51,-48,0,-6,-213,0,-2,-210,0,8,-194,0,21,-113,0,26,-81,0,42,-37,0,167,169,99,14,-133,0,14,-159,0,16,-193,0,20,-149,0,47,-110,0,71,-15,0,-11,-195,0,20,-202,0,0,-190,0,16,-118,0,24,-97,0,30,-72,0,61,-58,0,194,206,100,29,-158,0,27,-141,0,39,-116,0,53,-69,0,84,23,0,-8,-210,0,7,-199,0,7,-198,0,10,-152,0,22,-168,0,35,-94,0,57,-63,0,63,-29,0,248,269,100,45,-70,0,59,-72,0,74,-25,0,115,115,61,9,-184,0,3,-177,0,12,-177,0,27,-118,0,31,-164,0,43,-96,0,63,-56,0,59,-43,0,82,29,0,314,348,100,70,-40,0,91,12,0,123,154,100,18,-112,0,37,-104,0,12,-99,0,39,-83,0,39,-83,0,36,-96,0,63,-58,0,77,-30,0,97,25,0,95,72,0,291,455,100,114,63,0,124,189,100,39,-70,0,59,-60,0,45,-58,0,56,-44,0,66,-40,0,52,-24,0,75,-21,0,95,2,0,94,68,0,122,104,0,142,170,100,338,624,100,159,287,100,48,31,0,71,47,0,72,72,78,83,100,100,82,30,0,87,44,0,110,69,0,116,93,0,128,164,100,116,197,100,160,243,100,192,346,100,411,859,100],"HJBB":[144,71,0,4,-200,0,9,-188,0,12,-183,0,-13,-224,0,-23,-244,0,-13,-227,0,-6,-214,0,-11,-219,0,1,-191,0,3,-176,0,13,-136,0,80,-10,0,24,-149,0,139,75,0,-3,-193,0,12,-171,0,-5,-202,0,-4,-208,0,-7,-218,0,-1,-204,0,-5,-208,0,2,-186,0,14,-158,0,25,-115,0,84,-1,0,31,-135,0,44,-108,0,138,87,0,19,-149,0,-9,-195,0,-24,-222,0,-13,-214,0,-3,-204,0,-23,-226,0,-6,-191,0,-1,-172,0,17,-122,0,92,14,0,41,-120,0,90,-45,0,102,-17,0,154,114,0,20,-148,0,11,-166,0,13,-170,0,13,-174,0,-5,-202,0,3,-178,0,14,-151,0,60,-62,0,105,37,0,2,-178,0,29,-132,0,90,-39,0,96,-23,0,173,162,0,11,-156,0,2,-175,0,16,-158,0,-14,-205,0,-8,-192,0,7,-157,0,57,-61,0,88,9,0,5,-181,0,14,-159,0,34,-119,0,97,-28,0,137,36,0,179,179,40,45,-109,0,32,-129,0,2,-175,0,0,-172,0,0,-166,0,52,-64,0,97,23,0,28,-147,0,29,-145,0,31,-131,0,85,-50,0,100,-19,0,126,24,0,194,210,100,74,-67,0,58,-93,0,29,-125,0,55,-84,0,64,-44,0,117,45,0,40,-128,0,29,-138,0,38,-124,0,86,-53,0,91,-34,0,104,-10,0,107,0,0,205,244,100,49,-95,0,60,-74,0,70,-53,0,86,-4,0,138,79,0,28,-143,0,33,-133,0,29,-133,0,65,-86,0,42,-105,0,92,-32,0,107,-4,0,126,29,0,230,303,100,103,-4,0,89,-11,0,111,44,0,171,162,0,39,-116,0,42,-108,0,38,-109,0,80,-52,0,43,-99,0,88,-31,0,110,7,0,113,19,0,157,89,0,259,377,100,101,24,0,123,77,0,186,206,100,81,-48,0,83,-42,0,86,-33,0,94,-21,0,90,-21,0,81,-34,0,101,2,0,113,27,0,146,84,0,169,132,0,298,474,100,142,139,0,200,238,100,93,-6,0,96,2,0,95,5,0,103,18,0,101,21,0,112,39,0,114,45,0,122,61,0,157,125,0,169,172,100,197,222,100,345,614,100,236,319,100,141,94,0,149,109,0,159,127,0,174,153,0,132,89,0,141,104,0,154,121,0,165,146,0,195,213,100,209,247,100,222,284,100,263,374,100,400,817,100],"COBTN":[1,15,100,-208,-361,0,-201,-346,0,-192,-334,0,-207,-384,0,-219,-412,0,-221,-396,0,-203,-379,0,-204,-371,0,-187,-343,0,-160,-318,0,-139,-268,0,-97,-115,0,-170,-288,0,12,21,100,-189,-347,0,-170,-314,0,-175,-349,0,-200,-370,0,-201,-382,0,-196,-369,0,-184,-356,0,-174,-337,0,-150,-298,0,-136,-249,0,-38,-102,0,-159,-269,0,-123,-228,0,31,39,100,-150,-282,0,-162,-334,0,-188,-376,0,-179,-366,0,-202,-372,0,-193,-379,0,-176,-342,0,-163,-319,0,-121,-249,0,-25,-87,0,-139,-243,0,-125,-169,0,-99,-130,0,60,83,100,-146,-275,0,-163,-303,0,-165,-311,0,-169,-322,0,-172,-342,0,-164,-320,0,-138,-283,0,-115,-185,0,-4,-58,0,-176,-317,0,-133,-256,0,-121,-164,0,-99,-132,0,91,123,100,-131,-280,0,-139,-303,0,-153,-299,0,-165,-341,0,-164,-336,0,-135,-286,0,-104,-180,0,0,-98,0,-173,-323,0,-139,-287,0,-145,-251,0,-120,-150,0,-16,-81,0,97,141,100,-134,-237,0,-149,-270,0,-151,-303,0,-151,-308,0,-142,-296,0,-106,-184,0,-4,-81,0,-149,-279,0,-145,-279,0,-134,-258,0,-110,-167,0,-102,-135,0,-9,-90,0,143,186,100,-128,-200,0,-124,-209,0,-125,-249,0,-121,-208,0,-13,-157,0,20,2,0,-155,-267,0,-123,-266,0,-146,-262,0,-122,-180,0,-108,-158,0,-102,-132,0,15,-104,0,234,243,100,-108,-206,0,-110,-198,0,-39,-166,0,1,-116,0,31,48,100,-149,-265,0,-132,-252,0,-133,-253,0,-125,-201,0,-109,-212,0,-22,-135,0,13,-95,0,18,-64,0,303,330,100,-3,-106,0,11,-100,0,29,-49,0,51,122,100,-129,-238,0,-136,-237,0,-126,-234,0,-102,-165,0,-99,-210,0,-7,-138,0,18,-93,0,13,-84,0,45,44,4,417,420,100,25,-77,0,51,-13,0,64,160,100,-119,-170,0,-96,-157,0,-126,-163,0,-18,-131,0,-20,-132,0,-37,-143,0,14,-97,0,33,-64,0,62,49,0,47,85,100,547,569,100,79,73,0,127,217,100,-22,-117,0,8,-103,0,-13,-106,0,7,-82,0,19,-77,0,1,-68,0,28,-58,0,56,-18,0,45,86,100,74,124,100,103,183,100,629,792,100,222,329,100,-5,26,100,19,51,100,17,66,100,28,98,100,37,43,100,37,63,100,60,96,100,62,124,100,79,186,100,92,214,100,215,283,100,308,404,100,783,1061,100],"COSB":[59,22,0,-63,-298,0,-57,-284,0,-47,-273,0,-60,-319,0,-68,-342,0,-68,-325,0,-52,-311,0,-54,-308,0,-38,-287,0,-7,-265,0,10,-218,0,37,-66,0,-34,-237,0,73,26,0,-48,-289,0,-29,-261,0,-33,-294,0,-53,-305,0,-50,-316,0,-44,-303,0,-32,-297,0,-26,-284,0,2,-248,0,13,-199,0,46,-55,0,-25,-220,0,12,-189,0,89,42,0,-11,-233,0,-23,-283,0,-46,-315,0,-30,-307,0,-51,-304,0,-46,-317,0,-27,-288,0,-15,-264,0,24,-203,0,47,-37,0,-3,-198,0,7,-122,0,28,-89,0,118,89,0,-6,-227,0,-24,-249,0,-21,-255,0,-20,-262,0,-23,-285,0,-16,-268,0,12,-234,0,27,-135,0,60,-10,0,-39,-264,0,4,-213,0,11,-116,0,27,-91,0,141,134,0,9,-234,0,5,-255,0,-3,-243,0,-19,-287,0,-15,-284,0,13,-238,0,37,-133,0,64,-48,0,-34,-268,0,2,-242,0,-5,-203,0,12,-101,0,37,-33,0,145,159,100,9,-188,0,-1,-214,0,0,-252,0,2,-259,0,8,-244,0,35,-135,0,62,-30,0,-6,-230,0,-1,-231,0,8,-213,0,24,-123,0,29,-89,0,43,-46,0,174,199,100,16,-146,0,19,-161,0,21,-207,0,24,-159,0,53,-112,0,82,9,0,-12,-213,0,20,-222,0,0,-210,0,19,-129,0,26,-108,0,31,-84,0,64,-66,0,231,240,100,33,-163,0,31,-155,0,44,-119,0,62,-58,0,97,55,0,-5,-218,0,10,-209,0,10,-209,0,15,-155,0,27,-173,0,40,-94,0,62,-60,0,68,-27,0,291,306,100,52,-70,0,68,-61,0,86,-10,0,123,146,100,12,-198,0,6,-195,0,15,-194,0,33,-126,0,37,-175,0,48,-102,0,68,-61,0,64,-50,0,90,35,0,366,379,100,78,-39,0,102,15,0,123,176,100,19,-125,0,39,-118,0,13,-114,0,43,-89,0,43,-89,0,41,-101,0,68,-62,0,83,-28,0,107,42,0,104,100,0,295,484,100,126,73,0,126,218,100,43,-74,0,63,-66,0,49,-64,0,62,-44,0,73,-39,0,59,-24,0,82,-20,0,105,15,0,106,103,0,133,133,96,149,191,100,344,664,100,162,314,100,58,58,5,81,59,0,82,95,100,94,126,100,93,47,0,98,72,0,121,104,0,128,138,100,128,196,100,113,224,100,162,274,100,195,377,100,416,896,100],"COBB":[155,94,0,8,-203,0,14,-190,0,18,-180,0,-8,-224,0,-18,-245,0,-8,-229,0,-2,-217,0,-4,-208,0,8,-191,0,9,-171,0,23,-127,0,98,11,0,28,-150,0,149,93,0,0,-199,0,16,-173,0,-1,-205,0,-1,-213,0,-4,-224,0,2,-210,0,1,-201,0,8,-191,0,19,-156,0,35,-108,0,102,18,0,36,-135,0,47,-111,0,151,109,0,24,-149,0,-5,-197,0,-21,-225,0,-10,-219,0,0,-210,0,-18,-220,0,0,-195,0,4,-170,0,26,-115,0,111,36,0,47,-116,0,96,-42,0,109,-15,0,168,157,0,26,-144,0,17,-163,0,19,-169,0,18,-173,0,4,-190,0,11,-176,0,21,-143,0,73,-47,0,125,61,0,8,-176,0,33,-133,0,96,-38,0,105,-16,0,185,189,100,17,-155,0,7,-174,0,22,-158,0,-7,-193,0,-1,-192,0,15,-148,0,70,-46,0,107,33,0,10,-180,0,18,-161,0,39,-121,0,105,-23,0,145,41,0,192,206,100,51,-108,0,37,-130,0,10,-162,0,9,-169,0,10,-153,0,66,-48,0,118,45,0,33,-147,0,33,-148,0,35,-133,0,92,-46,0,108,-14,0,133,27,0,206,238,100,81,-65,0,68,-76,0,38,-122,0,64,-71,0,78,-33,0,136,63,0,45,-128,0,33,-142,0,43,-127,0,93,-50,0,98,-32,0,111,-8,0,114,3,0,219,275,100,57,-81,0,68,-73,0,82,-35,0,106,18,0,158,105,0,36,-129,0,40,-123,0,36,-123,0,75,-70,0,51,-90,0,102,-14,0,118,14,0,135,45,0,243,340,100,115,11,0,105,22,0,131,69,0,187,204,100,47,-113,0,49,-109,0,45,-110,0,91,-46,0,52,-95,0,99,-24,0,120,12,0,122,22,0,169,105,0,268,409,100,115,42,0,141,82,0,198,230,100,89,-39,0,90,-36,0,93,-29,0,104,-9,0,101,-8,0,93,-18,0,111,15,0,126,46,0,162,118,0,183,174,0,305,501,100,159,159,37,213,267,100,105,8,0,106,13,0,106,16,0,116,34,0,114,38,0,126,57,0,129,58,0,141,80,0,177,171,0,186,198,100,213,250,100,351,652,100,246,342,100,159,114,0,167,125,0,177,144,0,194,189,0,152,108,0,162,142,0,173,161,0,185,191,100,210,249,100,221,278,100,234,313,100,272,399,100,402,848,100],"BTNSB":[62,38,0,-69,-297,0,-64,-285,0,-58,-278,0,-68,-322,0,-76,-344,0,-75,-329,0,-60,-310,0,-58,-298,0,-43,-264,0,-3,-238,0,13,-192,0,46,-35,0,-44,-234,0,77,45,0,-55,-286,0,-40,-259,0,-44,-290,0,-60,-301,0,-58,-313,0,-53,-296,0,-40,-281,0,-32,-256,0,5,-215,0,17,-170,0,56,-24,0,-36,-219,0,11,-182,0,95,55,0,-27,-234,0,-34,-281,0,-51,-313,0,-41,-305,0,-57,-299,0,-49,-305,0,-32,-264,0,-8,-236,0,30,-174,0,58,-6,0,-10,-199,0,5,-118,0,27,-86,0,128,112,0,-18,-229,0,-36,-249,0,-34,-256,0,-32,-258,0,-32,-272,0,-18,-243,0,16,-202,0,33,-101,0,72,16,0,-49,-265,0,2,-207,0,10,-112,0,25,-90,0,156,168,100,8,-230,0,3,-252,0,-6,-237,0,-28,-273,0,-13,-258,0,17,-206,0,44,-97,0,76,-13,0,-45,-267,0,1,-234,0,-10,-197,0,10,-99,0,37,-27,0,121,189,100,7,-183,0,-2,-205,0,-1,-236,0,2,-231,0,11,-215,0,43,-96,0,73,6,0,-13,-228,0,-3,-224,0,6,-208,0,22,-120,0,28,-86,0,44,-38,0,213,232,100,16,-135,0,22,-139,0,26,-172,0,31,-118,0,64,-64,0,95,50,0,-25,-208,0,20,-210,0,-1,-202,0,18,-122,0,27,-100,0,32,-73,0,66,-53,0,273,281,100,39,-132,0,38,-113,0,55,-71,0,75,-23,0,110,120,100,-7,-204,0,13,-189,0,12,-192,0,17,-138,0,30,-155,0,43,-74,0,68,-36,0,76,5,0,343,351,100,63,-23,0,80,-18,0,100,36,0,120,176,100,15,-172,0,9,-165,0,19,-166,0,37,-96,0,41,-145,0,53,-69,0,77,-24,0,74,-8,0,103,101,0,419,425,100,91,-8,0,116,62,0,116,202,100,24,-95,0,45,-82,0,18,-82,0,51,-56,0,50,-57,0,47,-67,0,79,-19,0,96,16,0,120,89,0,99,142,100,320,531,100,141,118,0,229,243,100,49,-45,0,71,-33,0,56,-33,0,70,-10,0,82,-4,0,68,15,0,95,26,0,119,64,0,102,149,100,124,178,100,146,231,100,372,704,100,177,334,100,68,91,100,92,111,100,91,129,100,93,164,100,106,91,0,107,123,100,125,153,100,124,177,100,133,228,100,127,251,100,283,299,100,211,399,100,436,902,100],"BTNBB":[166,111,0,14,-219,0,19,-208,0,22,-202,0,-4,-245,0,-14,-267,0,-4,-248,0,5,-231,0,6,-216,0,23,-184,0,26,-161,0,40,-119,0,117,42,0,34,-162,0,160,115,0,6,-214,0,22,-189,0,4,-221,0,6,-226,0,3,-236,0,10,-219,0,13,-202,0,24,-178,0,38,-139,0,53,-95,0,121,51,0,41,-148,0,55,-118,0,160,133,0,29,-167,0,0,-215,0,-15,-245,0,-4,-234,0,8,-221,0,-8,-228,0,15,-187,0,21,-160,0,44,-104,0,131,70,0,52,-131,0,103,-45,0,115,-17,0,178,175,0,30,-162,0,23,-180,0,24,-184,0,26,-184,0,14,-195,0,27,-166,0,40,-128,0,95,-23,0,147,97,0,12,-195,0,40,-142,0,103,-39,0,110,-21,0,198,219,100,23,-168,0,13,-188,0,30,-166,0,3,-199,0,14,-182,0,33,-133,0,92,-21,0,129,73,0,15,-196,0,25,-171,0,46,-129,0,112,-24,0,153,47,0,205,239,100,58,-112,0,46,-133,0,21,-164,0,24,-157,0,27,-141,0,89,-23,0,137,82,0,39,-158,0,40,-155,0,42,-141,0,99,-49,0,115,-14,0,142,35,0,221,279,100,92,-59,0,84,-61,0,57,-99,0,89,-37,0,106,7,0,156,144,0,53,-133,0,42,-145,0,51,-130,0,102,-47,0,107,-28,0,121,2,0,124,13,0,236,323,100,76,-59,0,91,-36,0,109,8,0,134,64,0,177,192,100,47,-129,0,52,-118,0,48,-120,0,88,-61,0,64,-86,0,116,1,0,133,35,0,154,77,0,260,389,100,140,56,0,129,59,0,156,108,0,201,245,100,63,-99,0,66,-90,0,61,-94,0,109,-21,0,69,-76,0,117,5,0,141,47,0,145,65,0,192,154,0,283,452,100,137,76,0,164,150,0,210,265,100,109,-15,0,111,-8,0,113,0,0,125,20,0,121,20,0,113,10,0,136,54,0,152,92,0,185,172,0,205,211,100,318,535,100,180,186,100,222,295,100,124,30,0,127,38,0,127,41,0,138,63,0,137,67,0,151,90,0,156,101,0,168,127,0,201,214,100,208,235,100,233,283,100,360,668,100,253,365,100,179,162,0,186,177,0,197,197,100,215,231,100,173,168,0,181,185,100,193,216,100,203,241,100,224,291,100,232,314,100,243,342,100,279,422,100,403,828,100],"SBBB":[204,221,100,49,-61,0,56,-50,0,61,-42,0,31,-80,0,19,-97,0,34,-71,0,45,-56,0,48,-44,0,69,-22,0,82,-7,0,101,29,0,172,168,0,72,-14,0,201,223,100,43,-55,0,62,-31,0,42,-59,0,43,-62,0,42,-62,0,52,-45,0,56,-32,0,71,-17,0,96,11,0,117,48,0,176,176,32,81,-1,0,95,23,0,203,234,100,71,-12,0,38,-52,0,19,-76,0,35,-58,0,50,-45,0,33,-52,0,62,-23,0,78,-3,0,108,43,0,185,189,100,93,15,0,145,81,0,157,103,0,219,264,100,73,-6,0,64,-20,0,68,-15,0,72,-12,0,60,-22,0,77,-3,0,100,25,0,158,106,0,198,213,100,50,-37,0,81,6,0,146,86,0,154,102,0,236,294,100,63,-12,0,55,-20,0,76,1,0,48,-26,0,64,-18,0,93,19,0,155,102,0,181,194,100,53,-37,0,64,-16,0,88,19,0,154,100,0,191,150,0,242,312,100,104,41,0,95,29,0,69,5,0,77,3,0,90,14,0,153,99,0,189,209,100,81,2,0,83,4,0,86,17,0,145,88,0,160,113,0,184,150,0,256,349,100,144,90,0,136,88,0,114,56,0,153,101,0,166,122,0,202,237,100,97,24,0,87,15,0,98,28,0,149,92,0,155,106,0,167,129,0,174,144,0,267,386,100,127,90,0,148,103,0,170,128,0,190,190,76,218,264,100,93,27,0,99,36,0,96,36,0,137,82,0,113,64,0,165,129,0,182,182,65,200,212,100,284,455,100,191,191,0,186,186,51,207,228,100,236,304,100,111,46,0,116,54,0,111,53,0,159,108,0,122,67,0,169,128,0,193,187,0,196,200,100,235,263,100,301,509,100,192,196,100,213,239,100,243,325,100,163,107,0,166,113,0,169,120,0,181,146,0,179,143,0,173,134,0,194,188,0,206,214,100,232,262,100,247,285,100,327,595,100,226,265,100,251,357,100,182,144,0,185,150,0,185,168,0,196,191,0,195,193,0,207,210,100,210,221,100,219,244,100,244,291,100,249,302,100,268,335,100,355,688,100,274,418,100,224,249,100,231,260,100,240,275,100,253,298,100,219,253,100,226,267,100,233,289,100,239,306,100,254,341,100,261,361,100,268,390,100,293,460,100,380,771,100]}}
function preflopReference(g,h){
 if(g.board.length||h.length!==2||g.variant&&g.variant!=='holdem'||g.order.length<5||g.order.length>9)return
 const raises=g.events.filter(e=>e.a==='raise')
 if(raises.length!==1||g.events.some(e=>!['post','fold','raise'].includes(e.a)))return
 const opener=raises[0].i,hero=g.actor
 if(g.high<2*g.bb||g.high>2.4*g.bb||g.bet[hero]>g.bb)return
 const ante=g.events.filter(e=>e.ante)
 if(ante.length&&!(ante.length===1&&ante[0].bba&&ante[0].x===g.bb))return
 const seat=i=>{
  const p=g.order.indexOf(i)
  return ['BTN','SB','BB'][p]||['CO','HJ'][g.order.length-1-p]
 }
 const from=seat(opener),to=seat(hero)
 if(!from||!to)return
 const live=g.order.filter(i=>!g.out[i])
 const stacks=live.map(i=>(g.stacks[i]+g.paid[i])/g.bb)
 const depth=[20,40,80].find(d=>stacks.every(s=>Math.abs(s-d)<=d*.25))
 if(!depth)return
 const row=gtOpenTables[depth+'-'+ante.length]?.[from+to]
 if(!row)return
 const index=handClass(h)*3
 const exact=g.order.length===5&&Math.abs(g.high/g.bb-2.2)<1e-6&&g.order.every(i=>g.stacks[i]+g.paid[i]===depth*g.bb)
 const read=g.dealReads?.[opener]||{}
 const adjustment=Math.max(Math.abs(read.width||0),Math.abs(read.fold||0))
 return {from,to,depth,exact,bba:!!ante.length,call:row[index]/100,raise:row[index+1]/100,
  frequency:row[index+2]/100,weight:(exact?.65:.45)*(1-.75*Math.min(1,adjustment))}
}

let matchupTable
function duelMatchups(){
 if(matchupTable)return matchupTable
 const n=169,pool=deck(),win=new Float64Array(n*n),tie=new Float64Array(n*n)
 const legal=new Uint8Array(n*n)
 const reps=[]
 for(let a=0;a<52;a++)for(let b=0;b<a;b++)reps[handClass([pool[a],pool[b]])]=[a,b]
 let offset=0
 for(let i=0;i<n;i++){
  const [x,y]=reps[i]
  for(let a=0;a<52;a++)if(a!==x&&a!==y)for(let b=0;b<a;b++)if(b!==x&&b!==y)
   legal[i*n+handClass([pool[a],pool[b]])]++
  for(let j=0;j<=i;j++){
   const data=parseInt(duelData.slice(offset,offset+6),16)
   offset+=6
   const t=(data&4095)/4095,w=(data>>12)/4095
   tie[i*n+j]=tie[j*n+i]=t
   win[i*n+j]=i===j?(1-t)/2:w
   win[j*n+i]=1-t-win[i*n+j]
  }
 }
 return matchupTable={legal,win,tie}
}
// Solve a specific shove/fold vs call/fold game. The five outcomes
// are fold, steal, SB win, BB win, and chop. The seats need not have
// the same goal. Counterfactual values condition on card removal.
const duelCache=new Map()
function solveDuel(sb,bb){
 const key=[...sb,...bb].join(',')
 if(duelCache.has(key))return duelCache.get(key)
 const {legal,win,tie}=duelMatchups(),n=169
 const vector=()=>new Float64Array(n)
 const p=vector(),q=vector(),push=vector(),call=vector()
 const rp=vector(),rf=vector(),rc=vector(),rk=vector()
 const jamValue=vector(),callValue=vector()
 jamValue.fill(1225*(sb[1]-sb[0]))
 // Once a hand becomes a pure action, its contribution is constant.
 // Update only changed probabilities, before either side updates regrets.
 const iterations=400
 for(let t=1;t<=iterations;t++){
  for(let i=0;i<n;i++){
   const a=rp[i]+rf[i]?rp[i]/(rp[i]+rf[i]):.5
   const b=rc[i]+rk[i]?rc[i]/(rc[i]+rk[i]):.5
   const dp=a-p[i],dq=b-q[i]
   p[i]=a;q[i]=b
   push[i]+=t*a;call[i]+=t*b
   if(!dp&&!dq)continue
   for(let j=0,k=i;j<n;j++,k+=n){
    // k indexes the responding hand j against the changed hand i.
    const w=win[k],z=tie[k],l=1-w-z
    jamValue[j]+=dq*legal[k]*(w*sb[2]+l*sb[3]+z*sb[4]-sb[1])
    callValue[j]+=dp*legal[k]*(w*bb[3]+l*bb[2]+z*bb[4]-bb[1])
   }
  }
  for(let i=0;i<n;i++){
   rp[i]=Math.max(0,rp[i]+(1-p[i])*jamValue[i])
   rf[i]=Math.max(0,rf[i]-p[i]*jamValue[i])
   rc[i]=Math.max(0,rc[i]+(1-q[i])*callValue[i])
   rk[i]=Math.max(0,rk[i]-q[i]*callValue[i])
  }
 }
 for(const row of [push,call])for(let i=0;i<n;i++){
  const v=row[i]*2/(iterations*(iterations+1))
  row[i]=v<.002?0:v>.998?1:v
 }
 const policy=[push,call]
 if(duelCache.size>=128)duelCache.delete(duelCache.keys().next().value)
 duelCache.set(key,policy)
 return policy
}
function pushFrequency(hand,depth,ante,calling){
 const sb=[-.5,1+ante,depth+ante,-depth,ante/2]
 return solveDuel(sb,sb.map(x=>ante-x))[Number(calling)][handClass(hand)]
}
function duelPolicy(g,sb,bb){
 const a=g.stacks[sb]+g.bet[sb],b=g.stacks[bb]+g.bet[bb],d=Math.min(a,b)
 const dead=sum(g.paid)-g.bet[sb]-g.bet[bb],total=a+b+dead
 const c=g.contest
 const rest=g.stacks.filter((x,i)=>x&&i!==sb&&i!==bb).concat(c?.away||[])
 const prizes=c?.prizes[1]&&rest.length&&rest.length<=13
 const odd=(sb-g.button+g.stacks.length-1)%g.stacks.length<(bb-g.button+g.stacks.length-1)%g.stacks.length
 const outcomes=[a-g.bb/2,a+g.bb+dead,a+d+dead,a-d,a+Math.floor(dead/2)+Number(odd&&dead%2)]
 function pay(seat){
  const icm=prizes&&botGoals.get(c.names[seat])!=='title'
  return outcomes.map(x=>{
   const mine=seat===sb?x:total-x
   return icm?prizeEquity([mine,total-mine,...rest],c.prizes):mine
  })
 }
 return solveDuel(pay(sb),pay(bb))
}
// Unopened non-blind pots. Model one caller at a time in seat order.
// Later replies occur only if everyone ahead folded. Caller ranges use
// the whole shove range; we do not infer the cards of earlier folders.
const openCache=new Map()
function solveOpen(steal,opponents){
 const key=[steal,...opponents.flat()].join(',')
 if(openCache.has(key))return openCache.get(key)
 const n=169,{legal,win,tie}=duelMatchups()
 function seat(pay){
  const vector=()=>new Float64Array(n)
  return {pay,p:vector(),last:vector(),yes:vector(),no:vector(),mean:vector(),
   mass:vector(),won:vector(),split:vector()}
 }
 const opener=seat(),field=opponents.map(seat)
 const v=new Float64Array(n),reach=new Float64Array(n)
 const iterations=96
 function accumulate(s){
  for(let i=0;i<n;i++){
   const delta=s.p[i]-s.last[i]
   if(!delta)continue
   s.last[i]=s.p[i]
   for(let j=0,k=i;j<n;j++,k+=n){
    const prob=legal[k]*delta
    s.mass[j]+=prob;s.won[j]+=prob*win[k];s.split[j]+=prob*tie[k]
   }
  }
 }
 function update(s,k,value,t){
  const p=s.p[k]
  s.mean[k]+=p*t
  s.yes[k]=Math.max(0,s.yes[k]+(1-p)*value)
  s.no[k]=Math.max(0,s.no[k]-p*value)
  s.p[k]=s.yes[k]+s.no[k]?s.yes[k]/(s.yes[k]+s.no[k]):.5
 }
 for(const s of [opener,...field])s.p.fill(.5)
 for(let t=1;t<=iterations;t++){
  accumulate(opener)
  reach.fill(1);v.fill(0)
  for(const s of field){
   accumulate(s)
   const [winOpen,loseOpen,tieOpen,winCall,loseCall,tieCall]=s.pay
   for(let a=0;a<n;a++){
    const m=s.mass[a],w=s.won[a],z=s.split[a]
    v[a]+=reach[a]*(w*winOpen+(m-w-z)*loseOpen+z*tieOpen)/1225
    reach[a]*=1-m/1225
    const cw=opener.won[a],ct=opener.split[a]
    update(s,a,cw*winCall+(opener.mass[a]-cw-ct)*loseCall+ct*tieCall,t)
   }
  }
  for(let a=0;a<n;a++)update(opener,a,v[a]+reach[a]*steal,t)
 }
 const result=[opener,...field].map(s=>s.mean.map(x=>{
  const v=x*2/iterations/(iterations+1)
  return v<.005?0:v>.995?1:v
 }))
 if(openCache.size>=96)openCache.delete(openCache.keys().next().value)
 openCache.set(key,result)
 return result
}
function shortOpen(g,hand){
 if(g.order.length<3)return
 const [,sb,bb]=g.order
 const order=g.order.slice(3).concat(g.button,sb,bb)
 const actions=g.events.filter(e=>e.a!=='post'&&e.a!=='fold')
 const shove=actions[0]
 if(shove&&(actions.length!==1||shove.a!=='raise'||shove.x!==shove.stack))return
 const i=shove?shove.i:g.actor
 if(i===sb||i===bb)return
 const stacks=g.stacks.map((x,k)=>x+g.bet[k]),size=stacks[i]
 if(size<=g.bb||size>10*g.bb||stacks[sb]<=g.bb/2||stacks[bb]<=g.bb)return
 const rivals=order.slice(order.indexOf(i)+1)
 if(rivals.some(k=>!stacks[k]))return
 const paid=g.bet.slice()
 paid[i]=0
 const dead=sum(g.paid)-sum(g.bet)
 const free=sum(paid)+dead
 const behind=stacks.map((x,k)=>x-paid[k])
 const c=g.contest
 const icm=c?.prizes[1]&&g.order.length+c.away.length<=10
 function value(seat,other,x,y){
  if(!icm||botGoals.get(c.names[seat])==='title')return x
  const rest=behind.filter((v,k)=>k!==seat&&k!==other&&v).concat(c.away)
  return prizeEquity([x,y,...rest],c.prizes)
 }
 // Approximate folding the unopened hand by awarding the blinds to BB.
 // Discount waiting by a fraction of the projected forced posts.
 // Reconstruct pre-shove stacks so callers see the same opening policy.
 const wait=value(i,bb,size,behind[bb]+free)
 const winBlinds=value(i,bb,size+free,behind[bb])
 const burden=blindBurden(g,i,size)
 const discount=icm&&botGoals.get(c.names[i])!=='title'?.35:1
 const fold=wait-(winBlinds-wait)*Math.min(.12,burden*.32)*discount
 const steal=winBlinds-fold
 const pay=rivals.map(j=>{
  const risk=Math.min(size,stacks[j]),extra=free-paid[j]
  const total=size+stacks[j]+extra
  const pass=value(j,i,behind[j],size+free)
  const win=size+risk+extra,lose=size-risk
  const distance=k=>(k-g.button+g.stacks.length-1)%g.stacks.length
  const chop=size+Math.floor(extra/2)+Number(extra%2&&distance(i)<distance(j))
  return [win,lose,chop].map(x=>value(i,j,x,total-x)-fold).concat(
   [lose,win,chop].map(x=>value(j,i,total-x,x)-pass))
 })
 const row=shove?1+rivals.indexOf(g.actor):0
 return solveOpen(steal,pay)[row][handClass(hand)]
}
function blindDuel(g,hand,opponent,cost,raise){
 const sb=g.order.length===2?g.button:g.order[1],bb=g.order[2]??g.order[1]
 const calling=g.actor===bb&&opponent===sb
 if(!calling&&!(g.actor===sb&&opponent===bb&&raise))return
 const depth=Math.min(g.stacks[sb]+g.bet[sb],g.stacks[bb]+g.bet[bb])/g.bb
 if(depth>10||depth<=1)return
 const actions=g.events.filter(e=>e.a!=='post'&&e.a!=='fold')
 if(calling){
  if(actions.length!==1||actions[0].i!==sb||actions[0].a!=='raise'||g.stacks[sb]&&cost<g.stacks[bb])return
 }else if(actions.length)return
 return duelPolicy(g,sb,bb)[Number(calling)][handClass(hand)]
}
// One bet left, no raises. Equal prior mass in each strength bucket.
// Solve the two-player zero-sum game in pot units using simultaneous
// regret matching+ and linear averaging. Cache by effective wager.
const riverPolicies=new Map()
function riverPolicy(fraction){
 const key=Math.max(1,Math.min(80,Math.round(fraction*20)))
 if(riverPolicies.has(key))return riverPolicies.get(key)
 const wager=key/20,n=32
 const vector=()=>new Float64Array(n)
 const bet=vector(),call=vector(),betSum=vector(),callSum=vector()
 const rb=vector(),rc=vector(),rf=vector(),rk=vector()
 let weight=0
 for(let t=1;t<=400;t++){
  let bets=0,calls=0
  for(let i=0;i<n;i++){
   bet[i]=rb[i]+rk[i]?rb[i]/(rb[i]+rk[i]):.5
   call[i]=rc[i]+rf[i]?rc[i]/(rc[i]+rf[i]):.5
   bets+=bet[i];calls+=call[i]
   betSum[i]+=t*bet[i];callSum[i]+=t*call[i]
  }
  weight+=t
  // Cumulative mass below each rank, giving half credit for ties.
  let lowerBets=0,lowerCalls=0
  for(let i=0;i<n;i++){
   const winCall=lowerCalls+call[i]/2,winBet=lowerBets+bet[i]/2
   const betGain=(n-calls+winCall*(1+2*wager)-calls*wager-i-.5)/n
   const callGain=(winBet*(1+2*wager)-bets*wager)/n
   rb[i]=Math.max(0,rb[i]+(1-bet[i])*betGain)
   rk[i]=Math.max(0,rk[i]-bet[i]*betGain)
   rc[i]=Math.max(0,rc[i]+(1-call[i])*callGain)
   rf[i]=Math.max(0,rf[i]-call[i]*callGain)
   lowerBets+=bet[i];lowerCalls+=call[i]
  }
 }
 const result={bet:betSum.map(x=>x/weight),call:callSum.map(x=>x/weight)}
 riverPolicies.set(key,result)
 return result
}
// Heads-up Hold'em turn subgame. Sample private ranges from public lines
// and public river chances locally. Never consume the dealing RNG here.
function linePrior(events,seat){
 const line=events.filter(e=>e.i===seat&&e.a!=='post')
 const opened=line.some(e=>!e.b.length&&e.a==='raise')
 const street=line.filter(e=>e.b.length>=3&&e.b.length<5&&e.a!=='fold')
  .map(e=>({...e,category:Math.floor(score(e.b)/15**5)}))
 return pair=>{
  const power=pairPower(pair)
  let weight=opened&&power<.73?.38:1
  for(const e of street){
   const made=shownBand(pair,e.b,e.category)
   if(e.a==='check'){if(made>0)weight*=.74;continue}
   if(made>0)continue
   if(made===0){weight*=e.a==='call'?.95:.58;continue}
   const draw=drawQuality(pair,e.b)
   weight*=draw>=.8?.86:draw?.52:e.a==='call'?.16:.27
  }
  return weight
 }
}
function turnSample(g,h,seats,n=7,count=7){
 const known=g.board
 const pool=deck().filter(c=>!known.includes(c))
 let seed=known.reduce((v,c)=>v*53+ranks.indexOf(c[0])*4+suits.indexOf(c[1]),97)
 const draw=m=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)*m)
 const before=g.events.filter(e=>e.b.length<4)
 const hands=seats.map(seat=>{
  const prior=linePrior(before,seat),rows=[]
  // Stratify by current made strength. Keep weak draws in the range.
  const available=pool.filter(c=>!h.includes(c))
  mix(available,draw)
  let total=0
  for(let k=0;k<available.length;k+=2){
   const pair=available.slice(k,k+2),weight=prior(pair)
   total+=weight
   rows.push({pair,weight,rank:score(pair.concat(known))})
  }
  rows.sort((a,b)=>a.rank-b.rank)
  let j=0,mass=rows[0].weight
  const reps=Array.from({length:n},(_,i)=>{
   while(mass<(i+.5)*total/n)mass+=rows[++j].weight
   return rows[j]
  })
  if(seat===g.actor){
   const rank=score(h.concat(known))
   const below=sum(rows.filter(r=>r.rank<rank).map(r=>r.weight))
   const slot=Math.min(n-1,Math.floor(n*below/total))
   reps[slot]={pair:h,rank}
  }
  return reps.map(r=>r.pair)
 })
 // Stratify river samples by the actor's resulting rank so that
 // common improving cards and blanks both reach the search.
 const runouts=mix(pool.filter(c=>!h.includes(c)),draw)
  .map(card=>({card,rank:score([...known,card,...h])})).sort((a,b)=>a.rank-b.rank)
 const rivers=Array.from({length:count},(_,k)=>runouts[Math.floor((k+.5)*runouts.length/count)].card)
 const ranksBySeat=hands.map(range=>range.map(pair=>rivers.map(c=>
  pair.includes(c)?0:score([...known,c,...pair]))))
 const deals=[]
 for(let a=0;a<n;a++)for(let b=0;b<n;b++){
  if(hands[0][a].some(c=>hands[1][b].includes(c)))continue
  const outcomes=[]
  for(let k=0;k<count;k++){
   const x=ranksBySeat[0][a][k],y=ranksBySeat[1][b][k]
   if(x&&y)outcomes.push([k,x===y?1:x>y?2:0])
  }
  if(outcomes.length)deals.push({a,b,outcomes})
 }
 return {n,count,deals,slot:hands[seats.indexOf(g.actor)].indexOf(h)}
}
// Utilities are relative to the position before turn betting. The
// opponent's objective is modeled from public identity, never cards.
function payoutModel(g,seats,behind,pot){
 const c=g.contest,rest=g.stacks.filter((x,i)=>x&&!seats.includes(i)).concat(c?.away||[])
 const icm=seats.map(i=>!!(c?.prizes[1]&&rest.length&&rest.length<=8&&botGoals.get(c.names[i])==='prize'))
 const cache=new Map()
 function utility(x){
  if(cache.has(x))return cache.get(x)
  const final=[behind[0]+x,behind[1]+pot-x]
  const result=icm.map((use,i)=>use?prizeEquity([final[i],final[1-i],...rest],c.prizes):final[i])
  cache.set(x,result)
  return result
 }
 const base=utility(0)
 const first=g.order?.slice(1).concat(g.button).find(i=>seats.includes(i))
 return {icm,minBet:g.bb||1,odd:first===seats[0],at:x=>utility(x).map((v,i)=>v-base[i])}
}
// Regret matching+ with simultaneous updates. Each public action history
// has a strategy for each private bucket. River nodes are separate for
// each public card. Turn decisions cannot condition on a future card.
function solveTurn(sample,model,pot,cap,sizes,oop,checked,iterations=32){
 const {n,count,deals}=sample,nodes=[]
 function node(player,children){
  const width=children.length
  const vector=()=>new Float64Array(n*width)
  const v={player,children,width,regret:vector(),delta:vector(),policy:vector(),mean:vector()}
  nodes.push(v)
  return v
 }
 const split=model.at(Math.floor(pot/2)+Number(pot%2&&model.odd))
 const showdown=x=>({pay:[model.at(-x),split,model.at(pot+x)]})
 const fold=(bettor,x)=>({fixed:model.at(bettor===0?pot+x:-x)})
 function finish(x){
  const show=showdown(x)
  if(cap<=x)return show
  const end=Math.min(cap,x+Math.max(model.minBet,Math.round((pot+2*x)*.75)))
  const raised=Math.min(cap,x+Math.round((end-x)*2.7))
  const call=showdown(end),reraise=showdown(raised)
  return {rivers:Array.from({length:count},()=>{
   function bet(p){
    const replies=[fold(p,x),call]
    // Allow one river raise with room behind in payout-sensitive games.
    if(raised>end&&model.icm.some(Boolean))replies.push(node(p,[fold(1-p,end),reraise]))
    return node(1-p,replies)
   }
   return node(oop,[node(1-oop,[show,bet(1-oop)]),bet(oop)])
  })}
 }
 function turn(player,pass){
  return node(player,[pass,...sizes.map(x=>node(1-player,[fold(player,0),finish(x)]))])
 }
 const root=turn(0,checked?finish(0):turn(1,finish(0)))
 for(const v of [root,...root.children.slice(1)])v.average=true
 // Child values use two independent utilities. ICM games with players
 // sitting out are not zero sum and carry no equilibrium guarantee.
 let u0=0,u1=0
 function walk(v,a,b,k,outcome,r0,r1){
  const p=v.player,start=(p?b:a)*v.width,reach=p?r0:r1
  let x=0,y=0
  for(let j=0;j<v.width;j++){
   const q=v.policy[start+j]
   // With zero opponent reach and zero action probability neither
   // player's regrets nor the parent value can change on this branch.
   if(!q&&!reach)continue
   let child=v.children[j]
   if(child.rivers)child=child.rivers[k]
   if(child.children)walk(child,a,b,k,outcome,p?r0:r0*q,p?r1*q:r1)
   else{
    const pay=child.fixed||child.pay[outcome]
    u0=pay[0];u1=pay[1]
   }
   x+=q*u0;y+=q*u1
   v.delta[start+j]+=reach*(p?u1:u0)
  }
  for(let j=0;j<v.width;j++)v.delta[start+j]-=reach*(p?y:x)
  u0=x;u1=y
 }
 for(let t=1;t<=iterations;t++){
  for(const v of nodes){
   for(let i=0;i<n*v.width;i+=v.width){
    let total=0
    for(let j=0;j<v.width;j++)total+=v.regret[i+j]
    for(let j=0;j<v.width;j++){
     const q=total?v.regret[i+j]/total:1/v.width
     v.policy[i+j]=q
     // Root and immediate call nodes have no earlier own action.
     if(v.average)v.mean[i+j]+=q*t
    }
   }
  }
  for(const {a,b,outcomes} of deals){
   for(const [k,result] of outcomes)walk(root,a,b,k,result,1,1)
  }
  for(const v of nodes)for(let j=0;j<v.regret.length;j++){
   v.regret[j]=Math.max(0,v.regret[j]+v.delta[j])
   v.delta[j]=0
  }
 }
 const get=v=>Array.from(v.mean.slice(sample.slot*v.width,(sample.slot+1)*v.width),x=>x*2/iterations/(iterations+1))
 return {open:get(root),calls:root.children.slice(1).map(v=>get(v)[1])}
}
// Heads-up Hold'em in a pot that began with a raise. Size raises from
// the pot after calling. Use the same sizes for bluffs and value hands.
function useStreetPlan(g){
 const c=g.contest
 return g.variant==='holdem'&&g.events.some(e=>!e.b.length&&e.a==='raise')&&
  (!c?.prizes[1]||g.order.length+c.away.length>Math.max(15,c.prizes.length+2))
}
function streetSizing(g,target,pot,cost,ip,wet){
 const i=g.actor,bb=g.bb,flop=g.board.length===3
 const cap=Math.min(g.stacks[i]+g.bet[i],g.stacks[target]+g.bet[target])
 const after=pot+cost
 const spr=(cap-g.high)/after
 const big=g.events.filter(e=>!e.b.length&&e.a==='raise').length>=2
 // Round normal wagers to whole blinds, keeping exact effective jams.
 const wager=f=>Math.min(cap,Math.max(bb,Math.round((g.high+f*after)/bb)*bb))
 if(cost){
  const reraised=g.bet[i]>0
  const fraction=big?(flop?.33:1/3):!ip&&flop&&!reraised?.5:2/3
  const to=wager(fraction)
  // Avoid leaving a token river stack. Turn reraises commit sooner.
  const left=cap-to,next=after+2*(to-g.high)
  // With position in a three-bet pot, a small turn raise often
  // leaves less than a pot-sized river bet. Charge draws up front.
  const commit=flop?left<=next*.18:spr<=(big?(ip?1.45:.74):1.1)
  return [commit?cap:to]
 }
 if(flop)return [wager(big?(wet?.5:.2):wet?.75:.33)]
 // Offer both a normal barrel and a polarized overbet when deep.
 // In three-bet pots the lower stack-to-pot ratio favors smaller bets.
 const small=wager(big?.60:.75)
 const large=wager(big?1.1:1.25)
 if(spr<1.35)return [small]
 return [...new Set([small,large])]
}

// Evaluate the private contribution to the hand. A pair on the board
// alone does not protect a bluff catcher against another barrel.
function streetStrength(h,board){
 const rank=c=>ranks.indexOf(c[0])
 const top=Math.max(...board.map(rank))
 const paired=h[0][0]===h[1][0]
 const matched=h.filter(c=>board.some(b=>b[0]===c[0]))
 const made=Math.floor(score(h.concat(board))/15**5)
 const community=Math.floor(score(board)/15**5)
 const strong=made>=3&&made>community||made>=community+2
 const over=paired&&rank(h[0])>top
 const topPair=matched.some(c=>rank(c)===top)
 const kicker=Math.max(...h.map(c=>rank(c)===top?-1:rank(c)))
 return {strong,over,topPair,good:over||topPair&&kicker>=9,
  weakPair:!strong&&!over&&!topPair&&(paired||matched.length>0),
  air:!strong&&!paired&&!matched.length,overs:h.filter(c=>rank(c)>top).length}
}
function turnPlan(g,h,target,cost){
 const i=g.actor,seats=cost?[target,i]:[i,target]
 const pot=sum(g.paid)-g.bet[target]-g.bet[i]
 const behind=seats.map(k=>g.stacks[k]+g.bet[k]),cap=Math.min(...behind)
 if(pot<=0||cap<=g.bb||cost>=cap||g.high>cap)return
 const first=g.order.slice(1).concat(g.button).find(k=>seats.includes(k))
 const oop=seats.indexOf(first),checked=oop===1
 const bet=f=>Math.min(cap,Math.max(g.bb,Math.round(pot*f)))
 const sized=!cost&&useStreetPlan(g)
 const sizes=sized?streetSizing(g,target,pot,0,checked,boardPressure(g.board)):
  [...new Set(cost?[cost,bet(cost<pot*.6?.9:.38)]:[bet(.38),bet(.9)])]
 const model=payoutModel(g,seats,behind,pot)
 const deep=model.icm.some(Boolean)&&pot>=4*g.bb
 const sample=turnSample(g,h,seats,deep?7:5,deep?7:5)
 const mix=solveTurn(sample,model,pot,cap,sizes,oop,checked,deep?40:24)
 return {sizes,...mix,icm:model.icm[seats.indexOf(i)]}
}
// All 990 legal opponent pairs. Grade earlier calls and barrels on
// their own board. Weight missed draws more than unrelated river air.
// Quantiles and physical card removal are distinct: use unweighted
// showdown ranks for bet tendencies, then apply prior street weights.
function riverRange(g,h,seat,cost,pot,raised){
 const board=g.board,hero=score(h.concat(board))
 const pool=deck().filter(c=>!board.includes(c)&&!h.includes(c))
 const prior=linePrior(g.events,seat)
 const turn=board.slice(0,4),rows=[]
 const policy=riverPolicy(cost/Math.max(1,pot-cost))
 const buckets=policy.bet.length
 const barrels=g.events.filter(e=>e.i===seat&&e.a==='raise'&&e.b.length>=3&&e.b.length<5).length
 for(let a=0;a<pool.length;a++)for(let b=0;b<a;b++){
  const pair=[pool[a],pool[b]]
  rows.push({pair,rank:score(pair.concat(board)),weight:prior(pair)})
 }
 rows.sort((a,b)=>a.rank-b.rank)
 let mass=0,wins=0,ties=0,before=0,share=0
 for(let start=0;start<rows.length;){
  let end=start+1
  while(end<rows.length&&rows[end].rank===rows[start].rank)end++
  const q=(start+end)/(2*rows.length)
  const strategy=policy.bet[Math.min(buckets-1,Math.floor(q*buckets))]
  for(let k=start;k<end;k++){
   const {pair,rank,weight}=rows[k]
   const outcome=rank<hero?1:rank===hero?.5:0
   before+=weight;share+=outcome*weight
   // Allow thin bets and deviations from a one-size equilibrium.
   // A check-raise and a third barrel tend to be more polarized.
   const missed=q<.45&&drawQuality(pair,turn)>=.8
   let likelihood=q<.45?.065+strategy*.44+(missed?.22:0):
    q<.72?.10+.22*strategy:.24+.73*strategy
   if(raised&&q<.85)likelihood*=q<.35?.52:.25
   if(barrels>=2&&q<.72&&!missed)likelihood*=.67
   const w=weight*likelihood
   mass+=w
   if(outcome===1)wins+=w
   if(outcome===.5)ties+=w
  }
  start=end
 }
 return {equity:(wins+ties/2)/mass,tie:ties/mass,strength:share/before,
  beaten:rows.at(-1).rank>hero,combos:rows.length}
}
// Fold, win, chop and lose use distinct payout values. A half pot
// can leave a covered player alive, unlike half a win and half a bust.
function riverPrice(g,j,cost,pot,tie){
 const i=g.actor,c=g.contest
 const price=cost/(cost+pot)
 if(!c?.prizes[1]||botGoals.get(c.names[i])!=='prize'||g.order.length+c.away.length>15)return price
 const others=g.stacks.filter((x,k)=>x&&k!==i&&k!==j).concat(c.away)
 if(!others.length)return price
 const behind=g.stacks[i],total=sum(g.paid)+g.stacks[j]
 const payout=net=>prizeEquity([behind+net,total-net,...others],c.prizes)
 const win=payout(pot),lose=payout(-cost),fold=payout(0)
 const distance=k=>(k-g.button+g.stacks.length-1)%g.stacks.length
 const split=payout(Math.floor((pot+cost)/2)+Number((pot+cost)%2&&distance(i)<distance(j))-cost)
 if(win<=lose)return price
 const required=(fold-lose-tie*(split-lose))/(win-lose)+tie/2
 return Math.max(0,Math.min(1,required))
}
const royalFlushScore=score(cards('AsKsQsJsTs'))
function boardPressure(board){
 const values=[...new Set(board.map(c=>ranks.indexOf(c[0])+2))]
 if(values.includes(14))values.push(1)
 const connected=values.some(v=>values.filter(x=>x>=v&&x<v+5).length>=3)
 const suited=board.some(c=>board.filter(x=>x[1]===c[1]).length>=2)
 return connected||suited
}
// Only public pressure and style affect pace. A long pause must not
// identify a particular hand band to a player watching the clock.
function botDelay(g){
 const {cost,discard}=options(g),i=g.actor
 const style=g.types?.[i]??g.profiles?.[i-1]??Math.max(0,i-1)%personalities.length
 const pace=[1.08,.97,1.12,.87,1.15,.95,.91][style]||1
 const pressure=cost&&(cost>=g.stacks[i]*.25||g.board.length===5||cost>g.bb||g.bet[i]>=g.bb)
 const base=discard?420:pressure?950:cost?510:350
 const spread=pressure?2000:cost?540:650
 return Math.round(pace*(base+spread*Math.random()**2))
}
// Count distinct straight ranks, including the wheel. Ignore draws
// available from the board alone and distinguish nut flush draws.
function drawQuality(h,board){
 if(h.length!==2||board.length<3||board.length>4)return 0
 const all=h.concat(board)
 const flush=h.find(c=>all.filter(v=>v[1]===c[1]).length===4)
 const values=new Set(all.map(c=>ranks.indexOf(c[0])+2))
 if(values.has(14))values.add(1)
 const outs=new Set()
 for(let low=1;low<=10;low++){
  const run=[low,low+1,low+2,low+3,low+4]
  const missing=run.filter(v=>!values.has(v))
  if(!missing.length)return 0
  if(missing.length===1&&board.filter(c=>run.includes(ranks.indexOf(c[0])+2)||low===1&&c[0]==='A').length<4)
   outs.add(missing[0]===1?14:missing[0])
 }
 const nut=flush&&h.some(c=>c[1]===flush[1]&&c[0]==='A')
 return Math.min(1.5,(flush?(nut?1.1:.85):0)+Math.min(2,outs.size)*.42)
}
function streetDelay(visible,locked){
 return locked?({3:2150,4:2550,5:3600})[visible]:1150
}
// Full heads-up tables have a button that acts last after the flop.
// Do not transfer these ranges to a small blind after a full table folds.
function headsUpPlan(g,h,depth,raises,price,aggression,bluff,threshold){
 const i=g.actor,button=i===g.button,opponent=g.order.find(j=>j!==i)
 const [a,b]=h.map(c=>ranks.indexOf(c[0])+2).sort((x,y)=>y-x)
 const pair=a===b,suited=h[0][1]===h[1][1],gap=a-b
 const power=pairPower(h),chance=p=>Math.random()<p
 const premium=pair&&a>=11||a===14&&b>=13
 const connected=gap<=2&&a>=5
 const ante=sum(g.events.filter(e=>e.ante).map(e=>e.x))/g.bb
 const bias=(threshold-.66)*.32-Math.min(1,ante)*.05
 const open=g.high/g.bb
 if(!raises&&button){
  // Protect a short-stack limping range with occasional premiums.
  const short=depth<=22
  const defend=pair||suited||connected||power>=.46+bias
  const trap=premium&&chance(short?.22:.06)
  const attack=defend&&!trap&&(premium||power>.74||chance((short?.22:.47)+aggression*.34))
  return {defend,attack,size:g.bb*(short?2:2.15)}
 }
 if(!raises){
  const value=pair&&a>=6||a===14||a>=12&&b>=10
  const attack=value||suited&&connected&&chance(.3+bluff)||a===13&&chance(.18+aggression*.22)
  return {defend:true,attack,size:depth<=15&&value?Infinity:g.bb*(depth<=22?3:3.6)}
 }
 if(raises===1&&!button&&open<=3.5){
  const width=aggressionRead(g,opponent,0)
  const floor=.44+bias+(price-.25)*1.25-width*.065
  const defend=pair||power>=floor||suited&&open<=2.25||connected&&open<=2.5
  const value=pair&&a>=8||a===14&&b>=10||suited&&a===13&&b>=11
  const polar=suited&&(a===14||a===13||connected)||a===14&&b<=5
  let attack=value||defend&&polar&&chance(.12+bluff*.45+width*.09)
  const row=g.rivalStats?.[opponent]?.['holdem/hu/three']
  if(row?.n>=6&&depth>=30&&open<=3&&!value){
   const gap=(row.folds-.55*row.n)/(row.n+8)
   if(gap>.08&&!attack&&(suited||a>=12)&&chance(gap*1.8)){
    attack=true
    recordReason(g,'three',{n:row.n,folds:row.folds})
   }else if(gap<-.08&&attack&&chance(-gap*2))attack=false
  }
  return {defend,attack,size:depth<=21?Infinity:g.high*(depth<35?3.15:3.6)}
 }
 if(raises===1&&button&&open<=4.5){
  // Button limped. Continue in position against an isolation raise.
  return {defend:pair||power>=.59+bias+(price-.3)*.9||suited&&connected,
   attack:premium,size:depth<=28?Infinity:g.high*2.7}
 }
 if(raises===2&&button&&open<=10){
  const defend=pair&&(a>=5||depth>=40)||a===14&&b>=9||a>=12&&b>=10||
   suited&&(a===14||connected&&a>=7||a>=12&&b>=8)||power>=.86+bias+(price-.3)*.8
  const attack=premium||depth<=27&&(pair&&a>=8||a===14&&b>=11)||
   depth>=40&&suited&&a===14&&b<=5&&chance(.10+bluff*.35)
  return {defend,attack,size:depth<=36?Infinity:g.high*2.15}
 }
}
// Estimate forced posts through the next BB, assuming unchanged seating
// and 25 seconds per hand (the same cadence as solo simulated completion).
function blindBurden(g,i,stack=g.stacks[i]){
 const clock=g.blindClock
 if(!clock||g.order.length<3)return 0
 const n=g.order.length,pos=g.order.indexOf(i),hands=(pos-2+n)%n||n
 const bb=hands*25>=clock.left?clock.next:g.bb
 let chips=bb*(clock.bba?2:1)
 for(let k=1;k<=hands;k++)chips+=k*25>=clock.left?clock.nextAnte:clock.ante
 return Math.min(1,chips/stack)/hands
}

// Rank starting hands by equity against a continuing range. Count physical
// combinations (including card removal) and give suited hands a small
// realization bonus. Shared by ring-game bots and the review sampler.
let ringRanks
function ringRank(h){
 if(!ringRanks){
  const {win,tie,legal}=duelMatchups()
  const classes=Array.from({length:169},(_,k)=>{
   const a=Math.floor(k/13),b=k%13
   return {k,n:a===b?6:a>b?4:12,weight:a===b||a>=8&&b>=8||a===12||b===12?1:.18}
  })
  for(const c of classes){
   let equity=0,mass=0
   for(const opp of classes){
    const key=c.k*169+opp.k,w=opp.weight*legal[key]
    equity+=w*(win[key]+tie[key]/2);mass+=w
   }
   c.value=equity/mass+(c.n===4?.035:0)
  }
  ringRanks=[]
  let count=0
  for(const c of classes.sort((a,b)=>b.value-a.value)){
   ringRanks[c.k]=(count+c.n/2)/1326
   count+=c.n
  }
 }
 return ringRanks[handClass(h)]
}
function openWidth(g,i){
 const pos=g.order.indexOf(i)
 const base=g.order.length===2?.70:pos===0?.45:pos===1?.41:pos===2?.32:
  Math.max(.13,.29-.036*(g.order.length-1-pos))
 const read=g.dealReads?.[i]?.width??aggressionRead(g,i,0)
 return Math.min(.8,Math.max(.09,base+read*.18))
}
function priorRange(g,i,e){
 const raises=g.events.filter(a=>!a.b.length&&a.a==='raise'&&a!==e&&g.events.indexOf(a)<g.events.indexOf(e))
 const n=raises.length,open=openWidth(g,i)
 if(e.a==='raise'){
  if(!n)return e.to>6*g.bb&&e.stack>22*g.bb?open*.55:open
  return Math.min(.2,(n===1?.08:n===2?.032:.016)*(e.stack<=18*g.bb?1.5:1)*(1+(g.dealReads?.[i]?.width||0)*.5))
 }
 return n>=2?.07:i===g.order[2]&&e.cost<=2*g.bb?.55:n?.24:.39
}

// Sample hands before runouts. Test prior calls and barrels on the board
// where they happened, so missed draws stay in the river distribution.
function fieldEquity(g,h,seats,trials=96,random=Math.random,onDeal){
 const pool=deck().filter(c=>!h.includes(c)&&!g.board.includes(c))
 const lines=seats.map(i=>g.events.filter(e=>e.i===i&&(e.a==='raise'||e.a==='call'&&e.cost))
  .map(e=>({e,width:!e.b.length?priorRange(g,i,e):0})))
 const river=g.board.length===5,hero=river&&score(h.concat(g.board))
 const rows=[]
 let equity=0
 for(let t=0;t<trials;t++){
  let left=pool.length
  function take(){
   const k=Math.floor(random()*left),card=pool[k]
   pool[k]=pool[--left];pool[left]=card
   return card
  }
  const hands=lines.map(line=>{
   for(let attempt=0;;attempt++){
    const pair=[take(),take()]
    let weight=1
    for(const {e,width} of line){
     if(!e.b.length){
      const rank=ringRank(pair)
      // Allow flats with traps and occasional off-range bluffs.
      if(rank>width)weight*=rank<width*1.35?.22:width*.09
      else if(e.a==='call'&&rank<.03)weight*=.28
     }else{
      const band=shownBand(pair,e.b)
      if(band<0)weight*=drawQuality(pair,e.b)?.78:e.a==='raise'?.24:.12
      else if(!band&&e.x>e.pot*.65)weight*=.55
     }
    }
    if(attempt===(onDeal?64:12)||random()<weight)return pair
    left+=2
   }
  })
  const board=g.board.slice()
  while(board.length<5)board.push(take())
  const mine=hero||score(h.concat(board)),others=hands.map(pair=>score(pair.concat(board)))
  if(onDeal)onDeal(hands,mine,others,board)
  else if(river)rows.push(others)
  if(mine>=Math.max(...others))equity+=1/(1+others.filter(x=>x===mine).length)
 }
 return {equity:equity/trials,rows,hero}
}

// Last to act on the river. Compare checking with two bet sizes on
// identical deals. Model stronger hands calling first, without reraises.
// Cap at the shortest stack so every simulated caller can match the bet.
function riverWager(g,seats,pot,min,max,field){
 const cap=Math.min(max,...seats.map(i=>g.stacks[i]))
 if(cap<min)return 0
 const ranksBySeat=seats.map((_,k)=>field.rows.map(row=>row[k]).sort((a,b)=>a-b))
 let best=pot*(field.equity+.035),size=0
 for(const fraction of [.36,.88]){
  const bet=Math.min(cap,Math.max(min,Math.round(pot*fraction)))
  const cuts=seats.map((i,k)=>{
   const read=rivalAdjustment(g,i,bet,pot,true)
   const fold=Math.min(.93,Math.max(.18,(bet/(bet+pot))**(1/seats.length)+read*.22))
   return ranksBySeat[k][Math.floor(fold*field.rows.length)]
  })
  let total=0
  for(const row of field.rows){
   const calls=row.filter((rank,k)=>rank>=cuts[k])
   if(!calls.length)total+=pot
   else if(Math.max(...calls)>field.hero)total-=bet
   else total+=(pot+bet*(1+calls.length))/(1+calls.filter(x=>x===field.hero).length)-bet
  }
  const gain=total/field.rows.length
  if(gain>best){best=gain;size=bet}
 }
 return size
}

// Deep preflop all-ins. Weight each opponent class by its remaining
// combinations after removing our two cards. Price the actual call,
// including dead money, rather than using one premium-hand cutoff.
function jamShare(h,raises,late,width){
 const {win,tie,legal}=duelMatchups(),offset=169*handClass(h)
 let share=0,total=0
 const loose=Math.max(.05,Math.min(1,(late?.72:.38)+width*.42-(raises-3)*.15))
 for(let k=0;k<169;k++){
  const x=Math.floor(k/13)+2,y=k%13+2
  const a=Math.max(x,y),b=Math.min(x,y),suited=x>y
  let weight=0
  if(a===b)weight=a>=13?1:a===12?.45+loose*.5:a===11?loose*.7:a>=9?loose*.23:0
  else if(a===14&&b===13)weight=suited?.92:.28+loose*.6
  else if(suited&&a===14&&(b>=11||b===5))weight=loose*.32
  else if(suited&&a===13&&b===12)weight=loose*.18
  // A large jump straight to all-in has a wider isolation range
  // than a five-bet after several players have shown strength.
  if(raises<=3){
   const spread=raises===2?1:.54
   if(a===b&&a>=8)weight=Math.max(weight,spread)
   if(a===14&&b>=12)weight=Math.max(weight,suited?spread:spread*.72)
   if(suited&&(a===14&&b>=5||a===13&&b>=10))weight=Math.max(weight,spread*.37)
  }
  const mass=weight*legal[offset+k]
  total+=mass
  share+=mass*(win[offset+k]+tie[offset+k]/2)
 }
 return share/total
}
function humanTurnMs(g){return g.board.length?30000:20000}
function bot(g){
 const i=g.actor,hand=g.hole[i],{cost,raise,min,max}=options(g)
 const pairs=hand.length===3?hand.map((_,k)=>hand.filter((_,j)=>k!==j)):null
 let pick=0
 if(pairs){
  const strength=pairs.map(pair=>{
   if(!g.board.length)return pairPower(pair)
   const cards=pair.concat(g.board)
   const flushDraw=suits.split('').some(s=>cards.filter(c=>c[1]===s).length===4)
   return score(cards)/15**5+(flushDraw?.65:0)
  })
  pick=strength.indexOf(Math.max(...strength))
 }
 const h=pairs&&g.board.length?pairs[pick]:hand
 if(g.discards?.length){
  return act(g,'discard',pick)
 }
 const style=g.types?.[i]??g.profiles?.[i-1]??Math.max(0,i-1)%personalities.length
 const [threshold,aggression,sticky,bluff]=personalities[style]
 const [a,b]=h.map(c=>ranks.indexOf(c[0])+2).sort((x,y)=>y-x)
 const pot=cost?botCallPot(g,i,cost):sum(g.paid),price=cost/(pot+cost)
 const opponents=g.order.filter(j=>j!==i&&!g.out[j])
 const cheap=cost>0&&price<=.12
 const sidePot=cost>0&&opponents.some(j=>!g.stacks[j]&&g.paid[j]<g.paid[i]+cost)
 const chance=p=>Math.random()<p
 const live=opponents.length+1
 function play(action,to){
  if(g.contest)action=tournamentChoice(g,pairs?pairs[pick]:h,action,to,cost,pot,opponents)
  return act(g,action,action==='raise'?to:undefined)
 }
 let attack,defend,size,read=0,planned=false,closingPrice
 if(!g.board.length){
  const raises=g.events.filter(e=>e.a==='raise').length
  const power=Math.max(...h.flatMap((c,k)=>h.slice(k+1).map(d=>pairPower([c,d]))))-(h.length===4?.12:0)
  const late=i===g.button||g.order.length>3&&i===g.order.at(-1)
  const depth=(g.stacks[i]+g.bet[i])/g.bb
  const premium=a===b&&a>=12||a===14&&b===13
  const committed=raises&&(cost>=12*g.bb||cost>=g.stacks[i]*.65&&cost>5*g.bb)
  const cutoff=threshold+Math.max(0,live-6)*.018+(raises?.11+Math.min(.14,(raises-1)*.07):0)
     -(late&&!raises?.07:0)-(live===2&&!raises?.07:0)
     -(cost<g.bb?.04:0)+(price-.34)*.24
  if(h.length===2&&(!g.variant||g.variant==='holdem')){
   // A big-blind ante is dead money, even when it makes total
   // contributions differ after matching the live all-in.
   const blind=live===2?blindDuel(g,h,opponents[0],cost,raise):undefined
   const frequency=blind??shortOpen(g,h)
   if(frequency!==undefined){
    // Both sides already priced the payout ladder. Reapplying
    // tournamentChoice would double-charge a covered caller.
    const take=chance(frequency)
    recordReason(g,blind===undefined?'shortOpen':'duel')
    const shove=take&&!raises
    return act(g,!take?'fold':shove?'raise':'call',shove?max:undefined)
   }
  }
  const blindDefense=live===2&&raises===1&&cost<=2*g.bb&&g.bet[i]===g.bb
  defend=premium||power>=cutoff-(blindDefense?.15:0)+(Math.random()-.5)*.10
  if(committed&&h.length===2){
   const short=cost<=15*g.bb||price<.26
   defend=premium||a===b&&a>=(short?7:10)||a===14&&b>=(short?10:12)&&raises<=2
  }
  const holdem=h.length===2
  const inPosition=i===g.button||late&&!g.bet[i]
  const effective=Math.min(depth,Math.max(...opponents.map(j=>(g.stacks[j]+g.bet[j])/g.bb)))
  const suited=h[0][1]===h[1][1]
  const pair=a===b
  const firstIn=!raises&&!g.events.some(e=>e.a==='call')
  const callers=g.events.filter(e=>e.a==='call').length
  const squeezed=raises===1&&g.events.slice(g.events.findIndex(e=>e.a==='raise')+1).filter(e=>e.a==='call').length
  // Discount dominated offsuit hands outside stealing positions.
  const strength=power-(!suited&&!pair&&b<11?(.055+(a-b>3?.05:0)):0)
  if(holdem&&!cheap&&!sidePot){
   // Narrow early opens, preserve playable pairs and suited connectors,
   // and defend the closing blind more widely against late steals.
   if(!raises){
    const base=live===2?.49:late?.60:live<=4?.68:.77
    const urgency=firstIn&&depth<=18?blindBurden(g,i):0
    const entry=base-Math.min(.055,urgency*.22)+(threshold-.66)*.43+(Math.random()-.5)*.07
    defend=(late||live===2?power:strength)>=entry+Math.min(.08,callers*.025)||pair&&(a>=6||late||live<=4)||
     suited&&effective>=18&&a-b===1&&a>=(late?6:9)
   }else if(!committed&&raises===1){
    const opener=g.events.find(e=>e.a==='raise').i
    const steal=opener===g.button||opener===g.order.at(-1)||opener===g.order[1]
    const defendBlind=blindDefense&&steal
    const width=aggressionRead(g,opener,0)
    const required=(defendBlind?.57:steal?.735:.80)+(threshold-.66)*.36+(price-.27)*.5-width*.105
    defend=(defendBlind?power:strength)>=required+Math.min(.07,squeezed*.035)||pair&&(a>=7||cost*14<=g.stacks[i])||
     suited&&a-b===1&&a>=6&&effective>=20&&(inPosition||defendBlind)
   }else if(raises>=2&&!committed){
    defend=premium||pair&&a>=9||a===14&&b>=12||suited&&a>=13&&b>=11&&price<.3
   }
  }
  const playable=defend
  // A small all-in increment must not trigger a full re-raise cutoff.
  if(cheap||sidePot){
   const share=callShare(g,pairs?pairs[pick]:h,opponents,cost,pot)
   defend=share>=price
  }
  const value=premium||raises<=1&&(a===b&&a>=10||a===14&&b===12)
  attack=playable&&defend&&(raises?value||!cheap&&!committed&&raises===1&&chance(bluff*.45):chance(aggression)||power>.87)
  size=depth<=10?max:raises?g.high*3:g.bb*2.4+Math.max(0,pot-1.5*g.bb)*.7
  if(holdem&&raise&&!cheap&&!sidePot){
   if(!raises){
    if(firstIn&&live>2&&i!==g.order[1])attack=defend
    if(effective>10)size=g.bb*((effective<=25?2.1:2.35)+callers+(callers&&!inPosition?.65:0))
    if(effective<=10&&defend)attack=true
   }else{
    const blocker=suited&&a===14&&b<=5
    const light=raises===1&&!committed&&effective>20&&blocker&&chance(.16+bluff*.5)
    attack=light||defend&&(premium||raises===1&&(pair&&a>=10||a===14&&b===12&&suited))
    if(raises>=3&&!(pair&&a>=13))attack=false
    const multiple=raises>1?2.25:inPosition?2.9:3.6
    // Charge cold callers. Reshove over late opens with fold equity,
    // but avoid using the same range over an early open or a flat.
    if(raises===1&&!committed&&!squeezed&&effective>=11&&effective<=22&&
       g.high<=2.6*g.bb&&g.bet[i]&&live===2&&g.order.length>2){
     const opener=g.events.find(e=>e.a==='raise').i
     if((opener===g.button||opener===g.order.at(-1)||opener===g.order[1])&&
        (pair&&a>=6||suited&&a===14&&b>=9||a===14&&b>=11||suited&&a===13&&b===12)&&
        chance(.48+aggression*.45))attack=true
    }
    size=g.high*(multiple+squeezed)
    if(size>=effective*g.bb*.43||attack&&effective<=22&&raises===1)size=max
   }
  }
  if(holdem&&g.order.length===2&&effective>10&&!cheap&&!sidePot&&!committed&&raise){
   const plan=headsUpPlan(g,h,effective,raises,price,aggression,bluff,threshold)
   if(plan)({defend,attack,size}=plan)
  }
  // In a ring game a completed small blind gives the big blind
  // a free flop in position. Isolate for value, mix suited bluffs,
  // and keep dominated offsuit hands in the checking range.
  if(g.variant==='holdem'&&g.order.length>=3&&i===g.order[2]&&live===2&&
     opponents[0]===g.order[1]&&!raises&&!cost&&callers===1&&effective>=25&&raise){
   const linear=pair&&a>=6||a===14&&(suited||b>=9)||a>=12&&b>=10||suited&&a>=11&&b>=9
   const bluffable=suited&&!pair&&(a>=12||a-b<=2)
   attack=linear||bluffable&&chance(.1+bluff)
   size=g.bb*(effective>=50?4:3)
   planned=true
  }
  if(g.variant==='holdem'&&g.order.length>=3&&depth>=40&&raises&&cost&&!cheap&&!sidePot){
   const last=g.events.findLast(e=>e.a==='raise')
   const lateRaise=last.i===g.button||last.i===g.order[1]||last.i===g.order.at(-1)
   const width=aggressionRead(g,last.i,0)
   const cold=g.bet[i]<=g.bb
   if(raises>=2&&g.high>=35*g.bb&&(cost===g.stacks[i]||!g.stacks[last.i])){
    const share=jamShare(h,raises,lateRaise,width)
    const exposure=opponents.filter(j=>j!==last.i&&g.bet[j]===g.high).length
    defend=pair&&a>=13||share>=price+Math.min(.14,exposure*.075)+(cold?.025:0)
    attack=raise&&defend&&pair&&a>=13
    if(attack)size=max
    planned=true
   }else if(raises>=2&&effective>=40&&g.high<35*g.bb){
    // Allow suited hands to realize equity when closing in position.
    // A cold caller risks another raise from the original opener.
    const playable=suited&&(a===14&&b>=10||a===13&&b>=11||a===12&&b===11)
    const speculative=pair&&a>=7&&cost*12<=g.stacks[i]
    defend=premium||pair&&a>=11||suited&&a===14&&b===12||
     !cold&&(playable&&price<.32||raises===2&&(speculative||a===14&&b===12&&lateRaise))
    if(raises>=3&&cold)defend=pair&&a>=12||suited&&a===14&&b===13
    attack=raise&&defend&&(pair&&a>=13||raises===2&&(premium||cold&&pair&&a===11))
    if(attack)size=raises>=3||g.high*2.4>=effective*g.bb*.43?max:g.high*(inPosition?2.25:2.65)
    planned=true
   }else if(raises===1&&effective>=40&&g.high<=3.5*g.bb&&raise&&!attack&&g.bet[i]!==g.bb){
    const linear=pair&&a>=9||a===14&&b>=12||suited&&(a>=13&&b>=10||a===12&&b===11)
    if(linear&&chance(.58+aggression*.36)){
     attack=true
     size=g.high*((inPosition?3:3.8)+squeezed)
    }
   }
  }
  // Cold action facing one open. A wider opener can be attacked more
  // often, but each player still behind can wake up with a premium.
  if(holdem&&raises===1&&raise&&!committed&&!cheap&&!sidePot&&g.order.length>=4&&
     g.bet[i]===0&&effective>=20&&g.high<=4*g.bb&&!premium){
   const opener=g.events.find(e=>e.a==='raise').i
   const behind=opponents.filter(j=>g.acted[j]===null&&g.stacks[j]).length
   const width=openWidth(g,opener)
   const risk=Math.max(0,behind-2)*.006+squeezed*.009
   const rank=ringRank(h)
   const valueCut=Math.max(.023,.024+width*.115-risk)
   const blocker=suited&&a===14&&b<=5&&effective>=25
   if(attack&&rank>valueCut&&!blocker)attack=false
   if(!attack&&rank<=valueCut&&chance(.46+aggression*.35)){
    attack=true;size=effective<=22?max:g.high*(3+squeezed)
   }
   if(!attack&&!pair&&rank>Math.max(.085,.105+width*.32-risk*2)&&
      !(suited&&effective>=35&&a-b===1&&behind<=2&&cost*15<=g.stacks[i]))defend=false
  }
  // A blind facing a button shove can defend more at the shallow end
  // of the gap above the 10 BB charts. Distinguish opens from reraises.
  if(holdem&&g.order.length===2&&effective>10&&effective<=18&&committed&&
     raises===1&&i!==g.button&&!raise&&!sidePot&&!cheap){
   defend=defend||pair&&a>=(effective<=13?4:6)||a===14&&b>=(suited?6:8)||
    a===13&&b===12&&(suited||effective<=13)
  }
  // At a short table a covering stack left to act can veto a
  // marginal steal. Covering everyone permits pressure on the blind
  // with the most to lose. No premium in winner-take-all play.
  const c=g.contest
  const remaining=c&&g.order.length+c.away.length
  if(c?.prizes[1]&&remaining>=3&&remaining<=15&&(remaining<=c.prizes.length+2||remaining<=9&&!c.away.length)&&
     holdem&&raise&&firstIn&&live<=4&&effective>10&&opponents.every(j=>g.stacks[j]>0)){
   const covering=opponents.find(j=>g.stacks[j]+g.bet[j]>=g.stacks[i]+g.bet[i])
   if(covering!==undefined&&attack&&botGoals.get(c.names[i])==='prize'&&!pair&&!premium){
    const premiumRisk=collisionPremium(g,i,covering)
    if(premiumRisk>.065&&strength<.64+premiumRisk*.78&&chance(Math.min(.88,premiumRisk*3.8))){
     attack=false;defend=false
     recordReason(g,'ladder')
    }
   }else if(covering===undefined&&!attack&&(suited||a>=11||a-b===1&&a>=7)&&power>=.43){
    const pressure=Math.max(...opponents.map(j=>collisionPremium(g,j,i)))
    if(pressure>.065&&chance(Math.min(.85,pressure*3.5))){
     attack=true;size=2.15*g.bb
     recordReason(g,'cover')
    }
   }
  }
  // A covering title contender can take an extra steal against a
  // medium blind with a shorter stack waiting for the payout jump.
  if(!attack&&raise&&holdem&&firstIn&&live===2&&g.bet[i]===g.bb/2&&
     c&&botGoals.get(c.names[i])==='title'&&c.prizes[1]&&
     g.order.length+c.away.length===c.prizes.length+1&&depth>effective&&effective>=10&&
     [...g.stacks,...c.away].some(x=>x>0&&x<effective*g.bb*.5)&&
     (suited||a>=12)&&chance(.55)){
   attack=true;size=2.4*g.bb
   recordReason(g,'pressure')
  }
  if(!c?.notes[g.events.length]&&g.rivalStats&&live===2&&raise&&depth>10&&g.bet[i]===g.bb/2&&
     g.events.every(e=>e.a==='post'||e.a==='fold')&&g.stacks[opponents[0]]>=8*g.bb){
   read=rivalAdjustment(g,opponents[0],2*g.bb,pot)
   if(read>0&&!attack&&chance(read*.8)){
    recordReason(g,'steal',g.rivalStats[opponents[0]][g.variant+'/blind'])
    attack=true;size=2.5*g.bb
   }else if(read<0&&power<.65&&chance(-read))attack=false
  }
 }else{
  const facingRaise=cost&&g.bet[i]>0
  const river=g.board.length===5
  // Enumerate heads-up river calls above the cheap-call cutoff. Separate the possibility of
  // losing from equity, since the best possible hand can still chop.
  const exact=river&&live===2&&h.length===2&&!sidePot&&cost&&!cheap?
   riverRange(g,h,opponents[0],cost,pot,facingRaise):null
  const field=live>2&&g.variant==='holdem'&&!cheap&&!sidePot?
   fieldEquity(g,h,opponents,river?192:72):null
  const equity=field?field.equity:exact?exact.equity:
   cheap||sidePot?callShare(g,h,opponents,cost,pot):botEquity(h,g.board,g.events,opponents)

  const inPosition=opponents.every(j=>!g.stacks[j]||g.acted[j]!==null)
  // Personality and future betting risk fade as the price falls.
  const scale=Math.min(1,Math.max(0,(price-.12)/.2))
  const risk=(river||cost===g.stacks[i]?0:.045)+(facingRaise?.10:0)+(price>.32?.08:0)
  defend=equity>=price+scale*(risk-sticky*.35+(Math.random()-.5)*.06)
  const wet=!river&&boardPressure(g.board)
  const headsUp=h.length===2&&!river&&live===2
  const draw=headsUp?drawQuality(h,g.board):0
  const previous=headsUp&&g.events.findLast(e=>e.a==='raise'&&e.b.length<g.board.length)
  const lead=previous&&previous.i!==i&&!cost&&!inPosition
  const continuation=previous&&previous.i===i&&!cost
  const fraction=river||opponents.length>1?.75:wet?.68:g.board.length===3?.35:.55
  size=g.high+(pot+cost)*(fraction+(Math.random()-.5)*.2)
  const target=opponents[0]
  read=g.rivalStats&&live===2&&raise&&!cost&&g.stacks[target]>size&&size<max
   ?rivalAdjustment(g,target,Math.round(size),pot):0
  const caller=Math.max(0,-read)
  const value=equity>=(cost?.91:.68-.10*caller)
  const bluffChance=(bluff*(1-caller)+Math.max(0,read)*.40)*(inPosition?1.35:.75)/opponents.length
  const semiBluff=!river&&equity<.55&&(headsUp?draw>0:equity>=.25)
  const canBluff=!cheap&&!facingRaise&&opponents.every(j=>g.stacks[j]>0)&&g.stacks[i]>cost+pot*.45
  attack=value?chance(.56+aggression*.36):
   canBluff&&(equity<.25||semiBluff)&&chance(bluffChance*(cost?.18:semiBluff?1.6:1))
  if(field){
   const behind=opponents.filter(j=>g.stacks[j]&&g.acted[j]!==g.high).length
   if(cost&&behind&&cost<g.stacks[i]&&equity<price+Math.min(.09,.03*behind))defend=false
   if(!value){
    const strongDraw=drawQuality(h,g.board)>=.84
    if(!strongDraw||cost||behind>1)attack=false
   }
   if(river&&!cost&&inPosition&&raise&&opponents.every(j=>g.stacks[j])){
    size=riverWager(g,opponents,pot,min,max,field)
    attack=size>0
    planned=true
   }
  }
  if(headsUp&&raise&&!read&&!cheap&&!sidePot&&g.stacks[target]){
   // Check to the aggressor frequently, then mix value and draw
   // check-raises. Keep medium showdown hands in the checking range.
   if(lead&&chance(wet?.70:.92))attack=false
   if(continuation&&canBluff&&!wet&&equity<.48&&chance(.12+aggression*.20))attack=true
   if(draw&&canBluff&&equity<.64&&!lead&&chance(draw*(cost?.12:.24)*aggression))attack=true
   if(cost&&!facingRaise&&g.acted[i]===0&&equity>.82&&chance(.3+.4*aggression))attack=true
   if(attack&&max-size<pot*.22&&max<=g.high+(pot+cost)*1.15)size=max
  }
  if(headsUp&&g.order.length===2&&raise&&!read&&!cost&&canBluff){
   // A checked-through flop caps the prior aggressor less on dry
   // boards. Probe turns selectively with equity or a vulnerable pair.
   const flopChecked=g.board.length===4&&!g.events.some(e=>e.b.length===3&&e.a==='raise')
   if(flopChecked&&!inPosition&&!attack&&(draw||equity>.58||equity<.30&&wet)&&
      chance(.20+aggression*.24)){
    attack=true
    size=pot*(draw||equity<.30?.65:.45)
   }
   // Small bets in position on dry high flops press a wide BB defense.
   if(continuation&&inPosition&&!wet&&g.board.length===3&&
      g.board.some(c=>'AKQ'.includes(c[0]))){
    if(!attack&&equity<.42&&chance(.33+aggression*.20))attack=true
    size=pot*(.27+Math.random()*.08)
   }
  }
  if(g.board.length===4&&live===2&&h.length===2&&(!g.variant||g.variant==='holdem')&&
     !sidePot&&!cheap&&!facingRaise&&!read&&g.stacks[target]&&raise){
   const prize=g.contest?.prizes[1]&&botGoals.get(g.contest.names[i])==='prize'
   const plan=(!cost||!attack)&&chance(prize?.78:.64)&&turnPlan(g,h,target,cost)
   if(plan){
    if(!cost){
     const roll=Math.random()
     attack=roll>=plan.open[0]
     if(attack)size=plan.sizes[roll<plan.open[0]+plan.open[1]?0:plan.sizes.length-1]
     planned=true
    }else{
     defend=equity>.85||chance(plan.calls[0])
     planned=true
    }
    if(planned)recordReason(g,plan.icm?'turnPrize':'turnPlan')
   }
  }
  if(headsUp&&g.variant==='holdem'&&g.board.length===3&&cost&&raise&&!cheap&&!sidePot&&!read&&!facingRaise){
   // Build a value and semi-bluff range against a single flop bet.
   // Prefer draws that can make the nuts to naked overcards.
   const made=shownBand(h,g.board)>0
   const combo=draw>=1.1&&equity>=.38
   if((made&&equity>=.85||combo)&&chance(made?.74:.28+aggression*.24)){
    attack=true
    size=g.high+(pot+cost)*(wet?.86:.57)
    planned=true
   }
  }
  if(headsUp&&g.variant==='holdem'&&g.board.length===4&&!cheap&&!sidePot&&!read&&!g.contest?.prizes[1]){
   // Protect the checking range with marginal showdown hands. A
   // check-raise represents a stronger range than a first bet.
   const band=shownBand(h,g.board)
   if(!cost&&inPosition&&attack&&equity<.72&&draw<.8&&chance(band>=0?.82:.63)){
    attack=false;planned=true
   }
   if(cost&&facingRaise&&draw<.8&&band<1&&equity<price+.28){
    defend=false;attack=false;planned=true
   }
   if(cost&&!facingRaise&&raise&&band>0&&equity>.82&&chance(.58+aggression*.30)){
    size=g.high+Math.min((pot+cost)*.78,Math.max(2*cost,pot*.42))
    attack=true;planned=true
   }
  }
  if(headsUp&&!sidePot&&!read&&useStreetPlan(g)){
   // The bettor has already acted, so acted[] cannot establish position
   // when facing a wager. Use the surviving seats in postflop order.
   const ip=g.order.slice(1).concat(g.button).find(j=>j===i||j===target)===target
   const flop=g.board.length===3
   const shape=streetStrength(h,g.board)
   const {strong,over,good,weakPair,air,overs}=shape
   const pressure=g.events.filter(e=>e.i===target&&e.b.length&&e.a==='raise').length
   if(cost&&!cheap){
    if(flop){
     // Peel with two overcards in position more often than with
     // unpaired low cards out of position. Protect strong draws.
     if(air&&draw<.8&&overs<2&&equity<price+(ip?.13:.24)&&price>.17){
      defend=false;attack=false
     }
     if(!ip&&!draw&&facingRaise&&(weakPair||air)&&equity<price+.29){
      defend=false;attack=false
     }
     if(raise&&!facingRaise){
      if(strong&&equity>.67)attack=chance(.60+aggression*.27)
      // Keep most one-pair hands and non-nut draws as calls,
      // especially in position where we can realize equity cheaply.
      else if(good&&wet&&equity>.68)attack=chance(ip?.08:.20)
      else if(draw>=.84&&equity>.34)attack=chance((ip?.08:.16)+(draw>=1.1?.21:.04))
     }
    }else{
     // A single pair without a redraw loses value against a large
     // second barrel. Keep draws and strong kickers in the call range.
     if(!strong&&draw<.8&&!good&&price>.17&&
        equity<price+(facingRaise?.34:pressure>1?.24:.17)){
      defend=false;attack=false
     }
     if(strong&&equity>=.68)defend=true
     if(raise&&!facingRaise&&strong&&equity>.80&&price<.35)
      attack=chance(.40+aggression*.24)
    }
   }else if(!cost&&ip&&raise){
    if(flop){
     if(air&&equity<.48&&(draw>=.42||overs===2)&&canBluff)
      attack=chance(.44+aggression*.28)
     if((weakPair||shape.topPair&&!good)&&equity<.74&&draw<.8)attack=false
     if(air&&draw===0&&overs<2&&equity<.36&&!continuation)attack=false
     if(strong||good&&equity>.65)attack=chance(.75+.23*aggression)
    }else if(attack&&!strong&&draw<.8&&equity<.81&&!over&&(!air||!canBluff)){
     attack=false
    }
   }
   if(attack&&raise&&!cheap){
    const sizes=streetSizing(g,target,pot,cost,ip,wet)
    const polarized=strong||air&&draw>=.8
    const deep=Math.min(g.stacks[i],g.stacks[target])>=4*pot
    const overbet=sizes.length>1&&(planned?size===sizes[1]:deep&&polarized&&chance(.55))
    size=overbet?sizes[1]:sizes[0]
    planned=true
   }
  }
  if(exact&&!facingRaise){
   const valueRaise=exact.equity>.82&&exact.strength>.91&&exact.tie<.16
   attack=g.contest?.prizes[1]?equity>.93&&chance(.74):
    valueRaise&&chance(exact.beaten?.72+aggression*.25:1)
  }
  if(river&&live===2&&!sidePot&&!cost&&!read&&h.length===2){
   const wager=Math.min(Math.max(min,Math.round(size)),max,g.stacks[target])/pot
   const policy=riverPolicy(wager)
   const bucket=Math.min(policy.bet.length-1,Math.floor(equity*policy.bet.length))
   const flushBlock=h.some(c=>c[0]==='A'&&g.board.filter(v=>v[1]===c[1]).length>=3)
   const mix=policy.bet[bucket]
   const bluffWeight=flushBlock?1:Math.min(1,bluff*6)
   attack=chance(equity<.35?mix*bluffWeight:mix*.85+(value?.15:0))
   if(inPosition&&g.variant==='holdem'&&g.stacks[target]){
    // The checked-to player can take a free showdown. Discount thin
    // value after earlier barrels, and prefer nut blockers for bluffs.
    const pressure=g.events.filter(e=>e.i===target&&e.a==='raise'&&e.b.length).length
    const cutoff=.78+Math.min(.09,pressure*.045)
    if(equity>=.35&&equity<cutoff)attack=false
    if(equity>=cutoff&&equity<.9)size=pot*.43
    if(equity<.20&&flushBlock&&chance(.40))attack=true
    planned=true
   }
  }
  if(exact){
   closingPrice=riverPrice(g,target,cost,pot,exact.tie)
   const margin=equity-closingPrice+sticky*.10
   defend=margin>=0
   if(!facingRaise&&Math.abs(margin)<.075&&closingPrice<price+.025){
    const policy=riverPolicy(cost/Math.max(1,pot-cost))
    const bucket=Math.min(policy.call.length-1,Math.floor(exact.strength*policy.call.length))
    if(chance(.35))defend=chance(policy.call[bucket])
   }
   if(!defend&&equity<.5)attack=false
   if(!attack||!raise)recordReason(g,'catchPrice',{price,threshold:closingPrice})
  }
  // Respond only to the action studied. A lead is different from
  // a check-raise. Never turn a cheap profitable call into a fold.
  if(cost&&!cheap&&!sidePot&&!facingRaise&&live===2&&(river||g.variant==='holdem')){
   const width=aggressionRead(g,target,g.board.length)
   if(Math.abs(width)>.12&&equity>.12&&equity<.83){
    const margin=equity-(closingPrice??price)-risk
    if(width>0&&margin>-.15*width&&chance(width)){
     if(!defend&&!attack){
      const row=g.rivalStats[target][aggressionKey(g,target,g.board.length)]
      recordReason(g,'wide',{n:row.n,bets:row.bets})
     }
     defend=true
    }
    if(width<0&&margin<-.22*width&&chance(-width)){
     defend=false;attack=false
    }
   }
   if(river&&equity>.06&&equity<.94&&g.rivalStats?.[target]?.[aggressionKey(g,target,5)]?.ranks){
    const last=g.events.findLast(e=>e.i===target&&e.a==='raise'&&e.b.length===5)
    const evidence=riverEvidence(g,target,riverPercentile(h,g.board),last?.pot?betBand(last.x,last.pot):undefined)
    if(evidence&&chance(evidence.confidence)){
     // Calling earns share * (pot + cost) - cost relative to folding.
     const weight=evidence.sized?.87:.72
     const estimated=weight*evidence.share+(1-weight)*equity
     if(!attack&&defend!==(estimated>=(closingPrice??price)))recordReason(g,evidence.sized?'sized':'reveals',{shown:evidence.shown})
     defend=estimated>=(closingPrice??price)
     if(!defend)attack=false
    }
   }
  }
  // A guaranteed split cannot bust us. Skip binary win/loss ICM here.
  if(exact&&!exact.beaten&&(!attack||!raise||score(h.concat(g.board))===score(g.board)))return act(g,'call')
  if(exact&&(!attack||!raise))return act(g,defend?'call':'fold')
  if(river&&h.length===2&&score(g.board)===royalFlushScore){
   defend=true;attack=false
  }
  if(attack&&raise&&read){
   const row=g.rivalStats[target][g.variant+'/'+rivalSpot(g.board.length,Math.round(size),pot)]
   if(value&&caller)recordReason(g,'caller',row)
   if(!value&&read>0)recordReason(g,'folds',row)
  }
  if(value&&caller)size*=1+.25*caller
 }
 if(!planned&&style===5&&g.board.length<5&&!read&&i===g.button&&raise&&!attack&&!cost&&live===2&&g.stacks[i]>pot*.45&&chance(.19))attack=true
 if(!planned&&style===6&&raise){
  if(!cheap&&!sidePot&&!g.board.length&&h.length===2&&h[0][1]===h[1][1]&&a===14&&
     g.events.filter(e=>e.a==="raise").length===1&&defend&&chance(.18))attack=true
  if(g.board.length&&g.board.length<5&&!read&&chance(.38))size=g.high+(pot+cost)*1.14
 }
 // A blind defense is not permission to bluff. Apply this after style
 // adjustments so an aggressive personality cannot bypass the price check.
 if(!g.board.length&&raise&&cost&&h.length===2&&(!g.variant||g.variant==='holdem')&&
    g.order.length>=3&&g.events.filter(e=>e.a==='raise').length===1){
  const ref=preflopReference(g,h)
  if(ref){
   const edge=ref.raise-Math.max(0,ref.call)
   if(edge<-.10||ref.frequency===0&&edge<0)attack=false
   else if(!attack&&edge>.15&&chance(ref.frequency*ref.weight)){
    attack=true
    size=3*g.high
   }
   if(!attack&&ref.call<-.20)defend=false
   if(!attack&&ref.call>.20)defend=true
  }else if(attack&&h[0][1]!==h[1][1]&&a!==b&&!cheap&&!sidePot){
   // Outside the solved trees keep light reraises suited. Preserve
   // strong ace blockers and shallow late-position reshoves.
   const opener=g.events.find(e=>e.a==='raise').i
   const steal=openWidth(g,opener)>=.28
   if(a!==14||b<(steal&&g.stacks[i]<=22*g.bb?11:12))attack=false
  }
 }
 if(raise&&attack)play('raise',Math.min(max,Math.max(min,Math.round(size))))
 else play(cost&&!defend?'fold':'call')
}

if(typeof module!=='undefined')module.exports={humanTurnMs,prizeEquity,prepareContest,otherStacks,collectBotPots,botFinalists,observeAggression,observeRivals,botIdentity,exposedEquity,winningFive,botDelay,streetDelay,formats,gameAt,tournament,deal,bot,act,options,cards,score,omahaShowdown,potLimitMaximum}
