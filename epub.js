import {strToU8,zipSync} from './vendor/zip.js'
const xml='<?xml version="1.0" encoding="UTF-8"?>'
const clean=v=>String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function page(title,body){
 return strToU8(xml+'<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="ko" xml:lang="ko"><head><title>'+clean(title)+'</title><style>body{line-height:1.75} p{margin:.5em 0} h1{font-size:1.3em}</style></head><body>'+body+'</body></html>')
}
export function epub(book){
 const files={
  mimetype:[strToU8('application/epub+zip'),{level:0}],
  'META-INF/container.xml':strToU8(xml+'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
 }
 let manifest='',spine='',links=''
 book.chapters.forEach(([start,name],i)=>{
  const end=book.chapters[i+1]?.[0]??book.rows.length
  const id='ch'+i
  let body=''
  for(let n=start;n<end;n++){
   const tag=n===start&&name===book.rows[start]?'h1':'p'
   body+='<'+tag+'>'+clean(book.rows[n])+'</'+tag+'>\n'
  }
  files[id+'.xhtml']=page(name,body)
  manifest+='<item id="'+id+'" href="'+id+'.xhtml" media-type="application/xhtml+xml"/>'
  spine+='<itemref idref="'+id+'"/>'
  links+='<li><a href="'+id+'.xhtml">'+clean(name)+'</a></li>'
 })
 files['nav.xhtml']=page('목차','<nav epub:type="toc"><h1>목차</h1><ol>'+links+'</ol></nav>')
 files['book.opf']=strToU8(xml+'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="ko"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'+
 '<dc:identifier id="uid">urn:uuid:'+book.id+'</dc:identifier><dc:title>'+clean(book.title)+'</dc:title><dc:language>ko</dc:language>'+
 (book.author?'<dc:creator>'+clean(book.author)+'</dc:creator>':'')+'<dc:description>소리책 기계 번역 · '+clean(book.translation.engine)+'</dc:description><meta property="dcterms:modified">'+new Date().toISOString().slice(0,19)+'Z</meta></metadata><manifest><item id="nav" properties="nav" href="nav.xhtml" media-type="application/xhtml+xml"/>'+manifest+'</manifest><spine>'+spine+'</spine></package>')
 return new Blob([zipSync(files,{level:4})],{type:'application/epub+zip'})
}
export function saveEpub(book){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(epub(book))
 a.download=book.title.replace(/[\\/:*?"<>|]/g,'_').slice(0,145)+'.epub'
 document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
