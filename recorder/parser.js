function normalizePokerText(t){
 return t.replace(/[♠♤♥♡♦♢♣♧]/g,c=>'sshhddcc'['♠♤♥♡♦♢♣♧'.indexOf(c)]).replace(/\b10(?=[cdhs])/gi,'T').replace(/[\u2018\u2019]/g,"'").trim()
}
function readCards(t){
 return [...normalizePokerText(t).matchAll(/\b([2-9TJQKA])\s*([cdhs])\b/gi)].map(m=>m[1].toUpperCase()+m[2].toLowerCase())
}
function actionLine(l){
 const m=l.trim().match(/^([\w.\-@ ]{1,32}?)\s*:?\s+(posts?|posted|calls?|called|bets?|raises?|raised|folds?|folded|checks?|checked|all[ -]in)\b(.*)$/i)
 if(!m||/^(uncalled|to|you can|auto|last|quick|pot|preflop|turn|river|flop|call|check|fold|raise|bet)$/i.test(m[1]))return
 let a=m[2].toLowerCase().replace(/ed$|s$/,'').replace(/^rais$/,'raise').replace(/^all[ -]in$/,'allin')
 const tail=m[3].trim()
 if(['check','fold'].includes(a)&&tail&&!/^\(.*\)$/.test(tail))return
 const amount=Number(tail.replace(/,/g,'').match(/\d+(?:\.\d+)?/g)?.at(-1))
 return {name:m[1].trim(),a,amount,ante:/ante/i.test(tail)}
}
function extract(raw,hero=''){
 const hands=[]
 for(let block of raw.replace(/\r/g,'').split(/(?=^(?:PokerStars )?Hand\s*(?:ID\s*)?[:#])/gim)){
  let id=block.match(/^(?:PokerStars )?Hand\s*(?:ID\s*)?[:#]\s*([\w-]+)/i)?.[1]
  if(!id||!/(?:\*\*\* SUMMARY|collected .* from pot|\bwins? (?:the )?(?:pot|[\d$]+)|hand complete)/i.test(block))continue
  let dealt=block.match(/Dealt to (.+?) \[([^\]]+)\]/i)||block.match(/(You|Hero|Your cards)\s*:?\s*\[([^\]]+)\]/i)
  if(!dealt)continue
  let events=[],returns=[],b=[],pot=0,paid=new Map(),high=0,valid=true
  const players=[hero||dealt[1]],shown={}
  function seat(name){
   if(['you','hero',players[0].toLowerCase()].includes(name.toLowerCase()))return 0
   const j=players.findIndex(v=>v.toLowerCase()===name.toLowerCase())
   return j<0?players.push(name)-1:j
  }
  for(let l of block.split('\n')){
   if(l.includes('*** SUMMARY'))break
   if(/^\**\s*(FLOP|TURN|RIVER)\b/i.test(l)){
    const cs=readCards(l)
    b=cs.length===1?b.concat(cs):cs
    paid.clear();high=0;continue
   }
   const returned=l.match(/^Uncalled bet\s+\(?[$€£]?([\d,]+(?:\.\d+)?)\)?\s+returned to (.+)$/i)
   if(returned){
    const x=Number(returned[1].replace(/,/g,''))
    if(Number.isFinite(x)&&x>0)returns.push({i:seat(returned[2].trim()),x})
    continue
   }
   let show=l.match(/^(.+?):?\s+shows?\s+\[/i)
   if(show){shown[seat(show[1])]=readCards(l);continue}
   let move=actionLine(l)
   if(!move)continue
   let {name,a,amount,ante}=move
   const i=seat(name),before=paid.get(i)||0
   if(a==='allin'){valid=false;break}
   let x=['fold','check'].includes(a)?0:a==='raise'?amount-before:amount
   if(!Number.isFinite(x)||x<0){valid=false;break}
   events.push({i,a,x,b,pot,cost:Math.max(0,high-before),to:a==='raise'?amount:undefined})
   pot+=x
   if(!ante){paid.set(i,before+x);high=Math.max(high,before+x)}
  }
  if(valid&&events.some(e=>!e.i&&e.a!=='post'))hands.push({id:'log-'+id,source:'History',...(/^\d+$/.test(id)&&Number.isSafeInteger(Number(id))?{num:Number(id)}:{}),...(returns.length?{returns}:{}),hole:readCards(dealt[2]),board:b,events,players,shown})
 }
 return hands
}
