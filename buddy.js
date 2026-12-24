// Quizzes are derived exclusively from completed public hands.
function buddyQuestions(hands,seats,last){
 const choices=seats.filter(Boolean).map(i=>({i,s:profile(hands,i)}))
 const weight=({i,s})=>s.faced*2+Math.abs(s.v-s.n*.35)+s.shows.length+(i===last?-6:0)
 const {i,s}=choices.sort((a,b)=>weight(b)-weight(a))[0]
 const who=names[i]
 const lines=hands.filter(h=>h.order.includes(i)).slice(-6).map(h=>{
  const actions=h.events.filter(e=>e.i===i&&e.a!=='post').map(e=>street(e.b)+' '+(e.a==='raise'&&e.b.length&&!e.cost?'bet':e.a)+(e.x?' '+Number(((e.to||e.x)/h.bb).toFixed(1))+' BB':''))
  return '#'+h.num+' · '+position(h.order,i)+' · '+(actions.join(' → ')||'No decision')+' · '+(h.shown[i]?.join(' ')||'Unshown')
 })
 const passive=s.v-s.r,fold=s.n-s.v
 const most=Math.max(passive,fold,s.r)
 const mode=[passive,fold,s.r].filter(x=>x===most).length!==1?3:[passive,fold,s.r].indexOf(most)
 const q1=['Which preflop pattern was most common for '+who+' in this sample?',
 ['Entered without raising','Did not voluntarily enter','Raised at least once','Tie'],mode,
 passive+' entered without raising, '+fold+' did not voluntarily enter and '+s.r+' raised. A free big blind check counts as no voluntary entry.']
 let q2
 if(s.faced>=3&&s.call/s.faced>=.6)q2=['Which adjustment fits their responses to bets?',['Test thinner value bets','Bluff more often with air','Call every river raise'],0,'They called '+s.call+' of '+s.faced+' postflop bets. Target worse pairs, and verify that similar sizes still get paid.',4]
 else if(s.faced>=3&&s.fold/s.faced>=.6)q2=['Which adjustment would you test first?',['Make larger pure bluffs on every river','Test small bluffs on similar boards','Always pay off raises'],1,'They folded '+s.fold+' of '+s.faced+' times facing postflop bets. Start small and watch for a counteradjustment.',6]
 else if(s.late>=3&&s.steal/s.late>=.6)q2=['You face a small button open in the big blind. Which experiment fits?',['Fold every suited connector','Call all shoves','Test a slightly wider defense'],2,'They raised first in on '+s.steal+' of '+s.late+' late or small-blind opportunities. Check position and price again before extending the read.',2]
 else if(passive>=3&&passive>s.r)q2=['Which specific opportunity should you watch for?',['Isolate a first-in limp with a playable hand in position','Treat every raise as weak','Assume they always bluff rivers'],0,'They entered without raising '+passive+' times. Verify an actual limp before isolating. Cold calls have a different meaning.',1]
 else q2=['Which plan does the evidence support so far?',['Double your calling range','Stay near baseline and collect comparable spots','Assume all large bets are bluffs'],1,'There is no consistent signal here for a big adjustment. Separate early opens, late steals and river sizing.',0]
 const shown=s.shows.at(-1)
 const q3=shown?['Which starting hand did '+who+' actually show in hand '+shown.num+'?',handTypes,handType(shown.cards),'They showed '+shown.cards.join(' ')+' from '+shown.pos+'. This establishes a possibility. The frequency is still uncertain.']:
 ['What can you infer from the unshown hands?',['Every bet was for value','Every uncontested pot was a bluff','Action frequencies are observable, exact holdings are unknown'],2,'Include their public decisions, leave unseen cards unknown and revisit when a hand is shown.']
 return {i,lines,questions:[q1,q2,q3],answers:[],step:0,n:s.n}
}
function scheduleBuddy(){
 if(g.finished||g.breakEvery===0||g.num%(g.breakEvery||5))return
 const recent=g.observations.filter(h=>groupSize(h.order.length)===groupSize(g.order.length)).slice(-15)
 const seats=g.order.filter(i=>i&&g.stacks[i])
 if(seats.length)g.buddy=buddyQuestions(recent,seats,g.lastRead)
}
function renderBuddy(){
 stopClock()
 const b=g.buddy,q=b.questions[b.step],a=b.answers[b.step]
 const correct=b.answers.filter((x,j)=>x===b.questions[j][2]).length
 const label=names[b.i]
 main.innerHTML=title('POKER BUDDY  /  PAUSED AFTER HAND '+g.num,'Read '+label)+
 `<div class=grid><section><small>${q?'QUESTION '+(b.step+1)+' / 3':'DEBRIEF · '+correct+' / 3'}</small>
 ${q?`<h2>${q[0]}</h2>${q[1].map((v,j)=>'<div class=line>'+(a===undefined?btn(v,'answerBuddy('+j+')'):(j===q[2]?'✓ ':j===a?'Your pick · ':'')+v)+'</div>').join('')}
 ${a===undefined?'':'<p class=tip>'+(a===q[2]?'Correct. ':'Review the evidence. ')+q[3]+'</p>'+btn('Continue →','advanceBuddy()',true)}`:
 `<h2>${plans[b.questions[1][4]]}</h2><p>${b.questions[1][3]}</p><p>Current plan · ${plans[g.plans?.[b.i]||0]}</p>
 <div class=row>${btn('Adopt plan & resume','resumeBuddy(true)',true)}${btn('Keep plan & resume','resumeBuddy(false)')}</div>`}
 </section><section><small>PUBLIC EVIDENCE</small><p>${b.n} preflop decisions in up to 15 recent hands at this table size. Recall first or open the log.</p>
 <details><summary>Recent actions · last six hands</summary>${b.lines.map(l=>'<p>'+l+'</p>').join('')}</details>
 <p>Last pot · ${sum(g.paid)} chips<br>Your stack · ${g.stacks[0]} chips</p>
 ${revealFeedback()}</section></div>`
 window.scrollTo(0,0)
}
function answerBuddy(j){
 const b=g.buddy
 if(b.answers.length!==b.step)return
 b.answers.push(j);save();renderBuddy()
}
function advanceBuddy(){
 const b=g.buddy
 if(b.answers.length>b.step)b.step++
 save();renderBuddy()
}
function resumeBuddy(adopt){
 const b=g.buddy
 if(!b||b.step!==3)return
 if(adopt)(g.plans??={})[b.i]=b.questions[1][4]
 g.lastRead=b.i
 const totals=state.buddyScores??=[0,0,0,0]
 b.answers.forEach((x,k)=>totals[k]+=Number(x===b.questions[k][2]))
 totals[3]++
 g.buddy=null;save();next();window.scrollTo(0,0)
}
