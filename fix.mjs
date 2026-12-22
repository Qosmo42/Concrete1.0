import fs from 'fs';
let c = fs.readFileSync('src/components/ReaderView.tsx', 'utf-8');

c = c.replace("    return (\n    <>\n      <PiperTTSPlayer ref={piperPlayerRef} />) => {\n", "    return () => {\n");
c = c.replace('return (\n    <div className="fixed inset-0 z-50 flex flex-col', 'return (\n    <>\n      <PiperTTSPlayer ref={piperPlayerRef} />\n    <div className="fixed inset-0 z-50 flex flex-col');

let parts = c.split('  );\n}');
if (parts.length > 1) {
  parts[parts.length - 2] = parts[parts.length - 2] + '    </>\n';
  c = parts.join('  );\n}');
}

fs.writeFileSync('src/components/ReaderView.tsx', c);
