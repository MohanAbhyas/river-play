function groupSize(n){return n>=7?7:Math.min(n,4)}
// Freeze the information revealed at the hand's end. Never collect mucked cards.
function publicHand(game){
 if(!game.done)throw Error('Wait for a completed hand')
 const live=game.order.filter(i=>!game.out[i])
 const shown={}
 if(live.length>1)for(const i of live)if(i)shown[i]=game.hole[i].slice()
 return {num:game.num,order:game.order.slice(),bb:game.bb,events:game.events,
  board:game.board.slice(),shown,predictions:game.predictions||{}}
}
// Reads ignore forced posts. Only preflop defense needs stack and pot
// sizes. Keep independent seat keys for table moves and share each
// street's immutable public cards across its decisions.
function notebookHand(hand){
 const boards=[]
 const events=[]
 for(const e of hand.events){
  if(e.a==='post')continue
  const b=boards[e.b.length]??=e.b
  const action={i:e.i,a:e.a,b}
  if(e.x)action.x=e.x
  if(e.to)action.to=e.to
  if(e.cost)action.cost=e.cost
  if(!b.length){
   action.stack=e.stack
   if(!e.i)action.pot=e.pot
   action.cost=e.cost
   action.x=e.x
  }
  events.push(action)
 }
 return {...hand,events,shown:{...hand.shown},predictions:{...hand.predictions}}
}
function position(order,i){
 const k=order.indexOf(i)
 if(order.length===2)return k?'BB':'BTN/SB'
 return ['BTN','SB','BB',...({3:[],4:['CO'],5:['HJ','CO'],6:['UTG','HJ','CO'],7:['UTG','LJ','HJ','CO'],8:['UTG','UTG+1','LJ','HJ','CO'],9:['UTG','UTG+1','UTG+2','LJ','HJ','CO']}[order.length]||[])][k]
}
const handTypes=['Pocket pair','Unpaired ace','Two broadways, no ace','Other suited','Other offsuit']
function handType([a,b]){
 if(a[0]===b[0])return 0
 if(a[0]==='A'||b[0]==='A')return 1
 if([a,b].every(c=>'TJQK'.includes(c[0])))return 2
 return a[1]===b[1]?3:4
}
function profile(hands,i,size=0){
 const s={n:0,v:0,r:0,open:0,first:0,late:0,steal:0,three:0,vs:0,
  faced:0,fold:0,call:0,bet:0,choices:0,river:0,riverBets:0,shows:[],guessed:0,hits:0,pending:0}
 for(const h of hands){
  if(!h.order.includes(i)||size&&groupSize(h.order.length)!==size)continue
  const pos=position(h.order,i)
  const mine=h.events.filter(e=>e.i===i&&e.a!=='post')
  const pre=mine.filter(e=>!e.b.length)
  if(pre.length){
   s.n++
   if(pre.some(e=>['call','raise'].includes(e.a)))s.v++
   if(pre.some(e=>e.a==='raise'))s.r++
   const before=h.events.slice(0,h.events.indexOf(pre[0]))
   if(!before.some(e=>['raise','call'].includes(e.a))&&pos!=='BB'){
    s.first++
    s.open+=Number(pre[0].a==='raise')
    if(['CO','BTN','BTN/SB','SB'].includes(pos)){
     s.late++;s.steal+=Number(pre[0].a==='raise')
    }
   }
   if(before.filter(e=>e.a==='raise').length===1){
    s.vs++;s.three+=Number(pre[0].a==='raise')
   }
  }
  for(const e of mine.filter(e=>e.b.length)){
   if(e.cost){
    s.faced++;s.fold+=Number(e.a==='fold');s.call+=Number(e.a==='call')
   }else{
    s.choices++;s.bet+=Number(e.a==='raise')
    if(e.b.length===5){s.river++;s.riverBets+=Number(e.a==='raise')}
   }
  }
  const guess=h.predictions[i],cards=h.shown[i]
  if(cards){
   s.shows.push({num:h.num,pos,cards,board:h.board,mine,guess,bb:h.bb})
   if(guess){s.guessed++;s.hits+=Number(guess.type===handType(cards))}
  }else if(guess)s.pending++
 }
 return s
}
function tendencies(s,short=false){
 const tags=[],tips=[]
 if(s.n<10)tags.push('Gathering evidence')
 else if(!short){
  if(s.v/s.n>=.42){
   tags.push('Wide entry')
   if(s.r/s.n<.22)tips.push('Many entries come through calls. Isolate limps with hands ahead of that range, especially in position. Give a rare raise separate credit.')
   else tips.push('Test a wider defense against small late opens. Check stack depth and players behind before adding weaker hands.')
  }else if(s.v/s.n<=.21){
   tags.push('Selective entry')
   tips.push('Respect early raises. Look for steal opportunities when this player is in the blinds, then check how often they actually defend.')
  }else tags.push('Mixed entry')
 }else tags.push('Short-handed sample')
 if(s.faced>=6){
  if(s.call/s.faced>=.6){tags.push('Calls often');tips.push('Try thinner value bets with good pairs. Cut low-equity bluffs. Watch which sizes get called.')}
  if(s.fold/s.faced>=.6){tags.push('Folds often');tips.push('Test small bluffs on favorable boards. Compare folds against the same sizing and street before increasing frequency.')}
 }
 if(s.choices>=8&&s.bet/s.choices>=.6){tags.push('Bets frequently');tips.push('Look for actual missed draws in the betting line. A high betting rate alone cannot establish a profitable bluff catch.')}
 if(s.river>=5&&s.riverBets/s.river<=.2)tips.push('River bets have been rare. Check shown value hands and consider folding marginal bluff catchers until contrary evidence appears.')
 if(!tips.length)tips.push('Keep your baseline. Track the next raise by position, size and depth. One unusual showdown is a possibility, not a frequency estimate.')
 return {tags,tips}
}

// Only compare first-in raises to 2–3 BB with no intervening callers or raises.
function blindDefense(hands,i,size){
 const rows=[]
 for(const h of hands){
  if(size&&groupSize(h.order.length)!==size)continue
  if(position(h.order,0)!=='BB'||!h.order.includes(i))continue
  const pre=h.events.filter(e=>!e.b.length&&e.a!=='post')
  const k=pre.findIndex(e=>!e.i)
  if(k<1)continue
  const entries=pre.slice(0,k).filter(e=>e.a!=='fold')
  const open=entries[0],hero=pre[k]
  if(entries.length!==1||open.i!==i||open.a!=='raise'||open.to<2*h.bb||open.to>3*h.bb)continue
  if(open.x>=open.stack||hero.cost>=hero.stack)continue
  rows.push({num:h.num,pos:position(h.order,i),size:open.to/h.bb,a:hero.a,price:hero.cost/(hero.pot+hero.cost)})
 }
 return rows
}
function assessPlan(s,plan,size){
 const enough=s.n>=10&&size>=4
 switch(plan){
  case 1:return 'Look for actual first-in limps. A call facing a raise is not a limp. Prefer position and a hand that can get called by worse.'
  case 2:return s.late<6?'Few late opens observed. Collect at least six opportunities before testing a change.':
    s.steal/s.late>=.5?'Frequent late opens support a small adjustment. Start with suited hands close to your normal cutoff.':'Late openings have been selective so far. Keep marginal offsuit hands out of your defense.'
  case 3:return enough&&s.r/s.n<=.2?'Low raising frequency supports caution. Compare early and late positions separately.':'You need position-specific evidence before assigning a particularly strong early range.'
  case 4:case 5:return s.faced<6?'You have fewer than six decisions facing bets. Watch what calls and which sizes get through.':
    s.call/s.faced>=.6?'Frequent calls support testing this plan. Identify the specific worse hands that can call your size.':'Calls are not especially frequent in this sample. Verify the street and size before reducing bluffs.'
  case 6:return s.faced>=6&&s.fold/s.faced>=.6?'Their folds support testing a small bluff. For a half-pot pure bluff you need over one third folds.':'No strong overfolding signal yet. Keep bluffs selective and favor hands with backup equity.'
  case 7:return 'Review river bets that reached showdown. Count plausible missed draws and value hands, then test both a narrow and a wide range in the lab.'
  default:return 'Pick a possible adjustment above. Write down evidence that would make you abandon it.'
 }
}
