// A finite practice ledger for one trusted organizer. Balances move between
// existing accounts, including escrow. Only the opening treasury issues units.
const seriesSupply=100000
function newSeriesLedger(){
 return {supply:seriesSupply,balances:{treasury:seriesSupply},entries:[]}
}
function seriesTransfer(ledger,id,from,to,amount){
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id)||!/^([a-zA-Z0-9_-]{1,100})$/.test(from)||!/^([a-zA-Z0-9_-]{1,100})$/.test(to)||
  from===to||!Number.isSafeInteger(amount)||amount<=0)throw Error('Invalid transfer.')
 const prior=ledger.entries.find(entry=>entry.id===id)
 if(prior){
  if(prior.from!==from||prior.to!==to||prior.amount!==amount)throw Error('Transfer ID already used.')
  return
 }
 const balance=account=>Object.hasOwn(ledger.balances,account)?ledger.balances[account]:0
 if(balance(from)<amount)throw Error('Insufficient units.')
 ledger.balances[from]=balance(from)-amount
 Object.defineProperty(ledger.balances,to,{value:balance(to)+amount,writable:true,enumerable:true,configurable:true})
 ledger.entries.push({id,from,to,amount})
}

function emptySeries(){
 const ledger=newSeriesLedger()
 seriesTransfer(ledger,'opening','treasury','player',1000)
 return {ledger,events:[]}
}
function scheduleSeriesEvent(series,name,when,bounty){
 if(!name||name.length>48||!Number.isFinite(when)||!Number.isSafeInteger(bounty)||bounty<1||bounty>1000){
  throw Error('Enter a name, valid start time, and 1–1,000 practice units.')
 }
 const event={id:crypto.randomUUID(),name,when,bounty,game:null,result:null,cancelled:false}
 seriesTransfer(series.ledger,'reserve-'+event.id,'treasury','e-'+event.id,bounty)
 series.events.push(event)
 return event
}
function cancelSeriesEvent(series,event){
 if(event.game||event.cancelled)throw Error('Only scheduled events can be cancelled.')
 seriesTransfer(series.ledger,'cancel-'+event.id,'e-'+event.id,'treasury',event.bounty)
 event.cancelled=true
}
function finishSeriesEvent(series,event,result){
 if(event.result)return
 if(event.game!==result.id||!Number.isSafeInteger(result.place)||!Number.isSafeInteger(result.entries)||
  result.place<1||result.place>result.entries)throw Error('Result does not match the event.')
 seriesTransfer(series.ledger,'finish-'+event.id,'e-'+event.id,result.place===1&&!result.exit?'player':'treasury',event.bounty)
 event.result={place:result.place,entries:result.entries,points:result.exit?0:result.entries-result.place+1,exit:!!result.exit}
}
if(typeof module!=='undefined'&&module.exports)module.exports={
 newSeriesLedger,seriesTransfer,emptySeries,scheduleSeriesEvent,cancelSeriesEvent,finishSeriesEvent
}
