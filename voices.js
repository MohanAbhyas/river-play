// Local preferences and recordings never travel to the table server.
const voicePack={slots:{},clips:new Map(),ready:null}
function voiceKey(id){
 if(g?.voiceKeys)return g.voiceKeys[id]
 if(typeof room!=='undefined'&&room?.players?.[id])return 'friend:'+room.players[id]
 return String(id)
}
function voiceSettings(id){return voicePack.slots[voiceKey(id)]||voicePack.slots.all||{}}
function voiceActions(){return ['Fold','Check','Call','Bet','Raise to','All in']}
function clipFor(text,id){
 const action=text.replace(/ \d+$/,'')
 for(const slot of [voiceKey(id),'all']){
  for(const label of [text,action]){
   const clip=voicePack.clips.get(slot+'|'+label)
   if(clip)return clip
  }
 }
}
function voiceDatabase(){
 return voicePack.ready??=new Promise((resolve,reject)=>{
  const request=indexedDB.open('river_voice_library',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('clips')
  request.onerror=()=>reject(request.error)
  request.onsuccess=()=>{
   const db=request.result
   const cursor=db.transaction('clips').objectStore('clips').openCursor()
   cursor.onerror=()=>reject(cursor.error)
   cursor.onsuccess=()=>{
    const row=cursor.result
    if(!row)return resolve(db)
    voicePack.clips.set(row.key,row.value)
    row.continue()
   }
  }
 })
}
try{voicePack.slots=JSON.parse(localStorage.riverVoices||'{}')}catch{}
if(typeof indexedDB!=='undefined')voiceDatabase().catch(()=>{})
async function storeVoice(key,blob){
 const db=await voiceDatabase()
 await new Promise((resolve,reject)=>{
  const tx=db.transaction('clips','readwrite')
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)
  const store=tx.objectStore('clips')
  if(blob)store.put(blob,key)
  else store.delete(key)
 })
 if(blob)voicePack.clips.set(key,blob)
 else voicePack.clips.delete(key)
}
function playClip(blob){
 const url=URL.createObjectURL(blob),audio=new Audio(url)
 const line={cancel(){audio.pause();finish()}}
 function finish(){
  URL.revokeObjectURL(url)
  if(speaking===line)speaking=null
 }
 speaking=line
 audio.onended=finish
 audio.play().then(()=>voiceStatus('')).catch(()=>{
  if(speaking===line)voiceStatus('Could not play clip. Enable audio and retry.')
  finish()
 })
}
function installedVoices(){
 return (window.speechSynthesis?.getVoices()||[]).filter(v=>v.localService).sort((a,b)=>a.name.localeCompare(b.name))
}
function openVoices(){
 const resume=tableOpen&&g&&!paused
 if(resume){paused=true;stopClock()}
 silenceTable()
 const dialog=document.createElement('dialog')
 dialog.className='voicePanel'
 dialog.innerHTML=`<div class="row spread"><small>LOCAL AUDIO</small><button id=closeVoices>Done</button></div>
 <h2>Player voices</h2>
 ${g?.online?'<p class=tip>The live table keeps playing while you customize voices. Your turn clock still runs.</p>':''}
 <label>APPLY TO<select id=voiceSeat></select></label>
 <label>DEVICE VOICE<select id=installed></select></label>
 <div class=two><label>PITCH <output id=pitchLabel></output><input type=range min=".6" max="1.5" step=".05" id=voicePitch></label>
 <label>SPEED <output id=rateLabel></output><input type=range min=".75" max="1.5" step=".05" id=voiceRate></label></div>
 <div class=row><button id=saveVoice class=primary>Save voice</button><button id=previewVoice>Test voice</button><button id=clearVoice>Reset</button></div>
 <p class=note>Choose a locally installed voice or keep automatic casting. Voice settings apply to synthesized speech. Turn on Voices at the table to hear actions.</p>
 <h3>Custom action clips</h3>
 <div class=two><label>ACTION<select id=clipAction></select></label><label>AMOUNT (OPTIONAL)<input id=clipAmount type=number min=1 max=999999 placeholder="Any"></label></div>
 <input id=clipFile type=file accept="audio/*" aria-label="Audio clip">
 <button id=addClip>Save clip</button>
 <p class=note>Use audio you have permission to use, up to 3 seconds and 2 MB. An exact amount takes priority. A general clip replaces the whole call, with the amount shown on screen. Files stay in this browser.</p>
 <div role=status id=voiceMessage></div><div id=clipList></div>`
 document.body.append(dialog)
 const seat=$('voiceSeat'),device=$('installed'),pitch=$('voicePitch'),rate=$('voiceRate')
 const action=$('clipAction'),amount=$('clipAmount'),file=$('clipFile')
 const message=t=>$('voiceMessage').textContent=t
 seat.add(new Option('All players','all'))
 names.forEach((name,i)=>{
  const id=g?.ids?.[i]??i
  if(name&&g?.ids?.[i]!==null)seat.add(new Option(name,voiceKey(id)))
 })
 for(const a of voiceActions())action.add(new Option(a,a))
 action.onchange=()=>{amount.disabled=['Fold','Check'].includes(action.value);amount.value=''}
 action.onchange()
 function values(){return {uri:device.value,pitch:+pitch.value,rate:+rate.value}}
 function labels(){
  $('pitchLabel').textContent=pitch.value+'×'
  $('rateLabel').textContent=rate.value+'×'
 }
 pitch.oninput=rate.oninput=labels
 function devices(uri){
  device.replaceChildren(new Option('Automatic', ''))
  for(const v of installedVoices())device.add(new Option(v.name+' · '+v.lang,v.voiceURI))
  if(uri&&[...device.options].some(opt=>opt.value===uri))device.value=uri
 }
 const updated=()=>devices(device.value||voicePack.slots[seat.value]?.uri)
 window.speechSynthesis?.addEventListener?.('voiceschanged',updated)
 function list(){
  const el=$('clipList')
  el.replaceChildren()
  for(const [key,blob] of voicePack.clips){
   if(!key.startsWith(seat.value+'|'))continue
   const line=document.createElement('div')
   line.className='line row'
   line.append(key.split('|')[1])
   for(const text of ['Play','Remove']){
    const button=document.createElement('button')
    button.textContent=text
    button.onclick=async()=>{
     silenceTable()
     if(text==='Play')return playClip(blob)
     try{await storeVoice(key,null);list()}catch{message('Could not remove clip.')}
    }
    line.append(button)
   }
   el.append(line)
  }
 }
 function refresh(){
  const v=voicePack.slots[seat.value]||voicePack.slots.all||{}
  devices(v.uri);pitch.value=v.pitch||1;rate.value=v.rate||1
  labels();list();message('')
 }
 function persist(reset){
  const slots={...voicePack.slots}
  if(reset)delete slots[seat.value]
  else slots[seat.value]=values()
  try{localStorage.riverVoices=JSON.stringify(slots);voicePack.slots=slots;refresh();message(reset?'Voice reset.':'Voice saved.')}
  catch{message('Browser storage unavailable.')}
 }
 $('saveVoice').onclick=()=>persist(false)
 $('clearVoice').onclick=()=>persist(true)
 $('previewVoice').onclick=()=>{
  enableRoomAudio(true)
  sayAtTable('Raise to 100',0,values())
  message(voiceIssue||'Preview · Raise to 100')
 }
 $('addClip').onclick=async()=>{
  const blob=file.files[0]
  if(!blob||blob.size>2000000||!amount.validity.valid)return message('Choose a valid audio file and whole chip amount.')
  const key=seat.value+'|'+action.value+(amount.value?' '+Number(amount.value):'')
  try{
   const audio=new AudioContext()
   try{
    const decoded=await audio.decodeAudioData(await blob.arrayBuffer())
    if(decoded.duration>3)return message('Trim the clip to 3 seconds or less.')
   }finally{await audio.close()}
   await storeVoice(key,blob)
   file.value='';list();message('Saved '+key.split('|')[1]+'.')
  }catch{message('Could not save. Try a short WAV or MP3 and allow browser storage.')}
 }
 seat.onchange=refresh
 $('closeVoices').onclick=()=>dialog.close()
 dialog.onclose=()=>{
  window.speechSynthesis?.removeEventListener?.('voiceschanged',updated)
  silenceTable();dialog.remove()
  if(resume){paused=false;previousTick=performance.now();schedule()}
 }
 refresh()
 voiceDatabase().then(()=>{if(dialog.isConnected)list()}).catch(()=>message('Clip storage is unavailable.'))
 dialog.showModal()
}
