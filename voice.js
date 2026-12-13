import {Mp3Encoder} from './vendor/lamejs.js'
const base='https://huggingface.co/Supertone/supertonic-3/resolve/main/'
let net,style={}
const status=msg=>postMessage({msg})
const nativeFetch=self.fetch.bind(self)
self.fetch=async (input,opt)=>{
 const url=typeof input==='string'?input:input.url
 if(!url?.startsWith(base)||!self.caches)return nativeFetch(input,opt)
 let c=await caches.open('sori-model-3')
 let r=await c.match(url)
 if(r)return r
 r=await nativeFetch(input,opt)
 if(!r.ok)throw Error('모델 다운로드 실패 '+r.status)
 try{await c.put(url,r.clone())}catch{}
 return r
}
async function run({text,voice,id}){
 let audio,hz
 if(voice.includes('_')){
  const {KokoroTTS}=await import('./vendor/kokoro.web.js')
  if(!net){status('Kokoro 준비 중 · 첫 실행 약 90 MB');net=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'wasm'})}
  const a=await net.generate(text,{voice});audio=a.audio;hz=a.sampling_rate
 }else{
  const {loadVoiceStyle,loadTextToSpeech}=await import('./vendor/helper.js')
  const ort=await import('./vendor/ort.wasm.min.mjs')
  ort.env.wasm.numThreads=1
  if(!net)net=(await loadTextToSpeech(base+'onnx',{executionProviders:['wasm'],enableCpuMemArena:false},(_,i,n)=>status('Supertonic 3 준비 중 '+i+'/'+n+' · 첫 실행 약 400 MB'))).textToSpeech
  style[voice]??=await loadVoiceStyle([base+'voice_styles/'+voice+'.json'])
  let {wav,duration}=await net.call(text,/[가-힣ㄱ-ㅎ]/.test(text)?'ko':'en',style[voice],5,1)
  hz=net.sampleRate;audio=wav.slice(0,Math.floor(hz*duration[0]))
 }
 if(!audio.length)throw Error('빈 오디오')
 // Keep short natural pauses and remove long, nearly silent edges.
 let lo=0,hi=audio.length
 while(lo<hi&&Math.abs(audio[lo])<0.001)lo++
 while(hi>lo&&Math.abs(audio[hi-1])<0.001)hi--
 if(hi>lo)audio=audio.slice(Math.max(0,lo-Math.round(hz*.04)),hi+Math.round(hz*.12))
 const enc=new Mp3Encoder(1,hz,96),parts=[]
 for(let i=0;i<audio.length;i+=1152)parts.push(enc.encodeBuffer(Int16Array.from(audio.slice(i,i+1152),x=>Math.max(-32767,Math.min(32767,x*32767)))))
 parts.push(enc.flush())
 postMessage({id,blob:new Blob(parts,{type:'audio/mpeg'})})
}
let chain=Promise.resolve()
onmessage=e=>chain=chain.then(()=>run(e.data)).catch(err=>postMessage({id:e.data.id,error:String(err)}))
