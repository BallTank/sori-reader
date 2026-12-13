const decode=(a)=>new TextDecoder().decode(a)
function plain(html){
 const node=document.createElement('template')
 node.innerHTML=html
 node.content.querySelectorAll('head,title,style,script,svg,nav,iframe,noscript').forEach(x=>x.remove())
 node.content.querySelectorAll('p,div,br,li,h1,h2,h3,h4,tr,section').forEach(x=>x.after('\n'))
 return node.content.textContent.trim()
}
function kfx(a){
 const d=new DataView(a.buffer),base=d.getUint32(6,true),out=[]
 for(let i=18;i+24<=base;i+=24){
  let type=d.getUint32(i+4,true)
  if(type>1000)break
  if(type!==145)continue
  let k=base+Number(d.getBigUint64(i+8,true)),end=k+Number(d.getBigUint64(i+16,true))
  if(end>a.length||decode(a.slice(k,k+4))!=='ENTY')throw Error('지원하지 않는 KFX 구조입니다.')
  let max=Math.min(end,k+90)
  while(k<max&&!(a[k]===1&&a[k+1]===146&&a[k+2]===190))k++
  if(k===max)throw Error('이 KFX의 문단 구조를 읽을 수 없습니다.')
  k+=3
  function size(){let v=0;while(k<end){let b=a[k++];v=v*128+(b&127);if(b>=128)return v}throw Error('KFX 길이 오류')}
  let n=size()
  if(k+n!==end)throw Error('지원하지 않는 KFX 레코드입니다.')
  while(k<end){
   let t=a[k++]-128
   if(t<0||t>14)throw Error('지원하지 않는 KFX 문자열입니다.')
   let len=t===14?size():t
   out.push(decode(a.subarray(k,k+len)));k+=len
  }
 }
 return out.join('\n')
}
export function split(text){
 const rows=[],chapters=[]
 let seg=Intl.Segmenter?new Intl.Segmenter('ko',{granularity:'sentence'}):null
 for(let line of text.split(/\r?\n/)){
  let s=line.replace(/\s+/g,' ').trim()
  if(!s)continue
  if(s.length<100&&/^(chapter\s+|part\s+|제?\s*\d+\s*[장부화]|프롤로그|에필로그|#{1,4} )/i.test(s))chapters.push([rows.length,s.replace(/^#+\s*/,'')])
  s=s.replace(/^#+\s*/,'')
  for(let part of seg?seg.segment(s):s.split(/(?<=[.!?])\s+/)){
   let q=(part.segment||part).trim()
   while(q.length>180){let n=q.lastIndexOf(' ',180);if(n<70)n=180;rows.push(q.slice(0,n));q=q.slice(n).trim()}
   if(q)rows.push(q)
  }
 }
 if(!rows.length)throw Error('읽을 수 있는 본문이 없습니다. 스캔본은 OCR이 필요합니다.')
 if(!chapters.length||chapters[0][0])chapters.unshift([0,'처음부터'])
 return {rows,chapters}
}
export async function read(file){
 const a=new Uint8Array(await file.arrayBuffer()),ext=file.name.split('.').pop().toLowerCase()
 let text='',title=file.name.replace(/\.[^.]*$/,''),author=''
 if(ext==='mbpv2'){
 const rec=JSON.parse(decode(a)).payload.records
 const loc=Number(rec.find(x=>x.type==='kindle.lpr')?.location)
 if(!Number.isFinite(loc))throw Error('읽은 위치가 없는 킨들 기록입니다.')
 return {title,loc}
 }
 if(ext==='pdf'){
 const pdf=await import('./vendor/pdf.min.mjs')
 pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href
 const doc=await pdf.getDocument({data:a,isEvalSupported:false,useSystemFonts:true,cMapUrl:'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/',cMapPacked:true}).promise
 for(let i=1;i<=doc.numPages;i++){
 const p=await doc.getPage(i),data=await p.getTextContent()
 let line=''
 for(const x of data.items){
 line+=x.str||''
 if(x.hasEOL){
 text+=line+(/[.!?…][”’"']?\s*$/.test(line)||/^(chapter\s|제?\d+\s*장|[A-Z][A-Z -]{3,}$)/i.test(line.trim())&&line.length<42?'\n':' ')
 line=''
 }
 }
 text+=line
 text+='\n';p.cleanup()
 }
 await doc.destroy()
 }else if(['epub','docx'].includes(ext)){
 const {unzipSync}=await import('./vendor/zip.js')
 let bytes=0
 const z=unzipSync(a,{filter:f=>{if(!/\.(xml|opf|x?html?|xht)$/i.test(f.name))return false
 if((bytes+=f.originalSize)>80000000)throw Error('압축 해제 후 본문이 너무 큽니다.');return true}})
 const xml=p=>new DOMParser().parseFromString(decode(z[p]),'application/xml')
 if(ext==='docx')text=[...xml('word/document.xml').getElementsByTagNameNS('*','p')].map(x=>x.textContent).join('\n')
 else{
 const op=xml('META-INF/container.xml').querySelector('rootfile').getAttribute('full-path'),doc=xml(op)
 title=doc.getElementsByTagNameNS('*','title')[0]?.textContent||title
 author=doc.getElementsByTagNameNS('*','creator')[0]?.textContent||''
 let map=new Map([...doc.querySelectorAll('item')].map(x=>[x.id,x.getAttribute('href')]))
 for(let ref of doc.querySelectorAll('itemref')){
 let path=decodeURIComponent(new URL(map.get(ref.getAttribute('idref')),'https://local/'+op).pathname.slice(1))
 if(z[path])text+=plain(decode(z[path]))+'\n'
 }
 }
 }else if(['azw','azw3','kfx','mobi'].includes(ext)){
 if(decode(a.slice(0,4))==='CONT')text=kfx(a)
 else{
 const {initKf8File,initMobiFile}=await import('./vendor/mobi.js')
 const f=async fn=>{let book=await fn(file);title=book.getMetadata().title||title;return book.getSpine().map(x=>plain(book.loadChapter(x.id)?.html||'')).join('\n')}
 try{text=await f(ext==='azw3'?initKf8File:initMobiFile)}catch{text=await f(ext==='azw3'?initMobiFile:initKf8File)}
 }
 }else{
 text=decode(a)
 if(text.includes('\uFFFD'))text=new TextDecoder('euc-kr').decode(a)
 if(/^html?$/.test(ext))text=plain(text)
 if(ext==='srt')text=text.replace(/^\d+\s*$|^.*-->.*$/gm,'').replace(/<[^>]*>/g,'')
 if(ext==='md')text=text.replace(/!?\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*_\x60]/g,'')
 }
 return {title,author,ext,file:file.name,...split(text)}
}
