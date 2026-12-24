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
 if(t)return pack(3,t,...rs.filter(i=>i!==t))
 if(p.length>=2)return pack(2,p[0],p[1],rs.find(i=>!p.slice(0,2).includes(i)))
 if(p.length)return pack(1,p[0],...rs.filter(i=>i!==p[0]))
 return pack(0,...rs)
}
// Omaha always plays two hole cards and three community cards.
function omahaRank(hole,board){
 let best=-Infinity
 for(let a=0;a<hole.length-1;a++)for(let b=a+1;b<hole.length;b++){
  for(let x=0;x<board.length-2;x++)for(let y=x+1;y<board.length-1;y++)for(let z=y+1;z<board.length;z++){
   best=Math.max(best,score([hole[a],hole[b],board[x],board[y],board[z]]))
  }
 }
 return best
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
function deal(g,blind,ante=0,draw){
 g.num++
 g.predictions={}
 g.bb=blind??Math.min(2560,20*2**Math.floor((g.num-1)/(g.level||8)))
 const live=g.stacks.map((v,i)=>v?i:-1).filter(i=>i>=0)
 while(!live.includes(g.button=(g.button+1)%g.stacks.length)){}
 let pos=live.indexOf(g.button),order=live.slice(pos).concat(live.slice(0,pos))
 let sb=order.length===2?order[0]:order[1],bb=order[2]??order[1]
 let d=mix(deck(),draw)
 Object.assign(g,{order,d,hole:g.stacks.map(()=>d.splice(0,2)),board:[],paid:Array(g.stacks.length).fill(0),bet:Array(g.stacks.length).fill(0),out:g.stacks.map(v=>!v),events:[],done:false,high:g.bb,min:g.bb,acted:Array(g.stacks.length).fill(null),actor:bb})
 if(ante)for(const i of order){
  const x=Math.min(g.stacks[i],ante)
  g.stacks[i]-=x;g.paid[i]+=x
  g.events.push({i,a:'post',ante:true,x,b:[]})
 }
 for(let i of [sb,bb]){
  let x=Math.min(g.stacks[i],i===sb?g.bb/2:g.bb)
  g.stacks[i]-=x;g.paid[i]+=x;g.bet[i]=x
  g.events.push({i,a:'post',x,b:[]})
 }
 advance(g)
}
function options(g){
 let i=g.actor,max=g.stacks[i]+g.bet[i],cost=Math.min(g.stacks[i],Math.max(0,g.high-g.bet[i]))
 let raise=max>g.high&&(g.acted[i]===null||g.high-g.acted[i]>=g.min)&&g.order.some(j=>j!==i&&!g.out[j]&&g.stacks[j]+g.bet[j]>g.high)
 return {max,cost,raise,min:Math.min(max,g.high+g.min)}
}
function act(g,a,to){
 let i=g.actor,{cost,raise,min,max}=options(g)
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
  if(g.board.length<5){
   g.board.push(...g.d.splice(0,g.board.length?1:3))
   g.bet.fill(0);g.high=0;g.min=g.bb;g.acted.fill(null);g.actor=g.button
   return advance(g)
  }
 }
 let prev=0,awards=Array(g.stacks.length).fill(0)
 for(let cap of [...new Set(g.paid)].sort((a,b)=>a-b)){
  if(!cap)continue
  let pot=(cap-prev)*g.paid.filter(x=>x>=cap).length
  prev=cap
  let pool=alive.filter(i=>g.paid[i]>=cap)
  const value=i=>score(g.hole[i].concat(g.board))
  let winners=pool.filter(i=>value(i)===Math.max(...pool.map(value)))
  winners.sort((i,j)=>(i-g.button+g.stacks.length-1)%g.stacks.length-(j-g.button+g.stacks.length-1)%g.stacks.length)
  winners.forEach((i,k)=>awards[i]+=Math.floor(pot/winners.length)+Number(k<pot%winners.length))
 }
 g.awards=awards;g.stacks=g.stacks.map((x,i)=>x+awards[i]);g.done=true
 g.finished=!g.stacks[0]||g.stacks[0]===sum(g.stacks)
}
// Independent parameters for entry, raising, calling down and bluffing.
// These are simulator inputs. The notebook only sees the public transcript.
const personalities=[
 // entry threshold, open aggression, postflop call bias, bluff probability
 [.79,.85,-.09,.025],
 [.70,.91, .00,.105],
 [.55,.28, .25,.025],
 [.58,.86, .05,.36],
 [.735,.55,-.04,.065]
]
function bot(g){
 const i=g.actor,h=g.hole[i],{cost,raise,min,max}=options(g)
 const [threshold,aggression,sticky,bluff]=personalities[g.types?.[i]??g.profiles?.[i-1]??Math.max(0,i-1)]
 const [a,b]=h.map(c=>ranks.indexOf(c[0])+2).sort((x,y)=>y-x)
 const pot=sum(g.paid),price=cost/(pot+cost)
 const chance=p=>Math.random()<p
 const live=g.order.filter(j=>!g.out[j]).length
 let attack,defend,size
 if(!g.board.length){
  const raises=g.events.filter(e=>e.a==='raise').length
  const power=a/22+b/40+(a===b?.28:h[0][1]===h[1][1]?.065:0)+(a-b===1?.035:0)
  const late=i===g.button||g.order.length>3&&i===g.order.at(-1)
  const depth=(g.stacks[i]+g.bet[i])/g.bb
  const cutoff=threshold+Math.max(0,live-6)*.018+(raises?.11+Math.min(.14,(raises-1)*.07):0)
     -(late&&!raises?.07:0)-(live===2&&!raises?.07:0)
     -(cost<g.bb?.04:0)+(price-.34)*.24
  defend=power>=cutoff+(Math.random()-.5)*.10
  attack=defend&&(raises?power>.885||raises===1&&chance(bluff*.45):chance(aggression)||power>.87)
  size=depth<=10?max:raises?g.high*3:g.bb*2.4+Math.max(0,pot-1.5*g.bb)*.7
 }else{
  const category=Math.floor(score(h.concat(g.board))/15**5)
  const paired=h.filter(c=>g.board.some(x=>x[0]===c[0]))
  const top=Math.max(...g.board.map(c=>ranks.indexOf(c[0])+2))
  const pair=a===b||paired.length>0
  const topPair=a===b?a>=top:paired.some(c=>ranks.indexOf(c[0])+2===top)
  const draw=g.board.length<5&&h.some(c=>h.concat(g.board).filter(x=>x[1]===c[1]).length===4)
  const boardOnly=g.board.length===5&&score(g.board)===score(g.board.concat(h))
  const power=boardOnly?.18:category>=4?.96:category===3?.86:category===2&&pair?.75:topPair?.64:pair?.42:draw?.37:a===14?.22:.11
  const facingRaise=cost&&g.bet[i]>0
  defend=power+sticky+(Math.random()-.5)*.16>=.17+price*.85+(facingRaise?.15:0)
  const pressure=bluff*(draw?2:1)/(live-1)
  attack=cost?power>.81&&chance(.6)||chance(pressure*.22):
    chance(power>=.72?.78:power>=.6?.35+aggression*.3:power>=.4?.15:pressure)
  size=g.high+(pot+cost)*(chance(.5)?.45:.75)
 }
 if(raise&&attack)act(g,'raise',Math.min(max,Math.max(min,Math.round(size))))
 else act(g,cost&&!defend?'fold':'call')
}

if(typeof module!=='undefined')module.exports={tournament,deal,bot,act,options,cards,score,omahaShowdown,potLimitMaximum}
