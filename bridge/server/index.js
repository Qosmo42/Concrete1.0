const lines = require('node:readline').createInterface({input:process.stdin})
async function main(){
 let version
 for await(const line of lines){
  if(!line.trim())continue
  const msg=JSON.parse(line)
  try {
   const headers={'Content-Type':'application/json','Accept':'application/json, text/event-stream'}
   if(version) headers['MCP-Protocol-Version']=version
   const response=await fetch('http://127.0.0.1:8000/mcp',{method:'POST',headers,body:line,redirect:'error',signal:AbortSignal.timeout(10000)})
   if(!response.ok)throw Error('HTTP '+response.status)
   if(response.status===202)continue
   const reply=await response.json()
   if(msg.method==='initialize')version=reply.result?.protocolVersion
   if(msg.method==='tools/call' && msg.params.name==='lookup_club_room') console.error(JSON.stringify({id:msg.id,name:msg.params.name,arguments:msg.params.arguments,result:reply.result}))
   console.log(JSON.stringify(reply))
  } catch(e) {
   if(msg.id!==undefined)console.log(JSON.stringify({jsonrpc:'2.0',id:msg.id,error:{code:-32603,message:e.message}}))
  }
 }
}
main()
