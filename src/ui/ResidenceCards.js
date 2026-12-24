// 做客只用来访邀请和房屋快照已有的公开资料。访客证件、签发日和头像都不放在这里。
export function hostCard(visit) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 600;
  const c = canvas.getContext('2d');
  const ink = '#14181f',
    mint = '#00a382',
    cream = '#fff9e9',
    lime = '#ccf73a';
  const name = (visit.hostNick || '柳州好友').trim().slice(0, 24);
  const text = (label, x, y, size, fill = ink, weight = 900, width = 880) => {
    c.fillStyle = fill;
    c.font = weight + ' ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText(label, x, y, width);
  };
  const path = (color, ...points) => {
    c.fillStyle = color;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fill();
  };
  const disk = (x, y, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  c.fillStyle = cream;
  c.fillRect(0, 0, 960, 600);
  c.fillStyle = ink;
  c.fillRect(0, 0, 960, 100);
  text('欢迎来做客', 42, 68, 46, lime);
  text('柳江湾景公寓  /  1802', 555, 65, 31, cream, 850, 365);
  text('房主', 48, 187, 30, mint);
  text(name, 46, 278, 69, ink, 900, 495);
  if (visit.hostResidentNo) text('居民号  ' + visit.hostResidentNo, 48, 348, 30, '#415367', 750, 495);

  // 柳江弯、重山、桥和纸船
  disk(771, 249, 102, '#ffb45c');
  path(
    '#b0ebcf',
    [474, 392],
    [600, 308],
    [635, 176],
    [662, 152],
    [694, 194],
    [747, 316],
    [789, 301],
    [840, 205],
    [863, 192],
    [904, 293],
    [960, 221],
    [960, 477]
  );
  path(
    '#4ca497',
    [345, 471],
    [549, 349],
    [613, 341],
    [654, 295],
    [720, 345],
    [786, 313],
    [845, 349],
    [960, 311],
    [960, 482]
  );
  c.fillStyle = '#1b5360';
  c.fillRect(0, 464, 960, 140);
  path('#277581', [0, 501], [371, 514], [770, 478], [960, 482], [960, 549], [665, 557], [245, 540], [0, 569]);
  const line = (x, y, X, Y, width, color) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.stroke();
  };
  for (const x of [113, 324, 794]) {
    line(x, 302 + (x === 794 ? -74 : 80), x, 480, 13, ink);
    for (let j = 1; j <= 4; j++)
      for (const d of [-1, 1]) {
        line(x, (x === 794 ? 232 : 389) + 4 * (4 - j), x + d * j * (x === 794 ? 37 : 23), 434, 3, ink);
      }
  }
  line(0, 438, 960, 438, 16, ink);
  for (let k = 0; k < 13; k++) disk(k * 80, 428, 5, lime);
  for (let i = 0; i < 16; i++) {
    const x = i * 60,
      y = 489 + ((i * 41) % 96);
    line(x, y, x + 35, y, 5, i % 2 ? '#74c2aa' : '#fcd895');
  }
  path(cream, [381, 464], [474, 487], [563, 464], [526, 518], [417, 518]);
  path(lime, [398, 469], [466, 408], [537, 471], [474, 487]);
  path('#ff8c39', [474, 487], [563, 464], [526, 518], [474, 518]);
  canvas.setAttribute('aria-label', name + '的家 · 柳江湾景公寓 1802 室');
  return canvas;
}

// 同尺寸证件和名片共用一层弹窗，按宽、高两方向适配。canvas 本身仍可原尺寸导出。
export function cardDialog(guest) {
  const wrap = document.createElement('div');
  wrap.id = 'lz-idcard-modal';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-labelledby', 'lz-card-title');
  wrap.innerHTML = `
    <style>
      #lz-idcard-modal{
        position:fixed;inset:0;z-index:var(--lz-z-modal,60);display:grid;place-items:center;
        background:rgba(6,16,21,.68);backdrop-filter:blur(9px);color:#14181f;
        font:800 15px/1.3 var(--font-ui,"PingFang SC",sans-serif);padding:10px;overflow:auto;
      }
      #lz-idcard-modal>*{box-sizing:border-box}
      #lz-idcard-modal .ic-dialog{
        background:white;border:2px solid #14181f;border-radius:18px;
        padding:14px;display:grid;gap:14px;box-shadow:5px 5px 0 #14181f;
        width:min(660px,100%,max(252px,calc((100dvh - 125px) * 1.6)));
      }
      #lz-idcard-modal header,#lz-idcard-modal header div{display:flex;align-items:center;gap:10px}
      #lz-idcard-modal header{justify-content:space-between}
      #lz-idcard-modal header button{
        cursor:pointer;border-radius:11px;border:2px solid #14181f;box-shadow:2px 2px 0 #14181f;
        font:inherit;padding:8px 12px;background:#fff;color:inherit;white-space:nowrap;
      }
      #lz-idcard-modal [data-idc-dl]{background:#ccf73a}
      #lz-idcard-modal button:disabled{opacity:.68;box-shadow:none}
      #lz-idcard-modal [data-idc-slot]{
        aspect-ratio:1.6;overflow:hidden;background:#eef2f7;box-shadow:0 0 0 2px #14181f;border-radius:10px;
      }
      #lz-idcard-modal canvas{width:100%;height:auto;display:block}
      @media (max-height:450px),(max-width:510px){
        #lz-idcard-modal .ic-dialog{padding:10px;gap:10px;width:min(100%,max(252px,calc((100dvh - 78px) * 1.6)))}
        #lz-idcard-modal header{font-size:13px;gap:4px}
        #lz-idcard-modal header button{font-size:12px;padding:6px 9px}
      }
    </style>
    <div class="ic-dialog">
      <header>
        <b id="lz-card-title">${guest ? '房主名片' : '我的居民证'}</b>
        <div>
          ${guest ? '' : '<button type="button" data-idc-dl disabled>下载 PNG</button>'}
          <button type="button" data-idc-close title="关闭 (Esc)">关闭</button>
        </div>
      </header>
      <div data-idc-slot></div>
    </div>`;
  return wrap;
}
