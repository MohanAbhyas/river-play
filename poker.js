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
// Only simulated showdowns may reuse already sampled scores.
const rolloutScores=Symbol()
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
 if(!g[rolloutScores])g.events.push({i,a:a==='call'&&!cost?'check':a,x,b:g.board.slice(),pot:sum(g.paid),cost,stack:g.stacks[i],to:a==='raise'?to:undefined})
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
 const scores=alive.length>1?g[rolloutScores]||g.hole.map((h,i)=>g.out[i]?0:g.variant==='omaha'?omahaRank(h,g.board):score(h.concat(g.board))):[]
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
function shownBand(h,board,categoryOnBoard,made){
 if(!board.length){
  const power=pairPower(h)
  return power<.70?-1:power>=.91?1:0
 }
 const category=made??Math.floor(score(h.concat(board))/15**5)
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
const gtOpenTables=[{"n":4,"depth":20,"bba":1,"open":2,"icm":true,"rows":{"COBTN":"y//4/wFf/+//AGL/7/8AZf/x/wBb/+//AFb/7v8AW//v/wBd//D/AF7/8P8AZP/z/wBp//f/AHT/+v8Bqf/7/wFx/+//AMn/9/8BZP/v/wBq//H/AGP/8P8AX//v/wBc/+//AF//7/8AYf/w/wBl//P/AG3/9/8AeP/5/wGr//v/AXT/7v8AfP/y/wDK//f/AXH/8P8AZ//x/wBf//D/AGD/8P8AXv/v/wBd/+//AGX/8/8Aav/3/wB3//n/Aa7/+/8Bef/v/wCs//P/ALP/9P8A0//6/wF0//D/AG7/8v8AbP/y/wBp//L/AGP/8f8Aaf/1/wBw//j/AIP//P8Btf/+/wZt//H/AHj/7f8Arv/z/wCz//X/AN7/+v8BdP/v/wBv//P/AG//8v8AZv/y/wBn//T/AHD/+P8AhP/7/wGv//3/A2r/8f8Acf/v/wB7//D/ALL/9f8Atv/2/wDl//n/An3/8P8Ad//z/wBu//L/AG3/9f8Ab//4/wB9//v/Abf//f8Cc//y/wBz//L/AHj/7/8Arf/1/wC1//X/ALH/9v8A7//5/wSF//L/AIH/9P8Aef/2/wCA//n/AX///P8Bw//9/wN1//L/AHT/8v8Adv/y/wCH//L/ALD/9P8AlP/1/wCo//b/Afv/CQBhg//0/wCE//f/AYH/+v8Bk//9/wTX//3/A3X/8v8Ad//y/wB3//L/AIH/9P8Agf/0/wCy//X/AKP/9v8Brf/3/wEOACQAZJv/+P8CmP/8/wev//7/Fu////8je//1/wB8//X/AHz/9f8AiP/2/wGA//X/ALD/9/8Bnf/4/wGl//n/Ab3/+/8GHABOAGSm//7/Hrv/AQAw+/8EAFmJ//n/AYr/+P8Bi//4/wGx//v/AbD/+/8Brv/6/wGZ//z/A6X//f8HvP/+/xzI/wAAMzUAiwBky/8FAFgGAA0AYpT//P8Cl//8/wKY//z/Apz//v8Gn//+/wSk//7/Cqb///8Qsv///xrI/wAALNT/AgBF5f8GAF1nAN8AZBwAPABkxf/9/wLH//z/Asv//P8C0v///wjH//7/BdH//v8E2////wfn////E/v///8pBQAEAEwQABcAZCcAUQBktwBrAWQ=","COSB":"6f/8/wKq/+7/AK3/5P8Ar//m/wCT/+7/AI//7P8Ak//u/wCU/+7/AKj/7/8AlP/x/wCX/+7/AJ3/8f8A0v/9/we2/+f/AOn/+/8Brf/l/wCy/+f/AKz/5P8Aqv/i/wCV/+7/AKr/5P8Aqv/k/wCV/+j/AJr/7v8AoP/x/wDT//3/Bqb/5/8Avv/m/wDr//v/AbX/5/8Arv/m/wCp/+T/AKr/5P8Aqv/i/wCQ/+T/AJT/6P8Alv/s/wCg//D/ANb//v8Jq//o/wDL/+r/AMv/7P8A9f///xik/+f/ALX/5/8AtP/n/wCx/+X/AKv/5f8Al//r/wCb//D/AML/9P8A3P///xOy/+j/AKn/5v8AzP/p/wDL/+3/AP////8gpP/m/wC1/+f/ALX/5v8ArP/m/wCV/+n/AJv/7/8Awv/z/wDZ//7/CLL/5/8Atf/m/wC8/+b/AMz/7P8A1//w/wAEAP//D63/6P8Ap//n/wCz/+b/ALL/6f8Amf/v/wDC//P/AOD//v8Huf/o/wC5/+f/AKn/5/8Ay//s/wDM/+7/ANf/8v8ADQACAAnI/+z/AML/7f8Apf/v/wC3//T/AMb/9f8B7P///w27/+f/ALn/5/8Ap//n/wDJ/+v/AM3/7P8Azv/v/wDT//P/ABgAFgA0w//u/wDE//L/AMf/9v8Bzf/4/wL5////HqT/6f8Apv/p/wCl/+n/AML/7P8Awf/s/wDL/+//ANL/9P8A1//3/wEnADYAY8//+f8Czf/7/wjZ//v/FQwAAwAHpv/v/wCn/+7/ALv/7v8Ax//y/wDA//D/AMv/8/8A0f/3/wHT//n/A+P//f8YNgBhAGTT//7/IuL//v86FQAKAATH//b/AMj/9f8Ayv/2/wDL//n/Acr/+P8Byv/3/wHO//v/BdP//P8N4v/+/y3s/wAATU0AnwBk7f8CAF4hABYACs//+f8Czv/5/wLO//n/As7/+/8Gzv/6/wTR//v/BtP//P8K2v/8/x7t//7/P/T/AQBZAgAEAFtzAOsAZDMAVQBk6P8AAB7r/wAAHO7/AAAe9P8CAC7r/wAAGvL/AAAe+/8BACwGAAAAFBUAAAACHgAIAAIqAC0AYz0AagBklAB2AWQ=","COBB":"KgAdAADj/+z/AOX/7v8A5//w/wDf/+v/ANv/6P8A3v/r/wDf/+v/AN//6/8A4//w/wDl//L/AO3/9/8AEAAPAB3w//f/ACoAHQAA5f/w/wDq//P/AOT/7v8A4v/s/wDg/+v/AOH/6/8A4f/s/wDk//H/AOj/9P8A8P/5/wASABAAFvL/+f8A+P/9/wAsACAAAO//+P8A5v/y/wDg/+//AOH/7/8A4P/s/wDd/+z/AOL/8v8A5v/0/wDv//n/ABUAEgAE9v/8/wAFAAIAAQoABgAAMwAlAADw//n/AO3/9v8A6//1/wDo//H/AOL/7v8A5v/0/wDq//f/APr//v8CGgAVAAHr//b/APT/+v8ABgACAAALAAcAADwAKQAA8P/5/wDs//f/AO3/9f8A5P/x/wDk//P/AOr/9v8A+v/+/wEXABIABOr/9P8A7//3/wD2//3/AAkABQAAFgAKAABCADQAAPn//f8A8//5/wDq//X/AOn/9/8A6P/2/wD6//7/Ah4AFgAC8f/4/wDx//f/APT/+/8ABQADAAkMAAcAABQACwAASgBEAAAAAAAAFvv//f8A8v/9/wD4//3/Af7///8ZKAAdAAHz//j/APH/9/8A8//4/wACAAAABgcAAwAADAAHAAAQAAsAAFIAUgAa+//+/w78/wAAKf7/AAArCAAEAAw0ACQAAfH/+P8A8v/4/wDy//n/APv//P8A+f/+/wEIAAQAAA8ACQAAFQAMAABhAGYAVgsACAACCgAHABUXAAwAAkYANAAA9f/9/wD2//3/AvX//v8KAQADADv4/wAAGgYABgAmDgALAAEQAA0AASAAFAAAcACCAGQRAA0ACx8AFgACUABGAAEAAAEANgEAAgA7AgADADoGAAUAKQYABQAoBAAFAEULAAoAHxEADAAFHwATAAAoABkAAIIAqABkKQAhAARbAFkACAgABwAjCQAHACAJAAgAJgwACwAeDQALABcQAAwABxEADQAFGAAPAAIpABcAADEAIQABPAAsAAGYAOgAZGsAjgBkJgAcAAAoABwAACsAHgAAMQAiAAAoAB0AAC8AIQAANgAnAABAAC0AAFEAOgAAWgBMAABkAGcAKnUAngBkwABoAWQ=","BTNSB":"4//t/wB6//T/AIf/9f8Aiv/2/wB2//T/AHP/9P8AdP/z/wB4//T/AIX/9v8Aif/5/wCL//v/AZr/8P8A0/8AAAyU//b/AOb/8P8AiP/2/wCN//f/AIb/9v8Ag//2/wB5//T/AIT/9P8Ah//3/wCJ//r/AZD//P8Dn//4/wDW/wEAEZr/9/8Ao//5/wDr//X/AZb/+P8Aiv/3/wCD//f/AIT/9f8Ahf/1/wCE//j/AIn/+v8BjP/8/wOf//j/ANr/AgAVof/4/wC0/+7/ALz/6f8A9f/6/wWa//j/AJH/+P8Ajv/3/wCN//b/AIn/+P8AjP/7/wGW//3/A7H/9/8A4P8CABeP//b/AJ//+P8Atv/p/wC9/+j/AP3//P8Tmv/4/wCQ//b/AJH/9v8Aif/4/wCK//r/AJX/+/8Bs//r/wDc/wAAEIz/9v8AlP/4/wCi//n/ALv/6P8Ay//m/wAEAPz/EqT/6/8Anf/u/wCT//H/AJH/+v8AlP/8/wK0//X/AOP/AQAWk//2/wCU//b/AJ7/+P8Atf/n/wC+/+X/AMr/5f8AEAAPAE6x/+P/AKz/5f8Anv/v/wCr//n/Ab3/5f8A7v/+/xKb//b/AJn/9/8Anf/3/wC0/+b/ALv/5P8Awv/k/wDH/+X/ABoAJQBjsP/l/wCx/+r/ALn/+f8Cz//p/wD6////KZv/9v8Anv/t/wCf/+r/AK3/5/8ArP/n/wDA/+f/AMj/6P8A0v/r/wAnAEoAZMn//P8GzP8AACXg//3/GwkA/v8Nn//0/wCi//n/AKP/+v8Atf/7/wCq//T/AL3/+f8AyP/w/wDO/+//AeH//v8XOgB5AGTS/wEAP+f///9BEQALABa0//v/Abf//f8Euf/+/we+////C7///P8EvP/+/wjI//v/B9L//f8O4/8BAD7t/wIAYFYAtQBk8/8CAGIdABsATcP/7f8Axf/y/wHH//P/Acz/8v8Bzf/v/wHT//L/Atj/7v8C4v/2/wrz//7/OPr///9VBwACAEBfAPsAZC0ATABk6v/+/xLt/wAAH/L/AQAo+P8BAC7u/wAAHPX/AQAu/v///y8GAPj/CxMA/P8FGwAPABQlAC0AZDYAYgBkigBuAWQ=","BTNBB":"LAAdAADk/+7/AOf/8P8A6f/y/wDh/+z/ANz/6v8A4P/q/wDi/+v/AOL/7/8A5//z/wDq//j/APX//f8BHAAbABbx//n/AC8AFwAA5//z/wDt//b/AOb/8f8A5P/v/wDi/+v/AOT/7P8A5f/w/wDo//X/AO7/+v8A+f///wgeAB0AC/T/+/8A+////wQ0ABQAAPL/+v8A6f/1/wDj//L/AOT/7v8A5P/t/wDi//H/AOf/9v8A7P/7/wD4/wAADyIAHwAD+P/9/wAIAAQAAA4ACAAAPAAgAAD0//v/APD/+f8A7v/1/wDs//P/AOf/8/8A6//4/wDx//3/AAUABQANJwAhAAHt//f/APf//P8ACQAEAAAPAAgAAEUALwAA8//7/wDv//b/APD/9f8A6P/1/wDp//b/APD//f8ABgAEAAIkAB4AA+z/9f8A8f/5/wD6////Fw0ABwAAGgALAABKAEgAEPz//P8F9//6/wDv//n/AO7/+v8A7//8/wAHAAUAAyoAIQAB8v/2/wDz//b/APf/+/8ACAACAAAPAAUAABcACQAAUwBTACoEAP3/AQAA/f8W+P/9/wgAAAAAUA4ABQABNAAlAAD1//f/APT/+P8A9//5/wAGAAAAAAoAAwAAEAAGAAATAAgAAFwAYABKAQAAAFEDAAIASAkABgACGwAMAAA+ACkAAPT/+/8A9v/8/wH3//3/BAEAAQBA/v8BAF4NAAcAABMACQAAGwANAABrAHoAZBQADAAAFgARAAEoABkAAE0AKQAA+P///w36/wAANvr/AQBWBgAGAC/9/wMAXwsACAAKEwAKAAAXAA0AACgAFwAAdwCVAGQcABoAAS8AJQABVABSABwFAAYAMgcACAAyCQAJADAMAAwAEA0ACwACCwAKAC8TAAwAABsAEAAAKgAbAAAzACMAAIgAxQBkOAAyAAFdAF0AThAADAAAEgANAAATAA4AABcAEAAAGAAQAAAdABEAACEAEAAAKgAVAAA5ACIAAD8ABwAASgAaAACfAAQBZG0AjwBkMQAkAAA0ACUAADgAJAAAPgAJAAA1ACUAADsAJgAAQgAfAABKABYAAFcALgAAXgBPAANmAG0AZHYAoABkvwBqAWQ=","SBBB":"OwAlAADw//r/APP/+/8A9v/8/wDs//f/AOj/9P8A7v/4/wDz//v/APf///8IAQADADcMAAwAEhoAGwAoOAA3ACP9/wQAWT4AJwAA8//9/wD5//7/AvL/+v8A8f/4/wDw//j/APb//P8A+v8AACIDAAMALhEADQAAHwAcAAA6ADgABwEABQBcBwAIADBDADUAAP//AgBE9P/9/wHu//r/APL/+v8A9v/8/wD1////EQIAAwBADgAMAAEeABwAAD4AOQABBQAGACkWAAsAABwADwAATABDAAABAAEALv3//v8L/v/+/w7/////C/7/AAAmBwADAAEVAA0AAC4AHQAARAA3AAD4/wAAKAMABABCFwALAAAcAA0AAFUATQAAAAAAADH9/wAANgMAAQAO/v8BAEkFAAIABxYADQAALwAeAAA/ADkAAvj//v8C/v8BAEIHAAUADBwACwAAKAAPAABcAFQAAA0ABQAADAAFAAAHAAUAEg0ABQAAFwAOAAAxAB8AAEQAPAAAAQADAD8CAAMAMAYABQAjGQALAAAfAA0AACgAEQAAZQBkABgcAAwAABwADgAAGwANAAArABgAADYAJAAASgBFAAEIAAcAAwYABgApCQAHAAEaAAsAAB4ADQAAJQARAAAqABUAAG4AdQBkHgATAAAoABYAADQAGgAAQQAiAABRAE4AAwoACgAnDAALAAMMAAsABBkADAAAFQANAAAmABIAAC4AFwAANwAYAAB5AJIAZDgAHAAAPQAkAABKAB0AAFoAWgAnEwANAAAVAA4AABUADgAAIwAQAAAbAA0AACsAEgAANQAUAAA6ABMAAEgAEgAAhACxAGRBABkAAE4AJwAAXwBrAGMnABgAACkAGQAAKwAZAAAwABkAADIAFgAAMgAUAAA7ABQAAEMACgAATgAUAABUAB0AAJIA2wBkVQA2AABkAIQAZDUAIwAANwAjAAA4ACMAAD0AIQAAPwAgAABEAA4AAEcADQAATQAYAABYACsAAFwANQAAYwBHAACgAAsBZG0ApgBkSwAvAABOADEAAFEANAAAVwA3AABOADMAAFMANwAAVwA/AABbAE8AAGMAaQBjZwB6AGRsAJQAZHUAtABkrwBNAWQ="}},{"n":5,"depth":15,"bba":1,"open":2,"icm":false,"rows":{"HJCO":"7v+9/wB9//P+AIP//f4AiP8C/wB8//D+AHL/4v4Abf/n/gCD//D+AID/+P4Akf8J/wCg/yX/AKv/TP8AwP+l/wCf/yj/AAMA2v8Aj/8Q/wCe/xn/AJz/C/8Ahv/7/gCF/+7+AIr/+P4Ak/8C/wCc/xL/AKP/Lv8Arv9V/wDP/67/AKf/M/8Awv9M/wAQAPz/AK7/Mv8Apv8h/wCR/w7/AJn/Bv8AhP/7/gCL/wb/AJr/GP8Amv8x/wC4/17/AM3/tP8AuP87/wC6/1b/AM//bv8AKgAdAACw/zb/AKP/KP8Aof8b/wCf/xL/AJz/DP8Aof8e/wCs/zr/ALj/aP8A3//D/wCY/yT/ALv/Qf8AvP9e/wDM/3D/AEMAOQAAuf8+/wCy/zD/AK3/J/8Aov8d/wCf/x7/ALL/QP8Awf9x/wDh/7n/AJ3/Gv8AvP80/wCv/0j/ALz/Y/8A3v9+/wBGAE4AZLL/Rf8ApP84/wCf/zH/AJ//Mf8Aq/8+/wDA/3b/AN7/w/8As/8n/wC3/yr/ALb/P/8AxP9Y/wDI/23/AOT/gf8AawBvAGS3/03/ALn/Tf8Auf9K/wC6/1r/ANT/g/8A/P/Z/wCu/yv/AML/Nf8AsP82/wC6/07/AMX/Yv8Ayf9z/wAEAIX/AKQAogAAxP9g/wDC/2P/AM3/cv8A4P+i/wAOAPX/AKz/M/8AuP89/wC1/0P/ALj/SP8AxP9Z/wDY/3H/AAEAh/8ABgCa/wCpAP0AZOH/jv8A8P+h/wAKANn/ACsANwBkuf9F/wCx/0n/ALn/Uv8AyP9e/wDP/1z/AN//c/8ABQCJ/wAAAJr/AB0Aw/8A5gBcAWQIALv/AB4A/P8AKwBaAGS+/2H/ANX/a/8Atf9t/wDV/3f/ANT/fP8A0/97/wACAJP/ABIAqP8AKwDW/wAnAPf/AEgBxwFkOAAiAABJAJkAZNX/if8A9/+U/wDY/5f/APL/n/8ABACo/wDm/6z/AAwAuP8AIwDX/wAkABMAAEMAOAAAXwBfABieAVACZIIACQFk5v/f/wAJAO//AAcA9/8AFAAHAAATAPf/ABgABQAAMAAaAAA3ADMAAkAAbQBkOgCKAGSGAM0AZLwANgFkPgIGA2Q=","HJBTN":"AQDO/wCU//r+AJn/BP8Anf8J/wCU//b+AI3/6f4Aiv/u/gCb//f+AJj//f4Apf8O/wC7/yr/AL3/Uv8A1f+v/wCw/y//AA0A4/8Aov8X/wCx/yD/AK7/Ef8AnP8C/wCc//X+AKH///4AqP8I/wCz/xb/AL3/NP8Avv9b/wDi/7n/ALj/Ov8Az/9U/wAaAA0AAL//Of8Auf8n/wCl/xb/AK3/Dv8Am/8C/wCh/wz/ALH/Hv8Atf84/wDJ/2T/AOD/wP8Axv9C/wDI/17/AN//d/8ANAAvAADB/z3/ALf/L/8Atv8j/wC1/xn/ALP/Ef8AuP8j/wDB/0D/AMr/bv8A8P/O/wCp/yv/AMv/SP8Ay/9m/wDc/3n/AE0ASgAAyv9G/wDH/zj/AMH/L/8Auf8j/wC6/yP/AMT/Rv8A1/94/wD0/8T/AK//Iv8Ay/88/wDE/1D/AMr/bP8A7P+I/wBLAF8AZMb/Tv8Avv9B/wC6/zf/ALn/Nv8Avv9E/wDW/33/APL/0f8Aw/8v/wDG/zL/AMj/SP8A0f9h/wDY/3b/APH/i/8AcgCDAGTI/1b/AMn/VP8Ayf9Q/wDK/2H/AOj/iv8ADgDs/wC//zP/ANH/Pf8Axv8+/wDL/1f/ANL/a/8A2/98/wANAI//AIYAtQBk1/9o/wDV/2n/AOD/ev8A8/+q/wAcAA4AAML/Ov8AyP9D/wDG/0r/AMn/T/8A0/9g/wDl/3n/AAoAj/8ADwCj/wCoAAsBZPL/lP8ABwCo/wAWAOH/ADMATwBkyf9K/wDD/0//AMn/WP8A2f9k/wDf/2L/AO7/ef8ADwCQ/wALAKH/ACYAyv8A3gBlAWQUAMP/ACoABAAANgB0AGTM/2j/AOT/cv8Axf91/wDm/3//AOX/hP8A4/+C/wANAJv/ABwAsv8AMwDe/wAxAPb/ACkByQFkQgAsAABMAK8AZOb/kP8ABwCb/wDq/5//AAQApv8ADgCw/wD2/7T/ABcAwP8ALQDh/wAuABwAAE0APwAAZgBnAF54AUYCZHwAEwFk9v/q/wAUAPn/ABMAAgAAHwARAAAfAAIAACMAEQAAOwAsAAA+AEgAZEkAggBkQwCiAGSAAOAAZK0APgFkBgL1AmQ=","HJSB":"OAAEAADf/zj/AOP/Q/8A6P9H/wDh/zf/ANz/Kv8A2/8w/wDm/zf/AOX/Pf8A8P9N/wACAGj/AAwAj/8AIwDq/wDy/2r/AEUAGAAA6/9U/wD2/1z/APT/Tf8A5/9B/wDo/zX/AOz/Pv8A8/9G/wD4/1T/AAcAcP8ADgCX/wArAPP/APj/dP8AEgCK/wBSADsAAAAAdP8A+/9j/wDv/1T/APf/S/8A6P9C/wDt/0v/APj/XP8AAAB1/wAZAJ//ACsA+/8ABQB7/wANAJX/ACAArP8AbABZAAACAHj/APr/a/8A+/9g/wD7/1b/APn/T/8A/f9h/wAOAHz/ABkAqf8ANQAHAADw/2j/AAsAgf8AEQCe/wAeAK//AIAAcwAADwB//wAKAHL/AAMAa/8A/P9g/wD+/2L/AA8Agv8AIgCy/wA4AP3/APT/Xv8ACgB0/wAEAIv/ABEApP8AKAC9/wCEAIkAZA4AiP8ABQB9/wAEAHT/AAUAc/8ACgCB/wAgALj/ADYACQAAAwBp/wAGAGv/AA4Agf8AGwCY/wAfAK3/AC4AwP8AlQCrAGQTAJD/ABQAjf8AFgCK/wAZAJz/ADAAxP8ASAAiAAD+/27/ABgAdP8ABgB5/wAVAJD/ABwAo/8AIQC0/wA9AMP/AKwA2wBkIACg/wAeAKP/ACkAtP8ANgDl/wBWAEMAAAEAdP8ADgB8/wANAIP/ABEAiP8AGwCY/wAnAK//ADoAwv8APwDX/wDNACwBZDAAzP8APQDf/wBMABkAAGwAgwBkDwCE/wAKAIn/ABIAkf8AIACb/wAkAJn/AC4Ar/8AQADE/wA7ANf/AFIA/f8A/gB9AWRGAPr/AFwAOwAAbgCnAGQXAKL/ACgAqf8AEQCv/wArALX/ACoAu/8AJwC6/wBAAND/AEwA5v8AXwAQAABdACoAADcB0wFkcABgAACBANcAZCkAyP8AOwDR/wAuANb/ADkA3f8AQQDl/wA1AOz/AEkA9f8AXQAVAABeAE4AAHcAcAAAjQCTAGR7AT8CZKkALAFkNAAgAABJACoAAEkANAAAVABDAABTADQAAFYAQQAAawBZAABwAHYAZH0AsABkeADRAGSrAAEBZMkAUAFkxAHaAmQ=","HJBB":"kgBOAAAxAI7/ADYAmP8ANwCc/wAtAI3/ACgAgf8ALACH/wAuAIr/AC8Akv8ANgCh/wA+ALn/AEsA4f8AegA5AABFALz/AJgAYgAAOQCo/wA+AK7/ADYAof8AMwCW/wAuAIr/ADEAkf8AMwCZ/wA5AKf/AEMAwf8AUQDq/wB+AEEAAEoAxf8AUwDY/wCfAHkAAEcAxP8APAC1/wA1AKn/ADQAnv8AMgCW/wAxAJ//ADkAr/8AQgDH/wBRAPD/AIIASQAATQDK/wBgAOL/AGoA9/8AqwCRAABIAMf/AEMAvf8AQACx/wA7AKf/ADUAof8APACy/wBGAMz/AF0A+v8AiQBVAABAALr/AE0Az/8AYwDr/wBpAPn/ALgAsAAASQDO/wBDAML/AEMAuv8AOQCy/wA6ALT/AEcA0f8AXwACAACEAE8AAD4Asf8ARgDD/wBSANr/AGcA8f8AdgAHAADBAMUAZFMA1v8ATADL/wBDAMT/AEIAxP8ARQDR/wBgAAgAAI0AXAAARQC4/wBGALv/AE4Az/8AYADk/wBqAPj/AHUACQAAzgDfAGRbAN3/AFcA2v8AUADZ/wBaAOv/AGcAFAAAmwBtAABJALz/AEgAwP8ATADH/wBcANv/AGQA7f8AbAD9/wBxAAkAAN4ACAFkWgDq/wBdAO7/AGQA/v8AdwAyAACqAIgAAEgAw/8ASwDJ/wBNANH/AFYA1f8AVgDj/wBoAPn/AHEACQAAewAbAAD2AEwBZHMAFAAAdQAoAACNAGcAAMMAxABMTwDR/wBSANf/AFMA3/8AXwDn/wBWAOX/AGYA+f8AcgAMAAB4ABwAAI0AQAAADAGSAWSAAEMAAJkAhAAA0QDmAGRhAO7/AGMA9P8AZgD8/wBpAP//AGoABQAAaAAFAABzABkAAHwAKgAAkABTAACdAG4AACUB2QFkpgCmAA3eAAsBZG4AFQAAcQAcAABzACIAAHYAJwAAeAAwAAB9ADgAAIEAQAAAjABaAACkAJEAAK8ArwAUvgDRAGRFATICZPQASwFklwBnAACbAG8AAJ8AdwAApgCCAACbAHwAAKQAigAArwCaAAC8ALMAANMA6gBk3wAKAWTrACwBZAIBaAFkdAG0AmQ=","COBTN":"BADJ/wCQ/+X+AJX/8P4Am//4/gCR/+b+AIn/1v4Ah//e/gCX/+v+AJX/8P4Aov8B/wCw/xz/ALj/Sf8A1P+w/wCr/xz/ABAA6f8Anv8D/wCu/xH/AKv/Af8AmP/w/gCY/+b+AJz/8/4Ap//7/gCw/wr/ALb/Jv8Au/9R/wDj/7r/ALT/J/8Ay/9C/wAfABYAALv/Kv8Atv8X/wCg/wT/AKr///4Al//1/gCd//7+AK//EP8Aq/8o/wDG/1v/AOP/w/8Aw/80/wDE/0//ANr/af8APAA8AFe//zL/ALT/Iv8AtP8Z/wC0/xP/ALL/Cf8AsP8a/wC8/zf/AMr/a/8A+P/W/wCm/xv/AMT/Ov8Axv9Y/wDZ/2//AFoAWQABxf86/wC//y//ALj/Kf8AuP8b/wCr/xv/AL7/Pv8A1/91/wACAM7/AKr/Ef8AxP8s/wC7/0D/AMb/YP8A6P99/wBMAHEAZMH/RP8AuP86/wC3/zD/ALX/MP8Auf8//wDW/3z/APv/4f8Avv8h/wDC/yT/AMH/Ov8Azv9Z/wDT/27/AO7/gv8AagCdAGTE/1P/AMf/Uf8Axv9M/wDH/17/AOn/jf8AFQAAAAC7/yn/AM3/NP8AvP80/wDI/1L/AND/Zv8A1/92/wAPAI7/AI4A3gBk1/9n/wDU/2f/AOD/f/8ABACz/wAkACUAY7r/L/8Axf84/wDD/z7/AMf/SP8A0f9a/wDn/3P/AA0Ajf8AEwCj/wCwADUBZAEAkv8ADACu/wAdAOz/ADYAYABkxP9A/wC+/0T/AMT/TP8A2P9d/wDe/1v/APD/df8AEwCO/wAPAKD/ACsAyf8A7QCFAWQZAMX/ADAADAAAOgCFAGTG/1z/AOL/Z/8Avv9n/wDj/3j/AOP/fv8A4f9//wAPAJr/ACAAuP8AOgDw/wA3AAoAAEMB5gFkSAAxAABUAMcAZOX/if8ACQCU/wDq/5f/AAgApP8AEgCu/wADALf/ABwAyf8ANQD1/wA1ACoAAFQASwAAcgBuAACYAWICZIcAKgFk+f/u/wAYAP//ABgACAAAJgAbAAAmAA4AACoAJAAAQwBCACFCAF0AZFIAlABkSgCyAGSMAPkAZLsAVwFkKwIPA2Q=","COSB":"PQAIAADe/yb/AOL/MP8A6f85/wDh/yf/ANv/Gf8A3P8f/wDn/yv/AOf/Mf8A8f9B/wADAFr/AA8AiP8AKADx/wDw/1r/AEoAHwAA6v9D/wD1/0//APP/QP8A5/8x/wDo/yb/AOz/M/8A9f87/wD5/0j/AAgAY/8AEgCR/wAxAPr/APf/ZP8AEwB9/wBZAE0AAAEAaP8A+/9W/wDv/0X/APf/Pf8A6f82/wDu/z//APr/T/8AAQBn/wAcAJn/ADIABAAABgBv/wAOAIr/ACEAo/8AdABxAAAEAG//APr/Yf8A/P9W/wD9/1H/APz/SP8AAABZ/wARAHT/AB4Aqv8APgAUAADw/1r/AAwAdv8AEgCT/wAhAKn/AIoAiwBiEQB3/wANAGr/AAUAZv8A//9a/wAAAFr/ABIAe/8AKACz/wBBAAwAAPP/UP8ACgBo/wAEAH3/ABMAnP8AKgC3/wB6AKMAZBAAfv8ABwB2/wAGAG7/AAcAbf8ADQB9/wAmALr/AD8AIAAAAwBc/wAHAF//AA8AdP8AHQCR/wAiAKb/AC8Auf8AlwDIAGQWAI3/ABgAiv8AGQCG/wAcAJj/ADYAyf8AUgA9AAD+/2T/ABoAbf8ABwBv/wAYAIz/AB8AoP8AIwCv/wBBAML/ALkA/gBkJACg/wAiAKH/AC4Auf8APgDu/wBeAGYAZAIAav8AEABz/wAQAHr/ABUAg/8AHwCU/wArAKz/AD8Awf8ARQDY/wDUAEsBZDYAy/8AQwDn/wBUACUAAHEAmABkEgB6/wAMAH//ABQAh/8AJACX/wAoAJX/ADIArf8ARADD/wBAANb/AFgA/v8ABQGSAWRNAP7/AGMAQQAAdQC4AGQYAJb/ACoAn/8AEgCj/wAuALH/AC0At/8AKwC4/wBEAM//AFEA7f8AZwAiAABlADsAAEIB5gFkeABiAACKAPMAZC0AxP8APwDN/wAyANP/AD8A3/8ASADo/wA7AO7/AFAAAAAAZQAoAABmAFwAAH8AeQAAlwCZAGSKAVMCZLIARwFkOwAqAABQADcAAFEAQgAAXABTAABcAEUAAGAAWwAAcwB2AGR3AJEAZIYAxgBkgADiAGS1AB0BZNMAbAFk2wHtAmQ=","COBB":"mgBXAAAzAID/ADgAif8AOwCS/wAxAIH/ACoAdP8ALwB8/wAyAIP/ADQAjP8AOwCa/wBCALD/AFMA4v8AhwBHAABHALD/AKEAbgAAOwCa/wBCAKX/ADkAlv8ANgCK/wAxAH//ADUAif8AOACT/wA9AKH/AEcAuP8AWQDp/wCKAE8AAEwAuf8AVQDN/wCpAIgAAEoAu/8APwCr/wA4AJ3/ADcAk/8ANgCO/wA2AJj/AD4AqP8ARQC+/wBZAPD/AI8AWQAAUQDC/wBkANv/AG0A8f8AtgCtAABOAMP/AEgAtv8ARACs/wBCAKX/ADwAn/8AQwCw/wBMAMj/AGgAAQAAlwBnAABDALH/AFAAx/8AZwDk/wBvAPj/AMIAxABkTgDI/wBIAL3/AEkAuf8AQACx/wBBALH/AE0Az/8AagAJAACTAGIAAEEApv8ASQC6/wBVANH/AGwA7f8AfAAFAADLAN0AZFgA0f8AUgDJ/wBJAMP/AEkAxP8ATQDS/wBsABEAAJ0AdgAASACw/wBJALL/AFAAxv8AZQDi/wBvAPb/AHoABwAA2QD/AGRhAN7/AF4A3f8AVgDa/wBhAOz/AHMAHwAAqgCSAABNALf/AEwAu/8AUADB/wBjANv/AGoA7/8AcgD9/wB3AAsAAOgAKQFkYQDv/wBkAPL/AG4ACgAAhQBGAAC5ALAAAE0Av/8AUADF/wBSAMz/AF0A1v8AXQDk/wBvAPv/AHgADQAAggAiAAD+AGcBZHsAHAAAgQA3AACZAHQAAM4A5ABkVADN/wBWANP/AFgA2v8AZQDn/wBdAOX/AG4A/P8AeQAPAAB/ACIAAJUASQAAEQGhAWSKAE4AAKMAjgAA2gACAWRlAOj/AGcA7v8AagD2/wBvAP//AHEABwAAcAAIAAB7ABwAAIYANwAAmwBkAACnAHsAACkB4wFksACtAADnACgBZHYAGQAAeQAeAAB7ACYAAIEAMAAAgwA5AACJAEIAAI0ATQAAmgBxAACwAKEAALkAugBjxwDYAGRIATgCZPoAYAFkogB2AACmAH4AAKwAjAAAtACaAACpAJAAALMApQAAvgC+AB3JANkAZN0ACgFk5wAlAWT0AEgBZAgBfQFkdgG3AmQ=","BTNSB":"QQANAADa/x//AN7/J/8A5f8w/wDd/x3/ANf/EP8A2P8Z/wDl/yX/AOb/L/8A7v9E/wADAGn/ABIAmv8AMgAJAADu/1X/AE8AOwAA5v87/wDy/0n/AO//Of8A5P8r/wDl/yL/AOr/Lv8A9P87/wD1/07/AAsAdP8AFgCk/wA7ABUAAPT/XP8AEgB4/wBeAFgAAP7/Xv8A9/9M/wDq/zz/APL/Nv8A5v8u/wDs/zr/APT/Uf8AAQB0/wAgAKz/AD0AHwAABABp/wAOAIX/ACAAm/8AfAB8AAQDAGb/APb/Wf8A+P9Q/wD5/0r/APj/Rf8A//9c/wATAIT/ACMAvv8ASQAxAADr/1H/AAoAcP8AEACL/wAgAKL/AJsAmwBBDwBw/wAKAGX/AAQAYP8A+v9Y/wAAAF//ABUAjP8ALgDN/wBNACwAAO7/Sf8ACQBk/wACAHb/ABIAlv8AKQCy/wCHALkAZA4AfP8ABgB0/wAGAG7/AAcAdv8ADwCP/wAuANr/AEoAPwAAAgBY/wAGAF3/AA0Ab/8AHQCO/wAhAKL/AC8Auf8ApADsAGQVAI3/ABkAjf8AGwCU/wAiALX/AEEA8/8AXQBiAGT9/2D/ABoAbP8ABgBp/wAYAIf/AB8AnP8AJACv/wBCAMT/AL4ALQFkJwCo/wAoALj/ADcA3f8ASgAdAABjAH0AZAIAav8AEgB1/wAQAHj/ABUAgv8AIACT/wAtAK//AEEAxv8ASQDi/wDfAHYBZD4A5f8ATQANAABgAE8AAHoAsABkEgCA/wANAIX/ABUAi/8AJgCd/wAqAJz/ADUAt/8ASQDT/wBHAO7/AGEALwAAGgG8AWRXACIAAHAAaAAAgADWAGQbAKb/AC4Asv8AFQCw/wAzAMH/ADIAyP8ALwDL/wBMAPb/AFsAHAAAcQBMAABvAF4AAGMBDwJkiQCKAFSUAAwBZDIA1/8ARQDi/wA3AO//AEUA//8ATwAOAABEABkAAFwAMAAAcgBZAABwAIUAZJAAnwBksQDAAGS3AXgCZMIAWAFkRQBGAGJbAFQAAF0AXwBjZwBvAGRoAGcAAWYAegBkfgCXAGSEALEAZJIA3gBkiwD+AGTGADgBZOQAgAFkCgL5AmQ=","BTNBB":"ogBjAAA4AH3/ADsAgv8APwCL/wA0AHr/AC4Abv8AMwB3/wA3AIH/ADsAjf8ARACh/wBQAMb/AGUA9v8AmQBmAABMAK7/AKgAegAAPwCW/wBGAKD/AD0Akf8AOgCH/wA2AHz/ADsAif8APwCW/wBHAKn/AFYAz/8AagAAAACcAG4AAFAAtP8AWQDK/wCwAI8AAE0As/8AQgCi/wA6AJb/ADoAjv8AOwCK/wA7AJf/AEYArP8AUwDS/wBqAAQAAKIAdgAAVQC9/wBpANn/AHEA6/8AvQC6AABQALv/AEsAsP8ASACn/wBGAKH/AEIAnv8ATAC2/wBbAN3/AHsAFgAAqQCHAABHAKv/AFUAw/8AagDe/wByAPH/AMoA1wBkUQDC/wBLALj/AE4Atv8ARgCx/wBKALn/AFwA5v8AfwAjAACmAIYAAEUAov8ATgC4/wBYAMz/AHAA6f8AgAAAAADVAPQAZFwAz/8AWADL/wBQAMb/AFMAzv8AXQDr/wCDADIAAK4AmwAATQCt/wBOALH/AFQAwv8AaQDe/wBzAPL/AH8ABgAA5AAdAWRnAOD/AGUA4f8AYgDq/wB1AA8AAI0ASAAAuwC6AABTALf/AFIAvP8AVAC//wBoANn/AG8A7f8AeAAAAAB9AA8AAPUAUgFkbAD8/wB1AA8AAIQAMgAAnwBvAADHANMAZFQAwv8AWADK/wBYAM3/AGMA1v8AYwDl/wB2AP//AH8AEgAAjAAvAAAJAY8BZI0AOgAAlABcAACxAJwAANoAAAFkXQDV/wBgAN3/AGAA4P8AbwDu/wBmAO3/AHgABwAAhQAfAACPAD0AAKYAZgAAHAHFAWScAHIAALkAswAA4wAaAWR0AP//AHYABgAAeAALAAB+ABUAAIAAHQAAgAAhAACNAD4AAJsAYgAArgCOAAC4AKQAADMBBAJkxQDMAGTuAD8BZIcALQAAigA0AACMADkAAJIARQAAlgBRAACeAGYAAKYAeQAAswCdAADGAMoAY84A3wBk2wD3AGRSAVcCZAABdQFktACZAAC4AKEAAL0AqQAAxQC6AAC8ALUAAMQAyQBkzgDiAGTXAPsAZOgAJQFk8QA9AWT6AF4BZA0BkgFkdgG8AmQ=","SBBB":"pgCCAAA8ALX/AEAAvP8ARADE/wA5ALr/ADYAuP8AQADN/wBLAOH/AFYA9/8AaAARAAB3AC8AAIgAWwAAqwCnAABPAN//AK4ArgAAQgDK/wBKANT/AEIAzP8AQwDN/wBEANL/AE8A6f8AWwD//wBsABgAAH4AOAAAkABkAACwALAAB1QA5/8AXQD4/wC4AMYAZFIA5/8ARwDe/wBCANv/AEgA4/8AUQDt/wBXAAIAAGwAHgAAfAA9AACQAG4AALUAuQBkWgDv/wBuAAYAAHcAGAAAxwDoAGRXAPP/AFYA9P8AWQD7/wBeAAUAAGMADgAAdAAsAACGAE4AAKIAhgAAvQDMAGRMAOT/AFoA+P8AcgASAAB5ACIAANYAEAFkXAAIAABcAA4AAGYAGgAAZgAiAABzADQAAIgAWgAApQCVAAC5AMwAZE0A5f8AVQD2/wBiAAoAAHoAJAAAiwA8AADjADkBZHEAKQAAcwAxAABzADoAAH4ASgAAiQBmAACoAKMAAL8A3gBkWwD7/wBcAP7/AGMADwAAegApAACEAD4AAJEAVAAA8QBkAWSHAE0AAI0AWQAAjwBlAAChAIcAAK4AsQBjxgDvAGRmAA8AAGUAEwAAagAYAAB/ADIAAIcARwAAkQBbAACZAHAAAP8AjwFkkQBsAACfAIUAAK0AoAAAvADLAGTPAAIBZG4AIgAAcwApAAB0AC8AAIMAOwAAgwBNAACXAGcAAKIAfQAArQChAAAPAb8BZLIApwAAuQC+AGTIAOkAZNsAJgFkfgA7AACDAEEAAIQARwAAlQBYAACNAF0AAKAAegAArQCaAAC0AK8AAMUA0ABkHgHmAWS+AMsAZM0A9gBk4QA8AWSXAF0AAJsAYwAAnwBqAACmAIEAAKgAjgAAqQCXAAC1ALAAAL8AxwBkzQDlAGTUAPIAZC8BEAJk1AAIAWTmAFQBZKgAjwAArACXAACuAJ8AALUAsAAAuAC+AGS/AM0AZMIA2ABkywDvAGTZAAwBZN4AGQFk5gAqAWRAAT8CZPAAcgFkwwDRAGTIANoAZMwA4gBk1ADzAGTLAPEAZNEAAQFk1gARAWTbACEBZOcAQwFk7ABXAWTxAG4BZPsAiwFkUQF0AmQ="}},{"n":5,"depth":20,"bba":0,"open":2.2,"icm":false,"rows":{"HJCO":"qv+U/wBI/9L+AEz/3f4AUf/o/gBG/9X+AD//x/4APP/J/gBM/87+AEf/z/4AUv/d/gBp//L+AHT/C/8Ai/9v/wBj/wv/ALH/of8AVP/v/gBi//3+AGD/7P4ATP/f/gBN/8z+AFH/1P4AVv/W/gBb/+P+AHD/+f4Adf8S/wCV/3b/AGv/Fv8AiP8t/wDn/73/AHD/F/8AaP8E/wBU//L+AF3/4/4AS//X/gBP/9v+AFn/6v4AZP/+/gCB/xv/AJP/gP8Aev8j/wCD/z//AJf/WP8ACADk/wBy/yH/AGX/E/8AZf8B/wBj//X+AF7/5f4AYP/2/gB2/wz/AIP/LP8AoP+P/wBd/wv/AID/J/8Ahf9I/wCV/2H/ABsA/v8Af/8p/wB6/xX/AG//C/8AY//4/gBh//X+AHr/Ef8Ai/8y/wCf/4H/AGD/Av8AfP8Y/wBz/zD/AIX/VP8An/9w/wAcACAAZHz/Lf8Acf8f/wBs/w3/AGr/Cf8AdP8P/wCI/zX/AJr/jf8Adf8J/wB4/wr/AH7/IP8Ajv9D/wCT/1n/AKP/bv8ANQA1AACB/y//AIH/Jf8Af/8a/wCD/yT/AJb/Nf8A0P+U/wBv/w3/AIr/Ev8Adf8V/wCF/zb/AI//TP8AlP9e/wC0/2n/AFcAVwApj/80/wCJ/zH/AJP/PP8Anf9P/wDc/6j/AHH/Df8Af/8U/wB8/xv/AID/J/8Ajf83/wCb/1P/ALH/Yv8Atv90/wCCAJAAZJ7/Uv8AqP9c/wDc/3X/AAUA2/8Aff8b/wB3/x//AH3/J/8Akf86/wCT/zX/AJ7/T/8Asv9e/wCt/23/APT/j/8AigDcAGTa/2b/APL/of8ADgAPAGSG/zX/AJj/PP8Aff9B/wCb/0//AJr/VP8AmP9S/wCv/2D/AOf/dv8AAACd/wD7/63/AMAASAFkDADc/wAGAEEAZJn/T/8Aq/9W/wCc/1z/AKr/aP8Asf9u/wCi/3H/AOH/bf8A+P+I/wD3/7b/ABYA3f8ALgAUAAAAAe8BZDYAuQBkpP+q/wDg/7T/AN7/v/8A7f/Q/wDo/73/AOn/yf8ABADY/wALAOb/ABwAGQAA+v85AGQzAHEAZF4A4QBkYwHjAmQ=","HJBTN":"wf+X/wBk/9P+AGj/3v4Abf/p/gBk/9b+AF3/yP4AWv/K/gBp/8/+AGT/0v4Ab//i/gCE//T+AI7/DP8ApP9y/wB9/wr/AOr/pf8AcP/v/gB9//3+AHv/7f4Aaf/g/gBp/83+AG3/1f4Ac//Z/gB3/+f+AIv/+/4Aj/8U/wCt/3n/AIT/Fv8AoP8s/wD6/8H/AIr/F/8Ag/8E/wBx//P+AHn/5P4AaP/Z/gBr/97+AHb/7v4AgP8A/wCb/xz/AKz/hP8Ak/8i/wCb/z//AK7/WP8AEQDj/wCM/yL/AIH/FP8AgP8C/wB///b+AHr/6P4Aff/6/gCS/w7/AJz/Lv8AuP+S/wB4/wz/AJj/J/8Anf9J/wCs/2H/ACQAAwAAmf8p/wCT/xb/AIr/DP8Af//7/gB+//r+AJX/E/8Apf80/wDR/4f/AHz/A/8Alf8Y/wCN/zH/AJ7/Vv8Atv9x/wAmACYAQ5f/L/8AjP8h/wCI/xH/AIb/Dv8Aj/8R/wCi/zf/AMv/lf8Ajv8K/wCR/wr/AJf/If8Apv9E/wCr/1r/ALv/b/8APgA7AACb/zH/AJv/KP8Amf8f/wCd/yb/AK//N/8A4/+a/wCJ/w7/AKP/Ev8AkP8W/wCf/zj/AKj/Tf8Arf9g/wDg/2r/AF4AXgBkqP84/wCj/zb/AK3/P/8Azv9S/wDx/7D/AIv/EP8AmP8W/wCW/x3/AJr/Kv8Apv86/wCz/1b/AMr/ZP8A7P94/wB3AJsAZLb/Wf8A3f9h/wDq/3n/AA8A5v8Al/8e/wCR/yP/AJj/Kv8Aqv8+/wCs/zn/ALf/U/8A5/9i/wDj/3L/AP7/k/8AqADxAGTo/3T/AP7/pv8AGQAZAGGf/zf/ALH/Pf8Al/9E/wCz/1H/ALL/Vv8AsP9U/wDk/2L/APP/ef8ABwCd/wADALH/AOAAWwFkFADc/wAZAFAAZLD/UP8Az/9W/wC0/13/ANH/af8A6P9v/wC6/3T/AOz/bv8AAACH/wAAALf/AB0A4v8AMwAZAAAoAfoBZEkAwQBkxv+u/wDt/7b/AO3/wf8A+f/R/wD2/8D/APj/zv8ADADa/wATAOz/ACQAJABQEwBIAGRFAH4AZHMA6ABkkwHhAmQ=","HJSB":"EgDQ/wC2/x7/ALr/KP8Av/8y/wC3/yL/ALP/Fv8AsP8Y/wC8/xz/ALj/HP8Awf8q/wDS/zv/ANf/Uv8A4/+u/wDK/0//ABoA3P8Av/84/wDM/0X/AMr/Nv8Avf8r/wC9/xn/AMD/If8Axf8i/wDJ/y//ANj/Qf8A2f9Z/wABALT/AND/Wv8A5/9t/wAoAPr/ANb/XP8A0P9L/wDD/z3/AMr/L/8AvP8l/wC+/yf/AMj/Nv8Azv9H/wDi/2D/AAIAv/8A3P9l/wDk/3//APX/lv8APgAaAADZ/2b/AND/Wv8Az/9K/wDQ/0D/AMz/MP8Azv9B/wDe/1P/AOX/cf8ACwDM/wDG/1P/AOD/af8A5/+I/wD0/5//AE8ANAAA5f9t/wDf/1z/ANj/VP8Azv9C/wDO/0H/AN//WP8A6/93/wAMAMD/AMv/Sf8A4P9c/wDa/3T/AOn/lf8ABwCu/wBTAFMAQOT/cv8A2/9m/wDY/1b/ANb/U/8A2v9X/wDk/3n/AAoAwv8A2v9P/wDc/0//AOL/ZP8A8P+E/wD0/5n/AAsArP8AaQBnAADn/3X/AOf/af8A5f9i/wDm/2n/AAIAef8AFgDN/wDV/1T/AOz/Vv8A3P9c/wDr/3r/APL/jv8AAACf/wAYAKb/AIcAiABk8f93/wDt/3b/AAEAf/8ACACS/wAiAN//ANf/Uv8A4v9Y/wDh/1//AOf/a/8A7/95/wAFAJL/ABUAnv8AGgCw/wCHALoAZAgAk/8AEACb/wAZALL/ADwADgAA4v9g/wDd/2T/AOP/bP8A9P99/wD//3j/AAkAkP8AFwCd/wAUAKz/ACcAx/8ApwAAAWQXAK3/ACkA2v8ARgBGAFPp/3f/AAEAfP8A4v+D/wAEAI//AAMAlP8AAgCS/wAVAJ7/ACAAs/8AMADP/wAsAOH/AMsAYAFkPQAOAABEAHIAZAAAjv8AEACT/wAEAJv/AA8Apf8AFgCr/wAKALD/ABkArP8AKwC+/wArAOn/AEQADwAAWABDAADzAOsBZGIA2ABkCgDk/wAbAOv/ABsA9v8AJgAEAAAjAPP/ACUA/f8ANwAFAAA+ABUAAE0ARgAAOgBnAGRiAJsAZH0A+gBkNAG5AmQ=","HJBB":"VwAFAAD//2H/AAMAa/8ABgB1/wD7/2b/APX/W/8A+P9d/wD7/2H/APr/YP8A//9t/wABAHz/AAcAkP8AMwDo/wAQAI7/AFcAEQAAAgB4/wAKAIX/AAEAd/8A//9u/wD6/17/AP7/Zv8A/f9l/wAAAHH/AAYAgv8ADACX/wA1AO7/ABUAmP8AHQCp/wBdACoAABEAmv8ABQCL/wD9/3//AP3/cf8A/v9q/wD5/2r/AAAAef8AAwCI/wALAJ7/ADsA+P8AGwCi/wAwALv/ADkA0P8AagBFAAAVAKX/AA8Amv8ADACM/wAKAIL/AAEAc/8ABQCD/wAKAJT/AB0Ar/8AQQAFAAALAJL/ABgApv8AMwDF/wA6ANn/AHUAXAAAEwCr/wAMAJv/AA8Alf8AAgCD/wACAIT/AAkAmP8AHQC0/wA5APr/AAkAiv8AEACb/wAcALL/ADgA0f8ASwDp/wB8AHwATB8Asf8AGACn/wALAJb/AAgAlf8ABwCY/wAbALf/AD4AAgAAEQCP/wARAI//ABcAo/8AMADB/wA6ANX/AEYA5/8AhgCOAGQpALX/ACEAqf8AEwCi/wAaAKn/AB0As/8ASAAGAAAWAJT/ABMAlf8AFwCc/wAuALn/ADQAy/8APADb/wA+AOL/AJQArABkIAC0/wAhALX/ACQAvf8AKwDK/wBZABkAABMAkv8AFQCW/wAVAJ3/ACUAqv8AIAC2/wA2AM//ADwA2f8ARgDq/wCoANkAZDYAz/8AMADX/wA8APL/AHMAQQAAFwCe/wAZAKL/ABkAqf8AKwC6/wAeALb/ADIAzf8AOgDZ/wA+AOb/AFMA//8AvwAZAWQ4AOj/AEsAEAAAhABmAAAnALT/ACkAuP8ALADB/wAxAMv/ADEA0P8ALQDP/wA0ANr/AD4A7f8ATgAHAABaABkAANoAcAFkXABQAACVAKQAZC4AyP8ALwDM/wAxANT/ADYA3v8ANwDk/wA7AOn/ADkA5v8AQQD3/wBXABkAAGQAPQAAeAB4AFT9AOQBZLAA9ABkUwAaAABWACEAAFwAKwAAZAA3AABSACcAAFcAMQAAXwA1AABrAEYAAIMAbAAAkwCXAGSiAMcAZL4AEgFkMAGUAmQ=","COBTN":"u/+1/wBV/+r+AFn/9P4AXf/4/gBT/+T+AE3/1f4ASv/d/gBa/+P+AFb/6P4AY//7/gB3/w7/AIX/QP8Anf+R/wBw/yH/APD/wv8AYv8G/wBu/w7/AGz//P4AW//u/gBa/+H+AF//6f4AZf/x/gBs/wH/AH7/Fv8Ah/9I/wCn/5j/AHf/K/8AlP9D/wD//9r/AHz/Jv8AdP8S/wBk/wD/AGv/9/4AWv/s/gBd//T+AGv/B/8Ac/8a/wCT/0//AKX/of8Ahf8y/wCN/1D/AKL/aP8AGADy/wB9/yr/AHL/G/8Acf8P/wBw/wP/AGv/+P4AcP8M/wCE/yL/AJP/W/8AsP+s/wBp/xr/AIv/Nv8AkP9X/wCf/2r/AC0AEQAAjP8v/wCF/yH/AHv/F/8AcP8J/wBx/wr/AIf/Jf8AnP9i/wDS/6L/AG7/EP8Aif8n/wCB/z7/AJD/Xf8Aqv94/wAxADQAZIr/Of8AgP8r/wB8/x7/AHz/Hv8Ag/8k/wCb/2f/AM//rv8Agf8d/wCE/x7/AIz/NP8Amf9R/wCe/2X/ALD/ev8ASQBSAGSO/0H/AI//O/8AkP83/wCR/0L/AKr/c/8A6/+4/wB7/yH/AJf/J/8Ag/8p/wCS/0X/AJv/WP8Aov9q/wDp/3r/AHUAdQBanf9N/wCb/1T/AKT/XP8Azv+M/wD7/8r/AH7/Jv8Ai/8t/wCK/zP/AI3/Ov8Amf9I/wCn/2P/ANn/dv8A7f+M/wB+AL4AZK//d/8A4P+F/wDy/7X/ABoAGwBkjf83/wCH/zz/AI7/Q/8Anv9Q/wCh/0r/AK7/ZP8A6v96/wDm/4//AAMAsP8AsgAYAWTt/6j/AAUA3/8AEABAAGSU/1H/AKb/WP8AjP9c/wCn/2T/AKb/aP8Apv9m/wDm/37/APn/lf8ADgDA/wALAOP/APIAhQFkHAAXAAApAHoAZKn/gv8A0/+J/wCt/47/AND/lf8A7P+b/wC0/6L/APX/p/8ACwDA/wAJAO//ACYAJgAhOgBPAGQ9ARcCZFkA3ABktP/L/wDx/9T/APD/3f8A/f/6/wD7/9j/AAEA5f8AFwD3/wAeAA4AAB0ASABkFgBtAGRWAKcAZIQABAFkswHiAmQ=","COSB":"GADn/wC0/yn/ALj/M/8AvP83/wC0/yX/ALD/GP8Arv8f/wC7/yT/ALf/KP8Awf85/wDS/0v/ANv/eP8AAADH/wDI/1v/ACEA8/8Avv9D/wDK/0r/AMj/Ov8Auv8u/wC7/yL/AL//Kv8Axf8u/wDJ/z7/ANj/Uv8A3f+A/wAHAM3/AM7/Zf8A5v96/wAuAAsAANT/Yf8Azv9P/wDA/0D/AMr/N/8Au/8t/wC9/zP/AMj/Rf8Azv9W/wDm/4b/AAgA1/8A2v9r/wDi/4b/APz/nP8ARQAhAADW/2T/AM3/WP8Azv9M/wDO/0L/AMr/Nv8Azf9J/wDe/13/AOn/kv8AEADg/wDE/1b/AN//bv8A5v+O/wDy/5//AFkAPgAA4v9p/wDe/1z/ANf/VP8Azf9G/wDO/0j/AN7/YP8AAACY/wATANj/AMn/Tf8A3v9h/wDY/3j/AOb/lP8ABwCs/wBeAF0AAOL/c/8A2v9n/wDW/1n/ANX/Wv8A2f9f/wDp/53/ABIA3f8A2f9Y/wDc/1n/AOL/bf8A7/+I/wD//5v/AA0Arv8AdAB4AGTo/3v/AOj/cv8A5/9x/wDo/3z/AAwAqP8AIgDu/wDV/1z/AO3/YP8A2/9k/wDq/33/APH/j/8AAgCh/wAcAK7/AJgAmABd/f+D/wDx/4z/AAYAlP8AEgDB/wAuAP7/ANb/Xv8A4v9k/wDh/2v/AOX/cf8A7v9+/wAGAJf/ABgAqP8AHQC9/wCRANcAZA0Aqv8AFgC2/wAjAOT/AEkASQA64/9v/wDe/3T/AOX/ev8A8/+G/wABAIH/AAwAmP8AHACt/wAZAMH/AC0A3v8AsQAnAWQfANf/ADMADQAAPABsAGTp/4f/AAUAjf8A4/+T/wAHAJn/AAYAnf8ABACc/wAbALH/ACcAyP8AOADp/wA2AAwAANUAhAFkRwBDAABNAJsAZAgAtP8AGAC6/wAMAMD/ABUAxv8AHgDM/wASANP/ACUA3P8ANgDt/wA1ABgAAE4APwAAYABzAGT7AAICZGoA7gBkDwD9/wAiAAQAACMADgAALQAYAAAsAAgAADAAFQAARAAkAABKADUAAEQAbgBkQwCVAGRrAMMAZIUAEQFkPQG6AmQ=","COBB":"YQAmAAAEAH7/AAgAh/8ACgCK/wD+/3v/APn/cf8A/v94/wABAHz/AP//gP8ABgCN/wAIAJv/ABQAt/8AQAADAAAWAKn/AGIAMgAABwCV/wAOAJv/AAUAjf8AAwCE/wAAAHr/AAQAgv8AAgCF/wAHAJL/AA0Aov8AGgC+/wBCAAkAABoAsv8AIwDD/wBnAEgAABUAr/8ACACg/wAAAJT/AAIAjP8ABACG/wD9/4r/AAYAmP8ACQCm/wAYAMT/AEcAEwAAHwC3/wA1AM//AD4A4/8AcgBcAAAWALP/ABEAqf8AEACg/wANAJf/AAQAjP8ACQCc/wAPAKz/ACkAz/8ATgAcAAAOAKb/ABwAuv8ANwDX/wA9AOb/AH8AfwAFFQC4/wAPAK3/ABIAp/8ABACa/wAFAJv/AA4Ar/8AKQDV/wBIABQAAA0Anv8AFACv/wAgAMX/ADsA3v8ATQD0/wCHAJQAZCMAw/8AHAC5/wAOAKz/AAwArP8ADACv/wApANr/AFEAIQAAFwCn/wAYAKn/ABwAu/8ANADT/wA+AOX/AEsA9v8AkwCtAGQvAMv/ACcAw/8AGwDA/wAkAMr/AC8A5P8AXgApAAAcAK3/ABkAr/8AHQC1/wAyAMv/ADgA2/8AQADr/wBFAPb/AJ8AywBkJwDS/wAsANr/AC8A4f8APQD7/wBuADkAABgArv8AGgC0/wAbALr/ACgAwP8AIwDL/wA5AOP/AEIA8f8ATQAFAACzAAEBZEAA9/8APQD7/wBOAB8AAIYAagAAHgC8/wAgAMH/ACAAx/8AMADR/wAiAMz/ADcA4v8AQwD1/wBJAAgAAF0AIwAAxwBDAWRHAAoAAFoAOwAAlACcAGQvANH/ADEA1v8AMwDd/wA3AOH/ADYA5f8AMwDk/wA/APj/AEgADQAAWgAnAABpADgAAOIAjQFkaABoADyiAMIAZDwA7P8APgDx/wA/APj/AEIA/f8AQwADAABJAAsAAEsAEgAAUwAlAABoAEUAAHMAbwAAhACTAGQBAfABZLgADgFkXwA0AABjADoAAGgAQwAAcABLAABhAD4AAGkASgAAdABWAAB/AGUAAJUAnABkogDAAGSvAOQAZMcAKwFkMQGVAmQ=","BTNSB":"GgD0/wCu/yL/ALL/K/8Auf80/wCw/yH/AKr/FP8Aqf8X/wC1/x3/ALT/Kf8Avv86/wDQ/1H/ANn/fv8ABgDU/wDD/1b/ACcAAgAAuP85/wDG/0b/AMT/Nf8Atv8p/wC3/xj/ALr/If8Awv8u/wDH/z3/ANf/Vv8A2/+E/wANANv/AMn/X/8A4v9z/wA1ABkAANH/XP8Ayv9J/wC8/zn/AMX/Lf8Atf8j/wC5/zH/AMX/Qv8Ay/9Z/wDk/4r/AA4A5P8A2P9q/wDg/4T/AAEAmv8ATgA7AADU/2T/AMr/WP8Ay/9I/wDL/z7/AMn/Ov8Azf9N/wDe/2X/AOn/nP8AGQDy/wC//1T/ANv/a/8A4/+L/wAAAKH/AGIAYAAA4P9q/wDb/1n/ANT/Uv8Ay/9K/wDN/0z/AN7/a/8ABACl/wAcAOr/AMT/Sv8A2v9e/wDU/3T/AOX/lv8ACgCw/wBCAHQAZOD/cf8A1v9l/wDU/1//ANT/Xv8A1/9q/wACAKn/ABoA7/8A1f9S/wDY/1L/AN7/Zv8A7v+G/wABAJr/AA8Ar/8AWgCQAGTl/3f/AOf/eP8A5v9z/wDo/4X/ABEAs/8ALAAEAADQ/1j/AOn/Wv8A1/9d/wDp/3z/AO//j/8AAwCh/wAdAKz/AHkAugBkAgCJ/wD//4z/AAoAo/8AGgDU/wA6ADoAM9T/Yv8A4P9m/wDf/2z/AOb/d/8A7v+F/wAKAKD/ABwAsP8AIQDE/wCVAAIBZBIAu/8AHwDV/wAvAAAAADMAbgBk4v9y/wDc/3X/AOP/ev8AAwCM/wAGAIb/ABAAoP8AIACy/wAcAML/ADMA7/8AtgBKAWQoAO//AD0AIAAAOwCLAGTo/4//AAcAlP8A4f+Y/wAMAKP/AAoAqf8ACACp/wAfALz/ACwA1/8AQQAJAAA/ACYAANoApQFkUQBOAABMALsAZAoAvf8AGwDC/wAOAMf/ABoA0f8AIwDa/wAWAOH/ACsA5/8APwACAABAAEAAKFUAXQBkaACAAGQCARsCZGkABgFkFwAXADsrABIAACwAGwAANwA3AB02ABwAADoAJwAATgBEAABEAGAAZEUAlABkQgCyAGRrAOIAZIUAKQFkQAG7AmQ=","BTNBB":"agAwAAAIAGz/AAwAdf8ADwB+/wADAGz/AP3/Yf8AAQBk/wAEAGn/AAUAdP8ACwCD/wAPAJf/AB0AvP8ATwAQAAAZAJr/AGwAPgAACgCB/wASAI3/AAkAff8ABwBz/wACAGT/AAYAbP8ABwB4/wAMAIb/ABQAm/8AIgDC/wBSABYAAB4Ao/8AJgC0/wByAFUAABoAov8ADACQ/wAEAIP/AAUAdv8ABgBw/wACAHv/AAsAi/8AEACf/wAhAMf/AFcAIAAAJACt/wA6AMb/AEMA2v8AfwB9AAAdAKn/ABcAnv8AFACQ/wASAIj/AAsAhP8AEQCV/wAYAKr/ADQA2f8AXwAtAAATAJr/ACAArv8APADN/wBDAOD/AIoAkwBkGwCu/wAUAJ//ABcAmv8ACwCS/wAMAJX/ABcAr/8ANADh/wBZACYAABIAkf8AGACh/wAkALj/AEIA2P8AVADv/wCRAKUAZCgAtv8AIQCs/wAVAKX/ABMApv8AFQCw/wA0AOb/AGAAMgAAGwCY/wAaAJf/AB8Aqf8AOgDI/wBDANv/AFAA7v8AnAC+AGQzAL3/AC0AvP8AIQC4/wAsAMn/ADwA7v8AbwBBAAAgAJ7/ABsAnv8AIACj/wA3AMD/AD0A0v8ARQDj/wBIAOz/AKkA4wBkLQDN/wAxANH/ADkA4f8ATgAHAAB+AFoAAB4Apv8AHwCp/wAgAK//ADAAu/8AKgDH/wBBAOD/AEkA7f8AUwADAAC+ACYBZEoA+v8ASwAJAABhADcAAJMApABkJAC1/wAlALj/ACUAvf8AOADO/wAqAMj/AD4A4P8ASQDw/wBOAAMAAGcAKQAA0ABlAWRUACMAAGoAUAAAnQDDAGQ3AND/ADgA0/8AOgDa/wBAAOP/AEAA6f8APQDp/wBHAPr/AFIADwAAaQA4AAB1AFIAAOgAsAFkdwB3AEapAOcAZEUA9f8ARgD5/wBIAP//AE0ACQAATgARAABUABkAAFcAHQAAZAAyAAB6AGEAAIMAhgBkkgCkAGQHAQ4CZL8AIgFkbgBCAAByAEgAAHgAUgAAgQBfAABxAFEAAHgAXAAAgwB5AACOAJAAZKEAyQBkqwDmAGS2AAcBZM0APwFkMgGZAmQ=","SBBB":"cwBXAAAPAKD/ABMAp/8AFgCt/wAIAJ//AAIAlP8ACQCh/wAPAKz/ABMAvP8AHgDO/wAoAN//ADwA//8AaQBMAAAgAMn/AHYAdAAAEACz/wAaALz/AA8AsP8ADgCo/wANAKT/ABIAsf8AFwDC/wAfANP/AC8A5/8ARAAHAABtAFEAACUA0P8ALgDg/wB7AIYAZCAAzf8AEQC//wAIALP/AA0As/8AEgC0/wAPAMT/AB0A1/8AKQDq/wBCAAsAAHIAWQAAKwDX/wBDAO//AEwAAAAAhwCeAGQjANT/AB4AzP8AHgDJ/wAfAMn/ABsAzf8AJADh/wA0APb/AFkAHgAAegBmAAAYAMf/ACcA2/8ARQD2/wBMAAUAAJMAtgBkIQDb/wAdANb/ACQA2f8AGQDa/wAgAOL/ADQA+/8AWgAkAABzAHMAMBcAwP8AHwDQ/wArAOT/AEsA//8AXQAVAACbAM0AZDMA7P8ALgDq/wAlAOv/ACkA8v8ANAD9/wBcACgAAHoAggBkJQDP/wAlAND/ACkA4P8ARgD6/wBPAAwAAFsAHQAApwDxAGRGAAMAAEQADAAAPQAMAABUAB4AAGUAMwAAgwCWAGQsANr/ACgA3P8ALQDh/wBGAPr/AEwACgAAVAAZAABaACkAALMAHAFkRQAeAABQACUAAGAANwAAdABSAACNAK0AZC0A6P8AMADt/wAwAPL/AEIA/v8AOwAIAABTAB4AAF4ANAAAagBJAADBAFABZGgASgAAbQBYAACBAH4AAJoAzwBkNwD6/wA5AP//ADgAAwAATgATAAA/AA8AAFYAJQAAZQA7AABrAE0AAIEAdAAAzwCAAWRyAGMAAIcAigBkoQDlAGRSABMAAFQAFwAAVgAdAABdACcAAF4ALQAAXgAuAABsAEYAAHYAXwAAhwCLAGSQAJgAZOIAuwFkkACdAGSpAAcBZGQAMQAAZwA2AABpADwAAG8ARwAAcQBNAAB5AFUAAH0AXwAAhgCDAACWAKUAZJsAsABkpwDDAGT5APcBZLcALgFkhQCAAACKAIcAAI8AjwBNlwCcAGSIAJMAZI8AogBklQC2AGSbAM0AZKcA6wBkrAAAAWS0ACABZMMASQFkDgE+AmQ="}},{"n":5,"depth":20,"bba":1,"open":2.2,"icm":false,"rows":{"HJCO":"5v+7/wA4/8X+AD3/0f4AQP/X/gA2/7/+AC3/rf4AJ/+0/gA6/7r+ADb/xP4ASP/b/gBi//n+AHD/J/8Aj/+P/wBa/wb/AAIAz/8ASP/n/gBX//L+AFb/3v4APv/L/gA7/7v+AEH/w/4ASf/Q/gBU/+T+AGv/BP8Ac/8y/wCc/5r/AGP/E/8AiP8w/wAPAO//AGj/D/8AYf/4/gBJ/+H+AFD/1v4AOv/H/gBB/9T+AFH/6/4AXf8H/wCB/zr/AJn/o/8Adf8c/wB//z//AJj/XP8AKwAVAABq/xT/AFz/Af8AWP/y/gBV/+L+AFL/2v4AWP/y/gBx/xH/AIL/Sf8A2P+z/wBT///+AH7/Iv8AhP9I/wCW/17/AEcAPAAAfv8b/wB0/wn/AGb//P4AWv/v/gBb//H+AHf/GP8Ajv9T/wDd/6f/AFf/8v4Aef8Q/wBv/yr/AIL/Tv8Apf9v/wBGAFYAZHf/I/8Aav8R/wBm/wb/AGf/B/8AcP8V/wCM/1j/ANL/s/8Abf8B/wBx/wT/AHr/Hf8Ai/8//wCT/1j/AKf/cP8AZwB6AGR6/yr/AH3/Kf8Af/8l/wCB/zj/AJ3/ZP8A9v/K/wBm/wT/AIf/Df8Abv8Q/wB//y//AI7/SP8Alf9c/wABAG//AKoAqgA7j/89/wCN/0L/AJf/Uf8A5f9//wAMAOz/AGv/Dv8AfP8Y/wB5/x//AHz/J/8Ajv86/wCf/1n/APb/cf8ABACH/wDxAAEBZKj/d/8A8/+E/wAIAMX/AA0AQQBkfv8k/wB3/yr/AH//Mv8Ak/9C/wCZ/z7/AKf/Wv8AAwB1/wD3/4b/AB0Av/8ASQFlAWQFAKn/AB4A7/8AGgBoAGSH/0b/AJ7/Uf8AfP9U/wCf/1//AJ//Zf8Anv9i/wD6/37/ABAAmP8ALADT/wAnAPP/ACUB3gFkOgAWAAA5AKcAZJ7/df8A8f+A/wCj/4T/AO3/jf8AAgCV/wDl/5z/AAoAp/8AJADK/wAlAAgAAEcALwAAZABkAE9zAYMCZHAAGwFk3v/S/wAGAOP/AAQA7P8AEgAOAAASAOz/ABYA+f8AMQASAAA5ADkAKS4AdwBkLACZAGRxANsAZKMASgFk5wFgA2Q=","HJBTN":"/f/O/wBV/9b+AFr/4v4AX//n/gBU/9D+AEz/vv4ASP/G/gBa/8z+AFf/1v4AZ//s/gCB/wn/AI//N/8A1f+k/wB1/xb/AAwA4/8AZf/3/gB1/wH/AHT/7v4AXf/c/gBd/8z+AGH/1f4Aa//i/gBz//X+AIr/FP8Akv9C/wDi/67/AH7/Iv8Aov8//wAbAP//AIX/Hv8Aff8H/wBo//L+AHH/5/4AWv/Z/gBh/+b+AHH//P4AfP8Y/wCg/0r/AN//t/8Aj/8r/wCa/07/ANT/av8AOAApAACH/yP/AHr/Ef8AeP8C/wB1//T+AHT/7P4AeP8D/wCR/yH/ALn/Wf8A7f/F/wBu/w//AJj/Mf8Anv9X/wDS/23/AFIAUgAamv8q/wCS/xn/AIX/Df8Aev8A/wB6/wL/AJb/KP8A0/9j/wDz/7f/AHT/Av8Alf8f/wCL/zr/AJ7/Xf8A5v9//wAlAGgAZJb/NP8Aif8j/wCG/xj/AIb/GP8Aj/8l/wDS/2j/AOr/xP8Ai/8R/wCP/xT/AJj/Lf8Av/9O/wDT/2j/AO//f/8AQwCNAGSa/zz/AJ7/O/8Anv82/wCh/0n/AOz/df8ACwDi/wCD/xX/AKT/Hf8AjP8h/wCe/0D/AMj/WP8A1/9s/wALAH//ALsAvgBkxf9P/wDJ/1P/AOL/ZP8A9/+T/wAbAAcAAIj/Hv8Amf8p/wCX/zD/AJv/N/8Aq/9K/wDj/2n/AAgAgf8ADACY/wCWABUBZPL/iP8ABACa/wAUANb/ABAAXABkmv8z/wCT/zn/AJz/Qv8A0f9S/wDM/03/AOz/av8ADQCE/wAHAJf/ACUAzf8AxwBzAWQRALn/ACkA/v8AHACDAGSj/1b/AOH/YP8Amf9l/wDm/2//AOX/df8A4/9y/wAKAI7/ABoAp/8ANADg/wAxAAEAAAMB4wFkRAApAAA0AL0AZOT/hP8ABACP/wDs/5P/AAEAnP8ACwCl/wD4/6z/ABUAtf8ALQDX/wAuABgAAE8AQQAAaABzAGRGAXkCZF8AJQFk8P/l/wASAPX/ABEA/f8AHwAfACkeAPz/ACMADAAAPAAtAAAVAFEAZCsAkABkKQCzAGRiAO8AZIkAUQFkpgFHA2Q=","HJSB":"NgAFAADE/x3/AMn/KP8Az/8t/wDF/xn/AL//Cf8Avv8Q/wDM/xX/AMr/H/8A1v8y/wDt/0//AAUAe/8AHwDi/wDc/1f/AEMAGgAA0v88/wDg/0X/AN3/M/8Azf8k/wDO/xX/ANL/Hf8A2/8o/wDg/zr/AAEAWf8ACACF/wAnAOz/AOP/Yv8ADQB7/wBSADQAAO7/YP8A5v9L/wDV/zn/AOD/Lv8Azf8h/wDR/y3/AOD/Qv8A6f9e/wATAI3/ACcA9f8A9v9q/wAHAIr/ABsApP8AbgBWAADx/2T/AOT/Vf8A5f9H/wDl/zn/AOL/Mv8A5v9H/wAIAGb/ABQAm/8AMwABAADY/1L/AAQAb/8ACgCU/wAZAKf/AIQAdQAACQBr/wAEAFv/APL/UP8A5f9F/wDn/0j/AAkAbP8AHgCk/wA1APX/AN3/Rv8AAwBg/wDz/3r/AAsAm/8AJAC5/wCGAJQAZAgAdf8A9v9l/wDx/1v/APH/XP8ABABq/wAbAKr/ADMAAwAA8/9S/wD4/1X/AAgAbf8AFgCL/wAbAKP/ACoAuv8AggC1AGQNAHz/AA4Ae/8AEAB3/wAUAIz/ACwAt/8ARwAaAADr/1b/ABMAXP8A+P9h/wAQAH7/ABcAlP8AHACo/wA7ALj/AKMA4QBkGwCM/wAZAJH/ACUAo/8AMwDR/wBWADsAAPD/X/8ABwBo/wAHAG//AAsAdv8AFgCH/wAjAKT/ADgAuv8APQDO/wDEADABZC0Awv8AOwDW/wBLABIAAFUAjABkCQBy/wADAHj/AAwAgf8AHACO/wAfAIr/ACoApf8APgC9/wA5AM7/AFIA/f8A6QCGAWRFAPP/AFwANwAAXQCwAGQSAJX/ACQAnf8ACwCk/wAoAKv/ACYAsv8AIwCw/wA/AMn/AEsA3v8AYQASAABeADMAAA8B5wFkcwBiAABuAOAAZCUAwf8AOQDK/wArAND/ADYA1/8AQADh/wAyAOn/AEgA7/8AXQANAABfAEwAAHsAewAHkgCiAGQ7AWgCZI4AOAFkMQAfAABIACwAAEgANQAAVABFAABTADIAAFcAQgAAbgBZAAB1AHwAZGgAuQBkZQDcAGSRAAwBZK4AXwFkfwEeA2Q=","HJBB":"kQBDAAAkAGb/ACkAcf8AKwB2/wAfAGP/ABgAVf8AHQBb/wAfAF7/ACAAaP8AKAB6/wAwAJX/AD4AwP8AcwAmAAA5AJz/AJUAWQAAKgCE/wAxAIv/ACcAev8AJQBu/wAgAF//ACMAZv8AJABw/wArAIH/ADYAnv8ARADL/wB2AC8AAD8Apv8ASQC9/wCcAHIAADoApP8ALQCR/wAkAIL/ACUAdv8AJABr/wAhAHb/ACsAif8AMwCl/wBEANH/AHsAOAAAQwCs/wBbAMv/AGUA5P8AqQCPAAA8AKj/ADYAm/8AMwCN/wAvAID/ACcAef8ALgCO/wA5AKv/AFQA3/8AgwBFAAAyAJj/AEEAsf8AXgDV/wBkAOb/ALcAqQAAOwCu/wA1AJ//ADYAlf8AKQCL/wArAI7/ADgAsP8AVQDo/wB9ADsAADAAjf8AOQCj/wBHAL7/AGIA2/8AdQD3/wDBAMYAZEkAuP8AQACq/wA0AKD/ADMAof8ANwCv/wBWAO7/AIYASAAAOgCW/wA7AJn/AEIAsP8AWgDM/wBlAOP/AHMA9/8AzwDjAGRUAL//AE4Avf8ARAC5/wBQAM//AF4A+v8AlgBcAAA+AJr/ADwAnv8AQQCm/wBWAMD/AF4A1f8AZwDn/wBsAPT/AN8ADAFkTwDM/wBUANH/AFsA5P8AbwAcAACnAHkAADwAov8AQACp/wBBALL/AE4AuP8ASwDH/wBiAOL/AGwA9f8AdwAJAAD5AFQBZG4AAAAAbgAUAACIAFIAAMIAyABkRACz/wBHALv/AEgAw/8AWADO/wBLAMr/AGAA4/8AbgD5/wBzAAkAAI0ANQAAEQGhAWR6ADMAAJQAdQAA0QDpAGRaANb/AFwA3f8AYADm/wBjAOv/AGQA8f8AYQDv/wBuAAYAAHcAGQAAjgBJAACdAGoAAC4B8gFkpACjAB7fABABZGgAAAAAawAIAABtABAAAHAAFgAAcgAeAAB4ACgAAHwAMQAAiABKAACjAIUAAK8ArgAAwQDUAGRRAV0CZPgAVgFklABfAACZAGkAAJ8AcgAApwB/AACYAHAAAKEAfgAArQCPAAC6AKoAANQA7gBk4QARAWTuADUBZAgBeAFkhAH4AmQ=","COBTN":"AQDL/wBI/7z+AE3/yP4AVP/S/gBJ/7n+AD//pv4APP+t/gBQ/73+AE3/xv4AXf/a/gB3//b+AIf/LP8A2v+j/wBp///+AA4A4P8AWP/b/gBr/+z+AGn/1/4AUP/D/gBQ/7P+AFb/xP4AYf/P/gBp/+H+AID///4Aif80/wDd/63/AHL/C/8Al/8o/wAeAAMAAHv/Cf8Ac//x/gBb/9n+AGX/z/4AT//G/gBX/9L+AGf/6P4Acf8B/wCY/z7/ANn/uP8Ahv8Z/wCR/zr/ANb/WP8APgA+ACV//xL/AHH//v4Ab//v/gBt/+n+AG3/3v4Acf/0/gCK/xL/AMn/U/8A7//I/wBj//r+AI7/Hf8ArP9D/wDW/17/AFwAXABjkf8Z/wCK/wj/AH3/A/8Ac//z/gBz//P+AI7/Gf8A2f9e/wD6/73/AGj/7f4Aiv8K/wB//yT/ALn/Tf8A6P9w/wAkAHUAZI3/I/8Af/8Y/wB//wz/AH7/C/8Ah/8a/wDY/2T/AOz/0v8AgP/+/gCF///+AI3/GP8Ayv8//wDW/1j/AO//cf8ARQCfAGSa/zT/AJf/Mf8Al/8r/wDB/z7/APD/df8AEwDz/wB5/wn/AJz/Ev8Agv8S/wC2/zj/AND/UP8A2f9k/wANAHv/ANsA3gBk1P9M/wDT/07/AOX/Zv8AAACe/wATACsAZID/Ef8Akf8a/wCP/yD/AJX/Lf8AwP9A/wDl/2D/AAsAe/8AEACX/wCaADkBZPj/g/8ACQCd/wAbAN3/ABAAawBkkv8l/wCK/yj/AJP/Mf8A2P9H/wDa/0L/APH/Yf8AEAB9/wALAJT/ACoAzv8AygCSAWQXALv/ADAAAAAAGwCUAGS//0b/AOL/T/8As/9R/wDn/2P/AOf/av8A5f9q/wAMAIb/AB4ArP8AOgDp/wA3AAQAAAsBBgJkSwAqAAA0ANUAZOf/ff8ABQCG/wDt/4r/AAUAmf8AEACj/wD+/6n/ABoAuf8ANQDm/wA1ACIAAFYATQAAdgB5AGRQAZkCZGAAOAFk7//m/wAXAPb/ABcAAAAAJgAkAAAmAAQAACoAKgAmMwBIAGQWAGYAZCsAoQBkKADDAGRkAAgBZIsAaAFktAFjA2Q=","COSB":"OgAHAADC/wT/AMf/D/8Azv8Z/wDF/wP/AL7/8f4Avf/5/gDM/wT/AMv/Dv8A1/8g/wDt/zr/AAoAcf8AJADm/wDa/0H/AEgAHQAA0P8h/wDf/zD/ANz/Hf8Ay/8L/wDN//3+ANH/Cv8A3P8W/wDh/yb/AAIAQv8ADAB4/wAtAPD/AOL/TP8ADABm/wBYADwAAOz/S/8A5f81/wDT/yD/AN7/F/8Azf8N/wDS/xn/AOD/Lf8A6P9G/wAXAIH/AC4A+P8A8v9Z/wAHAHn/ABwAlf8AdQBnAADw/1T/AOT/Q/8A5f82/wDl/y3/AOT/JP8A6P84/wALAFb/ABkAl/8AOwAKAADX/z7/AAUAXP8ADACC/wAcAJv/AIsAiwBdCgBb/wAGAEv/APD/Rf8A5/84/wDp/zj/AAsAXf8AIwCh/wA+AP//ANz/Mv8AAwBL/wDw/2X/AA0AjP8AJgCt/wBrAKYAZAkAZf8A/f9Z/wDx/0//AAEATv8ABwBd/wAhAKf/ADwAFQAA7/9B/wAAAEH/AAgAWf8AGAB+/wAdAJf/ACsArv8AhgDNAGQPAHP/ABIAcv8AFABr/wAWAID/ADMAuP8AUQA0AADq/0n/ABQAT/8AAABS/wASAHb/ABoAjf8AHgCf/wA+ALL/AKgAAQFkIACH/wAdAIr/ACoAo/8APADd/wBfAGcAZO//Uf8ACgBZ/wAJAF//AA8Abf8AGgB+/wAnAJz/AD0AtP8AQgDN/wDIAE4BZDMAvv8AQgDa/wBUABgAAFoAoQBkDABj/wAFAGf/AA4Ab/8AIACE/wAjAH//AC4AnP8AQgC2/wA+AMr/AFgA/f8A6wCbAWRMAPT/AGQAOAAAYQDFAGQSAIT/ACYAjP8ADACR/wAqAKD/ACkAp/8AJwCn/wBCAMH/AFAA4f8AaAAbAABmADcAABQB/gFkewBhAAB0APsAZCkAu/8APQDC/wAvAMj/ADwA1v8ARgDg/wA4AOf/AFAA8/8AZgAcAABoAFUAAIMAeQAAlQCmAGRAAX0CZJQATQFkOAAkAABPADEAAFAAPQAAXQBQAABcAD4AAGAAYABUdAB9AGRcAJkAZG4A0QBkaQDwAGSXACgBZLMAdgFkgwEvA2Q=","COBB":"mABOAAAnAFn/ACsAZP8ALwBt/wAiAFn/ABsASf8AIABR/wAkAFr/ACYAZP8ALgB1/wA0AI7/AEcAxf8AfwA2AAA8AJD/AJ0AYQAALAB0/wA0AIH/ACoAbv8AJwBg/wAiAFL/ACcAX/8AKQBq/wAvAHr/ADkAlP8ATADM/wCDAD0AAEEAm/8ASgCv/wClAH8AAD0Amf8ALwCF/wAmAHP/ACcAaf8AJwBj/wAlAG7/AC8AgP8ANgCa/wBMANL/AIkASAAARwCm/wBeAMP/AGgA2/8AswChAABBAKL/ADoAk/8ANwCG/wA0AH7/AC0Ad/8ANQCL/wA/AKb/AF8A6P8AkQBXAAA2AI//AEQAqP8AYQDM/wBpAOL/AMEAwQBJQACm/wA5AJj/ADwAlP8ALwCK/wAxAIv/AD8Arf8AYQDx/wCLAE0AADQAg/8AOwCX/wBJALL/AGYA1v8AegDz/wDKANoAZE0Asf8ARgCn/wA7AJ//ADoAn/8APgCv/wBiAPj/AJYAYQAAPQCO/wA9AI7/AEQApf8AXwDH/wBqAN//AHcA8/8A2QD/AGRZAMD/AFUAvv8ASgC5/wBXAM//AGsACAAApQB+AABDAJj/AEAAmf8ARACf/wBcAMD/AGQA1v8AbQDn/wByAPb/AOkALgFkVwDS/wBbANb/AGYA8f8AfwA0AAC1AJ8AAEIAoP8ARQCl/wBFAKz/AFUAuf8AUQDI/wBoAOT/AHMA+P8AfwAQAAABAXMBZHYABwAAewAlAACVAGYAAM0A4gBkSQCx/wBLALX/AEwAvP8AXgDO/wBRAMj/AGcA5P8AdAD6/wB6ABAAAJUAPgAAFgG0AWSFAD8AAKAAhAAA2QACAWReANL/AGAA1v8AYwDf/wBqAOr/AGoA8f8AaQDy/wB1AAgAAIEAJwAAmgBbAACoAHkAADIBAwJkrgCuAAnoACwBZHEABwAAcwAMAAB1ABMAAHwAHwAAfQApAACEADMAAIkAPwAAlwBjAACwAJoAALoAvQBkywDgAGRVAWsCZP4AbAFkoQBvAAClAHYAAKsAggAAtQCSAACmAIMAALAAlwAAvAC2AADIANYAZN4ADAFk6QAqAWT2AFABZA4BjQFkhgH/AmQ=","BTNSB":"PwAJAAC6//T+AL////4Ax/8H/wC8/+/+ALT/3v4AtP/p/gDF//n+AMT/Bf8A0f8a/wDr/0T/AA0Ae/8ALgD2/wDT/zT/AE4AKAAAyP8W/wDY/yP/ANX/D/8AxP/+/gDG//L+AMz/BP8A1/8S/wDd/yX/AAUAUf8AEACH/wA3AP3/ANv/P/8ADQBf/wBeAEoAAOX/P/8A3v8n/wDM/xP/ANf/Df8Axv8G/wDM/xT/ANv/K/8A5v9T/wAcAI//ADkACAAA6/9K/wAHAG7/ABwAi/8AfAB8ABHp/0T/ANz/NP8A3v8p/wDg/yP/AN//Hf8A5P81/wAOAGL/AB4ApP8ARgAdAADO/yz/AAMAUf8ACwB2/wAbAI7/AJ0AngBkCQBM/wAEAED/AOv/Pf8A4v8y/wDk/zf/ABAAav8AKgCz/wBLABgAANP/Iv8AAgBC/wDp/1r/AAwAf/8AJQCg/wBpALwAZAgAXf8A7v9U/wDz/0z/AAEAUP8ACQBs/wAqAL//AEcALAAA6f81/wDt/zn/AAgAUv8AGAB1/wAcAI3/ACwAqP8AhwDtAGQQAHL/ABQAcP8AFgBz/wAdAJn/AD4A1P8AXABdAGTl/0D/ABUATf8A/v9O/wASAG//ABoAh/8AHwCd/wBBALX/AK4ALwFkIwCO/wAjAJ//ADQAxP8ASQACAAA+AHwAZOr/TP8ADABY/wALAF7/ABAAaP8AHAB6/wApAJv/AEAAtv8ASADW/wDOAH0BZDwA1v8ATAD1/wBgADkAAFsAswBkDABh/wAHAGj/ABAAcP8AIQCE/wAlAID/ADEAof8ARwDB/wBGAOD/AGIAHAAA9QDNAWRXAA0AAHEAWgAAYwDcAGQWAJD/ACsAnP8AEACe/wAwAK7/AC8Atf8ALAC3/wBLANz/AFwABAAAcwA7AABxAFQAAB4BMgJkiQCGAAB0ABUBZDAAx/8ARADT/wA1ANf/AEMA5v8ATwD1/wBBAAAAAFwAGAAAcwBGAABGAIIAZGMAnwBkewDDAGRMAbACZJUAZwFkQgBEAGRbAEgAAFsAXQBkVQBxAGRoAGUAAD4AeQBkVQCXAGRfALMAZG4A5ABkawAGAWSZAEMBZLYAlAFkigFKA2Q=","BTNBB":"oQBXAAArAEr/AC8AVP8AMgBb/wAlAEX/AB4AN/8AJABA/wApAE3/AC0AXP8ANgBx/wBDAJn/AFcA0v8AkQBQAABAAIT/AKYAcAAAMQBp/wA5AHP/AC4AX/8ALABU/wAnAEb/AC4AWP8AMQBm/wA5AHn/AEoApP8AXgDe/wCVAFkAAEUAjv8AUACo/wCtAI8AAEIAjf8AMwB2/wArAGf/ACsAXf8ALgBb/wAsAGr/ADgAgP8ARgCo/wBdAOT/AJoAYgAASwCW/wBjALr/AG0A0v8AuwCyAABDAJL/AD4AhP8AOwB4/wA5AHT/ADQAcP8APQCI/wBOALT/AHIA+v8ApAB0AAA5AH7/AEkAnP8AZQDC/wBtANb/AMoA2QBkQwCY/wA8AIv/AEEAjP8ANwCE/wA7AIr/AE8Avf8AdQAIAACfAHEAADcAdP8AQQCN/wBOAKn/AGoAzP8AfgDp/wDVAPkAZFIAqf8ATQCk/wBCAJ3/AEUAo/8ATwDB/wB5ABcAAKgAiAAAQQCB/wBDAIX/AEkAnP8AYwC9/wBuANX/AH0A7v8A5QAhAWRhAL7/AFwAvf8AVgDC/wBsAOz/AIQALgAAtgCmAABJAI//AEcAlf8ASwCb/wBiALr/AGoA0f8AdADn/wB5APb/APcAVwFkYQDa/wBtAO//AH0AFgAAmQBZAADFANQAZEkAm/8ATQCl/wBOAKv/AFwAtf8AWQDF/wBxAOX/AHsA+f8AiQAbAAANAZoBZIkAIwAAjwBEAACrAIoAANkAAAFkUgCv/wBWALj/AFYAvv8AaADP/wBcAMr/AHIA6/8AgQAGAACMACkAAKcAWwAAIQHXAWSYAFoAALUApAAA5AAdAWRuAOD/AHEA6f8AdADx/wB5APr/AHsAAwAAegAGAACJACUAAJgATAAArgB8AAC6AJUAADwBJAJkwgDHAGTvAEYBZIIAGAAAhQAgAACHACcAAI0AMwAAkQBBAACaAFIAAKEAZQAArwCNAADFAMYAZM4A3gBk3QD6AGReAYkCZAQBhAFksgCKAAC3AJQAALwAngAAxgCwAAC5AKcAAMEAxQBkzADgAGTXAPsAZOkAKQFk8wBEAWT+AGkBZBQBpgFkhgEGA2Q=","SBBB":"rACLAAA0AKD/ADkAqf8APACw/wAuAKD/ACgAmv8AMwCw/wA+AMf/AEgA2/8AXgD2/wBuABgAAIIASwAArQChAABJANL/ALMAsgAAOQC5/wBDAMT/ADgAt/8AOACz/wA4ALb/AEQA0P8ATgDk/wBhAP7/AHYAIgAAigBWAACxAKwAAE8A2/8AWgDw/wC8AMsAZEwA2f8APADJ/wA0AML/ADsAyP8ARADU/wBHAOf/AGAABQAAcgAmAACJAFwAALcAuwBkVQDi/wBvAAEAAHkAFQAAywDqAGRPAOP/AEsA3v8ATgDj/wBTAO3/AFUA8v8AaQAQAAB+ADUAAKEAdAAAwADKAGRBANH/AFMA6/8AcgALAAB6AB0AANsAEAFkUQDz/wBQAPf/AFwABQAAVwAHAABnABYAAH8AQQAAowCDAAC6AMoAZEIAzv8ATADk/wBbAPz/AHoAGgAAjgA2AADnADoBZGoAFwAAagAfAABnACIAAHMAMQAAgABNAAClAJQAAMEA4ABkUgDm/wBUAOr/AFsA/f8AdwAcAACDADQAAJMATgAA9gBqAWSDAEAAAIgASAAAiABRAACfAHUAAK4ArgBFygD1AGRfAP7/AF0AAgAAYgAJAAB8ACYAAIUAPQAAkABUAACYAGsAAAUBmQFkiwBfAACcAHIAAKwAkgAAvQDMAGTTAAcBZGUADwAAagAXAABrAB4AAH4AKwAAewA8AACVAFsAAKIAeQAArwCWAAAXAdABZLMAlgAAugC3AADMAOoAZOIAKwFkeAApAAB8ADEAAH0ANwAAkwBJAACHAEkAAJ8AawAArgCKAAC2AKUAAMsAzABkKAEAAmTAAMcAZNIA+gBk6QBEAWSXAFEAAJsAWAAAngBhAACmAG4AAKkAewAAqQCGAAC3AKYAAMIAxgBk0wDkAGTcAPUAZDwBNAJk2gAQAWTvAGIBZKoAhAAArQCMAACwAJUAALcApAAAugC5AADCAMwAZMYA2gBk0AD0AGTgABIBZOYAIQFk8AA2AWRQAW8CZPsAigFkyQDXAGTOAOAAZNQA6gBk3AD5AGTQAPQAZNYACAFk3QAaAWTiACkBZPAASwFk9QBiAWT7AH8BZAgBpgFkZAGxAmQ="}},{"n":5,"depth":30,"bba":1,"open":2.1,"icm":false,"rows":{"HJCO":"yv+9/wA+/7T+AET/wP4ASf/G/gA7/6r+ADH/lv4ALP+d/gA+/6b+ADr/qP4AS//B/gBp/9/+AHn/DP8Amv+A/wBl//j+AAIAz/8AUf/T/gBi/+L+AF7/zP4ARP+4/gBB/6f+AEX/sP4ATv+2/gBY/8r+AHP/7f4Aff8Y/wCo/4z/AG//Bv8Alf8p/wAPAOr/AHX/Af8Aav/l/gBR/8r+AFf/wv4AP/+x/gBG/7X+AFb/z/4AZf/r/gCL/yD/AKX/lv8Agf8T/wCO/z7/AKn/Xv8ALgAlAAB3/wX/AGf/8f4AYv/i/gBd/9H+AFn/wP4AX//Y/gB7//n+AI3/N/8Atf+o/wBd/+v+AIr/F/8Akv9G/wCn/17/AEoASAABif8N/wB+//j+AG7/6/4AYP/S/gBg/9T+AID//v4Amf8//wC1/5n/AGD/4f4AhP8D/wB7/x3/AJL/Tf8AtP93/wBKAF4AZIP/Gv8Ac/8D/wBu/+3+AG3/7P4AeP/4/gCW/0L/ALH/qv8Ad//2/gB7//n+AIX/Ev8Amv8+/wCi/1j/ALf/dv8AawCEAGSE/yT/AIf/G/8Ahv8R/wCL/yb/AKf/Uv8A+v/A/wBu//j+AJD/A/8Ad/8E/wCM/yz/AJv/Rf8Ao/9b/wACAHL/AK8AsgBkmP8s/wCU/zH/AKH/Qv8A6P9m/wALAAoAAXP/+/4Ahf8H/wCD/w3/AIf/G/8Amf8p/wCr/1H/AP//bv8ABACF/wDvAPkAZLD/aP8A9/9v/wAIAKn/ACsASQBkhv8S/wB//xf/AIj/H/8Anv85/wCi/y3/ALH/Uv8ABABy/wD3/4H/AB4Au/8ARgFRAWQFAI7/AB4A0v8AJwBtAGST/zv/AKv/SP8Aif9I/wCt/1f/AKz/W/8Aqv9W/wAAAHf/ABAAj/8ALADK/wAnAOb/AL8BwgFkOQABAAA/AKMAZKv/af8A6/93/wCx/3j/AOn/hP8AAwCI/wDS/5D/AAsAmP8AJAC9/wAlAPX/AEcAJQAAZQBkAFKxAZECZH8AEwFkvP/N/wAFAPL/AAMAAwBiEQAWAGQRAOD/ABUACgAAMAApAAA1AEYAZDcAfwBkMgCdAGR3ANwAZLYARAFkMAKsA2Q=","HJBTN":"AQDM/wBL/8H+AFH/zf4AVv/T/gBK/7f+AEH/pP4APf+r/gBP/7P+AEz/uf4AXP/N/gB2/+7+AIX/Gf8A0v+O/wBt/wT/AA0A3/8AXP/f/gBt/+7+AGr/2P4AU//F/gBR/7X+AFb/vf4AX//G/gBo/9b+AID/+/4AiP8m/wDi/5r/AHf/Ef8Amv8z/wAbAAwAAH7/Df8Adf/w/gBe/9f+AGb/z/4AT/+//gBX/8X+AGf/2/4Ac//6/gCW/y3/AOD/pP8Aif8e/wCp/0n/ANb/af8AOAA2AACA/xD/AHP//f4Ab//u/gBs/97+AGr/0P4Ab//j/gCI/wj/ALH/RP8A8P+2/wBn//f+AJH/If8AtP9S/wDT/2n/AFAAVwBkkv8Y/wCJ/wT/AHv/+P4AcP/h/gBx/+D+AIz/DP8Azf9N/wD1/5z/AGv/7f4Ajf8O/wCE/yr/ALv/Wf8A7P+C/wBEAG4AZI7/J/8AgP8Q/wB9//3+AHz/9/4Ahf8H/wDK/1D/AOz/rf8Agf8C/wCG/wX/AI//Hv8Ayf9J/wDU/2T/APP/gf8AQACUAGSm/zH/AJr/K/8Alf8c/wCq/zb/AOv/YP8ACwDP/wB6/wX/AJv/Dv8Ag/8Q/wC4/zn/AMz/Uf8A1/9n/wAMAH3/AL8AwQBkyv87/wDK/zz/AOD/Uf8A9/+D/wAbABwAYH//Cf8AkP8W/wCO/xv/AJf/Kv8As/83/wDm/2D/AAkAfP8ADQCT/wAGAQwBZPX/df8ABQCH/wAVALr/ACcAXgBkkv8d/wCL/yL/AJT/Kv8A0/9E/wDR/zf/APH/XP8ADgB8/wAIAIr/ACYAxP8AXgFmAWQRAJ3/ACoA3/8ALQCEAGS8/0n/AN//Vv8Arv9X/wDo/2X/AOf/af8A4/9k/wALAIX/ABoAnP8ANADY/wAxAPT/AMkB1AFkRAAXAAA2ALkAZOX/dv8ABQCD/wDt/4X/AAIAkP8ADQCZ/wD6/57/ABUApf8ALgDI/wAvAAYAAFAAOQAAYwB0AGRDAZUCZGYAHgFk8f/z/wASAOn/ABEAEQAtHwAjAGQeAOz/ACIAGwAAPAA7AAY2AFYAZDwAkQBkKgCyAGRkAO4AZJAATQFkpwGdA2Q=","HJSB":"NwAFAADM/xH/ANL/HP8A2P8i/wDN/wn/AMb/9/4AxP8A/wDU/wX/ANH/C/8A3/8e/wD6/zv/AAgAZf8AHwDT/wDl/0z/AEQAFwAA2v8s/wDp/zj/AOb/I/8A1f8V/wDX/wb/ANv/Dv8A5P8V/wDp/yX/AAMAR/8ACwBx/wAoAN3/AO7/WP8ADwBz/wBSACsAAPr/U/8A8P85/wDe/yT/AOn/Hf8A1v8R/wDZ/xb/AOj/K/8A9P9I/wAVAHf/ACkA5/8AAABh/wAJAIn/AB0Apf8AbQBQAAD9/1f/AO7/Rv8A8P85/wDw/yv/AOz/Hv8A8f8y/wALAFL/ABYAjf8ANADv/wDg/0L/AAcAZP8ADQCS/wAbAKb/AIIAcgAACwBb/wAGAEr/AP3/Qf8A7/8u/wDy/y//AAsAVv8AHwCU/wA2AN3/AOb/N/8ABgBR/wD//27/AA4Amf8AJQC+/wCGAJAAZAoAa/8AAQBY/wD+/0b/AAAAQ/8ABgBS/wAdAJj/ADQA6v8A/v9I/wACAEr/AAoAYf8AFwCI/wAcAKL/ACwAvP8ApACzAGQOAHX/ABAAbv8AEgBj/wAVAHz/AC0Apf8ARwAIAAD2/0z/ABUAUf8AAQBX/wASAHv/ABkAkf8AHgCm/wA7ALX/ANgA3QBkHAB8/wAbAID/ACYAlf8ANADJ/wBWACwAAPv/UP8ACgBZ/wAJAGD/AA0Abf8AGAB4/wAkAJ3/ADkAtP8APgDL/wDAACIBZC4Atf8AOwDG/wBLAPv/AHAAiwBkCwBi/wAGAGn/AA4AcP8AHQCF/wAhAHn/ACsAm/8APwC2/wA6AMb/AFIA+f8A5gBxAWRFAOL/AFwAHQAAagCuAGQTAI3/ACYAlf8ADgCb/wApAKX/ACgAqf8AJQCl/wA/AMD/AEsA1v8AYAAGAABeACkAAA8BzAFkcgBMAABxANcAZCYAt/8AOQDB/wAsAMb/ADcAz/8AQADX/wAzAN//AEkA4P8AXQAAAABfAD0AAHkAZAAAjgCgAGQ+AWsCZJMALQFkMgArAABJACAAAEkAPwAAVABUAEtTACUAAFcAMgAAbQBQAABzAHwAZHUAtgBkZgDYAGSTAAQBZLIAVQFkhAFQA2Q=","HJBB":"kgBEAAAeAF7/ACMAaf8AJQBu/wAVAFf/AA0AR/8AFABP/wAXAFL/ABYAWv8AHwBq/wAkAIb/ADAAr/8AagAaAAAyAJT/AJMAVgAAIAB4/wApAIL/AB0Abv8AGwBi/wAXAFT/ABsAW/8AGwBj/wAhAHD/ACwAkf8AOAC7/wBtACMAADgAn/8AQwC2/wCYAGwAADEAmv8AHwCC/wAUAHD/ABgAZ/8AGgBf/wASAGT/AB4Adv8AJQCT/wA1AL//AHQALQAAPgCm/wBeAM3/AGkA5v8ApQCGAAAyAJ3/ACwAj/8AKgCC/wAmAHX/ABwAa/8AJAB8/wAuAJz/AE4A1P8AfQA8AAAmAIv/ADkAqP8AYADW/wBmAOf/ALQArwAALwCg/wAnAJD/ACwAif8AGgB5/wAdAHr/ACsAn/8ATgDb/wByAC4AACYAgf8ALgCX/wA+ALT/AGUA3P8AfwD+/wC8AMMAZEIAsP8AOACf/wAmAI//ACUAjP8AJwCc/wBMAN//AHwANAAANACO/wA1AJH/ADoApv8AWwDL/wBnAOP/AHkA+/8AyQDfAGRTALv/AEoAtf8AOQCo/wBKAMT/AFUA7P8AjABGAAA6AJP/ADUAlf8AOwCd/wBZAL//AF8A0/8AaQDn/wBtAPP/ANcABgFkRwDA/wBNAMT/AFYA2v8AaQAPAACfAGUAADUAl/8AOQCf/wA4AKb/AE0AtP8AQwC8/wBiAN//AG4A9P8AewAIAADwAEgBZG0A9/8AaQAJAACCAEAAALsAwgBkPgCn/wBBAK7/AEAAtP8AWADH/wBDALv/AGAA3P8AcAD0/wB0AAMAAJQAMwAACQGPAWR0ACQAAI4AWQAAyQDiAGRaANL/AFwA2f8AXwDi/wBkAOf/AGMA7P8AXQDo/wBtAAEAAHYAFAAAkABFAACiAGQAACgB3gFkngCeABvWAAYBZGYA+v8AaQACAABqAAkAAG8AEAAAbwAXAAB3ACEAAHoAKQAAhAA8AACjAHgAAK4ArAABwwDUAGRPAWQCZPMATgFklABZAACaAGIAAKEAbAAAqwB7AACTAGEAAJwAbwAApwCAAAC0AK0AAM4A6ABk2gAJAWTnACwBZAYBcQFkggElA2Q=","COBTN":"AgDL/wBC/63+AEn/uf4AUP/D/gBD/6b+ADj/kP4ANf+Z/gBI/6b+AEb/r/4AVv/E/gBw/+L+AIH/Ff8A2f+R/wBm//L+AA8A3v8AVf/J/gBm/93+AGP/x/4ASv+w/gBJ/6L+AE//rv4AWf+8/gBj/8z+AHn/7f4AhP8f/wDZ/53/AHD///4AlP8i/wAeACIAZHj//P4Ab//f/gBW/8H+AF7/vP4ASf+u/gBR/7j+AGL/0P4Abf/q/gCS/yj/ANX/p/8Ag/8R/wCz/zr/ANf/W/8ANwBIAGR8/wX/AG3/7v4Aav/h/gBn/9X+AGX/yv4Aa//e/gCE/wD/AML/Rf8A6P+9/wBh/+j+AIv/Ev8AvP9C/wDW/1//AEYAagBkjP8L/wCE//j+AHf/8P4AbP/c/gBt/9v+AIj/Bf8A1v9P/wAAAKX/AGT/3f4Ahf/9/gB+/xf/AL//TP8A7f93/wBKAIEAZIj/Gf8Aev8F/wB5//f+AHn/9P4Agf8C/wDU/1L/APH/t/8Ae//0/gB///X+AIn/Dv8AzP8//wDW/1n/APT/dv8ARwCqAGS2/yj/ALX/KP8Akv8Z/wC//zD/APL/Zf8AFAANAAB1//r+AJX/BP8Afv8D/wDA/zL/ANH/Sv8A2f9e/wAOAHf/ANsA3ABk1P88/wDS/zv/AOj/Vf8AAQCD/wATADAAZHv/A/8Ai/8O/wCK/xP/AK//Jv8Axv81/wDs/17/AAwAfP8AEwCV/wAeASsBZP7/ef8ACwCQ/wAcAMH/ACQAbgBkjv8Y/wCH/xr/AJD/Iv8A2P9B/wDZ/zX/APf/Xf8AEQB8/wANAIz/ACwAyv8AfQGAAWQYAKP/ADEA4/8AOQCSAGTE/z//AOX/S/8Auf9I/wDt/2D/AOz/ZP8A6f9i/wAOAIP/ACAAoP8AOwDi/wA4APr/AOwB/gFkTAAYAAA+ANAAZOr/df8ABwCA/wDx/4L/AAYAk/8AEgCd/wABAKL/ABsAq/8ANgDV/wA2ADIAAFcAVgAMVQCCAGRQAbwCZG8AMgFk6/8DAGQYABIAABYAHwBkHgA1AGQmABwAAB8ANQBkLQBTAGQtAGwAZEwAowBkLwC/AGRtAAYBZJkAZQFktQG2A2Q=","COSB":"OwAEAADH//P+AMv///4A0v8J/wDJ/+7+AML/2/4Awv/l/gDQ/+/+AM//+P4A3P8K/wD8/yT/AAwAV/8AJgDS/wDh/zH/AEkAFwAA1P8N/wDn/x//AOT/Cf8Az//4/gDR/+v+ANf/9v4A4/8B/wDp/xD/AAUALv8ADgBh/wAvAN3/AOr/Pv8ADwBa/wBYAC4AAPn/O/8A7f8g/wDX/wj/AOb/Av8A0f/4/gDW/wD/AOj/FP8A8v8u/wAZAGf/ADAA6f8AAgBN/wAKAHT/AB4Akv8AdABZAAD//0P/AOz/Mf8A7v8l/wDv/xr/AOz/D/8A8v8h/wANAED/ABwAhP8APADz/wDb/yr/AAcATf8ADgB9/wAeAJf/AIsAjgBkDQBI/wAJADj/AAEAMv8A8P8f/wDz/x7/AA4ARf8AJgCN/wBAAOf/AOP/IP8ABgA6/wAAAFb/AA8AiP8AJwCw/wCOAKcAZAwAWf8AAgBH/wADADn/AAQANv8ACgBF/wAkAJP/AD4A/v8A//80/wADADT/AAsAS/8AGgB6/wAfAJT/AC0AsP8AhADOAGQSAGn/ABUAZ/8AFgBY/wAZAHD/ADQApP8AUQAfAAD3/zv/ABcAP/8AAwBD/wAVAG//AB0Ahv8AIQCa/wBAAK7/APQA+gBkIgB2/wAgAHj/ACwAkv8APgDK/wBfAGUAZP7/Qf8ADQBK/wAMAE//ABEAY/8AHQBu/wApAJb/AD4Asf8ARADK/wDHAD8BZDUAsv8AQwDJ/wBVAP3/AHEAoABkDwBT/wAIAFf/ABEAXv8AIgB7/wAmAG7/ADAAlP8ARACx/wA/AMH/AFgA+v8A7ACIAWRNAOL/AGQAHAAAYADAAGQVAHv/ACgAg/8ADwCH/wAsAJn/ACsAnv8AKQCc/wBEALn/AFEA2P8AaAAOAABmACsAABcB7AFkegBHAAB0APEAZCsAr/8APgC3/wAxALz/AD0Ay/8ARwDU/wA6AN3/AFAA4v8AZgAJAABoAFAAAIEAdwAAmQCjAGRFAYkCZJYAQAFkOgAwAABQACMAAFEASgAAXQBfAGRcADEAAGAAYQBkdgB8AGR1AJYAZHkAzQBkaQDrAGSYAB4BZLYAbQFkiQFjA2Q=","COBB":"mgBSAAAhAFX/ACUAYP8AKQBp/wAYAFD/ABAAP/8AFwBL/wAcAFL/ABwAXP8AJQBr/wApAIP/ADkAtv8AdgAtAAA1AIz/AJsAYgAAIQBr/wAsAHr/AB8AZf8AHgBZ/wAaAE3/AB8AWP8AIABi/wAmAG//ADAAjP8AQQDA/wB6ADUAADsAl/8ARACs/wCgAHsAADQAkv8AIQB4/wAWAGb/ABsAYP8AHwBb/wAWAGH/ACMAdP8AKQCN/wA+AMT/AIEAQQAAQgCj/wBhAMn/AGwA4f8ArwCnAAA3AJr/ADAAi/8ALwCB/wAtAHj/ACMAbv8AKgB//wA0AJz/AFoA4f8AiwBTAAAqAIX/ADwAof8AYwDQ/wBrAOf/AL0AwQBkMwCd/wAsAI//ADMAjf8AIQB8/wAkAH3/ADIAof8AWgDp/wCBAEQAACkAe/8AMQCP/wBBAKz/AGoA3P8AhAD//wDGANsAZEgAr/8APgCh/wAtAJT/AC0Akf8AMACh/wBZAO//AIwAVQAAOACM/wA4AIz/AD0Aof8AYQDN/wBtAOb/AH4A/v8A1AD/AGRZAMH/AFIAvv8AQQCv/wBSAMv/AGMA//8AmwBxAAA/AJX/ADkAlP8APwCc/wBgAMX/AGYA2v8AcADs/wB0APr/AOIAKAFkTwDM/wBWAM//AGEA7P8AeQAqAACtAK0ANjsAm/8APgCh/wA9AKb/AFQAu/8ASgDC/wBqAOf/AHYA/v8AgwAXAAD5AGQBZHcABgAAdgAfAACPAFcAAMYA4wBkRACq/wBGAK//AEUAtP8AYADP/wBLAMH/AGgA5f8AeAD+/wB8ABAAAJ0ARAAADwGhAWSAADYAAJkAbAAA0QD9AGRfANT/AGAA2P8AZADg/wBrAOz/AGsA8v8AZwDx/wB1AAoAAIEAJwAAnQBdAACtAHcAAC0B7AFkqQCoAAPfACIBZHAABgAAcgAKAABzABEAAHsAHgAAewAmAACEADIAAIcAPQAAlABZAACwAJAAALoAvABhzQDhAGRTAWcCZPkAYAFkoABtAACmAHUAAK0AggAAuQCTAAChAHsAAKsAoAAAtgC6AGTBANQAZNgACAFk4wAlAWTvAEcBZAsBgwFkgwEXA2Q=","BTNSB":"PwAIAAC+/+z+AMP/9v4Ayv/+/gC//+L+ALf/z/4AuP/X/gDH/+f+AMj/+P4A1v8W/wD//zf/AA8Aa/8ALwDm/wDX/yz/AE0AHQAAzf8K/wDb/xr/ANf/A/8Ax//x/gDI/+L+AM7/8/4A2v8H/wDh/yH/AAcARv8AEgB4/wA4AOb/AN7/N/8ADgBa/wBeAD4AAOj/Nf8A4f8Z/wDP/wH/ANn/+v4Ayf/z/gDQ/wT/AOD/JP8A+/9D/wAeAH//ADoA7/8A//9F/wAJAHD/AB4Ajv8AegB+AGT4/zr/AN7/J/8A4P8Z/wDh/xP/AOH/Ef8A7P8v/wAQAFX/ACAAm/8ARwACAADS/x//AAUASf8ADQB2/wAcAI//AJsAoABkCgBA/wAFAC3/AP3/LP8A5f8i/wD0/y//ABIAW/8ALACo/wBLAPr/ANb/Fv8ABAA2/wD8/1D/AA0Af/8AJgCn/wBoALoAZAkAT/8AAABD/wABAD3/AAMASP8ACwBa/wArALD/AEgAFQAA+P8p/wAAAC7/AAkARf8AGABw/wAdAIn/ACwAp/8AhQDmAGQQAGf/ABYAbv8AGgBt/wAfAI//AD8Ay/8AWwBfAGTm/zT/ABYAQP8AAQBB/wATAGr/ABsAgf8AIACX/wBBAK7/ABwBIgFkJgCJ/wAmAJb/ADYAuf8ASQDn/wBYAIEAZPz/RP8ADgBS/wANAFb/ABEAZv8AHgBz/wAqAJv/AEIAuv8ASgDc/wBgAW8BZD4A1P8ATQDk/wBhACcAAFoAtQBkEABi/wALAGj/ABQAb/8AJQCL/wApAID/ADQAp/8ASgDH/wBHAN//AGMAHAAAqQG2AWRYAPr/AHEATgAAZQDTAGQYAI7/AC0AnP8AEwCb/wAxAK7/ADEAs/8ALQCy/wBMANn/AF0A9/8AdAA1AAByAGoAACMBKwJkiQCJAEt7AAUBZDEAw/8ARQDQ/wA3ANL/AEQA4v8ATwDp/wBCAPL/AFwABgAAcwA2AABaAIkAZGsApQBkeADKAGRUAcgCZJ8AVgFkQwBMAGRaAFwAZFoAZwBkWwB7AGRmAGkAZFcAfABkXQCbAGRZALUAZG8A5QBkbwD8AGSeADQBZL4AigFklQF+A2Q=","BTNBB":"owBdAAAlAE3/ACoAV/8ALABe/wAbAEP/ABMANP8AGgA+/wAgAEv/ACMAXv8AMQB5/wA4AJf/AEoAzP8AiABMAAA6AIb/AKQAcQAAJgBn/wAxAHT/ACQAXf8AIgBT/wAfAEX/ACUAVf8AKQBo/wAzAIH/AEAApP8AUwDa/wCMAFUAAD8Akf8ASgCr/wCoAIYAADkAjP8AJQBw/wAaAF7/AB4AV/8AJABX/wAeAGb/AC8AhP8AOACj/wBPAN3/AJMAXAAARgCa/wBnAMb/AHIA3/8AtwC1AAM6AJD/ADMAgv8AMgB1/wAxAHH/ACsAcf8ANgCO/wBDALH/AGwA/P8AnQBtAAAtAHv/AEAAnP8AaADN/wBvAOD/AMYA1gBkNgCT/wAuAIP/ADcAh/8AKACA/wAwAI3/AEIAuP8AbgAIAACUAGUAAC0Acv8ANgCL/wBGAKj/AG4A1/8AiAD6/wDPAPMAZEsAqf8ARACg/wA2AJr/ADoApf8APwC6/wBvABQAAJ0AegAAOwCC/wA8AIb/AEEAmv8AZADF/wBxAN//AIMA+v8A3wAaAWRgAMT/AF0Ay/8AUQDI/wBnAO//AHwALAAArQC1AGREAJH/AD8Ak/8ARQCb/wBlAML/AGsA2P8AdgDu/wB7AP7/APAATAFkXgDj/wBpAPL/AHkAGAAAkwBTAAC9ANUAZEMAoP8ASACp/wBGAK7/AF0Awf8AUwDI/wB0APH/AIEADAAAkgAvAAAHAY0BZIsALQAAjABGAACmAIEAANMAAQFkUAC6/wBTAML/AFIAxv8AbQDg/wBYANP/AHcA+/8AiAAYAACPADMAALAAawAAHAHGAWSUAFcAAK8ArQAA3AAaAWRvAOr/AHIA8v8AdAD6/wB7AAQAAHwACwAAeAAMAACJAC4AAJgAUgAAsgCCAADAAJoAADgBFAJkvQDLAGTnADoBZIEAHgAAhAAmAACFAC0AAIwAOQAAjwBFAACZAFYAAKAAZAAArQCGAADGAM0AZM4A4wBk4AADAWRcAYQCZP8AcwFksgCKAAC3AJQAAL8AnwAAygDEAAC0ALMAArwAyABkxwDjAGTRAPwAZOUAKQFk7QBAAWT3AF4BZBIBlgFkgwETA2Q=","SBBB":"uQCXAAA3ALb/AD0Av/8AQQDF/wAtALH/ACUAqP8AMQC8/wA6AM//AEEA5P8AVgD+/wBlABgAAHgAPQAArACqAABMAOX/ALsAwABkNwDK/wBEANX/ADYAxf8ANwDB/wA2AMD/AEAA1v8ASADs/wBZAAQAAHAAIgAAgwBIAACxALEAY1MA7/8AXwADAADBANYAZE0A6v8ANwDV/wArAMv/ADUA0f8AQADa/wA6AOv/AFUACQAAZgAjAAB/AE0AALgAvQBkXAD3/wB/ABkAAIoALgAA0QDwAGRQAPH/AEoA6v8ATQDs/wBQAPH/AE0A9/8AYAASAAB2AC8AAKEAZgAAwgDKAGQ/AN7/AFUA+f8AgQAiAACJADIAAOAADAFkTQD6/wBIAPf/AFcABQAASQAFAABaABMAAHQANQAAoQBsAAC4AMYAZEEA3P8ASwDv/wBdAAkAAIkALwAAowBMAADpACoBZGoAGwAAZwAgAABbACEAAGYAKwAAcwA7AAChAIgAAL4A2QBkVQD0/wBWAPb/AFwACAAAgwAsAACPAEAAAKIAWgAA9wBUAWSJAEUAAIkATgAAgQBNAACdAGoAAKsApQAAyQDvAGRiAAgAAFwACAAAZAAQAACHADEAAI4ARAAAmgBcAAChAHAAAAMBfwFkhwBgAACaAHMAAKwAgwAAvQDGAGTUAAMBZGQAGgAAaQAgAABoACYAAIMANwAAeAA/AACcAGUAAKoAfgAAuACfAAAUAbkBZLcAmAAAugC6AATMAOQAZOQAJgFkdgAyAAB7ADgAAHkAPgAAmABTAACDAEsAAKQAbwAAtgCPAAC8ALcAANcA3QBkJQH3AWTAAMYAZNIA8QBk6wA9AWSdAFoAAKEAXwAApABnAACtAHMAAK0AegAAqwB9AAC7AK4AAMcAyQBk2gDpAGTlAPkAZDsBNwJk3AAEAWTyAFgBZK8AfwAAswCEAAC0AIsAAL0AqgAAvQC2AADHAMcAVcoA1QBk0wDuAGTmAA4BZOwAGgFk+QAvAWRRAXsCZAEBigFk0gDdAGTXAOUAZN4A8ABk6AD9AGTTAPAAZNkAAQFk4AAVAWTlACUBZPMARQFk+QBaAWT/AHMBZBEBqgFkZgHIAmQ="}},{"n":5,"depth":40,"bba":0,"open":2.2,"icm":false,"rows":{"HJCO":"qf+j/wA1/77+ADv/yv4AQP/V/gA2/7n+AC3/pv4AKf+o/gA4/6/+ADT/r/4AQf/E/gBZ/9X+AGj/9v4Ahv9t/wBX//v+ALT/t/8ARv/a/gBV/+7+AFL/1/4APv/J/gA6/7P+AD//vP4ARf++/gBL/8/+AGL/5v4AbP8G/wCR/3n/AF//CP8Af/8p/wDu/8j/AGX/Cf8AXf/s/gBI/9P+AE3/x/4AOf+9/gA+/7r+AEr/0v4AV//j/gB4/wv/AJH/hf8Ab/8Z/wB7/0r/AJH/Z/8ACAABAABq/xP/AFz/Af8AV//u/gBT/+D+AE7/zP4AUv/h/gBq//b+AHv/K/8Anf+X/wBS//L+AHf/HP8AgP9T/wCS/23/AB4AGwAAev8W/wBv//z+AGP/9v4AVv/Z/gBV/9r+AHD/+P4Ahf8v/wCd/4L/AFT/6f4Ac/8I/wBt/yX/AIL/YP8An/+J/wAiACwAZHb/JP8AaP8O/wBj//P+AGH/8P4Aav/y/gCD/y7/AJn/jv8AZ//4/gBq//3+AHT/E/8Ahv9J/wCP/2P/AKL/gf8APQBCAGR3/y3/AHf/Hf8AdP8N/wB5/xv/AI7/Mf8A1f+V/wBh//7+AH3/BP8Aaf8K/wB8/zz/AIr/Uv8Akf9n/wCv/3L/AGEAZwBkhv8p/wCC/zP/AIv/OP8Al/9T/wDk/63/AGT/+/4Ac/8I/wBx/wz/AHb/Jv8Ahv8s/wCX/1n/AKv/a/8Asv+E/wCTAKUAZJn/Yf8Aov9Y/wDh/3X/AAQA+/8Acv8P/wBt/xj/AHT/Hf8AiP9B/wCM/y3/AJr/Vv8Arf9u/wCr/4D/APv/rf8A4gDtAGTh/2X/APX/oP8ADQAqAGR9/zT/AJH/QP8Adv9E/wCV/1b/AJX/WP8Ak/9S/wCq/2f/AO//gf8ABgCk/wD//7r/ADsBTgFkDgD4/wAiAFkAZJP/Vv8Ap/9i/wCZ/2b/AKf/dP8Asf95/wCj/37/AOX/eP8A/P+R/wD6/8H/ABkA+P8AMgAyABzWAecBZEQAwgBkpP+9/wDi/8v/AOH/1/8A7v/y/wDs/8j/AO//1P8ABADg/wALAPf/ABsALgBkFgBTAGQzAIcAZHEA9ABkxgE4A2Q=","HJBTN":"rv+s/wBB/8T+AEb/0P4ATP/b/gBC/7/+ADv/rP4AN/+v/gBG/7b+AEL/tv4AT//N/gBn/93+AHL//P4Aj/91/wBg/wD/ALr/wP8AUf/f/gBf//P+AF3/3f4AS//P/gBH/7r+AEz/wv4AUv/E/gBZ/9f+AG//7f4Adf8M/wCa/4D/AGf/Df8Ahv8t/wD6/9b/AG7/Dv8AZ//x/gBV/9n+AFn/zf4AR//E/gBM/8D+AFj/2v4AZf/r/gCB/xD/AJn/jf8Adv8e/wCC/1D/AJf/bf8AEgAGAABz/xj/AGb/B/8AY//1/gBg/+f+AFv/0/4AYP/p/gB3//7+AIT/Mv8Apf+f/wBc//j+AH7/If8Ahv9Z/wCX/3P/ACcAJwAXgv8b/wB4/wL/AG7//f4AYv/f/gBi/+P+AHz/AP8Ajf82/wCl/4v/AF//7/4Ae/8N/wB2/yv/AIn/Z/8ApP+Q/wAnADkAZH7/K/8Ac/8W/wBv//r+AG7/+f4Ad//7/gCL/zX/AKP/mf8AcP/+/gBz/wP/AHz/Gf8Ajv9Q/wCV/2r/AKf/iP8APwBQAGSA/zb/AID/Jf8AgP8W/wCE/yT/AJf/Of8A4v+i/wBq/wX/AIX/Cv8Ac/8Q/wCE/0P/AJD/Wf8Al/9v/wCz/3n/AGAAdABkj/8w/wCM/zz/AJb/Qf8An/9b/wDw/7r/AG3/Af8AfP8O/wB7/xL/AH//Lf8Ajv8y/wCd/2D/ALD/cv8Atv+L/wCSALMAZKP/a/8ArP9h/wDr/37/AA8ACwAAfP8W/wB4/yD/AH//Jf8Akv9J/wCV/zT/AKL/X/8AtP93/wCy/4r/AAIAt/8A4QD7AGS2/3j/AP//q/8AEwA6AGSH/z3/AJn/SP8Agf9O/wCe/17/AJ7/Yf8Anf9b/wCy/3D/APb/iv8ACwCs/wAHAMX/AE0BXAFkFgD8/wAaAGcAZJn/XP8ArP9n/wCf/23/AKz/e/8Atf9//wCo/4X/AO7/f/8AAwCY/wACAMj/AB8A9f8ANgA4AGSfAfMBZGsAywBkqv/F/wDt/9L/AO3/4v8A+f/6/wD1/9D/APj/4P8ADQDr/wAVAP7/ACAAOgBkEgBiAGRLAJUAZKgA/QBkHAIpA2Q=","HJSB":"EQDS/wC2/wH/ALr/DP8Av/8W/wC3///+ALL/7/4Arv/y/gC8//j+ALj/+P4Awv8H/wDU/xj/ANf/M/8A5/+i/wDL/zX/ABwA5v8AwP8a/wDO/yv/AMz/GP8Avv8O/wC9//v+AMH/A/8Ax/8E/wDL/xH/ANz/Jv8A2/9B/wACAKz/ANH/Qf8A6/9c/wApAPj/ANj/Q/8A0v8q/wDC/xf/AMv/DP8AvP8G/wC9/wL/AMn/FP8A0P8l/wDl/0X/AAMAuf8A3v9P/wDp/33/AP3/lv8AQAAZAADc/03/ANL/P/8A0f8v/wDR/yT/AM3/Ev8A0f8i/wDj/zb/AOz/ZP8ACwDJ/wDG/zD/AOP/U/8A7f+G/wD9/53/AFIAOAAA6P9Q/wDh/zr/ANv/N/8A0P8d/wDR/x3/AOT/OP8A9P9n/wANALj/AMz/KP8A4/9C/wDd/17/AO//lP8ACAC6/wBWAFYAFOf/X/8A3v9O/wDa/zX/ANn/Mf8A3P80/wDt/2f/AAoAxv8A2/80/wDe/zn/AOX/Tf8A9/9//wD9/5f/AAwAs/8AbQBtAFDs/2r/AOz/Wv8A6v9J/wDt/1n/AAMAa/8AFgDQ/wDX/zz/APD/P/8A3/9H/wDx/3X/APr/iP8A//+c/wAYAKT/AIUAjwBk+P9l/wD2/2z/AAMAdP8ACQCL/wAjAOj/ANn/OP8A5v9D/wDk/0j/AOz/YP8A9f9k/wAFAI7/ABUAnv8AGgC3/wC2AMUAZAwAmP8AEwCR/wAbAKr/AD0AGQAA5v9G/wDh/1D/AOf/Vf8A/P91/wD//2P/AAoAif8AGQCf/wAWALH/ACwA3P8A8gACAWQaAKD/ACsAzv8ARgBQAGTw/2v/AAMAdf8A6f98/wAHAIr/AAYAjf8ABACI/wAYAJv/ACQAs/8ANADQ/wAwAOD/ANQAVwFkPwD4/wBXAH8AZAEAhv8AEgCQ/wAGAJb/ABEAo/8AGACn/wAMAK7/ABwArv8ALQC//wAtAO7/AEYAEQAAWgBaADcBAdABZGMA0ABkCgDr/wAcAPb/AB0AAwAAJwAVAAAkAPX/ACYAAwAAOAAPAABAACAAAE4AUQBkRwBwAGSEAJ8AZIAA/QBkRwHkAmQ=","HJBB":"VwAAAADq/zf/AO//Qv8A8v9M/wDf/zX/ANf/KP8A3f8r/wDh/y//AN7/L/8A5/8+/wDo/03/AOn/Zf8AHwDR/wD7/2f/AFUAEwAA5/9O/wDz/1//AOb/TP8A5v9F/wDi/zP/AOb/Ov8A4/87/wDo/0f/APH/W/8A8/9z/wAiANr/AAAAc/8ACwCM/wBWACkAAPr/df8A5P9d/wDY/0z/AN7/Qv8A5P89/wDW/zj/AOP/Sv8A5v9a/wDt/3b/ACoA5/8ACgCA/wAxAK7/ADsAxf8AZABPAAD8/3//APX/c/8A9P9k/wDz/1r/AOb/SP8A6/9X/wDz/2v/AA8Alf8ANAD2/wDs/2P/AAEAg/8AMgC2/wA5AMz/AHIAagAA9f+C/wDr/23/APb/a/8A3v9S/wDi/1P/AO3/a/8ACwCY/wAkAOb/AO3/XP8A9f9z/wAGAJD/ADkAxf8AWQDp/wB1AH4AZAwAkv8AAQCC/wDq/2n/AOn/Zf8A6P9o/wAGAJj/ACkA9P8A/f9n/wD+/2z/AAAAf/8ALQCw/wA5AMf/AE0A4v8AfwCTAGQgAJ3/ABMAjf8A/P99/wAOAI3/AAsAnP8ANgD+/wAFAG//AP7/cf8ABQB6/wAsAKf/ADEAuf8AOgDN/wA6ANP/AIsAswBkDACW/wAVAJ//ABoApv8AHgC7/wBKABQAAP3/a/8AAQB1/wD//3r/AB0Ak/8ACwCV/wAyAL7/ADoAzP8ASQDk/wCgAOUAZDcAyf8AJwDB/wAxAOX/AGYASwAABQB5/wAIAIL/AAUAh/8AKACn/wALAJT/AC4Auv8APADO/wA/AOD/AGIACQAAuQAfAWQuAM//AD4A/v8AdgB2AFglAJ7/ACcApv8AKgCv/wAyALz/AC8Avv8AJwC5/wAzAMv/AD0A4v8AVQADAABlABcAANoAbwFkUQBKAACFAKIAZCcAtf8AKgC+/wAqAMX/ADEA0f8ALwDU/wA2AN3/ADQA3P8AOwDy/wBXABgAAGQANwAAfgB+AEQDAdsBZKcA7wBkUAAWAABWACIAAF8ALwAAbABBAABIACEAAE0ALgAAVAA6AABhAE0AAHoAegA7iQCbAGSXAMYAZLwAGQFkNwHTAmQ=","COBTN":"u/+9/wBE/8b+AEn/0P4ATf/V/gBD/7f+ADr/o/4AOP+v/gBJ/7z+AEX/vf4AVP/O/gBt//H+AH7/H/8Am/+F/wBk/wT/AO7/zP8AVf/f/gBi/+3+AF//1f4AS//F/gBJ/7n+AE//x/4AVf/L/gBe/9f+AHb/Af8Agf8t/wCm/4//AGz/EP8AjP8v/wAAAPT/AHL/CP8Aav/o/gBW/87+AF3/zP4ASv/H/gBO/8X+AF3/2f4Aa//8/gCN/zD/AKX/m/8Aev8b/wCG/0z/AJz/aP8AGQARAABz/wr/AGb/9/4AZP/t/gBi/+X+AFz/0f4AY//i/gB8/wr/AI7/Tv8Asf+q/wBe//L+AIP/HP8Aiv9T/wCa/2f/ADEAMQA9g/8M/wB8//v+AHH/+/4AZP/e/gBm/9z+AIH/DP8Amf9U/wCz/5j/AGH/6f4Af/8G/wB5/yP/AIr/Wv8Apv+E/wAxAEQAZIH/JP8Adv8U/wBw//n+AHH/8v4Ae/8H/wCX/1b/ALL/pP8AdP8A/wB4/wT/AIL/Gf8Akv9K/wCa/2T/AKv/g/8ATABrAGSG/zn/AIb/Lf8Ah/8X/wCM/zr/AKb/Zf8A7/+y/wBw/wz/AI3/Ef8AeP8V/wCJ/0L/AJX/WP8Anf9u/wC9/3//AIMAlABklv89/wCU/z3/AKD/Wf8Ar/+F/wD9//b/AHL/Cv8Agf8W/wCA/xr/AIP/Lv8Akv80/wCi/2H/ALj/e/8A7/+X/wC7ANcAZKn/cv8At/+G/wD3/63/ABoANgBkhP8b/wB//yL/AIb/J/8Al/9F/wCb/zH/AKn/W/8Avv95/wC7/4z/AAYAxf8AEAEmAWTF/6D/AAoA8v8AHgBXAGSP/1H/AKL/XP8AiP9f/wCk/2v/AKX/bv8Ao/9o/wC9/4f/AP7/of8AFADT/wARAAYAAH4BiQFkIQAdAAAxAIMAZKf/f/8Auv+K/wCs/43/ALj/l/8Awv+e/wC1/6b/APv/qf8AEADB/wAOAA4AYCsAMABkPwBdAGQGAkYCZI0A5ABktv/Y/wD0//H/APP//v8A/v8PAGT//+r/AAQA+v8AGwARAAAfACkAZCsAZQBkIwCEAGRyALQAZM4AGAFkMwJfA2Q=","COSB":"GADm/wCz/w7/ALf/GP8Au/8c/wCz/wP/AK7/8/4Arf/+/gC6/wn/ALf/B/8Awv8d/wDV/zn/AOD/ZP8AAgDA/wDI/0P/ACMA9f8Avv8l/wDK/zD/AMj/HP8Auv8R/wC6/wb/AL//E/8Axf8T/wDK/yX/AN7/Rv8A4/9x/wAIAMj/AND/Tv8A6/9o/wAwAAAAANb/R/8Azv8s/wDA/xj/AMn/Fv8Au/8U/wC9/w//AMn/J/8A0v9D/wDt/3P/AAoA0/8A3f9W/wDo/4P/AP//nP8ASAAaAADY/0n/AM3/O/8Azv8y/wDP/yz/AMr/GP8Azv8u/wDj/07/APD/jv8AEgDh/wDE/zX/AOL/WP8A6/+J/wD8/5v/AFsARAAA5f9M/wDg/z7/ANr/P/8Azf8k/wDP/yr/AOP/UP8AAgCU/wAVANL/AMj/Lf8A4f9G/wDb/2H/AOz/kf8ABwC4/wBiAGIADOf/Y/8A3v9W/wDX/zz/ANf/Pv8A3v9N/wABAJf/ABQA3/8A3P9B/wDf/0X/AOb/V/8A+P+D/wD//5v/AA0AuP8AdQCCAGTu/3j/AO7/af8A7f9e/wDx/3z/AA8Apv8AJQDr/wDY/03/APL/UP8A3/9V/wDy/33/APv/kP8AAgCl/wAdALT/AJkAqABkAAB2/wD+/3//AAkAlv8AFQDC/wAxAAQAANn/SP8A5/9S/wDl/1b/AOv/aP8A9f9s/wAHAJb/ABkArf8AHwDG/wDGAOEAZA8ArP8AGwC8/wAoAOf/AE0AVQBk6P9d/wDj/2T/AOr/aP8A//+D/wACAHH/AA0Al/8AHwCz/wAbAMP/ADAA7/8AEgEnAWQkANv/ADcABwAAVAB4AGTy/4z/AAgAlf8A7P+Z/wAKAKP/AAkApv8ABwCh/wAfAL3/ACsA1P8APQD8/wA7AB0AAFkBgwFkSwBLAAFuAJoAZAoAuP8AGwDB/wAPAMT/ABgAzf8AIQDT/wAVAN3/ACkA5/8AOgD2/wA6ADEAAFMAVwBkZwB+AGQTARcCZHMA6ABkEgAMAAAmABIAACYAJAAAMQAzAGQvAA0AADMAGgAASAArAABNAEEAAFwAfABkWwCaAGSHAMQAZJAAFQFkVwH6AmQ=","COBB":"YwAYAADx/0X/APX/Tv8A9/9T/wDi/zr/ANv/K/8A4/83/wDo/0H/AOX/QP8A7/9S/wDw/23/APn/jv8ALwDs/wABAHX/AF8AJwAA7P9Z/wD3/2X/AOn/UP8A6v9I/wDo/z3/AO3/Sv8A6v9K/wDw/1r/APn/ev8AAwCb/wAxAPT/AAcAf/8AEgCX/wBfAEQAAP3/ev8A5v9f/wDa/07/AOP/S/8A6/9M/wDb/0b/AOn/W/8A7f93/wD8/5z/ADkAAAAADgCI/wA3ALT/AEAAy/8AawBeAAD9/33/APf/b/8A+P9n/wD4/2L/AOr/UP8A8P9j/wD5/4L/AB4AuP8AQwAQAADw/2n/AAUAiP8ANgC7/wA7AMv/AHsAewAW9/9+/wDv/3H/APv/df8A4v9b/wDn/1//APT/hP8AGwC9/wA1AAIAAPL/Yv8A+f93/wAKAJP/ADwAw/8AXADp/wCBAI8AZBIAlv8ACACL/wDv/3L/AO7/cf8A7/+B/wAYAMH/AD4AGAAABAB0/wAFAHj/AAcAif8AMgC0/wA/AM3/AFQA6P8AjQCsAGQqAK3/AB0AoP8ABgCQ/wAaALH/ACEAzv8ATgArAAAOAIH/AAYAgf8ADQCJ/wAzALD/ADcAw/8AQgDX/wBFAOP/AJcAzwBkFgCq/wAfALH/ACcAyv8ANADr/wBfAEYAAAQAfP8ACQCF/wAFAIn/ACIAnf8AEACg/wA4AMr/AEUA3/8AVAD4/wCsAAIBZEIA4f8ANwDp/wBIABMAAHsAgwBkDQCN/wAQAJX/AA0Amf8ALwCz/wARAKH/ADUAx/8ARwDh/wBKAPH/AG0AIAAAxABHAWRBAP3/AFIAPwAAhwCqAGQwAL//ADIAxv8ANADN/wA6ANT/ADcA2P8AMADT/wBAAO7/AEoABAAAZQAoAAB4AEMAAOQAlgFkYgBiAGKTAMUAZDkA3/8AOwDm/wA7AOv/AEEA8/8AQAD6/wBJAAUAAEoADQAAUQAmAABuAFIAAHcAcwAAjgCZAGQJARgCZLAACAFkYAAxAABmADsAAG4ARwAAewBYAABZAEEAAGEATwAAbABeAAB1AHEAAI4ApQBkmgDMAGSlAOsAZMUAMgFkNwHjAmQ=","BTNSB":"HQDw/wCw//T+ALX///4Au/8J/wCy/+3+AKz/2/4ArP/l/gC4/+7+ALj/+f4Aw/8G/wDV/yL/AOL/Uv8ACQC//wDG/y3/ACoA/v8Avf8M/wDK/x3/AMj/B/8AuP/5/gC6/+z+AL7/9/4Ax/8D/wDM/w3/AN3/L/8A5f9g/wAQAMn/AM3/Of8A5v9V/wA4ABIAANb/N/8Az/8a/wDA/wP/AMn///4Auv/5/gC//wD/AMv/EP8A0/8s/wD7/2P/ABEA1f8A2v9I/wDl/3b/AAIAkP8AUgBEAADZ/z7/AM7/Lf8A0P8j/wDQ/xn/AM7/EP8A0v8e/wDl/z//AAAAhf8AHQDo/wDD/yP/AN//R/8A6f99/wACAJT/AGYAZAAA5P9A/wDg/zD/ANn/Lv8A0f8c/wDT/xn/AOb/Q/8ACQCM/wAgANj/AMb/Gv8A3f80/wDZ/1D/AOv/iP8ACgCx/wBkAHwAZOT/VP8A2/9E/wDa/zb/ANv/L/8A4f9C/wAHAJD/AB4A7P8A2P8v/wDb/zH/AOP/Rv8A+/95/wADAJP/AA8Arf8AfACdAGTv/2r/APX/Z/8A8v9Q/wD9/3H/ABYAm/8AMAARAADU/zj/AO//Ov8A3P9A/wD0/3D/AAAAhP8ABACY/wAhAKr/ALwAxABkBgBy/wADAHH/AA8Akf8AHgDB/wA9AEAAZNj/Pv8A5f9I/wDk/0z/AO3/Zf8AAQBq/wAMAJX/ACAAr/8AJQDG/wD0AAMBZBYAq/8AJADE/wAzAOj/AFUAdABk5v9L/wDi/1L/AOn/V/8ABQB4/wAJAGb/ABMAj/8AJQCs/wAhALn/ADgA8v8AOQFHAWQtANf/AEEA+v8AVACOAGT2/3v/AAsAhf8A6f+I/wAPAJn/AA4Anv8ADACb/wAlALf/ADIA0/8ARgAJAABEADgAAIUBnwFkVQA7AABaALoAZA4ArP8AIAC2/wATALr/AB8Ayf8AKADQ/wAcANr/ADAA4P8ARAD0/wBFAEUAZFwAXwBkbgCJAGQdAUsCZHgABQFkGgAZAAAvACUAADAAMwBkOwBHAGQ6ACMAAD4AOwAAUwBPAABZAGoAZGEAmwBkVAC2AGR4AOUAZJYANwFkXwEvA2Q=","BTNBB":"bgAwAAD0/0T/APj/T/8A/P9Y/wDn/z7/AN7/Lv8A5/85/wDr/z7/AOr/TP8A9P9X/wD1/3D/AAAAmf8APwAAAAAFAHb/AGsASgAA7/9Z/wD8/2n/AO7/U/8A7v9J/wDs/z//APD/Rv8A7/9V/wD1/13/AP7/fP8ACwCo/wBCAAkAAAsAgv8AFgCZ/wBsAGAAAAMAgP8A6/9k/wDf/1H/AOf/Tv8A7/9J/wDg/1H/AO//YP8A8v96/wAEAKn/AEoAJAAAFACP/wA9ALv/AEcA0v8AegB+AGQFAIb/AP3/eP8A/v9w/wD+/2X/APH/YP8A+P9t/wAAAIv/ACoAzP8AVgA1AAD0/27/AAsAjf8APQDC/wBEANb/AIgAlwBk/v+H/wD1/3n/AAEAeP8A6f9q/wDu/2j/APv/jv8AJwDS/wBIACgAAPb/Zv8A/v97/wAPAJj/AEQAzf8AZQDz/wCOAK4AZBgAnf8ADQCN/wD3/4L/APb/fP8A9/+P/wAkANb/AFEAPgAACQB4/wAKAHv/AAwAjf8AOgC+/wBHANf/AFsA7/8AmQDNAGQxALP/ACYAsv8ADgCb/wAjAL3/AC4A4P8AYABVAAASAIH/AAoAf/8AEQCI/wA6ALb/AD4Ayf8ASQDb/wBLAOn/AKQA6wBkHQC5/wAmALr/ADEA1/8ARAD9/wByAHgAZAsAif8ADwCR/wAMAJX/ACwArv8AGQCx/wBCANr/AE8A8f8AXAAIAAC3ACYBZEwA8v8ARAAGAABZAEEAAIkArwBkFACU/wAXAJv/ABMAn/8AOAC//wAZAKz/AD8A1P8AUADu/wBSAPz/AHgAMQAAywBiAWRMAC4AAGEAWAAAkwDGAGQ1AMT/ADgAy/8AOgDS/wBDAN//AEAA5P8AOgDi/wBJAPv/AFUAEgAAcgBUAACEAHQAAOkAqwFkcAB3AGSfAOgAZEIA7v8ARQD2/wBFAPv/AE0ACAAATAAPAABVABsAAFcAJAAAYQBDAAB+AHYAAIYAjgBknACyAGQPAS4CZLoAIAFkcQBSAAB3AF0AAIAAagAAjQB8AABsAF8AAHUAcwAAfgCGAGSIAJsAZJ0A0QBkpQDsAGSwAAsBZM8ASwFkOgHwAmQ=","SBBB":"gwBiAAAKAJz/AA4Apf8AEQCq/wD7/5b/APP/jP8A/P+U/wADAKD/AAQAsf8AEgDD/wAXANP/ACQA7P8AYgBSAAAbAMb/AH8AfQAAAgCp/wARALb/AAIAqP8ABACk/wABAJn/AAgApv8ACQC3/wASAMf/ACEA3f8ALwD5/wBlAFoAACIA0P8ALADh/wCAAI4AZBcAyP8A/v+0/wDx/6f/APv/pP8ABQCo/wD2/7L/AAsAyP8AEwDb/wAoAAoAAG0AZAAAKwDZ/wBUAP7/AF0AEQAAjgCnAGQaANH/ABMAyP8AFADB/wAWAMD/AAsAwf8AFgDV/wAkAOz/AFIAGwAAeQBzAAAKAL//ACEA2f8AVQAHAABbABYAAJwAxABkFADX/wALAMr/ABoA0v8AAgDK/wAMANL/AB8AAQAAUAAfAABrAG8AZA0AvP8AFQDN/wAnAOb/AFwAEwAAfAA0AAChANgAZDIA7v8AKADn/wASAOD/ABUA5P8AGQAGAABNAC8AAHAAfwBkIQDM/wAhAMz/ACMA2/8AUgAGAABfABwAAHMANAAAqwDvAGRMAAgAAEUACgAAMQAAAABMABgAAFoAKgAAfgCSAGQtANr/ACMA1/8AKwDf/wBUAAYAAFoAFwAAZAApAABmADQAALUADgFkPwAUAABNAB8AAFsALwAAbgBUAACLAKsAZCcA5f8AKwDr/wAnAO7/AEkABQAANgAHAABgACwAAGwAPgAAewBVAADEAEABZHIASgAAagBcAAB+AHUAAJwAzABkNAD4/wA2APz/ADIA//8AWQAcAAA7AAwAAGAAMAAAcgBFAAB2AGIAAJgAigAA0wB1AWRvAGsAAIQAhQBkowDeAGRbAB0AAFwAIQAAXgAnAABoADMAAGYANwAAXwA3AABwAEsAAHsAbQAAkwCQAACgAKUAZOkAtQFkjwCaAGSqAPsAZGcANgAAaQA7AABqAEEAAHMATAAAcgBdAAB8AGgAAIAAagAAiAB+AACeAKUAZKMAtABktADLAGQDASACZL8AKQFkjwCJAACVAJIAAJwAnAA/qQCsAGSLAJcAZJAApgBkmAC1AGSeAMcAZKwA7ABksgD9AGS5ABcBZNAATAFkHAGGAmQ="}},{"n":5,"depth":40,"bba":1,"open":2.2,"icm":false,"rows":{"HJCO":"yP/D/wAw/63+ADf/uv4APP/A/gAt/6D+ACL/iv4AHf+S/gAv/5z+ACz/nv4APf+y/gBc/9j+AG7/Bf8Alf+E/wBa//T+AAIA0/8ARf/L/gBX/9z+AFL/w/4AN/+v/gAz/53+ADf/p/4AQP+t/gBK/7z+AGf/5/4Acv8U/wCj/5D/AGX/A/8Ajf8o/wAQAAAAAGv//P4AX//b/gBF/73+AEv/t/4AMf+n/gA4/6j+AEn/v/4AWf/i/gCC/xr/AKH/m/8AeP8S/wCG/0T/AKP/Zv8AMAAtAABt/wD/AFz/6v4AV//b/gBQ/8v+AEv/uP4AUv/K/gBw//T+AIT/OP8AsP+v/wBS/+P+AIH/FP8Ai/9M/wCh/2b/AE0ATgBkgP8G/wB0/+/+AGP/5f4AVP/H/gBT/8P+AHX/9v4AkP8//wCw/5v/AFT/2f4Aev/9/gBz/xr/AIv/U/8Ar/+E/wBOAGMAZHv/GP8Aaf///gBj/+T+AGH/3P4Abf/v/gCO/0D/AK3/rP8AbP/y/gBx//X+AH3/Dv8Ak/9C/wCc/1//ALP/gP8AbQCLAGR8/yb/AH7/HP8AfP8G/wCC/yb/AJ//Uv8A+P/U/wBj//b+AIf/AP8Abf8B/wCD/zH/AJP/S/8AnP9i/wABAHr/ALcAugBkj/8r/wCK/yr/AJf/RP8Aqf94/wAKAAoAN2j/9/4Ae/8F/wB5/wn/AH7/Hf8AkP8o/wCk/1f/APj/d/8AAgCP/wDuAAQBZKj/Zv8A9f91/wAHAKv/AC4ATABkfP8K/wB1/xD/AH//F/8Alf84/wCZ/yb/AKr/Uf8AAgB0/wDq/4L/AB0AxP8ARgFZAWQDAI3/AB0Azv8ANgBwAGSK/0D/AKL/Tv8Agf9M/wCl/17/AKX/Yf8Aov9a/wD+/37/AA8AmP8AKwDU/wAmAPH/AMkBywFkOgAVAAA/AKcAZKT/cP8Avf9+/wCr/3//ALz/jP8AAgCR/wC1/5j/AAkAn/8AIwDD/wAkABYAAEgAOQAAYgBwAGSKArYCZJEAHgFkuv/q/wADAP3/AAEACgBkDwAgAGQQAOf/ABUADQAAMAAsAAA1AEkAZEYAhABkPgCiAGSAAOIAZM4AWgFkbwL2A2Q=","HJBTN":"AADR/wBD/7X+AEn/wv4AT//J/gBB/6j+ADf/k/4ANP+b/gBF/6T+AEP/qv4AVP+7/gBv/+H+AID/Df8Apv+N/wBo//z+AA0A+v8AVv/S/gBm/+T+AGL/yv4ASv+4/gBI/6b+AE3/r/4AV/+5/gBg/8X+AHn/8P4AhP8c/wCz/5r/AHL/Cv8Alv8v/wAcABQAAHn/BP8Abv/i/gBX/8X+AF7/v/4AR/+w/gBP/7T+AF//yP4Abf/s/gCS/yP/ALL/pf8Ag/8Z/wCQ/0v/AKr/bv8AOgA6AAl7/wj/AGz/8/4Aaf/k/gBk/9P+AGH/w/4AaP/S/gCC//3+AJX/Qf8A8v+5/wBh/+v+AIz/Gv8AlP9V/wCo/23/AFMAWwBkjP8N/wCD//f+AHT/7f4AaP/S/gBp/83+AIb///4AoP9J/wD1/6L/AGT/4f4Ahv8E/wCA/yP/AJX/XP8A2/+M/wBUAHIAZIn/If8Aev8I/wB2//D+AHX/5f4Af//5/gCe/0r/APL/qv8Ae//6/gB///3+AIr/Fv8Anv9L/wCm/2j/APT/if8AdwCaAGSM/y//AI7/KP8Aj/8P/wCT/zD/AK//XP8ACgDw/wBz//7+AJT/B/8Aff8J/wCR/zr/AJ//U/8Ap/9r/wALAIH/ALAAyABkn/82/wCc/zP/AKj/Tv8A9v+C/wAbABsAQnn/Av8Aiv8P/wCJ/xT/AI3/Kf8Anv8y/wCv/2L/AAgAgv8ADACa/wD5ABYBZPT/c/8AAwCG/wAUALj/ADMAYQBkjP8S/wCG/xj/AI//IP8Ao/9A/wCn/y7/ALb/Wv8ADQB9/wAHAIv/ACYAz/8AWQFxAWQQAJn/ACoA1/8ANwCHAGSX/0n/AK7/Vv8AkP9X/wCx/2f/ALH/a/8Arv9j/wAKAIj/ABoAo/8ANADe/wAxAP//ANUB3gFkRQAlAABiALwAZLD/eP8ABACG/wC3/4f/AAEAlP8ADACd/wD6/6L/ABUAqP8ALgDJ/wAvACUAAFEASwAAZwCBAGRsAr4CZM4AJwFk9f/4/wARAAkAAA8AGABkGwAtAGQeAAAAACIAHQAAPQA9AGI8AFgAZEUAlwBkRgC4AGStAPQAZBcBZAFkxgLvA2Q=","HJSB":"NgAJAADI/w3/AM7/GP8A0/8e/wDJ/wL/AMP/7/4Awv/5/gDQ/wD/AM7/Av8A2v8Y/wD2/zb/AAUAYf8AHQDY/wDi/0j/AEQAGQAA1v8l/wDm/zT/AOP/Hf8A0f8P/wDS/wH/ANb/Cf8A4f8N/wDm/yD/AAAARP8ACABv/wAmAOP/AOv/Vf8ADABy/wBSACcAAPb/T/8A7f8x/wDa/xr/AOb/Ff8A0v8M/wDW/wv/AOb/JP8A8f9C/wASAHP/ACcA7v8A+/9h/wAGAJD/ABsArf8AbwBPAAD4/1P/AOv/Qf8A7f81/wDs/yj/AOj/Fv8A7v8s/wAHAE//ABMAkP8AMgAAAADd/zv/AAMAYf8ACgCZ/wAYAK3/AIUAdgAABwBV/wACAEP/APn/Pv8A7P8j/wDu/yf/AAgAUf8AHQCW/wA1AOj/AOP/Mf8AAgBM/wD7/2v/AAoAof8AIwDM/wCKAJIAZAYAa/8A/P9W/wD6/z3/APr/PP8AAwBM/wAaAJn/ADIA9P8A+f9G/wD9/0n/AAcAX/8AFQCP/wAaAKr/ACoAyf8ApQC3AGQLAHv/AA0Ab/8ADwBg/wASAH//ACwAqf8ARwATAADz/03/ABIAT/8A/f9W/wAPAIL/ABYAmP8AHACv/wA6AL//AN0A4wBkGgB6/wAYAIL/ACQAmf8AMgDQ/wBWADgAAPf/S/8ABgBV/wAGAFv/AAoAb/8AFQB1/wAiAKL/ADgAu/8APQDU/wAWASUBZCwAuv8AOgDI/wBLAAEAAHMAjQBkCABh/wACAGf/AAsAbf8AGwCK/wAfAHf/ACoAof8APgC//wA5AM7/AFIABQAAZwFvAWRFAOf/AFwAJAAAewC0AGQQAJP/ACQAnP8ACgCi/wAnAK3/ACUAsP8AIwCq/wA+AMn/AEoA4P8AYAARAABeADEAALcBzwFkcwBWAAB1ANsAZCUAv/8AOADJ/wArAM3/ADYA1/8AQADf/wAxAOj/AEgA7f8AXQALAABfAEkAAHsAeQAAkQCnAGRSAXUCZJwAMwFkMQAsAABIADMAAEgARQAAVABbAGRTADEAAFcAPwAAbgBaAAB1AH0AZIAAuQBkegDbAGSaAAoBZLwAYwFknQFjA2Q=","HJBB":"kgBBAAAQAEn/ABUAVf8AFwBa/wADAD7/APr/Lf8AAgA4/wAGADz/AAQAP/8ADwBU/wASAHH/AB0Amf8AXwARAAAlAIH/AJAAUQAADgBg/wAaAG3/AAsAVv8ACgBL/wAHAD3/AAsARf8ACQBJ/wAQAFr/ABwAff8AKACn/wBiABsAACsAjf8ANwCm/wCSAGUAACIAh/8ACgBp/wD9/1T/AAQAT/8ACQBJ/wD8/0b/AAsAXv8AEQB8/wAiAKn/AGkAJgAAMwCW/wBcAMb/AGcA4f8AoQCQAAAiAIn/ABsAef8AGgBu/wAXAGL/AAoAUP8AEgBl/wAcAIf/AEQAx/8AdAA3AAAUAHT/ACoAlv8AXQDP/wBjAOD/ALEArAAAHACK/wATAHn/ABwAdv8ABABc/wAJAGD/ABcAiP8AQQDN/wBmACYAABUAav8AHgCB/wAwAKL/AGIA1v8AgwD//wC4AMAAZDYAof8AKgCO/wATAHX/ABEAdP8AEgCE/wA+AM//AHAAMAAAJwB9/wAoAH//ACsAlP8AVwDD/wBlAN7/AHoA+/8AxgDiAGRMALL/AEEApf8AKgCV/wA/ALf/AEkA3v8AggBLAAAvAIX/ACcAhP8ALwCO/wBVALj/AFsAzf8AZgDj/wBqAO//ANMACgFkOgCv/wBDALf/AEwA0P8AXwAGAACXAHkAACcAg/8ALACM/wAqAJH/AEYApv8ANQCp/wBeANX/AGwA7P8AegAFAADuAEkBZGkA7v8AYAD+/wB6ADoAALYAxABkMQCW/wA0AJ7/ADIAo/8AUwC//wA2AKv/AFoA1P8AbgDw/wBxAP//AJgANAAACQGOAWRsABwAAIYAVgAAxADqAGRUAMv/AFYA0f8AWQDa/wBgAOL/AF0A5f8AVgDf/wBoAPv/AHIAEQAAkABEAAClAGkAACwB4wFkmACYAD/SAAoBZGAA8/8AYwD7/wBjAAEAAGoACgAAaAAQAAByABwAAHQAIwAAfwA+AACiAHkAAK4ApgAAxgDSAGRYAXACZPMAVQFkkgBdAACZAGgAAKEAdAAArgCGAACNAGQAAJYAeAAAogCRAACvAK8AHssA6wBk2AAOAWTlADIBZAoBfwFkjQFAA2Q=","COBTN":"AQD2/wA//63+AEb/uv4ATf/F/gA//6P+ADP/i/4AMf+V/gBD/6P+AEH/rP4AUv+//gBu/9/+AIP/Ff8ArP+b/wBl//X+AA8ADQAAU//I/gBl/9/+AGD/xf4ARv+u/gBF/6D+AEr/rP4AVf+5/gBf/8f+AHj/7f4Ahv8h/wC4/6j/AHD/BP8Alv8p/wAeACcAZHn///4Abv/c/gBU/7v+AF3/uf4ARf+r/gBN/7L+AF//yf4AbP/m/gCV/yn/ALn/tP8Ag/8X/wCR/0j/AKz/a/8APwBOAGR8/wf/AGv/7/4Aaf/j/gBk/9b+AGH/yP4AaP/Z/gCD///+AJn/Tf8A+//L/wBf/+f+AIv/F/8Alf9Q/wCr/27/AF0AcwBkjP8M/wCE//j+AHX/8P4Aaf/X/gBp/9T+AIf/A/8Apf9W/wD//7L/AGH/3P4AhP///gB//xv/AJb/W/8A6/+M/wBfAIoAZIn/IP8Aef8J/wB3//b+AHf/7/4AgP///gCj/1n/APv/7P8Aev/5/gB+//r+AIr/Ev8AoP9M/wCo/2n/APb/iv8AiQC1AGSN/zX/AJH/Mf8Akf8Z/wCU/zX/AOv/bf8AEwAQAABy///+AJT/CP8Aff8H/wCT/z7/AKH/V/8AqP9u/wAOAIn/ANAA6QBkov9B/wCf/z//AKz/Xf8AAACZ/wAeADYAZHn/Bv8Aiv8S/wCK/xb/AJD/MP8Aof86/wCy/2z/AAwAjf8AEgCn/wAaATMBZPz/gv8ACgCZ/wAcAMn/ADkAdQBkjf8Z/wCG/xz/AJD/I/8Ap/9L/wCr/zj/APb/Z/8AEQCK/wAMAJj/ACwA3f8AegGHAWQYAKn/ADIA5f8APwCZAGSX/0n/AK//Vv8AkP9S/wDY/2z/ALP/cP8Asv9s/wANAJD/ACAAsf8APQDw/wA5ACgAAPcB+gFkTgA2AAB8ANYAZLT/gv8ABgCO/wDx/4//AAYAov8AEQCs/wAAALL/ABsAuf8ANwDg/wA0ADwAZFcAXwBkcACQAGRyAt8CZOoAPAFk+/8JAGQXAB0AZBQAKQBkIgBBAGQnACUAACYAPABkQABaAGREAHUAZFIArQBkWQDJAGTQAA8BZDQBewFk/AL5A2Q=","COSB":"OgAIAADD/+j+AMn/9P4A0f///gDF/+D+ALz/y/4AvP/W/gDO/+D+AMz/6/4A2v/6/gD4/xj/AAgATP8AJADQ/wDe/yj/AEgAGQAA0v8A/wDj/xT/AN///P4Azf/q/gDP/93+ANX/6P4A3//2/gDl/wD/AAEAJP8ACwBY/wAtANv/AOf/Nv8ACwBU/wBYAC4AAPT/Mf8A6v8R/wDV//b+AOL/8/4Az//p/gDT//H+AOT/A/8A8f8g/wAXAF3/AC4A6P8A/P9H/wAGAHb/ABsAlf8AdgBgAAD6/zn/AOn/Jf8A7P8a/wDs/w7/AOn/BP8A7/8S/wAJADb/ABkAgv8AOwD+/wDa/x3/AAMARf8ACgB+/wAbAJn/AIwAjQBkCQA8/wAFACv/APz/Jv8A7v8R/wDx/w3/AAsAOf8AJACK/wA+AOL/AN//E/8AAgAu/wD6/03/AAsAif8AJAC4/wCRAKYAZAgAUf8A/v8+/wD+/y7/AAAAJv8ABgA3/wAiAI7/AD0A9/8A+v8r/wD+/yv/AAcAQv8AFwB6/wAcAJb/ACsAtf8AtQDPAGQPAGj/ABIAZf8AFABL/wAWAGv/ADMAoP8AUQAXAADz/zP/ABMANv8A//86/wARAG//ABkAhv8AHgCc/wA/ALH/APcA/ABkIABx/wAdAG//ACsAj/8APQDN/wBgAGMAZPn/O/8ACgBD/wAJAEj/AA4AY/8AGgBp/wAnAJn/AD0Atv8AQwDQ/wA1AUMBZDMAsf8AQgDJ/wBVAPv/AHkAoABkDABJ/wAFAE3/AA4AU/8AIAB4/wAkAGX/AC8Akv8AQwCy/wA/AMH/AFkAAQAAhwGPAWRNAN7/AGUAFAAAeQDAAGQTAHv/ACYAhP8ADACH/wAqAJv/ACoAn/8AKACc/wBDALv/AFIA2/8AagAWAABnACwAAN0B7gFkfQBPAAB8AO8AZCoAsf8APQC5/wAvAL3/AD0Azv8ARwDX/wA5AOH/AFAA5v8AaAAJAABpAF4AAIQAfgAAmQCvAGRcAaYCZKMAQwFkOAAzAABPADMAAFAAUAA7XQBnAGRcADUAAGEAXwAAeAB7AGR9AJYAZIkAzwBkeADtAGShACABZMQAegFkpAGfA2Q=","COBB":"mgBOAAATADr/ABgARv8AHABP/wAGADH/AP3/Hv8ABgAs/wALADT/AAsAQP8AFQBO/wAYAGj/ACcAnP8AbAAfAAAnAHT/AJgAXQAADwBO/wAdAGD/AA4AR/8ADQA7/wAKAC//AA8AOv8ADwBI/wAWAFL/ACAAcv8AMACn/wBvACcAAC4Agf8AOQCY/wCbAIIAACUAev8ADQBa/wD//0T/AAcAQf8ADQA9/wABAEP/ABAAVf8AFQBx/wArAKr/AHcANQAAOACO/wBfAL3/AGsA2P8AqwCkAAAnAIH/AB8AcP8AHwBn/wAeAF3/ABIAVP8AGgBj/wAjAIP/AFAA0P8AhABJAAAYAGn/AC0Aiv8AYADF/wBpANz/ALsAwABkIQCB/wAYAHL/ACMAcv8ADABg/wAQAF3/AB8Ahv8ATgDX/wB2ADoAABgAX/8AIAB0/wAzAJX/AGgA0f8AiQD8/wDDANkAZDsAmv8AMACK/wAbAHv/ABoAdP8AHACG/wBNANz/AIEAWQAAKwB0/wArAHT/AC4Aif8AXQDA/wBrANz/AIAA9/8A0gD/AGRUALP/AEoAsP8AMgCX/wBIALn/AFcA7f8AkgB8AAA1AID/ACwAfP8AMwCF/wBdALj/AGIAzf8AbgDi/wByAPL/AOAAKAFkRAC6/wBMALv/AFkA3P8AcQAdAACmAKgAZC8Ah/8AMgCN/wAwAJL/AE8Arv8APgCx/wBnAN//AHUA+P8AhAATAAD4AGkBZHQA+/8AbwATAACJAE0AAMEA4QBkOACU/wA7AJn/ADgAnv8AXADB/wA+AKv/AGUA2P8AdwD1/wB6AAYAAKMAQwAADwGpAWR5ACgAAJMAfwAAzQD7AGRbAMf/AFwAy/8AXwDU/wBoAOL/AGYA6P8AYQDl/wBxAAAAAH8AHwAAnwBcAACyAHcAADEB+QFkpACkAArbACEBZGsA+v8AbQD//wBuAAYAAHYAFQAAdgAcAACAACoAAIMANAAAkABSAACwAKEAALoAvQBk0QDmAGRcAYgCZPkAZQFknwBsAACmAHQAAK8AgQAAvQCkAACcAIcAAKcAnQAAsgC2AGS+ANIAZNYACQFk4QAmAWTuAEoBZA8BkwFkjgFWA2Q=","BTNSB":"PQAWAAC5/+z+AL7/9/4Axf///gC6/+H+ALL/zv4As//X/gDD/+b+AMX/+f4A0/8a/wD6/zn/AAsAbv8ALQDy/wDT/y7/AE0AKgAAyP8H/wDX/xn/ANP/Av8Awv/y/gDE/+P+AMr/8v4A1/8I/wDe/yT/AAMASf8ADwB9/wA3AP3/ANv/Ov8ACgBe/wBeAEkAAOn/Nf8A3f8X/wDM//3+ANb/+f4Axf/y/gDN/wH/AN7/Jv8A9v9D/wAcAIL/ADkACgAA9v9J/wAEAHv/ABoAm/8AfgCCAGTy/zv/ANv/Kf8A3f8c/wDg/xX/AN7/E/8A8P8z/wANAFr/AB4AqP8ARwAZAADO/x//AAEATP8ACACE/wAYAJz/AJwAqgBkBgBD/wABAC//APj/L/8A5/8h/wDz/zD/AA8AXv8AKgC0/wBMAAsAANL/F/8A//85/wD1/1X/AAkAjv8AJAC+/wCCAMQAZAUAWf8A/P9J/wD9/z//AAAASv8ACABb/wApALv/AEgAOwAA8/8u/wD7/zP/AAUASf8AFQB+/wAaAJv/ACsAvf8A2gDwAGQOAHT/ABQAev8AGAB1/wAdAJn/AD4A1v8AXgBjAGTs/zr/ABMAQ/8A/f9F/wAQAHf/ABkAj/8AHgCn/wBAAL//ABwBKgFkJACO/wAlAJ//ADUAw/8ASQD3/wBsAIcAZPj/Sf8ACwBX/wAKAFv/AA8Ac/8AHAB7/wApAKz/AEIAzP8ASwDt/wBfAXMBZD4A4/8ATgD3/wBiADAAAH0AugBkDQBq/wAHAHD/ABIAdv8AIwCb/wAnAIn/ADQAuP8ASwDc/wBIAO//AGUAMgAAsAG6AWRZAAkAAHQAVQAAhADXAGQWAJz/ACsAqv8AEACp/wAxAL7/ADAAw/8ALADA/wBNAOn/AF4ACwAAdwBDAABzAHYAZBECLAJkjQCNADmPAAcBZDAA0/8ARQDg/wA2AOL/AEQA9P8AUAAAAABCAAwAAF0AGwAAdgBGAAB1AI8AZIkArABkogDVAGR8Ad4CZLcAWAFkQwBSAGRcAGQAZF0AcABkaQCJAGRqAG8AZGsAgQBkfgChAGSBALsAZI8A6wBkgQADAWS1ADkBZNkAkQFkwQGhA2Q=","BTNBB":"pABiAAAYAD7/AB0ASP8AIABO/wAKADH/AAEAIf8ACgAt/wARADv/ABQAUf8AIwBt/wAoAIn/ADgAwP8AfwBJAAAtAHn/AKIAfwAAFQBU/wAiAGP/ABMATP8AEwBD/wAQADX/ABcARv8AGgBc/wAlAHT/ADMAmP8ARADP/wCCAFIAADMAhP8AQACg/wCkAJUAACoAfP8AEgBe/wAFAEr/AAwARf8AFQBI/wALAFb/AB8Adv8AJwCU/wA+ANH/AIsAYAAAPACP/wBmAMT/AHEA3/8AtQC4AGQrAIL/ACQAdP8AJABp/wAlAGX/ABwAZf8AKACD/wA2AKf/AGYA+/8AmQB+AAAcAGr/ADQAkP8AZwDN/wBuAOH/AMcA3wBkJgCG/wAdAHX/ACoAfP8AFgBy/wAfAH//ADEAq/8AZQAFAACLAHQAAB0AZP8AJwB9/wA5AJ//AG4A2f8AkAAFAADQAPwAZEIApP8AOQCY/wAlAI//ACkAmf8ALQCs/wBkAA8AAJQAiwAAMAB4/wAxAHz/ADUAkP8AYwDG/wBxAOP/AIgABAAA3wAlAWReAMX/AFgAzP8ARQDB/wBgAOz/AHMAKgAApgCyAGQ8AIn/ADQAif8APACS/wBlAMT/AGsA2v8AdwD0/wB8AAMAAPAAVgFkVQDf/wBiAO//AHMAFgAAjQBaAAC4ANMAZDkAmf8APgCj/wA7AKf/AFoAwv8ASQDE/wB0APf/AIMAFQAAlgA4AAAIAZYBZIsAMgAAhwBHAACiAJQAAM8AAwFkRwC0/wBLAL3/AEcAwP8AbADk/wBPAM7/AHYA//8AigAgAACQADkAALgAeQAAHgHRAWSPAFoAAKoAqgBi2AAYAWRtAOz/AHAA8/8AcwD8/wB8AAkAAHoADwAAdAANAACJADMAAJgAWAAAtgCYAADHALUAAD0BIgJkuQDJAGTjADsBZH4AIQAAgQApAACCAC8AAIsAPwAAjABJAACYAF0AAJ4AcAAAqwCcAADIANIAZNAA6ABk5QAKAWRlAaoCZP8AewFksgCdAAC5AKgAAMIAtgAA0QDOAACxALMAZLkAyABkxQDkAGTPAP0AZOMAKwFk7ABCAWT2AGMBZBYBqAFkjgFCA2Q=","SBBB":"xQC5AAAzALD/ADgAuf8APgDB/wAkAKj/ABkAmf8AJwCw/wAyAML/ADcA2f8ASwDv/wBaAAoAAG0AMwAArQCrAABJAOL/AMQAyABkLgDC/wBAANL/AC4Avv8ALwC3/wAvALj/ADgAy/8APwDj/wBNAPb/AGcAGAAAewBBAACxALIAZFEA6/8AXgACAADHANsAZEgA5v8AKwDM/wAbALv/ACkAxP8ANwDO/wArAN7/AEYA9/8AWAAVAAB0AFcAALoAvgBkXAD3/wCKACIAAJUANwAA2AD4AGRMAO7/AEQA4v8ARwDl/wBLAOn/AEMA7/8AVAAEAABsACYAAKAAZwAAxgDPAGQ3ANf/AFMA9/8AigApAACTADsAAOkAFQFkRQDx/wA9AO7/AFEA+/8AOgD4/wBKAAAAAGcAJwAAnwBuAAC3AMYAZDkA0f8ARADn/wBZAAMAAJQANQAAtABXAADxACwBZGkAFQAAYwAUAABOABMAAFgAFwAAZQA+AACeAIUAAL8A2ABkUwDu/wBUAPL/AFcAAwAAjAAwAACZAEcAALAAYAAA/gBUAWSOAEEAAIgASQAAeQBAAACcAGMAAKkAngAAywDzAGRiAAMAAFkAAgAAYgALAACQADUAAJYARgAAowBcAACqAHEAAAoBgAFkggBZAACXAGgAAKwAgwAAvwDCAGTZAAcBZGAAFQAAZgAdAABjACEAAIgAOgAAdAA8AACiAGYAALIAgQAAwgCyAAAbAb4BZL0ArAAAuwC4AADPAOYAZOoAKwFkcQApAAB2ADEAAHIANAAAnABTAAB9AEEAAKgAaQAAvQCRAADCALUAAOQA5AArLAH0AWTBAMIAZNYA8QBk8gA/AWSiAFoAAKUAYAAAqABoAACzAHMAALIAeQAArQB+AADBAKwAAM0AyAAA5ADvAGTxAP8AZEUBRwJk4QAHAWT5AF0BZLQAhAAAuACLAAC5AJ4AAMIAqQAAwgC1AADNAMYAANAA1gBk2QDvAGTwABUBZPUAHwFkBgE4AWRfAaECZA0BkQFk2wDmAGTiAO8AZOoA+gBk9gALAWTZAPUAZOAABgFk5wAcAWTtACwBZPsATAFkAgFfAWQIAXsBZB8BtgFkdgH3AmQ="}},{"n":5,"depth":40,"bba":1,"open":2.35,"icm":true,"rows":{"HJCO":"3v/m/wCA/5n/AIH/nP8Agv+a/wB3/5X/AHD/j/8Adv+U/wB4/5n/AHb/m/8AfP+h/wB7/6b/AHv/tv8Asv/F/wCM/6v/ANn/5v8Afv+g/wCD/6D/AHz/nP8Aev+X/wB4/5b/AHv/m/8Aef+d/wB8/6L/AIL/qP8Agv+6/wCy/8f/AI//rv8Al/+1/wDY/+r/AIf/p/8Ae/+i/wBy/5v/AHf/m/8Aef+b/wBx/5z/AHj/o/8Aev+n/wB+/7r/ALb/y/8Ak/+t/wCw/7r/ALf/wv8A4//q/wCI/6j/AIP/ov8Ag/+g/wCB/5//AHj/m/8AfP+h/wCB/6f/AJT/v/8Avf/M/wCC/6f/AI//sP8Asf+//wC0/8P/APf/+f8Hhf+s/wCA/6j/AIb/qf8Adv+j/wB4/6L/AH//q/8AlP/D/wC1/8f/AIH/o/8Ah/+q/wCS/7L/ALT/vf8AzP/O/wABAAIAX5f/s/8Aj/+v/wB//6j/AH3/p/8Aev+p/wCQ/8L/ALz/y/8Ajv+q/wCO/6v/AJD/sf8Arv+6/wC6/8X/AMj/zf8AEQARAFqq/7r/AKH/uP8Aj/+y/wCa/7f/AJf/xf8Ayf/R/wCV/6//AI//rv8Ak/+x/wCu/7n/ALT/wP8AvP/F/wC//8z/ABkAJQBknf+8/wCi/73/AKX/v/8AqP/Y/wDc/+T/AI//sP8Akv+y/wCQ/7P/AKP/tf8Amv+5/wC1/8P/AL//zf8Ay//d/wAzAEUAZLv/zP8Asf/K/wC4//v/AP7///8Flv+0/wCZ/7X/AJb/tv8Arf+7/wCa/7n/ALL/w/8AwP/O/wDC/9f/AN7/AQBWUgBzAGS7/93/AMT/AAAPEgATAFit/7//AK7/wf8Ar//D/wCz/8L/ALP/xv8Arf/D/wC5/8//AMH/5f8A1f///wXm/wQAY3kAqQBk2P8JAGQlADMAZKr/3v8Aq//j/wCq/+b/AK//6f8Arv/v/wC1//j/ALb/+v8Avf8DAGHa/wsAZOn/DgBkAwAaAGQXAR0BZE8AhgBk2f/k/wDe/+j/AOX/+P8A8P/5/wDR/+X/ANr/6v8A5v/2/wD1////DREAEQAbJQApAGI4AEcAZGUApABkyAEuAmQ=","HJBTN":"3f/n/wAk/7H/ACj/s/8AKv+x/wAZ/6z/AA7/qf8AF/+v/wAd/7T/ABv/tf8AhP+6/wCE/7v/ADf/xv8Auf/M/wBA/7n/ANj/7P8AJ/+y/wAx/7H/ACX/sf8AH/+v/wAc/7D/ACH/tv8AgP+3/wCF/7v/AIv/vv8AQP/J/wC9/87/AEb/vP8AVP/C/wDW//L/ADz/tf8AKP+w/wAa/6//AB7/s/8AH/+2/wAX/7X/AID/u/8Agv+9/wA9/8j/AMP/0v8ATf+7/wCw/8j/AMT/zf8A4f/0/wA+/7T/ADT/sv8AMv+2/wCL/7j/AID/tP8Ahf+5/wCK/7z/AKX/zP8Ayv/T/wAz/7T/AEr/vP8As//M/wDC/8z/AAEAAQBJPf+3/wA0/7f/ADn/vv8Afv+5/wB//7r/AIb/v/8Aov/P/wC//83/ADD/tP8APP+3/wBN/7//AMD/yv8A2//X/wALAAoAQVH/wf8ARf/B/wAx/77/AIT/vv8Ag/+9/wBS/87/AMj/0f8AQv+9/wBC/73/AEn/v/8Atf/I/wDG/9H/ANX/1/8AHAAdAGO0/8z/AKr/y/8AmP/K/wCj/8z/AKX/0/8A1//R/wBJ/8P/AEb/wf8ASf/D/wC5/8n/AMD/z/8AyP/U/wDM/9n/ACQAMgBkp//O/wCs/9P/AK7/1P8Atv/b/wDo/9z/AET/w/8ASf/E/wBH/8T/AK3/xv8AVv/H/wDB/9L/AMz/2v8A1//i/wA6AFUAZMX/3/8Auv/c/wDG//z/AAkAAwAATf/I/wCe/8n/AE7/yP8Atv/N/wCh/8r/AL3/0/8Ay//c/wDN/+H/AOb/BQBjWQCGAGTC/+H/ANT/AAAXHgAeADa2/8//ALj/0P8Auv/R/wC9/9D/AL3/0/8Atv/R/wDC/9n/AMv/4P8A2/8AACbt/wUAZJ0AuABk4f8JAGQzAD8AZL7/2v8Av//b/wC+/9z/AMH/2/8Awf/e/wDG//D/AMf/+v8Az/8EAGPi/w0AZPD/EABkDgAcAGQGAR8BZFQAkABk1//f/wDb/+f/AOj//f8A+f/+/wPU/93/ANn/6f8A5f/+/wEEAAMANh0AGgABMQA2AGI/AFUAZGcArQBkgwEpAmQ=","HJSB":"BgDz/wB3/6v/AHr/r/8Aff+v/wBt/6n/AGX/oP8AbP+o/wBw/7T/AG//tf8Adv+6/wCP/7n/AJz/xP8A0//L/wCV/73/AAEA/v8Bd/+z/wCA/7X/AHX/sf8Acv+r/wBw/7D/AHT/t/8Ac/+4/wB3/7r/AJr/vP8Aov/H/wDV/83/AKf/wP8Auf/E/wD//wEAXYf/uv8Adv+3/wBr/67/AG//sv8Acv+3/wBp/7X/AHP/uf8Akf+6/wCe/8b/ANr/0v8As//B/wDP/8z/ANf/0v8ABwAEAAGV/7z/AIH/tv8Agf+3/wB+/7n/AHT/t/8Akf+5/wCa/7v/ALr/zP8A4v/W/wB//7r/AK3/w/8Az//Q/wDW/9T/ABYAFQAOk/++/wCA/73/AIX/wP8Ac/+6/wBz/7z/AJj/v/8Auf/Q/wDY/9P/AH7/tf8Akf+7/wCv/8P/ANT/z/8A8f/d/wAdAB4AXrL/x/8Aqf/E/wB9/77/AJX/vf8Ak/+8/wC1/83/AOD/1/8Ao/++/wCk/7//AKz/xP8AzP/P/wDa/9n/AOr/3v8AKwAzAGTH/9T/AL7/z/8Aqf/I/wC3/8n/ALz/0f8A7//j/wCv/8T/AKr/w/8Arv/F/wDN/9H/ANP/2f8A3P/b/wDg/+H/ADQARwBkuv/T/wC//9P/AMP/0f8AzP/d/wAEAPT/AKj/w/8ArP/F/wCp/8b/AL//y/8As//P/wDU/9n/AOD/4P8A7P/6/wA/AGoAZNn/4f8Az//a/wDe/+//AB0ADQAArv/I/wCw/8r/AK3/yv8Ayv/R/wCz/87/AND/2P8A3//i/wDi/+3/AP7/BwBkXQCTAGTY/+P/AOz/+v8AMAAwABzK/8//AMz/0f8Azf/T/wDS/9P/ANH/1/8Ayv/T/wDX/93/AOH/5/8A9v8AACwFAAcAZIYAxABk//8IAGQ6AFQAZNL/2v8A1P/c/wDU/97/ANf/4P8A1//l/wDc/+r/AN7/7f8A5v8AAEj//woAZAwADwBkJQAgAALHABYBZF0AlwBk/f/r/wABAPf/AAcA/P8AEAD0/wD4/+//AAAA/P8BCgADAAIWAAQAADAAHgAAQgBCACNFAGQAZGwAtABkYgEWAmQ=","HJBB":"PwAsAADY/73/ANv/vP8A3P+4/wDN/8X/AMX/vv8AzP/G/wDP/8n/AM3/y/8A0//B/wDS/9H/ANn/3v8ADAAKAADo/8z/ADoALwAA1f+8/wDd/73/ANP/uv8A0f+9/wDP/8j/ANL/wf8A0P/H/wDT/8D/ANn/1v8A4P/m/wANAA0ABuz/0P8A9f/x/wA3ADMAAOP/x/8A0v+//wDH/7b/AMz/t/8A0P/C/wDG/8f/AM//vv8A0P/U/wDb/+b/ABIAEQAA8v/R/wAQAOf/ABgA8/8APwAzAADj/8r/ANz/wP8A3P+9/wDa/7v/AM//vf8A0//M/wDX/9X/APL/8P8AGgAQAADb/8b/AOz/1v8AEQD8/wAVAAAAAEwARAAA3v/N/wDY/8f/AN//0P8AzP+9/wDN/8//ANX/2f8A8f/1/wAPAA4ADdr/v/8A4P/K/wDt/+z/ABIA7P8ALQADAABSAE8AC/H/7P8A6P/f/wDW/9X/ANL/1f8Az//V/wDt//P/ABcAEwAA6P/J/wDo/8r/AOr/3P8ACwD3/wAWAP3/ACUAAQAAXgBjAGMDAPr/APj/9f8A5P/q/wDv/+//APP/9/8AJgAaAADv/9n/AOn/2f8A7v/e/wAKAOf/AA8AAAAAFwACAAAbAA8AAGgAdgBk9P/6/wD3//z/APr/+/8AAwADABI4ACQAAOj/3P8A6//m/wDp/+j/AP3/8f8A8v/1/wAPAAQAABoACAAAJQAHAAB7AJgAZBEADgAABgAGADoVABMAAVMAPQAA7f/t/wDv//D/AO3/8f8ABAD5/wDw//X/AAkABQAAGAANAAAaABgABjYAEQAAkQC9AGQOAA8AVCIAHgAAZABiAAEEAPr/AAYA/P8ABwD//wALAP7/AAoABAAAAgAAAAEPAAwAABgAFgAALAAhAAA7ACgAALAA6wBkNAA0ACV0AIgAZAwACAAADQALAAANAAwAAxAADAAAEAARAGIUABMAABYAFQAFHQAdACw1ACwAAEIAOAAAWABPAADVADIBZJEAwgBkNAAkAAA4ACcAAD0AKwAARgArAAAtACUAADUAJwAAPwAuAABMADYAAGQAUAAAcwBzADaDAJgAZKIA2gBkDAHxAWQ=","COBTN":"4v/v/wAL/7//ABD/vv8AFv/F/wAD/8D/APn+vv8AAv/C/wAH/8T/AAf/xv8AEv/J/wCK/8//AI3/z/8Avf/O/wAo/8L/AN3/7/8ADv+6/wAd/8H/AA//wP8AC//D/wAG/8L/AAv/xf8ADP/H/wAU/8n/AIz/z/8Akv/R/wC//9D/AC//wv8APf/E/wDb//D/ACj/wf8AE/+8/wAF/7z/AAn/wv8ACf/D/wAC/8P/ABD/xP8Ah//K/wCP/87/AMX/0f8AOv/J/wC2/9D/AL3/0v8A+f8AAD0u/8b/ACT/xv8AIv/H/wAd/8n/ABH/yv8AGv/I/wCO/9H/AKX/1P8Az//c/wAe/8L/ADb/yP8At//O/wC+/9f/AAwADABULf/J/wAk/8f/ACf/yv8AE//H/wAV/8f/AIz/0f8ApP/Q/wDH/9H/AB3/xP8AKf/F/wA5/8f/AL3/1v8A0//n/wAWABgAZEP/0f8ANv/P/wCI/8r/AIn/yf8Aif/R/wCj/87/AM//1v8AL//J/wAv/8j/ADX/yP8At//V/wDA/97/AM7/6f8AJQAlAEqu/9j/AKX/1/8Alv/Q/wCj/9n/AKr/zv8A2v/g/wA1/8z/ADH/yf8ANP/J/wC0/9f/ALj/2v8AwP/j/wDE/+z/ADQANABXof/V/wCm/9b/AK3/0/8Auv/Z/wDx/wAABTz/zP8Amv/M/wCZ/8r/AKn/0/8AoP/R/wC6/+P/AMT/7f8A0P/6/wA2AF8AZMP/6f8Avf/i/wDO//v/ABMAEwAmm//N/wCc/83/AJr/y/8Asf/Y/wCf/9L/ALf/3v8Axf/p/wDJ//T/AO//AgBkUgCLAGTH//T/ANb/AAAyJwAnAFCx/9z/ALH/3P8As//b/wC6/9//ALj/3/8AtP/c/wDB/+j/AMr//f8B6f8HAGT6/woAZLMA0ABk6f8TAGQoAE0AZLj/3/8Auf/h/wC5/+H/AMD/6v8Awf/u/wDH//v/AMn///8J1v8CAGP2/wwAZAEADQBkGAAlAGTKAGQBZE0ArwBk4f/x/wDx//b/APr/+f8ABQAFABbj//j/APL/AQBcAgAEAGMNAAwAMicAJwA3NgA7AGQ7AGcAZFsAzQBkhQFVAmQ=","COSB":"AwD7/wBn/6T/AGz/qf8Acf+t/wBh/6b/AFn/pP8AYP+n/wBj/6r/AGP/rv8Aa/+v/wCj/7r/AKz/xP8A1//U/wB9/7P/AAAA/v8Bav+p/wB1/6//AGn/qv8AaP+p/wBk/6f/AGf/qv8AZ/+u/wBs/6//AKr/u/8As//J/wDY/9X/AK7/uP8Avf+//wAEAAUAYn7/t/8AbP+w/wBi/6v/AGX/q/8AZ/+r/wBf/63/AGr/sP8Aof+8/wCv/8r/AN7/3P8Au/++/wDU/9H/ANz/1/8AFAAUADmB/7r/AHv/uP8Aef+2/wB2/7T/AGv/s/8AoP+1/wCs/8L/AMH/2P8A6P/n/wB0/7X/ALH/uv8A1P/T/wDb/9r/ACIAIwBjf/+9/wB4/7r/AHz/uv8Aav+3/wBs/7X/AKn/xP8AwP/a/wDe/9//AHP/s/8AfP+4/wC5/8L/ANr/2v8A9P/o/wApADAAZMD/yv8Atv/E/wCj/8D/AKP/u/8Apf/D/wC9/9r/AOf/6/8Agv+5/wCO/7j/ALT/wf8A0//X/wDd/97/AO7/6P8ANQA8AGTL/9j/AMP/1/8Atf/K/wC//9n/AMP/2/8A+/8AACG5/77/ALL/u/8AuP/B/wDR/9b/ANX/2/8A3//h/wDi/+X/AEIATQBkvf/X/wDD/9b/AMr/3/8A1P/k/wAOAAsAALT/wv8Atv/E/wC1/8X/AMb/0/8Avf/S/wDY/+H/AOT/6v8A7/8AAAlXAHkAZOL/8P8A2v/y/wDt/wAAAikAJwAAuf/H/wC6/8n/ALj/yv8Az//X/wC7/9H/ANX/3v8A5f/q/wDn//H/AAQACgBkaQCiAGTk//j/APf/AABUOQA7AGLP/9z/AND/3P8A0v/f/wDZ/+P/ANb/5v8A0f/l/wDg/+7/AOn/AAABAAANAGQRABEAWI8A3wBkBQAVAGRFAF4AZNX/4v8A1//k/wDX/+f/AN//7f8A3f/w/wDn//v/AOn//f8A8v8CAGQMABIAZBgAEgABLQAuAGLwAF0BZGQAsABkBAD3/wAIAPn/AA8A/P8AGwACAAADAAMASgsACgABFQALAAAiABQAADwAPAAgSQBOAGRUAHYAZHwAzQBk9QA6AmQ=","COBB":"RQAcAADa/4L/AN3/if8A4P+Q/wDQ/4D/AMn/c/8A0P95/wDS/3j/AND/cf8A2P98/wDb/5L/AOP/of8AGQANAADq/67/AEAAHQAA1/+T/wDh/57/ANb/jv8A1f+E/wDT/3j/ANX/e/8A0/90/wDY/3//AOH/l/8A6v+m/wAbAA4AAO//tf8A9//E/wBCADUAAOf/sP8A1f+f/wDL/4//AND/hv8A0/98/wDJ/3T/ANP/gf8A2P+Y/wDl/6n/ACEA//8A9/+9/wAVANT/AB4A5f8ATwBHAAHq/7f/AOT/q/8A4/+f/wDg/5L/ANX/fP8A2v+K/wDi/6L/AAAA//8BKwD7/wDe/6v/AO//vf8AFQDa/wAcAOr/AFwAWQAS5f+6/wDe/6z/AOT/o/8A0f+K/wDU/4j/AN//pP8A//8BADIhABgAAN//ov8A5f+w/wDz/8T/ABsA4f8ANQD4/wBhAGcAY/r/+P8A7/+1/wDc/53/ANr/mf8A2/+i/wD8/wIARyoAIAAB7f+r/wDt/6r/AO//uf8AEwDV/wAeAOb/AC8A9v8AawB3AGQKAAAAAP////8H7f+r/wD9//r/AAQABABFOAApAADz/6z/AOz/rP8A8f+v/wARAMr/ABYA2f8AHwDn/wAiAO3/AHUAiQBk+v8AAC0AAAAAMgcAAgAEFQARAAJLADgAAOz/pf8A7/+o/wDs/6z/AAQAtv8A+P/9/wAXANb/ACEA4/8ALADv/wCJAK4AZB4Azv8AGAAVAAEqACUAAWMAWAAB8/+v/wD0/7H/APL/tP8ADQDE/wD3//r/ABMACAAAIgDh/wAkAOn/AEMA+f8AngDTAGQhABoAATQAMAAEcABzAGQOAMv/AA8AzP8AEADR/wAXANj/ABUA2/8AEAALAAAdABIAACUAGgAAPQAAAABNAAwAALoAAwFkQgBFAGN8AI8AZBcADwAAGAAQAAAYABMAAB4AGQAAHgAbAAElACAAACYAIAABLwAnAAFKAD4AAFMASQABZgBfAAHcAFkBZJYA0gBkQQAVAABGABgAAEwAIAAAWAApAAA/ACQAAEgALAAAUgA1AABdAEMAAHQAbwAWfwCKAGSKAKcAZKcA7ABkDAEaAmQ=","BTNSB":"AwABAACH/37/AIr/hP8Ajf+H/wB+/3r/AHb/bP8Aff93/wCA/3j/AH//f/8AhP+R/wCI/5n/AJX/n/8A6f/u/wCZ/57/AAUACgBjiP+O/wCS/5P/AIb/if8AhP9+/wCB/3r/AIT/fv8Ag/+F/wCG/5f/AJD/oP8Anv+n/wDp//X/AJ7/pP8Au/+1/wAKABQAZJn/ov8AiP+S/wB8/4T/AIH/hv8Ag/+A/wB6/4X/AIL/mv8Aif+i/wCb/6r/AO3/+/8AtP+p/wDW/8L/AN//0/8AGgAgAGSb/6T/AJP/lv8Akv+S/wCP/4f/AIX/h/8Aiv+e/wCU/6f/AM7/tv8A+v8AACuO/5j/AK3/q/8A1//G/wDd/9T/ACoALwBklv+h/wCQ/5v/AJT/kf8Agv+N/wCE/5v/AJL/qP8Azv+3/wDt//z/AI3/jf8Alv+c/wC2/67/ANz/yP8A8f/b/wAyADYAZL7/qf8Atf+a/wCO/5b/AI3/pP8Aj/+i/wDO/7T/APH/AABYm/+Y/wCc/5v/ALH/qP8A1v/A/wDf/8//AOn/2/8AOwBQAGTS/63/AMv/rv8Auf+2/wDJ/7j/ANn/uP8AAwAOAGSg/5j/AJz/mv8AtP+e/wDV/7T/ANr/wP8A3//K/wDh/9P/AEUAagBkx/+x/wDN/7//ANb/vv8A7f/p/wASAB8AZK//n/8At/+l/wC1/6n/AMz/sf8Awv+4/wDd/8n/AOP/5P8A8/8DAGRYAJYAZOP//f8B5P/8/wD8/wAASCcAOQBkuv+2/wC+/7v/ALz/vv8A1f/J/wDB/8H/ANv/0f8A4//2/wDo/wAALQ0AEABkewDMAGTn/wEAWP//CwBkMQBOAGTU/8P/ANf/yP8A2f/M/wDf/9H/AN7/0v8A2v/M/wDi//L/AO//AQBiCQAQAGQXABcAILcAEAFkDQAdAGRAAHEAZOD/zP8A4//R/wDk/9X/AOf/6/8A5v/y/wDv//X/APj/+P8AAgACAE4aABAAACMAJABcNwA+AGP/AH8BZHEAyABkDAALAAERABEALhgAGAAQJAAbAAAMABAAZBUAEwAEHwAjAFcpADMAZDgAUgBkQwBqAGRTAIkAZIgA5ABkWQE1AmQ=","BTNBB":"SwA3AADd/7b/AOD/vP8A4/+//wDT/7H/AMv/pP8A0/+t/wDX/7D/ANf/tv8A3//R/wDi/9f/AO7/9/8AKgAkAADt/9H/AEoAQwAA2//E/wDm/8z/ANr/wP8A2f+1/wDX/7H/ANv/tv8A2/+8/wDg/9T/AOr/5f8A9v///wAtACgAAPP/4/8A/f/6/wBNAE4AV+z/3v8A2f/K/wDP/7v/ANX/u/8A2v+3/wDQ/7v/ANz/0/8A4f/k/wDy////AjMALAAA+f/u/wAaAPX/ACMABAAAWgBeAGTt/+j/AOf/zf8A6P/G/wDm/83/AN3/z/8A4v/c/wDr/+//AA8ADgAAPgAyAADh/8z/APP/8P8AGwD//wAhAAcAAGcAbgBk6f/q/wDj/9P/AOr/4P8A2P/L/wDb/9n/AOj/8v8ADwAPAC4zAC8AAOH/wf8A6f/e/wD3//j/ACAA+/8AOgAQAABuAHYAZP//AAAF9f/0/wDk/+r/AOP/6P8A5v/u/wAQAA0AADwANAAA8f/Z/wDy/+D/APX/8/8AGAD8/wAkAAEAADQACwAAegCRAGQSAAMAAAsACAAA+P8AABAKAAkAAxoADQAASABEAAD4/+n/APL/6P8A+P/y/wAXAOz/ABwAAgAAJQADAAAqAA4AAIUApgBkBQAKAGQMAAwAKxcADwAALwAUAABYAFgAGPP/8f8A9//6/wD1//z/AA0AAQAAAAAHAGQgABAAAC0ADgAAOAAZAACXAM4AZC0AHwAAKAAoABJBADMAAGwAegBk+v/7/wD+////A/v/AQBkFgADAAAAAAUAZB4ADgAALQAMAAAxABoAAFEANgAAqADxAGQvADAAYEkASAAkdQCOAGQWAAAAABkABQAAGwALAAAhAAUAACAAEAAAHAAQAAAqABMAADUAHwAATQA4AABbAEYAAMIAIQFkVgBcAGR/AKUAZCMADwAAJgATAAAmABgAAC0AFAAALgAbAAA4ABkAADwAHAAARwApAABfAEgAAGcAZgACeAB+AGLkAHQBZJgA5QBkUgBBAABXAEcAAF4ATQAAaQBVAABRAEgAAFkATQAAYQBdAABqAG0AY30AkwBkhQCmAGSOALwAZKkA/QBkCwEJAmQ=","SBBB":"ZABSAADz/+7/APj/7f8A+//1/wDn/+r/AN//4v8A6f/i/wDx/+3/APP/9v8AAAD9/wAHAAcAABkAGwBSTwBOABwFAAEAAGMAWAAA7//w/wD8//r/AO//7f8A7v/o/wDu/+X/APX/8/8A+P/5/wABAP7/ABEACgAAIwAfAABSAFAABQsABAAAFQALAABmAGYAKAMAAwAF7v/3/wDh/+r/AOv/7f8A9P/1/wDq//b/APz///8NBgAJAFseACAAVFkAVQABEwAHAAA1AA8AAD8AHgAAcwBzADIFAAUABP///v8BAQD8/wADAP//APz//P8BBgACAAAVAA4AAEAAJwAAYwBaAAD2//3/AAsACQAANwAVAAA9ACAAAIAAggBjAAAEAGL6/wAAMgcABgAC9f///yD9/wAATxEAEAABPwAtAABXAFgATPj/+f8A//8AADAQAAoAADwAFgAAVgAqAACGAIsAZBoADAAAFAAOAAADAAcAYwcABgA1EAAOAAM/AC8AAF4AYQBjCwADAAALAAMAAA4ACQAANgAMAABBABsAAFEAJwAAkwCcAGQ1AAwAADAAFAAAIQAWAAA7ACEAAEoANgAAaQBvAGQWAAcAAA4ACgAAFgAOAAA5AAQAAD0AEAAARgAZAABMACEAAJ0AtgBkLAAlAAA5ACMAAEkAKgAAXABJAAB1AIMAZBMADwAAFwARAAAVABMAADEADgAAIgAbAABEACAAAFEALAAAXwA4AACrANsAZFgANwAAVgA/AABqAF8AAIMAnABkHwARAAAhABIAAB8AFQAAPgAVAAAmABgAAEYAHwAAVwAtAABcADYAAHgAWgAAuQAKAWRbAFAAAG8AawAAiQCrAGRAABkAAEIAGwAARQAgAABNACAAAE0AJAAASgAjAABaADEAAGQAPgAAeABgAACDAHAAAM0ANwFkeQB7ADqRAMEAZFEAMAAAUwAzAABUADcAAFwAOwAAXAA/AABmAEMAAGkARgAAcQBcAACEAHgAAIkAhAAAlwCaAFjlAH4BZKIA9gBkdABqAAB5AG0AAIAAdAAAigB7AABzAHEAC3kAegBLgACEAGSFAJcAZJIAsgBklwDBAGSdANMAZLEACgFk+gDbAWQ="}},{"n":5,"depth":60,"bba":0,"open":2.5,"icm":false,"rows":{"HJCO":"nf+d/wAX/6X+AB7/sv4AI/+9/gAW/5v+AAz/hf4ACP+L/gAZ/5T+ABT/lf4AIv+t/gA+/8j+AEv/4P4Acf9c/wA9/+b+AKn/r/8AKP+//gA5/9b+ADT/vP4AH/+s/gAb/5j+ACD/ov4AJv+l/gAt/7j+AEj/2v4AT//z/gB+/2j/AEX/9f4Aaf8Y/wDs/7//AEv/8/4AP//P/gAo/7H+AC7/qf4AGv+j/gAc/5z+ACv/uP4AO//U/gBb//b+AH3/d/8AV/8H/wBp/0X/AIL/ZP8ACQAAAABP//3+AD//6P4AO//W/gA2/8n+AC//sv4ANP/J/gBQ/+r+AGP/If8AjP+M/wA1/9j+AF//Cf8Abf9P/wCC/2r/ACEAIAACX//9/gBT/+L+AEf/4f4AN/+9/gA1/8D+AFX/6/4Abf8k/wCK/3H/ADj/z/4AWf/v/gBU/xL/AG//XP8Ak/+Q/wAkADAAZF7/E/8ATf/8/gBF/9r+AEP/1/4ATv/i/gBq/yH/AIf/ff8ATv/k/gBS/+r+AFv/AP8AdP9D/wB//2L/AJT/hP8ARgBJAGRh/yX/AGD/E/8AWv/8/gBk/xn/AHj/KP8A0P+I/wBH/+7+AGX/8f4AUP/5/gBo/zb/AHf/T/8Af/9m/wCg/3H/AGwAbwBkbv8d/wBr/yv/AHj/Ov8Agv9P/wDh/6X/AEr/6f4AW//4/gBY//v+AGD/Hv8Ab/8e/wCF/1b/AJz/bP8ApP+K/wCmALIAZIj/Zf8Akv9f/wDZ/3n/AAUA8P8AWf8A/wBV/wr/AFz/Dv8Adf88/wB1/x//AIj/U/8Anv9y/wCc/4X/AP7/vv8A/AD/AGTZ/2z/AO//nf8AEAAgAGRr/zj/AID/Rf8AZP9K/wCF/1z/AIX/X/8Agv9V/wCd/2//AOv/jP8ABgC5/wABAOj/AHUBdQFjCwDl/wAjAFkAZH//U/8AlP9g/wCG/2X/AJb/dP8An/95/wCR/3//AN//ev8A9/+W/wD5/9D/ABkA8v8ANQA7AGQiAkQCZEwAzwBklf+7/wDg/8r/AN//2v8A8P8AAA/o/8L/AOz/zv8ABQDd/wANAO//ACAAMABkGgBPAGQ9AI4AZH8ACwFk+QGhA2Q=","HJBTN":"p/+j/wAu/5T+ADT/ov4AOf+t/gAr/4n+ACT/cv4AIf95/gAy/4H+AC7/gf4APP+a/gBU/7T+AF7/y/4AgP9X/wBP/9f+ALP/tf8APf+t/gBM/8X+AEf/qv4ANv+c/gAz/4X+ADj/kP4AP/+R/gBG/6X+AF3/yP4AY//f/gCM/2T/AFf/5/4Ad/8L/wD7/9H/AFz/4/4AUP+9/gA9/57+AET/lv4AM/+R/gA2/4f+AET/pf4AUf/A/gBu/+H+AIz/dP8AZ//6/gB4/z3/AI7/Xf8AFgABAABf/+7+AFP/2P4AT//G/gBN/7j+AEf/n/4ATP+2/gBl/9f+AHX/Ef8Amv+J/wBH/8j+AG3/+v4Ae/9H/wCN/2L/ACwAJwABbv/t/gBj/9H+AFr/0f4ATP+p/gBM/63+AGj/2P4Aff8T/wCX/2//AEv/vv4Aaf/f/gBl/wX/AH7/Vf8Anf+N/wArADkAZG//B/8AYv/u/gBb/8j+AFr/xf4AY//O/gB8/w//AJb/fv8AYP/V/gBj/9v+AGz/8f4Ag/86/wCL/1r/AKH/gP8AQwBTAGR0/xz/AHT/Bv8AcP/r/gB3/wv/AIn/Fv8A4P+K/wBb/+D+AHb/4f4AZP/r/gB6/y7/AIb/Rv8Aj/9f/wCs/2r/AGYAeQBkgv8N/wCA/x3/AIv/Lf8AlP9A/wDx/6j/AF7/2f4Abf/o/gBr/+v+AHP/Ef8Af/8Q/wCV/0z/AKn/Y/8Asv+C/wCRAL8AZJz/Wv8Ao/9S/wDn/2j/ABMA+v8Abf/w/gBp//v+AHD///4Ah/8x/wCG/xD/AJn/Sf8Arf9o/wCs/3z/AAYAtf8A7wARAWSt/2f/APv/l/8AHAA5AGR8/y3/AJD/Of8Ad/9A/wCV/1L/AJT/Vf8Akv9K/wCr/2b/APT/g/8ADgCv/wAKAOL/AEQBhAFkFQD3/wAdAGsAZI7/Rv8Aov9S/wCU/1f/AKP/Z/8Aqv9r/wCf/3T/AOr/bv8AAQCJ/wADANL/ACIA+P8APABDAGOeAUUCZGEA4QBkof+8/wDt/87/AO7/4/8A/f8BAF31/8L/APn/1v8AEADj/wAZAPf/ACcAPABkFgBoAGRKAKEAZJ8AGwFkMAKSA2Q=","HJSB":"DwDM/wCh/+L+AKX/7v4Aqf/4/gCe/9z+AJj/yv4Alv/Q/gCj/9f+AKD/1f4Aq//o/gC7//z+AMD/E/8A1f+O/wC4/xn/ABgA3/8Aqv/4/gC3/wz/ALL/9/4Apv/s/gCl/9r+AKn/4/4Arv/j/gCz//H+AMP/Df8Axf8l/wDX/5n/AL7/J/8A2/9E/wAlAPD/AML/Jf8At/8H/wCo/+/+ALD/6P4ApP/l/gCk/9v+ALD/8v4At/8I/wDM/yb/ANX/qP8Azv82/wDg/3L/APT/jv8APQAUAADE/zD/ALn/H/8Auf8Q/wC5/wb/ALP/7/4At/8B/wDJ/xv/ANb/UP8AAgC7/wCw/w//AND/OP8A4v98/wDy/5T/AFEAOAAAzv8x/wDG/xn/AMP/G/8AtP/4/gC2//r+AMn/HP8A3P9T/wAAAKX/ALT/CP8AzP8i/wDI/0T/AOX/iv8ABgC8/wBWAFYAHNX/SP8Ax/80/wC//xL/AL7/Dv8Aw/8V/wDX/1D/AP3/tP8AyP8a/wDM/x//ANH/Mv8A6v9y/wDz/4//AAgAsf8AbgBuADLe/1z/ANv/R/8A0v8v/wDZ/0n/AOL/V/8ADwDB/wDF/yX/AN3/Jf8AzP8v/wDl/2n/AO7/fv8A9f+V/wAQAJz/AIoAkwBk5P9O/wDj/1r/AO3/Z/8A+/99/wAfAN//AMX/Hf8A1P8p/wDQ/y3/AN3/T/8A4f9N/wD6/4P/AA4Alv8AFgC0/wC3AMwAZAQAkf8ACACI/wAQAKH/AD0AEgAA1P8u/wDP/zj/ANT/PP8A7v9n/wDo/0v/AAAAff8AEgCZ/wAQAKz/ACwA4v8A8gAOAWQQAJf/ACIAxP8ASABIADPi/2L/APX/bP8A3P90/wD8/4T/APn/hv8A8v99/wAPAJX/ABwAsP8AMQDV/wAwAOn/AN8AbgFkOAD1/wBZAH4AZPD/ev8ABgCF/wD1/4v/AAcAmf8ADQCc/wADAKb/ABIApv8AJAC3/wAqAPD/AEQAEgAAXABlAGMUAfgBZG0A2ABkBgDn/wAZAPT/ABsABAAAKAAbAAAeAO7/ACIA/P8ANQAKAAA/AB0AAFIATQAATQBvAGSBAKMAZI0ADQFkYwEfA2Q=","HJBB":"UwDv/wDX//v+ANz/B/8A4P8R/wDK//P+AMH/4f4Ax//n/gDN/+7+AMn/7v4A0/8A/wDU/xH/ANT/Jv8AEgCk/wDp/zH/AFAAAQAA0v8P/wDh/yT/ANL/Df8A0v8E/wDO//H+ANL/+v4Az//7/gDV/wn/AN7/Iv8A3/84/wAVAK7/APD/P/8A/P9c/wBRABcAAOj/PP8Azv8b/wDA/wT/AMj//v4A0P/8/gC///L+AM7/Cv8A0f8c/wDZ/zn/AB4Avv8A+v9P/wAoAI3/ADMAqf8AYQA/AADq/0f/AOL/Nv8A4f8n/wDg/x3/ANH/B/8A2P8Y/wDg/zD/AP//Zf8AKQDR/wDY/yb/APH/T/8AKQCX/wAxAK7/AHIAYQAA4v9G/wDX/y7/AOT/Mf8AyP8P/wDN/xH/ANr/MP8A+/9n/wAXALr/ANr/H/8A4v84/wD1/1v/ADAApv8AVgDa/wB1AHUAXf7/YP8A8f9L/wDW/yn/ANT/Jf8A0/8p/wD1/2P/AB0Ayf8A7P8x/wDt/zb/AO//Sf8AIwCN/wAxAKr/AEgAzf8AgACOAGQVAHX/AAYAYf8A7P9G/wAAAGD/APv/av8ALQDY/wD2/z3/AO7/O/8A9v9H/wAjAIT/ACgAmP8AMwCv/wAzALb/AI0AsABk/f9l/wAIAHL/AA8Afv8AEQCR/wBFAPL/AOz/Nf8A8f9B/wDu/0T/ABAAaf8A/P9k/wAoAJ3/ADMAsP8ARADN/wClAO4AZDAAqv8AHQCd/wAmAMH/AGMAMgAA9f9H/wD5/1H/APX/VP8AHgCC/wD8/2P/ACQAl/8ANgCz/wA5AMX/AGIA/P8AwAAxAWQjAK7/ADQA6v8AdQB1AAQaAHv/AB0AhP8AIACO/wApAJ3/ACYAn/8AHACV/wArAK3/ADcAyP8AUgDy/wBjAA0AAOUAjAFkSQAKAACGAKYAZBsAkP8AHgCa/wAeAKH/ACYArv8AJACy/wAsALz/ACoAvP8AMgDU/wBSAAQAAGAAKAAAfQB9AEYTAQgCZKwA+gBkSgD//wBRAA0AAFsAHgAAaQAzAABBAAUAAEYAEgAAUAAeAABeADAAAHoAbwAAigCaAGSaAMoAZMUALQFkTwEWA2Q=","COBTN":"rP+6/wAo/6D+AC//rP4AMv+y/gAm/4v+AB3/df4AGv+D/gAt/5L+ACn/lP4AOf+p/gBT/8/+AGP/9f4Ah/9t/wBL/+T+AO3/yP8AOf+3/gBH/8r+AEP/rf4AL/+d/gAs/4/+ADP/n/4AOv+j/gBE/7P+AF3/4v4AZ/8I/wCT/3n/AFT/8v4Adv8W/wD///D/AFn/5/4ATv+//gA4/6D+AED/oP4ALv+f/gAx/5j+AEL/sv4AUP/Y/gBz/wn/AJP/h/8AZP8A/wBz/0D/AIv/YP8AGwAOAABa/+n+AEz/1P4ASf/J/gBI/8H+AEH/qv4ASf++/gBj/+v+AHf/M/8Aof+a/wBD/8v+AGv//v4AeP9H/wCJ/13/ADUANQA/a//p/gBi/9T+AFj/2P4ASP+z/gBK/7T+AGj/6v4Agv84/wCh/4H/AEb/w/4AZv/k/gBh/wf/AHj/UP8Amf+G/wA1AEoAZGv/Cv8AXv/2/gBX/9T+AFf/zf4AYv/k/gCB/zn/AKH/j/8AXf/i/gBg/+b+AGr/+/4Af/89/wCJ/1v/AJ3/gv8AUgBwAGRy/yj/AHL/Gf8AcP/7/gB4/yn/AJL/TP8A7P+Y/wBZ//H+AHb/8/4AYf/6/gB2/zX/AIT/TP8AjP9l/wCt/3j/AIsAnQBkgv8k/wCA/yn/AI7/Sv8AnP9w/wD9/+X/AFv/7P4Aa//7/gBp//3+AG//HP8Aff8b/wCS/1f/AKr/dv8A8P+V/wDPAOUAZJz/bv8AqP91/wDy/5j/ABwAKwBkbf8B/wBo/wr/AHD/Df8Ahf84/wCG/xn/AJj/UP8Ar/92/wCt/4f/AAkA5v8AKQE/AWS0/4z/AAcA8P8AIgBTAGR8/0b/AJL/Uv8Adv9V/wCU/2T/AJX/Zf8Ak/9d/wCv/4P/AP3/n/8AFgDU/wARABAAC6QBsAFkIQAaAAA3AIEAZJP/bv8AqP96/wCZ/3z/AKf/iv8Asf+P/wCl/5v/APX/of8ADgC2/wAPABAAWC4ANwBkQwBtAGQ1AoUCZI8A9wBkqP/h/wDz//T/APP/BABkAAAZAGT+/+X/AAQA9v8AHQAIAAAkACEABC4AYQBkJwCHAGR7ALsAZNcANQFkbgK/A2Q=","COSB":"FADh/wCg//D+AKX/+/4Aqf///gCe/9/+AJj/zv4Al//b/gCm/+f+AKP/6f4Arf///gDB/xz/AMv/Pf8A4P+p/wC4/yf/ACAA7v8Aqf8D/wC2/xL/ALL/+v4Apf/w/gCl/+X+AKr/8v4AsP/1/gC1/wf/AMn/Lf8Azv9N/wD9/7L/AL7/NP8A2P9Q/wAsAPn/AML/Kv8AuP8J/wCp//L+ALL/8v4Apv/z/gCm/+3+ALP/B/8AvP8m/wDX/03/AAAAwP8Ay/8+/wDc/3j/APL/k/8ARgAUAADC/yz/ALn/HP8Auf8U/wC6/w7/ALT/+/4Auf8Q/wDO/zT/AN7/c/8ACgDR/wCw/xP/AM7/PP8A3/9+/wDt/5H/AFwAPAAAzv8t/wDI/xz/AMT/Iv8At/8D/wC4/wn/AM//NP8A5v93/wALALz/ALX/Df8AzP8n/wDI/0f/AOD/iP8AAwC5/wBjAF8AANP/Tf8Ayv88/wDD/x//AML/Hv8Ayf8v/wDi/3r/AAwAy/8AyP8n/wDK/yv/ANH/Pf8A6P93/wDx/5L/AAkAtf8AfQCDAGTf/2r/AN3/Wv8A2P9G/wDg/23/AAIAi/8AHgDa/wDF/zX/AN7/Nf8AzP8+/wDk/3L/AOz/hv8A9/+d/wAXAKz/AJ4AqQBk5v9k/wDl/2//AP3/i/8ACwCt/wAtAPL/AMb/Mf8A0/88/wDR/z//ANz/W/8A4P9Y/wAAAI//ABQAqf8AHADH/wDTAOcAZAoArP8AEwCv/wAgANL/AEwARgAA1f9G/wDQ/0//ANb/Uf8A7v93/wDp/1v/AAQAjv8AGQCv/wAWAMD/ADEA+/8AHAEzAWQbAMX/ADEA+P8AVwBwAGTk/4P/AP7/jP8A3f+R/wACAJ3/AAEAn/8A/f+Y/wAZALn/ACcA1P8APAAAAAA7ABkAAFEBmAFkRwBCAABtAJIAZAAApP8AEgCt/wAFALH/ABAAvP8AGQDB/wAOAM//ACIA2P8ANADo/wA4ACgAAFMAVgBjaQCDAGQoAT0CZHoA8QBkDQAGAAAiAA0AACQAJAAVMAA3AGQqAAMAADAAEQAARgAjAABNADIAAF8AcgBkXwCWAGR4AMEAZJsAJQFkcwE4A2Q=","COBB":"XwAHAADd/w3/AOH/F/8A5P8c/wDN//v+AMT/6f4Azf/4/gDU/wT/AND/Bv8A2/8Z/wDd/zj/AOL/Vf8AIQDG/wDv/0L/AFoAFAAA1/8e/wDk/y7/ANT/FP8A1f8L/wDT/wD/ANn/D/8A1v8S/wDc/yD/AOj/SP8A7v9m/wAjAM//APb/T/8AAgBq/wBZADAAAOv/Rf8A0f8h/wDD/wv/AM3/C/8A1v8Q/wDF/wj/ANT/H/8A2f9B/wDm/2X/ACwA3v8A//9a/wAtAJf/ADgAsf8AaABNAADr/0f/AOT/N/8A5f8v/wDl/yv/ANb/F/8A3P8p/wDn/1D/AA4Ajv8AOADw/wDb/y7/APT/Vv8ALACd/wAyAK7/AHoAbQAA4/9F/wDb/zT/AOj/Pv8Azf8d/wDR/yD/AOH/Tv8ACgCS/wAoANr/AN7/KP8A5v9A/wD5/2L/ADMAp/8AWADa/wCAAIQAZAMAaP8A9/9Z/wDc/zn/ANr/Nv8A2/9K/wAGAJP/ADIA6/8A8/9C/wD0/0b/APb/V/8AKACU/wA2ALH/AE8A1f8AjgCmAGQfAIj/ABEAef8A9f9d/wAOAIv/ABEApf8ARAD9/wD//1L/APX/T/8A/f9a/wApAJD/AC4ApP8AOgC8/wA9AMj/AJoAzQBkCACA/wASAIn/ABwAqf8AJgDI/wBYACMAAPT/Tf8A+f9Y/wD1/1r/ABcAev8AAQBz/wAwAK3/AD8Ax/8AUADl/wCwAAoBZDwAyf8ALADO/wA7APv/AHYAdgAo/v9f/wABAGj/AP3/av8AJACS/wABAHP/ACsAqP8AQADJ/wBDANr/AG4AGQAAywBWAWQ0AOL/AEgAKwAAhgCfAGQmAKL/ACgAqv8AKgCy/wAyALv/AC4Avf8AJgC2/wA5ANf/AEUA8P8AYQAfAAB0AD0AAO4AtAFkWQBZAEeSAL0AZCwAv/8ALwDH/wAvAM3/ADYA1/8ANADc/wA+AOz/AEAA8/8ARwAIAABnAEkAAHMAbwAAjQCfAGQZAUkCZLUAEgFkWQAgAABgACwAAGoAPAAAeABUAABRACgAAFsAOAAAZwBIAAByAF8AAI0AngBkmwDGAGSnAOsAZM0ARAFkTgEuA2Q=","BTNSB":"GgDs/wCe/8r+AKP/1v4Aqv/g/gCf/77+AJf/qv4AmP+4/gCm/8X+AKX/zv4AsP/h/gDE//7+ANL/Mf8AAgCt/wC2/wf/ACgA9v8Aqf/e/gC4//T+ALT/2f4Apf/O/gCm/8H+AKv/z/4Atf/a/gC6/+j+AM3/D/8A1v9D/wALALf/AL7/Ff8A2P80/wA3AAgAAMX/Dv8AvP/r/gCr/9H+ALb/0f4Ap//Q/gCq/9D+ALn/6f4Awf8H/wDg/0P/AAwAx/8Azf8n/wDZ/2T/APL/gf8AVQA6AADI/xf/ALz/Bf8Avv/8/gC///X+ALz/5/4Awf/6/gDW/yD/AOn/dv8AGgDf/wCx//f+AND/JP8A3f9s/wDu/4X/AGwAaQAA0/8Y/wDP/wb/AMn/DP8Av//w/gDB//L+ANb/If8AAQB7/wAcAMn/ALX/8P4Azf8M/wDK/y//AN//ev8ABwCw/wBnAIEAZNb/Of8AzP8n/wDJ/w7/AMr/C/8A0P8f/wD+/33/ABsA2/8Ayv8N/wDM/w//ANT/I/8A6f9n/wD4/4f/AA0ArP8AfwClAGTg/1n/AOL/Uf8A4P81/wDl/17/ABAAiv8AMADk/wDG/xv/AN//Gv8Azv8j/wDk/2H/APD/eP8A//+Q/wAeAKH/AMkA0ABk9f9Y/wD2/17/AAkAg/8AGwC4/wA/ADcAAMn/Hv8A1/8p/wDW/yz/AOD/Uf8A5/9P/wAHAIr/AB0Ap/8AJADD/wAFARUBZBMApf8AIAC6/wAyAOP/AFoAcgBk2f8x/wDU/zj/ANv/O/8A/v9r/wD//07/AA4Ahv8AIwCo/wAfALX/ADsA/P8AUQFhAWQqANH/AEIA+/8AWQCPAGTj/2//AAQAef8A3/99/wAKAJL/AAkAlv8ABgCR/wAiALH/ADEA0f8ASQARAABIAEgAIwMBxQFkWAA4AABcALsAZAgApP8AHACv/wAOALH/ABwAxP8AJgDL/wAZANn/AC8A3v8ARgD1/wBJAE8AZGIAawBkcwCcAGQ1AXoCZIEAEgFkGQAZADswACYAADIAOQBkQABTAGQ8ABUAAEEANgAAVwBJAABeAGgAZF4AnwBkVgC+AGSBAO4AZKIATAFkfgFpA2Q=","BTNBB":"bAArAADi/xj/AOb/JP8A6v8u/wDT/w3/AMr//P4A0/8K/wDZ/xL/ANj/If8A4/8y/wDk/0r/AO//dP8ANwDr/wD0/0//AGgANQAA2/8p/wDr/z7/ANv/Jf8A3P8d/wDZ/xL/AN7/HP8A3f8r/wDk/zj/AO//Wv8A/P+G/wA6APT/APv/Xf8ACAB3/wBpAFYAAPL/Vv8A1/80/wDJ/x7/ANP/H/8A3f8e/wDM/yL/AN3/OP8A4f9T/wD0/4T/AEQABQAABgBs/wA1AKj/AEEAw/8AegB8AGL0/1//AO3/T/8A7v9I/wDu/0D/AOD/N/8A5/9I/wDx/2r/ACEAuP8AUQAcAADi/0H/APv/aP8ANgCx/wA+AMf/AIsAnQBk7P9e/wDj/07/APL/VP8A1v8//wDc/0H/AOv/a/8AHQC9/wBBAAcAAOT/O/8A7f9S/wABAHb/AD4Av/8AZADy/wCRALYAZA0Agf8AAABu/wDm/1v/AOX/WP8A5v9q/wAZAL//AEsALAAA+v9W/wD7/1j/AP3/av8AMwCt/wBBAMz/AFoA7f8AngDXAGQpAKL/AB0Anf8AAQCA/wAZAKn/ACQAzP8AXABHAAAFAGP/APv/Xv8ABABq/wA0AKf/ADkAvP8ARQDT/wBHAOH/AKkA+ABkEgCf/wAdAKf/ACoAxv8APgDt/wBwAHAAJf3/af8AAgBy/wD+/3X/ACMAm/8ADQCW/wA9AM//AEsA6/8AWwAGAAC/ADoBZEkA7f8APwD4/wBVADcAAIoArgBkBwB5/wAKAIH/AAYAhP8AMgCz/wAOAJT/ADoAy/8ATgDs/wBPAPn/AHsAPAAA1QB/AWRHAA4AAF4AUwAAlQDJAGQvALb/ADEAvv8ANADG/wA/ANf/ADwA2/8ANADW/wBFAPX/AFIADQAAcwBZAACHAH4AAPcA1wFkbgB0AGShAOsAZDwA4v8APwDq/wA/AO//AEkAAAAARwAHAABSABYAAFQAGgAAXwA9AACAAHsAAIkAlgBkoQDCAGQhAWUCZMAALwFkcABDAAB3AF0AAIEAbwAAkQCHAABqAFsAAHQAbwAAfgCDAGSJAJoAZKAA2ABkqgD2AGS1ABYBZNgAYwFkUQExA2Q=","SBBB":"hwB+AAD9/4b/AAIAj/8ABgCW/wDt/3z/AOP/b/8A7f9//wD2/4v/APb/m/8ABwCt/wAMALz/ABsA2P8AYQBPAAARALX/AIIAhABk9P+Q/wAFAKH/APX/jv8A9/+L/wDz/4T/APv/kv8A/P+j/wAHALH/ABgAyf8AKADm/wBlAFYAABkAv/8AJADU/wCDAJQAZA0AtP8A8P+Z/wDh/4j/AOz/jP8A+P+T/wDn/5f/AP//r/8ACADC/wAgAOX/AG4AYwAAIwDM/wBSAP3/AFwAEQAAkwCyAGQQAL3/AAgAs/8ACQCw/wALAK//AP7/rP8ACwC//wAbANj/AE8AEwAAfAB2AAD+/6j/ABgAyf8AUwAFAABaABUAAKQA0gBkCQDB/wD+/7b/ABAAwv8A9P+y/wD//7j/ABUA1/8ATQAWAABrAG4AZAEApv8ACgC5/wAeANb/AFsAEwAAfwA9AACpAOcAZCsA5v8AIADb/wAGAM3/AAoAzf8ADwDW/wBKABgAAHIAgABkGADA/wAYAMH/ABoAz/8ATwAHAABeACEAAHUAPwAAtQAGAWRJAAsAAEEACQAAKQDz/wBJABEAAFgAJQAAgQCXAGQmANH/ABoAy/8AIwDU/wBSAAcAAFgAGgAAZAAvAABmAD4AAMAALAFkOgANAABKABcAAFoAKQAAbwBDAACRAK4AZB8A2v8AIwDg/wAfAOH/AEUAAwAALwD//wBfADAAAG0ASAAAfwBgAADRAGEBZHMATQAAawBcAACBAHoAAKQA2ABkLQDr/wAwAPH/ACsA8f8AVwAaAAA1AAAAAGAALwAAdABMAAB4AGoAAJ8AnwBc4gCrAWRxAHAAAIgAjgBkqwDuAGRZABoAAFsAHwAAXQAlAABoADMAAGYANgAAXgA0AAByAE8AAH4AdQAAmQCgAGSoALsAZPsA9AFklQCnAGS0AA8BZGcANgAAagA7AABqAEAAAHQATgAAdABiAAB/AHAAAIMAdAAAjACIAACmALcAZKwAyQBkvwDmAGQZAWwCZMwARwFklQCVAD6bAJ4AZKQArABksgC/AGSQAJ8AZJYAsABknwDBAGSmANQAZLYA/gBkvQASAWTEADABZN8AcQFkNQHXAmQ="}},{"n":5,"depth":80,"bba":0,"open":2.2,"icm":false,"rows":{"HJCO":"pf+q/wAs/6v+ADL/uP4AN//D/gAt/5r+ACP/g/4AHv+L/gAt/5X+ACj/lP4AN/+v/gBR/8T+AF7/1/4Aff9X/wBO/+j+ALD/s/8APf+7/gBM/9f+AEr/uP4ANP+t/gAw/5n+ADT/o/4AOv+k/gBC/7j+AFv/2f4AYf/s/gCJ/2L/AFb/+P4AeP8b/wDs/7z/AF3/8f4AVf/E/gA+/6T+AEP/ov4ALv+i/gAy/5L+AED/s/4AT//K/gBu/+r+AIj/cv8AZ/8O/wB1/1n/AIz/d/8ABwD9/wBi//n+AFP/5f4ATv/W/gBJ/8v+AEP/sP4ASP/H/gBj/+X+AHL/Jf8Alv+J/wBI/9H+AHD/B/8Aef9e/wCN/3n/AB4AHgBLcv/1/gBn/9f+AFn/3f4ATP+w/gBL/7f+AGn/4P4Aff8j/wCV/2j/AEv/zP4Aa//r/gBk/xD/AHr/bv8Am/+s/wAgACsAZG3/Fv8AXv/7/gBY/9D+AFb/zv4AYv/W/gB5/x3/AJH/dP8AX//o/gBi/+3+AGv//v4Af/9T/wCJ/3L/AJz/m/8APABCAGRs/zH/AG3/Gv8Aav/6/gBy/x3/AIX/Jf8A1P+A/wBX//b+AHX/8/4AYP/9/gBz/0n/AIL/Xf8AiP91/wCn/37/AGMAYwBie/8a/wB4/y7/AIT/Pf8Ajf9P/wDj/57/AFr/6/4Aav/6/gBo//n+AG7/Kv8Afv8c/wCP/2P/AKT/e/8Aqf+Z/wCbAKQAZJH/cf8AnP9h/wDg/3b/AAMA8f8Aaf8F/wBk/w7/AGv/Dv8Agv9N/wCF/yD/AJP/Yv8Apv+E/wCj/5L/APz/6f8A8QDxAGTg/3D/APT/nP8ACwAeAGR3/0b/AIz/Uv8Ab/9V/wCQ/2v/AJD/av8Ajv9d/wCl/3r/AO//lf8ABgDH/wAAAAAAJGMBZwFkDQDO/wAWAFIAZIv/Xf8An/9p/wCQ/2v/AKD/ff8Aqf99/wCa/4f/AOT/gf8A+/+b/wD6/+b/ABgABAAALgBEAGTkATYCZEAAyABknP/C/wDh/9P/AOD/8f8A7f8OAGTr/8D/AO7/zP8ABADa/wALAOr/ABkALgBkEABPAGQ1AIkAZHEABgFk1AFyA2Q=","HJBTN":"rf+5/wBC/7L+AEj/v/4ATf/L/gBD/6D+ADr/iv4AOP+S/gBI/5z+AET/mv4AUf+4/gBp/8j+AHL/2/4AjP9j/wBg/+/+AOb/wv8AUv/A/gBg/93+AF7/vv4ASv+0/gBJ/6D+AE7/qv4AVf+q/gBb/8H+AHH/3v4Adv/x/gCX/27/AGj///4Ahv8i/wD6/+L/AG7/9/4AZ//I/gBS/6n+AFr/qP4ASf+p/gBN/5f+AFr/vP4AZv/O/gCB/+7+AJf/f/8Ad/8V/wCD/2P/AJf/gf8AEwAKAABz/wD/AGT/7P4AY//d/gBh/9P+AF3/tv4AYv/Q/gB5/+v+AIT/LP8Ao/+W/wBc/9f+AH//Df8Ah/9p/wCY/4P/ACUALABkgP/6/gB5/93+AG//5f4AZP+1/gBk/8D+AH3/5f4Ajv8q/wCj/3b/AF3/0/4Aev/x/gB0/xj/AIf/ev8Ao/+5/wAiADsAZH3/IP8Acv8D/wBu/9b+AG3/2P4Adv/b/gCK/yT/AJ7/g/8Acf/w/gB0//X+AH3/Bv8Ajv9e/wCW/33/AKb/qP8ANQBTAGSC/zz/AIL/JP8Agv8E/wCH/yX/AJf/Lf8A4v+R/wBs//7+AIf/+v4AdP8F/wCG/1T/AJL/aP8Al/+B/wC1/4n/AFYAdABkkf8i/wCP/zn/AJn/Rv8AoP9X/wDx/6//AG//8v4Afv8A/wB8/wD/AIH/NP8AkP8j/wCe/27/ALL/hf8A5/+k/wCCALQAZKb/fv8Arv9p/wDr/37/AA8AAQAAfv8P/wB6/xj/AID/GP8AlP9Z/wCX/yn/AKP/bv8Atv+R/wC0/5//AAMA8f8A2AADAWTl/4H/AP7/q/8AEgAyAGSJ/0//AJz/Wv8Ag/9f/wCg/3X/AKD/c/8Anf9m/wC0/4P/APj/n/8ADADb/wAHAAcACiEBdAFkFQDe/wAOAGMAZJr/ZP8Arf9w/wCf/3L/AK3/hf8Atf+F/wCn/5D/AO7/if8AAwCi/wACAO7/AB8AEwAAKwBTAGRzATMCZEgA1QBkp//Q/wDt/+v/AO3/AAAj+P8bAGT2/8//APj/5P8ADQDv/wAVAAEAABgAPQBkBQBjAGQ8AJoAZIIAEgFk8wFZA2Q=","HJSB":"EQDj/wC3/wz/ALv/Fv8Awf8h/wC3/wH/ALL/8P4Ar//2/gC9///+ALn/+f4AxP8M/wDX/xz/ANv/Kf8A7P+U/wDM/zn/ABwA7f8Awf8X/wDP/y7/AM3/Fv8Av/8R/wC//wH/AML/Cv8Ayf8F/wDN/xP/AN7/Lv8A3f87/wACAJ3/ANL/Rv8A6/9h/wAqAPj/ANr/Qv8A0/8e/wDE/wj/AMz/Bv8Avf8K/wC///b+AMv/EP8A0v8i/wDo/zj/AAMArf8A4P9Y/wDr/5v/AP7/tP8AQAAbAADd/0v/ANP/PP8A0/8x/wDT/yr/AM//EP8A0v8h/wDm/zn/AO3/bv8ADADB/wDH/yn/AOX/Uv8A7v+h/wD+/7b/AFEAPAAA6f9G/wDj/y//ANz/OP8A0f8O/wDS/xX/AOb/Nf8A9f9s/wANAKf/AM3/Jv8A5P89/wDf/13/APD/sf8ACADo/wBVAFUAHun/Zv8A4P9S/wDc/yn/ANv/J/8A3/8u/wDw/2f/AAsAtP8A3f88/wDg/0D/AOf/Tv8A+P+Y/wD+/7P/AAwA2P8AbABoAADt/4H/AO3/av8A7P9J/wDw/2r/AAQAb/8AFwDD/wDY/0r/APH/RP8A4P9Q/wDy/5P/APv/ov8AAAC5/wAYAL3/AIgAiABB+f9o/wD3/3j/AAUAh/8ACgCW/wAkAOD/ANr/PP8A6P9I/wDm/0j/AO3/dv8A9v9l/wAGAKb/ABUAuv8AGwDX/wCpALYAZA0AtP8AFACk/wAbAK3/AD0ACQAA6P9O/wDj/1f/AOn/V/8A/v+O/wAAAGX/AAsAoP8AGQC9/wAXAMv/AC0ACQAA3wDxAGQbALH/ACsAvv8ARQAvAADx/4n/AAQAkf8A6/+Y/wAIAKn/AAcAqP8ABQCd/wAZALX/ACQAzv8ANQD2/wAxAA0AANEASwFkPgDp/wBUAHEAZAIAmf8AEgCi/wAGAKb/ABEAtf8AGAC1/wAMAML/ABwAwP8ALQDQ/wAtAP7/AEUADwAAWQBZAC79AMQBZGMAvgBkCgDw/wAdAP7/AB0AEAAAJwAqAGQkAO//ACcA/f8AOAAIAABAABkAAE4APwAASABjAGR2AJQAZIAA8QBkQAG9AmQ=","HJBB":"VgAFAADp/yf/AO3/Mv8A8f88/wDd/xv/ANX/C/8A2v8R/wDf/xn/ANz/Ev8A5f8o/wDm/zT/AOb/Qf8AHQCy/wD5/1P/AFQADgAA5P8x/wDx/0j/AOT/MP8A5P8s/wDg/xz/AOT/JP8A4f8e/wDm/y7/AO//Rv8A8P9U/wAgALv/AP//YP8ACgB6/wBVAB0AAPj/XP8A4f82/wDV/yD/ANv/H/8A4v8k/wDT/w3/AOH/Kv8A5P86/wDq/0//ACgAy/8ACABz/wAxALj/ADsA0P8AYwA8AAD6/2T/APP/Vv8A8f9L/wDx/0T/AOT/KP8A6f87/wDx/1H/AA0Ah/8AMgDf/wDp/0L/AP//a/8AMQC+/wA4ANL/AHEAZAAA8/9e/wDp/0f/APT/Uf8A2/8l/wDg/y//AOv/TP8ACQCF/wAhAMT/AOv/QP8A8/9V/wAEAHf/ADkAzv8AWQAHAAB0AHQAHQsAgf8AAABr/wDo/0D/AOb/Qf8A5f9E/wAEAID/ACYA0v8A+/9W/wD8/1v/AP7/Z/8ALAC1/wA4AND/AE0A9v8AfgCJAGQfAJ3/ABIAhP8A+/9j/wANAIP/AAgAh/8AMwDj/wAEAGT/APz/Xf8ABABq/wAsALD/ADAAv/8AOgDV/wA5ANj/AIoApQBkCgB//wAUAJL/ABoAn/8AHACu/wBJAPz/APv/Vf8A//9g/wD9/2D/ABwAkf8ACQB9/wAxAMH/ADoA1P8ASQDx/wCgAM8AZDcAz/8AJwC8/wAvAM//AGQAJAAAAwBp/wAHAHL/AAMAcf8AKACq/wAJAH//AC0Au/8APADY/wBAAOX/AGQAJAAAuAAMAWQsAMj/ADwA6f8AdABOAAAkAKT/ACcAq/8AKQCz/wAyAMT/AC8Awv8AJgC3/wAzAM//AD0A5/8AVgAUAABlAC0AANkAZAFkTwAJAACDAJAAZCUAsv8AKAC7/wAoAL//ADAAz/8ALQDO/wA0ANz/ADIA2f8AOQDu/wBWABQAAGIAKgAAfQB+AGQDAdcBZKYA3QBkTwARAABVAB8AAF4AMAAAawBJAABGAA4AAEsAGgAAUwAlAABfADUAAHgAXwAAhwCIAGSVALIAZLwADQFkNwHDAmQ=","COBTN":"rf/u/wA3/7f+ADz/w/4AQP/I/gA2/5v+AC7/hP4AK/+U/gA8/6T+ADj/o/4ASP+2/gBg/9X+AG///P4Ajf91/wBX//b+APD/8P8AR//D/gBU/9v+AFL/uv4APv+u/gA9/6L+AEP/sf4ASf+z/gBS/77+AGj/6v4Ac/8R/wCX/4D/AF//Bf8Af/8p/wAAAPv/AGT/9P4AXP/E/gBI/6L+AE//qv4APf+t/gBB/57+AFH/uP4AXf/Y/gB//w3/AJf/j/8Abf8W/wB5/2L/AI//gf8AGQAZAAVm//b+AFn/4P4AV//Y/gBV/9L+AFD/uP4AV//G/gBv/+/+AID/Rv8Ao/+k/wBR/9X+AHX/Df8Afv9m/wCO/3v/ACoAPABkd//w/gBv/9r+AGX/5f4AWP+3/gBa/7f+AHT/6/4Ai/9H/wCl/4X/AFT/0P4Acf/w/gBs/xT/AH7/cP8Am/+w/wAqAEwAZHX/HP8Aav8D/wBk/9n+AGX/z/4Abv/g/gCK/0P/AKT/kf8AaP/2/gBr//r+AHX/Cv8Ahf9b/wCO/3r/AKD/pf8AQwBxAGR6/0D/AHr/L/8Ae/8C/wCA/zP/AJn/V/8A7v+f/wBj/wf/AID/Bf8Aa/8M/wB9/1X/AIr/aP8Akf+C/wCx/5H/AIEAlgBkiv8x/wCI/zb/AJT/Vf8Aof99/wD9/+r/AGb//v4Adf8N/wBz/wv/AHf/OP8Ahv8p/wCX/3P/AK3/kv8A8f+z/wC1ANsAZJ//gv8Aq/+F/wD3/6n/ABgAMQBkd/8Q/wBy/xj/AHr/F/8Ai/9S/wCP/yT/AJ3/aP8A7P+P/wCx/5z/AAcABwA9IAEzAWTx/5v/AAoAw/8AFgBUAGSC/13/AJb/aP8AfP9o/wCY/3v/AJn/ef8Al/9t/wCx/5P/AP//r/8AFAADAAAOACwAZJQBoQFkIQAhAA8vAIQAZJn/hv8Arf+R/wCe/5H/AKr/oP8A7P+j/wCo/6//APr/sv8AEADH/wAMACIAZCgARABkMwB8AGTTAW4CZH8A8wBkqf/1/wDz/wgAZPL/GABk/P8wAGT///D/AAQA/v8AGwATAAAeACkAZB4AZwBkGgCHAGRvAL4AZMMAMwFkTAKFA2Q=","COSB":"GADu/wC2//v+ALr/Bf8Avv8K/wC2/+X+ALH/0/4AsP/i/gC8/+3+ALr/6v4AxP8C/wDY/xP/AOP/Nf8AAwCm/wDL/yz/ACQA8v8Awf8D/wDM/xf/AMr//P4AvP/1/gC9/+z+AML/+P4AyP/2/gDN/wj/AN//Jf8A5f9H/wAJAK7/ANH/OP8A7P9U/wAwAPb/ANf/LP8A0f8C/wDD/+n+AMz/8P4Avf/2/gDA/+T+AMz/Av8A1f8W/wDv/0L/AAsAvf8A3v9H/wDp/4z/AAAApv8ASAAYAADY/y3/AM//Hf8A0P8Z/wDQ/xT/AMz/+/4A0f8P/wDk/yr/APL/d/8AEwDU/wDG/xH/AOP/Pv8A7P+Q/wD9/6H/AFsAPgAA5f8o/wDh/xf/ANr/I/8A0P/5/gDS/wL/AOb/Jf8AAwB4/wAWALr/AMr/D/8A4v8m/wDb/0f/AO3/m/8ABwDY/wBhAFUAAOj/U/8A3v8+/wDa/xb/ANr/Fv8A4f8e/wABAHb/ABUAyP8A3P8v/wDg/zL/AOf/Pv8A+P+I/wAAAKb/AA4Azv8AegB6ADjv/3j/APD/Yv8A7/9D/wDz/2r/ABAAif8AJQDa/wDY/z//APP/Of8A4P9D/wDz/4X/APz/l/8AAwCu/wAeALr/AJQAlwBkAQBi/wD//3L/AAoAh/8AFgCt/wAxAPP/ANn/M/8A6P8+/wDm/zz/AOz/Zv8A9v9X/wAIAJv/ABoAt/8AIADW/wDCANEAZBAAs/8AHACt/wAoANP/AEwANQAA6f9K/wDk/1H/AOv/UP8AAACF/wADAFv/AA4Amv8AIAC//wAcAMv/ADEACwAA/wAVAWQlAMf/ADcA8v8AVABkAGTz/4n/AAkAkf8A7f+V/wALAKP/AAoAo/8ACACY/wAgALv/ACwA1P8APgAGAAA8ADoAAOcAdAFkSwAdAABhAIUAZAsArf8AHAC1/wAQALb/ABkAw/8AIgDG/wAWANb/ACkA3f8AOgDq/wA6ADQAAFMAUwApZQCCAGQQAQUCZHIA3ABkEgALAAAmABYAACYAKwBkMABFAGQvAAUAADMAFAAARwAlAABNADEAAFwAbQBkWACJAGRyALAAZI8AEgFkUAHmAmQ=","COBB":"YwAgAADv/zn/APP/Qv8A9f9G/wDg/yP/ANn/Ev8A4f8g/wDm/yr/AOP/K/8A7f87/wDu/1H/APb/bP8ALQDW/wAAAGX/AF4AIwAA6f8//wD1/1H/AOf/N/8A6P8y/wDm/yr/AOv/Nf8A6P82/wDu/0D/APj/Yv8AAAB+/wAvAN7/AAUAcf8AEACK/wBeAC0AAPz/ZP8A5P88/wDY/yX/AOH/LP8A6f8z/wDY/yX/AOf/O/8A6/9U/wD5/3j/ADcA7P8ADQB9/wA2AMH/AEAA2f8AawBRAAD7/2T/APX/Vv8A9v9S/wD2/07/AOj/Of8A7v9F/wD3/2b/ABwArP8AQQD//wDt/0v/AAQAdP8ANgDF/wA7ANT/AHoAbwAA9P9e/wDt/03/APn/W/8A4P83/wDk/zn/APH/Yf8AGQCs/wAzAOX/APD/Sf8A9/9d/wAIAH//ADwA0P8AXQAIAACAAIAAThEAiP8ABgB1/wDt/1L/AOz/S/8A7P9a/wAWAKr/ADwA8/8AAwBm/wAEAGr/AAUAdf8AMgC8/wA+ANf/AFQA/f8AjACcAGQpAKz/ABwAm/8ABAB1/wAZAKT/AB8AvP8ATAAKAAANAHf/AAQAbv8ACwB6/wAzALr/ADcAyf8AQgDf/wBEAOj/AJYAtgBkFACY/wAdAKL/ACYAv/8AMgDe/wBeABQAAAMAbv8ABwB3/wAEAHf/ACIAoP8ADgCO/wA4AM//AEUA6f8AVAAGAACrAO8AZEIA5P8ANgDm/wBGAA8AAHkAZgAADAB9/wAPAIX/AAsAg/8ALgC3/wAPAIv/ADUAyf8ARwDr/wBKAPb/AG4ANgAAwwA1AWQ/APb/AFAAJAAAhgCJAGQvAMP/ADEAyf8AMwDP/wA6ANv/ADcA2f8ALwDP/wBAAO//AEoABgAAZQA6AAB4AGUAAOMAjQFkYABgACWSAKUAZDgA3v8AOgDk/wA6AOj/AEAA8/8APgD0/wBIAAUAAEkACwAAUAAbAABtAF8AAHcAegBkjgCsAGQJARoCZLAA+ABkXwA0AABmAEEAAG4AUQAAewBwAABYAC4AAGAANwAAawBQAAB0AFsAAI0AkwBkmQCvAGSkANEAZMUALAFkOAHnAmQ=","BTNSB":"HQD4/wCy/9z+ALb/6P4Avf/x/gC0/8n+AK7/tP4Arv/D/gC7/9H+ALv/2P4Axf/p/gDY/wD/AOX/KP8ACgCn/wDH/xP/ACoA+v8Av//l/gDM///+AMn/4f4Auv/Z/gC8/87+AMD/2/4Ayv/k/gDP/+/+AOD/Ev8A6P88/wASALD/AM7/If8A6P8//wA4AAQAANf/Fv8A0f/q/gDC/87+AMv/1f4AvP/a/gDC/9H+AM7/6v4A1v8D/wD//zf/ABMAwf8A3P80/wDl/33/AAEAmf8AUwAvAADb/xz/AND/Cf8A0f8D/wDS//7+ANH/7v4A1f/8/gDo/x//AAIAeP8AHgDa/wDF//n+AOH/Kf8A6P+C/wABAJj/AGcAXAAA5f8V/wDi/wL/ANz/EP8A1P/t/gDW/+/+AOn/G/8ACwB5/wAiAL7/AMj/9v4A3/8Q/wDb/zP/AOr/kP8ACgDP/wBmAHIAZOb/Qf8A3v8s/wDd/wz/AN7/Bf8A5P8V/wAJAHb/ACAAz/8A2f8Y/wDd/xr/AOT/Kf8A/P97/wADAJr/ABAAxP8AewCRAGTu/2r/APb/X/8A9v81/wD//2P/ABgAhf8AMgDb/wDV/yn/AO//Iv8A3v8t/wD0/3f/AAEAi/8ABQCi/wAiALH/AK0AtQBkBwBb/wAFAGP/ABEAhv8AIACz/wA/AAcAANr/KP8A6P8z/wDn/zL/AO7/ZP8AAgBT/wANAJz/ACEAuv8AJwDW/wDhAPQAZBgAsv8AJQC6/wA1AN7/AFcAYwBk6f85/wDk/z//AOz/Pv8ABgB9/wAKAFD/ABUAlP8AJwC5/wAjAMH/ADoAEAAAIgE7AWQvAMz/AEMA8P8AXAB9AGT4/4D/AAwAiP8A7P+L/wAQAKH/ABAAov8ADgCY/wAnALr/ADMA1/8ASAAYAABFAFAAZPEAmwFkVwAmAABbAKMAZA8ArP8AIQC1/wAUALb/ACEAyf8AKgDN/wAdANz/ADIA3/8ARgDy/wBGAEsAZF4AYwBkaQCYAGQcAUYCZHsA+QBkGwAbADgwACsAADEAPgBkPABaAGQ8AAkAAEAAIAAAVAA8AABbAFsAQWAAjwBkWACqAGR7ANUAZJgANQFkXAEfA2Q=","BTNBB":"bgA7AADy/zf/APf/Qv8A+v9K/wDl/yX/AN3/E/8A5f8i/wDr/yr/AOr/Nv8A9P9G/wD1/1f/AP//d/8APgDs/wADAGX/AGoAPAAA7f88/wD7/1T/AOz/OP8A7f8z/wDr/yv/AO//NP8A7/9A/wD1/0r/AP7/af8ACgCL/wBCAPT/AAkAcv8AFACL/wBrAEoAAAEAaP8A6f8//wDc/yb/AOX/Lv8A7v80/wDf/y7/AO7/Rf8A8v9b/wADAIX/AEoABgAAEwCE/wA9AMr/AEcA4v8AegB1AAADAG7/APz/Xv8A/f9a/wD9/1T/APH/Sf8A+P9W/wABAHX/ACsAxf8AVgAdAADy/07/AAkAeP8APQDP/wBEAOL/AIoAlgBk/P9m/wD0/1X/AAEAY/8A6f9G/wDu/0r/APv/cP8AKADG/wBIAAMAAPX/TP8A/P9g/wAOAIT/AEUA3f8AZgAYAACPAKYAZBgAk/8ADgB+/wD3/2P/APb/Xv8A9v9r/wAkAMP/AFAAEgAACABr/wAJAG3/AAsAev8AOgDJ/wBHAOb/AF0ADQAAmgDCAGQyALv/ACgAsv8ADgCJ/wAkALf/AC4A0f8AXwAhAAASAHv/AAkAcP8AEQB+/wA7AMb/AEAA1/8ASwDu/wBNAPj/AKUA2wBkHgCr/wAoALX/ADMA0v8ARQD0/wByAFUAAAsAfP8ADwCF/wAMAIT/AC0Atf8AGgCj/wBEAOn/AFEAAgAAXwAeAAC4ABQBZE8AAAAARgD//wBZACgAAIkAnABkFACL/wAXAJL/ABQAkf8AOgDM/wAaAKH/AEEA4f8AUwADAABUAAwAAHwAZQAAzABUAWRNABAAAGEAOAAAkgC0AGQ3AND/ADoA1v8APADc/wBFAO7/AEMA8P8APADn/wBMAAUAAFcAGgAAdQBiAACGAIkAZOoApAFkcABwAECeAM4AZEMA8/8ARgD6/wBGAP3/AE8ADgAATQARAABXACMAAFkAIwAAYwAzAACAAIAAZIcAlgBknQDDAGQPASoCZLkAEgFkcQBMAAB4AGUAAIEAeAAAjwCSAGRtAFcAAHUAZgAAfgB2AACIAIkAZJwAwgBkpQDcAGSvAPgAZM4ARwFkOgHfAmQ=","SBBB":"ggCOAGQIAJr/AA4ApP8AEACp/wD6/4r/APL/fP8A+v+L/wACAJf/AAMAoP8AEQCz/wAXAL3/ACMA1f8AYAA7AAAaAMP/AH4AjABkAgCe/wAPALD/AAEAmv8AAwCZ/wAAAJL/AAYAn/8ACACo/wARALb/ACAAzP8ALgDl/wBjAEEAACEA0P8AKwDk/wB/AJcAZBcAwv8A/v+g/wDx/43/APr/lf8ABQCg/wD2/5j/AAsAsv8AEwDA/wAnAOL/AGsAYwAAKgDc/wBSABcAAF0AKwAAjACyAGQYAMj/ABIAvf8AEgC7/wAUALv/AAkAsP8AFQDB/wAjANf/AFEAGAAAdwB3AFEJAK//ACAA1P8AVQAeAABZACsAAJsAzwBkEwDG/wAJALj/ABkAyv8AAQCt/wALALX/AB4A0/8ATgAYAABpAGcAAAwAsf8AEwDB/wAnAOL/AFsAKgAAewB1AACfAN8AZDAA8P8AJwDj/wAQAMj/ABQAyP8AGQDO/wBMABYAAG8AdgBkIADO/wAgAM7/ACIA2v8AUAAcAABeADYAAHIAbgAAqgD3AGRLABgAAEQADQAAMADu/wBLABEAAFgAIAAAfACJAGQsAOH/ACIA1v8AKwDi/wBTAB4AAFgALgAAYwBBAABkAGAAALQAFAFkPgAKAABMABgAAFoAKQAAbQA4AACKAKAAZCYA3/8AKgDm/wAnAOb/AEcAEAAANQABAABeADsAAGsAZgAAegCBAGTDAEEBZHEAaAAAaQBeAAB8AHoAAJsAyQBkMwDx/wA1APf/ADIA9v8AVwAnAAA5AAMAAF8AOQAAcQBqAAB1AHUAFZcArgBk0wCHAWRvAG8AC4IAiwBkogDeAGRaACcAAFsAKwAAXgAxAABnAD8AAGUAUgAAXgA5AABvAGYAAHsAewBgkgCoAGSgAMMAZOkA0QFkjgCkAGSpAP0AZGYAPwAAaABEAABpAFoAAHEAagAAcQBrAAB6AHkAAH4AeQAAhgCKAGSdALoAZKIAygBkswDpAGQDAUACZL4ANgFkjQCbAGSTAKUAZJsAtABkpwDIAGSJAJwAZI8AqQBklgC2AGSdAMYAZKsA7gBksQABAWS4AB0BZM8AYAFkGwGiAmQ="}},{"n":5,"depth":80,"bba":1,"open":2.2,"icm":false,"rows":{"HJCO":"wf/T/wAq/5L+ADD/oP4ANv+n/gAm/3j+ABv/Xf4AFv9t/gAr/3/+ACX/e/4AN/+T/gBW/7P+AGn/4P4AjP9o/wBT/9v+AAEA9v8APf+j/gBQ/77+AEv/m/4AMP+K/gAs/3z+ADP/jP4AOf+M/gBE/5z+AGH/yf4Abf/1/gCb/3X/AF7/7f4Ahv8W/wAOAPH/AGT/3f4AV/+q/gA8/4P+AEP/i/4AK/+J/gAw/3f+AEL/l/4AU/+2/gB8//T+AJn/hP8Acf8B/wCB/0//AJ3/dP8ALgAuABFm/+D+AFX/xv4AUP+9/gBL/7T+AEX/lP4AS/+n/gBq/9L+AID/Lv8Aqf+e/wBK/7r+AHr/+P4AhP9W/wCa/2//AEkAVABkeP/e/gBt/8T+AF3/zP4ATP+X/gBM/5j+AG//zv4AjP8y/wCo/3//AE3/tP4Ac//a/gBr///+AIT/Xv8Aqf+l/wBLAGYAZHT/B/8AY//r/gBc/7z+AFr/sv4AZ//C/gCJ/y3/AKX/kP8AZv/e/gBq/+H+AHX/9f4Ajf9K/wCW/23/AK3/mv8AZwCQAGR3/yz/AHf/F/8Adf/s/gB8/xn/AJv/RP8A+P+n/wBf/+7+AIL/7/4AaP/0/gB//0H/AI//Wf8AmP9z/wADAIr/ALgAuwBkif8d/wCF/yP/AJT/QP8A6P9c/wAIAPv/AGH/4/4AdP/y/gBx//L+AHj/H/8Aif8W/wCe/2L/AO3/iP8ABACq/wD4AAYBZKL/cv8A9v9u/wAGAJ3/ACwARwBkdf/6/gBu/wD/AHj/Av8AkP8//wCT/xT/AKT/Wf8AAwCG/wD2/5T/AB0A7P8AXAFpAWQEAIj/AB0Aw/8AMQBuAGSF/0b/AJ3/U/8Ae/9R/wCh/2j/AKD/aP8Anf9Z/wD4/4b/ABIAp/8ALADx/wAkADEAZOUB5wFkOgAIAAA6AKUAZKD/df8A3f+E/wCn/4L/AOL/k/8ABACU/wCy/6L/AAwAp/8AJgDI/wAiACgAZEUATgBkVwCJAGTXAdwCZIYAJQFksv/1/wABAAwAZP3/HABkDAA6AGQPAN7/ABQADAAAMAArAAAzAEQAZD4AhwBkNQCmAGR6AOgAZMQAbgFkYwIeBGQ=","HJBTN":"/v8BAGQ7/5X+AEL/pP4AR/+r/gA6/3v+ADD/YP4ALv9x/gBB/4P+AD3/ff4ATf+Y/gBp/7f+AHr/4f4Anv9w/wBg/97+AAwABQAATv+l/gBf/8H+AFv/nv4AQ/+O/gBB/4H+AEj/kP4AUP+P/gBa/6H+AHP/zf4Afv/4/gCr/37/AGr/8P4Ajv8a/wAaABIAAHH/4f4AZv+s/gBP/4X+AFf/jv4AQv+O/gBI/3j+AFj/nP4AZv+6/gCM//b+AKr/jf8AfP8F/wCJ/1b/AKP/fP8ANwA9AGRz/+P+AGT/yv4AYv/B/gBf/7n+AFr/l/4AYf+s/gB7/9b+AI//M/8A8f+n/wBZ/73+AIT//P4Ajv9d/wCh/3b/AFEAaQBkhP/h/gB8/8j+AG//0f4AYv+Y/gBi/5z+AH//0v4Am/83/wD1/4D/AFz/uP4Af//d/gB4/wX/AI7/aP8A7P+v/wBVAHwAZIL/D/8Adf/y/gBw/7/+AG//uP4Aef/G/gCZ/zP/APH/kf8AdP/j/gB4/+b+AIL/+v4Al/9T/wCg/3b/APX/pv8AfACnAGSI/zb/AIn/H/8Aif/z/gCN/yL/AKr/Sv8ACQC5/wBu//T+AI//9P4AeP/7/gCM/0r/AJv/Yv8Ao/9+/wANAJT/ALsA0gBkmv8k/wCY/yz/AKT/Sf8A+v91/wAZAA4AAHL/5/4Ag//2/gCC//b+AIf/Jv8Al/8Z/wCq/2v/AAgAkP8ADgC1/wALAR4BZPX/ff8AAwB9/wATAKX/ADIAXgBkhf8A/wB//wb/AIj/CP8Anf9I/wCh/xn/AOz/Y/8ADgCS/wAJAJ//ACYAFQAAcwGBAWQRAJP/ACkAyv8AOACIAGSR/07/AKj/W/8Aiv9a/wCr/3H/AKv/b/8Aqf9i/wAKAJD/ABwAsP8ANQD2/wAtAD8AZPMB+wFkRAAbAABlAL0AZKv/e/8ABQCK/wDp/4n/AAIAmv8ADgCf/wD8/6v/ABcAr/8AMADM/wAqADIAZEoAWgBkXACXAGRCAtoCZMIAMgFk8/8BAGQNABgAZAoAKABkFwBGAGQdAAIAACIAHgAAOwA/AGQ6AFkAZEMAngBkSgDBAGSyAP4AZBABewFkzQIJBGQ=","HJSB":"NgAJAADK/+/+AND/+/4A1f8B/wDL/9j+AMT/wv4AxP/T/gDU/+L+AND/2/4A3f/2/gD3/w3/AAcANf8AHAC0/wDj/yf/AEQADQAA2P/5/gDn/xD/AOT/8f4A0//o/gDV/97+ANr/7P4A4v/o/gDo//z+AAIAH/8ACgBJ/wAmAL7/AOz/N/8ADABV/wBSABUAAPb/Kf8A7v/7/gDc/93+AOf/5v4A1f/s/gDY/9b+AOf/+P4A8/8Q/wAVAET/ACYAzv8A/P9H/wAGAJP/ABsAsf8AbgA9AAD4/yv/AOv/F/8A7f8S/wDu/w3/AOn/7/4A7v8G/wAIACf/ABUAf/8AMQDm/wDe/wv/AAMAPP8ACgCZ/wAYAKz/AIQAZQAABwAl/wADABL/APz/H/8A7f/u/gDw//j+AAoAIv8AIACA/wA1AMn/AOP/B/8AAwAh/wD7/0f/AAoApP8AIgDm/wCLAHsAAAcAU/8A//88/wD7/w3/APz/Df8ABgAY/wAdAH3/ADMA0P8A+v8r/wD+/y7/AAgAPv8AFQCP/wAaAK//ACoA2/8ApwCpAGMOAHv/AA4AYf8AEAA//wAUAGv/AC8Akv8ARwDx/wD1/z3/ABQANv8AAABC/wAQAIr/ABgAn/8AHgC4/wA9AMb/AMIAzgBkHQBi/wAbAHP/ACcAjP8ANQC7/wBUABcAAPj/Lv8ABwA5/wAHADr/AAoAaP8AFgBY/wAjAKL/ADkAwf8APwDj/wD4AA0BZC0Auv8AOwC4/wBKAOf/AHMAcwA9CQBI/wADAE//AAwAT/8AGwCK/wAfAFz/ACsAoP8APwDI/wA7ANX/AFIAHQAAOgFcAWRGANj/AFsADAAAewCaAGQSAJD/ACUAmP8ADACd/wAnAK3/ACcArf8AJACg/wA/AMb/AE0A4v8AYQAZAABfAEgAACMBxwFkcgA/AAB8AL0AZCcAuv8AOwDE/wAtAMb/ADgA1P8AQgDY/wA0AOj/AEsA6/8AXwACAABeAEQAAHoAaAAAjgCqAGRSAXACZJ8AHwFkMAAfAABHAC8AAEgASABOUwBkAGRSAB4AAFcALAAAbgBFAAB0AF0AAIAApABkdADFAGSgAPMAZMAAWgFkmwFbA2Q=","HJBB":"kABHAAAEADj/AAkARP8ADABJ/wDz/yD/AOn/DP8A8/8d/wD6/yr/APX/Jf8AAQBB/wADAFD/AA0AeP8AUAD2/wAYAGv/AIsASwAA/f8//wAMAFX/APv/Nv8A/P8w/wD5/yb/AP//NP8A+/8w/wACAEb/AA4AYv8AGQCN/wBUAP//AB8Aef8ALACU/wCKAFcAABMAa/8A9/89/wDo/yL/APP/Kv8A/f80/wDp/x7/APr/Qf8A//9U/wARAIb/AFwADgAAKQCI/wBaANP/AGYA7/8AmgByAAAUAGz/AAsAWv8ADQBW/wANAFL/APv/Nv8AAwBO/wAOAGn/ADwAwv8AaQAlAAACAE7/AB0AfP8AWgDZ/wBgAOn/AK0AogAACwBk/wACAFH/ABAAYv8A8v8z/wD4/0D/AAcAY/8AOQDD/wBYAAkAAAUAS/8ADgBh/wAiAIn/AGEA5P8AiQAkAACzALMAKC0Ak/8AIAB//wACAFH/AAAAVP8AAABa/wA0AMD/AGEAFwAAHABt/wAdAG//AB8Aff8AVQDO/wBkAO3/AH4AGAAAwgDSAGRKAL3/ADoAo/8AHQCD/wA3AKz/AEAA1P8AdQAtAAAoAID/AB0Adv8AJgCE/wBWAMv/AFsA3v8AaAD2/wBrAAAAAM0A9ABkMQCh/wA8ALb/AEYAy/8AVgD8/wCKAE8AABwAcf8AIQB7/wAdAHv/AEEAqv8AKgCX/wBcAOD/AGsA/P8AfgAdAADmAC8BZGcA/P8AWQD1/wBvACwAAKsAogAAJwCM/wAqAJT/ACYAk/8AUADM/wArAJ3/AFgA4f8AbgAHAABxABMAAJ0AWQAAAwF5AWRlABgAAHsATQAAugDOAGRRAND/AFMA1v8AVgDf/wBeAOv/AFoA6/8AUQDe/wBlAAIAAHEAGwAAkgBUAACpAIQAACoB2gFkjgCLAADIAO4AZF0A+v8AYAACAABfAAUAAGcAEgAAZQAVAABwACcAAHIALQAAegA9AACdAH0AAKkArABkxQDeAGRZAWYCZOwAPwFkjQBeAACVAG0AAJ8AfwAArgCZAACEAFkAAI0AaAAAmgB5AAClAJIAAMMA1QBk0QD3AGTeABwBZAcBdgFkkAExA2Q=","COBTN":"AQAPAGQw/5f+ADf/pv4AQP+y/gAx/4D+ACX/ZP4AI/90/gA1/4X+ADT/jf4ARf+p/gBg/8L+AHX/9P4An/+N/wBW/+D+AAwAFQBkQ/+l/gBW/8b+AFH/o/4AOP+O/gA3/4L+ADz/j/4ASP+c/gBS/6/+AGr/1v4AeP8H/wDa/5r/AGH/8/4Ahf8c/wAfACcAZGr/5v4AXv+y/gBE/4j+AE3/kv4ANv+M/gA//4X+AFD/qv4AXf/B/gCH/wf/AOf/qf8Adf8N/wCD/1f/AJ3/fv8APABTAGRu/+3+AF3/0f4AW//J/gBX/77+AFT/qv4AXP/A/gB2/+X+AI3/R/8A/P/G/wBQ/8P+AHv/AP8Ah/9c/wCd/3z/AFsAewBkff/o/gB1/9H+AGf/1f4AW/+r/gBc/7D+AHn/4v4AmP9M/wAAAJ7/AFP/vf4Adf/h/gBv/wX/AIj/av8A8P+v/wBhAI0AZHr/E/8Aa//y/gBp/9H+AGn/zP4Acv/Y/gCW/0j/APz/r/8Aa//p/gBv/+n+AHr//v4Akv9Z/wCa/3n/APf/pv8AjwC6AGSA/zj/AIT/L/8Ag/8H/wCH/zD/APP/Y/8AFAACAABl//X+AIX/9v4Abv/6/gCG/0z/AJT/Yv8Amv98/wAPAJj/AOoA8wBklP8y/wCS/zr/ANn/Wv8AAQCM/wAfADAAZGv/9/4AfP8E/wB7/wP/AIP/N/8Ak/8s/wDq/3n/AA0Aof8AEgDA/wAvAUoBZP3/lv8ACwCc/wAdAM//ADMAegBkf/8S/wB4/xP/AIL/Fv8Amv9b/wCd/y7/APn/dv8AEgCj/wANAKz/AC0ALAAEoQGkAWQZALP/ADMA8/8AQACgAGSJ/1b/AKD/Y/8Agv9d/wDu/33/AOz/fP8A2/9x/wAOAJ//ACEAwP8APgAxAAAvAFUAZCMCOQJkTwBJAAB/ANkAZOr/i/8ACACZ/wDz/5b/AAcArv8AEwCz/wABALz/ABwAxv8AOADu/wAtAFYAZEoAfABkZwC3AGR1AhgDZN4ASQFk+/8aAGQTADMAZBEAQgBkHABiAGQlACsAZCUAPwBkPABgAGQ+AHwAZE8AugBkXADWAGTXABsBZDQBlAFkDwMlBGQ=","COSB":"OwAWAADB/9b+AMf/5P4A0f/v/gDE/8H+ALz/qv4AvP+7/gDM/8n+AMr/zP4A2v/h/gD5//f+AAoAJv8AJQC+/wDe/xP/AEkAGgAA0P/f/gDj//v+AN//2v4Ay//P/gDO/8T+ANT/0f4A4P/X/gDm/+T+AAIACP8ADQA5/wAuAMn/AOf/JP8ADABD/wBZACoAAPX/F/8A6f/l/gDS/8X+AOL/zf4Azf/Q/gDS/8P+AOX/4P4A8f/4/gAYADX/AC8A2/8A/f86/wAHAIb/ABwAp/8AdgBZAAD6/x3/AOj/B/8A6/8B/wDs//r+AOn/4/4A8P/0/gAMABb/ABsAef8APAD2/wDZ//j+AAQAK/8ACwCM/wAbAKX/AI0AhgAACQAW/wAFAAH/AP3/Df8A7f/h/gDx/+T+AA0AEv8AJQB7/wBAAND/AN7/9P4AAgAO/wD7/zX/AAwAm/8AJQDf/wCRAJ8AZAkARP8A//8q/wAAAAT/AAIA/f4ACAAM/wAjAHn/AD4A4v8A+v8a/wD//xn/AAgAK/8AGACF/wAdAKf/ACsA0v8ArgDHAGQQAG7/ABMAX/8AFQAx/wAYAGH/ADUAkP8AUgAJAAD0/yv/ABQAIv8AAAAu/wATAH//ABoAlP8AHwCs/wBAAL7/AOcA8ABkIQBd/wAfAGX/ACwAif8APgDG/wBhADcAAPv/Jv8ACgAv/wAKAC//AA8AZf8AGwBT/wAoAKL/AD4AxP8ARADl/wAjATIBZDQAuv8ARADD/wBWAPb/AHsAkgBkDAA6/wAGAD3/AA8APv8AIQCC/wAlAFH/ADAAmv8ARADD/wBAAM7/AFoAIwAAbgF7AWROANn/AGYADwAAewCwAGQTAIP/ACcAiv8ADQCO/wArAKf/ACsAp/8AKQCb/wBEAML/AFMA5P8AawAqAABoAGQAACcB5AFkfgBJAAB+ANoAZCsAtv8APwC+/wAxAMD/AD4A1P8ASQDZ/wA7AOj/AFIA7P8AaQAPAABqAGcAAIUAhQBglQC/AGRYAZgCZKIAOgFkOgA6AAVRADsAAFIAXwBkXgB+AGRdAC8AAGIASAAAeQBoAACAAIoAZIAAxABkcQDgAGSiABIBZMMAeQFkoAGAA2Q=","COBB":"mwBeAAAIADX/AA4AQv8AEgBM/wD4/yD/AO7/C/8A+P8b/wD+/yf/APz/MP8ACABB/wAJAFX/ABcAgf8AYgALAAAcAGr/AJUAXQAAAAA5/wAQAFP/AP//M/8A//8r/wD8/yD/AAIALv8AAQA3/wAIAEH/ABMAZP8AIwCU/wBmABIAACQAef8ALwCR/wCXAG0AABgAa/8A+/87/wDr/x//APb/Jf8AAAAu/wDu/yT/AAAAPf8ABABW/wAaAI3/AG8AJAAALwCM/wBgANb/AG0A8f8AqACdAAAaAHD/ABEAXf8AEwBX/wASAFP/AAQAQv8ACwBQ/wAVAHH/AEkA0f8AfQA9AAAIAFD/ACEAe/8AYADa/wBpAPD/ALkAvQBkEQBl/wAHAFL/ABYAYv8A+f8//wD//0D/AA8AbP8ARgDS/wBrACEAAAoATP8AEgBf/wAnAIf/AGkA6f8AkQApAADAAM4AZDMAlP8AJQB+/wAKAF7/AAkAV/8ACgBn/wBCAND/AHYALQAAIQBt/wAhAGz/ACMAe/8AXADS/wBsAPL/AIUAGwAAzgDuAGRRAL//AEQAtP8AJgCG/wBAALn/AE4A3/8AiAA/AAAtAID/ACEAcv8AKwCB/wBdAM7/AGIA4P8AbwD4/wByAAMAANsAEwFkOQCv/wBEALf/AFIA3f8AagASAACeAGkAACQAf/8AKACF/wAkAIX/AEsAuv8AMwCm/wBmAPL/AHYADgAAhwAtAADzAFQBZHMACwAAaQAWAACDAEUAALsAzABkLwCP/wAxAJP/AC0Akv8AWwDS/wA0AKH/AGMA6P8AeAAMAAB6ABYAAKkAaQAADAGZAWRzACoAAI0AUgAAxgDmAGRZANn/AFoA3P8AXQDj/wBoAPf/AGUA+P8AXQDu/wBvAA8AAH4ALgAAogB2AAC3AK4AADEB9QFknwCfACXVAAsBZGkACAAAagANAABqABAAAHQAIgAAcgAmAAB+ADkAAIEAOgAAjQBQAACxAKsAALoAxgBk1QD6AGRfAYwCZPYAVgFknwByAACnAH0AALEAkAAAwgC9AACYAGwAAKIAjgAArQChAAC5AL8AZNIA+QBk3QAWAWTqADkBZBABjwFkkgFQA2Q=","BTNSB":"PgAmAAC7/9f+AMD/4/4Axv/q/gC8/77+ALT/qP4Atf+3/gDE/8r+AMb/1v4A1f/4/gD9/xL/AA0AQP8ALgDd/wDU/xb/AE0ALQAAyf/i/gDY//3+ANT/3v4AxP/T/gDG/8f+AMv/2P4A2P/n/gDg/wD/AAUAKf8AEQBW/wA4AOj/ANz/Jf8ACwBK/wBfADcAAOX/Fv8A3v/n/gDN/8f+ANf/z/4Ax//V/gDP/8/+AOD/+P4A+P8U/wAeAFL/ADoA+v8A9v85/wAFAIr/ABsAqv8AgABwAADu/xv/ANz/B/8A3v8A/wDg//7+AOD/8P4A7v8N/wAQADb/ACEAm/8ASAAQAADP//f+AAIAMf8ACgCQ/wAZAKb/AJwAqABkCAAa/wADAAT/APr/E/8A5P/v/gDz//7+ABEAMv8ALACf/wBMAPP/ANP/9f4AAQAW/wD2/zv/AAoAnf8AJQDl/wB5AL0AZAcASf8A/v8z/wD//xT/AAIAGf8ACwAp/wArAKD/AEkABgAA8/8c/wD9/yD/AAYAMP8AFgCI/wAcAKr/ACwA2v8A1QDoAGQQAHn/ABYAdf8AGgBU/wAfAIr/AEAAwP8AXwAyAADn/zD/ABQALv8A//82/wASAIb/ABsAnP8AIAC3/wBCAMv/ABEBGQFkJwB8/wAmAI//ADcAuf8ASwDp/wBuAHgAZPn/NP8ADQBD/wAMAED/ABEAdv8AHgBl/wArALb/AEQA3P8ATAAFAABXAV8BZD8A6f8AUADu/wBkACQAAHgAsABkDwBU/wAJAFv/ABMAWv8AJQCg/wApAG//ADUAu/8ATQDo/wBKAPj/AGcAZQAAowGpAWRbAPj/AHQAPgAAdADKAGQYAKH/AC0Arv8AEgCu/wAzAMj/ADIAx/8ALwC9/wBPAO3/AGAAEAAAeABZAABjAI4AZEABEwJkjQB2AADlAPMAZDEA0/8ARwDf/wA4AN//AEYA9v8AUgD8/wBEAA8AAF8AGgAAdwBAAABmAJUAZHwAsgBkkgDnAGR0AcACZLEATgFkRABbAGRcAG8AZFsAgQBkXQCkAGRqAFsAAGsAewBkfQCZAGR8ALEAZIUA5ABkfwD7AGQbASsBZNMAjwFktAGGA2Q=","BTNBB":"pgBvAAAOACX/ABMAMP8AFgA2/wD8/wv/APL/9f4A/P8I/wAFABn/AAYAKP8AFwBI/wAaAF//ACgAif8AdQAqAAAiAF7/AKAAcwAABgAq/wAWAEP/AAQAI/8ABgAe/wADABT/AAoAJf8ADQA2/wAYAE7/ACYAdf8ANQCh/wB5ADMAACkAbP8ANwCK/wCgAIUAAB0AWf8AAAAp/wDx/wv/APz/Fv8ACAAj/wD4/xz/AA8ARf8AFQBg/wAsAJj/AIMARgAANAB9/wBnANP/AHMA7/8AsgCvAAAeAF7/ABcATP8AGABI/wAaAEj/AA4APf8AGwBa/wAoAID/AF8A6f8AkwBhAAAMAD3/ACgAcv8AZwDZ/wBuAOv/AMYA2wBkFwBY/wANAET/AB4AWv8AAwA5/wAOAEr/ACEAe/8AXADr/wCBAEkAAA8APP8AGQBV/wAuAH//AHAA6P8AmQAvAADNAO8AZDoAkP8ALgB7/wAVAFz/ABgAY/8AGwBz/wBZAOn/AIkAUgAAJwBi/wAoAGX/ACoAc/8AYwDP/wBzAPL/AI4AIwAA3QAXAWRcAMX/AFQAw/8AOQCd/wBZANv/AGoABwAAnACQAAA1AHv/ACoAb/8AMwB+/wBmANH/AGsA5P8AeQACAAB8AA0AAOwAQwFkTADF/wBbANz/AG0ACAAAhgBAAACxAMAAZC8Af/8ANACK/wAwAIj/AFgAw/8AQACq/wB0AAEAAIUAIwAAmgBNAAAEAYUBZIwAOAAAgQA7AACcAGwAAMkA9QBkPwCd/wBCAKb/AD0Aov8AbQDr/wBFALT/AHUABQAAjQAvAACRAEEAAMAAmgAAGwHEAWSJAEwAAKQAlgAA0gAJAWRtAPH/AG8A+P8AcQAAAAB9ABQAAHkAFAAAcQAKAACIADYAAJgAXAAAuQCsAADNANMAZD4BFwJktAC6AGTeACcBZHwAHgAAfwAmAAB/ACkAAIoAPwAAiQBDAACXAFoAAJwAZQAAqAB/AADJANYAZNAA6wBk6QAbAWRoAZwCZP0AbQFkswCiAAC6ALEAAMUAxQBk1wDnAGStAKgAALUAuQBkwQDYAGTLAPEAZOAAIwFk6AA6AWTzAFYBZBcBpgFkkwE8A2Q=","SBBB":"zADdAGQxAMP/ADgAzv8APQDW/wAfALD/ABMAn/8AIgC5/wAtAMj/ADAA1P8ARQDq/wBSAPn/AGUAHQAArACoAABIAPL/AMkA3wBkKwDJ/wA+AOH/ACoAxf8AKwDC/wAqAML/ADQA0/8AOADg/wBHAO//AGAACwAAdQAwAACwALAAIFEA//8AXwAXAADLAOoAZEcA9P8AJgDM/wATALT/ACMAxv8AMgDT/wAhAMz/AD4A6f8ATgD9/wBsACsAALkAvQBkXQAPAACRAFEAAJ0AZwAA2wAIAWRJAPr/AEAA7P8ARADx/wBIAPT/ADwA6v8ATQD9/wBkABkAAJ4AagAAxgDVAGQyANv/AFEABgAAkgBWAACaAGYAAOwAJgFkPwD0/wA3AOz/AEwAAQAAMADm/wBAAO7/AF0AEwAAmwBmAAC1AMIAZDUA2/8AQADw/wBYABMAAJoAZAAAvwCWAADyADgBZGgAKQAAXwAdAABFAAUAAE0AAwAAWgAOAACZAGMAAL0A0QBkUQACAABTAAQAAFYAEQAAkQBYAACgAHEAALgAlgAAAAFdAWSQAFoAAIgAWAAAcgA4AACZAGUAAKYAegAAygDtAGRhABgAAFcADwAAYgAcAACVAFwAAJsAagAApwCBAACuAJAAAAsBggFkfwBaAACUAGcAAKoAgAAAvgC+AEzaAAgBZF0AGwAAYwAkAABgACQAAIkAUgAAcQBAAAClAIEAALYAtgBByADUAGQcAccBZL8AvwAAugC6ADPPAOQAZOwAMAFkbwAuAAB0ADYAAG8ANQAAnwBsAAB6AEMAAKkAgAAAwQC7AADEAMgAZOsABwFkLQH9AWTAAMQAZNUA7wBk8wBFAWSjAGsAAKYAcQAAqQB4AAC1AJIAALMAjwAArQCGAADCALwAAM4A1gBk6AAGAWT3AB0BZEcBUwJk4gAJAWT7AGUBZLYAkAAAuQCWAAC5AKgAAMQAvwAAwwDBAADPANIAZNIA3QBk2wD0AGT0ACMBZPkALgFkDAFPAWRjAbACZBIBogFk4AD5AGTnAAQBZPAAEwFk/QAqAWTbAP0AZOIACwFk6QAhAWTvADIBZP4AVQFkBQFpAWQMAYYBZCUBzAFkfAEDA2Q="}},{"n":6,"depth":40,"bba":1,"open":2.35,"icm":false,"rows":{"LJHJ":"vv+e/wAM/5X+ABP/of4AGP+t/gAJ/4z+AP/+dv4A9v54/gAN/4X+AAb/hf4AF/+d/gA3/7r+AEz/6v4AcP9u/wA5/93+AOP/sv8AIv+2/gA1/8z+ADH/sf4AFf+e/gAP/4X+ABX/kv4AHP+X/gAm/6n+AEP/y/4AT//6/gCP/3v/AEP/7P4AcP8S/wD//8L/AEv/6/4AP//K/gAi/6z+ACf/nf4ADf+T/gAT/5L+ACL/rP4ANP/H/gBg/wH/AJP/h/8AWf///gBo/zP/AIb/VP8AHADw/wBO//X+ADz/3/4ANP/J/gAv/7v+ACj/pv4ALf+9/gBM/93+AGP/Iv8AwP+b/wAv/9H+AGT/Av8AbP86/wCF/1r/ADgAGwAAZP/4/gBV/9v+AEP/1P4AMv+1/gAv/7T+AFP/3v4AcP8n/wDF/4f/ADP/xv4AXv/r/gBS/wn/AG3/SP8Alf91/wA3AEIAZFv/BP8ASv/v/gBD/9P+AD7/z/4AS//Z/gBu/yr/ALr/k/8ATP/X/gBR/93+AFz/9v4AdP8w/wB+/0v/AJf/bf8AXwBfAE1c/xD/AFz/Av8AWf/x/gBe/wn/ALH/Nf8A1f+f/wBE/+D+AGv/6f4ATv/s/gBl/yH/AHf/Of8AgP9T/wDg/2L/AI4AjwBicv8Y/wBr/xz/AIf/LP8Ay/9Y/wDn/7n/AEf/3v4AXP/u/gBY//L+AF7/C/8Ac/8V/wCJ/0X/ANz/Xv8A8f+A/wC/ANYAZMP/UP8A3P9N/wDv/4D/ABgAGQA0Wv/0/gBT//3+AFv/BP8Adv8q/wB7/xX/AIz/Qv8A6f9f/wDk/3X/ABAApf8AJAEsAWTs/2T/AAsAr/8AFABJAGRn/yL/AIL/Mf8AW/8y/wCF/0j/AIX/Sf8Ag/9D/wDj/2L/AAAAfP8AHACt/wAUAMr/AKoBqgFjKAAMAAArAH4AZIX/Vf8A4P9j/wCk/2b/ANz/dv8A7/95/wDT/4P/APj/g/8AEwCg/wARANj/ADcADQAAVgBVABSBAogCZIUA+wBkx//G/wDv/9X/AOz/4v8A//8KAGT9/9X/AAEA5P8AHAD4/wAkAA0AACgAVABkFQB7AGR2ALkAZN4ANgFk8QLvA2Q=","LJCO":"s/+n/wAk/5n+ACv/pv4AMP+y/gAj/5H+ABn/e/4AEv99/gAn/4r+ACL/i/4AMv+k/gBR/8H+AGL/7/4Ahf90/wBN/+H+AO3/vP8AOf+6/gBK/9D+AEj/tv4ALv+j/gAp/4r+AC//l/4AN/+c/gA//7D+AFz/0/4AZv8A/wCT/4D/AFf/8P4AgP8W/wAJAND/AF7/8P4AVP/O/gA7/7H+AD//ov4AKP+Z/gAu/5f+AD3/tP4ATv/Q/gB1/wb/AJL/jf8Aa/8D/wB5/zj/AJX/Wf8AJgAPAABj//n+AFL/5P4ATP/O/gBI/8H+AEL/q/4AR//E/gBl/+b+AHj/KP8Aof+h/wBG/9X+AHX/Bv8Afv9A/wCV/17/AEIANAAAd//8/gBq/9/+AFv/2f4ATP+5/gBK/7z+AGz/5v4Ahf8u/wCi/43/AEn/yv4AcP/v/gBn/w7/AH//Tv8ApP96/wBDAE8AZHH/Cv8AYf/1/gBb/9j+AFj/1v4AZP/h/gCD/zH/AJ3/mv8AYP/b/gBl/+H+AHD/+v4Ahv81/wCQ/1D/AKf/cv8AZgBtAGRy/xb/AHP/CP8Acf/4/gB3/xL/AJL/PP8A7f+m/wBZ/+X+AH3/7v4AY//x/gB5/yf/AIr/P/8Ak/9Z/wDB/2j/AI8AnwBkh/8d/wCB/yT/AI7/Nf8Anf9f/wD//8X/AF3/4/4AcP/y/gBu//f+AHP/Ef8Ah/8Z/wCb/0r/ALz/Y/8A+f+C/wDbAOYAZJ//Wf8A2/9c/wD8/4j/ACUAJQBQb//7/gBp/wT/AHL/C/8Aiv8x/wCP/xz/AJ//Sf8A8P9m/wDn/3z/ABgAsP8ALgE/AWT6/3H/ABUAuf8ALABYAGR8/yv/AJX/Of8Ac/87/wCZ/1D/AJn/Uf8AmP9M/wDr/2r/AAoAh/8AJAC1/wAdANL/AK0BvAFkMwACAAApAIwAZJf/W/8Ar/9p/wCd/2z/AK//fP8A/P+A/wCp/4r/AAIAi/8AHQCo/wAaAN7/AEAAFAAAXgBdAAhsAp0CZHEABgFkqv/M/wD8/9z/APv/+f8ACwAPAGIJANz/AAwA6/8AJgD+/wAvABwAADwAYABkJgCKAGRjAMgAZKkAQQFkRALrA2Q=","LJBTN":"+P+4/wA6/6P+AED/sP4ARv+8/gA6/5v+ADD/hf4AK/+I/gA9/5X+ADr/lP4ASv+q/gBm/8v+AHX/9v4Al/97/wBe/+r+AAUAzf8ATf/D/gBd/9n+AFr/v/4AQ/+t/gA//5T+AEX/ov4ATv+l/gBX/7b+AHD/3f4Aef8H/wCk/4j/AGf/+f4AjP8e/wAVAOb/AG//+f4AZv/W/gBP/7r+AFT/rP4AP/+k/gBG/6H+AFX/uv4AZP/a/gCH/w3/AKP/lf8Aef8L/wCG/0H/AKD/Yv8AMgAQAAB0/wP/AGX/7v4AX//Y/gBc/8z+AFj/tf4AX//K/gB5/+/+AIr/Mf8A6f+p/wBY/9/+AIP/Dv8Ai/9J/wCg/2j/AE0ASgAAhf8F/wB6/+j+AG3/5P4AYf/D/gBh/8L+AH7/8P4Alf82/wDs/5b/AFz/1P4Afv/3/gB3/xj/AI3/WP8Arf+F/wBJAGMAZID/FP8Acv8A/wBv/+L+AG7/3P4AeP/r/gCU/zn/AOT/pP8AcP/k/gB1/+r+AH//A/8Ak/8//wCc/1v/AMP/ff8AZwCDAGSC/yH/AIT/Ev8AhP///gCI/x3/AKL/RP8A/f+v/wBq/+/+AIv/9/4AdP/8/gCI/zL/AJb/Sv8An/9k/wAFAHL/AI8AtwBklv8m/wCT/yr/AJ//QP8A6/9o/wAPAOP/AG//7P4AgP/7/gB//wD/AIT/G/8Alv8i/wCn/1T/AAEAbP8ACQCM/wDTAPwAZNr/X/8A/P9n/wAKAJH/ACsANABkgv8B/wB8/wr/AIT/Ef8Amv83/wCf/yH/AK3/T/8ABgBt/wACAIL/ACEAuv8ANgFSAWQHAHz/ACIAvv8AJgBpAGSM/zX/AKP/Q/8Ahf9G/wCo/1v/AKj/XP8Apv9W/wACAHT/ABUAlP8ALgDA/wAoANz/AK0ByQFkPQACAABKAJwAZKX/Yv8A/v9w/wCr/3T/APz/hP8ABwCL/wDz/5P/AA4AlP8AJwCw/wAlAOb/AEkAGAAAZQBlAEYQAqECZKcAEwFk7f/U/wAJAOT/AAkAAAAAGAAXADEWAOT/ABkA8/8AMgAGAAA6ACwAADEAbgBkLACaAGSNANYAZPIATAFkmALeA2Q=","LJSB":"LwDr/wDA//L+AMb//v4Azf8J/wDC/+3+ALr/2/4At//e/gDJ/+f+AMX/6P4A0v///gDq/xP/APn/Qf8AFgC+/wDa/y//ADwAAAAAz/8P/wDf/yL/AN3/C/8Ay//+/gDK/+f+AND/8/4A2P/2/gDd/wn/APX/I/8AAABR/wAeAMn/AOL/Pf8ABgBc/wBMABIAAO7/Pv8A5f8g/wDT/wr/ANz//P4Ay//1/gDO//T+ANz/Dv8A5v8i/wALAFb/ACAA1v8A9f9M/wABAH7/ABYAnP8AZwA4AADz/0f/AOT/N/8A5P8j/wDl/xj/AOD/Bf8A5f8c/wACADX/AAwAdv8AKgDn/wDW/yf/AP3/T/8ABACH/wAVAKH/AH0AXQAAAwBJ/wD8/zD/APL/Lf8A5P8R/wDl/xb/AAQANf8AFgB7/wAsANf/ANv/Hv8A/f88/wD0/1v/AAcAlv8AHwC+/wCDAIMALAEAWP8A9v9H/wDx/yz/APD/Lf8A+f8y/wAUAH//ACkA3v8A8f8r/wD2/zD/AP//R/8ADwB9/wAUAJf/ACQAtv8AnwCfAFwFAGX/AAcAV/8ACABK/wAMAF//ACQAiv8AOQDz/wDr/zX/AAwAOv8A9/9B/wAKAHP/ABIAiP8AFwCf/wA1AKn/AL4AyQBkFgBp/wATAHP/AB4Af/8AKwCt/wBIAAkAAO7/Mv8AAQA//wAAAET/AAUAXf8AEQBj/wAeAJD/ADIApf8AOQDE/wD3AAoBZCgAo/8AMwCg/wBAAND/AGcATwAAAQBI/wD7/1L/AAQAWP8AFgB6/wAZAGb/ACQAkP8ANwCq/wA0AMH/AE4A7/8A7QBZAWQ7AL//AFQAAgAAbgCPAGQJAHH/AB0AfP8ABACD/wAhAJP/ACAAlf8AHQCQ/wA3AKv/AEYAyP8AWgDo/wBVAAgAABwBwwFkbAAzAABsAL0AZB4An/8AMgCr/wAkALH/ADEAvv8AOgDE/wArAM//AEEA1f8AVgDo/wBVABwAAHQATAAAiwCPAGRQAWgCZJQAHAFkKAAPAAA/ABsAAEAAKQAATABEAABKABwAAEwAKwAAYwA8AABqAEwAAHYAjABkbgC5AGSSAO0AZLUATwFknAF2A2Q=","LJBB":"gwAcAAADACv/AAgAN/8ADQBC/wD4/yb/AO//Fv8A9P8Z/wD6/yH/APj/Iv8AAgA6/wAEAEz/AA4Ad/8ATgDy/wAYAGT/AIMAMgAAAgBH/wAQAFn/AAEAQv8AAAA3/wD6/yL/AP//Lf8A/v8v/wAEAEP/AA4AW/8AGQCH/wBRAPz/AB8Acf8AKwCO/wCHAEsAABgAc/8AAQBW/wD0/0L/APj/NP8A/v8w/wDx/y3/AAAASP8ABABb/wAUAIv/AFkACgAAKACA/wBRALH/AF0Azf8AlgBmAAAbAHz/ABMAbf8AEABa/wAPAFD/AAEAPf8ACQBW/wASAG3/ADYArP8AZAAaAAAJAF7/ACEAgv8AUgC5/wBbANL/AKYAlgAAFAB9/wAJAGX/ABMAY/8A+/9J/wD//1D/AAwAbP8AMwCw/wBVAAsAAAoAVf8AFABv/wAmAJD/AFoAyf8AegDv/wCsAK8AZCsAjf8AIQB9/wAJAGP/AAgAZf8ABwBq/wAwALT/AFoAFwAAGQBg/wAbAGX/AB8Ae/8ATACw/wBZAMn/AG8A5/8AugDKAGQ/AJr/ADMAjP8AHQCB/wAwAJb/ADgAvv8AagAoAAAjAGv/ABwAbf8AJAB2/wBMAKj/AFEAu/8AXQDS/wBeANn/AMsA8QBkMACc/wA4AKn/AEAAtf8ATQDh/wCAADwAABsAZ/8AIABz/wAeAHn/ADwAkv8ALACV/wBUAML/AF4A1P8AcADz/wDlAC4BZFwA1/8ATwDU/wBjABEAAKAAgQAAJAB+/wAoAIj/ACYAjv8ASQCv/wAsAJr/AFAAw/8AYADc/wBnAPP/AIsAHwAAAwF7AWRaAPT/AHUANwAAtADBAGRFAKb/AEgAsP8ATAC6/wBVAMf/AFEAyP8ASgDE/wBZAN3/AGYA+f8AgAAdAACUAEIAACoB3gFkigCCAADFAOsAZFAA0f8AUwDb/wBUAOP/AFwA7/8AWwD1/wBkAAIAAGQABgAAbgAfAACNAEsAAJ0AeAAAuQC5AFFaAXECZOoAPQFkggBAAACIAEwAAJIAWgAAnwBsAAB8AEwAAIIAWwAAjABpAACaAHkAALcAuABjyQDoAGTaABYBZAIBawFklQFaA2Q=","HJCO":"w//B/wAm/6P+ACz/sP4AMv+3/gAj/5b+ABf/fv4AEv+H/gAl/5H+ACL/k/4ANP+r/gBV/87+AGf/AP8Ajf+C/wBR/+z+AAAA0/8AO//C/gBO/9T+AEn/uv4ALf+k/gAp/5L+AC7/nP4AN/+i/gBB/7X+AGD/3v4Aa/8P/wCd/4//AFz//P4Ah/8h/wAPAPv/AGP/9f4AV//T/gA7/7T+AEL/rf4AJv+d/gAu/5/+AED/uf4AUf/a/gB7/xb/AJr/mf8AcP8K/wB//z3/AJ3/YP8AMQAvAABl//n+AFT/4v4ATv/S/gBI/8H+AEP/rf4ASf/D/gBp/+v+AH7/M/8Aq/+u/wBI/9z+AHr/Df8Ag/9G/wCb/2D/AE8AUAAsef///gBu/+f+AFv/3P4ATP+9/gBL/73+AG//7v4Ai/87/wCr/5r/AEz/0P4Ac//1/gBr/xP/AIT/Tf8Aqv9+/wBQAGMAZHX/Ef8AYf/3/gBc/9v+AFr/1/4AZv/n/gCI/z3/AKf/p/8AZf/p/gBq/+z+AHb/Bv8Ajf87/wCX/1n/AK//ev8AcQCMAGR1/x7/AHj/Ev8Adv8A/wB8/x7/AJr/Tv8A9f+5/wBb/+3+AIH/9/4AZv/5/gB9/yn/AI3/RP8Al/9c/wD//3P/ALkAvQBkiv8j/wCF/yX/AJP/Pf8Apf92/wAIAAgAFWH/7v4AdP/8/gBy/wH/AHf/FP8Ai/8h/wCf/1D/AL3/b/8A//+J/wD0AAwBZKT/Y/8AtP90/wAFAKj/AC4ATABkdf8F/wBu/wv/AHj/Ev8Aj/8z/wCU/yH/AKb/Tf8AAABw/wC//3//ABwAwP8AUAFkAWQBAIv/ABwAz/8AOABxAGSE/zj/AJ7/Rv8Aev9G/wCh/1f/AKD/W/8Anv9U/wDq/3f/AA0Akv8AKwDP/wAmAO3/ANgB2wFkOgAnAABEAKoAZJ//bP8Auf96/wCm/3z/ALj/if8AAACP/wCx/5b/AAgAm/8AIwDA/wAkABcAAEoAPAAAZQB1AGSaAscCZJAAJgFktP/Z/wABAAAAA/7/DABkDgAhAGQOAOb/ABMACQAAMAAmAAA2AEcAZEgAhgBkQACkAGSCAOcAZM8AYwFkfQIPBGQ=","HJBTN":"/v/N/wA6/6P+AEH/sf4AR/+4/gA5/5b+AC//gP4ALP+K/gA9/5L+ADv/lf4ATP+s/gBp/9D+AHr/Af8Aof+H/wBh/+3+AAwA3/8AT//C/gBf/9T+AFv/uf4AQv+m/gBA/5T+AEX/nf4AT/+k/gBZ/7b+AHP/4P4Af/8Q/wCv/5T/AGv//P4Akv8h/wAbAA8AAHP/9f4AaP/S/gBQ/7X+AFf/rv4AP/+f/gBH/6D+AFj/uv4AZ//d/gCN/xb/AK7/oP8Afv8K/wCL/z//AKb/Yv8AOwA2AAB1//n+AGb/4/4AYv/U/gBd/8L+AFr/rv4AYf/E/gB8/+3+AJD/Nf8A7v+0/wBa/9z+AIb/DP8Aj/9J/wCk/2L/AFcAWgBkh////gB9/+j+AG7/3v4AYf++/gBi/77+AIH/8P4Am/8+/wDw/6D/AF3/0v4Agf/1/gB6/xb/AJD/Uf8Asf+C/wBVAHQAZIT/E/8Ac//5/gBw/93+AG//2P4Aef/p/gCZ/z//AO7/qf8Adf/q/gB5/+7+AIX/CP8Amf8+/wCi/13/AO7/fv8AeACdAGSG/yL/AIn/F/8Aif8D/wCO/yP/AKv/Uv8ACADs/wBt/+/+AI//9/4Ad//7/gCM/yz/AJr/R/8Ao/9g/wAJAHb/ALMAzQBkmv8m/wCX/yn/AKT/Qv8A4/97/wAaABsAMXP/8P4AhP/9/gCD/wP/AIj/F/8Amf8i/wCr/1P/AAYAc/8ACgCO/wACARwBZO//aP8AAQB6/wATAK//ADYAYQBkhv8G/wCA/wz/AIr/FP8An/81/wCj/yL/ALL/T/8ACwBz/wAFAIP/ACUAxf8AYgF7AWQPAJL/ACoA0/8AOgCKAGSS/z3/AKr/Sf8Aiv9L/wCu/1v/AK3/X/8Aq/9X/wAIAH3/ABgAmP8ANQDT/wAxAPL/AN8B7gFkRgAZAABnAMMAZKz/bv8AAgB8/wCz/3//AP//i/8ACgCU/wD2/5r/ABMAoP8ALgDC/wAwACEAAFMARgAAawCAAGRyAtACZMkAMwFk8f/1/wAQAAUAAA4AFQBjHAAqAGQdAPP/ACIAGQAAPQA7AAE/AFkAZEkAmgBkTAC9AGSyAPwAZBYBcAFkwgIFBGQ=","HJSB":"NAAAAAC4//H+AL7//v4Axv8E/wC5/+b+ALL/0/4Asf/d/gDB/+P+AL3/5v4Azf/7/gDo/x3/AAAASv8AGQDI/wDW/zH/AEIAEgAAyP8N/wDb/xv/ANf/A/8Awv/0/gDF/+X+AMn/7f4A1P/x/gDa/wP/APb/K/8AAwBY/wAjANP/AN//P/8ABwBd/wBSACcAAOr/OP8A4P8Z/wDK/wH/ANr/+/4Awv/w/gDG/+/+ANj/CP8A4/8p/wAOAFz/ACQA3/8A8/9K/wABAHv/ABcAmv8AcABPAADu/zz/AN//Kf8A4P8c/wDg/w3/ANz/+v4A4f8Q/wADADf/AA8Aev8AMADy/wDP/yT/AP3/S/8ABQCF/wAVAJr/AIcAdAAAAwA//wD9/yz/AO7/Jf8A3/8J/wDh/wz/AAMAOf8AGQCB/wAzANb/ANf/Gf8A+/82/wDx/1b/AAYAjf8AIAC5/wCMAJMAZAIAVf8A9P8//wDt/yT/AOz/Iv8A/f80/wAXAIT/ADAA4/8A8P8u/wD2/zH/AAIASf8AEQB5/wAWAJf/ACcAtv8ApQC6AGQHAGT/AAkAV/8ACgBH/wAOAGj/ACkAlP8ARgADAADo/zT/AA4AN/8A9v8//wAKAGv/ABIAg/8AGACb/wA5AKv/AOEA6ABkFgBk/wAUAGr/ACEAhP8AMAC9/wBWACsAAOz/M/8AAQA9/wABAEP/AAUAV/8AEQBf/wAfAI3/ADYAp/8AOwDB/wAgAS4BZCoApP8AOAC3/wBKAO7/AHQAjABkAwBI/wD9/0//AAYAVv8AFwBy/wAbAGD/ACcAi/8APACq/wA3ALr/AFEA8/8AcgF9AWRDANb/AFwAEgAAfAC1AGQMAH7/ACAAh/8ABgCN/wAkAJj/ACIAnP8AHwCW/wA8ALb/AEoAz/8AYQADAABeACMAAMUB4QFkdQBKAAB2ANsAZCEAq/8ANgC2/wAoALr/ADQAxf8APgDN/wAvANf/AEcA2/8AXQD5/wBgADwAAH0AYAAAlQCkAGRdAZMCZJ4APAFkLwAkAABHACUAAEcAPgAAVABUAGNSACQAAFcAMwAAbwBQAAB3AHsAZIMAugBkegDeAGScAA0BZMAAbwFkrQGaA2Q=","HJBB":"kQA7AAAKADb/AA8AQv8AEgBH/wD9/yv/APT/GP8A/P8j/wAAACj/AP7/K/8ACQBA/wANAF//ABkAiv8AXAAIAAAgAHH/AI8ATQAACABP/wAUAFz/AAUARP8ABQA4/wABACn/AAUAMf8ABAA1/wAKAEf/ABcAa/8AIwCZ/wBgABEAACYAfv8AMwCY/wCSAGMAAB0Ad/8ABQBZ/wD4/0P/AP//Pf8ABAA1/wD3/zT/AAYATP8ADABs/wAeAJv/AGgAHQAALgCH/wBXALf/AGQA1P8AoQCPAAAeAHr/ABYAaf8AFQBd/wASAE//AAUAPf8ADQBT/wAYAHf/AEAAuf8AcwAvAAAPAGT/ACYAh/8AWQDB/wBfANT/ALIArgABGAB7/wAPAGn/ABcAZf8A//9L/wAEAE7/ABMAeP8APgC//wBlAB4AABAAWv8AGQBy/wAsAJT/AF4Ayf8AgADz/wC5AMMAZDIAkv8AJQB+/wAOAGT/AA0AY/8ADgB0/wA7AML/AG8AJwAAIgBs/wAjAG7/ACcAhf8AUwC1/wBhANH/AHcA7v8AyADmAGRIAKL/ADwAlf8AJgCG/wA7AKf/AEUA0v8AgQBCAAAqAHP/ACIAc/8AKgB9/wBRAKj/AFcAv/8AYwDV/wBnAOL/ANYAEAFkNgCg/wA/AKj/AEgAwv8AXQD8/wCXAGwAACIAcv8AJwB7/wAlAIH/AEEAlf8AMQCb/wBaAMf/AGgA3/8AdwD4/wDyAFMBZGYA4f8AXgDy/wB5ADMAALcAxABkLQCG/wAwAI7/AC4AlP8ATwCv/wAyAJz/AFYAxf8AagDi/wBtAPP/AJUAKgAADgGdAWRqABMAAIYATgAAxgDtAGRQALv/AFIAwv8AVgDM/wBcANT/AFkA2P8AUgDS/wBkAO//AG8ABgAAjgA7AACkAGEAADIB9wFkmACYACvVAA8BZF0A5/8AYADv/wBgAPb/AGcA//8AZgAGAABvABIAAHIAGgAAfQA2AAChAHMAAK0ApQAAxgDTAGRgAYsCZPcAXwFkkQBWAACYAGEAAKAAbQAArQB/AACMAF0AAJYAdgAAowCPAACwAK4AAc0A7gBk2wASAWTpADkBZA4BjAFkmAFpA2Q=","COBTN":"AADV/wA0/5f+ADv/pP4AQ/+v/gA0/43+ACj/dP4AJv9//gA4/47+ADb/kv4ASP+p/gBl/8r+AHr/BP8ApP+T/wBc/+L+AA4A//8ASP+z/gBb/8v+AFb/sf4AO/+Z/gA6/4n+AED/lv4AS/+g/gBV/7H+AG//2P4Aff8Q/wCx/5//AGf/8v4Ajv8Y/wAgACEAYnD/7P4AZP/J/gBK/6j+AFL/pP4AOv+W/gBC/5n+AFX/tP4AYv/S/gCN/xj/ALH/rP8Ae/8G/wCJ/zj/AKX/XP8APgBLAGR0//X+AGL/3f4AX//P/gBb/8L+AFj/r/4AX//E/gB7/+v+AJH/Pf8A+P/E/wBV/9T+AIP/Bv8Ajf9A/wCk/2D/AFwAcQBkhP/7/gB8/+b+AGz/3v4AX//A/gBg/7/+AH//8P4Anf9H/wD9/6v/AFj/yv4AfP/t/gB2/wv/AI7/TP8A4v9//wBcAIoAZIH/EP8AcP/4/gBu/+D+AG7/2/4Ad//s/gCb/0v/APj/4/8Acf/m/gB1/+f+AIL/AP8Amf88/wCh/1v/APD/fv8AggC3AGSG/yP/AIn/HP8Aif8H/wCM/yT/AK7/X/8AEgALAABq/+3+AI3/9v4AdP/2/gCM/y7/AJr/Sf8Aov9g/wAMAHv/AMsA7ABkm/8u/wCY/y//AKX/Tf8A/f+O/wAfADMAZHD/8f4Agv/9/gCB/wH/AIj/G/8Amf8n/wCr/1r/AAoAfP8AEACY/wAeAToBZPf/cv8ACACK/wAbAL3/ADkAdgBkhf8H/wB+/wr/AIj/Ef8AoP85/wCk/yf/AO7/V/8ADwB7/wAJAIv/ACsAz/8AggGUAWQWAJ7/ADEA3f8APwCdAGSP/zj/AKj/Rf8Ah/9C/wCt/1z/AKz/Yf8Aq/9d/wALAIL/AB4ApP8APQDk/wA5AB0AAAECDwJkTwAvAAB7ANwAZK3/dP8ABACA/wDq/4L/AAMAlv8ADwCg/wD9/6b/ABoArf8ANwDW/wA3ADYANVoAXABjcwCQAGRnAvYCZN4ARgFk9/8EAGQWABcAQRQAJABkIgA9AGQmACAAACcAOABkQQBZAGRFAHUAZFAAsABkWADQAGTMABcBZCoBhwFk9AIaBGQ=","COSB":"OQAHAAC4/93+AL3/6f4Axf/0/gC6/9T+ALL/wP4Asv/M/gDC/9b+AMH/3f4Azv/w/gDl/w7/AAUAR/8AIQDR/wDS/yD/AEgAGQAAxv/2/gDW/wv/ANP/8f4Awf/g/gDD/9L+AMj/3v4A0v/n/gDY//b+APv/Gv8ABwBT/wArANz/ANr/Lv8ACABL/wBZADEAAOb/KP8A3P8H/wDK/+3+ANX/6f4Aw//g/gDI/+T+ANf/+v4A4P8X/wATAFj/ACwA6v8A8v8+/wACAG7/ABkAjv8AeABoAADs/zH/ANv/Hf8A3f8R/wDd/wX/ANr/9v4A4P8J/wAGAC3/ABYAfv8AOQAAAADO/xT/AP//PP8ABwB3/wAYAJP/AJAAjwATBQA1/wABACP/APH/H/8A3/8F/wDg/wT/AAcAMf8AIQCG/wA9AOT/ANP/Cv8A/P8m/wDu/0b/AAgAhP8AIgCz/wCKAKoAZAQAS/8A+P83/wDz/yL/APX/Hf8AAwAv/wAfAIv/ADsA+f8A7v8i/wD3/yL/AAMAOv8AFABz/wAaAJH/ACkAsP8AhwDVAGQLAGD/AA4AWf8AEABD/wATAGT/ADEAnv8AUQAjAADm/yv/ABAALf8A+P8z/wAOAGj/ABcAgf8AGwCW/wA9AKr/APgABAFkHQBo/wAaAGn/ACgAiv8AOwDO/wBgAGUAZOr/L/8ABQA3/wAFADz/AAoAV/8AFwBf/wAkAI//ADwArf8AQgDJ/wA3AUsBZDEAqv8AQQDE/wBVAPz/AHkApABkCABB/wABAEX/AAoAS/8AHQBw/wAhAF3/AC0Aiv8AQgCr/wA9AL3/AFkA/P8AiwGYAWRNAN7/AGYAFwAAdgDEAGQPAHP/ACQAe/8ACACA/wAoAJP/ACcAmf8AJQCV/wBCALX/AFEA1/8AawATAABoAC0AAOIB/gFkfgBVAAB8APcAZCcArf8APAC1/wAtALv/ADsAzP8ARgDV/wA3AN//AFAA5v8AaAAKAABqAFoAAIcAfwAAmgCyAGRkAboCZKQAUAFkNwA0AABPAC0AAFAAUgA7XQBpAGRdADkAAGEAYAABegB+AGR/AJoAZH8A1ABkdQDzAGSjACkBZMYAhwFksQG1A2Q=","COBB":"mQBIAAANACf/ABIAM/8AFgA9/wABAB//APf/DP8AAAAZ/wAFACH/AAUAK/8AEAA8/wATAFf/ACMAj/8AagAWAAAiAGT/AJcAWAAACgA9/wAYAFD/AAgANv8ABwAp/wAEABz/AAkAKP8ACQAy/wAQAED/ABsAYf8ALACa/wBtAB8AACkAcf8ANACK/wCbAH4AACEAa/8ACABK/wD7/zT/AAIAL/8ACAAr/wD7/y//AAsARP8AEABg/wAnAJ3/AHYALgAAMwCA/wBbAK//AGcAy/8ArACiAAAjAHP/ABsAYf8AGgBW/wAZAEz/AAwAP/8AFABS/wAfAHP/AE0AxP8AgwBCAAATAFr/ACkAfP8AXAC3/wBlAND/AL0AwABkHQB0/wAUAGP/AB4AY/8ABgBN/wALAEz/ABoAd/8ASwDL/wB1ADIAABQAUP8AHABm/wAvAIj/AGQAxP8AhgDw/wDFANsAZDgAjP8ALAB7/wAWAGj/ABUAZP8AFwB2/wBJAND/AIAAWAAAJgBk/wAmAGT/ACoAe/8AWQCy/wBoAM//AH0A7P8A1AACAWRPAKP/AEUAnv8ALgCI/wBEAKr/AFQA4v8AkgB6AAAwAHD/ACcAbP8ALwB2/wBYAKn/AF8AwP8AagDV/wBuAOT/AOMALgFkPwCq/wBIAK3/AFUAz/8AbgATAACnAKcAXSkAdP8ALQB7/wArAID/AEoAm/8AOQCg/wBjAM//AHEA6f8AgQAFAAD8AHMBZHEA7v8AbAAIAACIAEUAAMMA5ABkNACF/wA2AIr/ADMAj/8AVwCy/wA6AJ3/AGAAyv8AcwDo/wB3APv/AKAAOAAAFQG5AWR3ACEAAJIAfQAA0AABAWRXALj/AFgAvf8AWwDG/wBkANX/AGMA2v8AXQDX/wBuAPT/AHwAFQAAnQBTAACwAIYAADgBDQJkpACkABDfACkBZGgA8P8AagD0/wBrAPz/AHMACwAAcwATAAB+ACEAAIEALAAAjwBLAACwAJ8AALoAvQBh0gDoAGRkAaQCZP4AcAFknwBmAAClAG4AAK4AigAAvQChAACcAIMAAKcAmgAAswC1AGS/ANMAZNkADgFk5AAuAWTyAFMBZBQBoAFkmQF8A2Q=","BTNSB":"PQASAACw/9n+ALb/5P4Avf/t/gCx/8z+AKn/uf4Aqv/C/gC6/9L+ALv/5P4Ay/8E/wDt/yf/AAcAYf8AKgDv/wDM/x3/AE0AKAAAwP/2/gDQ/wn/AMz/7/4Auv/f/gC8/8/+AML/3/4Az//0/gDX/w7/AP7/OP8ACwBx/wA1APr/ANT/K/8ABwBQ/wBgAE4AAN7/Jv8A1v8F/wDE/+v+AM//5v4Avf/f/gDF/+7+ANb/EP8A4f8y/wAZAHb/ADcABwAA5P86/wABAG//ABgAj/8AgQCBAA3h/yz/ANT/Gf8A1v8L/wDX/wP/ANb///4A3v8e/wAJAEj/ABsAnP8ARgAWAADG/w3/APv/PP8ABQB2/wAWAJD/AJ8AqQBkAgAy/wD8/x3/AO//Hf8A2/8P/wDf/xv/AAsATv8AKACp/wBKAAoAAMv/Bv8A+f8o/wDj/0f/AAYAgv8AIQCx/wB6AMYAZAEASf8A9f84/wD2/y7/APr/N/8ABABM/wAmALL/AEYAPQAA4f8d/wDy/yL/AAEAOf8AEgBw/wAXAI3/ACgAsP8A3QD0AGQJAGX/ABAAa/8AFABj/wAaAIz/AD0Az/8AXgBlAGTc/yn/AA8AM/8A9v81/wANAGj/ABUAgf8AGwCa/wA/ALL/ACgBLgFkIQCD/wAhAJD/ADMAuf8ASQDy/wBqAIoAZOn/OP8ABwBG/wAGAEr/AAsAYv8AGABr/wAnAJ7/AEAAwP8ASQDk/wBwAXkBZDwA1/8ATQDw/wBjAC4AAHYAwABkCQBX/wADAF7/AA0AZP8AIACJ/wAkAHf/ADEAqP8ASgDN/wBHAOT/AGUAKAAAwQHFAWRZAAAAAHQAVAAAgQDeAGQSAI7/ACkAnP8ADACc/wAuALH/AC0Atv8AKgC0/wBMAN7/AF8ABAAAeABBAAB1AHMAAiQCNgJkjwCPAB2NAA8BZC0Ayf8ARADW/wA0ANn/AEIA6/8AUAD4/wBBAAYAAF4AFQAAdwBDAAB2AI8AZIkArQBknwDaAGSEAesCZLYAZAFkQQBTAGRcAGQAZF0AcQBkaACKAGRqAHAAZGoAhQBkfgClAGR9AL8AZIcA8gBkgAAMAWS0AEIBZNkAnQFkyQG5A2Q=","BTNBB":"owBbAAASACb/ABcAMv8AGgA5/wAEABn/APv/CP8ABAAU/wALACH/AA4AN/8AHQBV/wAjAHX/ADUAr/8AfgBBAAAoAGX/AKIAewAAEAA//wAdAE//AA0ANf8ADQAs/wAJABz/ABAALf8AFABD/wAfAF3/AC4AhP8AQAC//wCCAEsAAC8Acv8APACP/wClAJIAACYAav8ADQBJ/wAAADT/AAYALv8ADgAv/wAFAD3/ABkAX/8AIgCB/wA6AMH/AIoAWAAAOAB9/wBiALP/AG4Az/8AtQC1AEMnAG//ACAAYP8AHwBT/wAfAE3/ABUATP8AIgBr/wAwAJP/AGIA6v8AmAB5AAAXAFb/AC8Aff8AYwC7/wBqANH/AMcA2wBkIQBy/wAYAGD/ACQAZf8AEABa/wAZAGj/AC0AmP8AYgD2/wCLAHIAABgATv8AIgBq/wA1AIz/AGoAyP8AjAD0/wDRAPwAZD0Aj/8AMwCC/wAgAHn/ACQAhP8AKQCZ/wBiAAIAAJQAigAAKwBj/wAsAGf/ADAAff8AXgCz/wBtAND/AIQA8/8A4QAnAWRYAK//AFMAt/8AQACt/wBcANz/AHEAHgAApwCyAGQ2AHP/AC8AdP8ANgB9/wBfAK//AGYAxv8AcgDg/wB3APH/APMAWwFkUADM/wBeAN3/AHAACAAAiwBRAAC6ANYAZDMAg/8AOACO/wA2AJL/AFUArP8ARACw/wBvAOT/AH8AAwAAkgApAAAMAaIBZIgAIwAAhQA8AAChAJIAANIACQFkQgCf/wBGAKn/AEIArP8AZwDP/wBKALv/AHEA7f8AhgAQAACMACoAALYAbQAAJAHhAWSNAF8AAKoAqgAY3AAiAWRpANr/AGwA4v8AbgDr/wB3APj/AHYA//8AcAD+/wCFACUAAJYATAAAtACTAADGALIAAEQBNwJkugDLAGToAEUBZHsAEwAAfgAcAAB/ACIAAIgAMQAAigA+AACWAFMAAJ0AZwAAqgCYAADJANIAZNEA6QBk5wAPAWRtAcACZAUBhgFksgCaAAC5AKYAAMIAtAAA0QDMAACxALIAZLoAyQBkxwDnAGTRAAIBZOcANAFk8ABNAWT7AG4BZBsBtQFkmQFmA2Q=","SBBB":"xAC1AAAtAJ7/ADIAqP8AOACx/wAdAJb/ABMAh/8AIQCe/wArALL/ADAAyv8ARQDh/wBWAP//AGsAKwAArQCoAABEANP/AMQAxQBjKQCy/wA7AMT/ACgArv8AKQCl/wAoAKX/ADIAvP8AOADV/wBIAOj/AGMADQAAeQA5AACxALEAE0wA3f8AWgD1/wDIANoAZEQA2f8AJgC9/wAWAKv/ACMAtP8AMQC//wAlAM//AEEA6v8AVQAKAAByAE4AALoAvABkWADq/wCGABcAAJEALQAA2QD6AGRHAOH/AD8A1f8AQwDX/wBGAN3/AD0A4v8ATwD6/wBoAB0AAJ4AXwAAxgDPAGQxAMj/AE4A6v8AhgAdAACQADEAAOoAGAFkQADj/wA4AOD/AEsA7/8ANADr/wBFAPT/AGQAHgAAnQBmAAC4AMYAZDQAwv8APwDZ/wBVAPb/AJAAKgAAsABMAADzADIBZGQACAAAXQAKAABIAAgAAFMADAAAYgA2AACcAH0AAMAA2QBkTQDf/wBPAOP/AFMA9f8AiAAlAACVADwAAKwAVgAAAQFcAWSJADgAAIQAQAAAdQA4AACZAFwAAKgAmAAAzAD3AGRcAPb/AFQA9v8AXQD//wCMACsAAJEAPQAAnwBUAACmAGoAAA4BjAFkfgBTAACUAGIAAKoAfgAAvwDCAGTbAAwBZFoACQAAYAASAABeABYAAIIAMAAAbwAyAACdAF0AAK4AegAAvwCZAAAgAc0BZLsAnwAAuwC2AADQAOcAZO0AMAFkbAAeAABxACYAAG4AKgAAmABKAAB5ADgAAKQAYgAAugCFAADAALEAAOMA4gAAMgEGAmTBAMEAPNcA8wBk9QBGAWSeAFEAAKIAWAAApQBgAACwAG0AAK8AcAAAqwB1AAC/AKQAAMwAxgAA5ADwAGTyAAABZEwBXQJk4wAKAWT9AGYBZLMAewAAtgCFAAC3AIsAAMEAowAAwQCyAADMAMMAANAA1QBk2gDxAGTxABkBZPcAJAFkCAE+AWRoAboCZBEBnAFk3ADlAGTiAO8AZOsA+gBk9wANAWTaAPcAZOEACQFk6AAgAWTvADIBZP4AUwFkBgFoAWQNAYYBZCQBwgFkgQETA2Q="}}]
// Five bytes per class. Decode just the two overlapping base64 groups.
function referenceValues(row,index){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
 const offset=index*5,first=Math.floor(offset/3)*4
 function byte(i){
  const bit=(offset%3+i)*8,k=first+Math.floor(bit/6)
  return ((alphabet.indexOf(row[k])<<6|alphabet.indexOf(row[k+1]))>>(4-bit%6))&255
 }
 const signed=i=>((byte(i)|byte(i+1)<<8)<<16>>16)/100
 return {call:signed(0),raise:signed(2),frequency:byte(4)/100}
}
function preflopReference(g,h,payout=g.contest){
 const n=g.order.length
 if(g.board.length||h.length!==2||g.variant&&g.variant!=='holdem'||n<4||n>9)return
 const raises=g.events.filter(e=>e.a==='raise')
 if(raises.length!==1||g.events.some(e=>!['post','fold','raise'].includes(e.a)))return
 const opener=raises[0].i,hero=g.actor,size=g.high/g.bb
 if(size<2||size>2.6||g.bet[hero]>g.bb)return
 const ante=g.events.filter(e=>e.ante)
 if(ante.length&&!(ante.length===1&&ante[0].bba&&ante[0].x===g.bb))return
 const seat=i=>{
  const p=g.order.indexOf(i)
  return ['BTN','SB','BB'][p]||['CO','HJ','LJ'][n-1-p]
 }
 const from=seat(opener),to=seat(hero)
 if(!from||!to)return
 const prizes=payout?.prizes
 const ladder=prizes?.length===3&&payout.away?.length===0&&prizes[0]>0&&
  prizes[1]*5===prizes[0]*3&&prizes[2]*5===prizes[0]*2
 const stacks=g.order.map(i=>(g.stacks[i]+g.paid[i])/g.bb)
 let best,distance=Infinity
 for(const t of gtOpenTables){
  if(t.n>n||t.bba!==ante.length||!t.rows[from+to]||Math.abs(size-t.open)>.200001)continue
  if(t.icm&&(!ladder||t.n!==n))continue
  const delta=Math.max(...stacks.map((s,k)=>!t.icm&&g.out[g.order[k]]?0:Math.abs(s/t.depth-1)))
  if(delta>(t.icm||t.depth===15?.15:.25))continue
  const d=delta+Math.abs(size-t.open)+(t.icm?0:ladder?1:0)
  if(d<distance){best=t;distance=d}
 }
 if(!best)return
 const {depth,open,icm}=best
 const exact=n===best.n&&size===open&&stacks.every(s=>s===depth)
 const read=g.dealReads?.[opener]||{}
 const adjustment=Math.max(Math.abs(read.width||0),Math.abs(read.fold||0))
 return {from,to,depth,n:best.n,open,icm,exact,bba:!!ante.length,...referenceValues(best.rows[from+to],handClass(h)),
  weight:prizes?.[1]&&!icm?0:(exact?.65:.45)*(1-.75*Math.min(1,adjustment))}
}

const gtStreetTables={"3dryi50/ace":56,"3dryi50/air":55,"3dryi50/pair":9,"3dryi50/strong":0,"3dryi75/ace":65,"3dryi75/air":70,"3dryi75/pair":26,"3dryi75/strong":0,"3dryo50/ace":62,"3dryo50/air":94,"3dryo50/pair":17,"3dryo50/strong":0,"3dryo75/ace":78,"3dryo75/air":94,"3dryo75/pair":31,"3dryo75/strong":1,"3runi50/ace":100,"3runi50/acedraw":18,"3runi50/acegut":53,"3runi50/airdraw":2,"3runi50/pair":81,"3runi50/pairdraw":0,"3runi50/pairgut":39,"3runi50/strong":2,"3runi75/ace":100,"3runi75/acedraw":37,"3runi75/acegut":100,"3runi75/airdraw":0,"3runi75/pair":89,"3runi75/pairdraw":0,"3runi75/pairgut":51,"3runi75/strong":0,"3runo50/ace":100,"3runo50/acedraw":30,"3runo50/air":100,"3runo50/airdraw":1,"3runo50/airgut":100,"3runo50/pair":72,"3runo50/pairdraw":0,"3runo50/pairgut":27,"3runo50/strong":0,"3runo75/ace":100,"3runo75/acedraw":33,"3runo75/air":100,"3runo75/airdraw":31,"3runo75/airgut":100,"3runo75/pair":89,"3runo75/pairdraw":0,"3runo75/pairgut":43,"3runo75/strong":2,"4dryi50/ace":52,"4dryi50/air":72,"4dryi50/pair":11,"4dryi50/strong":0,"4dryi75/ace":68,"4dryi75/air":77,"4dryi75/pair":26,"4dryi75/strong":0,"4dryo50/ace":68,"4dryo50/air":100,"4dryo50/pair":6,"4dryo50/strong":0,"4dryo75/ace":83,"4dryo75/air":100,"4dryo75/pair":13,"4dryo75/strong":0,"4flushi50/air":100,"4flushi50/airdraw":8,"4flushi50/pair":60,"4flushi50/pairdraw":0,"4flushi50/strong":1,"4flushi75/air":100,"4flushi75/airdraw":9,"4flushi75/pair":96,"4flushi75/pairdraw":0,"4flushi75/strong":12,"4flusho50/air":100,"4flusho50/airdraw":41,"4flusho50/pair":49,"4flusho50/pairdraw":0,"4flusho50/pairgut":58,"4flusho50/strong":0,"4flusho75/air":100,"4flusho75/airdraw":61,"4flusho75/pair":74,"4flusho75/pairdraw":16,"4flusho75/pairgut":74,"4flusho75/strong":0,"4pairi50/ace":41,"4pairi50/air":59,"4pairi50/pair":10,"4pairi50/strong":0,"4pairi75/ace":59,"4pairi75/air":66,"4pairi75/pair":19,"4pairi75/strong":0,"4pairo50/ace":61,"4pairo50/air":98,"4pairo50/pair":4,"4pairo50/strong":0,"4pairo75/ace":69,"4pairo75/air":100,"4pairo75/pair":15,"4pairo75/strong":0,"4runi50/ace":100,"4runi50/acedraw":21,"4runi50/acegut":67,"4runi50/airdraw":7,"4runi50/pair":70,"4runi50/pairdraw":1,"4runi50/pairgut":42,"4runi50/strong":0,"4runi75/ace":100,"4runi75/acedraw":37,"4runi75/acegut":84,"4runi75/airdraw":25,"4runi75/pair":87,"4runi75/pairdraw":11,"4runi75/pairgut":50,"4runi75/strong":1,"4runo50/ace":100,"4runo50/acedraw":52,"4runo50/air":100,"4runo50/airdraw":65,"4runo50/airgut":100,"4runo50/pair":65,"4runo50/pairdraw":0,"4runo50/pairgut":0,"4runo50/strong":0,"4runo75/ace":100,"4runo75/acedraw":70,"4runo75/air":100,"4runo75/airdraw":75,"4runo75/airgut":100,"4runo75/pair":81,"4runo75/pairdraw":0,"4runo75/pairgut":32,"4runo75/strong":0,"5dryi50/ace":46,"5dryi50/air":83,"5dryi50/pair":16,"5dryi50/strong":0,"5dryi75/ace":74,"5dryi75/air":90,"5dryi75/pair":15,"5dryi75/strong":0,"5dryo50/ace":48,"5dryo50/air":98,"5dryo50/pair":33,"5dryo50/strong":0,"5dryo75/ace":63,"5dryo75/air":100,"5dryo75/pair":41,"5dryo75/strong":0,"5flushi50/ace":70,"5flushi50/air":79,"5flushi50/pair":35,"5flushi50/strong":0,"5flushi75/ace":91,"5flushi75/air":94,"5flushi75/pair":47,"5flushi75/strong":4,"5flusho50/ace":84,"5flusho50/air":93,"5flusho50/pair":36,"5flusho50/strong":0,"5flusho75/ace":87,"5flusho75/air":93,"5flusho75/pair":57,"5flusho75/strong":3,"5pairi50/ace":38,"5pairi50/air":70,"5pairi50/pair":11,"5pairi50/strong":0,"5pairi75/ace":52,"5pairi75/air":87,"5pairi75/pair":9,"5pairi75/strong":0,"5pairo50/ace":40,"5pairo50/air":91,"5pairo50/pair":8,"5pairo50/strong":0,"5pairo75/ace":51,"5pairo75/air":97,"5pairo75/pair":17,"5pairo75/strong":0}
function streetKey(board,ip,amount){
 const values=board.map(c=>ranks.indexOf(c[0]))
 const texture=board.some(c=>board.filter(b=>b[1]===c[1]).length>=3)?'flush':
  new Set(values).size<values.length?'pair':
  values.some(v=>values.filter(x=>x>=v&&x<=v+4).length>=3)?'run':'dry'
 return board.length+texture+(ip?'i':'o')+amount
}
function streetGroup(h,band,draw){
 return band>0?'strong':(band===0?'pair':h.some(c=>c[0]==='A')?'ace':'air')+(draw>=.8?'draw':draw?'gut':'')
}
// Heads-up facing the first bet, with chips left to raise. Never transfer
// an absolute solver EV across boards or opponent ranges.
function streetReference(g,i,j,pot,cost,h,band,draw){
 if(!cost||g.bet[i]||g.bet[j]!==cost||!g.stacks[j]||g.stacks[i]<=cost||band>0)return
 const base=pot-cost,ratio=cost/base,spr=Math.min(g.stacks[i],g.stacks[j]+cost)/base
 if(spr<2||spr>4.5||ratio<.42||ratio>.83||Math.abs(ratio-.625)<.04)return
 const amount=ratio<.625?50:75
 const ip=(g.order.indexOf(i)||g.order.length)>(g.order.indexOf(j)||g.order.length)
 const key=streetKey(g.board,ip,amount)+'/'+streetGroup(h,band,draw)
 const fold=gtStreetTables[key]
 if(fold!==undefined)return {amount,fold}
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
 if(cost&&live===2&&!planned&&!attack&&!read&&!sidePot&&g.variant==='holdem'&&
    g.board.length>=3&&g.board.length<5&&!g.contest?.prizes[1]){
  const response=streetReference(g,i,opponents[0],sum(g.paid),cost,h,shownBand(h,g.board),drawQuality(h,g.board))
  if(response&&chance(.25))defend=!chance(response.fold/100)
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
  if(ref?.weight){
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
