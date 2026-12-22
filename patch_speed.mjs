import fs from 'fs';
let c = fs.readFileSync('src/components/ReaderView.tsx', 'utf-8');

c = c.replace("const [speechSpeed, setSpeechSpeed] = useState(1.0);", 
  "const [speechSpeed, setSpeechSpeed] = useState(1.0);\n  const speechSpeedRef = useRef(1.0);");
c = c.replace("const [speechVolume, setSpeechVolume] = useState(1.0);", 
  "const [speechVolume, setSpeechVolume] = useState(1.0);\n  const speechVolumeRef = useRef(1.0);");

c = c.replace("setSpeechSpeed(newSpeed);", "setSpeechSpeed(newSpeed);\n    speechSpeedRef.current = newSpeed;");
c = c.replace(/setSpeechSpeed\((.*?)\)/g, "setSpeechSpeed($1); speechSpeedRef.current = $1;");

c = c.replace("setSpeechVolume(newVolume);", "setSpeechVolume(newVolume);\n    speechVolumeRef.current = newVolume;");
c = c.replace(/setSpeechVolume\((.*?)\)/g, "setSpeechVolume($1); speechVolumeRef.current = $1;");

c = c.replace("speechSpeed,\n      speechVolume,", "speechSpeedRef.current,\n      speechVolumeRef.current,");

fs.writeFileSync('src/components/ReaderView.tsx', c);
