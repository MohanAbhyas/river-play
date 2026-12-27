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
function score(cs){
 let n=Array(15).fill(0), flush={}
 for(let c of cs){
  let r=ranks.indexOf(c[0])+2
  n[r]++
  ;(flush[c[1]]??=[]).push(r)
 }
 let rs=n.map((v,i)=>i).filter(i=>n[i]).reverse()
 let f=Object.values(flush).find(a=>a.length>=5)
 function straight(a){
  for(let i=14;i>=5;i--)if([0,1,2,3,4].every(k=>a.includes(i-k===1?14:i-k)))return i
  return 0
 }
 const pack=(k,...v)=>[0,1,2,3,4].reduce((x,i)=>15*x+(v[i]||0),k)
 let q=rs.find(i=>n[i]===4),t=rs.find(i=>n[i]===3),p=rs.filter(i=>n[i]>=2&&i!==t)
 if(f&&straight(f))return pack(8,straight(f))
 if(q)return pack(7,q,rs.find(i=>i!==q))
 if(t&&p.length)return pack(6,t,p[0])
 if(f)return pack(5,...f.sort((a,b)=>b-a))
 if(straight(rs))return pack(4,straight(rs))
 if(t)return pack(3,t,...rs.filter(i=>i!==t).slice(0,2))
 if(p.length>=2)return pack(2,p[0],p[1],rs.find(i=>!p.slice(0,2).includes(i)))
 if(p.length)return pack(1,p[0],...rs.filter(i=>i!==p[0]).slice(0,3))
 return pack(0,...rs)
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
// Price a closing overcall against two all-ins. Use the same sampled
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
 if(cost&&remaining<=10&&opponents.length===2&&opponents.every(k=>!g.stacks[k])&&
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
function rivalAdjustment(g,seat,x,pot){
 const key=g.variant+'/'+rivalSpot(g.board.length,x,pot)
 const row=g.rivalStats?.[seat]?.[key]
 if(!row||row.n<4)return 0
 // Shrink small samples and ignore differences under ten percentage points.
 const gap=(row.folds-row.expected)/row.n
 if(Math.abs(gap)<.10)return 0
 if(gap<0&&row.calls/row.n<.55)return 0
 return Math.max(-1,Math.min(1,gap*3*row.n/(row.n+6)))
}
// Generated by tests/solve-push.cjs. Each row stores jam and call
// probabilities on a 0..15 scale, all 169 hand classes.
const pushCharts=[
 ["f000000ffffff0f0000fffffff0ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"], // 2 BB, 0 BB ante
 ["f00000000ffff0f0000000ffff00f000004ffff01ff0000fffff00fffffffffff00fffffffffff00fffffffffffcfffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","f00000000ffff0f0000000ffff00f000000ffff0fff00002ffff00fffffffffff00fffffffffff00fffffffffff0fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"], // 4 BB, 0 BB ante
 ["f000000000fff0f00000000fff0ff0000000fff0fff20000ffff0fffff800ffff00fffffffffff00fffffffffff000ffffffffff1ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","f0000000000ff0f000000000ff00f0000000fff000f000000fff0000f00000fff00000f000ffff00000ffcfffff00000ffffffff0000fffffffff00ffffffffffffffffffffffffffffffffffffffffffffffffff"], // 6 BB, 0 BB ante
 ["f0000000000ff0f000000000ff0ff00000000ff0fff300000fff0fffff0000fff00ffffff0ffff00fffffffffff000ffffffffff0ffffffffffffefffffffffffffffffffffffffffffffffffffffffffffffffff","f00000000000f0f000000000ff00f00000000ff000f0000000ff0000f000000ff00000f00007ff000000f000fff000000fffffff000000fffffff00000ffffffff0dfffffffffffffffffffffffffffffffffffff"], // 8 BB, 0 BB ante
 ["f0000000000ff0f000000000ff0ff00000000ff0aff0000000ff0fffff00003ff00ffffff05fff000ffffffffff0000fffffffff0ffffffffffff0fffffffffffffffffffffffffffffffffffffffffffffffffff","f00000000000f0f0000000000f00f000000000f000f0000000ff0000f000000ff00000f00000ff000000f0000ff0000000f00fff0000000ffffff000000fffffff00088ffffffffffffffffffffffffffffffffff"], // 10 BB, 0 BB ante
 ["fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"], // 2 BB, 1 BB ante
 ["f000000ffffff0f00000ffffff0ff901fffffff0ffffffffffff0ffffffffffff0fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","f00000dffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"], // 4 BB, 1 BB ante
 ["f00000000ffff0f000000fffff0ff00000fffff0ffff70ffffff0ffffffffffff0ffffffffffff0ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","f00000000ffff0f0000000ffff00f00000fffff00ff0000fffff00fffffffffff00fffffffffff00fffffffffff0fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"], // 6 BB, 1 BB ante
 ["f00000000ffff0f0000000ffff0ffd00000ffff0ffff0000ffff0ffffffffffff0ffffffffffff00fffffffffff0fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","f000000000fff0f00000000fff00f0000000fff000f00000ffff0000f0000ffff0000ff06fffff0000fffffffff0000fffffffff0ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"], // 8 BB, 1 BB ante
 ["f000000000fff0f00000000fff0ff0000001fff0ffff0000ffff0ffffffd9ffff0ffffffffffff00fffffffffff0fefffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","f0000000000ff0f000000000ff00f00000005ff000f000000fff0000f00000fff00000f000ffff00000ff0fffff00000ffffffff0000fffffffff00ffffffffffffffffffffffffffffffffffffffffffffffffff"], // 10 BB, 1 BB ante
]
function pushFrequency(hand,depth,ante,calling){
 const [a,b]=hand.map(c=>ranks.indexOf(c[0]))
 const index=(hand[0][1]===hand[1][1]?a>b:a<b)?a*13+b:b*13+a
 const at=(d,pot)=>parseInt(pushCharts[d+5*pot][Number(calling)][index],16)/15
 const t=Math.min(4,Math.max(0,depth/2-1)),lo=Math.floor(t),hi=Math.ceil(t)
 const blend=d=>at(d,0)*(1-ante)+at(d,1)*ante
 return blend(lo)+(t-lo)*(blend(hi)-blend(lo))
}
function blindDuel(g,hand,opponent,cost,raise){
 const sb=g.order.length===2?g.button:g.order[1],bb=g.order[2]??g.order[1]
 const calling=g.actor===bb&&opponent===sb
 if(!calling&&!(g.actor===sb&&opponent===bb&&raise))return
 const depth=Math.min(g.stacks[sb]+g.bet[sb],g.stacks[bb]+g.bet[bb])/g.bb
 if(depth>10||depth<2)return
 const actions=g.events.filter(e=>e.a!=='post'&&e.a!=='fold')
 if(calling){
  if(actions.length!==1||actions[0].i!==sb||actions[0].a!=='raise'||g.stacks[sb]&&cost<g.stacks[bb])return
 }else if(actions.length)return
 const ante=sum(g.events.filter(e=>e.ante).map(e=>e.x))/g.bb
 if(ante>1)return
 return pushFrequency(hand,depth,ante,calling)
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
  if(v.rivers)return walk(v.rivers[k],a,b,k,outcome,r0,r1)
  if(!v.children){
   const pay=v.fixed||v.pay[outcome]
   u0=pay[0];u1=pay[1];return
  }
  const p=v.player,start=(p?b:a)*v.width,reach=p?r0:r1
  let x=0,y=0
  for(let j=0;j<v.width;j++){
   const q=v.policy[start+j]
   walk(v.children[j],a,b,k,outcome,p?r0:r0*q,p?r1*q:r1)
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
function turnPlan(g,h,target,cost){
 const i=g.actor,seats=cost?[target,i]:[i,target]
 const pot=sum(g.paid)-g.bet[target]-g.bet[i]
 const behind=seats.map(k=>g.stacks[k]+g.bet[k]),cap=Math.min(...behind)
 if(pot<=0||cap<=g.bb||cost>=cap||g.high>cap)return
 const first=g.order.slice(1).concat(g.button).find(k=>seats.includes(k))
 const oop=seats.indexOf(first),checked=oop===1
 const bet=f=>Math.min(cap,Math.max(g.bb,Math.round(pot*f)))
 const sizes=[...new Set(cost?[cost,bet(cost<pot*.6?.9:.38)]:[bet(.38),bet(.9)])]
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
  if(live===2&&h.length===2&&!cheap&&!sidePot){
   const frequency=blindDuel(g,h,opponents[0],cost,raise)
   if(frequency!==undefined){
    if(!chance(frequency))return play('fold')
    recordReason(g,'duel')
    return raise?play('raise',max):play('call')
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
    const entry=base+(threshold-.66)*.43+(Math.random()-.5)*.07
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
  const equity=exact?exact.equity:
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
  if(exact&&!facingRaise)attack=equity>.93&&chance(.74)
  if(river&&live===2&&!sidePot&&!cost&&!read&&h.length===2){
   const wager=Math.min(Math.max(min,Math.round(size)),max,g.stacks[target])/pot
   const policy=riverPolicy(wager)
   const bucket=Math.min(policy.bet.length-1,Math.floor(equity*policy.bet.length))
   const flushBlock=h.some(c=>c[0]==='A'&&g.board.filter(v=>v[1]===c[1]).length>=3)
   const mix=policy.bet[bucket]
   const bluffWeight=flushBlock?1:Math.min(1,bluff*6)
   attack=chance(equity<.35?mix*bluffWeight:mix*.85+(value?.15:0))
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
  if(!cheap&&!sidePot&&!g.board.length&&g.events.filter(e=>e.a==="raise").length===1&&defend&&chance(.18))attack=true
  if(g.board.length&&g.board.length<5&&!read&&chance(.38))size=g.high+(pot+cost)*1.14
 }
 if(raise&&attack)play('raise',Math.min(max,Math.max(min,Math.round(size))))
 else play(cost&&!defend?'fold':'call')
}

if(typeof module!=='undefined')module.exports={prizeEquity,prepareContest,otherStacks,collectBotPots,botFinalists,observeAggression,observeRivals,botIdentity,exposedEquity,winningFive,botDelay,streetDelay,formats,gameAt,tournament,deal,bot,act,options,cards,score,omahaShowdown,potLimitMaximum}
