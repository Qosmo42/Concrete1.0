import * as THREE from 'three';
import { mergeWithVertexColors } from '../../player/ProceduralAssetUtils.js';
import {
  createScaledCanvas2D,
  optimizeStaticCanvasTexture,
} from '../MapTextureUtils.js';
import { mountRealisticTreeGroves } from '../urban/RealisticFoliageHelper.js';
import { createRoadUpgradeClearanceGuard } from './RoadUpgradeClearance.js';

/**
 * 城中核心轴（Option A）地面道路与街景实景精修模块（CoreAxisRoadUpgrade.js）
 *
 * 覆盖范围：X ∈ [-950, 450], Z ∈ [-1150, -150]
 * 对标 VR 航拍实景（步步高/地王/人民广场/柳州博物馆/广场路/解放北路/友谊路 r#215/弯塘路/三中路南段/滨江东路/文昌桥西引道）：
 * 1. 补全 步步高-人民广场跨广场路天桥下方缺失的 50m 连续路面（零撞桥墩、零断路）；
 * 2. 校准单向双幅/四幅大道车道数与路宽，彻底消除单向分幅上的错误双黄线与冗余中间人行道残条；
 * 3. 修复文昌桥西引道 `r#1269` 平行辅道误触发陡坡跳台与路中残碎水泥岛，还原平顺 155m 渐落 6 车道桥头；
 * 4. 零动态光源 + `mergeWithVertexColors` 低 Draw Call 合批构建：
 *    - 广场路西段 4m 宽花岗岩镶边椰枣棕榈/香樟绿化中分带；
 *    - 广场路东段北侧地王辅道混凝土分隔花墙 + 南侧绿化分车花坛 + 中央白蓝市政金属护栏 + 二次过街安全岛；
 *    - 友谊路（r#215）/ 解放北路北段 / 弯塘路 / 文昌桥西延线白蓝中央金属护栏；
 *    - 文昌桥西引道两侧白色混凝土机非隔离墩 + 五一路低矮修剪绿篱中分带；
 *    - 广场路×解放北路多向渠化路口（白斜线导流区、待行区虚线框、转角红叶绿篱花岛、白色人行护栏、多向箭头）；
 *    - 6 座真实柳州目的地交通蓝龙门悬臂指路牌（广场路/解放北路/文昌大桥/人民广场/柳州博物馆/三中路/五一路/河东）。
 * 5. 严格遵守 Collision Contract：
 *    - 所有实心竖向设施标 `obstacle = true, extraObstacle = true`（薄护栏/细柱加 `isThinBarrier = true`）并挂入 `extraObstacleMeshes`；
 *    - 宽花坛顶面与二次过街安全岛以 `RaisedSidewalks3D_CoreAxis*` 命名并标 `walkable = true, obstacle = false`，由 WorldCollision 自动注册为可行走面，杜绝空壳卡陷；
 *    - 地面标线、树冠叶簇、高空龙门桁架与牌面（净空 >= 6.0m）标 `obstacle = false`。
 */

export const CORE_AXIS_BOUNDS = Object.freeze({
  minX: -950,
  maxX: 450,
  minZ: -1150,
  maxZ: -150,
});

export function isInCoreAxisBounds(x, z, pad = 0) {
  return (
    x >= CORE_AXIS_BOUNDS.minX - pad &&
    x <= CORE_AXIS_BOUNDS.maxX + pad &&
    z >= CORE_AXIS_BOUNDS.minZ - pad &&
    z <= CORE_AXIS_BOUNDS.maxZ + pad
  );
}

// 步步高-人民广场跨广场路天桥正下方净空区（严禁栽树/立龙门，仅保留贴合既有 3 根 V 型中墩的低石座）
function isUnderBubugaoSkybridge(x, z, pad = 0) {
  return x >= -574 - pad && x <= -531 + pad && z >= -760 - pad && z <= -708 + pad;
}

/* ============================================================================
 * 1. 补全广场路天桥下方缺失的 50m 连续路面（挂载于原 rawRoads 末尾，零扰动既有 road.id）
 * ============================================================================ */

export function getCoreAxisSyntheticRoads() {
  return [
    {
      name: '广场路',
      kind: 'primary',
      width: 13.4,
      bridge: false,
      tunnel: false,
      layer: 0,
      isSyntheticCoreAxis: true,
      syntheticTag: 'guangchang_skybridge_wb',
      path: [
        [-584.5, -745.0],
        [-564.0, -743.4],
        [-544.0, -742.1],
        [-528.5, -741.2],
      ],
    },
    {
      name: '广场路',
      kind: 'primary',
      width: 12.2,
      bridge: false,
      tunnel: false,
      layer: 0,
      isSyntheticCoreAxis: true,
      syntheticTag: 'guangchang_skybridge_eb',
      path: [
        [-580.0, -718.8],
        [-560.0, -720.6],
        [-542.0, -721.8],
        [-528.5, -722.6],
      ],
    },
  ];
}

/* ============================================================================
 * 2. Option A 逐路实景断面与标线校准（宽幅/单向分幅/多车道虚线/非机动车道边线/抑制内侧碎人行道）
 * ============================================================================ */

function computePathBBox(path) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < path.length; i++) {
    const x = path[i][0];
    const z = path[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    cx: (minX + maxX) * 0.5,
    cz: (minZ + maxZ) * 0.5,
  };
}

/**
 * 为 Option A 城中核心轴道路提供精准断面与标线配置；核心轴以外路段一律返回 null（零副作用）。
 */
export function getCoreAxisRoadProfile(road) {
  if (!road || !road.path || road.path.length < 2) return null;
  if (road.kind === 'footway' || road.bridge || road.tunnel) return null;

  const bb = computePathBBox(road.path);
  if (
    bb.maxX < CORE_AXIS_BOUNDS.minX ||
    bb.minX > CORE_AXIS_BOUNDS.maxX ||
    bb.maxZ < CORE_AXIS_BOUNDS.minZ ||
    bb.minZ > CORE_AXIS_BOUNDS.maxZ
  ) {
    return null;
  }

  const name = (road.name || '').trim();
  const p0 = road.path[0];
  const p1 = road.path[road.path.length - 1];
  const dx = p1[0] - p0[0];
  const dz = p1[1] - p0[1];

  // --- A. 广场路天桥下补全段 ---
  if (road.syntheticTag === 'guangchang_skybridge_wb') {
    return {
      width: 13.4,
      oneWay: true,
      lanes: 3,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1, 1],
      suppressDefaultCenterGuardrail: true,
      outerBikeLineSide: 1,
    };
  }
  if (road.syntheticTag === 'guangchang_skybridge_eb') {
    return {
      width: 12.2,
      oneWay: true,
      lanes: 3,
      forceEdgeLines: true,
      suppressSidewalkSides: [-1, 1],
      suppressDefaultCenterGuardrail: true,
      outerBikeLineSide: 1,
    };
  }

  // --- B. 广场路（X ∈ [-940, -285], Z ∈ [-752, -660]） ---
  if (name === '广场路') {
    // 1) 西段北幅 WB（步步高正门前 r#1686 / r#616 / r#1848 / r#1513）
    if (bb.cx >= -770 && bb.cx <= -575 && bb.cz <= -735) {
      return {
        width: 15.2,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        // dx < 0 (东->西) 时法向 (-dz, dx) 朝南 (+Z) 为 +1，抑南侧内缘人行道（留给绿化中分带）
        suppressSidewalkSides: dx < 0 ? [1] : [-1],
        suppressDefaultCenterGuardrail: true,
        outerBikeLineSide: dx < 0 ? -1 : 1,
        outerBikeColor: 'white',
      };
    }
    // 2) 西段南幅 EB（人民广场北缘 r#1515 / r#62）
    if (bb.cx >= -770 && bb.cx <= -570 && bb.cz >= -728 && bb.cz <= -710) {
      return {
        width: 13.4,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        // dx > 0 (西->东) 时法向 (-dz, dx) 朝南 (+Z) 为 +1，北侧内缘为 -1
        suppressSidewalkSides: dx > 0 ? [-1] : [1],
        suppressDefaultCenterGuardrail: true,
        outerBikeLineSide: dx > 0 ? 1 : -1,
        outerBikeColor: 'white',
      };
    }
    // 3) 东段北辅道（地王/凯悦前辅道 r#64，Z≈-746..-741）
    if (bb.cx >= -535 && bb.cx <= -364 && bb.cz <= -741.5) {
      return {
        width: 7.4,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        // 抑制南侧内人行道，由 3D 混凝土分隔花墙衔接
        suppressSidewalkSides: dx < 0 ? [1] : [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 4) 东段北主幅 WB（r#618，Z≈-741..-735）
    if (bb.cx >= -535 && bb.cx <= -364 && bb.cz > -741.5 && bb.cz <= -733) {
      return {
        width: 8.6,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 5) 东段南主幅 EB（r#476，Z≈-728..-723）
    if (bb.cx >= -535 && bb.cx <= -362 && bb.cz > -733 && bb.cz <= -722) {
      return {
        width: 8.6,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1, 1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 6) 东段南外侧非机动/辅道 EB（r#604 / r#611，Z≈-722..-715）
    if (bb.cx >= -535 && bb.cx <= -362 && bb.cz > -722 && bb.cz <= -712) {
      return {
        width: 7.2,
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        // 抑制北侧内缘（杜绝 before-02 路中裸白人行道条！），外侧保留宽人行道
        suppressSidewalkSides: dx > 0 ? [-1] : [1],
        suppressDefaultCenterGuardrail: true,
        outerBikeLineSide: dx > 0 ? 1 : -1,
        outerBikeColor: 'yellow',
      };
    }
    // 7) 东段近解放北路展宽段（r#190 / r#612 / r#1867，X∈[-370,-288]）
    if (bb.cx >= -370 && bb.cx <= -285 && bb.cz >= -748 && bb.cz <= -720) {
      const isNorth = bb.cz <= -736;
      return {
        width: 11.2,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        suppressSidewalkSides: isNorth ? (dx < 0 ? [1] : [-1]) : (dx > 0 ? [-1] : [1]),
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 8) 广场路西延出八一路口段（r#188 / r#200 / r#475 / r#1511 / r#1929）
    if (bb.cx < -765 && bb.cz >= -752 && bb.cz <= -710) {
      return {
        width: Math.max(8.2, Math.min(10.5, road.width || 8.5)),
        oneWay: true,
        lanes: 2,
        forceEdgeLines: true,
        suppressDefaultCenterGuardrail: true,
      };
    }
  }

  // --- C. 广场路东延 / 友谊路（关键无名主干道 r#215: (-289.6,-740.9)->(-109.9,-858.5)） ---
  if (
    !name &&
    road.kind === 'secondary' &&
    bb.minX >= -300 &&
    bb.maxX <= -100 &&
    bb.minZ >= -868 &&
    bb.maxZ <= -732 &&
    Math.hypot(dx, dz) > 120
  ) {
    return {
      width: 21.0, // VR 实景双向 8 车道（4 NE + 4 SW）+ 细白蓝金属中分护栏
      oneWay: false,
      lanesPerDir: 4,
      forceEdgeLines: true,
      suppressDoubleYellow: false,
      suppressDefaultCenterGuardrail: true,
      outerBikeLineSide: -1, // 西侧路缘黄色非机动车道分界线
      outerBikeColor: 'yellow',
    };
  }

  // --- D. 解放北路（X∈[-355,-220], Z∈[-905,-330]） ---
  if (name === '解放北路') {
    // 北段双幅单向（r#1209, r#1540, r#1542, r#483, r#1849: Z <= -738）
    if (bb.cz <= -738) {
      const isEastRibbon = bb.cx > -265 || (dx > 0 && dz < -10);
      return {
        width: 10.6,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        suppressSidewalkSides: isEastRibbon ? [-1] : [1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    // 南段（柳州博物馆门前 r#1850 / r#80 / r#2018 / r#1868: Z > -738）
    return {
      width: 15.6, // 4 机动车道 + 两侧非机动车道，突破 secondary 14m 上限
      oneWay: false,
      lanesPerDir: 2,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: true,
      outerBikeLineBoth: true,
      outerBikeColor: 'white',
    };
  }

  // --- E. 文昌桥西引道组（r#613, r#1873, r#2096, r#216, r#1541, r#1539, r#1269） ---
  if (name === '文昌桥' && !road.bridge) {
    // r#613 ([14.1,-868.5]->[123.8,-879.8]) & r#2096 ([-109.9,-858.5]->[14.1,-868.5]): 南幅单向东行 3 车道
    // 仅抑制北侧内缘（side=-1），完整保留南侧抬高人行道（side=+1），杜绝行人陷入地形底板！
    if (bb.cz >= -884 && bb.minX >= -120 && bb.maxX <= 135 && dx > 20) {
      return {
        width: 10.6,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }
    // r#1873 ([122.8,-892.2]->[93.6,-889]): 北幅单向西行 3 车道（仅抑制南侧内缘 side=-1）
    if (bb.minX >= 85 && bb.maxX <= 130 && bb.cz <= -886) {
      return {
        width: 10.6,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        suppressSidewalkSides: [-1],
        suppressDefaultCenterGuardrail: true,
      };
    }
  }

  // 无名主干道 r#216 ([93.6,-889]->[-226.3,-893.2], w=23.6) & r#1541 & r#1539
  if (!name && road.kind === 'primary' && bb.minZ >= -905 && bb.maxZ <= -852) {
    // r#216: 文昌桥西北幅单向西行 3 车道（仅抑制南侧内缘 side=-1，完整保留北侧抬高人行道 side=+1）
    if (bb.minX >= -240 && bb.maxX <= 105 && (road.width || 0) >= 18) {
      if (Math.hypot(dx, dz) > 80) {
        return {
          width: 11.8,
          oneWay: true,
          lanes: 3,
          forceEdgeLines: true,
          suppressSidewalkSides: [-1],
          suppressDefaultCenterGuardrail: true,
        };
      }
      // r#1541 短衔接段
      return {
        width: 16.0,
        oneWay: false,
        lanesPerDir: 2,
        forceEdgeLines: true,
        suppressDefaultCenterGuardrail: true,
      };
    }
    // r#1539 ([-229.2,-876.6]->[-109.9,-858.5]): 北幅单向东行 2-3 车道
    if (bb.minX >= -236 && bb.maxX <= -102 && bb.cz >= -880 && bb.cz <= -856) {
      return {
        width: 9.8,
        oneWay: true,
        lanes: 3,
        forceEdgeLines: true,
        suppressSidewalkSides: [1],
        suppressDefaultCenterGuardrail: true,
      };
    }
  }

  // 文昌桥西桥下掉头/辅道环 r#1269 ([96,-877.4]...[93.6,-889])：彻底抑制全部内侧碎人行道（根治 before-04 路中悬浮水泥碎块！）
  if (
    !name &&
    road.kind === 'secondary' &&
    bb.minX >= 88 &&
    bb.maxX <= 306 &&
    bb.minZ >= -922 &&
    bb.maxZ <= -868
  ) {
    return {
      width: 6.4,
      oneWay: true,
      lanes: 1,
      forceEdgeLines: false,
      suppressSidewalkSides: [-1, 1],
      suppressDefaultCenterGuardrail: true,
      isWenchangWestLoop: true,
    };
  }

  // --- F. 弯塘路（双幅单向 r#189 / r#2109） ---
  if (name === '弯塘路' && bb.minZ >= -880 && bb.maxZ <= -100) {
    return {
      width: 7.4,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      // 抑制紧贴的中间人行道缝隙，由中分白蓝护栏收口
      suppressSidewalkSides: dz > 0 ? [-1] : [1],
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- G. 五一路（人民广场南侧，VR 实景 6 车道 + 低矮绿篱中分带） ---
  if (name === '五一路' && bb.minX >= -760 && bb.maxX <= -335 && bb.minZ >= -440 && bb.maxZ <= -315) {
    return {
      width: 18.4,
      oneWay: false,
      lanesPerDir: 3,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: true,
    };
  }

  // --- H. 三中路南段 / 滨江东路文昌桥西段 / 八一路 ---
  if (name === '三中路' && bb.maxZ >= -1150) {
    return {
      width: bb.minZ < -1200 ? 9.2 : 10.4,
      oneWay: true,
      lanes: 2,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: true,
    };
  }
  if (name === '滨江东路') {
    return {
      width: 11.4,
      oneWay: false,
      lanesPerDir: 2,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: false,
    };
  }
  if (name === '八一路' && bb.minZ >= -1150 && bb.maxZ <= -300) {
    return {
      width: Math.max(11.4, Math.min(15.2, (road.width || 11.0) + 1.4)),
      oneWay: (road.width || 11) < 11.5 && bb.cz > -750 && bb.cz < -430,
      lanes: 3,
      lanesPerDir: 2,
      forceEdgeLines: true,
      suppressDefaultCenterGuardrail: true,
    };
  }

  return null;
}

/**
 * 识别文昌桥西引道两侧的平行地面辅道与外侧支路接点（X∈[95, 286], Z∈[-925, -862]）：
 * 仅 X≈295..300 的南北向桥下掉头弯（r#1269 东弧）与 X≈348 的滨江东路真正下穿文昌桥主跨；
 * 西侧 X < 286 处的平行辅道（r#1269 侧翼）与外侧小支路（r#1270/r#1271）均位于桥外侧，
 * 排除它们可让文昌桥西引道沿完整 ~165m 顺滑 3.7% 纵坡渐落至 X=123，彻底消灭 before-04 陡坡跳台！
 */
export function isWenchangWestParallelSlipSegment(seg, bDirX, bDirZ, x, z) {
  if (!seg) return false;
  if (x >= 95 && x <= 286 && z >= -925 && z <= -862) {
    return true;
  }
  return false;
}

/**
 * 抑制文昌桥西引道合流段（X∈[55, 138], Z∈[-905, -862]）上因 r#1269/r#1873 端点触发的半幅畸形斑马线。
 */
export function shouldSuppressCoreAxisCrosswalk(x, z) {
  if (x >= 55 && x <= 138 && z >= -905 && z <= -862) return true;
  if (x >= -578 && x <= -528 && z >= -758 && z <= -710) return true; // 天桥正下方无表面斑马线
  // 抑制广场路东段分合流点（r#476+r#611 合并至 r#612 @ X=-365.8；r#190+r#1849 衔接 @ X=-329.3）触发的虚假中段斑马线，保留真正解放北路口斑马线（-322 / -315）
  if (x >= -374 && x <= -335 && z >= -732 && z <= -717) return true;
  if (x >= -362 && x <= -324 && z >= -748 && z <= -734) return true;
  return false;
}

/**
 * 文昌桥西引道平顺落坡长度（165m 柔和 ~3.7% 纵坡，从 X≈288 平滑落地至 X≈123，彻底消灭 before-04 陡墙）。
 */
export function getCoreAxisBridgeRampSpan(shorePt) {
  if (
    shorePt &&
    shorePt[0] >= 300 &&
    shorePt[0] <= 395 &&
    shorePt[1] >= -930 &&
    shorePt[1] <= -880
  ) {
    return 165;
  }
  return 85;
}

/* ============================================================================
 * 3. Option A 道路逐段多车道标线 & 非机动车道边线（直接写入 markingWhite/Yellow，+0 Draw Call）
 * ============================================================================ */

function pushUpQuadLocal(positions, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (ny >= 0) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    positions.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    positions.push(ax, ay, az, dx, dy, dz, cx, cy, cz);
  }
}

function pushUpTriLocal(positions, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (ny >= 0) {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  } else {
    positions.push(ax, ay, az, cx, cy, cz, bx, by, bz);
  }
}

function pushStripLocal(positions, a, b, rx0, rz0, rx1, rz1, ya, yb, centerOffset, stripWidth) {
  const hw = stripWidth * 0.5;
  const o0 = centerOffset - hw;
  const o1 = centerOffset + hw;
  pushUpQuadLocal(
    positions,
    a[0] + rx0 * o0, ya, a[1] + rz0 * o0,
    a[0] + rx0 * o1, ya, a[1] + rz0 * o1,
    b[0] + rx1 * o1, yb, b[1] + rz1 * o1,
    b[0] + rx1 * o0, yb, b[1] + rz1 * o0
  );
}

function pushOrientedRectLocal(positions, cx, y, cz, ux, uz, lenU, rx, rz, lenR) {
  const hu = lenU * 0.5;
  const hr = lenR * 0.5;
  pushUpQuadLocal(
    positions,
    cx - ux * hu - rx * hr, y, cz - uz * hu - rz * hr,
    cx - ux * hu + rx * hr, y, cz - uz * hu + rz * hr,
    cx + ux * hu + rx * hr, y, cz + uz * hu + rz * hr,
    cx + ux * hu - rx * hr, y, cz + uz * hu - rz * hr
  );
}

/**
 * 供 `RoadNetworkLayer.js` `extrudeTrimmedVehicleRoad` 调用：为校准后的 Option A 道路绘制
 * 真实多车道虚线（单向 2-3 车道 / 双向 4-8 车道）、边线与非机动车道分界线。
 * 返回 true 表示本段标线已完全接管（跳过通用双黄线逻辑）。
 */
export function emitCoreAxisSegmentMarkings({
  road,
  profile,
  a,
  b,
  rx0,
  rz0,
  rx1,
  rz1,
  ya,
  yb,
  halfW,
  distAccum,
  markLift,
  emittedSide,
  footprint,
  markingCtx = null,
  segIdx,
  buckets,
}) {
  if (!profile) return false;
  const yA = ya + markLift;
  const yB = yb + markLift;
  const isDash = (distAccum % 9.5) < 4.0;

  const emitLine = (bucket, off, stripWidth, opts = null) => {
    if (markingCtx) {
      markingCtx.emitSafeStrip(bucket, road, segIdx, a, b, rx0, rz0, rx1, rz1, yA, yB, off, stripWidth, opts);
      return;
    }
    const midX = (a[0] + b[0]) * 0.5 + (rx0 + rx1) * 0.5 * off;
    const midZ = (a[1] + b[1]) * 0.5 + (rz0 + rz1) * 0.5 * off;
    if (footprint && footprint.isInsideOther(midX, midZ, road.id, segIdx, opts?.otherMargin ?? 0.52, 1)) return;
    pushStripLocal(bucket, a, b, rx0, rz0, rx1, rz1, yA, yB, off, stripWidth);
  };

  // 1) 实心白边线（端点+中点+斑马线 OBB 全程净空校验）
  if (profile.forceEdgeLines && halfW >= 3.2) {
    for (const side of [-1, 1]) {
      const off = side * (halfW - 0.24);
      emitLine(buckets.markingWhite, off, 0.11, { otherMargin: 0.50 });
    }
  }

  // 2) 非机动车道分界线（单侧或双侧，实心黄线/白线）
  const emitBikeLine = (side) => {
    if (halfW < 3.4) return;
    const inset = Math.min(2.15, Math.max(1.55, halfW * 0.22));
    const off = side * (halfW - inset);
    const bucket = profile.outerBikeColor === 'yellow' ? buckets.markingYellow : buckets.markingWhite;
    emitLine(bucket, off, 0.12, { otherMargin: 0.52 });
  };
  if (profile.outerBikeLineBoth) {
    emitBikeLine(-1);
    emitBikeLine(1);
  } else if (profile.outerBikeLineSide === -1 || profile.outerBikeLineSide === 1) {
    emitBikeLine(profile.outerBikeLineSide);
  }

  // 3) 机动车道分道线
  if (profile.oneWay) {
    // 单向分幅：绝不画双黄线！按实际车道数均分白色虚线（严格避开外侧非机动车道！）
    const lanes = Math.max(1, Math.min(4, profile.lanes || 2));
    if (isDash && lanes >= 2) {
      const hasNegBike = profile.outerBikeLineSide === -1 || profile.outerBikeLineBoth;
      const hasPosBike = profile.outerBikeLineSide === 1 || profile.outerBikeLineBoth;
      const bikeInset = Math.min(2.15, Math.max(1.55, halfW * 0.22));
      const minOff = -(halfW - (hasNegBike ? bikeInset : 0.35));
      const maxOff = halfW - (hasPosBike ? bikeInset : 0.35);
      const span = Math.max(2.0, maxOff - minOff);
      for (let li = 1; li < lanes; li++) {
        const off = minOff + (span * li) / lanes;
        emitLine(buckets.markingWhite, off, 0.12, { otherMargin: 0.52 });
      }
    }
    return true;
  }

  // 双向大道：中央双黄线（端点+中点+斑马线 OBB 严格裁切，绝不斜穿路口！）+ 与箭头 100% 对齐的多条白色虚线
  if (!profile.suppressDoubleYellow) {
    for (const off of [-0.15, 0.15]) {
      emitLine(buckets.markingYellow, off, 0.12, { otherMargin: 0.55 });
    }
  }
  if (isDash) {
    for (const side of [-1, 1]) {
      const layout = markingCtx ? markingCtx.computeTwoWayLaneLayout(road, side) : null;
      if (layout) {
        for (const dOff of layout.dividerOffs) {
          emitLine(buckets.markingWhite, side * dOff, 0.12, { otherMargin: 0.55 });
        }
      } else {
        const lanesPerDir = Math.max(1, Math.min(4, profile.lanesPerDir || 2));
        if (lanesPerDir >= 2) {
          const innerPad = halfW >= 8.5 ? 0.55 : 0.32;
          const hasBike = halfW >= 3.4 && (profile.outerBikeLineBoth || profile.outerBikeLineSide === side);
          const outerPad = hasBike ? Math.min(2.15, Math.max(1.55, halfW * 0.22)) : 0.38;
          const span = Math.max(2.0, halfW - innerPad - outerPad);
          for (let li = 1; li < lanesPerDir; li++) {
            emitLine(buckets.markingWhite, side * (innerPad + (span * li) / lanesPerDir), 0.12, { otherMargin: 0.55 });
          }
        }
      }
    }
  }
  return true;
}

/* ============================================================================
 * 4. 高精多向导向箭头 + 导流斜线 + 待行区框
 * ============================================================================ */

/** 绘制中国国标地面导向箭头（type: 'straight' | 'left' | 'right' | 'straight_left' | 'straight_right'） */
function pushDirectionalArrow(positions, cx, y, cz, fx, fz, rightX, rightZ, type = 'straight', scale = 1.0) {
  const s = scale;
  const hasStraight = type === 'straight' || type === 'straight_left' || type === 'straight_right';
  const hasLeft = type === 'left' || type === 'straight_left';
  const hasRight = type === 'right' || type === 'straight_right';

  // 主干
  if (hasStraight) {
    pushOrientedRectLocal(positions, cx - fx * 0.42 * s, y, cz - fz * 0.42 * s, fx, fz, 3.15 * s, rightX, rightZ, 0.25 * s);
    const baseX = cx + fx * 1.05 * s;
    const baseZ = cz + fz * 1.05 * s;
    const tipX = cx + fx * 2.35 * s;
    const tipZ = cz + fz * 2.35 * s;
    pushUpTriLocal(
      positions,
      baseX - rightX * 0.46 * s, y, baseZ - rightZ * 0.46 * s,
      baseX + rightX * 0.46 * s, y, baseZ + rightZ * 0.46 * s,
      tipX, y, tipZ
    );
  } else {
    // 纯左转 / 纯右转主干（略短，顶部弯曲拐臂）
    pushOrientedRectLocal(positions, cx - fx * 0.65 * s, y, cz - fz * 0.65 * s, fx, fz, 2.30 * s, rightX, rightZ, 0.25 * s);
  }

  if (hasLeft) {
    const fOff = (hasStraight ? 0.18 : 0.48) * s;
    const armCx = cx + fx * fOff - rightX * 0.44 * s;
    const armCz = cz + fz * fOff - rightZ * 0.44 * s;
    pushOrientedRectLocal(positions, armCx, y, armCz, -rightX, -rightZ, 0.80 * s, fx, fz, 0.24 * s);
    const lBaseX = cx + fx * fOff - rightX * 0.78 * s;
    const lBaseZ = cz + fz * fOff - rightZ * 0.78 * s;
    const lTipX = cx + fx * fOff - rightX * 1.32 * s;
    const lTipZ = cz + fz * fOff - rightZ * 1.32 * s;
    pushUpTriLocal(
      positions,
      lBaseX - fx * 0.36 * s, y, lBaseZ - fz * 0.36 * s,
      lBaseX + fx * 0.36 * s, y, lBaseZ + fz * 0.36 * s,
      lTipX, y, lTipZ
    );
  }

  if (hasRight) {
    const fOff = (hasStraight ? 0.18 : 0.48) * s;
    const armCx = cx + fx * fOff + rightX * 0.44 * s;
    const armCz = cz + fz * fOff + rightZ * 0.44 * s;
    pushOrientedRectLocal(positions, armCx, y, armCz, rightX, rightZ, 0.80 * s, fx, fz, 0.24 * s);
    const rBaseX = cx + fx * fOff + rightX * 0.78 * s;
    const rBaseZ = cz + fz * fOff + rightZ * 0.78 * s;
    const rTipX = cx + fx * fOff + rightX * 1.32 * s;
    const rTipZ = cz + fz * fOff + rightZ * 1.32 * s;
    pushUpTriLocal(
      positions,
      rBaseX - fx * 0.36 * s, y, rBaseZ - fz * 0.36 * s,
      rBaseX + fx * 0.36 * s, y, rBaseZ + fz * 0.36 * s,
      rTipX, y, rTipZ
    );
  }
}

/** 绘制三角形白色导流岛标线（外边框 + 内部平行 45° 斜填充线） */
function pushChevronGoreTriangle(positions, tipX, tipZ, baseLX, baseLZ, baseRX, baseRZ, y, stripePitch = 1.65) {
  const drawEdge = (ax, az, bx, bz, w = 0.20) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;
    const ux = dx / len;
    const uz = dz / len;
    const rx = -uz;
    const rz = ux;
    pushOrientedRectLocal(positions, (ax + bx) * 0.5, y, (az + bz) * 0.5, ux, uz, len, rx, rz, w);
  };
  drawEdge(tipX, tipZ, baseLX, baseLZ, 0.20);
  drawEdge(tipX, tipZ, baseRX, baseRZ, 0.20);
  drawEdge(baseLX, baseLZ, baseRX, baseRZ, 0.20);

  const midBaseX = (baseLX + baseRX) * 0.5;
  const midBaseZ = (baseLZ + baseRZ) * 0.5;
  const axisLen = Math.hypot(midBaseX - tipX, midBaseZ - tipZ);
  const steps = Math.max(2, Math.floor(axisLen / stripePitch));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const lx = tipX + (baseLX - tipX) * t;
    const lz = tipZ + (baseLZ - tipZ) * t;
    const rx = tipX + (baseRX - tipX) * t;
    const rz = tipZ + (baseRZ - tipZ) * t;
    // 略内收 0.22m 留白边
    const dx = rx - lx;
    const dz = rz - lz;
    const wSpan = Math.hypot(dx, dz);
    if (wSpan < 0.65) continue;
    const ux = dx / wSpan;
    const uz = dz / wSpan;
    drawEdge(lx + ux * 0.24, lz + uz * 0.24, rx - ux * 0.24, rz - uz * 0.24, 0.36);
  }
}

/** 绘制路口待行区虚线框（匹配 VR 广场路×解放北路 待行区 / 非机动车待行区） */
function pushWaitingBoxMarkings(positions, cx, cz, ux, uz, length, width, y) {
  const rx = -uz;
  const rz = ux;
  const hw = width * 0.5;
  const hl = length * 0.5;
  // 前端停止实线
  pushOrientedRectLocal(positions, cx + ux * hl, y, cz + uz * hl, ux, uz, 0.24, rx, rz, width);
  // 两侧虚线边
  const dashStep = 1.6;
  const nDash = Math.max(2, Math.floor(length / dashStep));
  for (let i = 0; i < nDash; i++) {
    const u = -hl + (i + 0.5) * (length / nDash);
    for (const sgn of [-1, 1]) {
      pushOrientedRectLocal(
        positions,
        cx + ux * u + rx * sgn * hw,
        y,
        cz + uz * u + rz * sgn * hw,
        ux,
        uz,
        0.78,
        rx,
        rz,
        0.14
      );
    }
  }
}

/* ============================================================================
 * 5. 材质与 Option A 专属高精交通蓝指路牌贴图（Canvas 2D，0 Emoji，支持 clay 同步）
 * ============================================================================ */

const CORE_AXIS_GANTRY_PANELS = Object.freeze([
  // 0: 广场路 EB 逼近解放北路
  {
    leftDir: 'left',
    leftZh: '解放北路',
    leftEn: 'Jiefang N Rd',
    midDir: 'up',
    midZh: '文昌大桥',
    midEn: 'Wenchang Br',
    rightDir: 'right',
    rightZh: '五一路',
    rightEn: 'Wuyi Rd',
  },
  // 1: 广场路 WB 逼近步步高/八一路
  {
    leftDir: 'left',
    leftZh: '人民广场',
    leftEn: 'Peoples Sq',
    midDir: 'up',
    midZh: '广场路',
    midEn: 'Guangchang Rd',
    rightDir: 'right',
    rightZh: '八一路',
    rightEn: 'Bayi Rd',
  },
  // 2: 友谊路 / 文昌桥西引道 EB 上文昌大桥
  {
    leftDir: 'left',
    leftZh: '三中路',
    leftEn: 'Sanzhong Rd',
    midDir: 'up',
    midZh: '文昌大桥',
    midEn: 'Wenchang Br',
    rightDir: 'right',
    rightZh: '滨江东路',
    rightEn: 'Binjiang E Rd',
  },
  // 3: 文昌桥西引道 WB 入城中核心
  {
    leftDir: 'left',
    leftZh: '广场路',
    leftEn: 'Guangchang Rd',
    midDir: 'up',
    midZh: '柳州博物馆',
    midEn: 'Liuzhou Museum',
    rightDir: 'right',
    rightZh: '解放北路',
    rightEn: 'Jiefang N Rd',
  },
]);

function drawGantryVectorArrow(ctx, cx, cy, size, dir) {
  ctx.save();
  ctx.translate(cx, cy);
  if (dir === 'right') ctx.rotate(Math.PI * 0.5);
  else if (dir === 'left') ctx.rotate(-Math.PI * 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.54);
  ctx.lineTo(size * 0.45, -size * 0.04);
  ctx.lineTo(size * 0.17, -size * 0.04);
  ctx.lineTo(size * 0.17, size * 0.54);
  ctx.lineTo(-size * 0.17, size * 0.54);
  ctx.lineTo(-size * 0.17, -size * 0.04);
  ctx.lineTo(-size * 0.45, -size * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

let _cachedCoreGantryTex = null;
function getCoreAxisGantryAtlasTexture() {
  if (_cachedCoreGantryTex) return _cachedCoreGantryTex;
  const W = 1024;
  const H = 1024;
  const rowH = H / 4;
  const surf = createScaledCanvas2D(W, H);
  if (!surf) return null;
  const { canvas, ctx } = surf;

  for (let i = 0; i < 4; i++) {
    const p = CORE_AXIS_GANTRY_PANELS[i];
    const y0 = i * rowH;

    // 标志性中国市政交通蓝渐变底 #1b60c2 -> #144a9a
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + rowH);
    grad.addColorStop(0, '#1d65ca');
    grad.addColorStop(1, '#144b9d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, W, rowH);

    // 洁白国标圆角外白线框
    ctx.strokeStyle = '#f6f9ff';
    ctx.lineWidth = 8;
    ctx.strokeRect(16, y0 + 16, W - 32, rowH - 32);

    // 三列等分竖线
    const colW = W / 3;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(colW - 2, y0 + 36, 4, rowH - 72);
    ctx.fillRect(colW * 2 - 2, y0 + 36, 4, rowH - 72);

    const cols = [
      { x0: 0, dir: p.leftDir, zh: p.leftZh, en: p.leftEn },
      { x0: colW, dir: p.midDir, zh: p.midZh, en: p.midEn },
      { x0: colW * 2, dir: p.rightDir, zh: p.rightZh, en: p.rightEn },
    ];
    for (const c of cols) {
      const cx = c.x0 + colW * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 46px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
      ctx.fillText(c.zh, cx, y0 + rowH * 0.30);
      ctx.fillStyle = 'rgba(232,243,255,0.92)';
      ctx.font = '600 22px "Inter", "Helvetica Neue", Arial, sans-serif';
      ctx.fillText(c.en, cx, y0 + rowH * 0.53);
      drawGantryVectorArrow(ctx, cx, y0 + rowH * 0.77, 46, c.dir);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  _cachedCoreGantryTex = optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 16 });
  return _cachedCoreGantryTex;
}

function createClaySyncedVertexMaterial(materialLib, { roughness = 0.78, metalness = 0.08, clayHex = 0xd8d3c9 } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness,
    metalness,
  });
  const sync = (mode) => {
    if (mode === 'clay') {
      mat.vertexColors = false;
      mat.color.setHex(clayHex);
    } else {
      mat.vertexColors = true;
      mat.color.setHex(0xffffff);
    }
    mat.needsUpdate = true;
  };
  if (materialLib && materialLib.mode === 'clay') sync('clay');
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    materialLib.onModeChange(sync);
  }
  return mat;
}

/* ============================================================================
 * 6. 几何构造辅助（全部具备真实 3D 厚度，零纸片！）
 * ============================================================================ */

function pushBox(list, w, h, d, x, y, z, color, yaw = 0, pitch = 0, roll = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  list.push({
    geo,
    pos: [x, y, z],
    rot: [pitch, yaw, roll, 'YXZ'],
    color,
    disposeSource: true,
  });
}

function pushCyl(list, rt, rb, h, segs, x, y, z, color, yaw = 0, pitch = 0, roll = 0, openEnded = false) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, segs, 1, openEnded);
  list.push({
    geo,
    pos: [x, y, z],
    rot: [pitch, yaw, roll, 'YXZ'],
    color,
    disposeSource: true,
  });
}

function pushIco(list, r, detail, x, y, z, sx, sy, sz, color, yaw = 0, hemi = false) {
  // 地面低灌木使用 7×3 光滑上半球冠（35 面圆润双过渡环直达 122°，无棱角且省去埋入底面）；
  // 空中树冠用 7×4 平滑球冠，点缀花簇用 8 面轻量化八面体。
  const geo = detail >= 1
    ? (hemi
        ? new THREE.SphereGeometry(r, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.68)
        : new THREE.SphereGeometry(r, 7, 4))
    : new THREE.OctahedronGeometry(r, 0);
  list.push({
    geo,
    pos: [x, y, z],
    rot: [0, yaw, 0],
    scale: [sx, sy, sz],
    color,
    disposeSource: true,
  });
}

/** 构造带真实 3D 厚度的花岗岩镶边绿化带（外侧实心石墙 -> solidList；顶面泥土/压顶 -> walkableCapPos；灌木绿篱 -> foliageList） */
function emitCurbedPlanterSegment({
  ax,
  az,
  bx,
  bz,
  yA,
  yB,
  width,
  curbH,
  wallThick = 0.24,
  solidList,
  walkableCapPos,
  foliageList,
  shrubStyle = 'clipped', // 'clipped' | 'lush' | 'low' | 'none'
  seed = 1,
}) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 1.2) return;
  const ux = dx / len;
  const uz = dz / len;
  const rx = -uz;
  const rz = ux;
  const yaw = Math.atan2(ux, uz);
  const cx = (ax + bx) * 0.5;
  const cz = (az + bz) * 0.5;
  const yMid = (yA + yB) * 0.5;
  const slopePitch = -Math.atan2(yB - yA, len);
  const halfW = width * 0.5;

  // 花岗岩暖灰/浅灰石材色（匹配 VR 实景，绝不发白刺眼）
  const curbBodyHex = 0xb5b1a8;
  const curbCapHex = 0xc5c1b8;
  const soilDarkHex = 0x564b3f;

  // 左右两侧实体花岗岩石墙（具备真实厚度 wallThick = 0.24m + 向下扎根 0.14m 零浮空）
  const wallH = curbH + 0.14;
  const wallCenterY = yMid + curbH * 0.5 - 0.07;
  for (const sgn of [-1, 1]) {
    const off = sgn * (halfW - wallThick * 0.5);
    pushBox(solidList, wallThick, wallH, len, cx + rx * off, wallCenterY, cz + rz * off, curbBodyHex, yaw, slopePitch);
    // 顶部微挑石压顶饰边
    pushBox(solidList, wallThick + 0.04, 0.06, len + 0.02, cx + rx * off, yMid + curbH - 0.02, cz + rz * off, curbCapHex, yaw, slopePitch);
  }
  // 两端封闭端头石墙（实心圆润防撞端）
  for (const endSgn of [-1, 1]) {
    const ex = endSgn < 0 ? ax + ux * (wallThick * 0.5) : bx - ux * (wallThick * 0.5);
    const ez = endSgn < 0 ? az + uz * (wallThick * 0.5) : bz - uz * (wallThick * 0.5);
    const ey = endSgn < 0 ? yA : yB;
    pushBox(solidList, width, wallH, wallThick, ex, ey + curbH * 0.5 - 0.07, ez, curbBodyHex, yaw);
    pushBox(solidList, width + 0.04, 0.06, wallThick + 0.04, ex, ey + curbH - 0.02, ez, curbCapHex, yaw);
  }

  const innerW = Math.max(0.25, width - wallThick * 2);
  if (shrubStyle === 'none') {
    const capY_A = yA + curbH - 0.02;
    const capY_B = yB + curbH - 0.02;
    pushUpQuadLocal(
      walkableCapPos,
      ax - rx * halfW, capY_A, az - rz * halfW,
      ax + rx * halfW, capY_A, az + rz * halfW,
      bx + rx * halfW, capY_B, bz + rz * halfW,
      bx - rx * halfW, capY_B, bz - rz * halfW
    );
    pushBox(foliageList, innerW, 0.06, Math.max(0.2, len - wallThick * 2), cx, yMid + curbH - 0.04, cz, soilDarkHex, yaw, slopePitch);
    return;
  }

  // 实心修剪常绿绿篱主芯（放入 solidList 显式 obstacle=true，双阶实心芯上达 >=1.24m > 跳跃顶点+0.24m，
  // 彻底阻挡车辆与行人步行或起跳钻入绿化花坛！中轴实心隔板+内嵌 walkableCap 彻底杜绝任何空壳卡陷）
  const hedgeW = Math.max(0.45, innerW * 0.94);
  const hedgeH = shrubStyle === 'low' ? 0.44 : shrubStyle === 'clipped' ? 0.46 : 0.50;
  const hedgeLen = Math.max(0.4, len - wallThick * 2 - 0.08);
  const upperTopH = Math.max(1.24, curbH + 0.74);
  const upperW = Math.max(0.38, Math.min(hedgeW * 0.90, width - 0.50));
  const midTopH = curbH + 0.42;

  // 实心底层土台 + 双阶修剪常绿绿篱实心体 + 宽花坛中轴实心隔板（solidList => obstacle=true, extraObstacle=true）
  pushBox(solidList, innerW, curbH, Math.max(0.2, len - wallThick * 2), cx, yMid + curbH * 0.5, cz, soilDarkHex, yaw, slopePitch);
  pushBox(solidList, hedgeW, midTopH - curbH + 0.04, hedgeLen, cx, yMid + (curbH + midTopH) * 0.5 - 0.02, cz, 0x326e37, yaw, slopePitch);
  pushBox(solidList, upperW, upperTopH - midTopH + 0.04, Math.max(0.3, hedgeLen - 0.14), cx, yMid + (midTopH + upperTopH) * 0.5 - 0.02, cz, 0x3d813f, yaw, slopePitch);
  if (innerW >= 1.2) {
    pushBox(solidList, 0.36, upperTopH - curbH, Math.max(0.3, hedgeLen - 0.20), cx, yMid + (curbH + upperTopH) * 0.5, cz, 0x2e6833, yaw, slopePitch);
  }

  // 柔化收窄的顶层绿篱基垫（藏于叶团下方，零硬楞条外露）
  pushBox(foliageList, upperW * 0.84, 0.14, Math.max(0.25, hedgeLen - 0.30), cx, yMid + upperTopH - 0.08, cz, 0x458e42, yaw, slopePitch);

  // 全宽内嵌高台可行走顶板（藏于实心绿篱与叶团内，高处落上 100% 稳落花坛顶零卡陷！）
  const capHalfW = Math.max(0.24, innerW * 0.48);
  const endInset = Math.min(len * 0.20, wallThick + 0.08);
  const cAx = ax + ux * endInset;
  const cAz = az + uz * endInset;
  const cBx = bx - ux * endInset;
  const cBz = bz - uz * endInset;
  const fracInset = len > 0.01 ? endInset / len : 0;
  const cYa = yA + (yB - yA) * fracInset + midTopH;
  const cYb = yB - (yB - yA) * fracInset + midTopH;
  pushUpQuadLocal(
    walkableCapPos,
    cAx - rx * capHalfW, cYa, cAz - rz * capHalfW,
    cAx + rx * capHalfW, cYa, cAz + rz * capHalfW,
    cBx + rx * capHalfW, cYb, cBz + rz * capHalfW,
    cBx - rx * capHalfW, cYb, cBz - rz * capHalfW
  );

  // 沿绿篱连续交错排布圆润日漫灌木叶团与清雅三角梅/洋紫荆碎花簇（7×3 光滑上半球冠 + 纵长饱满重叠，柔润无棱角且低面高效！）
  const tuftStep = shrubStyle === 'lush' ? 2.35 : 2.85;
  const nTufts = Math.max(2, Math.floor((len - 0.5) / tuftStep));
  const greens = [0x479443, 0x5eb14e, 0x3b7f3e, 0x76c25b, 0x52a148];
  const blossoms = [0xeb8bb0, 0xf2a8c2, 0xf6e6c8];
  const wideRow = innerW >= 1.6;
  const latOff = wideRow ? Math.min(hedgeW * 0.25, 0.72) : Math.max(0.06, hedgeW * 0.16);
  for (let t = 0; t < nTufts; t++) {
    const hVal = Math.abs(Math.sin((t + seed * 3.1) * 12.9898) * 43758.5453) % 1;
    const hVal2 = Math.abs(Math.sin((t * 2.7 + seed * 1.9) * 78.233) * 43758.5453) % 1;
    const frac = (t + 0.35 + hVal * 0.30) / nTufts;
    const baseYAtT = yA + (yB - yA) * frac;
    const col = greens[(t + seed) % greens.length];
    const rad = Math.min(wideRow ? hedgeW * 0.42 : hedgeW * 0.56, (shrubStyle === 'lush' ? 0.76 : 0.62) * (0.94 + hVal2 * 0.20));
    const rows = wideRow ? [-latOff, latOff] : [((t % 2 === 0 ? 1 : -1) * latOff)];
    for (let ri = 0; ri < rows.length; ri++) {
      const lat = rows[ri] + (hVal2 - 0.5) * 0.12;
      const tx = ax + dx * frac + rx * lat;
      const tz = az + dz * frac + rz * lat;
      const ty = baseYAtT + upperTopH - 0.16 + hVal * 0.12 + (ri === 0 ? 0.03 : -0.02);
      pushIco(foliageList, rad, 1, tx, ty, tz, 1.24, 0.78, 1.54, greens[(t + seed + ri * 2) % greens.length], yaw + (hVal - 0.5) * 0.35, true);
    }
    if (wideRow && t % 2 === 0) {
      const mx = ax + dx * frac;
      const mz = az + dz * frac;
      pushIco(foliageList, rad * 1.08, 1, mx, baseYAtT + upperTopH + 0.01 + hVal2 * 0.08, mz, 1.24, 0.74, 1.52, col, yaw + (hVal2 - 0.5) * 0.35, true);
    }
    if (shrubStyle !== 'low' && (t + seed) % 4 === 2) {
      const fCol = blossoms[(t + seed) % blossoms.length];
      const fxLat = (t % 2 === 0 ? 1 : -1) * latOff * 0.65;
      pushIco(foliageList, Math.min(0.28, rad * 0.40), 0, ax + dx * frac + rx * fxLat, baseYAtT + upperTopH + 0.34 + hVal * 0.08, az + dz * frac + rz * fxLat, 1.15, 0.65, 1.05, fCol, hVal2 * Math.PI);
    }
  }
}

/** 构造一棵真实 3D 羽状椰枣棕榈树（广场路西段中分带 VR 特征，12 片三段弧垂羽叶！） */
function emitMedianDatePalm(x, y, z, scale, yaw, solidList, foliageList) {
  // 粗壮微环节棕榈主干（h ≈ 5.4m，solidList obstacle=true）
  const trunkH = 5.3 * scale;
  pushCyl(solidList, 0.22 * scale, 0.34 * scale, trunkH * 0.34, 7, x, y + trunkH * 0.17, z, 0x6c533e);
  pushCyl(solidList, 0.19 * scale, 0.23 * scale, trunkH * 0.68, 7, x, y + trunkH * 0.66, z, 0x7c6149);
  pushIco(foliageList, 0.42 * scale, 1, x, y + trunkH, z, 1.0, 0.85, 1.0, 0x5c4734);

  // 10 片双段舒展弧垂羽状大棕榈叶（下圈 6 片宽阔弧垂 + 上圈 4 片向阳微扬，真实立体羽片截面且面数降 44%！）
  const topY = y + trunkH + 0.22 * scale;
  const fronds = [
    ...Array.from({ length: 6 }, (_, i) => ({
      ang: yaw + (i / 6) * Math.PI * 2,
      p0: -0.04,
      p1: 0.56,
      len: 2.65 * scale,
      col0: 0x3b7b3e,
      col1: 0x5ea64e,
      yOff: -0.02 * scale,
    })),
    ...Array.from({ length: 4 }, (_, i) => ({
      ang: yaw + 0.44 + (i / 4) * Math.PI * 2,
      p0: -0.42,
      p1: 0.18,
      len: 2.15 * scale,
      col0: 0x4d9247,
      col1: 0x74be5a,
      yOff: 0.26 * scale,
    })),
  ];
  for (const f of fronds) {
    const dirX = Math.sin(f.ang);
    const dirZ = Math.cos(f.ang);
    const segL = f.len * 0.54;
    const d1 = f.len * 0.27;
    const y1 = topY + f.yOff - Math.sin(f.p0) * d1;
    pushBox(foliageList, 0.48 * scale, 0.08 * scale, segL, x + dirX * d1, y1, z + dirZ * d1, f.col0, f.ang, f.p0);
    const d2 = f.len * 0.74;
    const y2 = y1 - Math.sin(f.p1) * (f.len * 0.44);
    pushBox(foliageList, 0.34 * scale, 0.07 * scale, segL * 0.96, x + dirX * d2, y2, z + dirZ * d2, f.col1, f.ang, f.p1);
  }
}

/** 构造一棵宽冠常绿香樟/榕树（或粉花洋紫荆） */
function emitMedianCanopyTree(x, y, z, scale, yaw, isBauhinia, solidList, foliageList) {
  // 主干 + 3 根上叉分枝（solidList obstacle=true）
  pushCyl(solidList, 0.16 * scale, 0.26 * scale, 2.85 * scale, 7, x, y + 1.42 * scale, z, 0x5c4637);
  for (let b = 0; b < 3; b++) {
    const a = yaw + (b * Math.PI * 2) / 3;
    pushCyl(
      solidList,
      0.06 * scale,
      0.12 * scale,
      1.35 * scale,
      5,
      x + Math.sin(a) * 0.42 * scale,
      y + 3.05 * scale,
      z + Math.cos(a) * 0.42 * scale,
      0x68503f,
      a,
      0.48
    );
  }
  // 多团饱满层次感立体树冠（y >= 3.2m 净空，foliageList obstacle=false）
  const palette = isBauhinia
    ? [0xffc6df, 0xffdced, 0xefa5c9, 0xffeef6]
    : [0x3b7a40, 0x4f9449, 0x67b056, 0x7cc464];
  const crownY = y + 4.35 * scale;
  pushIco(foliageList, 1.68 * scale, 1, x, crownY + 0.25 * scale, z, 1.15, 0.85, 1.15, palette[1], yaw);
  for (let k = 0; k < 5; k++) {
    const a = yaw + (k / 5) * Math.PI * 2;
    const r = (1.15 + (k % 2) * 0.32) * scale;
    pushIco(
      foliageList,
      (1.12 + (k % 2) * 0.18) * scale,
      1,
      x + Math.sin(a) * r,
      crownY - 0.12 * scale + (k % 2) * 0.42 * scale,
      z + Math.cos(a) * r,
      1.12,
      0.78,
      1.12,
      palette[k % palette.length],
      a
    );
  }
}

/** 构造真实 3D 中国市政白蓝金属中央护栏（含低矮水泥压条底座 + 方管立柱 + 上下白横梁 + 交通蓝顶栏反光条 + 端头黄黑防撞柱） */
function emitMetalCenterGuardrailRun({
  points,
  sampleY,
  thinList,
  withPlinth = true,
  withEndBollards = true,
  pedestrianStyle = false, // true = 路缘白色人行护栏（无宽底座）
}) {
  if (!points || points.length < 2) return;
  const pureWhite = 0xf0f3f7;
  const roadBlue = 0x1858b4;
  const plinthGrey = 0xb5b2aa;
  const darkFoot = 0x3b4553;
  const warnYellow = 0xf4bf2a;
  const warnBlack = 0x22262d;

  const bayLen = 5.6;

  const emitWarningBollard = (bx, by, bz) => {
    pushCyl(thinList, 0.11, 0.13, 0.80, 5, bx, by + 0.42, bz, warnYellow);
    pushCyl(thinList, 0.15, 0.17, 0.10, 5, bx, by + 0.05, bz, darkFoot);
  };

  if (withEndBollards && !pedestrianStyle) {
    const p0 = points[0];
    const pLast = points[points.length - 1];
    emitWarningBollard(p0[0], sampleY(p0[0], p0[1]), p0[1]);
    emitWarningBollard(pLast[0], sampleY(pLast[0], pLast[1]), pLast[1]);
  }

  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1.2) continue;
    const ux = dx / segLen;
    const uz = dz / segLen;
    const yaw = Math.atan2(ux, uz);
    const baseLift = withPlinth && !pedestrianStyle ? 0.13 : 0.0;
    const topCol = pedestrianStyle ? pureWhite : roadBlue;

    // 合并直段连续横栏与混凝土底座（每 <=24m 合为整体白护栏+蓝顶栏，面数锐减且连续薄护栏碰撞 100% 完整！）
    const nSpans = Math.max(1, Math.ceil(segLen / 24.0));
    const spanStep = segLen / nSpans;
    for (let s = 0; s < nSpans; s++) {
      const s0 = s * spanStep;
      const s1 = (s + 1) * spanStep;
      const sm = (s0 + s1) * 0.5;
      const mx = a[0] + ux * sm;
      const mz = a[1] + uz * sm;
      const y0 = sampleY(a[0] + ux * s0, a[1] + uz * s0);
      const y1 = sampleY(a[0] + ux * s1, a[1] + uz * s1);
      const ym = (y0 + y1) * 0.5;
      const pitch = -Math.atan2(y1 - y0, spanStep);
      if (withPlinth && !pedestrianStyle) {
        pushBox(thinList, 0.34, 0.16, spanStep + 0.04, mx, ym + 0.06, mz, plinthGrey, yaw, pitch);
      }
      pushBox(thinList, 0.065, 0.48, spanStep + 0.02, mx, ym + baseLift + 0.46, mz, pureWhite, yaw, pitch);
      pushBox(thinList, 0.074, 0.085, spanStep + 0.02, mx, ym + baseLift + 0.78, mz, topCol, yaw, pitch);
    }

    // 规整间距方管立柱（每 ~5.6m 一根），简洁干练且低面高效！
    const nBays = Math.max(1, Math.round(segLen / bayLen));
    const step = segLen / nBays;
    for (let k = 0; k <= nBays; k++) {
      const sk = k * step;
      const px = a[0] + ux * sk;
      const pz = a[1] + uz * sk;
      const yk = sampleY(px, pz);
      pushBox(thinList, 0.085, 0.78, 0.085, px, yk + baseLift + 0.44, pz, pureWhite, yaw);
    }
  }
}

/** 构造真实 3D 白色混凝土机非隔离防撞墩（文昌桥西引道两侧，衔接 WenchangBridge.js 桥面护栏） */
function emitConcreteSideBarrierRun({ points, sampleY, solidList }) {
  if (!points || points.length < 2) return;
  const bodyCol = 0xd8d6d0;
  const capCol = 0xe7e5df;
  const stripeBlue = 0x1e5cb3;

  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1.0) continue;
    const ux = dx / len;
    const uz = dz / len;
    const yaw = Math.atan2(ux, uz);
    const y0 = sampleY(a[0], a[1]);
    const y1 = sampleY(b[0], b[1]);
    const ym = (y0 + y1) * 0.5;
    const pitch = -Math.atan2(y1 - y0, len);
    const cx = (a[0] + b[0]) * 0.5;
    const cz = (a[1] + b[1]) * 0.5;

    // 底部防撞宽脚座（New Jersey 护栏断面：下宽 0.46m，上收 0.26m，总高 0.64m，扎根 0.12m）
    pushBox(solidList, 0.46, 0.30, len + 0.04, cx, ym + 0.08, cz, bodyCol, yaw, pitch);
    pushBox(solidList, 0.28, 0.42, len + 0.04, cx, ym + 0.42, cz, capCol, yaw, pitch);
    // 顶部细交通蓝反光警示线（每 6m 一段）
    const nStripes = Math.max(1, Math.floor(len / 6.0));
    for (let s = 0; s < nStripes; s++) {
      const frac = (s + 0.5) / nStripes;
      const sx = a[0] + dx * frac;
      const sz = a[1] + dz * frac;
      const sy = y0 + (y1 - y0) * frac;
      pushBox(solidList, 0.30, 0.06, 0.90, sx, sy + 0.58, sz, stripeBlue, yaw, pitch);
    }
  }
}

/** 构造一座真实 3D 交通蓝悬臂龙门指路牌（立柱 -> thinList obstacle=true；悬臂桁架 -> overheadList obstacle=false；双面贴图牌面 -> panelSpecs） */
function emitCoreAxisGantrySign({
  x,
  z,
  y,
  armDirX,
  armDirZ,
  armLen = 6.2,
  panelW = 5.0,
  panelH = 1.72,
  panelRow = 0, // 0..3 对应 CORE_AXIS_GANTRY_PANELS
  thinList,
  overheadList,
  panelMeshesData,
}) {
  const steel = 0xcfd6e0;
  const collar = 0x525d6b;
  const backPlate = 0x7b8796;
  const len = Math.hypot(armDirX, armDirZ) || 1;
  const ax = armDirX / len;
  const az = armDirZ / len;
  // 局部 +Z 沿悬臂伸向车道方向 (ax, az)，牌面法线垂直于悬臂（正对来车方向）
  const yaw = Math.atan2(ax, az);

  // 1) 立柱（obstacle=true, isThinBarrier=true, extraObstacle=true）
  pushCyl(thinList, 0.34, 0.38, 0.20, 10, x, y + 0.10, z, collar);
  pushCyl(thinList, 0.22, 0.26, 0.95, 10, x, y + 0.65, z, 0x9aa4b2);
  pushCyl(thinList, 0.14, 0.19, 5.95, 10, x, y + 4.02, z, steel);
  pushCyl(thinList, 0.16, 0.16, 0.12, 10, x, y + 7.04, z, collar);

  // 2) 高空双弦悬臂钢桁架（底缘净空 y >= 6.10m，obstacle=false）
  const armCenterX = x + ax * (armLen * 0.5);
  const armCenterZ = z + az * (armLen * 0.5);
  pushCyl(overheadList, 0.072, 0.086, armLen, 8, armCenterX, y + 6.72, armCenterZ, steel, yaw, Math.PI * 0.5);
  pushCyl(overheadList, 0.072, 0.086, armLen, 8, armCenterX, y + 6.16, armCenterZ, steel, yaw, Math.PI * 0.5);

  // 桁架腹杆
  for (let d = 0.7; d < armLen - 0.4; d += 0.9) {
    pushCyl(overheadList, 0.028, 0.028, 0.56, 6, x + ax * d, y + 6.44, z + az * d, collar);
    if (d + 0.9 < armLen - 0.3) {
      pushCyl(overheadList, 0.022, 0.022, 1.04, 6, x + ax * (d + 0.45), y + 6.44, z + az * (d + 0.45), steel, yaw, 0.98);
    }
  }

  // 牌体金属实心外框（中心在悬臂远端）
  const boardDist = armLen - panelW * 0.5 - 0.25;
  const bx = x + ax * boardDist;
  const bz = z + az * boardDist;
  const by = y + 6.96;
  pushBox(overheadList, 0.10, panelH + 0.08, panelW + 0.08, bx, by, bz, backPlate, yaw);

  // 3) 双面 Canvas 2D 交通蓝贴图牌面（沿局部 ±X 面向双向来车）
  panelMeshesData.push({
    bx,
    by,
    bz,
    yaw,
    panelW,
    panelH,
    panelRow,
  });
}

function buildCoreAxisGantryPanelsMesh(panelMeshesData, materialLib) {
  if (!panelMeshesData || panelMeshesData.length === 0) return null;
  const positions = [];
  const normals = [];
  const uvs = [];
  const _mat = new THREE.Matrix4();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _pos = new THREE.Vector3();
  const _nrm = new THREE.Vector3();
  const _scale = new THREE.Vector3(1, 1, 1);

  for (const pm of panelMeshesData) {
    const hw = pm.panelW * 0.5;
    const hh = pm.panelH * 0.5;
    // Canvas row 0 is at TOP of canvas => v in [0.75, 1.0]
    const vMax = 1.0 - pm.panelRow * 0.25;
    const vMin = vMax - 0.25;

    _euler.set(0, pm.yaw, 0);
    _quat.setFromEuler(_euler);
    _pos.set(pm.bx, pm.by, pm.bz);
    _mat.compose(_pos, _quat, _scale);

    // 双面面板（+X 面与 -X 面），均保证文字从正向阅读不镜像！
    const faces = [
      {
        nx: 1,
        verts: [
          [0.062, -hh, hw, 0, vMin],
          [0.062, -hh, -hw, 1, vMin],
          [0.062, hh, -hw, 1, vMax],
          [0.062, hh, hw, 0, vMax],
        ],
      },
      {
        nx: -1,
        verts: [
          [-0.062, -hh, -hw, 0, vMin],
          [-0.062, -hh, hw, 1, vMin],
          [-0.062, hh, hw, 1, vMax],
          [-0.062, hh, -hw, 0, vMax],
        ],
      },
    ];
    for (const f of faces) {
      _nrm.set(f.nx, 0, 0).applyQuaternion(_quat).normalize();
      const idxOrder = [0, 1, 2, 0, 2, 3];
      for (const idx of idxOrder) {
        const v = f.verts[idx];
        _pos.set(v[0], v[1], v[2]).applyMatrix4(_mat);
        positions.push(_pos.x, _pos.y, _pos.z);
        normals.push(_nrm.x, _nrm.y, _nrm.z);
        uvs.push(v[3], v[4]);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const tex = getCoreAxisGantryAtlasTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : 0x1858b4,
    map: tex,
    emissive: tex ? 0xffffff : 0x1858b4,
    emissiveMap: tex,
    emissiveIntensity: 0.14,
    roughness: 0.36,
    metalness: 0.08,
  });
  if (materialLib && typeof materialLib.onModeChange === 'function') {
    const sync = (mode) => {
      mat.map = mode === 'clay' ? null : tex;
      mat.emissiveMap = mode === 'clay' ? null : tex;
      mat.color.setHex(mode === 'clay' ? 0xd2d6dc : 0xffffff);
      mat.emissiveIntensity = mode === 'clay' ? 0.0 : 0.14;
      mat.needsUpdate = true;
    };
    if (materialLib.mode === 'clay') sync('clay');
    materialLib.onModeChange(sync);
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'CoreAxisGantrySignPanels';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.obstacle = false; // collision-allow-passthrough: overhead traffic sign panels at y >= 6.1m
  mesh.userData.skipAnimeOutline = true;
  return mesh;
}

/* ============================================================================
 * 7. 精确路面标高采样器（优先贴齐已顺平的 groundRoads yDeckArr，零悬空/零钻地）
 * ============================================================================ */

function buildCoreAxisDeckSampler(groundRoads, terrainSampler, mapCtx) {
  const CELL = 24;
  const INV_CELL = 1 / CELL;
  const MAX_SEARCH = 18.0;
  const segs = [];
  const grid = new Map();
  for (const r of groundRoads || []) {
    if (!r || !r.pts || r.pts.length < 2 || !r.frames?.yDeckArr || r.spec.rank < 1) continue;
    const pts = r.pts;
    const yArr = r.frames.yDeckArr;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      const minX = ax < bx ? ax : bx;
      const maxX = ax > bx ? ax : bx;
      const minZ = az < bz ? az : bz;
      const maxZ = az > bz ? az : bz;
      if (
        maxX < CORE_AXIS_BOUNDS.minX - 20 ||
        minX > CORE_AXIS_BOUNDS.maxX + 20 ||
        maxZ < CORE_AXIS_BOUNDS.minZ - 20 ||
        minZ > CORE_AXIS_BOUNDS.maxZ + 20
      ) {
        continue;
      }
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 0.04) continue;
      const id = segs.length;
      segs.push({
        ax, az, dx, dz,
        invL2: 1 / l2,
        minX, maxX, minZ, maxZ,
        ya: yArr[i],
        dy: yArr[i + 1] - yArr[i],
      });
      const gx0 = Math.floor((minX - MAX_SEARCH) * INV_CELL);
      const gx1 = Math.floor((maxX + MAX_SEARCH) * INV_CELL);
      const gz0 = Math.floor((minZ - MAX_SEARCH) * INV_CELL);
      const gz1 = Math.floor((maxZ + MAX_SEARCH) * INV_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        const rowBase = (gx + 32768) * 65536;
        for (let gz = gz0; gz <= gz1; gz++) {
          const ikey = rowBase + (gz + 32768);
          let list = grid.get(ikey);
          if (!list) {
            list = [];
            grid.set(ikey, list);
          }
          list.push(id);
        }
      }
    }
  }

  return function sampleDeckY(x, z) {
    let bestD = MAX_SEARCH;
    let bestDSq = MAX_SEARCH * MAX_SEARCH;
    let bestY = null;
    const gx = Math.floor(x * INV_CELL);
    const gz = Math.floor(z * INV_CELL);
    const list = grid.get((gx + 32768) * 65536 + (gz + 32768));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const s = segs[list[i]];
        if (x < s.minX - bestD || x > s.maxX + bestD || z < s.minZ - bestD || z > s.maxZ + bestD) {
          continue;
        }
        let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) * s.invL2;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ddx = x - (s.ax + t * s.dx);
        const ddz = z - (s.az + t * s.dz);
        const dSq = ddx * ddx + ddz * ddz;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          bestD = Math.sqrt(dSq);
          bestY = s.ya + s.dy * t;
        }
      }
    }
    const baseH = terrainSampler ? terrainSampler.sampleMax(x, z) : mapCtx.sampleHeight(x, z);
    const minY = baseH + 0.184;
    if (bestY === null) return minY;
    return Math.max(bestY, minY - 0.04);
  };
}

/* ============================================================================
 * 8. 主入口：构建城中核心轴全部 3D 路面增强、中分带、渠化路口与蓝龙门指路牌
 * ============================================================================ */

export function buildCoreAxisRoadUpgrades({
  group,
  groundRoads,
  terrainSampler,
  mapCtx,
  buckets,
  materialLib,
  markingCtx = null,
  footprint = null,
  roadGuard = createRoadUpgradeClearanceGuard(footprint, groundRoads),
}) {
  if (!group || !buckets || !mapCtx) return null;

  const sampleY = buildCoreAxisDeckSampler(groundRoads, terrainSampler, mapCtx);

  const emitGuardedArrow = (x, y, z, fx, fz, rx, rz, type = 'straight', opts = {}) => {
    const laneW = opts.laneW ?? 0;
    const scale = opts.scale ?? (laneW > 0 ? Math.max(0.68, Math.min(1.0, (laneW - 0.26) / 2.5)) : 1.0);
    const isWide = type !== 'straight';
    if (
      markingCtx &&
      !markingCtx.tryPlaceArrow({
        x,
        z,
        fx,
        fz,
        rx,
        rz,
        roadId: opts.roadId ?? -1,
        kind: 'arrow',
        halfLen: 2.45 * scale,
        halfW: (isWide ? 1.08 : 0.62) * scale,
        otherMargin: opts.otherMargin ?? 1.05,
        flankMargin: opts.flankMargin ?? 0.55,
        cwMargin: opts.cwMargin ?? 0.65,
        requireOnAsphalt: opts.requireOnAsphalt ?? true,
        laneW,
        latOff: opts.latOff ?? 0,
        source: opts.source ?? 'core_manual',
      })
    ) {
      return false;
    }
    pushDirectionalArrow(buckets.markingWhite, x, y, z, fx, fz, rx, rz, type, scale);
    return true;
  };

  const samplePolylineAt = (pts, dist) => {
    let acc = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz);
      if (l < 1e-4) continue;
      if (acc + l >= dist || i === pts.length - 2) {
        const t = Math.max(0, Math.min(1, (dist - acc) / l));
        const fx = dx / l;
        const fz = dz / l;
        return { x: a[0] + dx * t, z: a[1] + dz * t, fx, fz, rx: -fz, rz: fx };
      }
      acc += l;
    }
    return null;
  };
  const solidList = []; // 实心花岗岩花坛壁 / 混凝土隔离墩 / 树干（obstacle=true, extraObstacle=true）
  const thinList = []; // 金属中分护栏 / 人行护栏 / 防撞柱 / 龙门立柱（obstacle=true, isThinBarrier=true, extraObstacle=true）
  const overheadList = []; // 高空龙门悬臂钢桁架（y>=6.1m, obstacle=false）
  const foliageList = []; // 绿化带修剪灌木 / 棕榈羽叶 / 香樟树冠（obstacle=false）
  const walkableCapPos = []; // 宽花坛顶板 & 二次过街安全岛顶面（RaisedSidewalks3D_CoreAxisWalkableCaps, walkable=true）
  const panelMeshesData = []; // 真实柳州交通蓝龙门牌面数据
  const realisticTrees = [];

  const MARK_LIFT = 0.035;

  /* --------------------------------------------------------------------------
   * A. 沥青无缝中分垫底（填平双幅/四幅大道间裸露底板缝隙，确保 3D 花坛与护栏紧坐沥青之上）
   * -------------------------------------------------------------------------- */
  const fillAsphaltStrip = (ax, az, bx, bz, halfSpanZ) => {
    const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const x0 = ax + dx * t0;
      const z0 = az + dz * t0;
      const x1 = ax + dx * t1;
      const z1 = az + dz * t1;
      const y0 = sampleY(x0, z0) - 0.004;
      const y1 = sampleY(x1, z1) - 0.004;
      pushUpQuadLocal(
        buckets.majorAsphalt,
        x0 - rx * halfSpanZ, y0, z0 - rz * halfSpanZ,
        x0 + rx * halfSpanZ, y0, z0 + rz * halfSpanZ,
        x1 + rx * halfSpanZ, y1, z1 + rz * halfSpanZ,
        x1 - rx * halfSpanZ, y1, z1 - rz * halfSpanZ
      );
    }
  };

  // 1) 广场路西段双幅间垫底（X∈[-744,-582]）+ 天桥正下方中轴垫底（X∈[-582,-528]）
  fillAsphaltStrip(-744, -731.5, -582, -731.8, 6.2);
  fillAsphaltStrip(-582, -731.8, -528, -731.9, 5.4);
  // 2) 广场路东段四幅间垫底（X∈[-529,-366]）
  fillAsphaltStrip(-529, -731.8, -366, -732.8, 10.5);
  // 3) 广场路×解放北路宽阔多向路口核心垫底
  fillAsphaltStrip(-366, -733.0, -296, -736.8, 12.2);
  // 4) 文昌桥西引道 X∈[14,125] 双幅内侧无缝中轴垫底（严守 ±6.2m 仅补内隙，绝不覆盖外侧抬高路缘与人行道！）
  fillAsphaltStrip(14, -875.6, 124, -886.0, 6.2);

  /* --------------------------------------------------------------------------
   * B. 广场路西段（步步高正门前 X∈[-740, -588]）：4.0m 宽花岗岩镶边椰枣棕榈+香樟绿化中分带
   * -------------------------------------------------------------------------- */
  {
    const westMedianSegs = [
      [-740.0, -731.0, -686.0, -732.6],
      [-678.0, -732.6, -588.0, -732.0], // 在 X=-682 预留 8m 行人/车流开口
    ];
    for (let si = 0; si < westMedianSegs.length; si++) {
      const [ax, az, bx, bz] = westMedianSegs[si];
      const yA = sampleY(ax, az);
      const yB = sampleY(bx, bz);
      emitCurbedPlanterSegment({
        ax,
        az,
        bx,
        bz,
        yA,
        yB,
        width: 4.0,
        curbH: 0.46, // >= 0.44m 严密覆盖 obstacleGrid cy+0.38m 步行与车辆碰撞采样带
        wallThick: 0.26,
        solidList,
        walkableCapPos,
        foliageList,
        shrubStyle: 'lush',
        seed: si * 11 + 3,
      });

      // 中分带两侧贴边白实线（距离石缘 0.35m）
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len;
      const rz = dx / len;
      for (const sgn of [-1, 1]) {
        pushStripLocal(buckets.markingWhite, [ax, az], [bx, bz], rx, rz, rx, rz, yA + MARK_LIFT, yB + MARK_LIFT, sgn * 2.38, 0.12);
      }

      // 错落种植 VR 实景标志性椰枣棕榈树 + 宽冠常绿香樟（严格位于中分带内，绝不越界！）
      const treeStep = 14.5;
      const nTrees = Math.max(2, Math.floor((len - 8) / treeStep));
      for (let ti = 0; ti < nTrees; ti++) {
        const frac = (ti + 0.5) / nTrees;
        const tx = ax + dx * frac;
        const tz = az + dz * frac;
        if (isUnderBubugaoSkybridge(tx, tz, 4.0)) continue;
        const ty = sampleY(tx, tz) + 0.44;
        if ((ti + si) % 3 !== 2) {
          emitMedianDatePalm(tx, ty, tz, 0.94 + (ti % 3) * 0.08, ti * 1.15, solidList, foliageList);
        } else {
          realisticTrees.push({
            x: tx,
            y: ty,
            z: tz,
            scale: 0.96,
            rotY: ti * 1.7,
            species: (ti + si) % 6 === 5 ? 'bauhinia' : 'camphor',
          });
        }
      }
    }
  }

  /* --------------------------------------------------------------------------
   * C. 广场路步步高天桥正下方 3 根 V 型中墩洁净石座（X=-562,-551.5,-541, Z=-732）
   * -------------------------------------------------------------------------- */
  for (const px of [-562.0, -551.5, -541.0]) {
    const pz = -732.0;
    const py = sampleY(px, pz);
    pushCyl(thinList, 1.55, 1.65, 0.22, 12, px, py + 0.11, pz, 0xb8b4ac);
    pushCyl(thinList, 1.38, 1.48, 0.06, 12, px, py + 0.23, pz, 0xc9c5bc);
  }
  // 天桥下方中央双黄分隔线（连通东西两段）
  {
    const ax = -584;
    const az = -731.9;
    const bx = -526;
    const bz = -731.85;
    const yA = sampleY(ax, az) + MARK_LIFT;
    const yB = sampleY(bx, bz) + MARK_LIFT;
    for (const off of [-0.15, 0.15]) {
      pushStripLocal(buckets.markingYellow, [ax, az], [bx, bz], 0, 1, 0, 1, yA, yB, off, 0.12);
    }
  }

  /* --------------------------------------------------------------------------
   * D. 广场路东段（地王大厦—解放北路 X∈[-525, -315]）：
   *    1) 北侧地王辅道混凝土分隔花墙（Z≈-741.5）
   *    2) 中央白蓝市政金属护栏 + 东端二次过街安全岛（Z≈-731.85）
   *    3) 南侧绿化分车花坛（Z≈-722.15，彻底替代 before-02 裸白混凝土条！）
   * -------------------------------------------------------------------------- */
  {
    // 1) 北侧地王前辅道分隔混凝土花墙（在 r#64 与 r#618 之间，留出广厦路口 X=-415 缺口）
    const northWallSegs = [
      [-523.0, -741.3, -424.0, -741.4],
      [-405.0, -741.4, -376.0, -740.8],
    ];
    for (let i = 0; i < northWallSegs.length; i++) {
      const [ax, az, bx, bz] = northWallSegs[i];
      emitCurbedPlanterSegment({
        ax,
        az,
        bx,
        bz,
        yA: sampleY(ax, az),
        yB: sampleY(bx, bz),
        width: 1.35,
        curbH: 0.50,
        wallThick: 0.24,
        solidList,
        walkableCapPos,
        foliageList,
        shrubStyle: 'clipped',
        seed: 21 + i * 7,
      });
    }

    // 2) 南侧主辅绿化分车花坛（在 r#476 与 r#604/r#611 之间，在广场东通道 X=-462.8 处自然断开）
    const southPlanterSegs = [
      [-524.0, -722.3, -472.0, -722.0],
      [-453.0, -722.0, -402.0, -722.2],
    ];
    for (let i = 0; i < southPlanterSegs.length; i++) {
      const [ax, az, bx, bz] = southPlanterSegs[i];
      emitCurbedPlanterSegment({
        ax,
        az,
        bx,
        bz,
        yA: sampleY(ax, az),
        yB: sampleY(bx, bz),
        width: 1.65,
        curbH: 0.46, // >= 0.44m 严密阻挡车辆与步行穿行
        wallThick: 0.24,
        solidList,
        walkableCapPos,
        foliageList,
        shrubStyle: 'clipped',
        seed: 41 + i * 9,
      });
    }

    // 3) 中央白蓝市政金属护栏（X∈[-523, -330], Z≈-731.85 -> -732.6）+ 贴边双黄实线
    const centerPts = [
      [-523.0, -731.85],
      [-462.0, -731.75],
      [-416.0, -731.90],
      [-366.0, -732.90],
      [-332.0, -733.50],
    ];
    emitMetalCenterGuardrailRun({
      points: centerPts,
      sampleY,
      thinList,
      withPlinth: true,
      withEndBollards: true,
    });
    for (let i = 0; i + 1 < centerPts.length; i++) {
      const a = centerPts[i];
      const b = centerPts[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      const rx = -dz / l;
      const rz = dx / l;
      const yA = sampleY(a[0], a[1]) + MARK_LIFT;
      const yB = sampleY(b[0], b[1]) + MARK_LIFT;
      if (markingCtx && !markingCtx.isLineSpanClearOfCrosswalks(a[0], a[1], b[0], b[1], 0.45, 0.28)) continue;
      for (const off of [-0.36, 0.36]) {
        pushStripLocal(buckets.markingYellow, a, b, rx, rz, rx, rz, yA, yB, off, 0.11);
      }
    }

    // 4) 广场路×解放北路东端「二次过街安全岛」（X∈[-327,-318], Z≈-733.6，黄黑警示斜纹 + 可行走花岗岩台阶岛 + 警示防撞柱）
    const refX = -322.5;
    const refZ = -733.6;
    const refY = sampleY(refX, refZ);
    const refLen = 8.4;
    const refW = 2.0;
    // 安全岛实心外缘石框（高 0.16m，薄台阶）
    pushBox(thinList, refLen, 0.16, 0.20, refX, refY + 0.08, refZ - refW * 0.5 + 0.10, 0xc2beb5);
    pushBox(thinList, refLen, 0.16, 0.20, refX, refY + 0.08, refZ + refW * 0.5 - 0.10, 0xc2beb5);
    pushBox(thinList, 0.24, 0.16, refW, refX - refLen * 0.5 + 0.12, refY + 0.08, refZ, 0xf2be28);
    pushBox(thinList, 0.24, 0.16, refW, refX + refLen * 0.5 - 0.12, refY + 0.08, refZ, 0xf2be28);
    // 可行走岛面
    pushUpQuadLocal(
      walkableCapPos,
      refX - refLen * 0.5, refY + 0.16, refZ - refW * 0.5,
      refX + refLen * 0.5, refY + 0.16, refZ - refW * 0.5,
      refX + refLen * 0.5, refY + 0.16, refZ + refW * 0.5,
      refX - refLen * 0.5, refY + 0.16, refZ + refW * 0.5
    );
    // 岛头黄黑条纹保护柱 + 地面黄色警示导流框
    for (const bx of [refX - refLen * 0.5 + 0.65, refX + refLen * 0.5 - 0.65]) {
      pushCyl(thinList, 0.10, 0.11, 0.78, 8, bx, refY + 0.55, refZ, 0xf4bf2a);
      pushCyl(thinList, 0.108, 0.108, 0.14, 8, bx, refY + 0.72, refZ, 0x22262d);
    }
    pushChevronGoreTriangle(
      buckets.markingYellow,
      refX - refLen * 0.5 - 4.2, refZ,
      refX - refLen * 0.5 - 0.2, refZ - 1.15,
      refX - refLen * 0.5 - 0.2, refZ + 1.15,
      refY + MARK_LIFT + 0.004,
      1.1
    );
  }

  /* --------------------------------------------------------------------------
   * E. 广场路东延/友谊路 r#215、解放北路北段、弯塘路、文昌桥西段：白蓝中央金属护栏 + 混凝土侧护墩
   * -------------------------------------------------------------------------- */
  // 1) 友谊路 r#215 中央白蓝细金属护栏（VR 实景无宽绿化中分带！）
  emitMetalCenterGuardrailRun({
    points: [
      [-274.0, -750.2],
      [-238.7, -771.1],
      [-226.4, -774.6],
      [-179.9, -801.6],
      [-124.0, -847.2],
    ],
    sampleY,
    thinList,
    withPlinth: true,
    withEndBollards: true,
  });

  // 2) 解放北路北段中央白蓝细金属护栏（在 r#1209 与 r#1542 双幅中线之间）
  emitMetalCenterGuardrailRun({
    points: [
      [-288.0, -764.0],
      [-264.0, -812.0],
      [-241.5, -860.0],
    ],
    sampleY,
    thinList,
    withPlinth: true,
    withEndBollards: true,
  });

  // 3) 弯塘路中央白蓝护栏（双幅 r#189 / r#2109 之间，X≈25..116, Z∈[-845,-560]）
  emitMetalCenterGuardrailRun({
    points: [
      [32.5, -838.0],
      [54.2, -780.0],
      [79.0, -716.4],
      [100.5, -656.5],
      [111.6, -619.4],
      [116.4, -579.5],
    ],
    sampleY,
    thinList,
    withPlinth: true,
    withEndBollards: true,
  });

  // 4) 文昌桥西延线（弯塘路以西至三中路口，精准居于北幅 r#216 与南幅 r#1539/r#2096 几何中线）中央白蓝金属护栏
  emitMetalCenterGuardrailRun({
    points: [
      [-205.0, -878.5],
      [-160.0, -872.6],
      [-110.0, -865.8],
      [-88.0, -867.1],
      [-50.0, -870.2],
      [-10.0, -873.5],
    ],
    sampleY,
    thinList,
    withPlinth: true,
    withEndBollards: true,
  });

  // 5) 文昌桥西引道核心段（X∈[18, 124]，对接 WenchangBridge 6 车道桥头）：
  //    - 中轴每 ~5m 精细细分双黄实线（逐点紧贴路面冠顶，彻底杜绝跨坡沉没！）
  //    - 两侧 3D 白色混凝土机非隔离护墩（避让弯塘路 r#2109 丁字口 X<52 与 r#1269 辅道合流口 X>92）
  {
    const wcCenterA = [18.0, -875.8];
    const wcCenterB = [123.5, -886.0];
    const dx = wcCenterB[0] - wcCenterA[0];
    const dz = wcCenterB[1] - wcCenterA[1];
    const l = Math.hypot(dx, dz) || 1;
    const rx = -dz / l;
    const rz = dx / l;
    const subSteps = Math.max(20, Math.ceil(l / 5.0));
    const sampleMarkY = (x, z) => {
      const yRoad = sampleY(x, z);
      const yTerr = terrainSampler ? terrainSampler.sampleMax(x, z) + 0.186 : yRoad;
      return Math.max(yRoad, yTerr) + MARK_LIFT + 0.012;
    };
    for (let s = 0; s < subSteps; s++) {
      const t0 = s / subSteps;
      const t1 = (s + 1) / subSteps;
      const p0 = [wcCenterA[0] + dx * t0, wcCenterA[1] + dz * t0];
      const p1 = [wcCenterA[0] + dx * t1, wcCenterA[1] + dz * t1];
      const y0 = sampleMarkY(p0[0], p0[1]);
      const y1 = sampleMarkY(p1[0], p1[1]);
      for (const off of [-0.16, 0.16]) {
        pushStripLocal(buckets.markingYellow, p0, p1, rx, rz, rx, rz, y0, y1, off, 0.13);
      }
    }

    // 两侧白色混凝土隔离墩：
    // - 南侧起于 X=54（完整让出弯塘路 r#2109 X≈29..52 路口），止于 X=91（完整让出 r#1269 辅道公交分流口 X>92）
    // - 北侧起于 X=24，止于 X=90（完整让出 r#1269 北侧合流口 X>92）
    emitConcreteSideBarrierRun({
      points: [
        [54.0, -867.2],
        [75.0, -869.4],
        [91.0, -871.0],
      ],
      sampleY,
      solidList,
    });
    emitConcreteSideBarrierRun({
      points: [
        [24.0, -889.0],
        [75.0, -893.3],
        [90.0, -894.5],
      ],
      sampleY,
      solidList,
    });

    // 桥头东西向 6 车道直行导向箭头（↑ ↑ ↑ 东行上桥，↓ ↓ ↓ 西行下桥 — 严格校验净空与全局去重）
    const ux = dx / l;
    const uz = dz / l;
    for (const xSpot of [56, 88, 112]) {
      const frac = (xSpot - wcCenterA[0]) / dx;
      const cx = wcCenterA[0] + dx * frac;
      const cz = wcCenterA[1] + dz * frac;
      const yM = sampleY(cx, cz) + MARK_LIFT + 0.004;
      // 中国靠右行驶：向东 (+X) 的右手侧为南 (+Z, rx > 0, rz > 0 => r#613)；向西 (-X) 的右手侧为北 (-Z => r#216/r#1873)
      for (const laneOff of [2.4, 5.6, 8.8]) {
        emitGuardedArrow(
          cx + rx * laneOff,
          yM,
          cz + rz * laneOff,
          ux,
          uz,
          rx,
          rz,
          'straight',
          { otherMargin: 0.45, flankMargin: 0.25, source: 'core_wenchang_eb' }
        );
      }
      for (const laneOff of [2.4, 5.6, 8.8]) {
        emitGuardedArrow(
          cx - rx * laneOff,
          yM,
          cz - rz * laneOff,
          -ux,
          -uz,
          -rx,
          -rz,
          'straight',
          { otherMargin: 0.45, flankMargin: 0.25, source: 'core_wenchang_wb' }
        );
      }
    }

    // 桥头外侧辅道分流白色斜线导流区（位于隔离墩外侧，美化 r#1269 汇流口）
    const gYS = sampleY(108, -872) + MARK_LIFT + 0.004;
    const gYN = sampleY(108, -899) + MARK_LIFT + 0.004;
    pushChevronGoreTriangle(buckets.markingWhite, 98.0, -871.2, 121.0, -870.5, 121.0, -873.5, gYS, 1.8);
    pushChevronGoreTriangle(buckets.markingWhite, 95.0, -897.2, 120.0, -898.2, 120.0, -901.5, gYN, 1.8);
  }

  /* --------------------------------------------------------------------------
   * F. 五一路（人民广场南侧 Z≈-324.4）：低矮修剪绿篱中分带（绝不遮挡人民广场南视廊）
   * -------------------------------------------------------------------------- */
  {
    const wuyiSegs = [
      [-692.0, -323.7, -568.0, -324.3],
      [-532.0, -324.4, -474.0, -324.6],
      [-452.0, -324.6, -372.0, -324.5],
    ];
    for (let i = 0; i < wuyiSegs.length; i++) {
      const [ax0, az0, bx0, bz0] = wuyiSegs[i];
      const dx = bx0 - ax0;
      const dz = bz0 - az0;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 2.0) continue;
      const ux = dx / segLen;
      const uz = dz / segLen;
      const step = 4.0;
      let runStart = null;
      let runEnd = null;
      let subIdx = 0;
      const flushWuyiPlanter = () => {
        if (!runStart || !runEnd) return;
        const rLen = Math.hypot(runEnd[0] - runStart[0], runEnd[1] - runStart[1]);
        if (rLen >= 6.0) {
          emitCurbedPlanterSegment({
            ax: runStart[0],
            az: runStart[1],
            bx: runEnd[0],
            bz: runEnd[1],
            yA: sampleY(runStart[0], runStart[1]),
            yB: sampleY(runEnd[0], runEnd[1]),
            width: 1.5,
            curbH: 0.44, // >= 0.44m 严密阻挡车辆与步行穿行
            wallThick: 0.22,
            solidList,
            walkableCapPos,
            foliageList,
            shrubStyle: 'low',
            seed: 77 + i * 5 + subIdx++,
          });
        }
        runStart = null;
        runEnd = null;
      };
      for (let d = 0; d <= segLen; d += step) {
        const clamped = Math.min(segLen, d);
        const px = ax0 + ux * clamped;
        const pz = az0 + uz * clamped;
        if (roadGuard.isMedianBlockedByCrossingRoad(px, pz, ux, uz, '五一路', 1.8)) {
          flushWuyiPlanter();
          continue;
        }
        if (!runStart) runStart = [px, pz];
        runEnd = [px, pz];
      }
      flushWuyiPlanter();
    }
  }

  /* --------------------------------------------------------------------------
   * G. 广场路 × 解放北路 × 友谊路（r#215）VR 实景多向渠化路口精修
   *    对标 vr_ref_guangchang_jiefang_junction.png：
   *    - 4 向精细多车道转向箭头（↰ ↑ ↑ ↱）
   *    - 路口内白色虚线「待行区」引导框
   *    - 东北分流白色斜线导流区 + 三角绿化岛（解放北路北 vs 友谊路 r#215）
   *    - 西南博物馆转角绿篱红叶花坛岛 + 邮政大厦/地王转角白色人行护栏
   * -------------------------------------------------------------------------- */
  {
    const jY = sampleY(-304, -736) + MARK_LIFT + 0.005;

    // 1) 广场路东行逼近解放北路（严格对齐 r#612 真实 3 车道中心，距 -322 斑马线上游 18–34m，零压虚线零压斑马线！）
    const gcApproachRoad = groundRoads.find(
      (r) => r.name === '广场路' && r.coreProfile?.oneWay && r.pts?.length >= 2 &&
        r.pts[0][0] >= -372 && r.pts[0][0] <= -358 && r.pts[0][1] >= -730 && r.pts[0][1] <= -718
    );
    if (gcApproachRoad) {
      const hw = gcApproachRoad.width * 0.5;
      const usableHalf = hw - 0.35;
      const lanes = gcApproachRoad.coreProfile.lanes || 3;
      const laneW = (usableHalf * 2) / lanes;
      const types = ['left', 'straight', 'straight_right'];
      for (const d of [14, 29]) {
        const sp = samplePolylineAt(gcApproachRoad.pts, d);
        if (!sp) continue;
        const yP = sampleY(sp.x, sp.z) + MARK_LIFT + 0.005;
        for (let li = 0; li < lanes; li++) {
          const off = -usableHalf + (li + 0.5) * laneW;
          emitGuardedArrow(
            sp.x + sp.rx * off, yP, sp.z + sp.rz * off,
            sp.fx, sp.fz, sp.rx, sp.rz,
            types[Math.min(li, types.length - 1)],
            { roadId: gcApproachRoad.id, laneW, latOff: off, source: 'core_gc_eb_approach' }
          );
        }
      }
    }

    // 广场路东行中段（r#476 主幅 2 车道 & r#604/611 辅道 2 车道 — 精确落在真实车道中心）
    for (const r of groundRoads) {
      if (r.name !== '广场路' || !r.coreProfile?.oneWay || !r.pts || r.pts.length < 2) continue;
      const p0 = r.pts[0];
      const pN = r.pts[r.pts.length - 1];
      const dxR = pN[0] - p0[0];
      let totLen = 0;
      for (let i = 1; i < r.pts.length; i++) totLen += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
      if (totLen < 45) continue;
      const isEastMainEB = dxR > 40 && p0[0] >= -538 && p0[0] <= -520 && p0[1] > -733 && p0[1] <= -722;
      const isEastAuxEB = dxR > 35 && p0[0] >= -538 && p0[0] <= -455 && p0[1] > -722 && p0[1] <= -712;
      const isWestMainWB = dxR < -40 && p0[0] >= -640 && p0[0] <= -570 && p0[1] <= -735;
      if (!isEastMainEB && !isEastAuxEB && !isWestMainWB) continue;
      const hw = r.width * 0.5;
      const lanes = r.coreProfile.lanes || 2;
      const bikeInset = Math.min(2.15, Math.max(1.55, hw * 0.22));
      const minOff = -(hw - (r.coreProfile.outerBikeLineSide === -1 ? bikeInset : 0.35));
      const maxOff = hw - (r.coreProfile.outerBikeLineSide === 1 ? bikeInset : 0.35);
      const laneW = Math.max(1.8, (maxOff - minOff) / lanes);
      const ds = totLen > 120 ? [38, totLen * 0.55, totLen - 34] : [totLen * 0.48];
      const types = lanes >= 3 ? ['straight_left', 'straight', 'straight_right'] : ['straight_left', 'straight'];
      for (const d of ds) {
        const sp = samplePolylineAt(r.pts, d);
        if (!sp) continue;
        const yP = sampleY(sp.x, sp.z) + MARK_LIFT + 0.005;
        for (let li = 0; li < lanes; li++) {
          const off = minOff + (li + 0.5) * laneW;
          emitGuardedArrow(
            sp.x + sp.rx * off, yP, sp.z + sp.rz * off,
            sp.fx, sp.fz, sp.rx, sp.rz,
            isEastAuxEB ? 'straight_right' : types[Math.min(li, types.length - 1)],
            { roadId: r.id, laneW, latOff: off, otherMargin: 0.65, flankMargin: 0.35, source: 'core_gc_mid' }
          );
        }
      }
    }

    // 2) 解放北路北行（r#1850）：已交由 RoadNetworkLayer.emitChineseCrosswalkApproachMarkings 按 computeTwoWayLaneLayout
    //    在真实 2 条机动车道中心（+1.76m / +4.64m）精准落位箭头与人行横道菱形，彻底根治原硬编码偏移压非机动车道线与人行道！

    // 3) 友谊路 r#215 东北行与西南行 4 车道箭头（严格沿实际折线 + computeTwoWayLaneLayout 真实车道中心，零压西侧黄线！）
    const youyiRoad = groundRoads.find(
      (r) => !r.name && r.coreProfile && !r.coreProfile.oneWay && r.coreProfile.lanesPerDir === 4 && r.width >= 20
    );
    if (youyiRoad && youyiRoad.pts && youyiRoad.pts.length >= 2) {
      let totLen = 0;
      for (let i = 1; i < youyiRoad.pts.length; i++) {
        totLen += Math.hypot(youyiRoad.pts[i][0] - youyiRoad.pts[i - 1][0], youyiRoad.pts[i][1] - youyiRoad.pts[i - 1][1]);
      }
      const layoutPos = markingCtx ? markingCtx.computeTwoWayLaneLayout(youyiRoad, 1) : { centerOffs: [1.75, 4.14, 6.53, 8.92], laneW: 2.39 };
      const layoutNeg = markingCtx ? markingCtx.computeTwoWayLaneLayout(youyiRoad, -1) : { centerOffs: [1.52, 3.47, 5.42, 7.37], laneW: 1.95 };
      const types = ['left', 'straight', 'straight', 'right'];
      for (const frac of [0.22, 0.56, 0.80]) {
        const sp = samplePolylineAt(youyiRoad.pts, totLen * frac);
        if (!sp) continue;
        const yP = sampleY(sp.x, sp.z) + MARK_LIFT + 0.005;
        for (let li = 0; li < layoutPos.centerOffs.length; li++) {
          const off = layoutPos.centerOffs[li];
          emitGuardedArrow(
            sp.x + sp.rx * off, yP, sp.z + sp.rz * off,
            sp.fx, sp.fz, sp.rx, sp.rz,
            types[Math.min(li, types.length - 1)],
            { roadId: youyiRoad.id, laneW: layoutPos.laneW, latOff: off, source: 'core_youyi_ne' }
          );
        }
        for (let li = 0; li < layoutNeg.centerOffs.length; li++) {
          const off = layoutNeg.centerOffs[li];
          emitGuardedArrow(
            sp.x - sp.rx * off, yP, sp.z - sp.rz * off,
            -sp.fx, -sp.fz, -sp.rx, -sp.rz,
            types[Math.min(li, types.length - 1)],
            { roadId: youyiRoad.id, laneW: layoutNeg.laneW, latOff: off, source: 'core_youyi_sw' }
          );
        }
      }
    }

    // 4) 广场路 × 解放北路 路口内白色虚线「待行区」引导框 + 东北分流白色斜线导流区
    pushWaitingBoxMarkings(buckets.markingWhite, -308.5, -728.5, 0.98, -0.18, 8.5, 5.8, jY);
    pushWaitingBoxMarkings(buckets.markingWhite, -309.5, -740.0, 0.34, -0.94, 7.5, 5.2, jY);
    pushChevronGoreTriangle(buckets.markingWhite, -286.0, -752.0, -274.0, -764.0, -280.0, -772.0, jY, 1.45);

    // 5) 解放北路北段与友谊路分叉口三角绿化花坛岛（匹配 vr_ref_guangchang_jiefang_junction.png）
    emitCurbedPlanterSegment({
      ax: -278.0,
      az: -766.0,
      bx: -268.0,
      bz: -782.0,
      yA: sampleY(-278, -766),
      yB: sampleY(-268, -782),
      width: 2.6,
      curbH: 0.46, // >= 0.44m 实心阻挡
      wallThick: 0.22,
      solidList,
      walkableCapPos,
      foliageList,
      shrubStyle: 'clipped',
      seed: 91,
    });

    // 6) 西南博物馆转角绿篱红叶小花坛（远离博物馆东入口广场，紧贴路口人行道外缘）
    emitCurbedPlanterSegment({
      ax: -332.5,
      az: -713.0,
      bx: -322.0,
      bz: -710.0,
      yA: sampleY(-332.5, -713.0),
      yB: sampleY(-322.0, -710.0),
      width: 2.2,
      curbH: 0.44, // >= 0.44m 实心阻挡
      wallThick: 0.22,
      solidList,
      walkableCapPos,
      foliageList,
      shrubStyle: 'clipped',
      seed: 102,
    });

    // 7) 广场路×解放北路转角白色人行护栏（邮政大厦南缘 + 地王东南缘，避开全部斑马线口）
    emitMetalCenterGuardrailRun({
      points: [
        [-362.0, -750.2],
        [-334.0, -749.2],
      ],
      sampleY,
      thinList,
      withPlinth: false,
      withEndBollards: false,
      pedestrianStyle: true,
    });
    emitMetalCenterGuardrailRun({
      points: [
        [-286.0, -726.0],
        [-272.0, -734.5],
      ],
      sampleY,
      thinList,
      withPlinth: false,
      withEndBollards: false,
      pedestrianStyle: true,
    });
  }

  /* --------------------------------------------------------------------------
   * H. 6 座真实柳州目的地交通蓝龙门悬臂指路牌（单 Draw Call 贴图合批）
   * -------------------------------------------------------------------------- */
  const gantrySpecs = [
    // 1) 广场路东行（Shot 2 正前方 36m！立柱稳坐南侧绿化花坛中轴，悬臂向北横跨 r#476 东行主道）
    { x: -474.0, z: -722.0, armDirX: 0.0, armDirZ: -1.0, armLen: 6.4, panelW: 5.0, panelH: 1.72, panelRow: 0 },
    // 2) 广场路东行近解放北路口（南侧人行道立柱，悬臂向北横跨展宽 3 车道）
    { x: -350.0, z: -714.0, armDirX: 0.0, armDirZ: -1.0, armLen: 6.6, panelW: 5.0, panelH: 1.72, panelRow: 0 },
    // 3) 广场路西行（步步高广场前，立柱坐于宽中分带，悬臂向北横跨西行 3 车道）
    { x: -618.0, z: -732.1, armDirX: 0.0, armDirZ: -1.0, armLen: 6.8, panelW: 5.2, panelH: 1.76, panelRow: 1 },
    // 4) 友谊路 r#215 东北行（东侧路缘立柱，悬臂向西北横跨 4 车道指向文昌大桥）
    { x: -195.0, z: -782.0, armDirX: -0.55, armDirZ: -0.83, armLen: 6.6, panelW: 5.0, panelH: 1.72, panelRow: 2 },
    // 5) 文昌桥西引道东行上桥前（立柱稳坐 r#1269 辅道南侧 3.0m 宽阔人行坪上，100% 避开公交分流车道与云轨桥墩；9.0m 双桁架悬臂越过辅道横跨主道！）
    { x: 114.0, z: -868.6, armDirX: -0.095, armDirZ: -0.995, armLen: 9.0, panelW: 4.8, panelH: 1.68, panelRow: 2 },
    // 6) 文昌桥西引道西行下桥处（北外侧人行道立柱，悬臂向南横跨西行 3 车道指向广场路/柳州博物馆）
    { x: 64.0, z: -894.8, armDirX: 0.095, armDirZ: 0.995, armLen: 7.4, panelW: 5.2, panelH: 1.76, panelRow: 3 },
  ];
  for (const gs of gantrySpecs) {
    const resolved = roadGuard.resolveCantileverGantry(gs.x, gs.z, gs.armDirX, gs.armDirZ, gs.armLen, 0.75);
    if (!resolved) continue;
    emitCoreAxisGantrySign({
      ...gs,
      x: resolved.x,
      z: resolved.z,
      armLen: resolved.armLen,
      y: sampleY(resolved.x, resolved.z),
      thinList,
      overheadList,
      panelMeshesData,
    });
  }

  /* --------------------------------------------------------------------------
   * I. 统一低 Draw Call 合批装配与严格 Collision Contract 标记
   * -------------------------------------------------------------------------- */
  const upgradeGroup = new THREE.Group();
  upgradeGroup.name = 'CoreAxisRoadUpgradeGroup';
  const extraObstacles = [];

  const solidMat = createClaySyncedVertexMaterial(materialLib, { roughness: 0.80, metalness: 0.06, clayHex: 0xd6d1c7 });
  const thinMat = createClaySyncedVertexMaterial(materialLib, { roughness: 0.48, metalness: 0.22, clayHex: 0xdfe2e7 });
  const foliageMat = createClaySyncedVertexMaterial(materialLib, { roughness: 0.88, metalness: 0.0, clayHex: 0xc8cdc2 });

  // 1) 实心竖向设施（花岗岩花坛壁 / 混凝土隔离墩 / 棕榈与香樟树干）
  const solidGeo = mergeWithVertexColors(solidList, { name: 'CoreAxisSolidObstacles_Geo' });
  if (solidGeo) {
    const mesh = new THREE.Mesh(solidGeo, solidMat);
    mesh.name = 'CoreAxisSolidObstacles';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = true;
    mesh.userData.extraObstacle = true;
    mesh.userData.walkable = false;
    upgradeGroup.add(mesh);
    extraObstacles.push(mesh);
  }

  // 2) 薄金属护栏 / 人行护栏 / 防撞警示柱 / 龙门立柱
  const thinGeo = mergeWithVertexColors(thinList, { name: 'CoreAxisThinBarriers_Geo' });
  if (thinGeo) {
    const mesh = new THREE.Mesh(thinGeo, thinMat);
    mesh.name = 'CoreAxisThinBarriers';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = true;
    mesh.userData.isThinBarrier = true;
    mesh.userData.extraObstacle = true;
    mesh.userData.walkable = false;
    mesh.userData.cullDetail = true;
    upgradeGroup.add(mesh);
    extraObstacles.push(mesh);
  }

  // 3) 高空龙门悬臂钢桁架（y >= 6.1m 净空）
  const overheadGeo = mergeWithVertexColors(overheadList, { name: 'CoreAxisGantryOverheads_Geo' });
  if (overheadGeo) {
    const mesh = new THREE.Mesh(overheadGeo, thinMat);
    mesh.name = 'CoreAxisGantryOverheads';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = false; // collision-allow-passthrough: overhead gantry steel trusses at y >= 6.1m
    upgradeGroup.add(mesh);
  }

  // 4) 绿化带修剪灌木与树冠（无碰撞遮挡）
  const foliageGeo = mergeWithVertexColors(foliageList, { name: 'CoreAxisMedianFoliage_Geo' });
  if (foliageGeo) {
    const mesh = new THREE.Mesh(foliageGeo, foliageMat);
    mesh.name = 'CoreAxisMedianFoliage';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.obstacle = false; // collision-allow-passthrough: foliage canopies and ornamental shrub crowns
    mesh.userData.cullDetail = true;
    upgradeGroup.add(mesh);
  }

  // 5) 宽花坛顶面 & 二次过街安全岛可行走顶板（匹配 WorldCollision GROUND_ROAD_WALKABLE_NAME_RE！）
  if (walkableCapPos.length > 0) {
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(walkableCapPos, 3));
    capGeo.computeVertexNormals();
    const vCount = walkableCapPos.length / 3;
    const uvs = new Float32Array(vCount * 2);
    for (let i = 0; i < vCount; i++) {
      uvs[i * 2] = walkableCapPos[i * 3] * 0.35;
      uvs[i * 2 + 1] = walkableCapPos[i * 3 + 2] * 0.35;
    }
    capGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const capMesh = new THREE.Mesh(capGeo, materialLib.get('roadSidewalk'));
    capMesh.name = 'RaisedSidewalks3D_CoreAxisWalkableCaps';
    capMesh.castShadow = false;
    capMesh.receiveShadow = true;
    capMesh.userData.walkable = true;
    capMesh.userData.obstacle = false;
    capMesh.userData.skipAnimeOutline = true;
    upgradeGroup.add(capMesh);
  }

  const treeGroves = mountRealisticTreeGroves(upgradeGroup, realisticTrees, {
    prefix: 'CoreAxisMedianTrees',
    materialLib,
  });
  for (const m of treeGroves.extraObstacles) extraObstacles.push(m);

  // 6) 真实柳州目的地交通蓝龙门贴图面板（1 Draw Call）
  const panelsMesh = buildCoreAxisGantryPanelsMesh(panelMeshesData, materialLib);
  if (panelsMesh) {
    upgradeGroup.add(panelsMesh);
  }

  const zoneBox = new THREE.Box3();
  upgradeGroup.traverse((obj) => {
    if ((obj.isMesh || obj.isInstancedMesh) && obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox && !obj.geometry.boundingBox.isEmpty()) {
        zoneBox.union(obj.geometry.boundingBox);
      }
    }
  });
  if (!zoneBox.isEmpty()) {
    upgradeGroup.userData.zoneCullBounds = {
      minX: Math.floor(zoneBox.min.x),
      maxX: Math.ceil(zoneBox.max.x),
      minZ: Math.floor(zoneBox.min.z),
      maxZ: Math.ceil(zoneBox.max.z),
    };
  }

  group.add(upgradeGroup);
  return {
    upgradeGroup,
    extraObstacles,
    stats: {
      solidParts: solidList.length,
      thinParts: thinList.length,
      overheadParts: overheadList.length,
      foliageParts: foliageList.length,
      gantryCount: gantrySpecs.length,
    },
  };
}
