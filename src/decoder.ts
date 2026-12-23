import { LEAVES } from './merkle.ts'
import { type SignatureField, signingHref, signingLocation } from './signing.ts'
import { packetSlice } from './signingFlow.ts'
import { verificationHref, verificationLocation } from './VerificationNavigation.ts'
import type { Edit } from './walkthrough.ts'
import type { SigningPath } from './demoSignatures.ts'
import type { SignatureFormat } from './signatureFormat.ts'
import type { Shape } from './fxmss.ts'

export type DecoderRoute={
  page:'signing'|'verification', path:SigningPath, edit:Edit, exhausted:boolean, offset:number
}

export function decoderLocation(hash:string,shape:Shape='balanced'):DecoderRoute|undefined {
  const match=/^(#(?:signing|verification)(?:\/[^/]+)*)\/decode(?:\/(\d{1,4}))?$/.exec(hash)
  if(!match)return
  const offset=Number(match[2]??0)
  const verifying=verificationLocation(match[1],shape)
  if(verifying&&!verifying.view) return {
    page:'verification',path:verifying.path,edit:verifying.edit,exhausted:false,offset
  }
  const signing=signingLocation(match[1],shape)
  if(signing&&!signing.view) return {
    page:'signing',path:signing.counter===null||signing.counter===LEAVES?'stateless':'stateful',
    edit:'none',exhausted:signing.counter===LEAVES,offset
  }
}

export function decoderHome({path,page,edit,exhausted}:DecoderRoute,slot:number) {
  return page==='verification'?verificationHref({path,slot,edit}):
    signingHref(path==='stateful'?slot:exhausted?LEAVES:null)
}

export function decodeHref(home:string,offset=0) {
  return home+'/decode'+(offset?'/'+offset:'')
}

// Enter at the value already being inspected on the source diagram.
export function decodeSelection(fields:SignatureField[],focus:string,first:number,second:number) {
  const field=fields.find(f=>focus==='send-'+f.id||focus==='read-'+f.id)
  if(!field)return 0
  const n=field.id==='wots'||field.id==='fors'?first:field.id==='auth'||field.id==='hypertree'?second:0
  return packetSlice(field,n).start
}

// A byte picks exactly one field and one nested value. The first two
// WOTS+C bytes form one unsigned integer. Other proof values are 16 bytes.
export function locateByte(fields:SignatureField[],offset:number) {
  const field=fields.find(f=>offset>=f.start&&offset<f.end)
  if(!field||!Number.isInteger(offset))throw new RangeError('Outside the signature')
  const local=offset-field.start
  const word=field.id==='wots'?local<2?0:1+Math.floor((local-2)/16):Math.floor(local/16)
  return {field,word,...packetSlice(field,word)}
}
export type LocatedByte=ReturnType<typeof locateByte>

export function byteRange(start:number,end:number){
  return end===start+1?'Byte '+start:'Bytes '+start+'–'+(end-1)
}
export const hexByte=(value:number)=>value.toString(16).padStart(2,'0')

export type FormatTrial='truncate'|'indicator'|'index'
export function tryFormat(bytes:Uint8Array,format:SignatureFormat,trial:FormatTrial) {
  if(trial==='truncate')return bytes.slice(0,-1)
  const out=bytes.slice()
  if(trial==='indicator')out[0]=format.path==='stateful'?0xff:0xfc
  else {
    if(format.path!=='stateful'||format.depth>=format.indexBytes*8)
      throw new RangeError('Every encoded index fits')
    out.fill(0,17,17+format.indexBytes)
    out[17]=2**(format.depth%8)
  }
  return out
}
