import { paintedMap } from '../../urban/PromenadeMaterials.js';

const IVORY = '#fff0c8';
const SERIF = '"STKaiti","Kaiti SC","Songti SC","Noto Serif CJK SC","PingFang SC",serif';

// 两辆车共用一张手绘灯箱图集，正面招牌、侧面小牌、木柜上的图案和菜单各占一个区域。
// 不显示价格、交互提示、商家信息或收款标记。
function paintCart(ctx, sweet) {
  const ink = sweet ? '#165953' : '#852e29';
  const main = sweet ? '#297b70' : '#bc4435';
  const label = (message, x, y, size, color, width) => {
    ctx.font = `bold ${size}px ${SERIF}`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(message, x, y, width);
  };
  function seal(x, y, r, mark) {
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = IVORY;
    ctx.beginPath();
    ctx.arc(x, y, r - 7, 0, Math.PI * 2);
    ctx.stroke();
    label(mark, x, y + 2, r * 1.27, IVORY, r * 1.6);
  }
  ctx.fillStyle = IVORY;
  ctx.fillRect(0, 0, 1024, 512);
  ctx.lineWidth = 5;
  ctx.strokeStyle = ink;
  ctx.strokeRect(11, 11, 1002, 206);
  ctx.strokeRect(21, 21, 982, 186);
  label(sweet ? '手 作 糖 水' : '柳州螺蛳粉', 512, 115, 150, ink, 696);
  seal(90, 115, 52, sweet ? '冰' : '鲜');
  seal(934, 115, 52, sweet ? '甜' : '辣');

  ctx.fillStyle = ink;
  ctx.fillRect(0, 228, 1024, 284);
  // 侧招，小票夹下的点心笺
  ctx.strokeStyle = '#f3bd74';
  ctx.strokeRect(11, 242, 254, 259);
  label(sweet ? '糖' : '嗦', 138, 369, 200, IVORY, 226);
  ctx.fillStyle = '#ffe3a7';
  ctx.fillRect(276, 228, 294, 284);
  const names = sweet ? ['木薯羹', '绿豆沙', '冰豆花'] : ['原汤粉', '炸腐竹', '卤鸭脚'];
  for (let j = 0; j < 3; j++) {
    const y = 283 + j * 85;
    label(names[j], 425, y, 61, ink, 254);
    if (j < 2) {
      ctx.fillStyle = main;
      ctx.fillRect(318, y + 40, 210, 3);
    }
  }
  // 柳江水纹与碗沿。碗里分别是青柑和热汤。
  ctx.save();
  ctx.translate(794, 357);
  ctx.strokeStyle = '#e7b463';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-210, 80 + i * 14);
    ctx.bezierCurveTo(-52, 15 + i * 14, 62, 148 + i * 14, 207, 63 + i * 14);
    ctx.stroke();
  }
  ctx.fillStyle = IVORY;
  ctx.beginPath();
  ctx.ellipse(0, -10, 97, 72, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillRect(-46, 48, 92, 13);
  ctx.lineWidth = 8;
  ctx.strokeStyle = IVORY;
  ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    if (sweet) {
      ctx.fillStyle = ['#fd9153','#a3c354','#ffd469'][i + 1];
      ctx.arc(i * 42, -44 + i * i * 11, 29, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(i * 39, -34);
      ctx.bezierCurveTo(i * 39 + 37, -65, i * 39 - 33, -71, i * 39 + 6, -108);
    }
    ctx.stroke();
  }
  ctx.restore();
}

let atlas;
export function getCartAtlas() {
  if (!atlas) atlas = paintedMap(1024, 1024, (ctx) => {
    for (const sweet of [false, true]) {
      // 保持图案的宽高比例，每一行源图 1024 × 512。
      ctx.save();
      paintCart(ctx, sweet);
      ctx.restore();
      ctx.translate(0, 512);
    }
  }, 'Fengqing_CartLettering');
  return atlas;
}
