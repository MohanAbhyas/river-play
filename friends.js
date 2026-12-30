// Shared sounds are room-only. Use authenticated table requests, separate
// from betting so a clip transfer cannot hold a player's action controls.
let sharedSounds={rev:null,items:[]}
const soundCache=new Map(),reviewedSounds=new Set()
function mySoundKey(){return room?'friend:'+room.players[room.viewer]:''}
async function voiceRequest(task,data={}){
 const payload={op:'voice',token,task,...data}
 const result=directMode?await directFriends.call(payload):await (await fetch('/table',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(5000)
 })).json()
 if(result.error)throw Error(result.error)
 return result
}
async function fetchSound(item){
 const result=await voiceRequest('listen',{id:item.id})
 if(!sharedSounds.items.includes(item)||typeof result.samples!=='string'||result.samples.length>32000)return
 const blob=actionWave(Uint8Array.from(atob(result.samples),c=>c.charCodeAt(0)))
 soundCache.set(item.id,blob)
 return blob
}
function tableSound(slot,action){
 if(!state.hearShared)return
 const item=sharedSounds.items.find(c=>c.approved&&'friend:'+c.name===slot&&c.action===action)
 if(item&&!state.mutedPlayers.includes(item.name))return soundCache.get(item.id)
}
let fetchingSound=false
function receiveSounds(update){
 if(update){
  sharedSounds=update
  const ids=new Set(update.items.map(c=>c.id))
  for(const key of soundCache.keys())if(!ids.has(key))soundCache.delete(key)
  for(const key of reviewedSounds)if(!ids.has(key))reviewedSounds.delete(key)
  renderSounds()
 }
 if(fetchingSound||!state.hearShared||!state.voices)return
 const item=sharedSounds.items.find(c=>c.approved&&!soundCache.has(c.id)&&!state.mutedPlayers.includes(c.name))
 if(!item)return
 fetchingSound=true
 fetchSound(item).catch(()=>{}).finally(()=>{fetchingSound=false})
}
async function submitSound(key,blob){
 if(!key.startsWith(mySoundKey()+'|'))return
 const say=text=>{if($('voiceMessage'))$('voiceMessage').textContent=text}
 try{
  const samples=btoa(String.fromCharCode(...new Uint8Array(await blob.slice(44).arrayBuffer())))
  await voiceRequest('submit',{action:key.split('|')[1],samples})
  say('Sent to the host for review. Approval applies only to this recording.')
  await request('poll')
 }catch(e){say(e.message)}
}
function renderSounds(){
 const owner=room?.owner??(room?.viewer===0)
 const pending=sharedSounds.items.filter(c=>!c.approved).length
 if($('customVoices'))$('customVoices').textContent=owner&&pending?'Review clips · '+pending:'Player voices'
 const box=$('sharedClips')
 if(!box||!room)return
 box.replaceChildren()
 const status=text=>{if($('sharedStatus'))$('sharedStatus').textContent=text}
 for(const item of sharedSounds.items){
  const row=document.createElement('div')
  row.className='line row'
  row.append(item.name+' · '+item.action+' · '+(item.approved?'Approved':'Pending'))
  function button(label,fn){
   const b=document.createElement('button')
   b.textContent=label
   b.onclick=async()=>{
    b.disabled=true
    try{await fn()}catch(e){status(e.message)}finally{b.disabled=false}
   }
   row.append(b)
   return b
  }
  button(item.approved?'Play':'Review',async()=>{
   const clip=soundCache.get(item.id)||await fetchSound(item)
   if(!clip||!box.isConnected||!sharedSounds.items.includes(item))return
   silenceTable()
   playClip(clip,()=>{
    if(!item.approved&&owner&&box.isConnected){reviewedSounds.add(item.id);renderSounds()}
   })
  })
  async function change(task){
   await voiceRequest(task,{id:item.id})
   status(task==='approve'?'Approved for this room.':'Removed from the room.')
   await request('poll')
  }
  if(owner&&!item.approved)button('Approve',()=>change('approve')).disabled=!reviewedSounds.has(item.id)
  if(owner||mySoundKey()==='friend:'+item.name)
   button(owner&&!item.approved?'Reject':'Withdraw',()=>change('remove'))
  box.append(row)
 }
}
// The server owns the game. Rotate its public snapshot so this viewer sits at the bottom.
const $=id=>document.getElementById(id),companion=false
// Storage may be disabled on a guest device. Keep a session in memory if a write
// fails so a join, handoff or turn is never lost to a browser storage exception.
function friendStorage(kind){
 const memory=new Map()
 function warning(){
  const el=$('storageStatus')
  if(el)el.textContent='Storage unavailable. Keep this tab open and export hands before leaving. Reload may lose your seat.'
 }
 return new Proxy({},{
  get(_,key){
   if(key==='removeItem')return name=>{
    memory.set(name,undefined)
    try{window[kind].removeItem(name)}catch{warning()}
   }
   if(memory.has(key))return memory.get(key)
   try{return window[kind].getItem(key)??undefined}catch{warning()}
  },
  set(_,key,value){
   memory.set(key,String(value))
   try{window[kind].setItem(key,String(value))}catch{warning()}
   return true
  }
 })
}
const friendSession=friendStorage('sessionStorage'),friendLocal=friendStorage('localStorage')
function readFriendData(raw,empty){
 try{
  const record=JSON.parse(raw||'null')
  if(record&&typeof record==='object'&&!Array.isArray(record))return record
 }catch{}
 return empty
}
const names=Array(9).fill(''),state={voices:true,hearShared:true,...readFriendData(friendLocal.friendAudio,{})}
if(!Array.isArray(state.mutedPlayers))state.mutedPlayers=[]
function save(){friendLocal.friendAudio=JSON.stringify(state)}
const display=(cs,n=0)=>cs.map(c=>'<span class="card '+('hd'.includes(c[1])?'red':'')+'">'+c[0]+'♣♦♥♠'[suits.indexOf(c[1])]+'</span>').join('')+'<span class="card empty"></span>'.repeat(Math.max(0,n-cs.length))
const street=b=>['Preflop','','','Flop','Turn','River'][b.length]
const directMode=typeof directFriends!=='undefined'
const seatStorage=directMode?'directSeat':'seat',historyStorage=directMode?'directHistory':'friendsHistory'
let g=null,room=null,token=friendSession[seatStorage]||(directMode?friendSession.directHostSeat:undefined),loading=false,requesting=false,deadline=0,blindEnd=0
const params=new URLSearchParams(location.hash.slice(1))
const invitation=directMode?null:params.get('host')||params.get('join')
if(invitation){
 if(friendSession.invite!==invitation)friendSession.removeItem(seatStorage)
 friendSession.invite=invitation;token=friendSession.seat
 history.replaceState(null,'','/')
}
function notice(msg){$('network').textContent=msg}
// Require a host response sent after the last interruption. An old queued
// reply can arrive immediately on wake, before the current turn is known.
let syncEpoch=0,awaitingSync=false
function lockGuest(){
 if(!directMode||!token||!room||!directFriends.sharedGuest())return
 syncEpoch++
 awaitingSync=true
 $('network').classList.add('syncNotice')
 notice(navigator.onLine?'Reconnecting · checking the current turn…':'Offline · your seat is saved. The clock continues.')
 document.querySelector('.match .controls')?.setAttribute('inert','')
}
function resumeGuest(){
 if(!directMode||!token||!room||!directFriends.sharedGuest())return
 lockGuest()
 if(navigator.onLine&&directFriends.ready())request('poll')
}
function confirmGuest(){
 awaitingSync=false
 $('network').classList.remove('syncNotice')
 document.querySelector('.match .controls')?.removeAttribute('inert')
 notice('')
}

function entry(){
 $('content').innerHTML=`<section class=joinCard><small>RIVER / FRIENDS</small><h1>Take a seat</h1>
 <p>Join a private tournament with friends. Everyone starts with the same stack. You have 20 seconds preflop and 30 seconds postflop.</p>
 <form id=takeSeat><label>DISPLAY NAME<input id=nickname required maxlength=12 placeholder="Your name" autocomplete=nickname></label>
 <button class="primary register">Join table →</button></form>
 <p class=note>Keep this tab open. Reload here to recover your seat.</p></section>`
 $('nickname').value=friendLocal.friendName||''
 $('takeSeat').onsubmit=e=>{
  e.preventDefault()
  const name=$('nickname').value.trim()
  if(directMode)return request('join',{name})
  if(!friendSession.invite)return notice('Open the private link from your host.')
  request('join',{name,token:friendSession.invite})
 }
}
async function request(op,data={}){
 const poll=op==='poll',epoch=syncEpoch
 if(awaitingSync){
  if(!directMode||!token||!directFriends.sharedGuest())confirmGuest()
  else if(!poll||!navigator.onLine)return false
 }
 if(poll?loading||requesting:requesting)return
 if(poll)loading=true
 else requesting=true
 try{
  const sent=performance.now()
  const message={op,reading:playingAction&&speaking?playingAction:undefined,chatRev,soundRev:sharedSounds.rev,rev:awaitingSync?undefined:room?.rev,turn:poll?undefined:room?.turn,token,matchId:archive.id,after:archive.hands.length,...data}
  const info=directMode?await directFriends.call(message):await (await fetch('/table',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(message),signal:AbortSignal.timeout(5000)
  })).json()
  if(epoch!==syncEpoch&&awaitingSync)return false
  const isSocial=op==='chat'||op==='react'
  if(isSocial)$('chatStatus').textContent=info.error||''
  if(info.error){
   if(directMode&&/^(Request timed out|Direct connection lost|Disconnected)/.test(info.error)&&directFriends.sharedGuest()){
    lockGuest()
    return false
   }
   if(poll&&info.error.startsWith('Seat no longer')){
    friendSession.removeItem(seatStorage)
    if(directMode)friendSession.removeItem('directHostSeat')
    token=null;room=g=null;entry()
   }
   if(awaitingSync&&!token)confirmGuest()
   if(isSocial)return false
   return notice(info.error)
  }
  if(op==='join'){
   friendLocal.friendName=info.players[info.viewer]||data.name
   friendSession[seatStorage]=token=info.token
   if(directMode)directFriends.remember?.(info.players[info.viewer])
  }
  if(room&&info.rev<room.rev)return
  if(awaitingSync&&poll&&epoch===syncEpoch&&navigator.onLine)confirmGuest()
  if(info.chat){
   chatRev=info.chatRev
   renderFriendsChat(info.chat)
  }
  rememberHands(info)
  const now=performance.now()
  const transit=Math.min(2000,(now-sent)/2)
  deadline=now+info.ms-transit
  blindEnd=now+(info.blindMs||0)-transit
  if(!poll||$('network').textContent.startsWith('Disconnected'))notice('')
  if(info.phase&&(!room||room.rev!==info.rev)){
   notice('')
   if(directMode&&$('hostMode'))$('hostMode').hidden=!!info.game
   room=info
   if(info.game)renderHand()
   else renderLobby()
  }
  receiveSounds(info.sounds)
  syncDisplayClock()
  updateTime(info.level)
  if(room?.phase==='finished'&&(info.completed?.length||0)<50)scheduleFriendsReview()
  return true
 }catch(e){
  if(directMode&&directFriends.sharedGuest())lockGuest()
  else notice('Disconnected · retrying. Reload this tab if needed.')
 }finally{if(poll)loading=false;else requesting=false}
}
function updateTime(level){
 if(!room?.game||!$('clock'))return
 if(awaitingSync){$('clock').textContent='Syncing…';return}
 const phase=room.phase,sec=x=>Math.max(0,Math.ceil((x-performance.now())/1000))
 setClockText('clock',room.vote?'ICM vote · '+Math.max(0,Math.ceil((room.vote.until-Date.now())/1000))+'s':room.fast&&phase!=='finished'?'Finishing bots…':phase==='finished'?'Complete':phase==='award'?room.field?.waiting?'Waiting for other hands':'Next deal · '+sec(deadline)+'s':phase==='turn'?(room.choices?'Your move':room.names[room.game.actor])+' · '+sec(deadline)+'s':phase==='action'?'Action':phase==='deal'?'Dealing':phase==='showdown'?'Cards up':phase==='street'?'Board':' ')
 if(level)room.level=level
 setClockText('level','L'+room.level+' · '+clockFace(sec(blindEnd)))
}
let chatMessages=[],chatSeen='[]',chatRev
const reactionIcons={'Nice hand':'👏','Good luck':'🍀','Good game':'🤝',Congratulations:'🎉'}
function visibleFriendsChat(){
 return state.chatMuted?[]:chatMessages.filter(message=>!(state.mutedPlayers||[]).includes(message.name))
}
function updateChatButton(){
 const visible=visibleFriendsChat()
 const badge=$('chatButton'),panel=$('tableChat')
 if(panel?.open)chatSeen=JSON.stringify(visible)
 if(badge){
  badge.textContent=JSON.stringify(visible)!==chatSeen?'Table chat · New':'Table chat'
  badge.setAttribute('aria-expanded',String(!!panel?.open))
 }
}
function renderFriendsChat(messages){
 const panel=$('tableChat')
 if(!panel||!Array.isArray(messages))return
 const wasHidden=panel.hidden
 panel.hidden=false
 $('chatButton').hidden=false
 chatMessages=messages
 const visible=visibleFriendsChat()
 const list=$('chatMessages')
 list.hidden=!!state.chatMuted
 if(wasHidden)chatSeen=JSON.stringify(visible)
 const preview=JSON.stringify(visible)
 if(list.dataset.messages!==preview){
  list.dataset.messages=preview
  list.replaceChildren()
  for(const {name,text,reaction} of visible){
   const row=document.createElement('div')
   row.className=reaction?'chatMessage chatReaction':'chatMessage'
   const author=document.createElement('b'),body=document.createElement('span')
   author.textContent=name
   body.textContent=(reaction&&reactionIcons[text]?reactionIcons[text]+' ':'')+text
   row.append(author,body)
   list.append(row)
  }
  list.scrollTop=list.scrollHeight
 }
 updateChatButton()
}
function congratulateWinner(){
 $('tableChat').open=true
 sendReaction('Congratulations')
}
async function sendReaction(text){
 if(!token)return
 if(requesting){$('chatStatus').textContent='Wait for the current request.';return}
 await request('react',{text})
}
function setupFriendsChat(){
 const form=$('chatForm'),panel=$('tableChat'),toggle=$('chatButton')
 if(!form)return
 toggle.onclick=()=>{panel.open=!panel.open;updateChatButton()}
 panel.ontoggle=updateChatButton
 document.querySelectorAll('[data-reaction]').forEach(button=>button.onclick=()=>sendReaction(button.dataset.reaction))
 const mute=$('chatMute')
 mute.checked=!!state.chatMuted
 mute.onchange=()=>{
  state.chatMuted=mute.checked
  save()
  renderFriendsChat(chatMessages)
 }
 form.onsubmit=async event=>{
  event.preventDefault()
  const input=$('chatText'),text=input.value
  if(!token||requesting||!text.trim())return
  if(await request('chat',{text})&&input.value===text)input.value=''
 }
 panel.addEventListener('keydown',event=>{
  if(event.key==='Escape'){panel.open=false;toggle.focus()}
 })
}
function togglePlayerChat(index){
 const name=room.players[index]
 const muted=new Set(state.mutedPlayers||[])
 if(muted.has(name))muted.delete(name)
 else muted.add(name)
 state.mutedPlayers=[...muted]
 save()
 renderFriendsChat(chatMessages)
 const button=$('mutePlayer'+index)
 button.textContent=muted.has(name)?'Unmute chat':'Mute chat'
 button.setAttribute('aria-pressed',String(muted.has(name)))
}
function tools(){
 $('audioTools').innerHTML=phoneToggle('audioMenu','Tools')+speechButton()+' <button id=customVoices onclick="openVoices()">Player voices</button> <button id=archiveButton onclick="openHistory()">Hand history</button> <button id=chatButton hidden aria-expanded=false aria-controls=tableChat>Table chat</button>'
}
function friendLobbyRow(name,index,host){
 const role=index===(room.hostIndex??0)?'<small>HOST</small>':''
 const own=index===room.viewer
 const muted=(state.mutedPlayers||[]).includes(name)
 const mute=own?'':'<button id="mutePlayer'+index+'" aria-pressed="'+muted+'" onclick="togglePlayerChat('+index+')">'+(muted?'Unmute chat':'Mute chat')+'</button>'
 const remove=host&&!own?'<button onclick="request(\'remove\',{index:'+index+'})">Remove</button>':''
 return '<div class="line row spread"><b>'+name+(own?' · You':'')+'</b><div class=row>'+role+mute+remove+'</div></div>'
}
function renderLobby(){
 const host=(room.owner??room.viewer===0),n=room.players.length,links=room.links||[],group=directMode&&n>2
 const adaptive=$('friendAdaptive')?.checked
 const old=['capacity','depth','pace','bots','friendTables','friendPaid','gameFormat','antes','lateLevels'].map(id=>$(id)?.value)
 g=null;names.fill('')
 room.players.slice(0,9).forEach((s,i)=>names[i]=s)
 $('content').innerHTML=`<h1 class=lobbyTitle>Lobby · ${n} / ${directMode?18:9}</h1>
 <div class=grid><section><h2>Players</h2>
 ${room.players.map((name,i)=>friendLobbyRow(name,i,host)).join('')}
 ${host&&!directMode?`<h2>Invite friends</h2><p>Send the private link to friends on your trusted network. Anyone with it can join until you start.</p>
 <label>HOST ADDRESS<select id=address></select></label>
 <div class=row><input id=share readonly aria-label="Join link"><button id=copyLink>Copy invite</button></div>
 <p class=note id=copyStatus></p>`:host?($('sharedURL')?.value?'':'<p>Invite players using the connection options below.</p>'):'<p>The host will start the tournament. Keep this tab open.</p>'}
 </section><section><small>FREEZEOUT</small>
 ${host?`<h2>Table setup</h2>${layoutPicker()}${gamePicker()}
 <div class=two><label>TABLES<select id=friendTables><option value=1>Single table</option><option value=2>Two tables · ${group?'balanced field':'humans together'}</option>${n===2?'<option value=3>Two tables · one human per table</option>':''}<option value=4>3 tables</option><option value=5>5 tables</option><option value=10>10 tables</option></select></label><label>SEATS<select id=capacity><option>9</option><option>8</option></select></label>
 <label>ANTE<select id=antes>${antePicker()}</select></label><label>BOTS<select id=bots></select></label>
 <label>STACK<select id=depth><option value=50>50 BB</option><option value=20>20 BB</option><option value=100>100 BB</option></select></label>
 <label>LEVELS<select id=pace>${[1,3,5,10,15].map(m=>'<option value="'+m*60+'" '+(m===5?'selected':'')+'>'+m+' min</option>').join('')}</select></label></div>
 ${directMode?`<label>LATE REGISTRATION<select id=lateLevels><option value=0>Close at start</option>${[1,2,3,5].map(n=>'<option value="'+n+'">Through level '+n+'</option>').join('')}</select></label><p class=note id=lateNote hidden>Leave empty seats. New players get a starting stack between hands. Registration ends at the limit, consolidation or manual close. Keep this host online throughout.</p>`:''}
 <label><input id=friendAdaptive type=checkbox style="display:inline;width:auto" ${adaptive?'checked':''}> Adaptive rival</label>
 <p class=note>Bots learn from betting patterns and publicly shown cards of humans and bots. Reads follow players across tables and reset each tournament.</p>
 <label id=friendPaidLabel hidden>Practice payout places<input id=friendPaid type=number min=0 value=0 step=1><small>Use 0 for no payout line. Tables play hand for hand on the bubble.</small></label>
 ${group?'<p class=note>Keep the host online. Standby recovery requires direct connections.</p>':''}
 <p class=note id=fieldCount></p><button id=startRoom class="primary register">Start tournament →</button>`:'<h2>Waiting for host</h2>'}
 <details><summary>Table rules</summary><p>20 seconds preflop and 30 seconds postflop. A timeout checks when possible and folds otherwise. Crazy Pineapple discards automatically on timeout. Big blind ante starts at level 1, live blind first. Free entry · $1 virtual prize money per player. At the final table, all remaining humans can agree to an ICM split.</p></details></section></div>`
 if(!host)return
 if(!directMode){
 links.forEach((link,i)=>$('address').add(new Option(i?new URL(link).hostname:'This Mac only',i)))
 $('address').value=friendLocal.friendAddress&&links[+friendLocal.friendAddress]?friendLocal.friendAddress:links.length>1?'1':'0'
 $('address').onchange=()=>{
  const i=+$('address').value
  friendLocal.friendAddress=i;$('share').value=links[i]
  $('copyStatus').textContent=i?'Choose your Wi-Fi address if more than one is listed.':'Loopback invites work only on this Mac.'
 }
 $('address').onchange()
 $('copyLink').onclick=async()=>{
  $('share').select()
  try{await navigator.clipboard.writeText($('share').value);$('copyStatus').textContent='Invite copied.'}
  catch{$('copyStatus').textContent='Copy the selected link.'}
 }
 }
 if(old[0]&&+old[0]*(group?2:1)>=n)$('capacity').value=old[0]
 if(old[1])$('depth').value=old[1]
 if(old[2])$('pace').value=old[2]
 if(old[4]&&(old[4]!=='3'||n===2))$('friendTables').value=old[4]
 if(old[8])$('lateLevels').value=old[8]
 if(old[6])$('gameFormat').value=old[6]
 if(old[7])$('antes').value=old[7]
 if(old[5])$('friendPaid').value=old[5]
 if(group&&n>+$('capacity').value&&$('friendTables').value==='1')$('friendTables').value='2'
 $('friendTables').options[0].disabled=n>9
 $('capacity').options[1].disabled=n>(group?16:8)
 const late=()=>Number($('lateLevels')?.value||0)
 const tableCount=()=>({1:1,2:2,3:2,4:3,5:5,10:10})[$('friendTables').value]
 function botOptions(value){
  const split=$('friendTables').value==='3',capacity=+$('capacity').value
  if(group&&capacity<n&&tableCount()===1)$('friendTables').value='2'
  const tables=tableCount(),field=tables>2||(group||late())&&tables===2
  const max=field?tables*capacity-n:split?2*(capacity-1):capacity-n,min=tables>2?Math.max(0,(tables-1)*capacity+1-n):field?Math.max(0,4-n):split?2:Math.max(0,2-n)
  const cap=max-(late()?1:0)
  $('bots').replaceChildren()
  for(let i=cap;i>=min;i--)$('bots').add(new Option(String(i),i))
  if(value!==undefined)$('bots').value=Math.max(min,Math.min(cap,+value))
  $('bots').onchange()
 }
 $('bots').onchange=()=>{
  const two=$('friendTables').value!=='1'
  const bots=Number($('bots').value)+(!late()&&!group&&$('friendTables').value==='2'?Number($('capacity').value):0)
  $('friendPaidLabel').hidden=!two
  $('friendPaid').max=n+bots-1
  if(Number($('friendPaid').value)>n+bots-1)$('friendPaid').value=0
  const free=Math.min(18-n,tableCount()*Number($('capacity').value)-n-bots)
  $('startRoom').disabled=!!late()&&(!free||!$('bots').options.length)
  if($('lateNote'))$('lateNote').hidden=!late()
  $('fieldCount').textContent=n+' human · '+bots+' bots · '+(n+bots)+' players'+(two?' · '+tableCount()+' tables':'')+(late()?($('startRoom').disabled?' · Choose more tables':' · '+free+' open seats'):'')
 }
 $('capacity').onchange=()=>botOptions($('bots').value)
 $('friendTables').onchange=()=>{
  if($('friendTables').value==='3'&&late())$('lateLevels').value='0'
  botOptions(tableCount()>2?undefined:$('bots').value)
 }
 if($('lateLevels'))$('lateLevels').onchange=()=>{
  if(late()&&$('friendTables').value==='3')$('friendTables').value='2'
  botOptions($('bots').value)
 }
 botOptions(old[3]??(group?0:undefined))
 $('startRoom').onclick=()=>request('start',{layout:document.documentElement.dataset.layout,adaptive:$('friendAdaptive').checked,lateLevels:late(),format:$('gameFormat').value,anteMode:$('antes').value,paid:$('friendTables').value==='1'?0:Number($('friendPaid').value),tables:tableCount(),split:$('friendTables').value==='3',seats:+$('capacity').value,bots:+$('bots').value,depth:+$('depth').value,seconds:+$('pace').value})
}
function relative(info){
 if(info.watching)info={...info,seat:0}
 const a=info.game,n=a.stacks.length,index=i=>i<0?-1:(n+i-info.seat)%n
 const rotate=arr=>arr.slice(info.seat).concat(arr.slice(0,info.seat))
 const ids=rotate(a.stacks.map((_,i)=>i))
 names.fill('')
 rotate(info.names).forEach((name,i)=>names[i]=name)
 return {...a,shownSeats:(info.shown||[]).map(index),watching:info.watching,online:true,finalTable:!!info.field?.final,ids,voiceKeys:info.names.map(x=>'friend:'+x),
  discardSeats:a.discardSeats?.map(index),stacks:rotate(a.stacks),hole:rotate(a.hole),out:rotate(a.out),awards:a.awards&&rotate(a.awards),
  button:index(a.button),actor:index(a.actor),order:a.order.map(index),events:a.events.map(e=>({...e,i:index(e.i)}))}
}
async function submitTableAction(op,payload,label){
 if(requesting||awaitingSync)return
 const controls=document.querySelector('.match .controls')
 controls?.setAttribute('aria-busy','true')
 actionFeedback('Sending · '+label,true)
 try{
  const accepted=await request(op,payload)
  if(accepted)actionFeedback(label)
  else actionFeedback($('network').textContent||'Check the latest turn',false,true)
 }finally{controls?.removeAttribute('aria-busy')}
}
async function playMove(action,to){
 const o=room.choices
 if(!o||requesting)return
 const label=action==='discard'?'Card discarded':action==='fold'?'Fold':
  action==='call'?(o.cost?'Call '+num(o.cost):'Check'):
  (to===o.max&&!o.potCapped?'All in · ':g.high?'Raise to ':'Bet ')+num(to)
 return submitTableAction('move',{action,to},label)
}
function showCards(){
 if(room.revealDeal)return submitTableAction('reveal',{deal:room.revealDeal},'Cards shown to table')
}
function friendStanding(name,seat){
 const index=room.players.indexOf(name)
 const muted=(state.mutedPlayers||[]).includes(name)
 const mute=index<0||index===room.viewer?'':' <button class=rosterMute id="mutePlayer'+index+'" aria-pressed="'+muted+'" onclick="togglePlayerChat('+index+')">'+(muted?'Unmute chat':'Mute chat')+'</button>'
 const value=room.places[seat]?'#'+room.places[seat]:num(room.game.stacks[seat])
 return '<div class="line row spread"><span>'+name+'</span><div class=row><b>'+value+'</b>'+mute+'</div></div>'
}
function tournamentInfo(info,rank){
 const s=info.summary
 if(!s)return ''
 const me=info.players[info.viewer],playing=s.humans.includes(me)
 const waiting=info.field?.waiting&&info.phase==='award'
 const vote=info.vote,deal=vote?.rows||info.deal
 let action='',optional=''
 const reg=info.registration
 if(reg&&(reg.open||reg.waiting)){
  action=(reg.open?'Registration through L'+reg.level+' · '+reg.free+' open'+(info.owner?' <button id=closeReg>Close registration</button>':''):'Registration closed')+
   (reg.waiting?'<p>'+reg.waiting+' waiting for seats</p>':'')
 }else if(deal){
  action=`<h3>${vote?'ICM offer · '+vote.yes.length+' / '+vote.voters.length+' agreed':'ICM split agreed'}</h3>
  <p>Virtual prizes based on remaining stacks and payouts. All active humans must agree. Bots accept automatically.</p>
  ${deal.map(x=>'<div class="row spread"><span>'+x.name+' · '+num(x.chips)+'</span><b>'+dollars(x.amount)+'</b></div>').join('')}
  ${vote&&playing?`<div class=row>${vote.yes.includes(me)?'Accepted':'<button class=primary id=acceptDeal>Accept split</button>'}<button id=declineDeal>Keep playing</button></div>`:''}`
 }else if(info.phase==='finished'||info.fast)action=info.fast&&info.phase!=='finished'?'Finishing remaining bot hands…':''
 else if(!s.humans.length)action='<button id=finishBots>Fast-forward bot finish</button>'
 else if(info.requestDeal)action='ICM offer after this hand'
 else if(info.canOffer&&playing)optional='<button id=offerDeal>Propose ICM split</button>'
 return `<section class=fieldSummary>
 ${waiting?'<p class=tip>Waiting for the other table to finish its hand.</p>':''}
 ${action}<details><summary>Tournament details</summary>
 ${optional}
 <p class=note>${gameLabel(info.game)} · ${s.tables} table${s.tables===1?'':'s'} · Average ${(s.average/info.game.bb).toFixed(1)} BB</p>
 <p>Virtual prize pool · ${dollars(sum(s.prizes))}</p>
 ${s.prizes.map((x,i)=>'<div class="row spread"><span>#'+(i+1)+'</span><b>'+dollars(x)+'</b></div>').join('')}</details>
 ${rank?'<p>Finished #'+rank+' · '+dollars(s.prizes[rank-1]||0)+'</p>':''}</section>`
}
function bindFinish(){
 const vote=room.vote?.id
 if($('closeReg'))$('closeReg').onclick=()=>request('closeRegistration')
 if($('finishBots'))$('finishBots').onclick=()=>request('fast')
 if($('offerDeal'))$('offerDeal').onclick=()=>request('offer')
 if($('acceptDeal'))$('acceptDeal').onclick=()=>request('vote',{vote,yes:true})
 if($('declineDeal'))$('declineDeal').onclick=()=>request('vote',{vote,yes:false})
}
let playingAction=null
function renderHand(){
 if(room.layout&&document.documentElement?.dataset?.layout!==room.layout)setAppearance('layout',room.layout,false)
 const first=!g
 const previous=$('size')
 const keep=room.turn&&previous?.dataset.turn===room.turn
 const draft=keep?previous.value:null,editing=keep&&document.activeElement===previous
 g=relative(room)
 if(room.choices&&$('pastHands')?.open)$('pastHands').close()
 if(room.choices&&document.querySelector('dialog.voicePanel[open]'))document.querySelector('dialog.voicePanel[open]').close()
 const o=room.choices,finished=room.phase==='finished'
 const event=g.events.at(-1)
 if(g.stage!=='action')playingAction=null
 if(g.stage==='action'&&playingAction!==room.actionId){
  playingAction=room.actionId
  if(!first&&!room.fast&&!state.mutedPlayers.includes(names[event.i])&&state.voices&&!document.hidden&&!document.querySelector('dialog[open]'))sayAtTable(liveLabel(event),g.ids[event.i])
 }
 let controls=g.saved?g.awards.map((v,i)=>v?names[i]+' received '+num(v):'').filter(Boolean).join(' · '):'Watch the action'
 if(o)controls=o.discard?discardControls(g.hole[0],'playMove'):`${sizingButtons(g,o)}<div class=row>${o.cost?'<button onclick="playMove(\'fold\')">Fold</button>':''}<button class=primary onclick="playMove('call')">${o.cost?'Call '+o.cost:'Check'}</button>
 ${o.raise?`<input aria-label="Total bet" inputmode=numeric type=number id=size min=${o.min} max=${o.max} value=${o.min}>
 <button onclick="playMove('raise',+$('size').value)">${g.high?'Raise to':'Bet'}</button><button onclick="playMove('raise',${o.max})">${o.potCapped?'Pot · '+o.max:'All in'}</button>`:''}</div>`
 if(room.revealDeal)controls+=' <button id=showCards onclick="showCards()">Show my cards</button>'
 if(room.shown?.length)controls+='<div class=shownNotice>'+room.shown.map(i=>i===room.seat?'You showed your cards':room.names[i]+' showed their cards').join(' · ')+'</div>'
 const rank=room.finish||room.places[room.seat]
 if(room.field?.waiting&&room.phase==='award')controls='Waiting for the other table to finish its hand · '+controls
 if(room.waitingSeat)controls='Registered · You’ll get your starting stack after a hand finishes.'
 if(room.deal)controls='ICM split · '+controls
 if(rank)controls='You finished #'+rank+' · '+controls
 if(finished)controls+=' <button onclick="openFriendsReview()">Tournament review</button>'
 if(finished&&(!directMode||room.players.length<=2)&&(room.owner??room.viewer===0))controls+=' <button class=primary onclick="request(\'rematch\')">Back to lobby</button>'
 const winner=finished&&!room.deal?room.names[Object.keys(room.places).find(seat=>room.places[seat]===1)]:null
 const winPanel=winner?championPanel('friends/'+room.matchId,winner,
  rank===1?'You won the tournament.':rank?'You finished #'+rank+'.':'The tournament has finished.',
  '<button onclick="congratulateWinner()">🎉 Send congratulations</button>'):''
 const finalBanner=!finished&&room.field?.final?finalTableBanner(room.game.stacks.filter(Boolean).length):''
 if(previous&&!keep)previous.remove()
 updateTable($('content'),`${winPanel}${finalBanner}<div class="summaryStrip liveStrip friendStrip">
 <div><small>Blinds ${num(g.bb/2)} / ${num(g.bb)}</small><b id=level></b></div>
 <div><small>Players</small><b>${room.summary.remaining} / ${room.summary.entries}</b></div>
 <div><small>Avg stack</small><b>${num(room.summary.average)}</b></div>
 </div><div class="toolbar row friendTableBar"><small>${room.watching?'Watching · ':''}${tableGame(g)} · T${room.field?.table||1} · Hand ${g.num}${room.adaptive?' · Adaptive rival':''}</small><b id=clock></b>
 ${phoneToggle('friendTools','Settings')} ${oddsSwitch()} <button id=counts>${state.countLabels?'Hide':'Show'} counts</button></div>
 <div class="grid match"><div><div id=felt>${scene(g)}</div>
 <section class="controls ${o?'friendTurn':''}">${controls}</section>${legended()}</div>
 <div class=side>${tournamentInfo(room,rank)}${phoneToggle('handTools','Action log & standings')}${room.field?.side||room.field?.sideBusts.length?`<section><small>FIELD</small>
 <p>${room.field.side?'Table '+room.field.table+' · '+room.field.side+' players across other tables':'Final table assembled'}</p>
 ${room.field.bubble?'<p class=tip>Hand for hand · '+room.field.paid+' practice payout places'+(room.field.waiting?' · Waiting for the other table':'')+'</p>':''}
 ${room.field.sideBusts.slice(-4).reverse().map(entry=>'<div class=line>'+entry.name+' · #'+entry.place+'</div>').join('')}</section>`:''}<section><small>ACTION LOG</small><div class=log>${g.events.map(e=>'<div class=line>'+street(e.b)+' · '+names[e.i]+' '+liveLabel(e)+(e.timeout?' · timed out':'')+'</div>').join('')}</div></section>
 <section><small>STANDINGS</small>${room.names.map((name,i)=>({name,i})).filter(p=>p.name).sort((a,b)=>(room.places[a.i]||0)-(room.places[b.i]||0)||room.game.stacks[b.i]-room.game.stacks[a.i]).map(({name,i})=>friendStanding(name,i)).join('')}</section></div></div>`)
 bindFinish()
 if(o?.raise&&$('size')){
  $('size').dataset.turn=room.turn
  if(keep&&$('size')!==previous)$('size').value=draft
  if(editing&&$('size')!==previous)$('size').focus({preventScroll:true})
 }
 $('counts').onclick=()=>{state.countLabels=!state.countLabels;save();updateTable($('felt'),scene(g));$('counts').textContent=(state.countLabels?'Hide':'Show')+' counts'}
 const log=document.querySelector('.match .log');if(log)log.scrollTop=log.scrollHeight

}
let archive=readFriendData(friendSession[historyStorage],{hands:[]})
if(!Array.isArray(archive.hands)||archive.seatToken!==token)archive={hands:[]}
// One compact settlement per completed Friends entry, shared by same-origin
// River tabs. No cards, opponents, voices or seat credentials in this record.
function saveFriendResult(info){
 const s=info.summary,rank=info.finish||info.places?.[info.seat]
 const split=info.deal?.find(row=>row.name===info.players[info.viewer])
 if(info.registration?.open||info.registration?.waiting)return
 if(!s||!info.matchId||(!rank&&!split))return
 const id='riverResult.'+info.matchId
 if(friendLocal[id])return
 const place=split?(info.deal.length+1)/2:rank
 const amount=split?split.amount:s.prizes[rank-1]||0
 friendLocal[id]=JSON.stringify([s.entries,place,amount,Date.now(),!!split])
}
const verifiedReviews=new WeakMap()
function verifiedHand(hand,id){
 if(!verifiedReviews.has(hand))verifiedReviews.set(hand,importFriendsHand({...hand,matchId:id==='legacy'?undefined:id}))
 return verifiedReviews.get(hand)
}
function rememberHands(info){
 if(info.game)saveFriendResult(info)
 if(!info.matchId&&!info.game)return
 const id=info.matchId||'legacy'
 if(archive.id!==id||archive.seatToken!==token||(id==='legacy'&&info.game?.num<archive.hands.at(-1)?.game.num)){
  archive={id,seatToken:token,hands:[]}
 }
 const batch=info.completed||(!info.matchId&&info.game?.done?[{game:info.game,names:info.names,seat:info.seat}]:[])
 for(const hand of batch){
  if(hand.game.num>(archive.hands.at(-1)?.game.num||0)){
   const saved={...hand,playedAt:Date.now()}
   archive.hands.push(saved)
   verifiedHand(saved,id).then(cacheFriendTraining).catch(()=>{
    const status=$('storageStatus')
    if(status)status.textContent='Training sync unavailable. Export hand history to import in Training.'
   })
  }
 }
 if(batch.length){
  friendSession[historyStorage]=JSON.stringify(archive)
 }
 $('archiveButton').textContent='Hand history · '+archive.hands.length
}
function openHistory(){
 const dialog=document.createElement('dialog')
 dialog.id='pastHands';dialog.className='voicePanel'
 dialog.innerHTML=`<div class="row spread"><small>FRIENDS · COMPLETED HANDS</small><button id=closePast>Close</button></div>
 <h2>Hand history</h2><p class=note>The live clock keeps running. This closes when your turn starts. Export before a rematch or closing this tab.</p>
 <div class=row><label>HAND # <input type=number min=1 id=handNumber></label><button id=earlier>Earlier</button><button id=later>Later</button><button id=exportHands>Export JSON</button></div>
 <p class=note>Training uses local EV summaries automatically in this browser. For full hands or another device, export JSON and choose the file under <strong>History → Import</strong>.</p>
 <div id=handReview></div>`
 document.body.append(dialog)
 const hands=archive.hands,input=$('handNumber')
 input.value=hands.at(-1)?.game.num||''
 function show(){
  const index=hands.findIndex(h=>h.game.num===+input.value)
  $('earlier').disabled=index<=0;$('later').disabled=index<0||index>=hands.length-1
  $('exportHands').disabled=!hands.length
  if(index<0){
   $('handReview').textContent=hands.length?'No record for this hand. Available from #'+hands[0].game.num+' to #'+hands.at(-1).game.num+'.':'No completed hands recorded yet.'
   return
  }
  const {game:h,seat,names:players}=hands[index]
  const pot=sum(h.events.map(e=>e.x))
  const net=h.awards[seat]-sum(h.events.filter(e=>e.i===seat).map(e=>e.x))
  const cardsText=cs=>cs.map(c=>c[0]+'♣♦♥♠'[suits.indexOf(c[1])]).join(' ')
  $('handReview').innerHTML=`<h3>Hand ${h.num} · ${gameName(h.variant)} · Blinds ${h.bb/2}/${h.bb}</h3>
  <p>${h.hole[seat].length?'You · '+cardsText(h.hole[seat])+' · '+position(h.order,seat)+' · Net '+(net>0?'+':'')+net:'Spectating'}</p>
  <p>Board · ${cardsText(h.board)||'No flop'}<br>Pot · ${num(pot)}</p>
  <b>${h.awards.map((v,i)=>v?players[i]+' received '+num(v):'').filter(Boolean).join(' · ')}</b>
  <p>${h.hole.map((cs,i)=>cs.length&&i!==seat?players[i]+' showed '+cardsText(cs):'').filter(Boolean).join(' · ')}</p>
  ${h.events.map(e=>'<div class=line>'+street(e.b)+' · '+players[e.i]+' · '+liveLabel(e)+(e.timeout?' · timed out':'')+'</div>').join('')}`
 }
 input.oninput=show
 function shift(by){input.value=Number(input.value)+by;show()}
 $('earlier').onclick=()=>shift(-1);$('later').onclick=()=>shift(1)
 $('closePast').onclick=()=>dialog.close()
 $('exportHands').onclick=()=>{
  const a=document.createElement('a')
  a.download='river-friends-hands.json'
  a.href=URL.createObjectURL(new Blob([JSON.stringify(hands.map(h=>archive.id==='legacy'?h:{...h,matchId:archive.id}),null,2)],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 dialog.onclose=()=>dialog.remove()
 show();dialog.showModal()
}

let reviewOpenedFor=null
function scheduleFriendsReview(){
 const match=room.matchId||archive.id
 if(!match||reviewOpenedFor===match)return
 reviewOpenedFor=match
 setTimeout(()=>{
  if(room?.phase==='finished'&&(room.matchId||archive.id)===match&&!$('friendsReview'))openFriendsReview()
 },room.game?.visible===5?4500:1200)
}

async function openFriendsReview(){
 if($('friendsReview'))return
 if($('pastHands')?.open)$('pastHands').close()
 const dialog=document.createElement('dialog')
 dialog.id='friendsReview'
 dialog.className='voicePanel tournamentReviewPanel'
 dialog.innerHTML='<div class="row spread"><h2>Tournament review</h2><button id=closeFriendsReview type=button>Close</button></div><div id=friendsReviewBody role=status>Loading completed hands…</div>'
 document.body.append(dialog)
 $('closeFriendsReview').onclick=()=>dialog.close()
 dialog.onclose=()=>dialog.remove()
 dialog.showModal()
 const botReport=room?.botReport
 const finish=room?.finish||room?.places?.[room.seat]
 const reviews=await Promise.allSettled(archive.hands.map(hand=>verifiedHand(hand,archive.id)))
 if(!dialog.isConnected)return
 const hands=reviews.filter(result=>result.status==='fulfilled'&&result.value).map(result=>result.value)
 for(const hand of hands)cacheFriendTraining(hand).catch(()=>{})
 const unavailable=reviews.filter(result=>result.status==='rejected').length
 const root=$('friendsReviewBody')
 root.removeAttribute('role')
 renderTournamentCoach(root,hands.slice().reverse(),{finish,unavailable,source:'Friends',botReport})

}

tools()
setupFriendsChat()
if(directMode)directFriends.setup()
else if(token)request('poll')
else entry()
setInterval(()=>{if(token&&(!directMode||directFriends.ready()))request('poll')},500)
// Keep sync and recovery running when hidden, but suspend visual clock work.
let clockTimer=null
function syncDisplayClock(){
 if(room?.game&&!document.hidden&&room.phase!=='finished'){
  if(clockTimer===null)clockTimer=setInterval(()=>updateTime(),250)
 }else if(clockTimer!==null){
  clearInterval(clockTimer)
  clockTimer=null
 }
}
document.addEventListener('visibilitychange',()=>{syncDisplayClock();if(!document.hidden)updateTime()})
