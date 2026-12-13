import {translations,forget} from './translation.js?v=9'
import icons from './icons.js'
import {read,split} from './read.js'
const $=q=>document.querySelector(q),main=$('main'),dialog=$('dialog'),file=$('input'),audio=$('audio')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon=n=>icons[n]||'',btn=(a,n,label,cls='',show=false)=>'<button class="'+cls+'" data-a="'+esc(a)+'" aria-label="'+esc(label)+'">'+icon(n)+(show?esc(label):'')+'</button>',action=(a,n,label,cls)=>btn(a,n,label,cls,true)
const store=localStorage,key='sori.v1.',get=(k,d)=>JSON.parse(store.getItem(key+k)||'null')??d,set=(k,x)=>store.setItem(key+k,JSON.stringify(x))
let pref=get('options',{voice:'F1',rate:1,font:19,dark:false,serif:false}),books=[],b,tab='home',db,toastId,segment=-1,sort=false,until=0,chapterStop=false
const voices={F1:'여성 1',F2:'여성 2',F3:'여성 3',F4:'여성 4',F5:'여성 5',M1:'남성 1',M2:'남성 2',M3:'남성 3',M4:'남성 4',M5:'남성 5',af_heart:'Heart',af_bella:'Bella',am_adam:'Adam',bf_emma:'Emma',bm_george:'George',device:'기기 기본 음성'}
const engine=v=>v==='device'?'기기 음성':v.includes('_')?'Kokoro':'Supertonic 3'
const note=t=>{clearTimeout(toastId);$('#toast').textContent=t;toastId=setTimeout(()=>$('#toast').textContent='',3800)}
function sheet(title,h){dialog.innerHTML='<div class="space"><h2>'+esc(title)+'</h2>'+btn('close','x','닫기','x')+'</div>'+h;if(!dialog.open)dialog.showModal();dialog.scrollTop=0}
const mt=translations({sheet,esc,dialog,action,publish,update,finalize,removeDraft,early,find:id=>books.find(x=>x.id===id),openBook,note})
const save=book=>{const {id,pos,marks,time,done,title}=book;set(id,{pos,marks,time,done,title})}
function write(book,del=false){return new Promise((ok,no)=>{let t=db.transaction('books','readwrite'),s=t.objectStore('books');if(del)s.delete(book.id);else s.put(book);t.oncomplete=ok;t.onabort=()=>no(t.error)})}
async function add(obj,id=crypto.randomUUID()){
 let book={...obj,id,pos:0,marks:[],time:Date.now(),done:false}
 await write(book);books.unshift(book);return book
}
async function init(){
 db=await new Promise((ok,no)=>{let r=indexedDB.open('sori-books',1);r.onupgradeneeded=()=>r.result.createObjectStore('books',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
 books=await new Promise((ok,no)=>{let r=db.transaction('books').objectStore('books').getAll();r.onsuccess=()=>ok(r.result);r.onerror=no})
 for(let x of books)Object.assign(x,get(x.id,{}))
 if(!get('sample',false)){
 await add({title:'호숫가의 작은 집',author:'소리책 편집실',ext:'샘플',...split('1장 저녁의 호수\n해가 산 너머로 기울자 호수에 두 번째 하늘이 열렸다. 나는 노를 걷고 물결이 잦아들 때까지 기다렸다. 저 멀리 작은 집 창문에 주황빛 불이 들어왔다.\n할머니는 저녁마다 저 불을 켜 두셨다. 길을 잃은 배가 한 척이라도 있을지 모르니까.\n2장 돌아오는 길\n나무 계단을 밟자 익숙한 삐걱임이 났다. 식탁 위에는 아직 따뜻한 차가 두 잔 놓여 있었다.\n어서 오렴. 오늘은 네가 읽어 줄 차례란다.')},'sample')
 set('sample',true)}
 await mt.restore().catch(()=>note('이전 번역을 복원하지 못했습니다.'))
 home()
 const shared=new URL(location.href).searchParams.get('share')
 if(shared){
  history.replaceState(null,'','./')
  try{
   if(!/^[a-f0-9-]{36}$/.test(shared))throw Error()
   const cache=await caches.open('sori-inbox'),path='./inbox/'+shared
   const item=await cache.match(path)
   await cache.delete(path)
   const files=(await item.formData()).getAll('books')
   sheet('공유받은 파일',files.map(f=>'<p>'+esc(f.name)+'</p>').join('')+action('receive','plus','서재에 추가','main'))
   dialog.querySelector('[data-a=receive]').onclick=e=>{e.stopPropagation();importFiles(files)}
  }catch{note('공유 파일을 열 수 없습니다. 책 추가에서 선택해 주세요.')}
 }
}
function publish(draft){
 const prev=get(draft.id,{})
 Object.assign(draft,prev)
 draft.pos=Math.min(draft.rows.length-1,draft.pos)
 draft.done=false
 books.unshift(draft)
 if($('#list'))library($('#query')?.value)
}
async function finalize(draft){
 const complete={...draft}
 delete complete.draft
 await write(complete)
 delete draft.draft
 if($('#list'))library($('#query')?.value)
}
function removeDraft(id){
 if(!findDraft(id))return
 books=books.filter(x=>x.id!==id)
 store.removeItem(key+id)
 if(b?.id===id)home()
 else if($('#list'))library($('#query')?.value)
}
function findDraft(id){return books.find(x=>x.id===id&&x.draft)}
function draftLabel(x){return (mt.running(x.translation.source)?'번역 중 ':'재개 ')+Math.floor(100*x.rows.length/x.draft)+'%'}
function update(draft){
 if(!draft)return
 const running=mt.running(draft.translation.source)
 const label=draft.draft?draftLabel(draft):''
 const item=$('[data-a="translate:'+draft.id+'"]')
 if(item&&draft.draft)item.textContent=label
 if(b!==draft)return
 const bar=$('#live')
 if(bar){
  bar.hidden=!b.draft
  bar.textContent=b.draft?label+' · '+b.rows.length+'문장 준비됨':''
 }
 $('#seek').max=b.rows.length-1
 $('#number').textContent=(b.pos+1)+' / '+b.rows.length
 const r=$('.reader'),end=Math.min(segment+80,b.rows.length)
 let shown=segment+r.querySelectorAll('.sentence').length
 if(shown<end){
  r.insertAdjacentHTML('beforeend',b.rows.slice(shown,end).map((s,i)=>action('jump:'+(shown+i),'',s,'sentence')).join(''))
 }
 if(end<b.rows.length&&!r.querySelector('[data-a="jump:'+end+'"]'))r.insertAdjacentHTML('beforeend',action('jump:'+end,'chevron-right','다음 문장 더 보기','wide'))
 if(waiting){
  if(b.pos+1<b.rows.length)finish()
  else if(!b.draft||!running){stop();if(!b.draft){b.done=true;save(b)}}
 }
}
function early(draft,listen){
 dialog.close()
 openBook(draft)
 if(listen){
  if(pref.voice.includes('_')){reset();pref.voice='F1';options()}
  start()
 }
}

function progress(x){return x.done?100:Math.floor(x.pos/(x.draft||x.rows.length)*100)}
function home(page='home'){
 stop();tab=page;b=null;segment=-1;until=0;chapterStop=false
 books.sort((a,b)=>b.time-a.time)
 main.innerHTML='<header><h1>'+icon('book-audio')+'소리책</h1>'+action('add','plus','책 추가','main')+'</header><div id="page"></div><nav>'+[['home','library','내 서재'],['marks','bookmark','책갈피'],['settings','settings','설정']].map(([a,n,t])=>action(a,n,t,page===a?'on':'')).join('')+'</nav>'
 let p=$('#page'),x=books[0]
 if(page==='settings'){p.innerHTML=settings();return}
 if(page==='marks'){p.innerHTML='<h2>책갈피</h2>'+ (books.map(x=>x.marks.map(i=>'<div class="entry"><button class="item" data-a="open:'+x.id+':'+i+'"><span class="grow"><small>'+esc(x.title)+' · '+(i+1)+'번째 문장</small><br>'+esc(x.rows[i].slice(0,85))+'</span></button>'+btn('unmark:'+x.id+':'+i,'trash-2','책갈피 삭제')+'</div>').join('')).join('')||'<p class="hint">독서 화면에서 책갈피를 눌러 문장을 저장하세요.</p>');return}
 p.innerHTML='<div class="hero"><div class="eyebrow">'+icon('headphones')+(x?.pos?'이어 듣기':'오늘의 낭독')+'</div><h2>'+esc(x?x.title.slice(0,42):'첫 책을 만나보세요')+'</h2><p>'+(x?progress(x)+'% · '+(x.pos+1)+' / '+x.rows.length+' 문장':'PDF, EPUB, TXT 등 지원')+'</p>'+action(x?'listen:'+x.id:'add',x?'play':'plus',x?x.done?'다시 듣기':x.pos?'이어 듣기':'듣기 시작':'파일 선택','pill')+'</div><div class="space section"><h2>내 서재<span class="count">'+books.length+'</span></h2><div>'+btn('search','search','서재 검색')+btn('sort','arrow-down-up','정렬')+'</div></div><div id="list"></div><div class="hint">'+icon('lock')+' 책과 읽기 기록은 이 브라우저에만 저장됩니다.</div>'
 library()
}
function library(q=''){
 $('.count').textContent=books.length
 let list=books.filter(x=>(x.title+' '+x.author).toLowerCase().includes(q.toLowerCase()))
 if(sort)list.sort((x,y)=>x.title.localeCompare(y.title))
 $('#list').innerHTML=list.map((x,i)=>'<div class="entry"><button class="item" data-a="open:'+x.id+'"><span class="cover c'+(x.id==='sample'?0:i%2+1)+'">'+esc(x.title.slice(0,16))+'</span><span class="grow"><b class="cut">'+esc(x.title)+'</b><span class="soft cut">'+esc([x.author,x.draft?'한국어 번역본':x.ext.toUpperCase()].filter(Boolean).join(' · '))+'</span><span class="row progress"><span class="meter"><i style="width:'+progress(x)+'%"></i></span><small>'+progress(x)+'%</small></span></span></button>'+(x.draft||!x.translation&&x.id!=='sample'?action('translate:'+x.id,'',x.draft?draftLabel(x):'번역','quiet trans-btn'):'')+btn('more:'+x.id,'ellipsis','책 관리')+'</div>').join('')||'<p class="hint">표시할 책이 없습니다.</p>'
}
function settings(){
 return '<h2>설정</h2><div class="space setting">낭독 음성'+action('voice','volume-2',engine(pref.voice),'quiet')+'</div><div class="space setting">글자와 글꼴'+action('font','type',pref.font+'px','quiet')+'</div><div class="space setting">화면 테마'+action('theme',pref.dark?'sun':'moon',pref.dark?'밝게':'어둡게','quiet')+'</div><div class="setting"><h3>홈 화면에 설치</h3><p class="soft">아이폰은 Safari 공유 메뉴에서, 안드로이드는 Chrome 메뉴에서 ‘홈 화면에 추가’를 선택하세요. 설치한 앱과 브라우저의 서재가 다를 수 있어 설치 후 책을 추가하는 것이 좋습니다.</p></div><div class="setting"><h3>기기 저장소</h3><p class="soft">추출한 본문과 책갈피는 현재 브라우저에 저장됩니다. 사이트 데이터 삭제 또는 저장 공간 부족 시 사라질 수 있습니다. 화면이 잠기면 기기에 따라 음성 생성이 중단될 수 있습니다.</p>'+action('clear','trash-2','Supertonic 모델 캐시 삭제')+'</div><p class="hint"><a href="https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE">Supertonic 3 · OpenRAIL</a>　<a href="vendor/NOTICE.txt">라이선스</a></p>'
}
function openBook(x,i){
 stop();b=x;tab='read';segment=-1;b.time=Date.now();if(i!==undefined){b.pos=i;b.done=false}save(b)
 main.innerHTML='<div class="top">'+btn('home','chevron-left','서재로')+'<b class="cut">'+esc(b.title)+'</b>'+btn('font','type','글꼴')+btn('mark','bookmark','책갈피')+'</div><div class="reader"></div><div class="deck"><button id="live" hidden data-a="translate:'+b.id+'"></button><div class="status"></div><div class="space"><button data-a="toc" class="cut" style="max-width:65%">'+icon('list')+' <span id="chapter" class="cut"></span></button><small id="number"></small></div><input aria-label="읽기 위치" id="seek" type="range" min="0" max="'+(b.rows.length-1)+'"><div class="controls">'+btn('prevchapter','skip-back','이전 장')+btn('prev','chevron-left','이전 문장')+btn('play','play','재생','play')+btn('next','chevron-right','다음 문장')+btn('nextchapter','skip-forward','다음 장')+'</div><div class="space">'+action('voice','audio-lines',voices[pref.voice])+action('speed','',pref.rate+'×')+action('timer','timer','수면')+btn('mp3','download','MP3 저장')+'</div></div>'
 position();if(b.draft)update(b)
}
const chap=()=>b.chapters.reduce((j,c,i)=>c[0]<=b.pos?i:j,0)
function position(){
 const i=b.pos,offset=Math.floor(i/80)*80,r=$('.reader')
 if(segment!==offset){
 segment=offset;r.innerHTML=(offset?action('jump:'+(offset-1),'chevron-left','앞 문장 더 보기','wide'):'')+b.rows.slice(offset,offset+80).map((s,j)=>action('jump:'+(j+offset),'',s,'sentence')).join('')+(offset+80<b.rows.length?action('jump:'+(offset+80),'chevron-right','다음 문장 더 보기','wide'):'')
 }
 r.style.fontSize=pref.font+'px';r.style.fontFamily=pref.serif?'Georgia, Batang, serif':'inherit'
 $('.current')?.classList.remove('current')
 const current=$('[data-a="jump:'+i+'"]');current.classList.add('current')
 current.scrollIntoView({block:'center'})
 $('#seek').value=i;$('#chapter').textContent=b.chapters[chap()][1];$('#number').textContent=(i+1)+' / '+b.rows.length
 $('[data-a=mark]').innerHTML=icon(b.marks.includes(i)?'bookmark-check':'bookmark')
 refresh();save(b)
}
function refresh(){
 if(!b)return
 const p=$('.play');p.innerHTML=icon(playing?'pause':'play');p.ariaLabel=playing?'일시정지':'재생'
 $('[data-a=voice]').innerHTML=icon('audio-lines')+voices[pref.voice]
 $('[data-a=speed]').textContent=pref.rate+'×'
 $('[data-a=timer]').innerHTML=icon('timer')+(until?Math.ceil((until-Date.now())/60000)+'분':chapterStop?'장 끝':'수면')
}
let waiting=false,playing=false,seq=0,worker,serial=0,pending=new Map(),clips=new Map(),url,speech,exporting=0
const status=s=>{if($('.status'))$('.status').textContent=s}
const native=window.Capacitor?.Plugins?.SoriAudio
if(native)document.addEventListener('click',async e=>{
 const link=e.target.closest('a[download]')
 if(!link?.href.startsWith('blob:'))return
 e.preventDefault()
 try{
  const blob=await (await fetch(link.href)).blob()
  const step=384*1024
  for(let i=0;i<blob.size;i+=step){
   const data=await encode(blob.slice(i,i+step))
   await native.send({kind:'export',data,name:link.download,first:i===0,last:i+step>=blob.size})
  }
 }catch{note('파일을 저장하지 못했습니다. 저장 공간을 확인해 주세요.')}
},true)
const send=(kind,data={})=>native?.send({kind,...data}).catch(e=>{console.warn(e);note('백그라운드 기능을 시작하지 못했습니다.')})
try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
let stream
function config(){
 return {id:seq,rate:pref.rate,until,fade:!!pref.fade,pauseMT:!!pref.pauseMT}
}
function expire(){
 if(!until||Date.now()<until)return false
 until=0
 if(pref.pauseMT)mt.pause()
 stop();note('수면 타이머가 종료되었습니다.')
 return true
}
function checkSleep(){
 if(!b||expire())return
 audio.volume=until&&pref.fade?Math.min(1,Math.max(0,(until-Date.now())/600000)):1
 if(until)refresh()
}
function sleepMenu(){
 sheet('수면 타이머',[15,30,60].map(n=>action('sleep:'+n,'timer',n+'분 후')).join('')+
 action('sleep:end','moon','이번 장이 끝날 때')+action('sleep:0','x','해제')+
 action('toggle:fade',pref.fade?'check':'','마지막 10분간 음량 줄이기 '+(pref.fade?'켜짐':'꺼짐'))+
 action('toggle:pauseMT',pref.pauseMT?'check':'','종료 시 번역도 일시정지 '+(pref.pauseMT?'켜짐':'꺼짐'))+
 (!native?'<p class="soft">잠금 중에는 브라우저가 타이머나 번역을 멈출 수 있습니다. AI 음성으로 아래 구간을 미리 만들어 들을 수 있습니다. 준비가 끝날 때까지 화면을 켜 두세요.</p>'+[15,30,60].map(n=>action('reserve:'+n,'audio-lines',n+'분 분량 준비 후 듣기')).join(''):''))
}
async function reserve(minutes){
 stop()
 if(pref.voice==='device')return voiceMenu()
 const id=seq,first=b.pos,parts=[],limit=minutes*60*12000*pref.rate
 let bytes=0
 sheet('잠금 재생 준비','<p id="buffer"></p>'+action('close','x','취소'))
 try{
  for(let i=first;i<b.rows.length&&bytes<limit;i++){
   $('#buffer').textContent=Math.floor(bytes/limit*100)+'% · '+parts.length+'문장 · 첫 실행 시 음성 모델을 받습니다.'
   const part=await clip(i)
   if(id!==seq||!dialog.open||!$('#buffer'))return
   parts.push(part);bytes+=part.size
  }
  const packed=pack(first,parts)
  if(bytes>limit)packed.blob=packed.blob.slice(0,limit,'audio/mpeg')
  packed.offsets=packed.offsets.map(x=>x*bytes/packed.blob.size)
  sheet('재생 준비 완료','<p>준비한 구간이 끝나면 멈춥니다. 속도를 바꾸면 재생 시간도 달라집니다.</p><button id="listenReady">듣기</button>')
  $('#listenReady').onclick=()=>{dialog.close();if(id!==seq)return;until=0;chapterStop=false;unlock();play({packed,reserved:true})}
 }catch(e){if(id===seq&&dialog.open)sheet('준비 실패',esc(e.message))}
}
function encode(blob){
 return new Promise((ok,no)=>{
  const reader=new FileReader()
  reader.onload=()=>ok(reader.result.split(',')[1])
  reader.onerror=no
  reader.readAsDataURL(blob)
 })
}
async function fill(q){
 if(!q||q.busy||q.id!==seq||!playing)return
 q.busy=true
 try{
  while(q.id===seq&&playing&&q.next<b.rows.length&&q.next<=b.pos+30){
   const first=q.next
   if(chapterStop&&first>=b.chapters[chap()+1]?.[0])break
   const end=batchEnd(first,q.started&&first-b.pos<=3?1:3)
   const batch=await produce(q.id,{first,end,parts:[]},!q.started)
   if(!batch||q.id!==seq)return
   const data=await encode(batch.blob)
   if(q.id!==seq||expire())return
   await native.send({kind:'add',id:q.id,first,offsets:batch.offsets,data})
   if(q.id!==seq)return
   q.started=true;q.next=end;status('')
  }
 }catch(e){if(q.id===seq){stop();sheet('낭독 준비 실패',esc(e.message))}}
 finally{q.busy=false}
}
native?.addListener('state',s=>{
 if(s.event==='pauseMT'){mt.pause();return}
 if(!stream||s.id!==seq||!b)return
 if(s.pos>=0&&s.pos<b.rows.length&&s.pos!==b.pos){b.pos=s.pos;position()}
 if(s.event==='sleep'){until=0;if(pref.pauseMT)mt.pause();stop();note('수면 타이머가 종료되었습니다.');return}
 if(s.event==='error'){stop();note('재생을 중단했습니다. 다시 시작해 주세요.');return}
 if(s.event==='drained'&&s.pos+1===stream.next&&!stream.busy){
  if(stream.next>=b.rows.length||chapterStop&&stream.next===b.chapters[chap()+1]?.[0])return finish()
 }
 if(typeof s.playing==='boolean'&&playing!==s.playing){playing=s.playing;refresh()}
 fill(stream)
})


function reset(){
 worker?.terminate();worker=null;for(let job of pending.values())job.reject(Error('취소됨'));pending.clear();clips.clear()
}
function clip(i){
 const key=clipKey(i)
 if(clips.has(key))return clips.get(key)
 if(!worker){
 worker=new Worker('./voice.js',{type:'module'})
 worker.onmessage=({data:d})=>{
 if(d.msg){status(d.msg);if($('#export'))$('#export').textContent=d.msg;return}
 const job=pending.get(d.id);pending.delete(d.id)
 if(d.error)job?.reject(Error(d.error));else job?.resolve(d.blob)
 }
 worker.onerror=()=>reset()
 }
 let id=++serial
 const promise=new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});worker.postMessage({id,text:b.rows[i],voice:pref.voice})})
 clips.set(key,promise);if(clips.size>68)clips.delete(clips.keys().next().value)
 promise.catch(()=>{if(clips.get(key)===promise)clips.delete(key)});return promise
}
const clipKey=i=>b.id+'-'+i+'-'+pref.voice
const startupSize=3, batchSize=30
let nextBatch=null
function batchEnd(first,size=batchSize){
 const boundary=b.chapters.find(([i])=>i>first)?.[0]??b.rows.length
 return Math.min(first+size,boundary)
}
function pack(first,parts){
 const blob=new Blob(parts,{type:'audio/mpeg'})
 // Every clip is encoded at 96 kbps CBR. Track sentence boundaries by byte offset.
 let bytes=0
 const offsets=parts.map(p=>(bytes+=p.size)/blob.size)
 return {first,end:first+parts.length,blob,offsets}
}
async function produce(id,job,initial){
 const {first,end,parts}=job
 for(let i=first;i<end;i++){
  if(seq!==id)return
  if(initial)status('첫 묶음 준비 중 · '+parts.length+' / '+(end-first)+'문장')
  const part=await clip(i)
  if(seq!==id)return
  parts.push(part)
 }
 job.packed=pack(first,parts)
 return job.packed
}
function prepareNext(id,first){
 if(id!==seq||first>=b.rows.length||nextBatch)return
 if(chapterStop&&b.chapters[chap()+1]?.[0]===first)return
 const job=nextBatch={first,end:batchEnd(first),parts:[]}
 // Keep synthesis sequential to allow immediate cancellation after a seek.
 produce(id,job,false).catch(()=>{if(nextBatch===job)job.failed=true})
}
async function bundle(id,queued){
 const first=b.pos
 let batch=queued?.packed
 if(!batch&&queued){
  // A slow device may not finish the whole batch. Play its ready prefix immediately.
  if(!queued.parts.length){
   status('다음 문장 준비 중…')
   const part=await clip(first)
   if(seq!==id)return
   batch=pack(first,[part])
  }else batch=pack(first,queued.parts)
 }
 if(!batch)batch=await produce(id,{first,end:batchEnd(first,startupSize),parts:[]},true)
 if(seq!==id)return
 const {offsets,end}=batch
 let index=0
 audio.ontimeupdate=()=>{
  if(seq!==id||expire()||!audio.duration)return
  const ratio=audio.currentTime/audio.duration
  let n=0
  while(n+1<offsets.length&&ratio>=offsets[n])n++
  if(index!==n){index=n;b.pos=first+n;position()}
  if(!queued?.reserved&&!nextBatch)prepareNext(id,end)
 }
 audio.onended=()=>{
  if(seq!==id)return
 if(queued?.reserved){b.pos=end-1;stop();position();if(pref.pauseMT)mt.pause();status('준비한 구간이 끝났습니다.');return}
  b.pos=end-1
  finish(nextBatch?.first===end?nextBatch:{first:end,parts:[]})
 }
 return batch
}

function stop(){
 if(stream){send('clear',{id:seq});stream=null}
 if(!native&&navigator.mediaSession)navigator.mediaSession.playbackState='paused'
 seq++;waiting=false;nextBatch=null;playing=false;audio.pause();audio.onended=null;audio.onerror=null;audio.ontimeupdate=null
 if(speech){speech.onend=null;speech.onerror=null;window.speechSynthesis?.cancel();speech=null}
 if(url){URL.revokeObjectURL(url);url=null}
 status('');refresh()
}
function jump(i,run=playing){
 stop();b.pos=Math.max(0,Math.min(b.rows.length-1,i));b.done=false;position();if(run)play()
}
function finish(queued){
 if(b.pos+1>=b.rows.length&&b.draft){
  if(mt.running(b.translation.source)){waiting=true;status('다음 문장을 번역하는 중…')}
  else{stop();status('이어서 번역을 눌러 주세요.')}
  return
 }
 if(b.pos+1>=b.rows.length){if(chapterStop&&pref.pauseMT)mt.pause();chapterStop=false;stop();b.done=true;save(b);status('끝까지 들었습니다.');return}
 const halt=chapterStop&&b.chapters[chap()+1]?.[0]===b.pos+1
 if(halt){chapterStop=false;if(pref.pauseMT)mt.pause()}
 stop();b.pos++;b.done=false;position();if(!halt)play(queued)
}
function unlock(){
 if(native||pref.voice==='device')return
 audio.src='data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQgAAAAAAAAAAAAAAA=='
 audio.play().catch(()=>{})
}
async function play(queued){
 if(b.done)return jump(0,true)
 const id=++seq;playing=true;refresh()
 if(expire())return
 if(native&&pref.voice!=='device'){
  stream={id,next:b.pos}
  try{await native.send({kind:'start',title:b.title,...config()});if(seq===id)await fill(stream)}
  catch(e){if(id===seq){stop();note(e.message)}}
  return
 }
 if('mediaSession' in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:b.title,artist:'소리책'})
 if(pref.voice==='device'){
 if(!window.speechSynthesis){stop();return note('기기 음성을 사용할 수 없습니다.')}
 speech=new SpeechSynthesisUtterance(b.rows[b.pos]);speech.rate=pref.rate;speech.lang=/[가-힣]/.test(speech.text)?'ko-KR':'en-US'
 speech.onend=()=>{if(id===seq)finish()};speech.onerror=()=>{if(id===seq){stop();note('기기의 언어별 음성을 확인해 주세요.')}};speechSynthesis.speak(speech);return
 }
 let ready=false
 try{
 const batch=await bundle(id,queued);if(id!==seq||expire())return
 checkSleep();ready=true
 status('');audio.src=url=URL.createObjectURL(batch.blob);audio.playbackRate=pref.rate
 audio.onerror=()=>{if(id===seq)playbackError()}
 await audio.play()
 if(id===seq){if(navigator.mediaSession)navigator.mediaSession.playbackState='playing';if(!queued?.reserved)prepareNext(id,batch.end)}
 }catch(e){if(id!==seq)return;stop();if(e.name==='NotAllowedError'){status('재생을 한 번 더 눌러 주세요.');return}if(ready)return playbackError();reset();sheet('음성을 만들지 못했습니다','<p>연결과 기기 메모리를 확인하거나 기기 음성으로 들어 보세요.</p><small>'+esc(e.message.slice(0,130))+'</small>'+action('voice','volume-2','음성 변경','main'))}
}
function playbackError(){
 stop()
 sheet('브라우저에서 재생하지 못했습니다','<p>음성 파일은 생성됐습니다. MP3를 저장해 다른 앱에서 듣거나 기기 음성을 선택하세요.</p>'+action('mp3','download','MP3 저장','main')+action('pick:device','volume-2','기기 음성으로 변경'))
}
function start(){
 if(stream?.started&&!waiting){send('toggle',{id:seq});return}
 if(playing){stop();return}
 if(pref.voice.includes('_')&&/[가-힣]/.test(b.rows.slice(b.pos,b.pos+4).join('')))return sheet('영어 전용 음성입니다','<p>한국어는 Supertonic이나 기기 음성을 선택하세요.</p>'+action('voice','volume-2','음성 변경'))
 if(pref.voice!=='device'&&!get(engine(pref.voice),false))return sheet('첫 음성 준비','<p>'+engine(pref.voice)+' 모델 약 '+(pref.voice.includes('_')?'90':'400')+' MB를 기기에 내려받습니다. Wi-Fi를 권장합니다.</p><p class="soft">본문은 전송하지 않습니다. 기기 성능에 따라 처음에 시간이 걸릴 수 있습니다.</p>'+action('accept','download','다운로드 후 듣기','main')+action('voice','volume-2','다른 음성 선택'))
 unlock();play()
}

function voiceMenu(){
 let html=''
 for(const [a,title] of [['Supertonic 3','Supertonic 3 · 한국어 / 영어 · 약 400 MB'],['Kokoro','Kokoro · 영어 · 약 90 MB'],['기기 음성','기기 음성 · 모델 설치 없이 듣기']]){
 html+='<p class="soft">'+title+'</p><div style="display:grid;grid-template-columns:1fr 1fr">'
 for(const [v,name] of Object.entries(voices))if(engine(v)===a)html+=action('pick:'+v,pref.voice===v?'check':'',name,pref.voice===v?'quiet':'')
 html+='</div>'
 }
 sheet('낭독 음성',html)
}
let downloadUrl
async function download(end){
 const token=++exporting,from=b.pos,parts=[]
 sheet('MP3 만들기','<p id="export">모델을 준비합니다…</p><p class="soft">완료될 때까지 이 화면을 열어 두세요.</p>'+action('close','x','취소'))
 try{
 for(let i=from;i<end;i++){
 if(token!==exporting)return
 $('#export').textContent=(i-from+1)+' / '+(end-from)+' 문장'
 parts.push(await clip(i))
 }
 if(token!==exporting)return
 downloadUrl=URL.createObjectURL(new Blob(parts,{type:'audio/mpeg'}))
 sheet('MP3 완성','<p>'+parts.length+'개 문장 · 원래 속도</p><a class="wide" download="'+esc(b.title.replace(/[\\/:*?"<>|]/g,'_'))+'-'+(from+1)+'.mp3" href="'+downloadUrl+'">MP3 파일 저장하기</a>')
 }catch(e){if(token===exporting)sheet('변환 실패','<p>'+esc(e.message)+'</p>')}
}
dialog.onclose=()=>{exporting++;if(downloadUrl){URL.revokeObjectURL(downloadUrl);downloadUrl=null}}
file.onchange=()=>importFiles([...file.files])
async function importFiles(files){
 files.sort((a,b)=>Number(/\.mbpv2$/i.test(a.name))-Number(/\.mbpv2$/i.test(b.name)))
 file.value='';let messages=[],locations=[]
 sheet('서재에 추가 중','<p id="loading"></p>')
 for(const f of files){
 try{
 if($('#loading'))$('#loading').textContent=f.name
 const obj=await read(f)
 if(obj.loc!==undefined){
 const book=books.find(x=>x.file?.replace(/\.[^.]*$/,'')===obj.title)
 if(!book)throw Error('같은 이름의 AZW 파일을 먼저 추가하세요.')
 let i=0,n=0;while(i<book.rows.length-1&&n+book.rows[i].length<obj.loc)n+=book.rows[i++].length+1
 locations.push(action('open:'+book.id+':'+i,'bookmark','예상 위치로 이동 · '+(i+1)+'번째 문장 — '+book.rows[i].slice(0,48)));continue
 }
 const old=books.find(x=>x.file===f.name&&x.rows.length===obj.rows.length&&x.rows[0]===obj.rows[0])
 if(old){old.time=Date.now();save(old);messages.push(f.name+' · 서재에 이미 있습니다.');continue}
 await add(obj)
 }catch(e){messages.push(f.name+' · '+(e.message||'파일 읽기 실패').slice(0,90))}
 }
 home()
 if(messages.length||locations.length)sheet('가져오기 결과',messages.map(s=>'<p>'+esc(s)+'</p>').join('')+(locations.length?'<p>킨들 위치를 글자 수로 추정했습니다. 선택하면 기존 읽기 위치가 바뀝니다.</p>'+locations.join(''):'')+'<p class="soft">DRM 파일과 일부 KFX 구조는 지원되지 않습니다.</p>')
 else{dialog.close();note('서재에 추가했습니다.')}
}
function options(){set('options',pref);document.body.classList.toggle('dark',pref.dark);if(b)refresh();else if(tab==='settings')$('#page').innerHTML=settings()}
document.addEventListener('change',e=>{if(e.target.id==='seek')jump(+e.target.value)})
document.addEventListener('click',async e=>{
 let target=e.target.closest('[data-a]');if(!target)return
 let [a,v,w]=target.dataset.a.split(':'),x=books.find(x=>x.id===v)
 if(a==='add'){sheet('책 추가',action('browse','folder-open','기기에서 파일 선택','main')+action('paste','pencil','글 붙여넣기')+'<p class="soft">안드로이드에서는 Chrome으로 소리책을 설치한 뒤 파일 앱에서 공유 → 소리책을 선택해 보세요. 아이폰에서는 파일 선택 → 최근 항목을 이용하세요.</p><p>PDF · EPUB · TXT · DOCX · MD · HTML · SRT</p><p>Kindle AZW · AZW3 · MOBI · KFX</p><p class="soft">DRM 없는 파일만 지원합니다. 일부 KFX는 열리지 않습니다. 킨들 위치는 같은 이름의 .mbpV2를 함께 선택하세요.</p>');return}
 if(a==='paste'){
  sheet('글 붙여넣기','<input class="wide" type="text" id="pTitle" maxlength="100" placeholder="제목 (선택)"><textarea id="pText" placeholder="읽을 글을 붙여넣으세요" style="width:100%;height:32vh;padding:12px;margin-top:12px;border-radius:12px;font:inherit"></textarea>'+action('insert','plus','서재에 추가','main'))
  $('#pText').focus();return
 }
 if(a==='insert'){
  const text=$('#pText').value.trim()
  if(!text)return $('#pText').focus()
  const title=$('#pTitle').value.trim()||text.split('\n')[0].slice(0,28)
  await add({title,author:'',ext:'txt',...split(text)});dialog.close();home();return
 }
 if(a==='browse'){dialog.close();file.click();return}
 if(['home','settings','marks'].includes(a)){home(a);return}
 if(a==='search'){if($('#query')){$('#query').remove();library()}else{$('#list').insertAdjacentHTML('beforebegin','<input id="query" class="wide" type="search" placeholder="책 제목 또는 저자">');$('#query').oninput=e=>library(e.target.value);$('#query').focus()}return}
 if(a==='sort'){sort=!sort;library($('#query')?.value);note(sort?'제목순':'최근 읽은 순');return}
 if(a==='translate')return mt.setup(x||b)
 if(a==='compare')return mt.compare(x)
 if(a==='epub')return mt.save(x)
 if(a==='more')return sheet(x.title,mt.menu(x)+action('rename:'+v,'pencil','제목 변경')+action('open:'+v+':0','book-audio','처음부터 읽기')+action('remove:'+v,'trash-2','서재에서 삭제','danger'))
 if(a==='rename')return sheet('제목 변경','<input id="name" class="wide" type="text" value="'+esc(x.title)+'">'+action('name:'+v,'check','저장','main'))
 if(a==='remove'&&(x.draft||mt.running(x.id)||books.some(y=>y.draft&&y.translation.source===x.id)))return mt.setup(x)
 if(a==='remove')return sheet('이 책을 삭제할까요?','<p>저장한 본문과 읽기 기록이 함께 삭제됩니다.</p>'+action('delete:'+v,'trash-2','삭제','danger'))
 if(a==='voice')return voiceMenu()
 if(a==='font')return sheet('글자와 글꼴','<div class="row">'+[15,17,19,22,25].map(n=>action('size:'+n,'',n+'',n===pref.font?'quiet':'')).join('')+'</div>'+action('family:sans','','고딕체',!pref.serif?'quiet':'')+action('family:serif','','명조체',pref.serif?'quiet':'')+action('theme','moon','테마 전환'))
 if(a==='toc')return sheet('목차',b.chapters.map(([n,s],i)=>action('jump:'+n,'',s,i===chap()?'quiet':'')).join(''))
 if(a==='speed')return sheet('재생 속도',[.5,.75,1,1.15,1.25,1.5,1.75,2,2.5,3].map(n=>action('rate:'+n,'',n+'×',n===pref.rate?'quiet':'')).join(''))
 if(a==='timer')return sleepMenu()
 if(a==='toggle'){pref[v]=!pref[v];options();if(stream)send('config',config());checkSleep();return sleepMenu()}
 if(a==='reserve')return reserve(+v)
 if(a==='mp3'){
 stop()
 if(pref.voice==='device')return sheet('AI 음성을 선택하세요',action('voice','audio-lines','음성 선택'))
 return sheet('MP3 저장','<p>현재 문장부터 원래 속도로 변환합니다. 긴 구간은 기기 메모리를 많이 사용합니다.</p><p class="soft">첫 실행 시 '+engine(pref.voice)+' 모델 약 '+(pref.voice.includes('_')?'90':'400')+' MB를 받습니다.</p>'+action('export:1','download','이 문장만')+action('export:20','download','최대 20문장')+action('export:chapter','download','이 장의 끝까지')+action('export:all','download','책 끝까지'))
 }
 if(a==='export')return download(v==='all'?b.rows.length:v==='chapter'?(b.chapters[chap()+1]?.[0]??b.rows.length):Math.min(b.pos+Number(v),b.rows.length))
 if(a==='name'){x.title=$('#name').value.trim()||x.title;save(x);home()}
 dialog.close()
 switch(a){
 case 'delete':for(const d of books.filter(y=>y.draft&&y.translation.source===x.id))removeDraft(d.id);await forget(x.id);await write(x,true);store.removeItem(key+v);books=books.filter(y=>y!==x);home();break
 case 'unmark':x.marks=x.marks.filter(m=>m!==+w);save(x);home('marks');break
 case 'listen':case 'open':openBook(x,w===undefined?undefined:+w);if(a==='listen')start();break
 case 'accept':set(engine(pref.voice),true);start();break
 case 'theme':pref.dark=!pref.dark;options();break
 case 'pick':{let run=playing;stop();if(engine(pref.voice)!==engine(v))reset();pref.voice=v;options();if(run)start();break}
 case 'size':case 'family':if(a==='size')pref.font=+v;else pref.serif=v==='serif';options();if(b)position();break
 case 'rate':pref.rate=+v;if(stream)send('config',config());audio.playbackRate=+v;options();if(speech)jump(b.pos);break
 case 'clear':reset();await caches.delete('sori-model-3');set('Supertonic 3',false);note('모델 캐시를 지웠습니다.');break
 case 'play':start();break
 case 'prev':jump(b.pos-1);break
 case 'next':jump(b.pos+1);break
 case 'prevchapter':jump(b.chapters[Math.max(0,chap()-1)][0]);break
 case 'nextchapter':if(chap()+1<b.chapters.length)jump(b.chapters[chap()+1][0]);else note('마지막 장입니다.');break
 case 'jump':jump(+v);break
 case 'mark':{let on=b.marks.includes(b.pos);b.marks=on?b.marks.filter(i=>i!==b.pos):[...b.marks,b.pos];position();note(on?'책갈피를 뺐습니다.':'책갈피를 저장했습니다.');break}
 case 'sleep':chapterStop=v==='end';until=+v?Date.now()+v*60000:0
 if(stream&&chapterStop)jump(b.pos)
 else if(stream)send('config',config())
 checkSleep();refresh();break
 }
})
setInterval(()=>{if(until)checkSleep()},1000)
 document.addEventListener('visibilitychange',checkSleep)
 window.addEventListener('pageshow',checkSleep)
 if(!native)
for(const [event,fn] of Object.entries({play:()=>!playing&&start(),pause:stop,nexttrack:()=>jump(b.pos+1),previoustrack:()=>jump(b.pos-1)}))try{navigator.mediaSession.setActionHandler(event,()=>b&&fn())}catch{}
options()
init().catch(e=>{main.textContent='브라우저 저장소를 열 수 없습니다. '+e.message})
if(!native&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})


