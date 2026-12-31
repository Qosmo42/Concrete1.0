// Inert archive reader for independent checks. Never execute a data script.
import fs from 'node:fs'
import zlib from 'node:zlib'
import assert from 'node:assert/strict'
const typed={i2:Int16Array,u2:Uint16Array,i4:Int32Array,u4:Uint32Array,u1:Uint8Array,f4:Float32Array}
const tray=process.env.PRESS_TRAY
if(tray)assert(/^[a-zA-Z0-9]+$/.test(tray))
export function take(key,folder=tray?'proof/orbit/testing/'+tray+'/takes':'proof/orbit/build/takes'){
  if(!/^[a-z0-9-]+$/.test(key))throw new Error(key)
  const code=fs.readFileSync(folder+'/'+key+'.js','utf8')
  const prefix='window.PressData("'+key+'","'
  assert(code.startsWith(prefix)&&code.endsWith('");\n'))
  const raw=zlib.gunzipSync(Buffer.from(code.slice(prefix.length,-4),'base64'))
  const length=raw.readUInt32LE(0)
  const {meta,tables}=JSON.parse(raw.toString('utf8',4,4+length))
  const result={key,meta,tables}
  for(const [name,field] of Object.entries(tables)){
    const data=new typed[field.dtype](raw.buffer,raw.byteOffset+((length+7)&~3)+field.offset,field.length)
    if(field.stride)for(let i=field.stride;i<data.length;i++)data[i]+=data[i-field.stride]
    result[name]=data
  }
  return result
}
