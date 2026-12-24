import { streetParts, streetFrame, signs, streetAtlas } from '../../urban/StreetKit.js';
import { streetCameraBox } from '../../urban/StreetCamera.js';
import { createLightPools } from '../../urban/StreetLight.js';
import { PORT_STOP, LD_STOP } from './LiudongPlan.js';

export function shuttleStop(parent, lib, atPort) {
  const { x, y, z, yaw } = atPort ? PORT_STOP : LD_STOP;
  const angle = yaw ?? 1.047;
  const p = streetFrame(x, y, z, angle);
  const solid = streetParts(),
    light = streetParts(),
    post = signs(672, 512);
  const dest = atPort ? '柳东新区' : '风情港';
  const start = atPort ? '风情港' : '柳东新区';
  for (const s of [-1, 1]) {
    p.box(solid(0x20333a), s * 1.08, 1.593, 0, 0.105, 3.63, 0.142);
    p.box(solid(0x415257), s * 1.08, 0.119, 0, 0.239, 0.34, 0.312);
  }
  p.box(solid(0x133037), 0, 1.941, 0, 2.417, 1.921, 0.161);
  p.box(solid(0x268073), 0, 3.113, 0, 2.83, 0.209, 0.721);
  p.box(solid(0x24303e), 0, 3.056, 0, 3.194, 0.128, 0.82);
  streetCameraBox(lib, x, y, z, angle, 2.451, 3.21, 0.34);
  p.box(light(0xcaff58), 0, 3.002, 0, 3.084, 0.089, 0.846);
  p.box(light(0x8ffff1), 0, 0.983, 0, 2.377, 0.043, 0.187);
  for (const s of [1, -1]) {
    const frame = streetFrame(x, y, z, angle + (s > 0 ? 0 : Math.PI));
    post.face(frame.face(0, 1.969, 0.089, 2.304, 1.756));
  }
  const tex = streetAtlas(672, 512, (g) => {
    g.fillStyle = '#122a39';
    g.fillRect(0, 0, 672, 512);
    g.fillStyle = '#bbeb4a';
    g.fillRect(0, 0, 672, 102);
    g.fillStyle = '#16363d';
    g.font = '900 61px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('柳 东 游 览 专 线', 336, 54);
    g.fillStyle = '#e6fffc';
    g.font = 'bold 47px sans-serif';
    g.fillText(start + '  出发', 336, 161);
    g.fillStyle = '#faffff';
    g.font = '900 101px sans-serif';
    g.fillText('去 ' + dest, 336, 253, 651);
    g.font = 'bold 37px sans-serif';
    g.fillStyle = '#73e7dc';
    g.fillText(atPort ? '会展中心  /  声光广场  /  图书馆' : '上层广场  /  江边步道  /  云轨', 336, 355);
    g.fillStyle = '#e1f4d3';
    g.fillRect(0, 410, 672, 102);
    g.fillStyle = '#143744';
    g.font = 'bold 39px sans-serif';
    g.fillText('免费往返    靠近站牌乘车', 336, 463);
  });
  solid.finish(parent, 'LiudongStation', lib, { day: 0.11, fill: 0.29 }, { obstacle: true, thin: true, shadow: true });
  post.finish(parent, 'LiudongRoute', lib, tex, { day: 0.55, fill: 1.16, tint: 0xffffff });
  light.finish(parent, 'LiudongStationEdge', lib, { fill: 1.51, tint: 0xe0fff8 });
  const pools = createLightPools(lib);
  pools.pool(p(0, 0.046, 0.44), 3.2, 2.7, 0x87ffdd, 0.54, angle);
  pools.finish(parent, 'LiudongStopLight');
}

export function addDepartureStop({ zone, lib }) {
  const group = zone('PortExcursion', PORT_STOP.x, PORT_STOP.z, 182, 105);
  shuttleStop(group, lib, true);
}
