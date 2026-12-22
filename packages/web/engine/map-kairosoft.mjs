/**
 * Antigravity Pixel Office v0.4 — Ultra-Compact Sidecar-Optimized Studio Floorplan (12 x 7)
 * Space-saving & Zero-Clipping design:
 * - 33% smaller floor area (84 tiles vs 126) -> ~1.35x larger, crystal-clear characters inside narrow aux_pane!
 * - Removed ALL non-interactive filler props (0 potted plants, 0 planter dividers, 0 water cooler, 0 boxes, 0 beanbag, 0 credenza)
 * - Explicit multi-tile collision footprints (blockedTiles) so A* NEVER walks through sofas, desks, or counters
 * - Dedicated slacking scenario for EVERY SINGLE ROLE (7 employees + 2 NPCs)
 * - Elastic spare desk (desk_dev_2) only spawns when 7+ real agents are simultaneously active
 */

export const MAP_W = 12;
export const MAP_H = 7;

export const STATIONS = {
  // Zone 1: Compact 3x3 Glass Orchestrator Room (gx 0..2, gy 0..2)
  manager_whiteboard: { gx: 1.72, gy: 0.72, seatGx: 1.72, seatGy: 0.72, facing: 1, deskId: null, seated: false, zone: 'orchestrator' },
  manager_pair_desk:  { gx: 1.55, gy: 2.02, seatGx: 1.05, seatGy: 1.94, facing: 0, deskId: 'desk_pair', seated: true, zone: 'orchestrator' },

  // Zone 3: Compact Open Dev Floor (spacious 2 rows, >=2.2 tile clearance, wide central aisle at gy=3.6!)
  desk_research:      { gx: 4.25, gy: 2.25, seatGx: 3.75, seatGy: 2.17, facing: 0, deskId: 'desk_research', seated: true, zone: 'dev' },
  desk_qa:            { gx: 6.45, gy: 2.25, seatGx: 5.95, seatGy: 2.17, facing: 0, deskId: 'desk_qa', seated: true, zone: 'dev' },
  desk_pm:            { gx: 8.45, gy: 2.25, seatGx: 7.95, seatGy: 2.17, facing: 0, deskId: 'desk_pm', seated: true, zone: 'dev' },

  desk_dev_1:         { gx: 4.35, gy: 5.45, seatGx: 3.85, seatGy: 5.37, facing: 0, deskId: 'desk_dev_1', seated: true, zone: 'dev' },
  desk_design:        { gx: 6.75, gy: 5.45, seatGx: 6.25, seatGy: 5.37, facing: 0, deskId: 'desk_design', seated: true, zone: 'dev' },
  // Elastic spare desk (only rendered if Swarm / 7+ real agents occupy it!)
  desk_dev_2:         { gx: 8.65, gy: 5.45, seatGx: 8.15, seatGy: 5.37, facing: 0, deskId: 'desk_dev_2', seated: true, elastic: true, zone: 'dev' },
};

export const ROLE_TO_STATION = {
  tech_lead: 'manager_whiteboard',
  pair_executor: 'manager_pair_desk',
  researcher: 'desk_research',
  qa_tester: 'desk_qa',
  pm_monitor: 'desk_pm',
  dev_worker: 'desk_dev_1',
  designer: 'desk_design',
};

export const SPARE_STATIONS = ['desk_dev_2', 'desk_pm', 'desk_research', 'desk_qa', 'desk_dev_1', 'desk_design'];

// Every single role has a clear, purposeful slacking spot tied to an interactive landmark!
// Facing is always SE (0) or SW (1) so standing avatars ALWAYS use two-feet-planted *_stand.png!
export const SLACK_SPOTS = [
  { id: 'music_corner',     gx: 1.75,  gy: 5.15, facing: 0, seated: false, kind: 'music',     icon: '🎵', label: '黑胶角戴耳机听歌' },
  // Right up against the Red Espresso Bar counter front (espresso_bar @ 10.05, 0.90)!
  { id: 'espresso_brew',    gx: 9.88,  gy: 1.70, facing: 0, seated: false, kind: 'espresso',  icon: '☕', label: '吧台冲意式手冲' },
  // Deeply seated & widely separated (~30px apart!) inside BOTH tangerine sofa cushions (sofa_main @ 9.85, 4.05)!
  { id: 'sofa_left',        gx: 9.76,  gy: 4.56, facing: 0, seated: true,  kind: 'sofa',      icon: '🛋️', label: '暖橙沙发放松中' },
  { id: 'sofa_right',       gx: 9.94,  gy: 3.56, facing: 0, seated: true,  kind: 'sofa',      icon: '🧋', label: '沙发靠抱枕摸鱼' },
  { id: 'bookshelf_browse', gx: 3.45,  gy: 1.32, facing: 0, seated: false, kind: 'bookshelf', icon: '📖', label: '书架捧书翻页' },
  // Positioned right beside pc_tower (4.68, 0.38) so qa_tester's petting hand reaches directly onto office_cat!
  { id: 'cat_watch',        gx: 4.62,  gy: 0.70, facing: 0, seated: false, kind: 'cat_watch', icon: '🐱', label: '机房伸手撸胖橘猫' },
  { id: 'espresso_chat',    gx: 10.68, gy: 1.68, facing: 1, seated: false, kind: 'espresso',  icon: '☕', label: '吧台端咖啡啜饮' },
];

export const ROLE_PREFERRED_SLACK = {
  tech_lead: 'espresso_brew',
  pair_executor: 'sofa_left',
  pm_monitor: 'sofa_right',
  designer: 'music_corner',
  researcher: 'bookshelf_browse',
  qa_tester: 'cat_watch',
  dev_worker: 'espresso_chat',
};

// Restrict each role's slacking spots strictly to spots where they have a REAL animated action sprite!
export const ROLE_ALLOWED_SLACK_SPOTS = {
  tech_lead: ['espresso_brew', 'sofa_left', 'sofa_right'],
  dev_worker: ['espresso_chat', 'sofa_left', 'sofa_right'],
  researcher: ['bookshelf_browse', 'sofa_left', 'sofa_right'],
  qa_tester: ['cat_watch', 'sofa_left', 'sofa_right'],
  pair_executor: ['sofa_left', 'sofa_right'],
  pm_monitor: ['sofa_right', 'sofa_left'],
  designer: ['music_corner'],
};

export const BEAR_WAYPOINTS = [
  { gx: 8.2, gy: 3.6 },
  { gx: 6.2, gy: 3.6 },
  { gx: 3.2, gy: 3.6 },
  { gx: 2.2, gy: 4.4 },
  { gx: 2.4, gy: 5.4 },
  { gx: 5.0, gy: 3.6 },
  { gx: 8.0, gy: 4.4 },
];

export const OFFICE_CAT_POS = { gx: 4.68, gy: 0.40 };

export const RUGS = [
  { id: 'rug_manager', gx0: 0.25, gy0: 0.45, gx1: 2.35, gy1: 2.4,  fill: '#cfd9e3', border: '#9fb1c4', pattern: 'weave' },
  { id: 'rug_vinyl',   gx0: 0.35, gy0: 4.35, gx1: 2.55, gy1: 6.45, fill: '#2d3340', border: '#50596c', pattern: 'geo' },
  { id: 'rug_dev',     gx0: 3.4,  gy0: 3.45, gx1: 8.4,  gy1: 4.15, fill: '#dfbe93', border: '#c49b68', pattern: 'runner' },
  { id: 'rug_lounge',  gx0: 8.95, gy0: 3.45, gx1: 11.45, gy1: 6.15, fill: '#f3d5a5', border: '#d9a15b', pattern: 'warm' },
];

/**
 * Interactive-Only Studio Furniture with EXPLICIT multi-tile collision footprints (zero clipping!).
 */
export const FURNITURE = [
  // --- Zone 1: Compact 3x3 Glass Orchestrator Room ---
  { id: 'desk_pair', type: 'desk', gx: 1.55, gy: 2.02, solid: true, blockedTiles: [[1, 2], [2, 2]], variant: 'dual', roleHint: 'pair_executor' },

  // Flush 3x3 glass partition: left wall meets (0, 2) -> gy_edge=2.5; back wall meets (3, 0) -> gx_edge=2.5; open doorway at gy=1!
  { id: 'glass_r0', type: 'glass_v', gx: 3.0, gy: 0.0, solid: true, blockedTiles: [[3, 0]] },
  { id: 'glass_r2', type: 'glass_v', gx: 3.0, gy: 2.0, solid: true, blockedTiles: [[3, 2]] },
  { id: 'glass_f0', type: 'glass_h', gx: 0.0, gy: 2.0, solid: false },
  { id: 'glass_f1', type: 'glass_h', gx: 1.0, gy: 2.0, solid: false },
  { id: 'glass_f2', type: 'glass_h', gx: 2.0, gy: 2.0, solid: false },

  // --- Zone 2: Compact Vinyl Listening Corner (Bottom-Left) ---
  { id: 'vinyl_console', type: 'vinyl_console', gx: 0.85, gy: 5.55, solid: true, blockedTiles: [[0, 5], [1, 5], [0, 6], [1, 6]] },
  { id: 'speaker_r',     type: 'speaker',       gx: 1.95, gy: 6.20, solid: true, blockedTiles: [[2, 6]] },

  // --- Zone 3: Back Wall Tech & Bookshelf Landmarks ---
  { id: 'bookshelf',   type: 'bookshelf',   gx: 3.55, gy: 0.36, solid: true, blockedTiles: [[3, 0], [4, 0]] },
  { id: 'pc_tower',    type: 'pc_tower',    gx: 4.68, gy: 0.38, solid: true, blockedTiles: [[5, 0]] },
  { id: 'server_rack', type: 'server_rack', gx: 5.75, gy: 0.38, solid: true, blockedTiles: [[6, 0]] },

  // --- Zone 3: 5 Core Workstations (+1 elastic Swarm desk) with generous aisle spacing ---
  { id: 'desk_research', type: 'desk', gx: 4.25, gy: 2.25, solid: true, blockedTiles: [[4, 2], [5, 2]], variant: 'dual',   roleHint: 'researcher' },
  { id: 'desk_qa',       type: 'desk', gx: 6.45, gy: 2.25, solid: true, blockedTiles: [[6, 2], [7, 2]], variant: 'dual',   roleHint: 'qa_tester' },
  { id: 'desk_pm',       type: 'desk', gx: 8.45, gy: 2.25, solid: true, blockedTiles: [[8, 2]],         variant: 'dual',   roleHint: 'pm_monitor' },

  { id: 'desk_dev_1',    type: 'desk', gx: 4.35, gy: 5.45, solid: true, blockedTiles: [[4, 5], [5, 5]], variant: 'dual',   roleHint: 'dev_worker' },
  { id: 'desk_design',   type: 'desk', gx: 6.75, gy: 5.45, solid: true, blockedTiles: [[6, 5], [7, 5]], variant: 'design', roleHint: 'designer' },
  { id: 'desk_dev_2',    type: 'desk', gx: 8.65, gy: 5.45, solid: true, blockedTiles: [[8, 5]],         variant: 'dual',   elastic: true, roleHint: 'dev_worker' },

  // --- Zone 4: Compact Espresso Bar & Tangerine Sofa Lounge (Right, sofa shifted up-left!) ---
  { id: 'espresso_bar', type: 'espresso_counter', gx: 10.05, gy: 0.90, solid: true, blockedTiles: [[9, 0], [10, 0], [11, 0], [10, 1]] },
  { id: 'sofa_main',    type: 'sofa',             gx: 9.85,  gy: 4.05, solid: true, blockedTiles: [[9, 4], [10, 4], [9, 5], [10, 5]] },
  { id: 'coffee_table', type: 'coffee_table',     gx: 10.65, gy: 5.15, solid: true, blockedTiles: [[10, 5], [11, 5], [11, 6]] },
];

export function buildBlockedSet(includeElastic = false) {
  const blocked = new Set();
  for (const f of FURNITURE) {
    if (!f.solid) continue;
    if (f.elastic && !includeElastic) continue;
    if (Array.isArray(f.blockedTiles)) {
      for (const [bx, by] of f.blockedTiles) blocked.add(`${bx},${by}`);
    } else {
      blocked.add(`${Math.round(f.gx)},${Math.round(f.gy)}`);
    }
  }
  // Front glass wall along gy=2.5 blocks direct cross-through; forces routing through doorway at (2,1)->(3,1)!
  blocked.add('0,2');
  blocked.add('1,2');
  blocked.add('2,2');
  return blocked;
}

export function getFloorZone(gx, gy) {
  if (gx <= 2 && gy <= 2) return 'orchestrator';
  if (gx >= 9) return 'lounge';
  return 'dev';
}
