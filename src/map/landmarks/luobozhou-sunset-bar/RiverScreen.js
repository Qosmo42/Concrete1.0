// Original LED mural for the DJ booth. The double arch and the layered
// silhouettes of the karst hills stay legible even from the far balcony.
export function paintRiverScreen(c, w, h) {
  c.save();
  c.scale(w / 1024, h / 512);
  let seed = 593;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const sky = c.createLinearGradient(0, 0, 0, 512);
  for (const [stop, color] of [
    [0, '#100a36'],
    [0.27, '#5726b0'],
    [0.53, '#ff318c'],
    [0.68, '#fe9457'],
    [0.7, '#611796'],
    [1, '#080f40'],
  ])
    sky.addColorStop(stop, color);
  c.fillStyle = sky;
  c.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 118; i++) {
    c.fillStyle = rand() > 0.5 ? '#f8beff' : '#74eaff';
    c.fillRect(1024 * rand(), 252 * rand(), 1 + rand() * 3, 2);
  }
  c.save();
  const sun = c.createLinearGradient(0, 48, 0, 290);
  sun.addColorStop(0, '#fff4a1');
  sun.addColorStop(0.42, '#ff8962');
  sun.addColorStop(1, '#fd268b');
  c.fillStyle = sun;
  c.shadowColor = '#ff375e';
  c.shadowBlur = 60;
  c.beginPath();
  c.arc(512, 176, 129, 0, 2 * Math.PI);
  c.fill();
  c.clip();
  c.shadowBlur = 0;
  c.fillStyle = '#ce247a';
  for (let j = 0; j < 10; j++) c.fillRect(360, 143 + 17 * j, 310, 1 + j * 1.16);
  c.restore();
  for (let layer = 0; layer < 2; layer++) {
    c.fillStyle = layer ? '#291354' : '#80318b';
    for (let i = 0; i < 17; i++) {
      const x = 7 + 66 * i,
        y = 296 - Math.abs(i - 7.6) * 14 - rand() * 75 + layer * 83;
      const b = 46 + rand() * 68;
      c.beginPath();
      c.moveTo(x - b, 346);
      c.bezierCurveTo(x - b * 0.32, 320, x - b * 0.5, y, x, y);
      c.bezierCurveTo(x + b * 0.5, y + 7, x + b * 0.2, 322, x + b, 346);
      c.fill();
    }
  }
  for (let i = 0; i < 58; i++) {
    const x = i * 18,
      y = 343 - 26 - rand() * 53 - Math.abs(x - 512) * 0.21,
      w = 19 + rand() * 16;
    c.fillStyle = i % 3 ? '#111442' : '#151c58';
    c.fillRect(x, y, w, 354 - y);
    c.fillRect(x + 5, y - 6, w - 10, 6);
    c.fillStyle = i % 4 ? '#bc51ef' : '#37ccff';
    c.fillRect(x + 3, y + 2, w - 6, 3);
    for (let k = 0; k < 14; k++)
      if (y + k * 9 < 328 && rand() > 0.38) c.fillRect(x + 3, y + k * 9 + 9, w * 0.4 + 4, 3);
  }
  for (const x of [158, 830]) {
    const y = x < 200 ? 62 : 86;
    c.fillStyle = '#141341';
    c.fillRect(x, y, 54, 330 - y);
    c.fillRect(x + 7, y - 17, 40, 18);
    c.fillStyle = '#53dbff';
    c.fillRect(x + 10, y - 10, 4, 282 - y);
    c.fillRect(x + 46, y, 3, 290 - y);
    for (let j = y + 3; j < 332; j += 9) c.fillRect(x + 17, j, 23, 2.4);
  }
  c.save();
  c.shadowBlur = 12;
  c.shadowColor = '#ff1658';
  for (const x of [54, 512]) {
    c.strokeStyle = '#ff1d63';
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(x, 327);
    c.quadraticCurveTo(x + 229, 29, x + 458, 327);
    c.stroke();
    c.strokeStyle = '#ffadb1';
    c.lineWidth = 2.5;
    c.stroke();
    c.strokeStyle = '#ff69bd';
    for (let j = 1; j < 17; j++) {
      const u = j / 17;
      c.beginPath();
      c.moveTo(x + 458 * u, 326 - 596 * u * (1 - u));
      c.lineTo(x + 458 * u, 326);
      c.stroke();
    }
  }
  c.fillStyle = '#ff72c4';
  c.fillRect(0, 325, 1024, 9);
  c.fillStyle = '#34edff';
  c.fillRect(0, 337, 1024, 4);
  c.restore();
  for (let j = 0; j < 240; j++) {
    c.fillStyle = ['#fb6db6', '#514fed', '#ffa560', '#22cfff'][j % 4];
    c.fillRect(rand() * 1018, 352 + rand() * 150, rand() * 32 + 6, rand() * 2.5 + 0.6);
  }
  c.restore();
}

// A single fragment program replaces 22 moving boxes. The bridge is static
// ink while the river, light sweep and spectrum follow the show clock.
export const riverScreen = /* glsl */ `
  vec2 p=vMapUv;
  float t=uClub.y;
  float meter=floor(48.*p.x);
  float wave=sin(meter*.56+t*2.36)*.45+.5*sin(meter*.79-t*3.27);
  float volume=.08+(.054+.12*uClub.z)*(.8+.43*wave);
  float bar=(1.-smoothstep(volume-.007,volume+.007,p.y))*step(.14,fract(p.x*48.));
  float ripple=sin(88.*p.y+19.*p.x+2.6*t);
  float rays=pow(max(0.,.5+.5*cos(18.*p.x-t)),10.);
  vec3 art=diffuseColor.rgb;
  vec3 tone=mix(azure,rose,smoothstep(.14,.86,p.x));
  vec3 image=art*(1.+.32*rays+.32*uClub.z)
      +(.04+.09*rays)*iris+.24*tone*pow(abs(2.*p.x-1.),12.);
  image*=1.+.28*ripple*(1.-smoothstep(.17,.32,p.y));
  image+=bar*(tone+vec3(.13));
  float edge=max(abs(p.x*2.-1.),abs(p.y*2.-1.));
  outgoingLight=image*(.67+.33*uClub.x)*(1.-smoothstep(.961,1.,edge));
`;
