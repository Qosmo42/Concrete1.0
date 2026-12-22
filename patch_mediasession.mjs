import fs from 'fs';
let c = fs.readFileSync('src/components/ReaderView.tsx', 'utf-8');

c = c.replace("cancelActiveSpeech();", "cancelActiveSpeech();\n    if ('mediaSession' in navigator) {\n      navigator.mediaSession.setActionHandler('play', handlePlaySpeech);\n      navigator.mediaSession.setActionHandler('pause', handlePlaySpeech);\n    }");

fs.writeFileSync('src/components/ReaderView.tsx', c);
