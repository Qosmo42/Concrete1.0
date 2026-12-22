import {test} from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {partsFor,lengthOf,dimensions} from '../public/clips/video-tools.js';
import {zipClips} from '../public/clips/zip.js';
import {readFile} from 'node:fs/promises';
import {checkPin} from '../server/auth.js';

test('Clips is independent of the older invitation system', async () => {
 const index=await readFile('public/clips/index.html','utf8');
 const app=await readFile('public/clips/app.js','utf8');
 assert.doesNotMatch(index+app,/api\/unlock|kc_browser|allowed\.has/);
 assert.match(index,/screenCanvas/);
 assert.deepEqual(dimensions('9:16',720),[720,1280]);
 const data=new Float32Array(500).fill(0.25);data.fill(0,50,150);
 assert.ok(Math.abs(lengthOf(partsFor(0,10,data,0.6,-38))-8.2)<0.0001);
 const zip=zipClips(); await zip.add(new Blob(['clip']),'item.mp4');
 const archive=zip.finish();assert.equal(archive.type,'application/zip');
 assert.equal(await archive.slice(0,2).text(),'PK');
});
test('QR generator encodes an Arabic string locally', async () => {
 const result=await QRCode.toDataURL('كيمو تكنولوجي',{width:512});
 assert.ok(result.startsWith('data:image/png;base64,'))
});
test('localhost settings alone cannot open production admin', async () => {
 assert.equal(await checkPin({LOCAL_PIN_VERIFY:'abc.xyz'},'something','kimotechnology.net'),false);
 assert.equal(await checkPin({},'something','kimotechnology.net'),false);
});

