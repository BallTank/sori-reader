import {TranslatorBacking,BatchTranslator} from './vendor/mt/translator.js'
import {gunzipSync} from './vendor/zip.js'
const base=new URL('vendor/mt/',import.meta.url)
class Local extends TranslatorBacking{
 async loadModelRegistery(){return [{from:'en',to:'ko'}]}
 async loadTranslationModel(){
  async function read(name){
   const url=new URL(name+'.gz',base)
   const c=await globalThis.caches?.open('sori-enko-1').catch(()=>null)
   const cached=await c?.match(url)
   const r=cached||await fetch(url)
   if(!r.ok)throw Error('영한 번역 모델을 받지 못했습니다.')
   if(!cached&&c)await c.put(url,r.clone()).catch(()=>{})
   let bytes=new Uint8Array(await r.arrayBuffer())
   if(bytes[0]===31&&bytes[1]===139)bytes=gunzipSync(bytes)
   return bytes.buffer
  }
  const [model,shortlist,src,trg]=await Promise.all(['model','lexicalShortlist','srcVocab','trgVocab'].map(read))
  return {model,shortlist,vocabs:[src,trg]}
 }
}
export function mobile(){
 let reject
 const onerror=()=>reject?.(Error('경량 번역기를 실행하지 못했습니다. 저장 공간과 네트워크 연결을 확인하세요.'))
 const backing=new Local()
 backing.onerror=onerror
 const engine=new BatchTranslator({workers:1,batchSize:1,onerror},backing)
 return {
  run:text=>new Promise((ok,no)=>{
   reject=no
   engine.translate({from:'en',to:'ko',text,html:false}).then(r=>ok(r.target.text),no)
  }),
  close(){reject?.(Error('중지됨'));engine.delete().catch(()=>{})}
 }
}
