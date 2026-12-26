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
 let prev=0,awards=Array(g.stacks.length).fill(0)
 const ante=g.events.find(e=>e.bba)
 const livePaid=g.paid.map((x,i)=>i===ante?.i?x-ante.x:x)
 const scores=alive.length>1?g.hole.map((h,i)=>g.out[i]?0:g.variant==='omaha'?omahaRank(h,g.board):score(h.concat(g.board))):[]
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
 g.awards=awards;g.stacks=g.stacks.map((x,i)=>x+awards[i]);g.done=true
 g.finished=!g.stacks[0]||g.stacks[0]===sum(g.stacks)
}
// Independent parameters for entry, raising, calling down and bluffing.
// These are simulator inputs. The notebook only sees the public transcript.
// Text-only training references. Avatars and decisions are fictional.
const botNames='durrrr Aanya João Yuki Isildur1 Nia Kenji Sofía Ravi Maeve Lukas Hana Thabo Zeynep Mateo Noor Min-jun Amina Enzo Valeria Tariq Lucía Hugo Mei Idris Isla Arjun Léa Aziz Chloé Emre Akira Amara Pablo Zofia Omar Mila Bruno Anika Dalia Erik Rina Kofi Freya Wei Miguel Nimal Ada Deniz Zara Noura Theo Aisha Luka Inés Yusuf Soraya Finn Amélie Samir Katya Rohan Jin Carla Leo Sorin Fatima Niko Maya Diego Farah Ren Lila André Sora Imani Leila Ivan Neel Lin Amir Lars Aya Kai Tenzin Esra Aoife Vinh Selin Luca'.split(' ')
function botIdentity(index){
 const name=botNames[index]||'Seat'+(index+1)
 return {name:name+' · AI',type:index===0?5:index===4?6:(index*3+Math.floor(index/5))%5}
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
// No future cards or opponents' hands enter the decision clock.
function botDelay(g){return botDecision(g,true)}
function bot(g){return botDecision(g,false)}
function streetDelay(visible,locked){
 return locked?({3:2150,4:2550,5:3600})[visible]:1150
}
function botDecision(g,timing){
 const wait=(base,spread)=>Math.round(base+Math.random()*spread)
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
  if(timing)return wait(300,400)
  return act(g,'discard',pick)
 }
 const [threshold,aggression,sticky,bluff]=personalities[g.types?.[i]??g.profiles?.[i-1]??Math.max(0,i-1)]
 const [a,b]=h.map(c=>ranks.indexOf(c[0])+2).sort((x,y)=>y-x)
 const pot=sum(g.paid),price=cost/(pot+cost)
 const chance=p=>Math.random()<p
 const live=g.order.filter(j=>!g.out[j]).length
 let attack,defend,size
 if(!g.board.length){
  const raises=g.events.filter(e=>e.a==='raise').length
  const power=Math.max(...h.flatMap((c,k)=>h.slice(k+1).map(d=>pairPower([c,d]))))-(h.length===4?.12:0)
  const late=i===g.button||g.order.length>3&&i===g.order.at(-1)
  const depth=(g.stacks[i]+g.bet[i])/g.bb
  const cutoff=threshold+Math.max(0,live-6)*.018+(raises?.11+Math.min(.14,(raises-1)*.07):0)
     -(late&&!raises?.07:0)-(live===2&&!raises?.07:0)
     -(cost<g.bb?.04:0)+(price-.34)*.24
  if(timing){
   const close=Math.abs(power-cutoff)<.09
   if(close&&cost>g.bb)return wait(1450,1800)
   return close&&cost?wait(430,480):wait(430,450)
  }
  defend=power>=cutoff+(Math.random()-.5)*.10
  attack=defend&&(raises?power>.885||raises===1&&chance(bluff*.45):chance(aggression)||power>.87)
  size=depth<=10?max:raises?g.high*3:g.bb*2.4+Math.max(0,pot-1.5*g.bb)*.7
 }else{
  const category=Math.floor((h.length===4?omahaRank(h,g.board):score(h.concat(g.board)))/15**5)
  const paired=h.filter(c=>g.board.some(x=>x[0]===c[0]))
  const top=Math.max(...g.board.map(c=>ranks.indexOf(c[0])+2))
  const pair=a===b||paired.length>0
  const topPair=a===b?a>=top:paired.some(c=>ranks.indexOf(c[0])+2===top)
  const draw=g.board.length<5&&h.some(c=>{
   const suited=x=>x[1]===c[1]
   const holes=h.filter(suited).length,community=g.board.filter(suited).length
   return h.length===4?holes>=2&&community===2:holes+community===4
  })
  const boardOnly=h.length===2&&g.board.length===5&&score(g.board)===score(g.board.concat(h))
  const power=boardOnly?.18:category>=4?.96:category===3?.86:category===2&&pair?.75:topPair?.64:pair?.42:draw?.37:a===14?.22:.11
  const facingRaise=cost&&g.bet[i]>0
  const thresholdToCall=.17+price*.85+(facingRaise?.15:0)
  if(timing){
   if(!cost)return wait(260,500)
   const margin=Math.abs(power+sticky-thresholdToCall)
   if(margin>.19)return wait(260,480)
   const big=cost>=g.stacks[i]*.25||price>.28||facingRaise||g.board.length===5
   return big?wait(1700,2500):wait(850,1000)
  }
  defend=power+sticky+(Math.random()-.5)*.16>=thresholdToCall
  const pressure=bluff*(draw?2:1)/(live-1)
  attack=cost?power>.81&&chance(.6)||chance(pressure*.22):
    chance(power>=.72?.78:power>=.6?.35+aggression*.3:power>=.4?.15:pressure)
  size=g.high+(pot+cost)*(chance(.5)?.45:.75)
 }
 const style=g.types?.[i]
 if(style===5&&i===g.button&&raise&&!attack&&chance(.19))attack=true
 if(style===6&&raise){
  if(g.high>g.bb&&defend&&chance(.27))attack=true
  if(g.board.length&&chance(.38))size=g.high+(pot+cost)*1.14
 }
 if(raise&&attack)act(g,'raise',Math.min(max,Math.max(min,Math.round(size))))
 else act(g,cost&&!defend?'fold':'call')
}

if(typeof module!=='undefined')module.exports={botIdentity,exposedEquity,winningFive,botDelay,streetDelay,formats,gameAt,tournament,deal,bot,act,options,cards,score,omahaShowdown,potLimitMaximum}
