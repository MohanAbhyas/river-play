// Private invitations for a player-hosted table or field. The host owns the in-memory room.
const directFriends=(()=>{
 const id=name=>document.getElementById(name)
 const seated=new Map()
 // A browser may sleep or reload between host acceptance and the join reply.
 // Retain one private retry receipt per guest only on this host.
 const joinReceipts=new Map(),passes=new Map(),retired=new WeakSet()
 let pass,deviceKey,retryTimer,displaced=false
 // Manual guests need the same turn lock, but only shared links can auto-rejoin.
 const isGuest=()=>!hostRoom&&!displaced&&mode==='guest'
 const sharedGuest=()=>isGuest()&&!!location.hash&&friendSession.directInvite===location.hash
 let missedPolls=0
 function resumeAfterDrop(force=false){
  if(displaced||!token||hostRoom||backup||standbys.size||mode!=='guest'||!room||room.phase==='finished'||friendSession.directInvite!==location.hash||channel?.relay)return
  clearTimeout(retryTimer)
  retryTimer=setTimeout(()=>{
   if(displaced||!token||hostRoom||backup||standbys.size||document.hidden||!navigator.onLine||!connection||!force&&channel?.readyState==='open'&&connection?.connectionState==='connected')return
   const start=id('sharedStart')
   lockGuest()
   if(connection)connection.onconnectionstatechange=null
   connection?.close()
   connection=channel=null
   start.disabled=false
   start.click()
  },2500)
 }
 function remembered(){
  try{
   const list=JSON.parse(friendLocal.returnSeats||'[]')
   return list.filter(x=>x.until>Date.now()&&/^[a-f0-9]{48}$/.test(x.receipt)).slice(0,12)
  }catch{return []}
 }
 function remember(name){
  if(!deviceKey||!friendSession.joinReceipt)return
  friendSession.inviteName=name
  pass=null
  const list=remembered().filter(x=>x.key!==deviceKey)
  if(id('rememberSeat').checked)list.unshift({name,key:deviceKey,receipt:friendSession.joinReceipt,until:Date.now()+86400000})
  friendLocal.returnSeats=JSON.stringify(list.slice(0,12))
 }
 function returnPanel(){
  if(!hostRoom)return
  const list=id('returnName'),old=list.value
  const names=hostRoom.players.filter(p=>p.token!==hostRoom.host).map(p=>p.name)
  list.replaceChildren(...names.map(n=>new Option(n,n)))
  if(names.includes(old))list.value=old
  id('returnPanel').hidden=!names.length
 }
 function claim(data,seat){
  for(const [other,key] of seated)if(key===seat&&other!==data){
   retired.add(other);seated.delete(other)
   // Stop the displaced tab from reclaiming the seat on its next poll.
   try{other.send(JSON.stringify({seatMoved:true}))}catch{}
  }
  seated.set(data,seat)
 }
 const pending=new Map(),grants=new Map()
 let hostRoom,guestSeat,connection,channel,mode,sequence=0
 let leasing=false,leaseUntil=0,heartbeat=0,lastCheckpoint='',backup=null,lastGrant=0,savedCheckpoint=null,sendCheckpoint=false
 const report=message=>{id('peerStatus').textContent=message}
 const disconnect=()=>{
  for(const reply of pending.values())reply({error:'Disconnected. Exchange new connection codes to resume.'})
  pending.clear()
 }
 const diagnostics={switches:0,connections:0,drops:0,hostRecoveries:0,route:'unknown',roundTrips:[],sent:0,received:0}
 let connectedAt=0,linkUp=false
 function connectionReport(){
  const {connections,drops,hostRecoveries,route,roundTrips,sent,received}=diagnostics
  const sorted=roundTrips.slice().sort((a,b)=>a-b)
  const percentile=p=>sorted.length?sorted[Math.ceil(sorted.length*p)-1]:null
  return {route,connections,drops,hostRecoveries,switches:diagnostics.switches,connectedSeconds:linkUp?Math.round((performance.now()-connectedAt)/1000):0,
   roundTripSamples:sorted.length,medianMs:percentile(.5),p95Ms:percentile(.95),sentBytes:sent,receivedBytes:received}
 }
 async function measurePath(pc,data){
  try{
   const stats=await pc.getStats()
   if(channel!==data||data.readyState!=='open')return
   const rows=[...stats.values()]
   const transport=rows.find(row=>row.type==='transport'&&row.selectedCandidatePairId)
   const pair=transport?stats.get(transport.selectedCandidatePairId):rows.find(row=>row.type==='candidate-pair'&&row.nominated&&row.state==='succeeded')
   if(!pair)return
   const types=[stats.get(pair.localCandidateId)?.candidateType,stats.get(pair.remoteCandidateId)?.candidateType].filter(Boolean)
   if(types.length===2){
    diagnostics.route=types.includes('relay')?'TURN':types.join(' / ')
    id('peerPath').textContent=types.includes('relay')?'Connection uses a TURN relay.':'Direct connection · '+types.join(' / ')+' candidates.'
   }
   if(Number.isFinite(pair.currentRoundTripTime)){
    diagnostics.roundTrips.push(Math.round(1000*pair.currentRoundTripTime))
    if(diagnostics.roundTrips.length>120)diagnostics.roundTrips.shift()
   }
   const stream=rows.find(row=>row.type==='data-channel'&&row.label==='river-friends')
   diagnostics.sent=stream?.bytesSent??pair.bytesSent??0
   diagnostics.received=stream?.bytesReceived??pair.bytesReceived??0
   const report=connectionReport()
   id('networkDetails').hidden=false
   id('networkStats').textContent=(report.medianMs===null?'Measuring round trip…':'Median '+report.medianMs+' ms · 95th percentile '+report.p95Ms+' ms')+
    ' · '+Math.ceil((report.sentBytes+report.receivedBytes)/1024)+' KB transferred · '+report.drops+' drops'
  }catch{}
 }
 function linkLost(){
  lockGuest()
  if(linkUp){diagnostics.drops++;linkUp=false}
  disconnect()
  id('peerPath').textContent=''
  if(hostRoom&&!id('sharedOutput').hidden){
   report('A guest disconnected. They can reopen this link in the same tab to resume.')
   return
  }
  if(!hostRoom&&friendSession.directInvite===location.hash&&token&&!successor){
   resumeAfterDrop()
   report('Connection interrupted. If it stays offline, reload this tab and tap Resume seat.')
   return
  }
  id('peerSetup').open=true
  report('Connection lost. Keep both tabs open. Wait for recovery, then exchange fresh codes. If direct play fails, try a TURN relay.')
 }
 // One designated successor receives scrubbed checkpoints. Other guests open
 // idle WebRTC links to it via the current host, without a signaling service.
 const peerPC=new WeakMap(),standbys=new Map()
 let successor=null
 function bySeat(seat){
  for(const [data,key] of seated)if(key===seat&&data.readyState==='open')return data
 }
 function signal(data,packet){
  if(data?.readyState==='open')data.send(JSON.stringify({standby:packet}))
 }
 function prepareSeat(key){
  const index=hostRoom.index(key)
  if(key!==successor&&key!==hostRoom.host)
   signal(bySeat(key),{op:'prepare',index,match:hostRoom.matchId})
 }
 function armField(){
  if(leasing)return
  if([...seated.keys()].some(c=>c.relay)){
   id('peerRecoveryStatus').textContent='VPN relay active. Keep this host online. Automatic migration requires direct connections.'
   return
  }
  const next=hostRoom.players.find(p=>p.token!==hostRoom.host&&bySeat(p.token))
  if(!next){report('No connected successor. Reconnect a player and enable recovery.');return}
  successor=next.token
  leasing=true;leaseUntil=Date.now()+4500
  lastCheckpoint='';savedCheckpoint=null;sendCheckpoint=true
  id('peerRecovery').checked=id('peerRecovery').disabled=true
  id('peerRecoveryStatus').textContent='Waiting for '+next.name+' to confirm the checkpoint.'
  recoveryTick()
  for(const p of hostRoom.players)prepareSeat(p.token)
 }
 function forwardSignal(data,packet){
  const sender=seated.get(data)
  if(!leasing||!hostRoom?.fieldGames||!sender||packet.match!==hostRoom.matchId)return
  const index=hostRoom.players.findIndex(p=>p.token===sender)
  if(index<0)return
  if(sender===successor){
   if(packet.op==='answer'&&Number.isInteger(packet.index))
    signal(bySeat(hostRoom.players[packet.index]?.token),packet)
   if(packet.op==='ready'&&Number.isInteger(packet.count))
    id('peerRecoveryStatus').textContent='Successor connected · '+packet.count+' of '+(hostRoom.players.length-2)+' standby links ready.'
  }else if(packet.op==='offer'){
   signal(bySeat(successor),{...packet,index})
  }
 }
 function promoteLinks(){
  if(!hostRoom.fieldGames)return
  for(const [index,link] of standbys){
   const {pc,data,match}=link
   if(match!==hostRoom.matchId||data?.readyState!=='open')continue
   const key=hostRoom.players[index]?.token
   if(!key||key===token)continue
   seated.set(data,key)
   connection=pc
   bindChannel(data,pc)
   data.send(JSON.stringify({takeover:match}))
  }
  standbys.clear()
  id('peerHandoff').hidden=true
  id('peerRecoveryStatus').textContent='Hosting restored. Connected players switched automatically. Send fresh invites to missing players.'
  // Rebuild the standby star after the new authority has taken over.
  if(hostRoom.phase!=='finished'&&seated.size)armField()
 }
 async function standbyMessage(packet,primary){
  const {index,match,op,description}=packet
  if(!Number.isInteger(index)||index<0||index>=18||typeof match!=='string')return
  if(op==='answer'){
   const link=standbys.get(index)
   if(link?.match===match&&link.attempt===packet.attempt&&description?.type==='answer')await link.pc.setRemoteDescription(description)
   return
  }
  if(op!=='prepare'&&op!=='offer')return
  if(op==='offer'&&(!backup||backup.matchId!==match||description?.type!=='offer'))return
  standbys.get(index)?.pc.close()
  const pc=new RTCPeerConnection(settings())
  const link={pc,match,attempt:packet.attempt}
  standbys.set(index,link)
  if(op==='prepare'){
   const attempt=packet.attempt||1
   setTimeout(()=>{
    if(standbys.get(index)!==link||channel!==primary||mode!=='guest'||link.data?.readyState==='open')return
    if(attempt>=3){
     id('peerRecoveryStatus').textContent='Standby link unavailable. Request a fresh invite after host loss.'
     return
    }
    id('peerRecoveryStatus').textContent='Retrying standby connection…'
    standbyMessage({...packet,attempt:attempt+1},primary).catch(()=>{
     id('peerRecoveryStatus').textContent='Standby unavailable. Request a fresh invite after host loss.'
    })
   },18000)
   const data=link.data=pc.createDataChannel('river-friends')
   data.onopen=()=>{id('peerRecoveryStatus').textContent='Standby connection ready.'}
   data.onmessage=event=>{
    if(event.data!==JSON.stringify({takeover:match})||channel!==primary||standbys.get(index)!==link||mode!=='guest')return
    diagnostics.switches++
    disconnect()
    room=null
    connection?.close()
    connection=pc
    bindChannel(data,pc)
    standbys.clear()
    data.onopen()
    id('peerRecoveryStatus').textContent='Switched to the recovered table.'
   }
   await pc.setLocalDescription(await pc.createOffer())
  }else{
   pc.ondatachannel=e=>{
    link.data=e.channel
    const update=()=>{
     if(channel!==primary)return
     const count=[...standbys.values()].filter(v=>v.data?.readyState==='open').length
     signal(primary,{op:'ready',count,match})
    }
    e.channel.onopen=update
    e.channel.onclose=update
    if(e.channel.readyState==='open')update()
   }
   await pc.setRemoteDescription(description)
   await pc.setLocalDescription(await pc.createAnswer())
  }
  await gather(pc)
  if(channel===primary&&standbys.get(index)===link)
   signal(primary,{op:op==='prepare'?'offer':'answer',description:pc.localDescription,index,match,attempt:link.attempt})
 }
 function becomeHost(snapshot,recovered=false){
  if(recovered)diagnostics.hostRecoveries++
  hostRoom=recovered?restoreRecoveryRoom(snapshot,Date.now(),room?.rev):Object.assign(Object.create(Room.prototype),snapshot)
  hostRoom.chatAt=new Map()
  guestSeat=hostRoom.players.find(player=>player.token!==token)?.token
  mode='host'
  leasing=false
  grants.clear()
  backup=null
  id('peerRecoveryStatus').textContent=''
  savedCheckpoint=null
  id('peerRecovery').checked=false
  id('peerRecovery').disabled=false
  friendSession.removeItem('directSeat')
  friendSession.directHostSeat=token
  id('peerHandoff').hidden=channel?.readyState!=='open'
  choose('host')
  if(recovered){id('peerSetup').hidden=false;id('peerSetup').open=true}
  if(recovered){
   const played=hostRoom.history?.[hostRoom.index(token)]||[]
   const finalHand=played.at(-1)?.game.num||0
   if(!hostRoom.fieldGames&&archive.id===hostRoom.matchId)archive.hands=archive.hands.filter(hand=>hand.game.num<=finalHand)
  }
  report(recovered?'Host recovered. Interrupted hands were redealt. Make a new offer to reconnect your friend.':'You are the host. Keep this tab open.')
  request('poll')
 }
 function canHost(now){
  if(!leasing||now<leaseUntil)return true
  // A former authority stays fenced even if a delayed acknowledgment arrives.
  leasing=false
  grants.clear()
  for(const data of seated.keys())data.close()
  seated.clear()
  hostRoom=null
  guestSeat=null
  mode='guest'
  friendSession.removeItem('directHostSeat')
  friendSession.directSeat=token
  id('peerHandoff').hidden=true
  id('peerRecovery').disabled=false
  id('peerRecovery').checked=false
  connection?.close()
  choose('guest')
  report('Hosting paused after losing contact. Wait for your friend’s new offer.')
  return false
 }
 function recoveryTick(){
  const now=Date.now()
  if(mode==='guest'&&backup&&now-lastGrant>=9500){
   connection?.close()
   becomeHost(backup,true)
   promoteLinks()
   return
  }
  if(mode!=='host'||!hostRoom||!leasing||!canHost(now))return
  const recipient=successor?bySeat(successor):channel
  if(recipient?.readyState!=='open')return
  const boundary=[hostRoom.matchId,...(hostRoom.fieldGames||[hostRoom,hostRoom.split]).filter(Boolean).map(table=>table.game?.num+'/'+(table.phase==='award'||table.phase==='finished')),hostRoom.side?.num,hostRoom.side?.done].join('/')
  let snapshot=sendCheckpoint?savedCheckpoint:null
  if(boundary!==lastCheckpoint){
   try{snapshot=recoveryRoom(hostRoom,successor||guestSeat,now)}
   catch{}
  }
  const proposal={serial:++heartbeat,sent:now}
  for(const [serial,sent] of grants)if(sent+4500<=now)grants.delete(serial)
  grants.set(proposal.serial,now)
  const message=JSON.stringify({lease:proposal.serial,checkpoint:snapshot})
  try{
   sendText(recipient,peerPC.get(recipient),message)
   if(snapshot){
    lastCheckpoint=boundary
    savedCheckpoint=snapshot
    sendCheckpoint=false
   }
  }catch{report('Recovery checkpoint delayed. Keep both tabs open.')}
 }
 // Ordered data channel. Frame large history batches and checkpoints by byte size.
 // Normal small messages retain the original JSON format.
 function sendText(data,pc,text){
  if(data.relay)return data.send(text)
  const limit=Math.min(pc.sctp?.maxMessageSize||16384,16384)
  const bytes=new TextEncoder().encode(text)
  if(bytes.length>2097152||data.bufferedAmount>4194304)throw Error('Connection busy. Wait for synchronization.')
  if(bytes.length<=limit){data.send(text);return}
  if(limit<1024)throw Error('The connection cannot carry the table update.')
  for(let offset=0;offset<bytes.length;offset+=limit-1){
   const end=Math.min(offset+limit-1,bytes.length)
   const frame=new Uint8Array(1+end-offset)
   frame[0]=end===bytes.length?1:0
   frame.set(bytes.subarray(offset,end),1)
   data.send(frame)
  }
 }
 function receiveText(data){
  data.binaryType='arraybuffer'
  let decoder=null,total=0,parts=[]
  return raw=>{
   if(typeof raw==='string'&&!decoder)return raw
   if(!(raw instanceof ArrayBuffer)||raw.byteLength<2||raw.byteLength>16384||
      (total+=raw.byteLength-1)>(mode==='guest'?2097152:34000)){data.close();return}
   const bytes=new Uint8Array(raw)
   decoder??=new TextDecoder()
   parts.push(decoder.decode(bytes.subarray(1),{stream:!bytes[0]}))
   if(!bytes[0])return
   const text=parts.join('')
   decoder=null;total=0;parts=[]
   return text
  }
 }
 function settings(){
  const relay=id('peerTurn').value.trim(),requireRelay=id('peerRelayOnly').checked
  if(requireRelay&&!relay)throw Error('Enter a TURN URL or turn off relay-only mode.')
  const iceServers=id('peerStun').checked&&!requireRelay?[{urls:'stun:stun.l.google.com:19302'}]:[]
  if(relay){
   if(!/^turns?:[^\s@]+$/i.test(relay))throw Error('Enter a turn: or turns: relay URL without embedded credentials.')
   iceServers.push({urls:relay,username:id('peerTurnUser').value,credential:id('peerTurnPassword').value})
  }
  return {iceServers,iceTransportPolicy:requireRelay?'relay':'all'}
 }
 function gather(pc){
  return new Promise(resolve=>{
   const done=()=>{
    pc.removeEventListener('icegatheringstatechange',check)
    clearTimeout(timer)
    resolve()
   }
   const check=()=>{if(pc.iceGatheringState==='complete')done()}
   const timer=setTimeout(done,8500)
   pc.addEventListener('icegatheringstatechange',check)
   check()
  })
 }
 function describeCandidates(pc){
  const sdp=pc.localDescription.sdp
  const relay=/ typ relay\b/.test(sdp),publicAddress=/ typ srflx\b/.test(sdp)
  id('iceResult').textContent=relay?'Relay available.':publicAddress?'Public address found. Direct play may work.':
   / typ host\b/.test(sdp)?'Local address only. For internet play try STUN or a TURN relay.':'No connection address found.'
  if(pc.getConfiguration().iceTransportPolicy==='relay'&&!relay)throw Error('No relay address. Check the TURN URL and credentials on both devices.')
  if(!/a=candidate:/.test(sdp))throw Error('No network path found. Check connectivity and try again.')
 }
 function openConnection(role){
  const pc=new RTCPeerConnection(settings())
  mode=role
  disconnect()
  if(role!=='host'||!seated.has(channel))connection?.close()
  connection=pc
  linkUp=false
  diagnostics.route='unknown'
  diagnostics.roundTrips=[]
  diagnostics.sent=diagnostics.received=0
  id('networkDetails').hidden=true
  id('peerPath').textContent=''
  id('outgoing').hidden=true
  id('peerOutput').value=''
  id('sharePeerCode').disabled=id('copyPeerCode').disabled=true
  channel=null
  pc.onconnectionstatechange=()=>{
   if(connection!==pc)return
   if(pc.connectionState==='connected'&&channel?.readyState==='open'){
    if(!linkUp){
     linkUp=true
     connectedAt=performance.now()
     diagnostics.connections++
    }
    report('Reconnected. Check the current turn before acting.')
    if(token)request('poll')
   }
   if(['disconnected','failed','closed'].includes(pc.connectionState)){
    linkLost()
   }
  }
  return pc
 }
 function bindChannel(data,pc){
  if(pc!==connection){data.close();return}
  channel=data
  peerPC.set(data,pc)
  data.onopen=async()=>{
   sendCheckpoint=true
   if(channel!==data&&!automatic.has(data))return
   id('sharedJoin').hidden=true
   id('peerSetup').open=false
   id('freshTable').hidden=true
   id('peerInput').value=id('peerOutput').value=''
   id('outgoing').hidden=true
   choose(mode)
   if(!room?.game)window.scrollTo(0,0)
   report('Connected. '+(mode==='guest'?'Join the table or resume your seat.':'Your friend can now join.'))
   if(mode==='guest'){
    missedPolls=0
    if(token)request('poll')
    else entry()
   }
   diagnostics.connections++
   linkUp=true
   connectedAt=performance.now()
   await measurePath(pc,data)
  }
  data.onclose=()=>{if(channel===data&&connection===pc&&pc.connectionState!=='closed')linkLost()}
  const read=receiveText(data)
  data.onmessage=event=>{
   if(retired.has(data)||channel!==data&&!seated.has(data)&&!automatic.has(data))return
   const text=read(event.data)
   if(!text||mode==='host'&&text.length>65536)return
   let packet
   try{packet=JSON.parse(text)}catch{return}
   if(mode==='guest'){
    if(packet?.seatMoved){
     displaced=true
     clearTimeout(retryTimer)
     friendSession.removeItem('directSeat')
     friendSession.removeItem('joinReceipt')
     token=null;room=g=null;backup=null
     disconnect()
     id('content').textContent='Your seat is active on another tab or device.'
     notice('Continue there. This tab is disconnected.')
     data.close()
     return
    }
    if(packet?.standby){
     standbyMessage(packet.standby,data).catch(()=>{id('peerRecoveryStatus').textContent='Standby unavailable. Use a new invite after host loss.'})
     return
    }
    if(packet?.handoff&&packet.handoff.host===token)becomeHost(packet.handoff)
    else if(Number.isSafeInteger(packet?.lease)){
     if(packet.checkpoint?.host===token){
      backup=packet.checkpoint
      id('peerRecoveryStatus').textContent='This browser has a recovery checkpoint.'
     }
     if(backup){
      lastGrant=Date.now()
      data.send(JSON.stringify({leaseAck:packet.lease}))
     }
    }else pending.get(packet?.id)?.(packet.result)
    return
   }
   if(!hostRoom||!canHost(Date.now()))return
   if(packet?.standby){forwardSignal(data,packet.standby);return}
   if(leasing&&grants.has(packet?.leaseAck)&&(!successor?data===channel:seated.get(data)===successor)){
    if(successor&&id('peerRecoveryStatus').textContent.startsWith('Waiting'))id('peerRecoveryStatus').textContent='Checkpoint confirmed · preparing standby connections.'
    leaseUntil=Math.max(leaseUntil,grants.get(packet.leaseAck)+4500)
    grants.delete(packet.leaseAck)
    return
   }
   if(text.length>(packet?.message?.op==='voice'?34000:4096)||!packet?.message||!Number.isSafeInteger(packet.id))return
   const msg=packet.message
   let result
   try{
    if(msg.op==='join'){
     const key=typeof msg.receipt==='string'&&/^[a-f0-9]{48}$/.test(msg.receipt)?msg.receipt:null
     let prior=key&&joinReceipts.get(key)
     if(msg.pass&&!prior){
      const ticket=passes.get(msg.pass)
      if(!key||!ticket||ticket.until<=Date.now()||!hostRoom.players.some(p=>p.token===ticket.seat)||seated.has(data))throw Error('Seat link expired or already used. Ask the host for a new private link.')
      prior=ticket.seat
      passes.delete(msg.pass)
      for(const [receipt,seat] of joinReceipts)if(seat===prior)joinReceipts.delete(receipt)
      joinReceipts.set(key,prior)
     }
     if(prior&&hostRoom.players.some(p=>p.token===prior)){
      if(seated.has(data)&&seated.get(data)!==prior)throw Error('Seat unavailable.')
      result=roomRequest(hostRoom,{op:'poll',token:prior},Date.now())
      result.token=prior
      if(successor===prior)sendCheckpoint=true
     }else{
      if(seated.has(data)||leasing)throw Error('Seat unavailable.')
      result=roomRequest(hostRoom,{...msg,token:hostRoom.invite},Date.now())
      if(key)joinReceipts.set(key,result.token)
     }
     guestSeat=result.token
     claim(data,result.token)
     returnPanel()
     if(successor&&prior&&prior!==successor)prepareSeat(prior)
     choose('host')
     id('peerHandoff').hidden=hostRoom.players.length!==2
    }else{
     if(!seated.has(data)&&(channel===data||automatic.has(data))&&msg.token!==hostRoom.host&&hostRoom.players.some(p=>p.token===msg.token)){
      if(automatic.has(data)&&[...joinReceipts.values()].includes(msg.token)&&joinReceipts.get(msg.receipt)!==msg.token)throw Error('Seat moved to another device.')
      claim(data,msg.token)
      if(successor&&msg.token!==successor)prepareSeat(msg.token)
      else if(successor){
       sendCheckpoint=true
       recoveryTick()
       for(const p of hostRoom.players)prepareSeat(p.token)
      }
     }
     if(!seated.has(data)||msg.token!==seated.get(data)||!['poll','move','reveal','chat','react','voice','fast','vote','offer'].includes(msg.op))throw Error('Guest action unavailable.')
     result=roomRequest(hostRoom,msg,Date.now())
    }
   }catch(error){result={error:error.message}}
   try{sendText(data,pc,JSON.stringify({id:packet.id,result}))}
   catch{report('Sync delayed. Keep this tab open.') }
  }
 }
 async function localCode(pc,description){
  await pc.setLocalDescription(description)
  await gather(pc)
  describeCandidates(pc)
  id('sharePeerCode').disabled=false
  id('peerOutput').value=JSON.stringify(pc.localDescription)
  id('copyPeerCode').disabled=false
  id('outgoing').hidden=false
  id('inviteLink').hidden=description.type!=='offer'||location.protocol!=='https:'
  choose(mode)
  id('networkOptions').open=false
  if(!room?.game)id('outgoing').scrollIntoView({block:'nearest'})
 }
 function readCode(type){
  const raw=id('peerInput').value.trim()
  if(raw.length>65536)throw Error('Connection code is too long.')
  let description
  try{description=JSON.parse(unpackInvite(raw))}catch{throw Error('Paste the complete '+type+' code from your friend.')}
  if(description?.type!==type||typeof description.sdp!=='string')throw Error('Paste the '+type+' code from your friend.')
  return description
 }
 function choose(role){
  const host=role==='host'
  const waiting=host&&connection?.signalingState==='have-local-offer'
  id('chooseHost').setAttribute('aria-pressed',String(host))
  id('chooseGuest').setAttribute('aria-pressed',String(!host))
  id('chooseHost').disabled=!!token&&!hostRoom
  id('chooseGuest').disabled=!!hostRoom
  id('hostNameField').hidden=!host||!!hostRoom
  id('inputField').hidden=host&&!waiting
  id('inputTitle').textContent=host?'Paste the answer from your friend':'Paste the invite code or link'
  id('makeOffer').hidden=!host
  id('makeOffer').textContent=hostRoom?.phase==='lobby'&&guestSeat&&!waiting?'Invite next player':waiting?'Replace invite':hostRoom?'Create reconnect invite':'Create invite'
  id('makeOffer').classList.toggle('primary',!waiting)
  id('applyAnswer').hidden=!waiting
  id('applyAnswer').classList.add('primary')
  id('makeAnswer').hidden=host
  id('roleHelp').textContent=host?(waiting?'Send the invite privately. Keep this tab open, then paste the answer below.':'Choose your network, then create a private invite for one friend.'):
   'Paste your friend’s invite, create an answer and send it back. Enter your name once the host connects.'
  id('recoveryControls').hidden=!hostRoom||!guestSeat
 }
 // The invite goes in the URL fragment. Never put session tokens, a password or
 // a relay configuration into a share link. Accepting always needs a user action.
 function linkForOffer(){
  return location.origin+location.pathname+'#river='+btoa(id('peerOutput').value).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
 }
 function unpackInvite(raw){
  if(!raw.includes('#river='))return raw
  const encoded=raw.slice(raw.indexOf('#river=')+7)
  if(!/^[a-zA-Z0-9_-]{1,65536}$/.test(encoded))throw Error('Copy the entire invitation again.')
  return atob(encoded.replaceAll('-','+').replaceAll('_','/'))
 }
 function showInvite(){
  if(!location.hash.startsWith('#river='))return
  id('peerSetup').hidden=false
  const raw=location.hash
  history.replaceState(null,'',location.pathname+location.search)
  if(hostRoom)return report('Open the invite in a separate tab.')
  try{
   const code=unpackInvite(raw)
   if(JSON.parse(code)?.type!=='offer')throw Error()
   id('peerInput').value=code
   choose('guest')
   report('Invite ready. Choose your network, then create an answer.')
  }catch{report('Incomplete invitation. Ask the host for a fresh invite code.')}
 }
 // MQTT clean sessions. New links support automatic fallback.
 async function rendezvous(secret,hosting,name,pinned){
  const bytes=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b)
  const raw=Uint8Array.from(secret.match(/../g),x=>parseInt(x,16))
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',raw))
  const topic='river/v1/'+Array.from(hash.slice(0,16),b=>b.toString(16).padStart(2,'0')).join('')
  const client=roomKey().slice(0,20),listen=topic+'/'+(hosting?'host':client)
  const str=s=>[s.length>>8,s.length&255,...bytes(s)]
  const answers=new Map()
  let stop=false,offer,guestPC
  // The invitation pins the host public key. Keep private snapshots off the
  // shared introduction key by deriving a different session key per peer.
  const relay=hosting||!!pinned,peers=new Map()
  const ec={name:'ECDH',namedCurve:'P-256'}
  const keys=relay?await crypto.subtle.generateKey(ec,false,['deriveKey']):null
  const to64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)))
  const from64=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0))
  const pub=relay?to64(await crypto.subtle.exportKey('raw',keys.publicKey)):''
  let transmit,linked=false,queue=Promise.resolve()
  async function relayPeer(dest,remote){
   const publicKey=await crypto.subtle.importKey('raw',from64(remote),ec,false,[])
   const secretKey=await crypto.subtle.deriveKey({name:'ECDH',public:publicKey},keys.privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
   let serial=0,last=0,tx=Promise.resolve(),parts=[],part=0,message=0
   const address=hosting?dest:client
   function cipher(iv,n,outgoing){
    return {name:'AES-GCM',iv,additionalData:bytes(JSON.stringify([address,hosting===outgoing,n]))}
   }
   const data={relay:true,readyState:'open',bufferedAmount:0,
    close(){this.readyState='closed';this.onclose?.()},
    send(text){
     if(this.readyState!=='open'||typeof text!=='string'||text.length>2097152||this.bufferedAmount>4194304)throw Error('Relay busy.')
     this.bufferedAmount+=text.length
     tx=tx.then(async()=>{
      const seq=++message
      for(let j=0;j<text.length;j+=9000){
       const iv=crypto.getRandomValues(new Uint8Array(12)),n=++serial
       const chunk=JSON.stringify([seq,j/9000,j+9000>=text.length,text.slice(j,j+9000)])
       const box=await crypto.subtle.encrypt(cipher(iv,n,true),secretKey,bytes(chunk))
       await transmit(dest,{type:'frame',n,iv:to64(iv),box:to64(box)})
      }
     }).catch(()=>report('Relay interrupted. Retrying…')).finally(()=>{this.bufferedAmount-=text.length})
    }}
   return {data,remote,async read(frame){
    if(frame.n<=last||!Number.isSafeInteger(frame.n)||data.readyState!=='open')return
    const raw=await crypto.subtle.decrypt(cipher(from64(frame.iv),frame.n,false),secretKey,from64(frame.box))
    const [seq,index,end,body]=JSON.parse(decode(raw))
    last=frame.n
    if(index===0){part=seq;parts=[]}
    if(part!==seq||index!==parts.length||index>233||typeof body!=='string'||body.length>9000)return
    parts.push(body)
    if(!end)return
    const text=parts.join('');parts=[]
    if(!hosting&&!linked){
     if(text!=='ready')return
     linked=true;mode='guest';data.subscribed=true
     attachRelay(data)
     if(!token){id('nickname').value=name;id('takeSeat').requestSubmit()}
    }else data.onmessage?.({data:text})
   }}
  }
  function attachRelay(data){
   const pc={close:()=>data.close(),connectionState:'connected',getStats:async()=>new Map()}
   connection=pc;automatic.add(data);bindChannel(data,pc);data.onopen()
   diagnostics.route='Encrypted VPN relay'
   report('VPN relay connected. Keep the host tab open.')
  }
  async function relayMessage(from,d){
   if(!relay)return
   const dest=hosting?from:'host'
   if(hosting&&d.type==='hello'&&hostRoom){
    if(!peers.has(dest)){
     for(const [key,peer] of peers)if(peer.data.readyState==='closed')peers.delete(key)
    if(peers.size>=36)return
     const peer=await relayPeer(dest,d.pub)
     peers.set(dest,peer)
     attachRelay(peer.data)
    }
    const peer=peers.get(dest)
    if(peer.remote===d.pub)peer.data.send('ready')
   }else if(d.type==='frame')await peers.get(dest)?.read(d)
  }
  if(relay&&!hosting)peers.set('host',await relayPeer('host',pinned))
  let fallback=false
  function connect(){
   if(stop||hosting&&!hostRoom)return
   const ws=new WebSocket('wss://broker.hivemq.com:8884/mqtt','mqtt')
   ws.binaryType='arraybuffer'
   if(!hosting&&relay)peers.get('host').data.reopen=()=>ws.close()
   let pending=new Uint8Array(),ready=false
   function send(type,data){
    if(ws.readyState!==1)return
    const header=[type]
    let n=data.length
    do{header.push((n%128)+(n>=128?128:0));n>>=7}while(n)
    ws.send(Uint8Array.from([...header,...data]))
   }
   async function publish(dest,description){
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const msg=bytes(JSON.stringify({client,description,time:Date.now()}))
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,msg)
    send(48,[...str(topic+'/'+dest),...iv,...new Uint8Array(encrypted)])
   }
   transmit=publish
   async function receive(body){
    const start=2+body[0]*256+body[1]
    if(decode(body.slice(2,start))!==listen)return
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:body.slice(start,start+12)},key,body.slice(start+12))
    const {client:from,description:d,time}=JSON.parse(decode(clear))
    if(!/^[a-f0-9]{20}$/.test(from)||Math.abs(time-Date.now())>120000)return
    if(d.type==='frame'||d.type==='hello'){
     await relayMessage(from,d)
     return
    }
    if(!hosting){
     if(d.type==='answer'&&guestPC?.signalingState==='have-local-offer')await guestPC.setRemoteDescription(d)
     return
    }
    if(!hostRoom||d.type!=='offer')return
    if(answers.has(from)){
     const cached=answers.get(from)
     if(cached)await publish(from,cached)
     return
    }
    if(answers.size>=36)return
    answers.set(from,null)
    answerOffer(from,d).catch(()=>answers.delete(from))
   }
   async function answerOffer(from,d){
    const pc=new RTCPeerConnection(settings())
    setTimeout(()=>{answers.delete(from);if(pc.connectionState!=='connected')pc.close()},60000)
    pc.ondatachannel=e=>{
     if(!hostRoom){pc.close();return}
     connection=pc
     automatic.add(e.channel)
     bindChannel(e.channel,pc)
     if(e.channel.readyState==='open')e.channel.onopen()
    }
    await pc.setRemoteDescription(d)
    await pc.setLocalDescription(await pc.createAnswer())
    await gather(pc)
    answers.set(from,pc.localDescription)
    await publish(from,pc.localDescription)
   }
   async function joined(){
    ready=true
    if(hosting){
     returnPanel()
     id('sharedURL').value=location.origin+location.pathname+'#table='+secret+(relay?'&vpn='+encodeURIComponent(pub):'')
     id('sharedOutput').hidden=false
     id('sharedJoin').hidden=true
     return report('Link ready. Share the same link with every player.')
    }
    if(fallback){
     if(!linked)await publish('host',{type:'hello',pub})
     else if(channel===peers.get('host')?.data){
      channel.subscribed=true
      channel.reopen=()=>ws.close()
      resumeGuest()
     }
     return
    }
    if(!guestPC){
     guestPC=openConnection('guest')
     const data=guestPC.createDataChannel('river-friends')
     bindChannel(data,guestPC)
     data.addEventListener('open',()=>{
      if(fallback||stop){data.close();return}
      stop=true;ws.close()
      if(!token){id('nickname').value=name;id('takeSeat').requestSubmit()}
     })
     await guestPC.setLocalDescription(await guestPC.createOffer())
     await gather(guestPC)
     if(fallback||stop)return
     offer=guestPC.localDescription
    }
    if(!fallback&&offer)await publish('host',offer)
   }
   if(!hosting&&relay&&!fallback)setTimeout(()=>{
    if(stop||linked||fallback||ws.readyState===3)return
    fallback=true
    if(connection===guestPC)connection=null
    guestPC?.close()
    id('sharedStart').textContent='Connecting via relay…'
    report('Trying encrypted relay…')
    if(ready&&ws.readyState===1)publish('host',{type:'hello',pub})
   },9000)
   ws.onopen=()=>send(16,[...str('MQTT'),4,2,0,45,...str(client)])
   ws.onmessage=event=>{
    const incoming=new Uint8Array(event.data)
    if(pending.length+incoming.length>100000)return ws.close()
    pending=new Uint8Array([...pending,...incoming])
    while(pending.length>=2){
     let i=1,len=0,k=1,x
     do{
      if(i>=pending.length)return
      if(i>4)return ws.close()
      x=pending[i++];len+=(x&127)*k;k*=128
     }while(x&128)
     if(i+len>pending.length)return
     const type=pending[0]>>4,body=pending.slice(i,i+len)
     pending=pending.slice(i+len)
     if(type===2)send(130,[0,1,...str(listen),0])
     if(type===9)joined().catch(()=>report('Connection setup failed. Check network options and reload.'))
     // Preserve MQTT order across asynchronous decryption of relay fragments.
     if(type===3)queue=queue.then(()=>receive(body)).catch(()=>{})
    }
   }
   const ping=setInterval(()=>{
    if(stop||hosting&&!hostRoom){ws.close();return}
    if(ready)send(192,[])
    if(!hosting&&fallback&&ready&&!linked)publish('host',{type:'hello',pub})
    if(!hosting&&!fallback&&offer&&guestPC.signalingState==='have-local-offer')publish('host',offer)
   },hosting?20000:3500)
   ws.onclose=()=>{
    clearInterval(ping)
    if(stop||hosting&&!hostRoom)return
    if(!hosting&&linked&&channel===peers.get('host')?.data){
     channel.subscribed=false
     lockGuest()
     disconnect()
    }
    report('Invite service disconnected. Retrying…')
    setTimeout(connect,3500)
   }
   if(!hosting)setTimeout(()=>{
    if(!stop&&!linked&&ws.readyState!==3){
     id('sharedJoin').hidden=false
     stop=true;ws.close();guestPC?.close()
     id('sharedStart').disabled=false
     id('sharedStart').textContent='Try again'
     report(relay?'Connection timed out. Confirm the host tab is open and try again.':'Ask the host for a new tournament link with automatic relay.')
    }
   },45000)
  }
  connect()
 }
 const automatic=new WeakSet()
 function sharedSetup(){
  const ticket=location.hash.match(/^#table=[a-f0-9]{64}&vpn=[a-zA-Z0-9%]+&seat=([a-f0-9]{48})$/)
  if(ticket){
   pass=ticket[1]
   history.replaceState(null,'',location.href.split('&seat=')[0])
  }
  const match=location.hash.match(/^#table=([a-f0-9]{64})(?:&vpn=([a-zA-Z0-9%]+))?$/)
  const pinned=match?.[2]?decodeURIComponent(match[2]):null
  // A seat credential may only be resumed on the invitation that issued it.
  if(match&&(pass||friendSession.directInvite!==match[0])){
   token=undefined
   friendSession.removeItem('directSeat')
   friendSession.removeItem('directHostSeat')
   friendSession.removeItem('joinReceipt')
   friendSession.removeItem('inviteName')
  }
  if(match)friendSession.directInvite=match[0]
  let saved
  const lookup=match&&pinned?crypto.subtle.digest('SHA-256',new TextEncoder().encode(match[0])).then(hash=>{
   deviceKey=btoa(String.fromCharCode(...new Uint8Array(hash)))
   if(pass||token||friendSession.joinReceipt)return
   saved=remembered().find(x=>x.key===deviceKey)
   if(saved&&document.activeElement!==id('sharedName')&&!id('sharedStart').disabled){
    id('sharedName').value=saved.name
    id('sharedStart').textContent='Resume as '+saved.name
    id('sharedName').oninput=()=>{id('sharedStart').textContent=id('sharedName').value.trim()===saved.name?'Resume as '+saved.name:'Join tournament'}
   }
  }):null
  id('rememberLabel').hidden=!match
  id('returnName').onchange=()=>{id('returnURL').hidden=true;id('returnURL').value=''}
  id('returnCopy').onclick=async()=>{
   const player=hostRoom?.players.find(p=>p.name===id('returnName').value&&p.token!==hostRoom.host)
   if(!player)return
   for(const [key,t] of passes)if(t.seat===player.token||t.until<=Date.now())passes.delete(key)
   const secret=roomKey()
   passes.set(secret,{seat:player.token,until:Date.now()+600000})
   const output=id('returnURL')
   output.value=id('sharedURL').value+'&seat='+secret
   output.hidden=true
   try{await navigator.clipboard.writeText(output.value);id('copyNotice').textContent='Private seat link copied for '+player.name+'. Send only to them.'}
   catch{output.hidden=false;output.select();id('copyNotice').textContent='Copy the selected private link for '+player.name+'.'}
  }
  // Mobile browsers can reuse the current document for fragment-only navigation.
  window.addEventListener('hashchange',event=>{
   if(!location.hash.startsWith('#table=')&&!new URL(event.oldURL).hash.startsWith('#table='))return
   if(hostRoom||room||id('sharedStart').disabled){
    history.replaceState(null,'',event.oldURL)
    notice('Your table is still open. Use another tab for a different invite.')
   }else location.reload()
  })
  if(id('peerGuide'))id('peerGuide').innerHTML=openingGuide(true)
  if(match)id('vpnLabel').textContent='Play chips only · Join only if you trust the host. Keep this tab open.'
  if(match&&!pinned)id('vpnLabel').textContent='Direct only. For automatic fallback ask the host for a fresh link.'
  id('sharedName').value=(match&&friendSession.inviteName)||friendLocal.friendName||''
  if(match){
   id('peerSetup').open=false
   id('sharedStart').textContent=token?'Resume seat':'Join tournament'
   id('sharedHeading').textContent=pass?'Return to your seat':'Join a private tournament'
   if(pass){
    id('sharedName').parentElement.hidden=true
    id('nameHelp').hidden=true
    id('sharedName').value='Returning'
    id('sharedStart').textContent='Claim my seat'
   }
   if(token&&friendSession.inviteName)setTimeout(()=>id('sharedStart').click(),0)
  }
  id('sharedName').addEventListener('input',()=>{
   id('sharedName').removeAttribute('aria-invalid')
   id('nameError').hidden=true
  })
  id('sharedName').onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing){e.preventDefault();id('sharedStart').click()}
  }
  function wake(){
   if(!isGuest()||!room||document.hidden)return
   resumeGuest()
   if(sharedGuest()&&(channel?.readyState!=='open'||connection?.connectionState!=='connected'))resumeAfterDrop()
  }
  window.addEventListener('offline',lockGuest)
  window.addEventListener('online',wake)
  window.addEventListener('pageshow',e=>{if(e.persisted)wake()})
  document.addEventListener('visibilitychange',wake)
  const share=id('shareGroup')
  share.hidden=!navigator.share
  share.onclick=async()=>{
   try{await navigator.share({title:'River Friends',url:id('sharedURL').value})}
   catch(e){if(e.name!=='AbortError')id('copyNotice').textContent='Use Copy link to share this invite.'}
  }
  window.addEventListener('beforeunload',e=>{
   if(hostRoom&&!id('sharedOutput').hidden&&hostRoom.phase!=='finished'){
    e.preventDefault();e.returnValue=true
   }
  })
  id('sharedCopy').onclick=async()=>{
   try{await navigator.clipboard.writeText(id('sharedURL').value);id('copyNotice').textContent='Link copied. Send it privately to your group.'}
   catch{id('linkDetails').open=true;id('sharedURL').select();id('copyNotice').textContent='Link selected. Use Copy.'}
  }
  id('sharedStart').onclick=async()=>{
   try{
    if(id('sharedStart').disabled)return
    const field=id('sharedName'),error=id('nameError')
    let name
    try{name=nickname(field.value)}catch(e){
     field.setAttribute('aria-invalid','true')
     error.textContent=e.message
     error.hidden=false
     field.focus()
     return
    }
    if(hostRoom||channel?.readyState==='open')throw Error('Open a new tab for a different room.')
    if(match){
     id('sharedStart').disabled=true
     await lookup
     if(saved&&name===saved.name&&!pass)friendSession.joinReceipt=saved.receipt
     friendSession.inviteName=name
     if(!friendSession.joinReceipt)friendSession.joinReceipt=roomKey()
    }
    id('sharedName').blur()
    id('sharedStart').disabled=true
    id('sharedStart').textContent=match?'Connecting…':'Creating link…'
    id('peerStun').checked=true
    if(!pinned)settings()
    if(!match){
     friendSession.removeItem('directInvite')
     friendSession.removeItem('directSeat')
     hostRoom=new Room()
     hostRoom.direct=true
     token=hostRoom.join(hostRoom.host,name)
     mode='host'
     friendSession.directHostSeat=token
     await request('poll')
    }
    id('peerSetup').open=false
    report(match?'Finding your host…':'Creating a private invite…')
    await rendezvous(match?match[1]:roomKey()+roomKey().slice(0,16),!match,name,pinned)
   }catch(e){id('sharedStart').disabled=false;id('sharedStart').textContent='Try again';report(e.message)}
  }
 }
 function setup(){
  if(new URLSearchParams(location.search).has('advanced'))id('peerSetup').hidden=false
  sharedSetup()
  setInterval(()=>{if(channel?.readyState==='open')measurePath(connection,channel)},5000)
  id('saveNetwork').onclick=()=>{
   const link=document.createElement('a')
   link.href=URL.createObjectURL(new Blob([JSON.stringify(connectionReport(),null,2)],{type:'application/json'}))
   link.download='river-network.json'
   link.click()
   setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  id('chooseHost').onclick=()=>choose('host')
  id('chooseGuest').onclick=()=>choose('guest')
  id('inviteLink').onclick=async()=>{
   try{await navigator.clipboard.writeText(linkForOffer());report('Private link copied. Wait for your friend’s answer.')}
   catch{report('Copy unavailable. Send the invite code instead.')}
  }
  window.addEventListener('hashchange',showInvite)
  id('sharePeerCode').hidden=!navigator.share
  id('sharePeerCode').onclick=async()=>{
   try{await navigator.share(id('inviteLink').hidden?{text:id('peerOutput').value}:{url:linkForOffer()})}
   catch(error){if(error.name!=='AbortError')report('Sharing unavailable. Copy the code instead.')}
  }
  id('checkPath').onclick=async()=>{
   let probe
   id('checkPath').disabled=true
   id('iceResult').textContent='Checking this device…'
   try{
    probe=new RTCPeerConnection(settings())
    probe.createDataChannel('probe')
    await probe.setLocalDescription(await probe.createOffer())
    await gather(probe)
    describeCandidates(probe)
   }catch(error){id('iceResult').textContent=error.message}
   finally{probe?.close();id('checkPath').disabled=false}
  }
  id('copyPeerCode').onclick=async()=>{
   const output=id('peerOutput')
   try{await navigator.clipboard.writeText(output.value);report('Code copied. Send it privately to your friend.')}
   catch{output.select();report('The code is selected. Use your device’s Copy command.')}
  }
  if(typeof RTCPeerConnection==='undefined'){
   report('This browser does not support direct play. Use a browser with WebRTC enabled.')
   for(const key of ['checkPath','makeOffer','makeAnswer','applyAnswer'])id(key).disabled=true
   return
  }
  const controls=['makeOffer','makeAnswer','applyAnswer'].map(id)
  function wrap(action,replace=false){
   return async()=>{
    if(replace&&hostRoom&&leasing&&!successor)throw Error('Recovery is active. Finish the game before adding players.')
    if(replace&&!seated.has(channel)&&channel?.readyState==='open'&&connection?.connectionState==='connected'&&
      !confirm('Replace this active connection? Both players will need to exchange new codes.'))return
    id('peerSetup').open=true
    controls.forEach(button=>button.disabled=true)
    try{await action()}
    catch(error){report('Connection setup failed. '+error.message)}
    finally{controls.forEach(button=>button.disabled=false)}
   }
  }
  id('makeOffer').onclick=wrap(async()=>{
   if(mode==='guest'&&token)throw Error('Use a separate tab to host a new game.')
   if(!hostRoom){
    const fresh=new Room()
    fresh.direct=true
    token=fresh.join(fresh.host,id('peerName').value)
    hostRoom=fresh
    friendSession.directHostSeat=token
    await request('poll')
   }
   id('peerInput').value=''
   const pc=openConnection('host')
   bindChannel(pc.createDataChannel('river-friends'),pc)
   report('Gathering the offer…')
   await localCode(pc,await pc.createOffer())
   report('Send your offer code privately. Paste the answer you receive, then apply it.')
  },true)
  id('makeAnswer').onclick=wrap(async()=>{
   if(hostRoom)throw Error('Use a separate tab to join another game.')
   choose('guest')
   const offer=readCode('offer'),pc=openConnection('guest')
   pc.ondatachannel=event=>bindChannel(event.channel,pc)
   await pc.setRemoteDescription(offer)
   report('Gathering the answer…')
   await localCode(pc,await pc.createAnswer())
   report('Send the answer code privately. Wait for the host to apply it.')
  },true)
  id('applyAnswer').onclick=wrap(async()=>{
   if(mode!=='host'||!connection)throw Error('Create an offer first.')
   await connection.setRemoteDescription(readCode('answer'))
   report('Connecting… Recreate the offer if the connection fails.')
  })
  id('peerRecovery').onchange=()=>{
   if(!id('peerRecovery').checked)return
   try{
    if(!hostRoom||channel?.readyState!=='open')throw Error('Connect the guest first.')
    if(hostRoom.registration(Date.now())?.open||hostRoom.pendingSeats?.length)throw Error('Close registration and let new players take their seats first.')
    if(hostRoom.fieldGames)return armField()
    recoveryRoom(hostRoom,guestSeat,Date.now())
    if(!hostRoom.split&&!hostRoom.side&&hostRoom.phase!=='award'&&hostRoom.phase!=='finished')throw Error('Enable recovery once a single-table hand finishes.')
    leasing=true
    leaseUntil=Date.now()+4500
    lastCheckpoint=''
    id('peerRecovery').disabled=true
    recoveryTick()
    report('Automatic recovery enabled. A disconnected host stops accepting moves.')
   }catch(error){
    id('peerRecovery').checked=false
    report(error.message)
   }
  }
  setInterval(recoveryTick,900)
  id('peerHandoff').onclick=wrap(async()=>{
   if(!hostRoom||channel?.readyState!=='open')throw Error('Connect the guest first.')
   const next=handoffRoom(hostRoom,guestSeat,Date.now())
   const payload=JSON.stringify({handoff:next})
   sendText(channel,connection,payload)
   hostRoom=null
   guestSeat=null
   mode='guest'
   leasing=false
   backup=null
   id('peerRecovery').disabled=false
   id('peerRecovery').checked=false
   friendSession.removeItem('directHostSeat')
  friendSession.directSeat=token
   id('peerHandoff').hidden=true
   choose('guest')
   report('Hosting passed to your friend. You are still in the game.')
  })
  mode=token?'guest':undefined
  choose(mode||'host')
  showInvite()
  if(token){
   report('Resume your seat with a new invite from the current host. To start a different game, open a fresh tab.')
   id('freshTable').hidden=false
  }
 }
 function call(message){
  if(hostRoom){
   if(!canHost(Date.now()))throw Error('Waiting for the new host.')
   if(leasing&&message.op==='rematch')return {error:'Open a fresh Direct Friends tab to start a new room after a recovery-enabled game.'}
   try{
    const result=roomRequest(hostRoom,message,Date.now())
    if(message.op==='start'&&hostRoom.fieldGames&&hostRoom.players.length>1&&!hostRoom.lateLevels){
     if(id('sharedOutput').hidden||!id('stableHost').checked)armField()
     else id('peerRecoveryStatus').textContent='Fixed host · guests may reconnect using the same invitation. Keep the host online.'
    }
    if(message.op==='remove'){
     returnPanel()
     for(const [key,seat] of joinReceipts)if(!hostRoom.players.some(p=>p.token===seat))joinReceipts.delete(key)
     for(const [data,key] of seated)if(!hostRoom.players.some(p=>p.token===key)){data.close();seated.delete(data)}
     guestSeat=hostRoom.players[1]?.token;id('peerHandoff').hidden=true
    }
    return result
   }catch(error){return {error:error.message}}
  }
  if(channel?.readyState!=='open')throw Error('Direct connection unavailable.')
  if(['join','poll'].includes(message.op)&&friendSession.directInvite===location.hash&&friendSession.joinReceipt){
   message={...message,receipt:friendSession.joinReceipt,...(message.op==='join'&&pass?{pass}:{})}
  }
  return new Promise(resolve=>{
   const id=++sequence
   const timeout=setTimeout(()=>finish({error:'Request timed out. The next sync will check the table.'}),4000)
   const transport=channel
   function finish(result){
    clearTimeout(timeout)
    pending.delete(id)
    if(message.op==='poll'&&channel===transport&&sharedGuest()){
     if(!result.error)missedPolls=0
     else if(result.error.startsWith('Request timed out')&&++missedPolls>=2){
      // A suspended mobile socket may still report open after changing networks.
      missedPolls=0
      if(transport.relay)transport.reopen?.()
      else resumeAfterDrop(true)
     }
    }
    resolve(result)
   }
   pending.set(id,finish)
   try{sendText(channel,connection,JSON.stringify({id,message}))}catch{finish({error:'Direct connection lost.'})}
  })
 }
 return {setup,call,remember,isGuest,sharedGuest,connectionReport,ready:()=>!!hostRoom||channel?.readyState==='open'&&(!channel.relay||channel.subscribed)}
})()
