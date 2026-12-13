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
export function translations({sheet,esc,dialog,action,add,home,reset,find,openBook,note}){
 const button=(id,label,cls='')=>'<button class="'+cls+'" data-mt="'+id+'">'+esc(label)+'</button>'
 const names={mobile:'경량 · Mozilla',pc:'PC · TranslateGemma 4B'}
 let source,job,active,viewBook,compareIndex=0
 const show=(title,body)=>sheet(title,'<section class="mt">'+body+'</section>')
 function abort(){
  if(active){const prev=active;active=null;prev.engine?.close()}
 }
 dialog.addEventListener('close',()=>{if(!dialog.open)abort()})
 const menu=x=>x.translation?
  action('epub:'+x.id,'download','한국어 EPUB 저장')+action('compare:'+x.id,'book-audio','원문과 번역문 비교'):
  action('translate:'+x.id,'audio-lines','한국어로 번역','quiet')
 async function setup(x){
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
 async function run(){
  const task=active={},book=source,j=job
  const total=j.end-j.start
  reset()
  show('한국어 번역 중','<div class="mt-title">'+esc(book.title)+'</div><div class="space"><strong id="mt-pct"></strong><small id="mt-count"></small></div><progress id="mt-progress" max="'+total+'"></progress><div class="soft" id="mt-state"></div><div class="mt-card"><small>영어 원문</small><p id="mt-en"></p><small>한국어 번역</small><p id="mt-ko"></p></div><small>화면을 닫으면 일시정지합니다. 완료한 문장은 기기에 저장됩니다.</small>'+button('pause','일시정지','quiet'))
  const report=t=>{if(active===task)$('#mt-state').textContent=t}
  const render=()=>{
   $('#mt-progress').value=j.done
   $('#mt-count').textContent=j.done.toLocaleString()+' / '+total.toLocaleString()+'문장'
   $('#mt-pct').textContent=Math.floor(j.done/total*100)+'%'
  }
  render()
  report('처음에는 모델을 받는 데 시간이 걸립니다.')
  try{
   const rows=(await transaction(s=>s.getAll(range(j.id)))).flat()
   if(active!==task)return
   if(rows.length!==j.done)throw Error('저장된 문장 수가 일치하지 않습니다.')
   const gloss=terms(j.raw)
   if(j.done<total){
    const engine=j.mode==='mobile'?(await import('./mobile.js')).mobile():gpuEngine(report)
    if(active!==task){engine.close();return}
    task.engine=engine
    for(let n=j.start+j.done;n<j.end;n++){
     const line=book.rows[n]
     const result=await convert(line,engine,gloss)
     if(active!==task)return
     rows.push(result)
     j.done=rows.length
     await checkpoint(j,rows)
     if(active!==task)return
     render();report(names[j.mode]+' · 기기에 저장됨')
     $('#mt-en').textContent=line;$('#mt-ko').textContent=result
    }
   }
   const chapters=book.chapters.filter(([i])=>i>=j.start&&i<j.end).map(([i,name])=>[i-j.start,name==='처음부터'?'처음부터':rows[i-j.start]])
   const suffix=total===book.rows.length?'':j.first===j.last?' (목차 '+(j.first+1)+')':' (목차 '+(j.first+1)+'–'+(j.last+1)+')'
   const result=await add({title:book.title+' - 한국어'+suffix,author:book.author,ext:'epub',chapters,rows,translation:{source:book.id,start:j.start,engine:j.mixed?'TranslateGemma + Mozilla':names[j.mode]}},j.result)
   await forget(j.id)
   if(active!==task)return
   abort();home()
   viewBook=result
   show('번역본을 서재에 저장했습니다','<div class="mt-title">'+esc(result.title)+'</div><p>'+total.toLocaleString()+'문장 · 한국어</p>'+button('save','한국어 EPUB 다운로드','main')+button('read','번역본 열기')+button('compare','원문과 비교'))
  }catch(e){
   if(active!==task)return
   abort()
   job=await load(j.id)
   if(dialog.open&&job)summary(e.message.slice(0,180))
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
  if(a==='go'){
   const first=+($('#mt-from')?.value||0),last=+($('#mt-to')?.value||0)
   const raw=$('#mt-terms').value
   try{terms(raw)}catch(e){$('#mt-alert').textContent=e.message;return}
   job={id:source.id,first,last,start:source.chapters[first][0],end:source.chapters[last+1]?.[0]??source.rows.length,mode:$('#mt-model').value,raw,done:0,result:crypto.randomUUID()}
   $('[data-mt=go]').disabled=true
   await checkpoint(job,[])
   if(dialog.open)await run()
  }else if(a==='pause'){
   abort();job=await load(source.id);if(job&&dialog.open)summary()
  }else if(a==='resume'||a==='light'){
   if(a==='light'){job.mixed=job.done>0;job.mode='mobile'}
   await run()
  }else if(a==='discard')show('진행 기록을 지울까요?','<p>번역 중인 내용만 삭제됩니다. 원본은 유지됩니다.</p>'+button('confirm','기록 삭제','danger')+button('cancel','취소'))
  else if(a==='cancel')summary()
  else if(a==='confirm'){await forget(source.id);await setup(source)}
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
 return {menu,setup:book=>setup(book).catch(e=>note(e.message)),save:saveEpub,compare(book){viewBook=book;compareIndex=book.pos;compare()}}
}
