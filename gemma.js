import {env,AutoTokenizer,AutoModelForCausalLM} from './vendor/mt/transformers.min.js'
env.allowLocalModels=false
const wasm=new URL('./vendor/mt/ort-wasm-simd-threaded.asyncify.',import.meta.url).href
env.backends.onnx.wasm.wasmPaths={mjs:wasm+'mjs',wasm:wasm+'wasm'}
env.backends.onnx.wasm.numThreads=1
const modelId='onnx-community/translategemma-text-4b-it-ONNX'
const rev='f7874a1ac60758872a4f78aac0df95b17b776994'
let model,tok
async function run(text){
 if(!model){
  const gpu=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'})
  if(!gpu)throw Error('WebGPU를 지원하는 PC 브라우저가 필요합니다. 경량 번역을 선택해 주세요.')
  const progress_callback=p=>{if(p.status==='progress')postMessage({msg:'TranslateGemma 준비 중 · '+p.file.split('/').pop()+' '+Math.floor(p.progress)+'%'})}
  tok=await AutoTokenizer.from_pretrained(modelId,{revision:rev})
  model=await AutoModelForCausalLM.from_pretrained(modelId,{revision:rev,dtype:'q4',device:'webgpu',progress_callback})
 }
 const prompt=tok.apply_chat_template([{role:'user',content:[{type:'text',source_lang_code:'en',target_lang_code:'ko',text}]}],{tokenize:false,add_generation_prompt:true})
 const inputs=tok(prompt,{add_special_tokens:false})
 const ids=await model.generate({...inputs,max_new_tokens:256,do_sample:false,eos_token_id:[1,106]})
 return tok.decode(ids.tolist()[0].slice(inputs.input_ids.dims[1]),{skip_special_tokens:true}).trim()
}
onmessage=async e=>{try{postMessage({text:await run(e.data)})}catch(err){postMessage({error:err.message})}}
