// Device library. Only an explicit Share sends a recording to the host.
const voicePack={slots:{},clips:new Map(),ready:null}
function voiceKey(id){
 if(g?.voiceKeys)return g.voiceKeys[id]
 if(typeof room!=='undefined'&&room?.players?.[id])return 'friend:'+room.players[id]
 return String(id)
}
function voiceSettings(id){return voicePack.slots[voiceKey(id)]||voicePack.slots.all||{}}
function voiceActions(){return ['Fold','Check','Call','Bet','Raise to','All in']}
function clipFor(text,id){
 const slotKey=voiceKey(id)
 const action=text.replace(/ \d+$/,'')
 const other=typeof room!=='undefined'&&room&&room.players.includes(slotKey?.slice(7))&&slotKey!==mySoundKey()
 if(other){
  const shared=tableSound(slotKey,action)
  if(shared)return shared
 }
 for(const slot of other?['all']:[slotKey,'all']){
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
function playClip(blob,onComplete){
 const url=URL.createObjectURL(blob),audio=new Audio(url)
 const line={cancel(){audio.pause();finish()}}
 function finish(){
  URL.revokeObjectURL(url)
  if(speaking===line)speaking=null
 }
 speaking=line
 audio.onended=()=>{if(speaking===line)onComplete?.();finish()}
 audio.onerror=finish
 audio.play().then(()=>voiceStatus('')).catch(()=>{
  if(speaking===line)voiceStatus('Could not play clip. Enable audio and retry.')
  finish()
 })
}
function installedVoices(){
 return (window.speechSynthesis?.getVoices()||[]).filter(v=>v.localService).sort((a,b)=>a.name.localeCompare(b.name))
}
// A known PCM format keeps transfers bounded and playable across browsers.
function actionWave(bytes){
 const header=new Uint8Array(44),v=new DataView(header.buffer)
 for(const [pos,text] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])header.set(new TextEncoder().encode(text),pos)
 for(const [pos,n] of [[4,36+bytes.length],[16,16],[24,8000],[28,8000],[40,bytes.length]])v.setUint32(pos,n,true)
 for(const [pos,n] of [[20,1],[22,1],[32,1],[34,8]])v.setUint16(pos,n,true)
 return new Blob([header,bytes],{type:'audio/wav'})
}
function installRecorder(dialog,seat,action,amount,list,message){
 const record=$('recordClip'),preview=$('previewClip'),saveClip=$('addClip')
 let stream,recorder,timer,draft,closed=false
 const release=()=>{
  clearTimeout(timer)
  stream?.getTracks().forEach(track=>track.stop())
  stream=null
 }
 function controls(busy){
  seat.disabled=action.disabled=busy
  amount.disabled=busy||['Fold','Check'].includes(action.value)
  preview.disabled=saveClip.disabled=busy||!draft
  record.disabled=busy
  record.textContent='● Record'
  record.classList.remove('recording')
 }
 function stop(){
  if(recorder?.state==='recording')recorder.stop()
  record.disabled=true
  release()
 }
 function reset(){draft=null;controls(false)}
 for(const input of [seat,action,amount])input.addEventListener('input',reset)
 record.onclick=async()=>{
  if(recorder?.state==='recording')return stop()
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return message('Recording needs microphone access on HTTPS or localhost.')
  silenceTable();draft=null;controls(true);message('Allow microphone access to record.')
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}})
   if(closed||!dialog.open)return release()
   const parts=[]
   recorder=new MediaRecorder(stream)
   recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
   recorder.onerror=()=>{release();reset();message('Recording stopped. Please try again.')}
   recorder.onstop=async()=>{
    release()
    if(closed)return
    try{
     const context=new OfflineAudioContext(1,24000,8000)
     const decoded=await context.decodeAudioData(await new Blob(parts).arrayBuffer())
     const samples=decoded.getChannelData(0).subarray(0,24000)
     if(closed)return
     if(samples.length<800||!samples.some(x=>Math.abs(x)>.004))throw Error()
     draft=actionWave(Uint8Array.from(samples,x=>Math.round(Math.min(255,Math.max(0,128+x*127)))))
     message('Recorded '+(samples.length/8000).toFixed(1)+'s · Preview or save on this device.')
    }catch{message('Could not hear a clear recording. Check the microphone and try again.')}
    finally{controls(false)}
   }
   recorder.start()
   record.disabled=false;record.textContent='■ Stop';record.classList.add('recording')
   message('Recording · stops after 3 seconds')
   timer=setTimeout(stop,3000)
  }catch{release();reset();message('Microphone unavailable. Check site permissions and try again.')}
 }
 preview.onclick=()=>{silenceTable();if(draft)playClip(draft)}
 saveClip.onclick=async()=>{
  if(!draft||!amount.validity.valid)return message('Record an action and choose a valid amount.')
  const key=seat.value+'|'+action.value+(amount.value?' '+Number(amount.value):'')
  try{
   await storeVoice(key,draft)
   if(!closed){reset();list();message('Saved '+key.split('|')[1]+' on this device.')}
  }catch{message('Could not save the recording. Allow browser storage and retry.')}
 }
 const hide=()=>{if(document.hidden&&stream)stop()}
 document.addEventListener('visibilitychange',hide)
 reset()
 return ()=>{closed=true;stop();document.removeEventListener('visibilitychange',hide)}
}
function openVoices(){
 const live=typeof room!=='undefined'&&room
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
 <div class=row><button id=recordClip>● Record</button><button id=previewClip>Preview</button><button class=primary id=addClip>Save clip</button></div>
 <p class=note>Record up to 3 seconds. Leave the amount blank for all sizes. Saving keeps the clip on this device.</p>
 <div role=status id=voiceMessage></div><div id=clipList></div>
 ${live?`<h3>Room recordings</h3>
 <p class=note>Share your own general action clips for host review. The host can hear submissions. Approved clips are available to everyone in this room until withdrawn or the host changes. Review only recordings you are comfortable hearing.</p>
 <label><input type=checkbox id=hearShared ${state.hearShared?'checked':''}> Hear host-approved recordings with Voices on</label>
 <div id=sharedStatus role=status></div><div id=sharedClips></div>`:''}`
 document.body.append(dialog)
 const seat=$('voiceSeat'),device=$('installed'),pitch=$('voicePitch'),rate=$('voiceRate')
 const action=$('clipAction'),amount=$('clipAmount')
 const message=t=>{if(dialog.isConnected)$('voiceMessage').textContent=t}
 seat.add(new Option('All players','all'))
 names.forEach((name,i)=>{
  const id=g?.ids?.[i]??i
  if(name&&g?.ids?.[i]!==null)seat.add(new Option(name,voiceKey(id)))
 })
 if(live){
  const key=mySoundKey()
  if(![...seat.options].some(o=>o.value===key))seat.add(new Option(room.players[room.viewer],key))
  seat.value=key
  $('hearShared').onchange=e=>{state.hearShared=e.target.checked;save();receiveSounds()}
  renderSounds()
 }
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
   if(live&&seat.value===mySoundKey()&&voiceActions().includes(key.split('|')[1])&&blob.type==='audio/wav'&&blob.size<=24044){
    const share=document.createElement('button')
    share.textContent='Share for review'
    share.onclick=()=>submitSound(key,blob)
    line.append(share)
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
  const id=names.map((_,i)=>g?.ids?.[i]??i).find(id=>voiceKey(id)===seat.value)
  sayAtTable('Raise to 100',id??0,values())
  message(voiceIssue||'Preview · Raise to 100')
 }
 const cleanup=installRecorder(dialog,seat,action,amount,list,message)
 seat.onchange=refresh
 $('closeVoices').onclick=()=>dialog.close()
 dialog.onclose=()=>{
  cleanup()
  window.speechSynthesis?.removeEventListener?.('voiceschanged',updated)
  silenceTable();dialog.remove()
  if(resume){paused=false;previousTick=performance.now();schedule()}
 }
 refresh()
 voiceDatabase().then(()=>{if(dialog.isConnected)list()}).catch(()=>message('Clip storage is unavailable.'))
 dialog.showModal()
}
