import {saveEpub} from './epub.js'
const $=s=>document.querySelector(s)
let database
async function transaction(fn){
 const d=await (database??=new Promise((ok,no)=>{
  const q=indexedDB.open('sori-translations',1)
  q.onupgradeneeded=()=>q.result.createObjectStore('progress')
  q.onsuccess=()=>ok(q.result)
  q.onerror=()=>no(q.error)
 }))
 return new Promise((ok,no)=>{
  const t=d.transaction('progress','readwrite'),s=t.objectStore('progress')
  const r=fn(s)
  t.oncomplete=()=>ok(r?.result)
  t.onabort=()=>no(t.error)
 })
}
const range=id=>IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])
export const forget=id=>transaction(s=>{s.delete(id);s.delete(range(id))})
const load=id=>transaction(s=>s.get(id))
function checkpoint(job,rows){
 const start=Math.floor((rows.length-1)/64)*64
 return transaction(s=>{
  if(rows.length)s.put(rows.slice(start),[job.id,start])
  s.put(job,job.id)
 })
}
function gpuEngine(report){
 const worker=new Worker('./gemma.js',{type:'module'})
 let reject
 return {
  run:text=>new Promise((ok,no)=>{
   reject=no
   worker.onmessage=({data})=>data.msg?report(data.msg):data.error?no(Error(data.error)):ok(data.text)
   worker.onerror=()=>no(Error('PC 모델 실행에 실패했습니다. WebGPU와 메모리를 확인하세요.'))
   worker.postMessage(text)
  }),
  close(){worker.terminate();reject?.(Error('중지됨'))}
 }
}
function terms(raw){
 const pairs=raw.split('\n').map(line=>line.trim()).filter(Boolean).map(line=>{
  let [a,...b]=line.split('=')
  if(!a.trim()||!b.join('=').trim())throw Error('용어는 한 줄에 하나씩 Alice=앨리스 형식으로 입력하세요.')
  return [a.trim(),b.join('=').trim()]
 }).sort((a,b)=>b[0].length-a[0].length)
 if(!pairs.length)return null
 const dict=new Map(pairs.map(([a,b])=>[a.toLowerCase(),b]))
 return {dict,re:new RegExp('(?<![a-zA-Z0-9])(?:'+pairs.map(([a])=>a.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&')).join('|')+')(?![a-zA-Z0-9])','gi')}
}
async function convert(text,engine,gloss){
 if(!/[a-z]/i.test(text))return text
 let code=987601
 const replacements=new Map()
 const marked=gloss?text.replace(gloss.re,name=>{
  while(text.includes(String(code)))code++
  const token=String(code++)
  replacements.set(token,gloss.dict.get(name.toLowerCase()))
  return token
 }):text
 let translated=/[a-z]/i.test(marked)?await engine.run(marked):marked
 if([...replacements.keys()].some(n=>!translated.includes(n))){
  translated=await engine.run(text)
  translated=translated.replace(gloss.re,name=>gloss.dict.get(name.toLowerCase()))
 }else for(const [n,val] of replacements){
  const last=val.charCodeAt(val.length-1)-0xac00
  const pairs=['은는','이가','을를','과와']
  translated=translated.replace(new RegExp(n+'([은는이가을를과와](?![가-힣]))?','g'),(_,particle='')=>{
   if(!particle||last<0||last>=11172)return val+particle
   return val+pairs.find(pair=>pair.includes(particle))[last%28===0?1:0]
  })
 }
 if(!translated.trim())throw Error('빈 번역문이 반환됐습니다. 이어서 다시 시도하세요.')
 return translated.trim()
}
export function translations({sheet,esc,dialog,action,publish,update,finalize,removeDraft,early,find,openBook,note}){
 const button=(id,label,cls='')=>'<button class="'+cls+'" data-mt="'+id+'">'+esc(label)+'</button>'
 const names={mobile:'경량 · Mozilla',pc:'PC · TranslateGemma 4B'}
 let source,job,active,viewBook,compareIndex=0
 const show=(title,body)=>sheet(title,'<section class="mt">'+body+'</section>')
 function abort(){
  if(active){background(false,active.saving?100:0);const prev=active;active=null;prev.engine?.close()}
 }
 function background(on,progress=0){
  window.Capacitor?.Plugins?.SoriAudio?.send({kind:'translation',on,progress}).catch(()=>note('백그라운드 번역을 시작하지 못했습니다.'))
 }
 function pause(){
  if(!active||active.saving)return
  const draft=find(active.j.result)
  abort();if(draft)update(draft)
  if(dialog.open&&$('#mt-progress'))dialog.close()
 }
 const running=id=>active?.j.id===id
 const menu=x=>x.draft?action('translate:'+x.id,'audio-lines',running(x.translation.source)?'번역 진행 보기':'이어서 번역','quiet')+action('compare:'+x.id,'book-audio','원문과 번역문 비교'):x.translation?
  action('epub:'+x.id,'download','한국어 EPUB 저장')+action('compare:'+x.id,'book-audio','원문과 번역문 비교'):
  action('translate:'+x.id,'audio-lines','한국어로 번역','quiet')
 async function setup(x){
  if(active){if(!running(x.id))note('진행 중인 번역을 먼저 일시정지하세요.');return monitor()}
  source=x
  job=await load(x.id)
  if(job)return summary()
  const opts=x.chapters.map(([i,name],n)=>'<option value="'+n+'">'+(n+1)+' · '+esc(name.slice(0,44))+'</option>').join('')
  show('한국어로 번역','<div class="mt-title">'+esc(x.title)+'</div><small>영어 → 한국어　·　원본은 그대로 유지됩니다.</small>'+
  '<label>번역 모델<select id="mt-model"><option value="mobile">경량 · Mozilla (약 43 MB)</option><option value="pc">PC · TranslateGemma 4B (약 3.1 GB)</option></select></label>'+
  '<div class="soft" id="mt-info"></div>'+
  (x.chapters.length>1?'<div class="mt-range"><label>시작 목차<select id="mt-from">'+opts+'</select></label><label>끝 목차<select id="mt-to">'+opts+'</select></label></div>':'')+
  '<details><summary>이름 · 용어 지정 (선택)</summary><textarea id="mt-terms" placeholder="Alice=앨리스&#10;Wonderland=이상한 나라" maxlength="5000"></textarea><small>한 줄에 하나씩 입력하세요. 번역 모델이 일부 표기를 바꿀 수 있습니다.</small></details>'+
  '<p class="soft">본문을 기기에서 번역해 한국어 EPUB으로 만듭니다. 원본의 이미지와 지면 배치는 포함되지 않습니다. 처음에는 짧은 구간으로 품질을 확인해 보세요.</p><div id="mt-alert" role="alert"></div>'+button('go','번역 시작','main'))
  const model=$('#mt-model')
  model.onchange=()=>{
   $('#mt-info').innerHTML=model.value==='mobile'?'스마트폰과 PC에서 실행합니다. 첫 실행 시 Wi-Fi를 권장합니다.':'WebGPU 지원 PC 전용입니다. 가중치를 Hugging Face에서 받습니다. <a target="_blank" rel="noopener" href="https://ai.google.dev/gemma/terms">Gemma 이용 조건</a>을 확인하세요.'
  }
  model.onchange()
  const from=$('#mt-from'),to=$('#mt-to')
  const update=()=>{
   const start=from?+from.value:0,last=to?+to.value:0
   const count=(x.chapters[last+1]?.[0]??x.rows.length)-x.chapters[start][0]
   $('[data-mt=go]').textContent=count.toLocaleString()+'문장 번역 시작'
  }
  if(to){
   to.value=x.chapters.length-1
   from.onchange=()=>{if(+to.value<+from.value)to.value=from.value;update()}
   to.onchange=()=>{if(+to.value<+from.value)from.value=to.value;update()}
  }
  update()
 }
 function summary(reason=''){
  show('번역 이어서 하기','<div class="mt-title">'+esc(source.title)+'</div><p>'+names[job.mode]+' · '+job.done.toLocaleString()+' / '+(job.end-job.start).toLocaleString()+'문장</p>'+
   (reason?'<p class="danger">'+esc(reason)+'</p>':'')+button('resume','이어서 번역','main')+
   (job.mode==='pc'?button('light','나머지는 경량 모델로 번역'):'')+button('discard','진행 기록 지우기','danger'))
 }
 function buildDraft(book,j,rows){
  const total=j.end-j.start
  const suffix=total===book.rows.length?'':j.first===j.last?' (목차 '+(j.first+1)+')':' (목차 '+(j.first+1)+'–'+(j.last+1)+')'
  const chapters=book.chapters.filter(([i])=>i>=j.start&&i<j.start+rows.length).map(([i,name])=>[i-j.start,name==='처음부터'?'처음부터':rows[i-j.start]])
  return {id:j.result,title:book.title+' - 한국어'+suffix,author:book.author,ext:'epub',chapters,rows,translation:{source:book.id,start:j.start,engine:j.mixed?'TranslateGemma + Mozilla':names[j.mode]},draft:total,pos:0,marks:[],done:false,time:Date.now()}
 }
 async function restore(){
  const jobs=await transaction(s=>s.getAll(IDBKeyRange.upperBound([])))
  for(const j of jobs){
   const book=find(j.id)
   if(!book||!j.done||find(j.result))continue
   const rows=(await transaction(s=>s.getAll(range(j.id)))).flat()
   if(rows.length===j.done)publish(buildDraft(book,j,rows))
  }
 }
 function paint(task){
  if(!dialog.open||!$('#mt-progress')||active!==task)return
  const j=task.j,total=j.end-j.start
  $('#mt-progress').value=j.done
  $('#mt-count').textContent=j.done.toLocaleString()+' / '+total.toLocaleString()+'문장'
  $('#mt-pct').textContent=Math.floor(j.done/total*100)+'%'
  $('#mt-state').textContent=task.message||'모델을 준비합니다.'
  const draft=find(j.result)
  for(const el of dialog.querySelectorAll('[data-mt=early],[data-mt=listen]'))el.disabled=!draft
  if(draft){
   $('#mt-en').textContent=task.book.rows[j.start+draft.rows.length-1]
   $('#mt-ko').textContent=draft.rows.at(-1)
  }
 }
 function monitor(){
  if(!active)return
  const {j,book}=active
  show('한국어 번역 중','<div class="mt-title">'+esc(book.title)+'</div><div class="space"><strong id="mt-pct"></strong><small id="mt-count"></small></div><progress id="mt-progress" max="'+(j.end-j.start)+'"></progress><div class="soft" id="mt-state"></div><div class="row">'+button('early','바로 읽기','quiet')+button('listen','바로 듣기','main')+'</div><div class="mt-card"><small>영어 원문</small><p id="mt-en"></p><small>한국어 번역</small><p id="mt-ko"></p></div><small>첫 3문장이 준비되면 시작할 수 있습니다. 이 창을 닫아도 소리책이 열려 있으면 번역이 계속됩니다.</small>'+button('pause','번역 일시정지','quiet'))
  paint(active)
 }
 async function run(){
  if(active)return monitor()
  const task=active={book:source,j:job},book=source,j=job
  const total=j.end-j.start
  background(true)
  monitor()
  const report=t=>{if(active===task){task.message=t;paint(task)}}
  let draft=find(j.result)
  try{
   const rows=(await transaction(s=>s.getAll(range(j.id)))).flat()
   if(active!==task)return
   if(rows.length!==j.done)throw Error('저장된 문장 수가 일치하지 않습니다.')
   const headings=new Set(book.chapters.map(c=>c[0]))
   const gloss=terms(j.raw)
   const sync=()=>{
    if(!draft&&rows.length>=Math.min(3,total)){
     draft=buildDraft(book,j,rows.slice())
     publish(draft)
    }
    if(draft){
     while(draft.rows.length<rows.length){
      const i=draft.rows.length
      if(headings.has(i+j.start))draft.chapters.push([i,rows[i]])
      draft.rows.push(rows[i])
     }
     update(draft)
    }
    paint(task)
   }
   sync()
   if(j.done<total){
    const engine=j.mode==='mobile'?(await import('./mobile.js')).mobile():gpuEngine(report)
    if(active!==task){engine.close();return}
    task.engine=engine
    for(let n=j.start+j.done;n<j.end;n++){
     const result=await convert(book.rows[n],engine,gloss)
     if(active!==task)return
     rows.push(result)
     j.done=rows.length
     await checkpoint(j,rows)
     if(active!==task)return
     background(true,Math.floor(j.done*100/total))
     task.message=names[j.mode]+' · 기기에 저장됨'
     sync()
    }
   }
   task.saving=true
   draft.translation.engine=j.mixed?'TranslateGemma + Mozilla':names[j.mode]
   await finalize(draft)
   await forget(j.id)
   if(active!==task)return
   const visible=dialog.open&&$('#mt-progress')
   abort()
   update(draft)
   if(!visible){note('한국어 번역이 완료됐습니다. 서재에서 EPUB을 저장할 수 있습니다.');return}
   viewBook=draft
   show('번역본을 서재에 저장했습니다','<div class="mt-title">'+esc(draft.title)+'</div><p>'+total.toLocaleString()+'문장 · 한국어</p>'+button('save','한국어 EPUB 다운로드','main')+button('read','번역본 열기')+button('compare','원문과 비교'))
  }catch(e){
   if(active!==task)return
   abort()
   if(draft)update(draft)
   job=await load(j.id)
   if(dialog.open&&$('#mt-progress')&&job)summary(e.message.slice(0,180))
   else note('번역이 중지됐습니다. 서재에서 이어서 번역하세요.')
  }
 }

 function compare(){
  const original=find(viewBook.translation.source)
  if(!original){show('원문 비교','<p>원본이 서재에 없습니다.</p>');return}
  const i=compareIndex
  show('원문과 번역문','<div class="space"><small>'+(i+1)+' / '+viewBook.rows.length+'문장</small></div><input aria-label="비교할 문장" id="mt-pos" type="range" min="0" max="'+(viewBook.rows.length-1)+'" value="'+i+'"><div class="mt-card"><small>영어 원문</small><p>'+esc(original.rows[viewBook.translation.start+i])+'</p><small>한국어 번역</small><p>'+esc(viewBook.rows[i])+'</p></div><div class="row">'+button('before','이전')+button('after','다음')+'</div>'+button('here','여기서부터 읽기','main'))
  $('#mt-pos').onchange=e=>{compareIndex=+e.target.value;compare()}
 }
 async function click(a){
  if(a==='early'||a==='listen'){const draft=active&&find(active.j.result);if(draft)early(draft,a==='listen');return}
  if(a==='go'){
   const first=+($('#mt-from')?.value||0),last=+($('#mt-to')?.value||0)
   const raw=$('#mt-terms').value
   try{terms(raw)}catch(e){$('#mt-alert').textContent=e.message;return}
   job={id:source.id,first,last,start:source.chapters[first][0],end:source.chapters[last+1]?.[0]??source.rows.length,mode:$('#mt-model').value,raw,done:0,result:crypto.randomUUID()}
   $('[data-mt=go]').disabled=true
   await checkpoint(job,[])
   if(dialog.open)await run()
  }else if(a==='pause'){
   if(!active||active.saving)return;const draft=find(active.j.result);abort();update(draft);job=await load(source.id);if(job&&dialog.open)summary()
  }else if(a==='resume'||a==='light'){
   if(a==='light'){job.mixed=job.done>0;job.mode='mobile'}
   await run()
  }else if(a==='discard')show('진행 기록을 지울까요?','<p>번역 중인 내용만 삭제됩니다. 원본은 유지됩니다.</p>'+button('confirm','기록 삭제','danger')+button('cancel','취소'))
  else if(a==='cancel')summary()
  else if(a==='confirm'){await forget(source.id);removeDraft(job.result);await setup(source)}
  else if(a==='save')saveEpub(viewBook)
  else if(a==='read'||a==='here'){dialog.close();openBook(viewBook,a==='here'?compareIndex:viewBook.pos)}
  else if(['before','after','compare'].includes(a)){
   compareIndex=a==='compare'?viewBook.pos:Math.max(0,Math.min(compareIndex+(a==='after'?1:-1),viewBook.rows.length-1));compare()
  }
 }
 dialog.addEventListener('click',e=>{
  const target=e.target.closest('[data-mt]')
  if(target)click(target.dataset.mt).catch(err=>show('저장 공간을 확인하세요','<p>'+esc(err.message)+'</p>'))
 })
 return {pause,restore,running,menu,setup:book=>setup(book.draft?find(book.translation.source):book).catch(e=>note(e.message)),save:saveEpub,compare(book){viewBook=book;compareIndex=book.pos;compare()}}
}
