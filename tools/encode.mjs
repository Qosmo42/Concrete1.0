import assert from 'node:assert/strict'
import {gzipSync,gunzipSync} from 'node:zlib'
import {decodePacket,tableInfo} from '../orbit/src/codecs.js'

// Web-only packing, before the outer gzip step. Keep each WebP bitstream
// intact. Predict red and blue from green, then difference the four planes.
export function encodeStudio(buf){
  const {shop,...textures}=JSON.parse(buf.toString('utf8'))
  const hdr=Buffer.from(shop,'base64')
  const size=hdr.toString('latin1',0,4096).match(/^-Y (\d+) \+X (\d+)\r?\n/m)
  if(!size)throw Error('Missing studio RGBE dimensions')
  const h=Number(size[1]),w=Number(size[2]),n=w*h
  if(w<8||w>32767||h<1||n>hdr.length*16)throw Error('Invalid RGBE dimensions')
  const header=hdr.subarray(0,size.index+size[0].length)
  const planes=Buffer.alloc(4*n)
  let pos=header.length
  for(let y=0;y<h;y++){
    if(hdr.readUInt16BE(pos)!==514||hdr.readUInt16BE(pos+2)!==w)throw Error('Invalid RGBE scanline')
    pos+=4
    for(let c=0;c<4;c++){
      let dst=c*n+y*w
      const end=dst+w
      while(dst<end){
        const code=hdr[pos++],len=code>128?code-128:code,bytes=code>128?1:len
        if(!len||dst+len>end||pos+bytes>hdr.length)throw Error('Invalid RGBE run')
        if(code>128)planes.fill(hdr[pos],dst,dst+len)
        else hdr.copy(planes,dst,pos,pos+len)
        dst+=len
        pos+=bytes
      }
    }
  }
  if(pos!==hdr.length)throw Error('Unexpected RGBE trailing data')
  for(let i=0;i<n;i++){
    planes[i]-=planes[n+i]
    planes[2*n+i]-=planes[n+i]
  }
  for(let i=planes.length-1;i>0;i--)planes[i]-=planes[i-1]
  const images=Object.entries(textures).map(([key,value])=>[key,Buffer.from(value,'base64')])
  const index=Buffer.from(JSON.stringify([w,h,header.length,images.map(([key,b])=>[key,b.length])]))
  const length=Buffer.alloc(4)
  length.writeUInt32LE(index.length)
  return Buffer.concat([length,index,header,planes,...images.map(([,b])=>b)])
}

function encodePacket(raw,codec){
  if(codec==='studio')return encodeStudio(raw)
  const buf=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)
  const {base,tables}=tableInfo(buf)
  if(codec==='mask'){
    const {offset,length}=tables.blocked
    const pos=base+offset
    assert.equal(pos+length,raw.length)
    const out=Buffer.alloc(raw.length+Math.ceil(length/8))
    raw.copy(out,0,0,pos)
    let cursor=pos+Math.ceil(length/8)
    for(let j=0;j<length;j++)if(raw[pos+j]){
      out[pos+(j>>3)]|=1<<(j&7)
      out[cursor++]=raw[pos+j]
    }
    return out.subarray(0,cursor)
  }
  const mesh=codec==='shell'
  const start=mesh?base+tables.shell.offset:base
  const p=new Int16Array(buf,start),n=p.length,out=Buffer.alloc(raw.length)
  raw.copy(out,0,0,start)
  if(mesh){
    const {stride,length}=tables.shell
    assert.equal(n,length)
    assert.equal(n%4,0)
    for(let j=n-1;j>=stride;j--)p[j]-=p[j-stride]
    for(let j=n-1;j>=4;j--)if(j%stride>=4)p[j]-=p[j-4]
  }else{
    for(let j=n-1;j>0;j--)p[j]-=2*p[j-1]-(j>=2?p[j-2]:0)
  }
  for(let j=0;j<n;j++){
    const i=mesh?(j%4)*(n/4)+(j>>2):j
    const z=(p[j]<<1)^(p[j]>>15)
    out[start+i]=z
    out[start+n+i]=z>>8
  }
  return out
}

export function losslessPacket(raw,codec){
  const bytes=gzipSync(encodePacket(raw,codec),{level:7})
  const check=gunzipSync(bytes)
  const result=decodePacket(check.buffer.slice(check.byteOffset,check.byteOffset+check.length),codec)
  assert(Buffer.from(result).equals(raw),codec+' failed byte-for-byte check')
  return bytes
}
