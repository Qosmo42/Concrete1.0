// The worker sees only file bytes, no path, table annotations, or output history.
import {createInterface} from 'node:readline';
const {analyze} = await import(({mixed:'./mixed.mjs',audit:'./support-audit.mjs'})[process.argv[2]] ?? './estimate.mjs');
const lines = createInterface({input: process.stdin, crlfDelay: Infinity});
for await (const line of lines) {
  try {
    const text = Buffer.from(line, 'base64').toString('utf8');
    const result = await analyze(text);
    process.stdout.write(JSON.stringify(result)+'\n');
  } catch (error) {
    process.stdout.write(JSON.stringify({status: error.code==='SCOPE'?'Invalid':'Failed',
      error: String(error.message).slice(0,160)})+'\n');
  }
}
