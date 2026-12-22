import * as tts from '@mintplex-labs/piper-tts-web';
async function test() {
  console.log("predicting...");
  try {
    const wav = await tts.predict({
      text: "Teste de voz do piper.",
      voiceId: 'pt_BR-faber-medium',
    });
    console.log("Wav type:", wav.constructor.name);
    console.log("Wav size:", wav.size || wav.length || wav.byteLength);
  } catch (e) {
    console.error("Error:", e);
  }
}
test();
