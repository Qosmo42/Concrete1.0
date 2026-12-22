import fs from 'fs';
let c = fs.readFileSync('src/components/ReaderView.tsx', 'utf-8');

c = c.replace("const [storedVoices, setStoredVoices] = useState<string[]>([]);", 
  "const [storedVoices, setStoredVoices] = useState<string[]>([]);\n  const storedVoicesRef = useRef<string[]>([]);");

c = c.replace("setStoredVoices(stored);", "setStoredVoices(stored);\n          storedVoicesRef.current = stored;");

c = c.replace("!storedVoices.includes(currentVoiceURI)", "!storedVoicesRef.current.includes(currentVoiceURI)");

c = c.replace("setStoredVoices(prev => [...prev, currentVoiceURI]);", 
  "setStoredVoices(prev => [...prev, currentVoiceURI]);\n        storedVoicesRef.current.push(currentVoiceURI);");

fs.writeFileSync('src/components/ReaderView.tsx', c);
