// Regenerate assets/cities.json (city name → 9-digit BOSS code) from BOSS's public list.
//   node tools/update-cities.js [saved-city.json]
import fs from 'node:fs'

const src = process.argv[2]
  ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
  : await (await fetch('https://www.zhipin.com/wapi/zpCommon/data/city.json')).json()

const out = { 全国: '100010000' }
for (const province of src.zpData.cityList) {
  for (const city of province.subLevelModelList ?? []) {
    if (/^\d{9}$/.test(String(city.code))) out[city.name] = String(city.code)
  }
}
const file = new URL('../assets/cities.json', import.meta.url)
fs.writeFileSync(file, JSON.stringify(out, null, 0).replace(/,"/g, ',\n"') + '\n')
console.log(`${Object.keys(out).length} cities`)
