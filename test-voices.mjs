import * as tts from '@mintplex-labs/piper-tts-web';
async function test() {
  const voices = await tts.voices();
  console.log("Is array?", Array.isArray(voices));
  if (Array.isArray(voices)) {
    console.log(voices.filter(v => JSON.stringify(v).includes('pt')));
  } else {
    console.log(voices['0']);
  }
}
test();
