import fs from 'fs';
let c = fs.readFileSync('src/components/ReaderView.tsx', 'utf-8');

c = c.replace('  return (\n    <div \n      className="fixed inset-0 z-50', '  return (\n    <>\n      <PiperTTSPlayer ref={piperPlayerRef} />\n    <div \n      className="fixed inset-0 z-50');

fs.writeFileSync('src/components/ReaderView.tsx', c);
