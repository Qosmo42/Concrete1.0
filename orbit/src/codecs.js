// Undo the optional per-archive transform after gzip decompression.
export function tableInfo(buf){
  const n=new DataView(buf).getUint32(0,true)
  return {base:(n+7)&~3,tables:JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))).tables}
}
export function decodePacket(buf,codec){
  if(codec==='studio')return decodeStudio(buf)
  const {base,tables}=tableInfo(buf)
  if(codec==='mask'){
    const {offset,length}=tables.blocked
    const pos=base+offset,bytes=new Uint8Array(buf)
    const out=new Uint8Array(pos+length)
    out.set(bytes.subarray(0,pos))
    let cursor=pos+Math.ceil(length/8)
    for(let j=0;j<length;j++){
      if(bytes[pos+(j>>3)]&(1<<(j&7)))out[pos+j]=bytes[cursor++]
    }
    if(cursor!==bytes.length)throw Error('Corrupt light field')
    return out.buffer
  }
  const mesh=codec==='shell'
  const start=mesh?base+tables.shell.offset:base
  const n=(buf.byteLength-start)/2
  const p=new Uint8Array(buf,start)
  const out=new Int16Array(n)
  if(mesh){
    const stride=tables.shell.stride
    for(let j=0;j<n;j++){
      const i=(j%4)*(n/4)+(j>>2)
      const z=p[i]+256*p[n+i]
      out[j]=((z>>>1)^-(z&1))+(j%stride>=4?out[j-4]:0)
    }
    for(let j=stride;j<n;j++)out[j]+=out[j-stride]
  }else{
    let a=0,b=0
    for(let j=0;j<n;j++){
      const z=p[j]+256*p[n+j]
      out[j]=((z>>>1)^-(z&1))+2*a-b
      b=a;a=out[j]
    }
  }
  new Int16Array(buf,start).set(out)
  return buf
}

export function decodeStudio(arrayBuffer){
  const src=new Uint8Array(arrayBuffer)
  const headerAt=4+new DataView(src.buffer).getUint32(0,true)
  const [w,h,length,images]=JSON.parse(new TextDecoder().decode(src.subarray(4,headerAt)))
  const n=w*h,offset=headerAt+length
  if(!Number.isInteger(w)||!Number.isInteger(h)||!Number.isInteger(length)||
     w<8||w>32767||h<1||length<1||offset+4*n>src.length)throw Error('Invalid studio')
  const planes=src.slice(offset,offset+4*n)
  for(let i=1;i<planes.length;i++)planes[i]+=planes[i-1]
  for(let i=0;i<n;i++){
    planes[i]+=planes[n+i]
    planes[2*n+i]+=planes[n+i]
  }
  // Re-emit Radiance scanlines, including a marker on EVERY row. A raw
  // first pixel with R=G=2 is otherwise ambiguous to some RGBE readers.
  const hdr=new Uint8Array(length+4*h+8*n)
  hdr.set(src.subarray(headerAt,offset))
  let put=length
  for(let y=0;y<h;y++){
    hdr[put++]=2;hdr[put++]=2;hdr[put++]=w>>8;hdr[put++]=w
    for(let c=0;c<4;c++){
      let i=c*n+y*w
      const end=i+w
      while(i<end){
        let j=i,run=0,last=0
        while(j<end){
          last=run
          run=1
          while(run<127&&j+run<end&&planes[j+run]===planes[j])run++
          if(run>=4)break
          j+=run
        }
        if(j===end)last=run
        if(last>1&&j-i===last){
          hdr[put++]=128+last;hdr[put++]=planes[i]
          i=j
        }
        while(i<j){
          const count=Math.min(128,j-i)
          hdr[put++]=count
          hdr.set(planes.subarray(i,i+count),put)
          put+=count;i+=count
        }
        if(j<end){
          hdr[put++]=128+run;hdr[put++]=planes[j]
          i+=run
        }
      }
    }
  }
  function base64(bytes){
    if(bytes.toBase64)return bytes.toBase64()
    const parts=[]
    for(let i=0;i<bytes.length;i+=24576)
      parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
    return parts.join('')
  }
  const assets={shop:base64(hdr.subarray(0,put))}
  let pos=offset+4*n
  for(const [key,size] of images){
    if(!Number.isInteger(size)||size<1||pos+size>src.length)throw Error('Invalid studio image')
    assets[key]=base64(src.subarray(pos,pos+size))
    pos+=size
  }
  if(pos!==src.length)throw Error('Invalid studio size')
  return new TextEncoder().encode(JSON.stringify(assets)).buffer
}
