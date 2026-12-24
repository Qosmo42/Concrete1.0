import * as THREE from 'three';
import { REST_BED, REST_TABLE, REST_STOOL, REST_RECLINE } from '../net/NetSyncFlags.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  SEGMENTS,
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
  createBlobShadow,
  applySkyBounce,
  safeDisposeInstance,
} from './ProceduralAssetUtils.js';
import {
  getOutfitDef,
  getBackpackDef,
  getHandheldDef,
  resolveSchoolUniformTheme,
} from './WardrobeCatalog.js';
import { getCocktailById } from '../game/BarCocktailCatalog.js';
import {
  createCocktail3D,
  createDJHeadphones3D,
} from '../game/BarGlass3DFactory.js';

/**
 * 街头风原创角色（StreetAvatar）— 联机无损合批瘦身版（docs/MULTIPLAYER_ASSET_SPEC.md）
 *
 * - 外观 100% 保持原貌：反戴棒球帽 + 宽松连帽卫衣 + 坎肩夹克 + 工装裤（侧袋）+ 高帮球鞋 + 斜挎包 + 银链
 * - 底层合批与缓存：
 *   * 4 块共享 SkinnedMesh（upperBody / legs / armL / armR）+ 1 块表情切换 faceMesh = 默认 5 可见 Mesh（<= 8）
 *   * RoundedBoxGeometry 分段降至 SEGMENTS.roundedBoxSmall (1)，极小饰件用 BoxGeometry，总面数 <= 4,500
 *   * 全身共享 1 份带 vertexColors 的动漫三渲二材质（+ 共享 blobShadow 材质，总材质 <= 2）
 *   * 模块级原型缓存池（getOrCreateCached）：同款 look 二次实例化零重复建模、完全复用 BufferGeometry & Material
 *   * 支持 LOD0（upperBody + legs 2 块主轮廓投阴影）/ LOD1（关阴影 + 切脚底 BlobShadow 贴片 + 藏面部细节）
 *   * 完整保留 16 关节程序化骨骼动画、全部 10 种表情 + 眨眼 + 气泡 + 道具（碗筷/手机）及全部第一人称显隐接口
 */

export const EYE_STYLES = Object.freeze([
  Object.freeze({ id: 'bright', label: '元气亮眼' }),
  Object.freeze({ id: 'almond', label: '温柔杏眼' }),
  Object.freeze({ id: 'sharp', label: '酷飒挑眼' }),
  Object.freeze({ id: 'sleepy', label: '慵懒半眯' }),
  Object.freeze({ id: 'smile', label: '弯弯笑眼' }),
  Object.freeze({ id: 'dot', label: '呆萌豆豆' }),
]);

export const EYE_COLOR_SWATCHES = Object.freeze([
  Object.freeze({ hex: 0x1a1720, label: '曜石黑' }),
  Object.freeze({ hex: 0x5c3624, label: '琥珀茶' }),
  Object.freeze({ hex: 0x1d7a6e, label: '柳江青' }),
  Object.freeze({ hex: 0x2d6699, label: '湖水蓝' }),
  Object.freeze({ hex: 0x6e478a, label: '紫荆紫' }),
  Object.freeze({ hex: 0xa63a50, label: '玫瑰红' }),
  Object.freeze({ hex: 0x466d3e, label: '橄榄绿' }),
  Object.freeze({ hex: 0xb88628, label: '鎏金琥珀' }),
]);

export const BROW_STYLES = Object.freeze([
  Object.freeze({ id: 'natural', label: '自然平眉' }),
  Object.freeze({ id: 'sword', label: '飒爽剑眉' }),
  Object.freeze({ id: 'arch', label: '温柔弯眉' }),
  Object.freeze({ id: 'short', label: '呆萌短眉' }),
]);

export const MOUTH_STYLES = Object.freeze([
  Object.freeze({ id: 'smile', label: '元气浅笑' }),
  Object.freeze({ id: 'cool', label: '酷冷一字' }),
  Object.freeze({ id: 'cat', label: '俏皮猫嘴' }),
  Object.freeze({ id: 'smirk', label: '自信斜笑' }),
]);

export const FACE_MARKS = Object.freeze([
  Object.freeze({ id: 'none', label: '无' }),
  Object.freeze({ id: 'blush', label: '浅粉腮红' }),
  Object.freeze({ id: 'freckles', label: '元气雀斑' }),
  Object.freeze({ id: 'mole', label: '眼下泪痣' }),
  Object.freeze({ id: 'bandaid', label: '街头创可贴' }),
]);

export const ACCESSORY_STYLES = Object.freeze([
  Object.freeze({ id: 'none', label: '无' }),
  Object.freeze({ id: 'round_glasses', label: '复古圆镜' }),
  Object.freeze({ id: 'square_glasses', label: '黑框潮镜' }),
  Object.freeze({ id: 'sunglasses', label: '酷黑墨镜' }),
  Object.freeze({ id: 'headphones', label: '挂脖耳机' }),
  Object.freeze({ id: 'mask', label: '街头黑口罩' }),
]);

export const TOP_STYLES = Object.freeze([
  Object.freeze({ id: 'street_vest', label: '卫衣坎肩' }),
  Object.freeze({ id: 'clean_tee', label: '清爽T恤' }),
  Object.freeze({ id: 'varsity', label: '学院棒球服' }),
  Object.freeze({ id: 'cardigan', label: '针织开衫' }),
  Object.freeze({ id: 'guofeng', label: '窑埠新中式' }),
]);

export const DEFAULT_LOOK = Object.freeze({
  gender: 'male',
  hairStyle: 'cap_back',
  bottomStyle: 'cargo',
  eyeStyle: 'sharp',
  browStyle: 'sword',
  mouthStyle: 'cool',
  faceMark: 'none',
  accessory: 'none',
  topStyle: 'street_vest',
  showBag: true,
  outfitId: '',
  homeSchool: '',
  backpackId: '',
  handheldId: '',
  skin: 0xe9b48f,
  hair: 0x1c1a22,
  cap: 0x1e2330,
  capBrim: 0xff5a3c,
  capLogo: 0xf4f1e8,
  hoodie: 0xf2efe6,
  hoodieTrim: 0xd9d4c8,
  vest: 0x23272e,
  vestTrim: 0xffb02e,
  pants: 0x7d8063,
  pantsPocket: 0x6a6d53,
  shoe: 0xf6f4ef,
  shoeAccent: 0xff5a3c,
  sole: 0x2a2a30,
  bag: 0x16181d,
  bagStrap: 0x2b2e36,
  chain: 0xd8dde6,
  eyes: 0x1a1720,
  brows: 0x1c1a22,
  mouth: 0x8a4a42,
});

export const FEMALE_DEFAULT_LOOK = Object.freeze({
  ...DEFAULT_LOOK,
  gender: 'female',
  hairStyle: 'ponytail',
  bottomStyle: 'skirt',
  eyeStyle: 'bright',
  browStyle: 'arch',
  mouthStyle: 'smile',
  faceMark: 'blush',
  accessory: 'none',
  topStyle: 'cardigan',
  showBag: true,
  skin: 0xf4c7ae,
  hair: 0x2c2028,
  cap: 0xff6b8b,
  capBrim: 0xffe066,
  capLogo: 0xffffff,
  hoodie: 0xfff8f2,
  hoodieTrim: 0xf0dcd0,
  vest: 0xff8fab,
  vestTrim: 0xfff3e0,
  pants: 0x2b364d,
  pantsPocket: 0xf8f9fc,
  shoe: 0xffffff,
  shoeAccent: 0xff6b8b,
  sole: 0x323640,
  bag: 0xfff3e8,
  bagStrap: 0xd99b82,
  chain: 0xffe4a0,
  eyes: 0x5c3624,
  brows: 0x3b2a34,
  mouth: 0xd85c6e,
});

export const HAIR_STYLES_BY_GENDER = Object.freeze({
  male: Object.freeze([
    Object.freeze({ id: 'cap_back', label: '反戴棒球帽' }),
    Object.freeze({ id: 'short_spiky', label: '潮流短发' }),
    Object.freeze({ id: 'beanie', label: '街头毛线帽' }),
    Object.freeze({ id: 'wolf_cut', label: '街头狼尾' }),
    Object.freeze({ id: 'curtain', label: '清爽中分' }),
    Object.freeze({ id: 'bucket_hat', label: '工装渔夫帽' }),
  ]),
  female: Object.freeze([
    Object.freeze({ id: 'ponytail', label: '元气高马尾' }),
    Object.freeze({ id: 'bob', label: '齐肩波波头' }),
    Object.freeze({ id: 'twintail', label: '甜酷双马尾' }),
    Object.freeze({ id: 'long_beret', label: '披肩贝雷帽' }),
    Object.freeze({ id: 'bun', label: '元气丸子头' }),
    Object.freeze({ id: 'double_bun', label: '灵动双丸子' }),
  ]),
});

export const BOTTOM_STYLES_BY_GENDER = Object.freeze({
  male: Object.freeze([
    Object.freeze({ id: 'cargo', label: '工装长裤' }),
    Object.freeze({ id: 'slim_pants', label: '修身休闲裤' }),
    Object.freeze({ id: 'shorts', label: '清爽短裤' }),
  ]),
  female: Object.freeze([
    Object.freeze({ id: 'skirt', label: '百褶短裙' }),
    Object.freeze({ id: 'slim_pants', label: '修身长裤' }),
    Object.freeze({ id: 'shorts', label: '活力短裤' }),
  ]),
});

export const LOOK_PRESETS_BY_GENDER = Object.freeze({
  male: Object.freeze([
    Object.freeze({
      id: 'dragon_skate',
      label: '龙城滑板',
      desc: '经典街头卫衣坎肩配反戴帽',
      look: Object.freeze({
        ...DEFAULT_LOOK,
        hairStyle: 'cap_back',
        topStyle: 'street_vest',
        bottomStyle: 'cargo',
        eyeStyle: 'sharp',
        browStyle: 'sword',
        mouthStyle: 'smirk',
        faceMark: 'bandaid',
        accessory: 'none',
        showBag: true,
      }),
    }),
    Object.freeze({
      id: 'yaobu_guofeng',
      label: '窑埠国风',
      desc: '青瓷立领盘扣新中式配狼尾',
      look: Object.freeze({
        ...DEFAULT_LOOK,
        hairStyle: 'wolf_cut',
        topStyle: 'guofeng',
        bottomStyle: 'slim_pants',
        eyeStyle: 'almond',
        eyes: 0x1d7a6e,
        browStyle: 'sword',
        mouthStyle: 'cool',
        faceMark: 'mole',
        accessory: 'none',
        showBag: false,
        hair: 0x1b1e26,
        hoodie: 0xf4efe4,
        hoodieTrim: 0xd8c9a8,
        vest: 0x265b56,
        vestTrim: 0xd8b26a,
        pants: 0x262c36,
        pantsPocket: 0x1d222b,
        shoe: 0x2a2f38,
        shoeAccent: 0xd8b26a,
        chain: 0xd8b26a,
      }),
    }),
    Object.freeze({
      id: 'vintage_arts',
      label: '复古文青',
      desc: '针织开衫配圆框眼镜与清爽中分',
      look: Object.freeze({
        ...DEFAULT_LOOK,
        hairStyle: 'curtain',
        topStyle: 'cardigan',
        bottomStyle: 'slim_pants',
        eyeStyle: 'almond',
        eyes: 0x5c3624,
        browStyle: 'natural',
        mouthStyle: 'smile',
        faceMark: 'none',
        accessory: 'round_glasses',
        showBag: true,
        hair: 0x3c2c24,
        hoodie: 0xfaf5eb,
        hoodieTrim: 0xe6dccb,
        vest: 0x6f5848,
        vestTrim: 0xcfa97e,
        pants: 0x3b424c,
        pantsPocket: 0x2d333c,
        shoe: 0xf2ece2,
        shoeAccent: 0x6f5848,
        bag: 0x5c4435,
        bagStrap: 0x453226,
      }),
    }),
    Object.freeze({
      id: 'river_runner',
      label: '滨江夜跑',
      desc: '清爽T恤配短裤与挂脖耳机',
      look: Object.freeze({
        ...DEFAULT_LOOK,
        hairStyle: 'short_spiky',
        topStyle: 'clean_tee',
        bottomStyle: 'shorts',
        eyeStyle: 'bright',
        eyes: 0x2d6699,
        browStyle: 'natural',
        mouthStyle: 'smile',
        faceMark: 'none',
        accessory: 'headphones',
        showBag: false,
        hair: 0x1e2430,
        capBrim: 0x38c9b0,
        hoodie: 0xf4f7fa,
        hoodieTrim: 0xd8e2ec,
        vest: 0x2d6699,
        vestTrim: 0x38c9b0,
        pants: 0x262e3d,
        pantsPocket: 0x1e2532,
        shoe: 0xf6f8fa,
        shoeAccent: 0x38c9b0,
      }),
    }),
    Object.freeze({
      id: 'bauhinia_campus',
      label: '紫荆学院',
      desc: '学院棒球服配毛线帽与黑框潮镜',
      look: Object.freeze({
        ...DEFAULT_LOOK,
        hairStyle: 'beanie',
        topStyle: 'varsity',
        bottomStyle: 'cargo',
        eyeStyle: 'bright',
        eyes: 0x5c3624,
        browStyle: 'sword',
        mouthStyle: 'smirk',
        faceMark: 'none',
        accessory: 'square_glasses',
        showBag: true,
        cap: 0x28385c,
        capBrim: 0xf2c94c,
        hoodie: 0xf6f1e6,
        hoodieTrim: 0x28385c,
        vest: 0x28385c,
        vestTrim: 0xf2c94c,
        pants: 0x8e7d68,
        pantsPocket: 0x776754,
        shoe: 0xfaf7f0,
        shoeAccent: 0x28385c,
      }),
    }),
    Object.freeze({
      id: 'liujiang_cool',
      label: '柳江酷客',
      desc: '工装渔夫帽配墨镜与机能短裤',
      look: Object.freeze({
        ...DEFAULT_LOOK,
        hairStyle: 'bucket_hat',
        topStyle: 'street_vest',
        bottomStyle: 'shorts',
        eyeStyle: 'sleepy',
        eyes: 0x1a1720,
        browStyle: 'natural',
        mouthStyle: 'cool',
        faceMark: 'none',
        accessory: 'sunglasses',
        showBag: true,
        cap: 0x323b38,
        capBrim: 0xd9a84e,
        hoodie: 0x2c3038,
        hoodieTrim: 0x1f232a,
        vest: 0x4b5c52,
        vestTrim: 0xd9a84e,
        pants: 0x242830,
        pantsPocket: 0x1a1d24,
        shoe: 0x23262e,
        shoeAccent: 0xd9a84e,
      }),
    }),
  ]),
  female: Object.freeze([
    Object.freeze({
      id: 'bauhinia_sweet',
      label: '紫荆甜酷',
      desc: '元气高马尾配樱粉开衫与百褶裙',
      look: Object.freeze({
        ...FEMALE_DEFAULT_LOOK,
        hairStyle: 'ponytail',
        topStyle: 'cardigan',
        bottomStyle: 'skirt',
        eyeStyle: 'bright',
        eyes: 0x6e478a,
        browStyle: 'arch',
        mouthStyle: 'smile',
        faceMark: 'blush',
        accessory: 'none',
        showBag: true,
      }),
    }),
    Object.freeze({
      id: 'yaobu_hanfu',
      label: '窑埠国风',
      desc: '月白竹青新中式盘扣配元气丸子头',
      look: Object.freeze({
        ...FEMALE_DEFAULT_LOOK,
        hairStyle: 'bun',
        topStyle: 'guofeng',
        bottomStyle: 'skirt',
        eyeStyle: 'almond',
        eyes: 0x1d7a6e,
        browStyle: 'arch',
        mouthStyle: 'smile',
        faceMark: 'mole',
        accessory: 'none',
        showBag: false,
        hair: 0x211d26,
        cap: 0x3b8c7c,
        capBrim: 0xf2d28b,
        hoodie: 0xfaf6ee,
        hoodieTrim: 0xe6dac4,
        vest: 0x5da898,
        vestTrim: 0xf2d28b,
        pants: 0xf4ece0,
        pantsPocket: 0x3b8c7c,
        shoe: 0xfaf5eb,
        shoeAccent: 0x5da898,
        chain: 0xf2d28b,
      }),
    }),
    Object.freeze({
      id: 'vintage_cafe',
      label: '复古文青',
      desc: '法式贝雷帽配复古圆镜与焦糖开衫',
      look: Object.freeze({
        ...FEMALE_DEFAULT_LOOK,
        hairStyle: 'long_beret',
        topStyle: 'cardigan',
        bottomStyle: 'slim_pants',
        eyeStyle: 'almond',
        eyes: 0x5c3624,
        browStyle: 'natural',
        mouthStyle: 'smile',
        faceMark: 'freckles',
        accessory: 'round_glasses',
        showBag: true,
        hair: 0x4d3428,
        cap: 0x9c4a3d,
        capBrim: 0xf0c987,
        hoodie: 0xfff8ee,
        hoodieTrim: 0xebd9c0,
        vest: 0xc27b56,
        vestTrim: 0xf6e6cf,
        pants: 0x3b485e,
        pantsPocket: 0x2d384a,
        shoe: 0xf6efe6,
        shoeAccent: 0x9c4a3d,
        bag: 0x6e4736,
        bagStrap: 0x523426,
      }),
    }),
    Object.freeze({
      id: 'river_jogger',
      label: '滨江夜跑',
      desc: '灵动双丸子配清爽T恤与挂脖耳机',
      look: Object.freeze({
        ...FEMALE_DEFAULT_LOOK,
        hairStyle: 'double_bun',
        topStyle: 'clean_tee',
        bottomStyle: 'shorts',
        eyeStyle: 'bright',
        eyes: 0x2d6699,
        browStyle: 'short',
        mouthStyle: 'cat',
        faceMark: 'blush',
        accessory: 'headphones',
        showBag: false,
        hair: 0x2c2233,
        cap: 0x4ecdc4,
        capBrim: 0xffe066,
        hoodie: 0xfffdf8,
        hoodieTrim: 0x4ecdc4,
        vest: 0x4ecdc4,
        vestTrim: 0xffe066,
        pants: 0x34495e,
        pantsPocket: 0x263849,
        shoe: 0xffffff,
        shoeAccent: 0x4ecdc4,
      }),
    }),
    Object.freeze({
      id: 'dragon_campus',
      label: '龙城潮学',
      desc: '甜酷双马尾配撞色棒球服与创可贴',
      look: Object.freeze({
        ...FEMALE_DEFAULT_LOOK,
        hairStyle: 'twintail',
        topStyle: 'varsity',
        bottomStyle: 'skirt',
        eyeStyle: 'sharp',
        eyes: 0xa63a50,
        browStyle: 'sword',
        mouthStyle: 'smirk',
        faceMark: 'bandaid',
        accessory: 'none',
        showBag: true,
        hair: 0x241d29,
        cap: 0xe84a6b,
        capBrim: 0xffe66d,
        hoodie: 0xfff9f2,
        hoodieTrim: 0xe84a6b,
        vest: 0x273454,
        vestTrim: 0xffe66d,
        pants: 0x242c40,
        pantsPocket: 0xe84a6b,
        shoe: 0xffffff,
        shoeAccent: 0xe84a6b,
      }),
    }),
    Object.freeze({
      id: 'simple_neighbor',
      label: '简约街坊',
      desc: '波波头配清爽T恤与黑框潮镜',
      look: Object.freeze({
        ...FEMALE_DEFAULT_LOOK,
        hairStyle: 'bob',
        topStyle: 'clean_tee',
        bottomStyle: 'slim_pants',
        eyeStyle: 'smile',
        eyes: 0x5c3624,
        browStyle: 'natural',
        mouthStyle: 'smile',
        faceMark: 'none',
        accessory: 'square_glasses',
        showBag: false,
        hair: 0x302624,
        cap: 0x5a9e7c,
        capBrim: 0xf4d35e,
        hoodie: 0xeef5eb,
        hoodieTrim: 0x5a9e7c,
        vest: 0x5a9e7c,
        vestTrim: 0xf4d35e,
        pants: 0x526170,
        pantsPocket: 0x414e5c,
        shoe: 0xf7f5ef,
        shoeAccent: 0x5a9e7c,
      }),
    }),
  ]),
});

/** 3 套柳州街头同乘伙伴穿搭（青柠滑板客 / 龙城珊瑚风 / 柳江夜行者） */
export const PASSENGER_LOOKS = Object.freeze([
  Object.freeze({
    ...DEFAULT_LOOK,
    skin: 0xedc09c,
    hair: 0x26212e,
    cap: 0xf4f4ee,
    capBrim: 0x8fe048,
    capLogo: 0x1f2833,
    hoodie: 0x3b8ea5,
    hoodieTrim: 0x2b6e82,
    vest: 0xf3efe4,
    vestTrim: 0xb8f24d,
    pants: 0x2f3542,
    pantsPocket: 0x242934,
    shoe: 0xf8f8f5,
    shoeAccent: 0x3b8ea5,
    bag: 0x1e242c,
    bagStrap: 0x343d48,
  }),
  Object.freeze({
    ...DEFAULT_LOOK,
    skin: 0xf2c8a8,
    hair: 0x3a2620,
    cap: 0xe85d56,
    capBrim: 0xf7f1e3,
    capLogo: 0xf7f1e3,
    hoodie: 0xfaf2e8,
    hoodieTrim: 0xe6d9c7,
    vest: 0x324a7d,
    vestTrim: 0xffc857,
    pants: 0xb59b78,
    pantsPocket: 0x9c8363,
    shoe: 0xfaf7f2,
    shoeAccent: 0xe85d56,
    bag: 0x2a2528,
    bagStrap: 0x453d42,
  }),
  Object.freeze({
    ...DEFAULT_LOOK,
    skin: 0xe3ae86,
    hair: 0x151821,
    cap: 0x1b2438,
    capBrim: 0xff9f1c,
    capLogo: 0x38d9c0,
    hoodie: 0x6b6fa3,
    hoodieTrim: 0x55598a,
    vest: 0x1b1d24,
    vestTrim: 0x38d9c0,
    pants: 0x4b5853,
    pantsPocket: 0x3b4742,
    shoe: 0x22262f,
    shoeAccent: 0x38d9c0,
    bag: 0x12141a,
    bagStrap: 0x2a2f3b,
  }),
]);

// ---------- 模块级原型与材质缓存池（带引用计数 LRU 上限 64） ----------
const MAX_PROTO_CACHE = 64;
const PROTO_CACHE = new Map();
let protoUseSeq = 0;
const PROP_CACHE = new Map();
const COSMETIC_GEO_CACHE = new Map();
const SCHOOL_CREST_CACHE = new Map();
const BUBBLE_TEX_CACHE = new Map();
const MAT_BY_LIB = new WeakMap();
let fallbackToonMat = null;

function getSharedAvatarToonMat(materials) {
  if (!materials || typeof materials.createAnimeToonMaterial !== 'function') {
    if (!fallbackToonMat) {
      fallbackToonMat = markShared(new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true }));
    }
    return fallbackToonMat;
  }
  if (MAT_BY_LIB.has(materials)) return MAT_BY_LIB.get(materials);
  const m = materials.createAnimeToonMaterial(0xffffff);
  applySkyBounce(m);
  m.vertexColors = true;
  m.needsUpdate = true;
  markShared(m);
  MAT_BY_LIB.set(materials, m);
  return m;
}

const LOOK_KEYS = Object.keys(DEFAULT_LOOK);
const STRING_LOOK_KEYS = new Set([
  'gender',
  'hairStyle',
  'bottomStyle',
  'eyeStyle',
  'browStyle',
  'mouthStyle',
  'faceMark',
  'accessory',
  'topStyle',
  'outfitId',
  'homeSchool',
  'backpackId',
  'handheldId',
]);
const BOOLEAN_LOOK_KEYS = new Set(['showBag']);
const PROTO_SKIP_KEYS = new Set(['backpackId', 'handheldId']);
const VALID_EYE_STYLE_IDS = new Set(EYE_STYLES.map((x) => x.id));
const VALID_BROW_STYLE_IDS = new Set(BROW_STYLES.map((x) => x.id));
const VALID_MOUTH_STYLE_IDS = new Set(MOUTH_STYLES.map((x) => x.id));
const VALID_FACE_MARK_IDS = new Set(FACE_MARKS.map((x) => x.id));
const VALID_ACCESSORY_IDS = new Set(ACCESSORY_STYLES.map((x) => x.id));
const VALID_TOP_STYLE_IDS = new Set(TOP_STYLES.map((x) => x.id));

export function normalizeAvatarLook(rawLook) {
  const src = rawLook && typeof rawLook === 'object' ? rawLook : {};
  const gender = src.gender === 'female' ? 'female' : 'male';
  const base = gender === 'female' ? FEMALE_DEFAULT_LOOK : DEFAULT_LOOK;
  const validHairs = HAIR_STYLES_BY_GENDER[gender];
  const validBottoms = BOTTOM_STYLES_BY_GENDER[gender];
  const hairStyle = validHairs.some((h) => h.id === src.hairStyle) ? src.hairStyle : base.hairStyle;
  const bottomStyle = validBottoms.some((b) => b.id === src.bottomStyle) ? src.bottomStyle : base.bottomStyle;
  const eyeStyle = VALID_EYE_STYLE_IDS.has(src.eyeStyle) ? src.eyeStyle : base.eyeStyle;
  const browStyle = VALID_BROW_STYLE_IDS.has(src.browStyle) ? src.browStyle : base.browStyle;
  const mouthStyle = VALID_MOUTH_STYLE_IDS.has(src.mouthStyle) ? src.mouthStyle : base.mouthStyle;
  const faceMark = VALID_FACE_MARK_IDS.has(src.faceMark) ? src.faceMark : base.faceMark;
  const accessory = VALID_ACCESSORY_IDS.has(src.accessory) ? src.accessory : base.accessory;
  const topStyle = VALID_TOP_STYLE_IDS.has(src.topStyle) ? src.topStyle : base.topStyle;
  const showBag = src.showBag === undefined ? base.showBag : Boolean(src.showBag);
  const outfitId = getOutfitDef(src.outfitId ?? src.outfit).id;
  const homeSchool = typeof src.homeSchool === 'string' ? src.homeSchool.trim().slice(0, 40) : '';
  const backpackId = getBackpackDef(src.backpackId ?? src.backpack).id;
  const handheldId = getHandheldDef(src.handheldId ?? src.handheld).id;
  const out = {
    ...base,
    gender,
    hairStyle,
    bottomStyle,
    eyeStyle,
    browStyle,
    mouthStyle,
    faceMark,
    accessory,
    topStyle,
    showBag,
    outfitId,
    homeSchool,
    backpackId,
    handheldId,
  };
  for (let i = 0; i < LOOK_KEYS.length; i++) {
    const k = LOOK_KEYS[i];
    if (STRING_LOOK_KEYS.has(k) || BOOLEAN_LOOK_KEYS.has(k)) continue;
    const n = Number(src[k]);
    out[k] = Number.isFinite(n) ? n : base[k];
  }
  return out;
}

const normalizeLook = normalizeAvatarLook;

function getLookKey(L) {
  let out = '';
  for (let i = 0; i < LOOK_KEYS.length; i++) {
    const k = LOOK_KEYS[i];
    if (PROTO_SKIP_KEYS.has(k)) continue;
    const v = L[k];
    let token;
    if (BOOLEAN_LOOK_KEYS.has(k)) token = v === false ? '0' : '1';
    else if (k === 'homeSchool') {
      token = L.outfitId === 'outfit_school_retro' ? resolveSchoolUniformTheme(v).id : '';
    } else if (STRING_LOOK_KEYS.has(k)) token = String(v || '');
    else token = Number(v).toString(16);
    out += (i ? '|' : '') + token;
  }
  return out;
}

function disposePrototypeGeos(proto) {
  if (!proto) return;
  proto.bodyGeo?.dispose?.();
  if (proto.faceGeos) {
    for (const g of Object.values(proto.faceGeos)) {
      g?.dispose?.();
    }
  }
}

function evictUnusedPrototypesIfNeeded() {
  while (PROTO_CACHE.size > MAX_PROTO_CACHE) {
    let oldestKey = null;
    let oldestSeq = Infinity;
    for (const [k, entry] of PROTO_CACHE) {
      if (entry.refCount <= 0 && entry.lastUsed < oldestSeq) {
        oldestSeq = entry.lastUsed;
        oldestKey = k;
      }
    }
    if (oldestKey === null) break;
    const evicted = PROTO_CACHE.get(oldestKey);
    PROTO_CACHE.delete(oldestKey);
    disposePrototypeGeos(evicted?.proto);
  }
}

function releaseAvatarPrototype(key) {
  const entry = PROTO_CACHE.get(key);
  if (!entry) return;
  entry.refCount = Math.max(0, entry.refCount - 1);
  evictUnusedPrototypesIfNeeded();
}

// ---------- 轻量几何体构建器（分段严格遵循 SEGMENTS 常量） ----------
const BEVEL = 0.28;
const RBOX_SEGS = SEGMENTS.roundedBoxSmall; // 1（108 tris/盒 vs 原 300 tris/盒）

function taperBox(wBot, dBot, wTop, dTop, h, ox = 0, oy = 0, oz = 0, zShiftTop = 0) {
  const wMax = Math.max(wBot, wTop);
  const dMax = Math.max(dBot, dTop);
  const r = Math.min(wMax, dMax, h) * BEVEL;
  const g = new RoundedBoxGeometry(wMax, h, dMax, RBOX_SEGS, r);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h + 0.5;
    const sw = (wBot + (wTop - wBot) * t) / wMax;
    const sd = (dBot + (dTop - dBot) * t) / dMax;
    p.setXYZ(i, p.getX(i) * sw + ox, t * h + oy, p.getZ(i) * sd + oz + zShiftTop * t);
  }
  g.computeVertexNormals();
  return g;
}

function limb(wTop, dTop, wBot, dBot, h, ox = 0, oz = 0) {
  return taperBox(wBot, dBot, wTop, dTop, h + 0.06, ox, -h - 0.03, oz);
}

function rbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new RoundedBoxGeometry(w, h, d, RBOX_SEGS, Math.min(w, h, d) * BEVEL);
  if (rx || ry || rz) g.rotateX(rx), g.rotateY(ry), g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function sbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.rotateX(rx), g.rotateY(ry), g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/**
 * 将按骨骼分组的零件烘焙顶点色、平移到 root 绑定姿态空间、写入刚性蒙皮权重后合批为 1 份 SkinnedMesh 几何体。
 * @param {Array<{ boneIdx: number, bindPos: [number, number, number], parts: Array<{ geo: THREE.BufferGeometry, color: number, pos?: number[], rot?: number[] }> }>} boneGroups
 * @param {string} name
 */
function buildRigidSkinnedGeometry(boneGroups, name) {
  const mergedBones = [];
  for (const bg of boneGroups) {
    if (!bg.parts || bg.parts.length === 0) continue;
    const entries = bg.parts.map((p) => ({
      geo: p.geo,
      color: p.color,
      pos: p.pos,
      rot: p.rot,
      disposeSource: true,
    }));
    const raw = mergeWithVertexColors(entries, { computeBounds: false });
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (g !== raw) raw.dispose();

    const [bx, by, bz] = bg.bindPos;
    if (bx || by || bz) g.translate(bx, by, bz);

    const vCount = g.attributes.position.count;
    const skinIndices = new Uint16Array(vCount * 4);
    const skinWeights = new Float32Array(vCount * 4);
    for (let i = 0; i < vCount; i++) {
      skinIndices[i * 4] = bg.boneIdx;
      skinWeights[i * 4] = 1;
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    mergedBones.push(g);
  }
  const combined = mergedBones.length === 1 ? mergedBones[0] : mergeGeometries(mergedBones, false);
  if (mergedBones.length > 1) {
    for (const g of mergedBones) g.dispose();
  }
  combined.name = name;
  // 宽松包围球覆盖全部站立/跳跃/坐姿/后空翻动画，安全开启 frustumCulled = true 绝不误裁切
  combined.computeBoundingBox();
  combined.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.8);
  return combined;
}

// 静态绑定姿态各骨骼在 root 局部空间中的原点坐标
const HIP_Y = 1.02;
const RIDE_HIP_Y = 0.94;
const CAR_HIP_Y = 0.42;
export const AVATAR_HEIGHT = 1.70; // metres from sole to highest point in the standing bind pose

function getBindLayout(isFemale) {
  const sx = isFemale ? 0.208 : 0.245;
  const hx = isFemale ? 0.09 : 0.1;
  return {
    shoulderX: sx,
    hipX: hx,
    hips: [0, HIP_Y, 0],
    spine: [0, HIP_Y + 0.06, 0],
    chest: [0, HIP_Y + 0.34, 0],
    head: [0, HIP_Y + 0.68, 0],
    armLShoulder: [sx, HIP_Y + 0.53, 0],
    armLElbow: [sx, HIP_Y + 0.24, 0],
    armLHand: [sx, HIP_Y - 0.03, 0],
    armRShoulder: [-sx, HIP_Y + 0.53, 0],
    armRElbow: [-sx, HIP_Y + 0.24, 0],
    armRHand: [-sx, HIP_Y - 0.03, 0],
    legLHip: [hx, HIP_Y - 0.02, 0],
    legLKnee: [hx, HIP_Y - 0.46, 0],
    legLAnkle: [hx, HIP_Y - 0.88, 0],
    legRHip: [-hx, HIP_Y - 0.02, 0],
    legRKnee: [-hx, HIP_Y - 0.46, 0],
    legRAnkle: [-hx, HIP_Y - 0.88, 0],
  };
}

// ---------- 10 种表情预设几何合批（每套仅 ~60~100 tris，共享缓存） ----------
const EXPR = Object.freeze({
  neutral: { eyes: 'normal', mouth: 'mouthLine', brow: 0, browY: 0 },
  blink: { eyes: 'normal', eyeY: 0.12, mouth: 'mouthLine', brow: 0, browY: 0 },
  happy: { eyes: 'happy', mouth: 'mouthSmile', brow: 0, browY: 0.006 },
  laugh: { eyes: 'happy', mouth: 'mouthOpen', brow: 0, browY: 0.008 },
  angry: { eyes: 'normal', eyeY: 0.7, mouth: 'mouthFrown', brow: 0.38, browY: -0.006 },
  cry: { eyes: 'sad', mouth: 'mouthOpen', brow: -0.35, browY: 0.004, tears: true },
  surprise: { eyes: 'normal', eyeY: 2.3, eyeX: 0.8, mouth: 'mouthO', brow: 0, browY: 0.014, noBlink: true },
  shy: { eyes: 'normal', eyeY: 0.75, eyeDY: -0.004, mouth: 'mouthSmile', mouthS: 0.7, brow: -0.15, browY: 0.003, blush: true },
  speechless: { eyes: 'normal', eyeY: 0.4, mouth: 'mouthLine', brow: 0, browY: -0.002, sweat: true, noBlink: true },
  love: { eyes: 'happy', mouth: 'mouthSmile', brow: 0, browY: 0.006, blush: true },
  talk: { eyes: 'normal', mouth: 'mouthLine', brow: 0, browY: 0.004 },
  talkOpen: { eyes: 'normal', mouth: 'mouthOpen', brow: 0, browY: 0.004 },
});

function pushArcEye(entries, dir, x, y, z, color) {
  entries.push(
    { geo: sbox(0.026, 0.008, 0.008, x - 0.011, y, z, 0, 0, 0.55 * dir), color, disposeSource: true },
    { geo: sbox(0.026, 0.008, 0.008, x + 0.011, y, z, 0, 0, -0.55 * dir), color, disposeSource: true }
  );
}

function pushSmileMouth(entries, dir, y, z, s, color) {
  entries.push(
    { geo: sbox(0.026 * s, 0.009 * s, 0.009 * s, 0, y, z), color, disposeSource: true },
    { geo: sbox(0.018 * s, 0.009 * s, 0.009 * s, -0.019 * s, y + 0.005 * dir * s, z, 0, 0, -0.6 * dir), color, disposeSource: true },
    { geo: sbox(0.018 * s, 0.009 * s, 0.009 * s, 0.019 * s, y + 0.005 * dir * s, z, 0, 0, 0.6 * dir), color, disposeSource: true }
  );
}

function buildExpressionGeometry(e, L) {
  const isFemale = L.gender === 'female';
  const eyeStyle = L.eyeStyle || (isFemale ? 'bright' : 'sharp');
  const browStyle = L.browStyle || (isFemale ? 'arch' : 'sword');
  const mouthStyle = L.mouthStyle || (isFemale ? 'smile' : 'cool');
  const faceMark = L.faceMark || (isFemale ? 'blush' : 'none');
  const entries = [];

  // 1) 6 款高辨识度动漫眼型（含眼白/虹膜色 L.eyes/白色高光点/上睫毛，自适应全部 12 种表情）
  if (e.eyes === 'normal') {
    const sx = e.eyeX || 1;
    const sy = e.eyeY || 1;
    const ey = (isFemale ? 0.132 : 0.134) + (e.eyeDY || 0);
    const isBlink = sy <= 0.22;
    const isExtremeExpr = sy >= 1.6 || sy <= 0.72;

    if (isBlink) {
      for (const side of [1, -1]) {
        entries.push({
          geo: sbox(0.044 * sx, 0.006, 0.01, side * 0.046, ey - 0.002, 0.111),
          color: 0x16121a,
          disposeSource: true,
        });
      }
    } else if (eyeStyle === 'smile' && !isExtremeExpr) {
      pushArcEye(entries, 1, 0.047, ey + 0.003, 0.113, L.eyes);
      pushArcEye(entries, 1, -0.047, ey + 0.003, 0.113, L.eyes);
    } else if (eyeStyle === 'dot') {
      const ds = (isFemale ? 0.026 : 0.025) * Math.min(1.45, Math.max(0.65, sy));
      for (const side of [1, -1]) {
        const ex = side * 0.046;
        entries.push({ geo: sbox(ds * sx, ds, 0.01, ex, ey, 0.111), color: L.eyes, disposeSource: true });
        if (sy > 0.35) {
          entries.push({
            geo: sbox(0.008, 0.008, 0.005, ex - side * 0.005, ey + ds * 0.22, 0.116),
            color: 0xffffff,
            disposeSource: true,
          });
        }
      }
    } else {
      const cfg =
        eyeStyle === 'bright'
          ? { w: 0.042, h: 0.032, lashTilt: -0.06, lashH: 0.008, sclera: true, sleepyLid: false }
          : eyeStyle === 'almond'
            ? { w: 0.045, h: 0.026, lashTilt: 0.07, lashH: 0.007, sclera: true, sleepyLid: false }
            : eyeStyle === 'sleepy'
              ? { w: 0.044, h: 0.024, lashTilt: 0.02, lashH: 0.009, sclera: true, sleepyLid: true }
              : { w: 0.044, h: 0.022, lashTilt: -0.15, lashH: 0.009, sclera: true, sleepyLid: false }; // sharp

      const ew = cfg.w * sx;
      const eh = Math.min(0.046, cfg.h * sy);
      for (const side of [1, -1]) {
        const ex = side * 0.046;
        if (cfg.sclera) {
          entries.push({
            geo: sbox(ew * 1.18, eh * 0.96, 0.006, ex, ey, 0.107),
            color: 0xfaf7f2,
            disposeSource: true,
          });
        }
        entries.push({
          geo: sbox(ew * 0.88, eh, 0.01, ex, ey, 0.110),
          color: L.eyes,
          disposeSource: true,
        });
        if (cfg.sleepyLid && sy < 1.5) {
          entries.push({
            geo: sbox(ew * 1.24, eh * 0.42, 0.011, ex, ey + eh * 0.32, 0.112),
            color: L.skin,
            disposeSource: true,
          });
          entries.push({
            geo: sbox(ew * 1.22, 0.007, 0.012, ex, ey + eh * 0.12, 0.113),
            color: 0x1a1520,
            disposeSource: true,
          });
        } else {
          entries.push({
            geo: sbox(ew * 1.18, cfg.lashH, 0.011, ex + side * 0.003, ey + eh * 0.48, 0.112, 0, 0, side * cfg.lashTilt),
            color: 0x16121a,
            disposeSource: true,
          });
        }
        if (sy > 0.35) {
          const sparkY = cfg.sleepyLid ? ey - eh * 0.08 : ey + eh * 0.16;
          entries.push({
            geo: sbox(0.011, 0.011, 0.005, ex - side * 0.008, sparkY, 0.116),
            color: 0xffffff,
            disposeSource: true,
          });
          if (eyeStyle === 'bright' || eyeStyle === 'almond') {
            entries.push({
              geo: sbox(0.006, 0.006, 0.005, ex + side * 0.009, ey - eh * 0.22, 0.116),
              color: 0xffffff,
              disposeSource: true,
            });
          }
        }
      }
    }
  } else if (e.eyes === 'happy') {
    pushArcEye(entries, 1, 0.047, 0.136, 0.113, L.eyes);
    pushArcEye(entries, 1, -0.047, 0.136, 0.113, L.eyes);
  } else if (e.eyes === 'sad') {
    pushArcEye(entries, -1, 0.047, 0.132, 0.113, L.eyes);
    pushArcEye(entries, -1, -0.047, 0.132, 0.113, L.eyes);
  }

  // 2) 4 款眉形（自然平眉 / 飒爽剑眉 / 温柔弯眉 / 呆萌短眉）
  const by = (isFemale ? 0.168 : 0.164) + (e.browY || 0);
  const exprBrow = e.brow || 0;
  if (browStyle === 'arch') {
    for (const side of [1, -1]) {
      const bx = side * 0.046;
      entries.push(
        { geo: sbox(0.024, 0.0075, 0.01, bx - side * 0.010, by + 0.001, 0.109, 0, 0, side * 0.16 + side * exprBrow), color: L.brows, disposeSource: true },
        { geo: sbox(0.024, 0.007, 0.01, bx + side * 0.011, by - 0.001, 0.109, 0, 0, -side * 0.22 + side * exprBrow), color: L.brows, disposeSource: true }
      );
    }
  } else if (browStyle === 'sword') {
    for (const side of [1, -1]) {
      entries.push({
        geo: sbox(0.052, 0.013, 0.011, side * 0.048, by, 0.109, 0, 0, -side * 0.14 + side * exprBrow),
        color: L.brows,
        disposeSource: true,
      });
    }
  } else if (browStyle === 'short') {
    for (const side of [1, -1]) {
      entries.push({
        geo: sbox(0.030, 0.011, 0.011, side * 0.045, by + 0.003, 0.109, 0, 0, -side * 0.04 + side * exprBrow),
        color: L.brows,
        disposeSource: true,
      });
    }
  } else {
    // natural
    for (const side of [1, -1]) {
      entries.push({
        geo: sbox(0.046, 0.0095, 0.011, side * 0.047, by, 0.109, 0, 0, -side * 0.05 + side * exprBrow),
        color: L.brows,
        disposeSource: true,
      });
    }
  }

  // 3) 4 款常态嘴型（元气浅笑 / 酷冷一字 / 俏皮猫嘴 / 自信斜笑）与动态情绪口型
  const ms = (e.mouthS || 1) * (isFemale ? 0.88 : 1);
  if (e.mouth === 'mouthLine') {
    if (mouthStyle === 'smile') {
      pushSmileMouth(entries, 1, 0.056, 0.111, 0.76 * ms, L.mouth);
    } else if (mouthStyle === 'cat') {
      const s = 0.85 * ms;
      entries.push(
        { geo: sbox(0.016 * s, 0.0075 * s, 0.009, -0.016 * s, 0.059, 0.111, 0, 0, -0.45), color: L.mouth, disposeSource: true },
        { geo: sbox(0.014 * s, 0.0075 * s, 0.009, -0.005 * s, 0.057, 0.111, 0, 0, 0.45), color: L.mouth, disposeSource: true },
        { geo: sbox(0.014 * s, 0.0075 * s, 0.009, 0.005 * s, 0.057, 0.111, 0, 0, -0.45), color: L.mouth, disposeSource: true },
        { geo: sbox(0.016 * s, 0.0075 * s, 0.009, 0.016 * s, 0.059, 0.111, 0, 0, 0.45), color: L.mouth, disposeSource: true }
      );
    } else if (mouthStyle === 'smirk') {
      entries.push(
        { geo: sbox(0.032 * ms, 0.009 * ms, 0.01, -0.004, 0.057, 0.111, 0, 0, 0.05), color: L.mouth, disposeSource: true },
        { geo: sbox(0.020 * ms, 0.009 * ms, 0.01, 0.018 * ms, 0.062, 0.111, 0, 0, 0.42), color: L.mouth, disposeSource: true }
      );
    } else {
      // cool
      entries.push({ geo: sbox(0.046 * ms, 0.0095 * ms, 0.01, 0, 0.058, 0.111), color: L.mouth, disposeSource: true });
    }
  } else if (e.mouth === 'mouthSmile') {
    pushSmileMouth(entries, 1, 0.058, 0.113, ms, L.mouth);
  } else if (e.mouth === 'mouthFrown') {
    pushSmileMouth(entries, -1, 0.058, 0.113, ms, L.mouth);
  } else if (e.mouth === 'mouthOpen') {
    entries.push({ geo: sbox(0.048 * ms, 0.03 * ms, 0.012 * ms, 0, 0.056, 0.108), color: isFemale ? 0xc24a5e : 0x5a2228, disposeSource: true });
  } else if (e.mouth === 'mouthO') {
    entries.push({ geo: sbox(0.024 * ms, 0.028 * ms, 0.012 * ms, 0, 0.056, 0.108), color: isFemale ? 0xc24a5e : 0x5a2228, disposeSource: true });
  }

  // 4) 5 款脸部细节（无 / 浅粉腮红 / 元气雀斑 / 眼下泪痣 / 街头创可贴）
  if (e.blush || faceMark === 'blush') {
    const blushCol = e.blush ? 0xff7b9c : 0xffa4b8;
    const blW = e.blush ? 0.038 : 0.030;
    const blH = e.blush ? 0.016 : 0.012;
    entries.push(
      { geo: sbox(blW, blH, 0.005, 0.066, 0.098, 0.106), color: blushCol, disposeSource: true },
      { geo: sbox(blW, blH, 0.005, -0.066, 0.098, 0.106), color: blushCol, disposeSource: true }
    );
  }
  if (faceMark === 'freckles') {
    const fCol = 0xa86b4c;
    entries.push(
      { geo: sbox(0.008, 0.007, 0.005, 0.058, 0.099, 0.107), color: fCol, disposeSource: true },
      { geo: sbox(0.007, 0.007, 0.005, 0.072, 0.094, 0.106), color: fCol, disposeSource: true },
      { geo: sbox(0.008, 0.007, 0.005, -0.058, 0.099, 0.107), color: fCol, disposeSource: true },
      { geo: sbox(0.007, 0.007, 0.005, -0.072, 0.094, 0.106), color: fCol, disposeSource: true },
      { geo: sbox(0.007, 0.006, 0.005, 0.014, 0.102, 0.110), color: fCol, disposeSource: true }
    );
  } else if (faceMark === 'mole') {
    entries.push({ geo: sbox(0.009, 0.009, 0.005, 0.053, 0.104, 0.109), color: 0x241c22, disposeSource: true });
  } else if (faceMark === 'bandaid') {
    entries.push(
      { geo: sbox(0.056, 0.018, 0.007, 0.004, 0.106, 0.116, 0, 0, -0.14), color: 0xe6c49a, disposeSource: true },
      { geo: sbox(0.022, 0.016, 0.008, 0.004, 0.106, 0.117, 0, 0, -0.14), color: 0xf7ecd8, disposeSource: true }
    );
  }

  if (e.tears) {
    entries.push(
      { geo: sbox(0.013, 0.054, 0.006, 0.052, 0.088, 0.113), color: 0x9fd8ff, disposeSource: true },
      { geo: sbox(0.013, 0.054, 0.006, -0.052, 0.088, 0.113), color: 0x9fd8ff, disposeSource: true }
    );
  }
  if (e.sweat) {
    entries.push({ geo: sbox(0.022, 0.036, 0.022, 0.112, 0.2, 0.04), color: 0x9fd8ff, disposeSource: true });
  }
  return mergeWithVertexColors(entries, { name: 'AvatarFace' });
}

// ---------- 7 款高辨识度男女 3D 发型构建器（挂在 headVis 随头自然转动） ----------
function buildHairParts(L) {
  const style = L.hairStyle;
  const parts = [];

  if (style === 'ponytail') {
    // 元气高马尾：完整发帽包裹 + 空气齐刘海 + 两侧贴合鬓角 + 发圈 + 饱满立体高马尾
    parts.push(
      { geo: rbox(0.222, 0.115, 0.232, 0, 0.208, -0.008), color: L.hair },
      { geo: sbox(0.215, 0.185, 0.085, 0, 0.125, -0.088), color: L.hair },
      // 太阳穴/耳上侧包裹层，360° 侧面绝不露头皮
      { geo: sbox(0.032, 0.135, 0.155, 0.098, 0.155, -0.02), color: L.hair },
      { geo: sbox(0.032, 0.135, 0.155, -0.098, 0.155, -0.02), color: L.hair },
      // 空气齐刘海（3 缕微错落层次，露出灵动眉眼）
      { geo: sbox(0.068, 0.072, 0.024, 0, 0.205, 0.108, 0.08, 0, 0), color: L.hair },
      { geo: sbox(0.056, 0.082, 0.024, 0.064, 0.198, 0.105, 0.08, 0, -0.06), color: L.hair },
      { geo: sbox(0.056, 0.082, 0.024, -0.064, 0.198, 0.105, 0.08, 0, 0.06), color: L.hair },
      // 两侧贴颊鬓角碎发
      { geo: sbox(0.032, 0.175, 0.058, 0.104, 0.105, 0.044, 0, 0, 0.05), color: L.hair },
      { geo: sbox(0.032, 0.175, 0.058, -0.104, 0.105, 0.044, 0, 0, -0.05), color: L.hair },
      // 亮色元气发圈 + 小蝴蝶结装饰
      { geo: sbox(0.072, 0.042, 0.048, 0, 0.225, -0.132), color: L.cap },
      { geo: sbox(0.036, 0.024, 0.016, 0.038, 0.238, -0.145, 0, 0.2, 0.22), color: L.capBrim },
      { geo: sbox(0.036, 0.024, 0.016, -0.038, 0.238, -0.145, 0, -0.2, -0.22), color: L.capBrim },
      // 蓬松高马尾主束 + 垂坠发尾
      { geo: rbox(0.11, 0.14, 0.115, 0, 0.225, -0.205, -0.35, 0, 0), color: L.hair },
      { geo: taperBox(0.062, 0.068, 0.102, 0.098, 0.22, 0, -0.02, -0.245, 0.035), color: L.hair }
    );
    return parts;
  }

  if (style === 'bob') {
    // 齐肩波波头：顺滑圆顶 + 齐刘海 + 贴颊内扣短发 + 侧边撞色发夹
    parts.push(
      { geo: rbox(0.228, 0.115, 0.236, 0, 0.208, -0.008), color: L.hair },
      { geo: sbox(0.072, 0.074, 0.024, 0, 0.204, 0.108, 0.08, 0, 0), color: L.hair },
      { geo: sbox(0.058, 0.084, 0.024, 0.065, 0.198, 0.105, 0.08, 0, -0.05), color: L.hair },
      { geo: sbox(0.058, 0.084, 0.024, -0.065, 0.198, 0.105, 0.08, 0, 0.05), color: L.hair },
      // 左右内扣齐肩侧发（完整覆盖耳际与太阳穴）
      { geo: taperBox(0.044, 0.165, 0.054, 0.19, 0.225, 0.102, -0.01, -0.015), color: L.hair },
      { geo: taperBox(0.044, 0.165, 0.054, 0.19, 0.225, -0.102, -0.01, -0.015), color: L.hair },
      // 脑后饱满波波弧面
      { geo: taperBox(0.215, 0.08, 0.225, 0.092, 0.22, 0, -0.01, -0.09), color: L.hair },
      // 精致撞色侧发夹
      { geo: sbox(0.052, 0.016, 0.014, 0.082, 0.195, 0.112, 0, 0, -0.18), color: L.capBrim },
      { geo: sbox(0.024, 0.016, 0.015, 0.098, 0.192, 0.114, 0, 0, -0.18), color: L.cap }
    );
    return parts;
  }

  if (style === 'twintail') {
    // 甜酷双马尾：完整发帽包裹 + 空气齐刘海 + 两侧元气发圈 + 对称双侧俏皮马尾束
    parts.push(
      { geo: rbox(0.222, 0.115, 0.23, 0, 0.208, -0.008), color: L.hair },
      { geo: sbox(0.212, 0.18, 0.08, 0, 0.125, -0.088), color: L.hair },
      { geo: sbox(0.032, 0.135, 0.155, 0.098, 0.155, -0.02), color: L.hair },
      { geo: sbox(0.032, 0.135, 0.155, -0.098, 0.155, -0.02), color: L.hair },
      { geo: sbox(0.068, 0.072, 0.024, 0, 0.205, 0.108, 0.08, 0, 0), color: L.hair },
      { geo: sbox(0.056, 0.082, 0.024, 0.064, 0.198, 0.105, 0.08, 0, -0.06), color: L.hair },
      { geo: sbox(0.056, 0.082, 0.024, -0.064, 0.198, 0.105, 0.08, 0, 0.06), color: L.hair },
      { geo: sbox(0.032, 0.16, 0.052, 0.102, 0.105, 0.044), color: L.hair },
      { geo: sbox(0.032, 0.16, 0.052, -0.102, 0.105, 0.044), color: L.hair }
    );
    for (const side of [1, -1]) {
      parts.push(
        { geo: sbox(0.046, 0.046, 0.046, side * 0.132, 0.21, -0.025), color: L.cap },
        { geo: sbox(0.026, 0.026, 0.018, side * 0.145, 0.225, -0.005, 0, 0, side * -0.25), color: L.capBrim },
        { geo: sbox(0.075, 0.135, 0.078, side * 0.178, 0.16, -0.038, 0, 0, side * 0.26), color: L.hair },
        { geo: taperBox(0.046, 0.05, 0.072, 0.072, 0.19, side * 0.202, -0.065, -0.042), color: L.hair }
      );
    }
    return parts;
  }

  if (style === 'long_beret') {
    // 披肩长发 + 紧贴发顶的法式斜戴贝雷帽（完整太阳穴与后脑发冠包裹，侧面 0 露头皮）
    parts.push(
      { geo: rbox(0.22, 0.115, 0.228, 0, 0.196, -0.008), color: L.hair },
      { geo: sbox(0.036, 0.155, 0.168, 0.098, 0.138, -0.022), color: L.hair },
      { geo: sbox(0.036, 0.155, 0.168, -0.098, 0.138, -0.022), color: L.hair },
      // 柔顺斜分刘海与长侧发
      { geo: sbox(0.11, 0.07, 0.024, -0.025, 0.202, 0.108, 0.08, 0, 0.12), color: L.hair },
      { geo: sbox(0.062, 0.078, 0.024, 0.068, 0.196, 0.105, 0.08, 0, -0.14), color: L.hair },
      { geo: sbox(0.04, 0.28, 0.068, 0.104, 0.058, 0.034), color: L.hair },
      { geo: sbox(0.04, 0.28, 0.068, -0.104, 0.058, 0.034), color: L.hair },
      // 垂至肩胛的披肩长发幕
      { geo: taperBox(0.245, 0.08, 0.222, 0.092, 0.38, 0, -0.175, -0.092), color: L.hair },
      // 紧贴发顶的法式斜戴贝雷帽（消除悬空缝隙）+ 顶蒂 + 帽徽
      { geo: rbox(0.25, 0.068, 0.246, 0.014, 0.232, -0.01, -0.06, 0, -0.15), color: L.cap },
      { geo: sbox(0.022, 0.028, 0.022, 0.026, 0.272, -0.01, 0, 0, -0.15), color: L.cap },
      { geo: sbox(0.034, 0.026, 0.012, -0.055, 0.228, 0.112, 0, 0, 0.08), color: L.capBrim }
    );
    return parts;
  }

  if (style === 'short_spiky') {
    // 男性潮流短发（无帽，层次蓬松发束）
    parts.push(
      { geo: rbox(0.222, 0.095, 0.23, 0, 0.22, -0.006), color: L.hair },
      { geo: sbox(0.205, 0.125, 0.065, 0, 0.155, -0.088), color: L.hair },
      { geo: sbox(0.026, 0.095, 0.085, 0.102, 0.155, 0.012), color: L.hair },
      { geo: sbox(0.026, 0.095, 0.085, -0.102, 0.155, 0.012), color: L.hair },
      // 前额与头顶立体层次刘海发束
      { geo: sbox(0.06, 0.065, 0.035, -0.045, 0.222, 0.108, 0.24, 0, 0.18), color: L.hair },
      { geo: sbox(0.062, 0.072, 0.038, 0.015, 0.23, 0.112, 0.28, 0, -0.12), color: L.hair },
      { geo: sbox(0.052, 0.062, 0.034, 0.072, 0.215, 0.102, 0.2, 0, -0.24), color: L.hair },
      { geo: sbox(0.075, 0.048, 0.095, 0.02, 0.272, 0.02, -0.18, 0, -0.14), color: L.hair }
    );
    return parts;
  }

  if (style === 'bun') {
    // 元气丸子头：顺滑发冠 + 空气刘海 + 两侧碎发 + 高蓬松丸子 + 亮色蝴蝶结丝带
    parts.push(
      { geo: rbox(0.222, 0.115, 0.23, 0, 0.208, -0.008), color: L.hair },
      { geo: sbox(0.212, 0.18, 0.082, 0, 0.125, -0.088), color: L.hair },
      { geo: sbox(0.032, 0.135, 0.155, 0.098, 0.155, -0.02), color: L.hair },
      { geo: sbox(0.032, 0.135, 0.155, -0.098, 0.155, -0.02), color: L.hair },
      { geo: sbox(0.068, 0.072, 0.024, 0, 0.205, 0.108, 0.08, 0, 0), color: L.hair },
      { geo: sbox(0.056, 0.082, 0.024, 0.064, 0.198, 0.105, 0.08, 0, -0.06), color: L.hair },
      { geo: sbox(0.056, 0.082, 0.024, -0.064, 0.198, 0.105, 0.08, 0, 0.06), color: L.hair },
      { geo: sbox(0.030, 0.17, 0.052, 0.104, 0.102, 0.044, 0, 0, 0.05), color: L.hair },
      { geo: sbox(0.030, 0.17, 0.052, -0.104, 0.102, 0.044, 0, 0, -0.05), color: L.hair },
      // 高蓬松丸子主体 + 丝带发圈 + 垂坠小丝带
      { geo: rbox(0.126, 0.105, 0.122, 0, 0.305, -0.042), color: L.hair },
      { geo: sbox(0.118, 0.024, 0.114, 0, 0.262, -0.042), color: L.cap },
      { geo: sbox(0.036, 0.024, 0.016, 0.042, 0.272, -0.104, 0, 0.2, 0.24), color: L.capBrim },
      { geo: sbox(0.036, 0.024, 0.016, -0.042, 0.272, -0.104, 0, -0.2, -0.24), color: L.capBrim },
      { geo: sbox(0.018, 0.085, 0.012, 0.024, 0.222, -0.112, 0.18, 0, -0.14), color: L.capBrim },
      { geo: sbox(0.018, 0.085, 0.012, -0.024, 0.222, -0.112, 0.18, 0, 0.14), color: L.capBrim }
    );
    return parts;
  }

  if (style === 'double_bun') {
    // 灵动双丸子：顺滑发冠 + 空气刘海 + 两侧俏皮丸子 + 对称发圈丝带
    parts.push(
      { geo: rbox(0.222, 0.115, 0.23, 0, 0.208, -0.008), color: L.hair },
      { geo: sbox(0.212, 0.18, 0.08, 0, 0.125, -0.088), color: L.hair },
      { geo: sbox(0.032, 0.135, 0.155, 0.098, 0.155, -0.02), color: L.hair },
      { geo: sbox(0.032, 0.135, 0.155, -0.098, 0.155, -0.02), color: L.hair },
      { geo: sbox(0.068, 0.072, 0.024, 0, 0.205, 0.108, 0.08, 0, 0), color: L.hair },
      { geo: sbox(0.056, 0.082, 0.024, 0.064, 0.198, 0.105, 0.08, 0, -0.06), color: L.hair },
      { geo: sbox(0.056, 0.082, 0.024, -0.064, 0.198, 0.105, 0.08, 0, 0.06), color: L.hair },
      { geo: sbox(0.030, 0.165, 0.052, 0.102, 0.105, 0.044), color: L.hair },
      { geo: sbox(0.030, 0.165, 0.052, -0.102, 0.105, 0.044), color: L.hair }
    );
    for (const side of [1, -1]) {
      parts.push(
        { geo: rbox(0.095, 0.090, 0.092, side * 0.114, 0.276, -0.028, 0, 0, -side * 0.22), color: L.hair },
        { geo: sbox(0.078, 0.022, 0.078, side * 0.102, 0.236, -0.028, 0, 0, -side * 0.22), color: L.cap },
        { geo: sbox(0.024, 0.062, 0.012, side * 0.132, 0.208, -0.066, 0.12, 0, side * 0.24), color: L.capBrim }
      );
    }
    return parts;
  }

  if (style === 'wolf_cut') {
    // 街头狼尾：层次蓬松发顶 + 碎剪斜刘海 + 贴颊鬓角 + 标志性后颈外翻狼尾层次发束
    parts.push(
      { geo: rbox(0.226, 0.105, 0.236, 0, 0.214, -0.008), color: L.hair },
      { geo: sbox(0.214, 0.155, 0.075, 0, 0.135, -0.090), color: L.hair },
      { geo: sbox(0.030, 0.145, 0.115, 0.102, 0.132, 0.004), color: L.hair },
      { geo: sbox(0.030, 0.145, 0.115, -0.102, 0.132, 0.004), color: L.hair },
      // 层次感碎刘海
      { geo: sbox(0.058, 0.078, 0.028, -0.054, 0.206, 0.108, 0.12, 0, 0.14), color: L.hair },
      { geo: sbox(0.062, 0.074, 0.030, 0.008, 0.214, 0.110, 0.16, 0, -0.08), color: L.hair },
      { geo: sbox(0.054, 0.082, 0.028, 0.066, 0.202, 0.105, 0.12, 0, -0.16), color: L.hair },
      // 后颈标志性外翘狼尾层次发尾
      { geo: taperBox(0.235, 0.065, 0.195, 0.072, 0.165, 0, -0.045, -0.110, 0.032), color: L.hair },
      { geo: sbox(0.055, 0.125, 0.042, 0.086, 0.018, -0.088, -0.16, 0, -0.18), color: L.hair },
      { geo: sbox(0.055, 0.125, 0.042, -0.086, 0.018, -0.088, -0.16, 0, 0.18), color: L.hair }
    );
    return parts;
  }

  if (style === 'curtain') {
    // 清爽中分：微蓬圆顶 + 左右轻盈中分逗号八字刘海（露出额心眉眼）+ 利落侧后发
    parts.push(
      { geo: rbox(0.224, 0.105, 0.232, 0, 0.216, -0.008), color: L.hair },
      { geo: sbox(0.208, 0.140, 0.068, 0, 0.148, -0.088), color: L.hair },
      { geo: sbox(0.028, 0.125, 0.115, 0.102, 0.145, -0.004), color: L.hair },
      { geo: sbox(0.028, 0.125, 0.115, -0.102, 0.145, -0.004), color: L.hair },
      // 中分八字逗号刘海（左右对称弧形微翘）
      { geo: sbox(0.072, 0.086, 0.028, 0.056, 0.200, 0.108, 0.12, -0.16, -0.26), color: L.hair },
      { geo: sbox(0.072, 0.086, 0.028, -0.056, 0.200, 0.108, 0.12, 0.16, 0.26), color: L.hair },
      { geo: sbox(0.034, 0.095, 0.036, 0.096, 0.148, 0.068, 0, 0, -0.08), color: L.hair },
      { geo: sbox(0.034, 0.095, 0.036, -0.096, 0.148, 0.068, 0, 0, 0.08), color: L.hair }
    );
    return parts;
  }

  if (style === 'bucket_hat') {
    // 工装渔夫帽：微锥圆筒帽冠 + 撞色帽带 + 360° 微下斜宽帽檐 + 下沿露出自然刘海与后发
    const crown = new THREE.CylinderGeometry(0.118, 0.132, 0.092, SEGMENTS.thinCylinderMax);
    crown.translate(0, 0.258, -0.004);
    const band = new THREE.CylinderGeometry(0.131, 0.135, 0.022, SEGMENTS.thinCylinderMax);
    band.translate(0, 0.218, -0.004);
    const brim = new THREE.CylinderGeometry(0.134, 0.178, 0.028, SEGMENTS.thinCylinderMax);
    brim.translate(0, 0.198, -0.004);
    parts.push(
      { geo: sbox(0.204, 0.105, 0.066, 0, 0.155, -0.086), color: L.hair },
      { geo: sbox(0.024, 0.088, 0.078, 0.100, 0.145, 0.020), color: L.hair },
      { geo: sbox(0.024, 0.088, 0.078, -0.100, 0.145, 0.020), color: L.hair },
      { geo: sbox(0.145, 0.038, 0.022, 0, 0.184, 0.104, 0.08, 0, 0), color: L.hair },
      { geo: crown, color: L.cap },
      { geo: band, color: L.capBrim },
      { geo: brim, color: L.cap },
      { geo: sbox(0.044, 0.022, 0.012, 0, 0.238, 0.128), color: L.capLogo }
    );
    return parts;
  }

  if (style === 'beanie') {
    // 男性街头卷边冷帽 + 露出前刘海
    parts.push(
      { geo: sbox(0.20, 0.09, 0.06, 0, 0.165, -0.085), color: L.hair },
      { geo: sbox(0.024, 0.075, 0.07, 0.10, 0.15, 0.025), color: L.hair },
      { geo: sbox(0.024, 0.075, 0.07, -0.10, 0.15, 0.025), color: L.hair },
      { geo: sbox(0.14, 0.042, 0.022, 0, 0.195, 0.106, 0.1, 0, 0), color: L.hair },
      // 针织冷帽主体与翻边
      { geo: taperBox(0.225, 0.232, 0.165, 0.175, 0.115, 0, 0.21, -0.004), color: L.cap },
      { geo: rbox(0.236, 0.052, 0.242, 0, 0.215, -0.004), color: L.capBrim },
      { geo: sbox(0.056, 0.032, 0.012, 0.055, 0.216, 0.12), color: L.capLogo }
    );
    return parts;
  }

  // 默认 cap_back（经典反戴棒球帽）
  parts.push(
    { geo: sbox(0.2, 0.08, 0.06, 0, 0.17, -0.085), color: L.hair },
    { geo: sbox(0.022, 0.07, 0.07, 0.1, 0.15, 0.025), color: L.hair },
    { geo: sbox(0.022, 0.07, 0.07, -0.1, 0.15, 0.025), color: L.hair },
    { geo: taperBox(0.225, 0.235, 0.19, 0.2, 0.09, 0, 0.2, -0.003), color: L.cap },
    { geo: sbox(0.15, 0.03, 0.02, 0, 0.25, 0.11), color: L.cap },
    { geo: rbox(0.2, 0.018, 0.13, 0, 0.215, -0.17, 0.12, 0, 0), color: L.capBrim },
    { geo: sbox(0.07, 0.04, 0.012, 0, 0.245, -0.118), color: L.capLogo },
    { geo: sbox(0.04, 0.02, 0.04, 0, 0.292, 0), color: L.cap }
  );
  return parts;
}

// ---------- 6 款 0 额外 Draw Call 头部/颈部配饰构建器 ----------
function buildAccessoryHeadParts(L) {
  const acc = L.accessory || 'none';
  if (acc === 'none' || acc === 'headphones') return [];
  const parts = [];
  const ey = L.gender === 'female' ? 0.132 : 0.134;

  if (acc === 'round_glasses') {
    const frameCol = 0x2c2832;
    const z = 0.121;
    const r = 0.025;
    const segs = 6;
    for (const side of [1, -1]) {
      const cx = side * 0.047;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const a2 = ((i + 1) / segs) * Math.PI * 2;
        const mx = cx + (Math.cos(a) + Math.cos(a2)) * 0.5 * r;
        const my = ey + (Math.sin(a) + Math.sin(a2)) * 0.5 * r;
        const len = 2 * r * Math.sin(Math.PI / segs) + 0.004;
        parts.push({
          geo: sbox(len, 0.0055, 0.006, mx, my, z, 0, 0, a + Math.PI / segs + Math.PI / 2),
          color: frameCol,
        });
      }
      // 镜腿延伸至耳畔
      parts.push({ geo: sbox(0.0055, 0.0055, 0.115, side * 0.104, ey + 0.003, 0.062, 0, side * 0.12, 0), color: frameCol });
    }
    // 鼻梁架
    parts.push({ geo: sbox(0.044, 0.0055, 0.006, 0, ey + 0.005, z), color: frameCol });
    return parts;
  }

  if (acc === 'square_glasses') {
    const frameCol = 0x1b1d24;
    const z = 0.121;
    for (const side of [1, -1]) {
      const cx = side * 0.048;
      parts.push(
        { geo: sbox(0.060, 0.008, 0.007, cx, ey + 0.021, z), color: frameCol },
        { geo: sbox(0.060, 0.007, 0.007, cx, ey - 0.020, z), color: frameCol },
        { geo: sbox(0.007, 0.044, 0.007, cx - 0.027, ey, z), color: frameCol },
        { geo: sbox(0.007, 0.044, 0.007, cx + 0.027, ey, z), color: frameCol },
        { geo: sbox(0.007, 0.008, 0.118, side * 0.104, ey + 0.008, 0.062, 0, side * 0.12, 0), color: frameCol }
      );
    }
    parts.push({ geo: sbox(0.036, 0.008, 0.007, 0, ey + 0.012, z), color: frameCol });
    return parts;
  }

  if (acc === 'sunglasses') {
    const frameCol = 0x181a20;
    const lensCol = 0x151a28;
    const glintCol = 0x7689a8;
    const z = 0.121;
    for (const side of [1, -1]) {
      const cx = side * 0.049;
      parts.push(
        { geo: sbox(0.066, 0.042, 0.007, cx, ey, z), color: frameCol },
        { geo: sbox(0.056, 0.032, 0.008, cx, ey - 0.001, z + 0.001), color: lensCol },
        { geo: sbox(0.024, 0.005, 0.004, cx - side * 0.008, ey + 0.006, z + 0.005, 0, 0, -0.42), color: glintCol },
        { geo: sbox(0.008, 0.010, 0.118, side * 0.104, ey + 0.008, 0.062, 0, side * 0.12, 0), color: frameCol }
      );
    }
    parts.push({ geo: sbox(0.042, 0.009, 0.007, 0, ey + 0.014, z), color: frameCol });
    return parts;
  }

  if (acc === 'mask') {
    // 街头黑色立体折褶口罩（干净覆盖口鼻下半脸，完整露出灵动眉眼）
    const maskMain = 0x1d2028;
    const maskPleat = 0x2c313d;
    const strapCol = 0x353b46;
    parts.push(
      { geo: sbox(0.112, 0.084, 0.016, 0, 0.056, 0.115), color: maskMain },
      { geo: sbox(0.068, 0.080, 0.014, 0.072, 0.056, 0.096, 0, 0.56, 0), color: maskMain },
      { geo: sbox(0.068, 0.080, 0.014, -0.072, 0.056, 0.096, 0, -0.56, 0), color: maskMain },
      { geo: sbox(0.098, 0.006, 0.006, 0, 0.070, 0.124), color: maskPleat },
      { geo: sbox(0.098, 0.006, 0.006, 0, 0.044, 0.124), color: maskPleat },
      { geo: sbox(0.006, 0.007, 0.088, 0.101, 0.088, 0.045, 0.25, 0, 0), color: strapCol },
      { geo: sbox(0.006, 0.007, 0.088, -0.101, 0.088, 0.045, 0.25, 0, 0), color: strapCol }
    );
    return parts;
  }

  return parts;
}

function buildAccessoryChestParts(L, isFemale) {
  if (L.accessory !== 'headphones') return [];
  const bandCol = 0x222630;
  const cupCol = 0x1a1e26;
  const accentCol = L.capBrim || L.vestTrim || 0x38c9b0;
  const xOff = isFemale ? 0.086 : 0.098;
  const zOff = isFemale ? 0.076 : 0.090;
  const parts = [
    // 后颈头梁弧环（贴合衣领零穿模）
    { geo: sbox(isFemale ? 0.16 : 0.18, 0.022, 0.022, 0, 0.236, -0.068), color: bandCol },
    { geo: sbox(0.022, 0.022, 0.145, xOff, 0.228, 0.005, 0.18, 0, 0), color: bandCol },
    { geo: sbox(0.022, 0.022, 0.145, -xOff, 0.228, 0.005, 0.18, 0, 0), color: bandCol },
  ];
  for (const side of [1, -1]) {
    const cup = new THREE.CylinderGeometry(0.045, 0.045, 0.028, SEGMENTS.thinCylinder);
    cup.rotateZ(Math.PI / 2);
    cup.rotateY(side * 0.35);
    cup.translate(side * (xOff + 0.006), 0.194, zOff);
    parts.push({ geo: cup, color: cupCol });

    const ring = new THREE.CylinderGeometry(0.032, 0.032, 0.032, SEGMENTS.thinCylinder);
    ring.rotateZ(Math.PI / 2);
    ring.rotateY(side * 0.35);
    ring.translate(side * (xOff + 0.008), 0.194, zOff);
    parts.push({ geo: ring, color: accentCol });
  }
  return parts;
}

// ---------- Phase 2 高定套装 / 29 校校徽 / 背饰 / 手持件共享缓存构建器 ----------
function getSchoolCrestAsset(theme, isFemale) {
  const key = `crest_v1:${theme.id}:${isFemale ? 'f' : 'm'}`;
  return getOrCreateCached(SCHOOL_CREST_CACHE, key, () => {
    let tex;
    if (typeof document === 'undefined') {
      const data = new Uint8Array([255, 255, 255, 255]);
      tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
    } else {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const g = c.getContext('2d');
      if (g) {
        g.clearRect(0, 0, 256, 128);
        // 左半区 [0..128]: 胸口复古校徽
        g.fillStyle = theme.plaqueBgHex || '#1f4268';
        g.strokeStyle = theme.accentHex || '#e2b94b';
        g.lineWidth = 6;
        g.beginPath();
        g.roundRect(10, 12, 108, 104, 18);
        g.fill();
        g.stroke();
        g.fillStyle = theme.plaqueTextHex || '#fff4d2';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '900 22px "PingFang SC","Microsoft YaHei",sans-serif';
        const shortLabel = (theme.shortName || '柳州母校').slice(0, 5);
        g.fillText(shortLabel, 64, 54, 96);
        g.font = '800 13px "PingFang SC","Microsoft YaHei",sans-serif';
        g.fillStyle = theme.accentHex || '#e2b94b';
        g.fillText('LIUZHOU', 64, 86, 92);

        // 右半区 [128..256]: 背部大号校名印花
        g.fillStyle = theme.plaqueBgHex || '#1f4268';
        g.strokeStyle = theme.accentHex || '#e2b94b';
        g.lineWidth = 5;
        g.beginPath();
        g.roundRect(134, 18, 116, 92, 12);
        g.fill();
        g.stroke();
        g.fillStyle = theme.plaqueTextHex || '#fff4d2';
        g.font = '900 24px "PingFang SC","Microsoft YaHei",sans-serif';
        g.fillText(shortLabel, 192, 54, 104);
        g.font = '800 12px "PingFang SC","Microsoft YaHei",sans-serif';
        g.fillStyle = theme.accentHex || '#e2b94b';
        g.fillText('柳州母校限定', 192, 86, 104);
      }
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
    }

    const frontZ = isFemale ? 0.114 : 0.135;
    const backZ = isFemale ? -0.112 : -0.132;
    const frontGeo = new THREE.PlaneGeometry(0.088, 0.082);
    const fUv = frontGeo.attributes.uv;
    for (let i = 0; i < fUv.count; i++) fUv.setX(i, fUv.getX(i) * 0.5);
    frontGeo.translate(isFemale ? 0.082 : 0.104, 0.138, frontZ);

    const backGeo = new THREE.PlaneGeometry(0.22, 0.15);
    backGeo.rotateY(Math.PI);
    const bUv = backGeo.attributes.uv;
    for (let i = 0; i < bUv.count; i++) bUv.setX(i, 0.5 + bUv.getX(i) * 0.5);
    backGeo.translate(0, 0.11, backZ);

    const geo = mergeGeometries([frontGeo, backGeo], false);
    frontGeo.dispose();
    backGeo.dispose();
    geo.name = 'SchoolUniformCrest';

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.FrontSide,
    });
    return { geo, mat };
  });
}

function getBackpackGeometry(backpackId) {
  if (!backpackId || backpackId === 'back_none') return null;
  return getOrCreateCached(COSMETIC_GEO_CACHE, `back:${backpackId}`, () => {
    const parts = [];
    if (backpackId === 'back_skateboard') {
      // 荧光青柠涂鸦双翘板斜背（<= 140 tris）
      parts.push(
        { geo: sbox(0.18, 0.58, 0.022, 0, 0.06, -0.165, 0, 0, 0.36), color: 0xccf73a, disposeSource: true },
        { geo: sbox(0.165, 0.11, 0.022, -0.108, 0.34, -0.154, 0.24, 0, 0.36), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.165, 0.11, 0.022, 0.108, -0.22, -0.154, -0.24, 0, 0.36), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.08, 0.32, 0.026, 0, 0.06, -0.167, 0, 0, 0.36), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.14, 0.032, 0.032, -0.055, 0.21, -0.19, 0, 0, 0.36), color: 0x94a3b8, disposeSource: true },
        { geo: sbox(0.14, 0.032, 0.032, 0.055, -0.09, -0.19, 0, 0, 0.36), color: 0x94a3b8, disposeSource: true },
        { geo: sbox(0.036, 0.048, 0.048, -0.125, 0.185, -0.20, 0, 0, 0.36), color: 0xff4d5a, disposeSource: true },
        { geo: sbox(0.036, 0.048, 0.048, 0.015, 0.235, -0.20, 0, 0, 0.36), color: 0xff4d5a, disposeSource: true },
        { geo: sbox(0.036, 0.048, 0.048, -0.015, -0.115, -0.20, 0, 0, 0.36), color: 0xff4d5a, disposeSource: true },
        { geo: sbox(0.036, 0.048, 0.048, 0.125, -0.065, -0.20, 0, 0, 0.36), color: 0xff4d5a, disposeSource: true }
      );
    } else if (backpackId === 'back_luosifen_pack') {
      // 螺蛳粉联名潮酷红金双肩包（<= 120 tris）
      parts.push(
        { geo: sbox(0.28, 0.34, 0.12, 0, 0.06, -0.185), color: 0xe63946, disposeSource: true },
        { geo: sbox(0.26, 0.06, 0.11, 0, 0.24, -0.182), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.22, 0.14, 0.05, 0, -0.02, -0.255), color: 0xffd166, disposeSource: true },
        { geo: sbox(0.14, 0.08, 0.02, 0, 0.12, -0.25), color: 0xfefae0, disposeSource: true },
        { geo: sbox(0.11, 0.025, 0.024, 0, 0.155, -0.254), color: 0xd94a3a, disposeSource: true },
        { geo: sbox(0.04, 0.26, 0.025, 0.11, 0.09, -0.125), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.04, 0.26, 0.025, -0.11, 0.09, -0.125), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.08, 0.028, 0.02, 0, 0.28, -0.182), color: 0xccf73a, disposeSource: true }
      );
    } else if (backpackId === 'back_electric_guitar' || backpackId === 'back_guitar') {
      // 霓虹舞台电吉他斜背（<= 140 tris）
      parts.push(
        { geo: sbox(0.24, 0.28, 0.042, 0.07, -0.06, -0.175, 0, 0, -0.52), color: 0xf59e0b, disposeSource: true },
        { geo: sbox(0.18, 0.14, 0.044, 0.01, 0.05, -0.175, 0, 0, -0.52), color: 0xe53935, disposeSource: true },
        { geo: sbox(0.14, 0.16, 0.012, 0.055, -0.03, -0.198, 0, 0, -0.52), color: 0xf8fafc, disposeSource: true },
        { geo: sbox(0.08, 0.025, 0.016, 0.08, -0.09, -0.20, 0, 0, -0.52), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.046, 0.42, 0.026, -0.12, 0.24, -0.175, 0, 0, -0.52), color: 0x262932, disposeSource: true },
        { geo: sbox(0.072, 0.11, 0.024, -0.235, 0.43, -0.175, 0, 0, -0.52), color: 0xf59e0b, disposeSource: true },
        { geo: sbox(0.018, 0.34, 0.01, -0.04, 0.12, -0.155, 0, 0, -0.52), color: 0x14181f, disposeSource: true }
      );
    } else if (backpackId === 'back_pixel_wings') {
      // 星海像素流光翼（0 动态光源，高明度青柠/冰蓝像素羽毛 <= 180 tris）
      parts.push({ geo: sbox(0.12, 0.14, 0.04, 0, 0.12, -0.145), color: 0x14181f, disposeSource: true });
      for (const side of [1, -1]) {
        parts.push(
          { geo: sbox(0.24, 0.055, 0.022, side * 0.18, 0.22, -0.175, 0, -side * 0.26, side * 0.28), color: 0xccf73a, disposeSource: true },
          { geo: sbox(0.32, 0.055, 0.022, side * 0.34, 0.29, -0.215, 0, -side * 0.28, side * 0.18), color: 0xccf73a, disposeSource: true },
          { geo: sbox(0.26, 0.050, 0.022, side * 0.28, 0.15, -0.20, 0, -side * 0.28, side * 0.06), color: 0x38e8ff, disposeSource: true },
          { geo: sbox(0.22, 0.046, 0.022, side * 0.22, 0.06, -0.19, 0, -side * 0.26, -side * 0.08), color: 0xffffff, disposeSource: true },
          { geo: sbox(0.16, 0.042, 0.022, side * 0.16, -0.03, -0.18, 0, -side * 0.24, -side * 0.20), color: 0x38e8ff, disposeSource: true }
        );
      }
    }
    return parts.length ? mergeWithVertexColors(parts, { name: `Backpack_${backpackId}` }) : null;
  });
}

function getHandheldGeometry(handheldId) {
  if (!handheldId || handheldId === 'hand_none') return null;
  return getOrCreateCached(COSMETIC_GEO_CACHE, `hand:${handheldId}`, () => {
    const parts = [];
    if (handheldId === 'hand_lemon_tea') {
      parts.push(
        { geo: new THREE.CylinderGeometry(0.042, 0.032, 0.135, 8), color: 0xffe26a, pos: [0, -0.055, 0.055], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.046, 0.045, 0.02, 8), color: 0xff85b3, pos: [0, 0.015, 0.055], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.038, 0.034, 0.035, 8), color: 0x00b894, pos: [0, -0.055, 0.055], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.005, 0.005, 0.09, 6), color: 0xccf73a, pos: [0.008, 0.055, 0.055], rot: [0.18, 0, -0.15], disposeSource: true }
      );
    } else if (handheldId === 'hand_oil_tea') {
      parts.push(
        { geo: new THREE.CylinderGeometry(0.072, 0.044, 0.062, 8), color: 0xe9eef2, pos: [0, -0.065, 0.07], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.065, 0.065, 0.01, 8), color: 0xc89b44, pos: [0, -0.038, 0.07], disposeSource: true },
        { geo: sbox(0.024, 0.012, 0.024, -0.016, -0.032, 0.072), color: 0x4e7c44, disposeSource: true },
        { geo: sbox(0.026, 0.012, 0.022, 0.018, -0.032, 0.064), color: 0xf4dca0, disposeSource: true }
      );
    } else if (handheldId === 'hand_film_camera') {
      parts.push(
        { geo: sbox(0.125, 0.074, 0.052, 0, -0.06, 0.058), color: 0x22262e, disposeSource: true },
        { geo: sbox(0.127, 0.022, 0.054, 0, -0.03, 0.058), color: 0xd8dee6, disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.026, 0.028, 0.042, 8), color: 0xcbd5e1, pos: [0.006, -0.062, 0.095], rot: [Math.PI / 2, 0, 0], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.019, 0.019, 0.01, 8), color: 0x162436, pos: [0.006, -0.062, 0.115], rot: [Math.PI / 2, 0, 0], disposeSource: true },
        { geo: sbox(0.016, 0.012, 0.016, -0.042, -0.015, 0.058), color: 0xff4d5a, disposeSource: true }
      );
    } else if (handheldId === 'hand_neon_mic' || handheldId === 'hand_neon_baton') {
      // 霓虹巡演无线麦（炭黑握柄 + 荧光青柠光环 + 樱粉金属网头）
      parts.push(
        { geo: new THREE.CylinderGeometry(0.014, 0.012, 0.15, 6), color: 0x14181f, pos: [0, -0.04, 0.06], rot: [0.62, 0, 0], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.018, 0.018, 0.024, 6), color: 0xccf73a, pos: [0, 0.02, 0.105], rot: [0.62, 0, 0], disposeSource: true },
        { geo: new THREE.SphereGeometry(0.032, 8, 6), color: 0xec4899, pos: [0, 0.055, 0.132], disposeSource: true }
      );
    }
    return parts.length ? mergeWithVertexColors(parts, { name: `Handheld_${handheldId}` }) : null;
  });
}

function getProEmotePropGeometry(propName) {
  return getOrCreateCached(COSMETIC_GEO_CACHE, `emoteProp:${propName}`, () => {
    const parts = [];
    if (propName === 'skateboard') {
      parts.push(
        { geo: sbox(0.22, 0.024, 0.74, 0, 0, 0), color: 0xccf73a, disposeSource: true },
        { geo: sbox(0.16, 0.028, 0.42, 0, 0.002, 0), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.18, 0.036, 0.04, 0, -0.032, 0.22), color: 0x94a3b8, disposeSource: true },
        { geo: sbox(0.18, 0.036, 0.04, 0, -0.032, -0.22), color: 0x94a3b8, disposeSource: true },
        { geo: sbox(0.04, 0.052, 0.052, 0.10, -0.04, 0.22), color: 0xff4d5a, disposeSource: true },
        { geo: sbox(0.04, 0.052, 0.052, -0.10, -0.04, 0.22), color: 0xff4d5a, disposeSource: true },
        { geo: sbox(0.04, 0.052, 0.052, 0.10, -0.04, -0.22), color: 0xff4d5a, disposeSource: true },
        { geo: sbox(0.04, 0.052, 0.052, -0.10, -0.04, -0.22), color: 0xff4d5a, disposeSource: true }
      );
    } else if (propName === 'guitar') {
      parts.push(
        { geo: sbox(0.28, 0.24, 0.044, -0.06, -0.02, 0.18, 0, 0, 0.32), color: 0xff4d5a, disposeSource: true },
        { geo: sbox(0.16, 0.14, 0.014, -0.04, -0.01, 0.205, 0, 0, 0.32), color: 0xf8fafc, disposeSource: true },
        { geo: sbox(0.42, 0.046, 0.026, 0.24, 0.08, 0.18, 0, 0, 0.32), color: 0x1e222b, disposeSource: true },
        { geo: sbox(0.11, 0.07, 0.024, 0.46, 0.15, 0.18, 0, 0, 0.32), color: 0xccf73a, disposeSource: true }
      );
    } else if (propName === 'basketball') {
      parts.push(
        { geo: new THREE.SphereGeometry(0.115, 10, 7), color: 0xee6c29, pos: [0, 0.125, 0.02], disposeSource: true },
        { geo: sbox(0.236, 0.012, 0.012, 0, 0.125, 0.02), color: 0x14181f, disposeSource: true },
        { geo: sbox(0.012, 0.236, 0.012, 0, 0.125, 0.02), color: 0x14181f, disposeSource: true }
      );
    }
    return parts.length ? mergeWithVertexColors(parts, { name: `EmoteProp_${propName}` }) : null;
  });
}

function buildBikerHelmetParts(accentCol) {
  return [
    { geo: rbox(0.236, 0.238, 0.252, 0, 0.132, 0.002), color: 0x181b22 },
    { geo: sbox(0.195, 0.078, 0.032, 0, 0.132, 0.124), color: 0x101826 },
    { geo: sbox(0.182, 0.022, 0.014, 0, 0.156, 0.136), color: 0x38e8ff },
    { geo: sbox(0.036, 0.22, 0.235, 0, 0.158, -0.008), color: accentCol },
    { geo: sbox(0.20, 0.056, 0.062, 0, 0.042, 0.105), color: 0x242934 },
  ];
}

// ---------- 构建并缓存单套 Look 的合批几何体原型（引用计数 LRU 上限 64） ----------
function buildAvatarPrototype(rawL) {
  const outfitId = rawL.outfitId && rawL.outfitId !== 'outfit_none' ? rawL.outfitId : '';
  const outfitDef = outfitId ? getOutfitDef(outfitId) : null;
  const schoolTheme = outfitId === 'outfit_school_retro' ? resolveSchoolUniformTheme(rawL.homeSchool) : null;
  const isFemale = rawL.gender === 'female';

  // 若穿戴高定套装，将配色与下装/上衣基调无缝映射至套装色板（0 额外 Draw Call）
  let L = rawL;
  if (outfitDef && outfitDef.palette) {
    const p = outfitDef.palette;
    const isSchool = Boolean(schoolTheme);
    const bodyCol = isSchool ? schoolTheme.primaryInt : p.body;
    const trimCol = isSchool ? schoolTheme.secondaryInt : p.trim;
    const stripeCol = isSchool ? schoolTheme.accentInt : p.stripe;
    const pantsCol = isSchool ? schoolTheme.secondaryInt : p.pants;
    L = {
      ...rawL,
      hoodie: bodyCol,
      hoodieTrim: trimCol,
      vest: trimCol,
      vestTrim: stripeCol,
      pants: pantsCol,
      pantsPocket: p.femalePanel ?? stripeCol,
      shoe: p.shoe ?? rawL.shoe,
      shoeAccent: isSchool ? schoolTheme.accentInt : (p.shoeAccent ?? stripeCol),
      showBag: false,
    };
  }

  const isSkirt =
    outfitId === 'outfit_bauhinia_mamian'
      ? true
      : outfitId
        ? false
        : L.bottomStyle === 'skirt';
  const isSlim = outfitId ? !isSkirt : L.bottomStyle === 'slim_pants';
  const isShorts = !outfitId && L.bottomStyle === 'shorts';
  const topStyle =
    outfitId === 'outfit_yaobu_hanfu' || outfitId === 'outfit_bauhinia_mamian'
      ? 'guofeng'
      : outfitId === 'outfit_school_retro'
        ? 'varsity'
        : outfitId
          ? 'clean_tee'
          : L.topStyle || (isFemale ? 'cardigan' : 'street_vest');
  const showBag = L.showBag !== false;
  const BIND = getBindLayout(isFemale);

  // 1. 上半身 + 头部（绑定骨骼：0=hips, 1=spineVis, 2=chestVis, 3=headVis）
  const hipsParts = [];
  if (isSkirt) {
    // 立体百褶短裙（12 片环绕立体褶皱 + 下摆对比滚边 + 内部安全裤）
    hipsParts.push(
      { geo: sbox(0.30, 0.065, 0.195, 0, -0.005, 0), color: L.pants },
      { geo: sbox(0.305, 0.028, 0.20, 0, 0.04, 0), color: L.vestTrim },
      { geo: sbox(0.275, 0.14, 0.18, 0, -0.09, 0), color: L.sole }
    );
    const pleats = 12;
    for (let i = 0; i < pleats; i++) {
      const a = (i / pleats) * Math.PI * 2;
      const r = i % 2 === 0 ? 0.176 : 0.164;
      const px = Math.sin(a) * r * 1.06;
      const pz = Math.cos(a) * r * 0.78;
      const panel = new THREE.BoxGeometry(0.095, 0.27, 0.022);
      panel.rotateX(-0.22);
      panel.rotateY(a);
      panel.translate(px, -0.165, pz);
      hipsParts.push({ geo: panel, color: L.pants });

      const hem = new THREE.BoxGeometry(0.102, 0.024, 0.026);
      hem.rotateX(-0.22);
      hem.rotateY(a);
      hem.translate(px * 1.15, -0.285, pz * 1.15);
      hipsParts.push({ geo: hem, color: L.pantsPocket });
    }
  } else if (isFemale) {
    hipsParts.push(
      { geo: taperBox(0.30, 0.20, 0.28, 0.185, 0.15, 0, -0.075, 0), color: L.pants },
      { geo: sbox(0.295, 0.032, 0.195, 0, 0.065, 0), color: L.sole }
    );
  } else {
    hipsParts.push(
      { geo: taperBox(0.34, 0.22, 0.33, 0.21, 0.16, 0, -0.08, 0), color: L.pants },
      { geo: sbox(0.345, 0.04, 0.225, 0, 0.07, 0), color: L.sole }
    );
  }

  // 腰部内搭/衣摆（按 5 种 topStyle 定制下摆配色 + 可开关斜挎包）
  const torsoMainCol = topStyle === 'varsity' || topStyle === 'guofeng' ? L.vest : L.hoodie;
  const torsoHemCol = topStyle === 'varsity' ? L.vestTrim : L.hoodieTrim;
  const spineParts = isFemale
    ? [
        { geo: taperBox(0.29, 0.20, 0.32, 0.21, 0.29, 0, -0.06, 0), color: torsoMainCol },
        { geo: sbox(0.298, 0.036, 0.206, 0, -0.06, 0), color: torsoHemCol },
      ]
    : [
        { geo: taperBox(0.4, 0.27, 0.41, 0.26, 0.3, 0, -0.07, 0), color: torsoMainCol },
        { geo: sbox(0.406, 0.05, 0.276, 0, -0.07, 0), color: torsoHemCol },
      ];
  if (showBag) {
    if (isFemale) {
      spineParts.push(
        { geo: rbox(0.145, 0.10, 0.056, 0.135, 0.01, 0.125, 0, 0, 0.08), color: L.bag },
        { geo: sbox(0.145, 0.018, 0.06, 0.135, 0.058, 0.127, 0, 0, 0.08), color: L.vestTrim }
      );
    } else {
      spineParts.push(
        { geo: rbox(0.2, 0.12, 0.07, 0.13, 0.03, 0.15, 0, 0, 0.08), color: L.bag },
        { geo: sbox(0.2, 0.025, 0.075, 0.13, 0.09, 0.152, 0, 0, 0.08), color: L.vestTrim }
      );
    }
  }

  // 胸腔 5 款上衣版型（street_vest / clean_tee / varsity / cardigan / guofeng）
  const wBot = isFemale ? 0.30 : 0.39;
  const dBot = isFemale ? 0.19 : 0.24;
  const wTop = isFemale ? 0.38 : 0.48;
  const dTop = isFemale ? 0.21 : 0.25;
  const frontZ = isFemale ? 0.108 : 0.128;
  const chestParts = [];

  if (topStyle === 'clean_tee') {
    // 清爽T恤：纯色利落圆领短袖，无马甲累赘，清爽领口罗纹 + 简约胸口条纹装饰
    chestParts.push(
      { geo: taperBox(wBot, dBot, wTop, dTop, 0.37, 0, -0.12, 0), color: L.hoodie },
      { geo: sbox(isFemale ? 0.18 : 0.21, 0.028, isFemale ? 0.155 : 0.18, 0, 0.246, -0.002), color: L.hoodieTrim },
      { geo: sbox(isFemale ? 0.062 : 0.072, 0.064, 0.012, isFemale ? 0.082 : 0.104, 0.125, frontZ), color: L.vestTrim },
      { geo: sbox(isFemale ? 0.064 : 0.074, 0.012, 0.014, isFemale ? 0.082 : 0.104, 0.155, frontZ + 0.001), color: L.hoodieTrim }
    );
  } else if (topStyle === 'varsity') {
    // 学院棒球服：撞色衣身 + 中央按扣门襟 + 条纹棒球立领 + 复古字母胸章
    chestParts.push(
      { geo: taperBox(wBot + 0.01, dBot + 0.01, wTop + 0.01, dTop + 0.01, 0.37, 0, -0.12, 0), color: L.vest },
      { geo: sbox(0.030, 0.35, 0.012, 0, 0.055, frontZ + 0.002), color: L.hoodie },
      { geo: sbox(0.014, 0.014, 0.014, 0, 0.18, frontZ + 0.005), color: L.vestTrim },
      { geo: sbox(0.014, 0.014, 0.014, 0, 0.09, frontZ + 0.005), color: L.vestTrim },
      { geo: sbox(0.014, 0.014, 0.014, 0, 0.00, frontZ + 0.005), color: L.vestTrim },
      // 棒球条纹领口 + 左侧复古学院徽章
      { geo: sbox(isFemale ? 0.195 : 0.225, 0.036, isFemale ? 0.17 : 0.195, 0, 0.252, -0.004), color: L.vestTrim },
      { geo: sbox(isFemale ? 0.175 : 0.205, 0.014, isFemale ? 0.176 : 0.200, 0, 0.252, -0.004), color: L.hoodie },
      { geo: sbox(0.062, 0.066, 0.012, isFemale ? 0.088 : 0.112, 0.135, frontZ + 0.003), color: L.capBrim },
      { geo: sbox(0.036, 0.040, 0.014, isFemale ? 0.088 : 0.112, 0.135, frontZ + 0.005), color: L.hoodie }
    );
  } else if (topStyle === 'cardigan') {
    // 针织开衫：敞怀针织前片 + 利落内搭翻领衬衫 + 精致领饰
    const pW = isFemale ? 0.135 : 0.168;
    const pWTop = isFemale ? 0.155 : 0.192;
    const pX = isFemale ? 0.108 : 0.132;
    chestParts.push(
      { geo: taperBox(wBot, dBot, wTop, dTop, 0.37, 0, -0.12, 0), color: L.hoodie },
      { geo: taperBox(pW, dBot + 0.032, pWTop, dTop + 0.012, 0.33, pX, -0.09, 0.005), color: L.vest },
      { geo: taperBox(pW, dBot + 0.032, pWTop, dTop + 0.012, 0.33, -pX, -0.09, 0.005), color: L.vest },
      { geo: sbox(0.014, 0.29, 0.014, isFemale ? 0.038 : 0.044, 0.065, frontZ + 0.005), color: L.vestTrim },
      { geo: sbox(0.014, 0.29, 0.014, -(isFemale ? 0.038 : 0.044), 0.065, frontZ + 0.005), color: L.vestTrim },
      { geo: sbox(isFemale ? 0.25 : 0.29, 0.042, 0.06, 0, 0.242, -0.055), color: L.hoodieTrim },
      { geo: sbox(isFemale ? 0.072 : 0.022, isFemale ? 0.034 : 0.16, 0.016, 0, isFemale ? 0.22 : 0.13, frontZ + 0.003), color: isFemale ? L.cap : L.hoodieTrim }
    );
  } else if (topStyle === 'guofeng') {
    // 窑埠新中式：中式立领 + 右斜大襟滚边 + 3 对精致玉金盘扣
    chestParts.push(
      { geo: taperBox(wBot + 0.008, dBot + 0.008, wTop + 0.008, dTop + 0.008, 0.37, 0, -0.12, 0), color: L.vest },
      // 立领
      { geo: sbox(isFemale ? 0.155 : 0.185, 0.052, isFemale ? 0.145 : 0.168, 0, 0.258, -0.002), color: L.vestTrim },
      { geo: sbox(isFemale ? 0.142 : 0.172, 0.038, isFemale ? 0.152 : 0.175, 0, 0.254, -0.002), color: L.vest },
      // 斜襟滚边（从颈中斜落至右胁再直下）
      { geo: sbox(0.016, 0.175, 0.012, -0.042, 0.182, frontZ + 0.004, 0, 0, 0.68), color: L.vestTrim },
      { geo: sbox(0.016, 0.225, 0.012, -0.098, 0.012, frontZ + 0.004), color: L.vestTrim },
      // 3 对中式玉金盘扣
      { geo: sbox(0.042, 0.010, 0.012, -0.024, 0.205, frontZ + 0.007), color: L.chain },
      { geo: sbox(0.042, 0.010, 0.012, -0.068, 0.150, frontZ + 0.007), color: L.chain },
      { geo: sbox(0.042, 0.010, 0.012, -0.098, 0.088, frontZ + 0.007), color: L.chain },
      // 下摆典雅暗纹滚边
      { geo: sbox(wBot + 0.014, 0.024, dBot + 0.014, 0, -0.112, 0), color: L.hoodieTrim }
    );
  } else {
    // street_vest：经典连帽卫衣 + 机能坎肩马甲（保留原版标志性造型）
    const pW = isFemale ? 0.135 : 0.17;
    const pWTop = isFemale ? 0.155 : 0.19;
    const pX = isFemale ? 0.108 : 0.13;
    chestParts.push(
      { geo: taperBox(wBot, dBot, wTop, dTop, 0.37, 0, -0.12, 0), color: L.hoodie },
      { geo: taperBox(isFemale ? 0.24 : 0.30, 0.11, isFemale ? 0.21 : 0.26, 0.095, 0.125, 0, 0.21, -0.125), color: L.hoodieTrim },
      { geo: sbox(0.014, 0.115, 0.014, 0.042, 0.17, frontZ), color: L.hoodieTrim },
      { geo: sbox(0.014, 0.095, 0.014, -0.042, 0.18, frontZ), color: L.hoodieTrim },
      { geo: taperBox(pW, dBot + 0.03, pWTop, dTop + 0.015, 0.34, pX, -0.10, 0.005), color: L.vest },
      { geo: taperBox(pW, dBot + 0.03, pWTop, dTop + 0.015, 0.34, -pX, -0.10, 0.005), color: L.vest },
      { geo: sbox(0.012, 0.3, 0.012, isFemale ? 0.038 : 0.042, 0.06, frontZ + 0.002), color: L.vestTrim },
      { geo: sbox(0.012, 0.3, 0.012, -(isFemale ? 0.038 : 0.042), 0.06, frontZ + 0.002), color: L.vestTrim },
      { geo: sbox(isFemale ? 0.28 : 0.34, 0.048, 0.058, 0, 0.245, -0.068), color: L.vestTrim }
    );
    if (!isFemale) {
      for (let i = 0; i < 7; i++) {
        const t = (i / 6) * Math.PI;
        chestParts.push({
          geo: sbox(0.020, 0.020, 0.011, Math.cos(t) * 0.07, 0.2 - Math.sin(t) * 0.075, frontZ + 0.002),
          color: L.chain,
        });
      }
    }
  }

  // 斜挎包肩带（仅 showBag=true 时绘制）
  if (showBag) {
    if (isFemale) {
      chestParts.push(
        { geo: sbox(0.02, 0.38, 0.01, 0, 0, 0), color: L.bagStrap, pos: [-0.01, 0.085, 0.112], rot: [0, 0, -0.5] },
        { geo: sbox(0.02, 0.38, 0.01, 0, 0, 0), color: L.bagStrap, pos: [-0.01, 0.085, -0.108], rot: [0, 0, -0.5] },
        { geo: sbox(0.024, 0.012, 0.226, -0.102, 0.246, 0.001), color: L.bagStrap }
      );
    } else {
      chestParts.push(
        { geo: sbox(0.034, 0.62, 0.018, 0, 0, 0), color: L.bagStrap, pos: [0, 0.06, 0.134], rot: [0, 0, -0.62] },
        { geo: sbox(0.034, 0.62, 0.018, 0, 0, 0), color: L.bagStrap, pos: [0, 0.06, -0.128], rot: [0, 0, -0.62] }
      );
    }
  }
  // 挂脖耳机（0 额外 Draw Call 烘焙进 chestParts）
  chestParts.push(...buildAccessoryChestParts(L, isFemale));

  // Phase 2 高定套装专属立体剪裁饰件（烘焙进 chestParts / hipsParts，0 额外 Draw Call）
  if (outfitId === 'outfit_carbon_biker') {
    const pCol = outfitDef.palette;
    chestParts.push(
      { geo: sbox(wTop + 0.05, 0.06, dTop + 0.04, 0, 0.20, 0), color: pCol.body },
      { geo: sbox(0.075, 0.055, 0.14, isFemale ? 0.19 : 0.23, 0.215, 0), color: pCol.trim },
      { geo: sbox(0.075, 0.055, 0.14, -(isFemale ? 0.19 : 0.23), 0.215, 0), color: pCol.trim },
      { geo: sbox(0.022, 0.34, 0.016, 0.04, 0.06, frontZ + 0.008), color: pCol.stripe },
      { geo: sbox(wTop * 0.78, 0.028, 0.016, 0, 0.13, frontZ + 0.008), color: pCol.trim },
      { geo: sbox(wTop * 0.78, 0.028, 0.016, 0, 0.13, -frontZ - 0.004), color: pCol.trim }
    );
  } else if (outfitId === 'outfit_cyber_trench') {
    const pCol = outfitDef.palette;
    chestParts.push(
      // 立体高翻风衣立领 + 青柠霓虹滚边
      { geo: sbox(isFemale ? 0.24 : 0.28, 0.095, isFemale ? 0.19 : 0.22, 0, 0.275, -0.015), color: pCol.body },
      { geo: sbox(isFemale ? 0.25 : 0.29, 0.016, isFemale ? 0.20 : 0.23, 0, 0.322, -0.015), color: pCol.trim },
      { geo: sbox(0.018, 0.36, 0.018, 0.075, 0.05, frontZ + 0.01), color: pCol.trim },
      { geo: sbox(0.018, 0.36, 0.018, -0.075, 0.05, frontZ + 0.01), color: pCol.trim },
      { geo: sbox(wTop * 0.82, 0.016, 0.018, 0, 0.16, -frontZ - 0.006), color: pCol.stripe }
    );
    // 长款风衣下摆（挂在 hips，随步态自然摆动）
    hipsParts.push(
      { geo: sbox(isFemale ? 0.34 : 0.40, 0.34, 0.026, 0, -0.18, -0.118), color: pCol.body },
      { geo: sbox(isFemale ? 0.35 : 0.41, 0.022, 0.030, 0, -0.345, -0.12), color: pCol.trim },
      { geo: sbox(0.026, 0.32, 0.19, isFemale ? 0.175 : 0.205, -0.17, -0.02), color: pCol.body },
      { geo: sbox(0.026, 0.32, 0.19, -(isFemale ? 0.175 : 0.205), -0.17, -0.02), color: pCol.body }
    );
  } else if (outfitId === 'outfit_mixc_street') {
    const pCol = outfitDef.palette;
    chestParts.push(
      { geo: sbox(isFemale ? 0.25 : 0.30, 0.07, isFemale ? 0.19 : 0.22, 0, 0.255, -0.01), color: pCol.body },
      { geo: sbox(0.024, 0.32, 0.016, 0.085, 0.05, frontZ + 0.008), color: pCol.trim },
      { geo: sbox(0.024, 0.32, 0.016, -0.085, 0.05, frontZ + 0.008), color: pCol.trim },
      { geo: sbox(0.18, 0.026, 0.02, 0, 0.08, frontZ + 0.01), color: pCol.stripe },
      { geo: sbox(0.05, 0.04, 0.024, 0, 0.08, frontZ + 0.014), color: pCol.trim }
    );
  } else if (outfitId === 'outfit_bauhinia_mamian') {
    const pCol = outfitDef.palette;
    // 洋紫荆织金马面裙中央礼裙门幅 + 樱粉云肩装饰
    hipsParts.push(
      { geo: sbox(0.135, 0.30, 0.024, 0, -0.175, 0.138, -0.14, 0, 0), color: pCol.femalePanel },
      { geo: sbox(0.11, 0.026, 0.028, 0, -0.285, 0.152, -0.14, 0, 0), color: pCol.trim }
    );
    chestParts.push(
      { geo: sbox(wTop + 0.02, 0.04, dTop + 0.02, 0, 0.21, 0), color: pCol.trim },
      { geo: sbox(0.08, 0.024, 0.016, 0, 0.20, frontZ + 0.01), color: pCol.stripe }
    );
  } else if (outfitId === 'outfit_yaobu_hanfu') {
    const pCol = outfitDef.palette;
    // 窑埠新中式刺绣长衫玉佩腰带与阔裁长摆
    hipsParts.push(
      { geo: sbox(0.35, 0.048, 0.23, 0, 0.045, 0), color: pCol.trim },
      { geo: sbox(0.036, 0.14, 0.022, 0.14, -0.05, 0.115), color: pCol.stripe },
      { geo: sbox(0.32, 0.28, 0.026, 0, -0.16, -0.118), color: pCol.body }
    );
  } else if (outfitId === 'outfit_school_retro' && schoolTheme) {
    // 经典柳州校园双杠V领条纹装饰
    chestParts.push(
      { geo: sbox(wTop * 0.92, 0.034, dTop + 0.016, 0, 0.08, 0), color: schoolTheme.secondaryInt },
      { geo: sbox(wTop * 0.93, 0.016, dTop + 0.018, 0, 0.046, 0), color: schoolTheme.accentInt }
    );
  }

  const headParts = [
    { geo: sbox(isFemale ? 0.078 : 0.095, 0.09, isFemale ? 0.078 : 0.095, 0, -0.04, 0), color: L.skin },
    {
      geo: taperBox(isFemale ? 0.176 : 0.19, isFemale ? 0.188 : 0.2, 0.2, 0.212, isFemale ? 0.236 : 0.24, 0, 0.0, 0.005),
      color: L.skin,
    },
    { geo: sbox(0.022, 0.055, 0.042, 0.102, 0.118, -0.005), color: L.skin },
    { geo: sbox(0.022, 0.055, 0.042, -0.102, 0.118, -0.005), color: L.skin },
    { geo: sbox(isFemale ? 0.012 : 0.016, isFemale ? 0.028 : 0.04, 0.018, 0, 0.098, 0.114), color: L.skin },
    ...(outfitDef?.hasHelmet ? buildBikerHelmetParts(outfitDef.palette?.trim || 0xff4d5a) : buildHairParts(L)),
    ...(outfitDef?.hasHelmet ? [] : buildAccessoryHeadParts(L)),
  ];

  // 2. 双腿 + 一体成型低帮运动鞋（支持 cargo / slim_pants / skirt / shorts）
  const makeSneakerAnkle = (side, shW, shL = 0.22, toeL = 0.12) => [
    { geo: rbox(shW, 0.088, shL, 0, -0.088, 0.032), color: L.shoe },
    { geo: rbox(shW * 0.94, 0.062, toeL, 0, -0.102, 0.132), color: L.shoe },
    { geo: sbox(shW + 0.005, 0.014, shL + 0.085, 0, -0.133, 0.052), color: L.sole },
    { geo: sbox(shW + 0.006, 0.026, 0.135, side * 0.002, -0.086, 0.052), color: L.shoeAccent },
    { geo: sbox(shW * 0.54, 0.018, 0.09, 0, -0.044, 0.075, 0.25, 0, 0), color: L.shoeAccent },
  ];

  const makeLegParts = (side) => {
    if (isSkirt) {
      return {
        hip: [{ geo: limb(0.145, 0.15, 0.12, 0.125, 0.45), color: L.skin }],
        knee: [
          { geo: taperBox(0.108, 0.112, 0.12, 0.124, 0.18, 0, -0.17, 0), color: L.skin },
          { geo: taperBox(0.098, 0.102, 0.112, 0.116, 0.27, 0, -0.44, 0), color: L.pantsPocket },
          { geo: sbox(0.115, 0.022, 0.118, 0, -0.185, 0), color: L.shoeAccent },
        ],
        ankle: makeSneakerAnkle(side, 0.122, 0.205, 0.112),
      };
    }
    if (isShorts) {
      // 及膝休闲短裤 + 露肤小腿 + 运动中筒白袜 + 撞色袜环 + 球鞋
      const wH = isFemale ? 0.156 : 0.180;
      const wMid = isFemale ? 0.142 : 0.166;
      const wLeg = isFemale ? 0.116 : 0.132;
      const wAnk = isFemale ? 0.100 : 0.114;
      const shW = isFemale ? 0.124 : 0.142;
      return {
        hip: [
          { geo: taperBox(wMid, wMid + 0.01, wH, wH + 0.01, 0.34, 0, -0.32, 0), color: L.pants },
          { geo: sbox(wMid + 0.008, 0.024, wMid + 0.016, 0, -0.315, 0), color: L.pantsPocket },
          { geo: taperBox(wLeg, wLeg + 0.004, wLeg + 0.008, wLeg + 0.012, 0.16, 0, -0.47, 0), color: L.skin },
        ],
        knee: [
          { geo: taperBox(wAnk + 0.008, wAnk + 0.012, wLeg, wLeg + 0.004, 0.24, 0, -0.23, 0), color: L.skin },
          { geo: taperBox(wAnk, wAnk + 0.004, wAnk + 0.010, wAnk + 0.014, 0.21, 0, -0.43, 0), color: 0xf7f5ef },
          { geo: sbox(wAnk + 0.014, 0.022, wAnk + 0.018, 0, -0.245, 0), color: L.shoeAccent },
        ],
        ankle: makeSneakerAnkle(side, shW, isFemale ? 0.205 : 0.22, isFemale ? 0.112 : 0.122),
      };
    }
    if (isSlim) {
      const wH = isFemale ? 0.152 : 0.172;
      const wK = isFemale ? 0.132 : 0.152;
      const wA = isFemale ? 0.114 : 0.132;
      const shW = isFemale ? 0.124 : 0.142;
      return {
        hip: [{ geo: limb(wH, wH + 0.01, wK, wK + 0.01, 0.46), color: L.pants }],
        knee: [
          { geo: limb(wK, wK + 0.008, wA, wA + 0.008, 0.40), color: L.pants },
          { geo: sbox(wA + 0.01, 0.055, wA + 0.015, 0, -0.41, 0.004), color: L.pantsPocket },
        ],
        ankle: makeSneakerAnkle(side, shW, isFemale ? 0.205 : 0.22, isFemale ? 0.112 : 0.122),
      };
    }
    // 经典工装长裤（cargo）
    return {
      hip: [
        { geo: limb(0.19, 0.21, 0.175, 0.19, 0.46), color: L.pants },
        { geo: sbox(0.05, 0.17, 0.14, side * 0.105, -0.29, 0.0), color: L.pantsPocket },
        { geo: sbox(0.055, 0.035, 0.15, side * 0.107, -0.205, 0.0), color: L.pants },
      ],
      knee: [
        { geo: limb(0.175, 0.185, 0.16, 0.17, 0.39), color: L.pants },
        { geo: sbox(0.175, 0.08, 0.185, 0, -0.41, 0.005), color: L.pantsPocket },
      ],
      ankle: makeSneakerAnkle(side, 0.145, 0.225, 0.125),
    };
  };
  const lp = makeLegParts(1);
  const rp = makeLegParts(-1);

  // 3. 左 / 右手臂（随 5 种 topStyle 切换短袖露小臂 / 撞色插肩袖 / 针织袖 / 国风宽袖 / 卫衣袖）
  const makeArmParts = (side) => {
    const uW1 = isFemale ? 0.114 : 0.150;
    const uW2 = isFemale ? 0.098 : 0.135;
    const fW1 = isFemale ? 0.098 : 0.130;
    const fW2 = isFemale ? 0.082 : 0.110;
    let upperParts;
    let foreParts;

    if (topStyle === 'clean_tee') {
      // 短卷袖 + 露肤下臂与前臂
      const bareW = isFemale ? 0.084 : 0.106;
      const bareW2 = isFemale ? 0.072 : 0.090;
      upperParts = [
        { geo: taperBox(uW1 * 0.96, uW1, uW1 * 1.06, uW1 * 1.08, 0.17, side * 0.003, -0.14, 0), color: L.hoodie },
        { geo: sbox(uW1 * 1.02, 0.026, uW1 * 1.04, side * 0.003, -0.145, 0), color: L.hoodieTrim },
        { geo: taperBox(bareW, bareW + 0.004, bareW + 0.008, bareW + 0.012, 0.18, 0, -0.32, 0), color: L.skin },
      ];
      foreParts = [{ geo: limb(bareW, bareW + 0.004, bareW2, bareW2 + 0.004, 0.24), color: L.skin }];
    } else if (topStyle === 'varsity') {
      // 学院棒球服：撞色插肩袖 + 条纹袖口
      upperParts = [
        { geo: limb(uW1, uW1 + 0.004, uW2, uW2 + 0.004, 0.3), color: L.hoodie },
        { geo: sbox(uW1 * 1.06, 0.085, uW1 * 1.06, side * 0.004, -0.02, 0), color: L.hoodie },
      ];
      foreParts = [
        { geo: limb(fW1, fW1 + 0.004, fW2, fW2 + 0.004, 0.24), color: L.hoodie },
        { geo: sbox(fW2 + 0.010, 0.048, fW2 + 0.014, 0, -0.232, 0), color: L.vestTrim },
        { geo: sbox(fW2 + 0.014, 0.014, fW2 + 0.018, 0, -0.232, 0), color: L.vest },
      ];
    } else if (topStyle === 'cardigan') {
      // 针织开衫袖
      upperParts = [
        { geo: limb(uW1, uW1 + 0.004, uW2, uW2 + 0.004, 0.3), color: L.vest },
        { geo: sbox(uW1 * 1.05, 0.085, uW1 * 1.05, side * 0.003, -0.02, 0), color: L.vest },
      ];
      foreParts = [
        { geo: limb(fW1, fW1 + 0.004, fW2, fW2 + 0.004, 0.24), color: L.vest },
        { geo: sbox(fW2 + 0.006, 0.044, fW2 + 0.010, 0, -0.235, 0), color: L.hoodieTrim },
      ];
    } else if (topStyle === 'guofeng') {
      // 窑埠新中式雅致微宽长袖 + 织锦滚边袖口
      upperParts = [{ geo: limb(uW1 * 1.04, uW1 * 1.06, uW2 * 1.06, uW2 * 1.08, 0.3), color: L.vest }];
      foreParts = [
        { geo: limb(fW1 * 1.06, fW1 * 1.08, fW2 * 1.14, fW2 * 1.16, 0.23), color: L.vest },
        { geo: sbox(fW2 * 1.18, 0.042, fW2 * 1.20, 0, -0.228, 0), color: L.hoodieTrim },
      ];
    } else {
      // street_vest 经典卫衣袖 + 坎肩肩部叠片
      upperParts = isFemale
        ? [
            { geo: limb(0.114, 0.118, 0.098, 0.102, 0.3), color: L.hoodie },
            { geo: sbox(0.124, 0.09, 0.124, side * 0.003, -0.02, 0), color: L.vest },
          ]
        : [
            { geo: limb(0.15, 0.155, 0.135, 0.14, 0.3), color: L.hoodie },
            { geo: rbox(0.165, 0.11, 0.165, side * 0.005, -0.025, 0), color: L.vest },
          ];
      foreParts = isFemale
        ? [
            { geo: limb(0.098, 0.102, 0.084, 0.088, 0.24), color: L.hoodie },
            { geo: sbox(0.088, 0.042, 0.092, 0, -0.235, 0), color: L.hoodieTrim },
          ]
        : [
            { geo: limb(0.135, 0.14, 0.115, 0.12, 0.24), color: L.hoodie },
            { geo: sbox(0.105, 0.05, 0.11, 0, -0.235, 0), color: L.hoodieTrim },
          ];
    }

    const handParts = isFemale
      ? [
          { geo: rbox(0.062, 0.088, 0.072, 0, -0.028, 0.004), color: L.skin },
          { geo: sbox(0.024, 0.048, 0.034, side * -0.036, -0.014, 0.026), color: L.skin },
        ]
      : [
          { geo: rbox(0.075, 0.1, 0.085, 0, -0.03, 0.005), color: L.skin },
          { geo: sbox(0.03, 0.055, 0.04, side * -0.045, -0.015, 0.03), color: L.skin },
        ];

    return { upperParts, foreParts, handParts };
  };

  const al = makeArmParts(1);
  const ar = makeArmParts(-1);

  // 全身 16 骨骼合批为 1 份单一 SkinnedMesh 几何体（4x 减少 Draw Call 与 boneTexture 上传，100% 保持原貌与骨骼动作）
  const bodyGeo = buildRigidSkinnedGeometry(
    [
      { boneIdx: 0, bindPos: BIND.hips, parts: hipsParts },
      { boneIdx: 1, bindPos: BIND.spine, parts: spineParts },
      { boneIdx: 2, bindPos: BIND.chest, parts: chestParts },
      { boneIdx: 3, bindPos: BIND.head, parts: headParts },
      { boneIdx: 4, bindPos: BIND.legLHip, parts: lp.hip },
      { boneIdx: 5, bindPos: BIND.legLKnee, parts: lp.knee },
      { boneIdx: 6, bindPos: BIND.legLAnkle, parts: lp.ankle },
      { boneIdx: 7, bindPos: BIND.legRHip, parts: rp.hip },
      { boneIdx: 8, bindPos: BIND.legRKnee, parts: rp.knee },
      { boneIdx: 9, bindPos: BIND.legRAnkle, parts: rp.ankle },
      { boneIdx: 10, bindPos: BIND.armLShoulder, parts: al.upperParts },
      { boneIdx: 11, bindPos: BIND.armLElbow, parts: al.foreParts },
      { boneIdx: 12, bindPos: BIND.armLHand, parts: al.handParts },
      { boneIdx: 13, bindPos: BIND.armRShoulder, parts: ar.upperParts },
      { boneIdx: 14, bindPos: BIND.armRElbow, parts: ar.foreParts },
      { boneIdx: 15, bindPos: BIND.armRHand, parts: ar.handParts },
    ],
    'AvatarBody'
  );

  // 4. 仅预构建 neutral 表情，其余 11 种表情按需懒构建并共享缓存，大幅削减广场入场耗时与几何内存
  const faceGeos = {
    neutral: buildExpressionGeometry(EXPR.neutral, L),
  };
  const getFaceGeo = (name) => {
    const key = name in EXPR ? name : 'neutral';
    if (!faceGeos[key]) {
      faceGeos[key] = markShared(buildExpressionGeometry(EXPR[key], L));
    }
    return faceGeos[key];
  };

  return markShared({
    bodyGeo,
    faceGeos,
    getFaceGeo,
    layout: BIND,
    soleY: bodyGeo.boundingBox.min.y,
    topY: bodyGeo.boundingBox.max.y,
  });
}

function acquireAvatarPrototype(L) {
  const key = getLookKey(L);
  const existing = PROTO_CACHE.get(key);
  if (existing) {
    existing.refCount += 1;
    existing.lastUsed = ++protoUseSeq;
    return { key, proto: existing.proto };
  }
  const proto = buildAvatarPrototype(L);
  const entry = { proto, refCount: 1, lastUsed: ++protoUseSeq };
  PROTO_CACHE.set(key, entry);
  evictUnusedPrototypesIfNeeded();
  return { key, proto };
}

// ---------- 共享表情道具原型（手机 / 螺蛳粉碗 / 筷子，全局只构建 1 次） ----------
function getPropPrototypes() {
  return getOrCreateCached(PROP_CACHE, 'defaultProps', () => {
    const phoneGeo = mergeWithVertexColors(
      [
        { geo: sbox(0.07, 0.135, 0.014, 0, 0, 0), color: 0x1b1d22, disposeSource: true },
        { geo: sbox(0.06, 0.115, 0.004, 0, 0, 0.009), color: 0x7fd0ff, disposeSource: true },
      ],
      { name: 'PropPhone' }
    );
    const rimGeo = new THREE.TorusGeometry(0.093, 0.008, 5, 10);
    rimGeo.rotateX(Math.PI / 2);
    const bowlGeo = mergeWithVertexColors(
      [
        { geo: new THREE.CylinderGeometry(0.095, 0.06, 0.075, SEGMENTS.thinCylinderMax), color: 0xf7f3ea, disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.085, 0.085, 0.01, SEGMENTS.thinCylinderMax), color: 0xd9572b, pos: [0, 0.03, 0], disposeSource: true },
        { geo: new THREE.CylinderGeometry(0.06, 0.06, 0.012, SEGMENTS.thinCylinder), color: 0xf2d49a, pos: [0, 0.036, 0], disposeSource: true },
        { geo: rimGeo, color: 0xd94a3a, pos: [0, 0.035, 0], disposeSource: true },
      ],
      { name: 'PropBowl' }
    );
    const chopGeo = mergeWithVertexColors(
      [
        { geo: new THREE.BoxGeometry(0.008, 0.008, 0.24), color: 0xd8b07a, pos: [-0.01, 0, 0.1], disposeSource: true },
        { geo: new THREE.BoxGeometry(0.008, 0.008, 0.24), color: 0xd8b07a, pos: [0.01, 0, 0.1], disposeSource: true },
      ],
      { name: 'PropChopsticks' }
    );
    return { phoneGeo, bowlGeo, chopGeo };
  });
}

function getBubbleTexture(emoji) {
  if (BUBBLE_TEX_CACHE.has(emoji)) return BUBBLE_TEX_CACHE.get(emoji);
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.arc(64, 58, 50, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(52, 100);
    g.lineTo(64, 124);
    g.lineTo(76, 100);
    g.fill();
    g.font = '64px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, 64, 62);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  markShared(t);
  BUBBLE_TEX_CACHE.set(emoji, t);
  return t;
}

// 提升出 animate() 外的模块级步态/摆臂辅助函数（零每帧闭包分配）
function applyLegPose(leg, p, legAmp, run, move) {
  const s1 = Math.sin(p);
  leg.hip.rotation.x = -s1 * legAmp;
  const bend = Math.max(0, -Math.cos(p)) * THREE.MathUtils.lerp(0.55, 1.35, run) * move + 0.05;
  leg.knee.rotation.x = bend;
  leg.ankle.rotation.x = s1 * legAmp * 0.55 - bend * THREE.MathUtils.lerp(1.0, 0.55, move);
}

function applyArmPose(arm, p, side, armAmp, run, move) {
  arm.shoulder.rotation.x = Math.sin(p) * armAmp;
  arm.shoulder.rotation.z = side * (0.16 + 0.04 * run);
  arm.elbow.rotation.x = -(0.28 + run * 1.0 + Math.max(0, Math.sin(p)) * 0.25 * move);
  arm.hand.rotation.x = -0.1;
}

/**
 * 创建街头角色实例。
 * 兼容两种调用签名：
 * - createStreetAvatar(materials, look = DEFAULT_LOOK, opts = {})
 * - createStreetAvatar(look, opts = {})
 */
export function createStreetAvatar(arg0, arg1, arg2) {
  let materials = null;
  let look = DEFAULT_LOOK;
  let opts = {};
  if (
    arg0 &&
    typeof arg0 === 'object' &&
    ('skin' in arg0 ||
      'hoodie' in arg0 ||
      'cap' in arg0 ||
      'gender' in arg0 ||
      'hairStyle' in arg0 ||
      'bottomStyle' in arg0 ||
      'eyeStyle' in arg0 ||
      'topStyle' in arg0 ||
      'accessory' in arg0)
  ) {
    look = arg0;
    opts = arg1 && typeof arg1 === 'object' ? arg1 : {};
    materials = opts.materials || null;
  } else {
    materials = arg0 || null;
    look = arg1 || DEFAULT_LOOK;
    opts = arg2 && typeof arg2 === 'object' ? arg2 : {};
  }

  const isRemote = Boolean(opts.isRemote);
  const mergedLookInput = opts.cosmetics && typeof opts.cosmetics === 'object'
    ? {
        ...look,
        outfitId: opts.cosmetics.outfit ?? opts.cosmetics.outfitId ?? look?.outfitId,
        backpackId: opts.cosmetics.backpack ?? opts.cosmetics.backpackId ?? look?.backpackId,
        handheldId: opts.cosmetics.handheld ?? opts.cosmetics.handheldId ?? look?.handheldId,
        homeSchool: opts.cosmetics.homeSchool ?? look?.homeSchool,
      }
    : look;
  const L = normalizeLook(mergedLookInput);
  const toonMat = getSharedAvatarToonMat(materials);
  const { key: protoKey, proto } = acquireAvatarPrototype(L);
  const propProto = getPropPrototypes();
  const layout = proto.layout || getBindLayout(L.gender === 'female');

  const root = new THREE.Group();
  root.name = 'StreetAvatar';
  // Scale the bound model, leaving the world/seat attachment and pooled NPC root at unit scale.
  const model = new THREE.Group();
  root.add(model);
  const soleY = proto.soleY;
  const modelScale = AVATAR_HEIGHT / (proto.topY - soleY);

  // ---------- 16 关节标准 Bone 骨架（与原 Group 层级完全一致） ----------
  const hips = new THREE.Bone();
  hips.position.y = HIP_Y;
  model.add(hips);

  const spine = new THREE.Bone();
  spine.position.y = 0.06;
  hips.add(spine);
  const spineVis = new THREE.Bone();
  spine.add(spineVis);

  const chest = new THREE.Bone();
  chest.position.y = 0.28;
  spine.add(chest);
  const chestVis = new THREE.Bone();
  chest.add(chestVis);

  const neck = new THREE.Bone();
  neck.position.y = 0.27;
  chest.add(neck);

  const head = new THREE.Bone();
  head.position.y = 0.07;
  neck.add(head);
  const headVis = new THREE.Bone();
  head.add(headVis);

  const mkArm = (side) => {
    const shoulder = new THREE.Bone();
    shoulder.position.set(side * layout.shoulderX, 0.19, 0);
    chest.add(shoulder);
    const upperVis = new THREE.Bone();
    shoulder.add(upperVis);
    const elbow = new THREE.Bone();
    elbow.position.y = -0.29;
    shoulder.add(elbow);
    const hand = new THREE.Bone();
    hand.position.y = -0.27;
    elbow.add(hand);
    return { shoulder, upperVis, elbow, hand };
  };
  const mkLeg = (side) => {
    const hip = new THREE.Bone();
    hip.position.set(side * layout.hipX, -0.02, 0);
    hips.add(hip);
    const knee = new THREE.Bone();
    knee.position.y = -0.44;
    hip.add(knee);
    const ankle = new THREE.Bone();
    ankle.position.y = -0.42;
    knee.add(ankle);
    return { hip, knee, ankle };
  };
  const armL = mkArm(1);
  const armR = mkArm(-1);
  const legL = mkLeg(1);
  const legR = mkLeg(-1);

  // 在标准站立绑定姿态下先计算一次世界矩阵，供 Skeleton.calculateInverses 精确求解
  root.updateMatrixWorld(true);

  // 单一 16 骨骼 Skeleton + 单一 SkinnedMesh（4x 削减 Draw Call 与 boneTexture 上传，开启安全视锥剔除）
  const bodyBones = [
    hips,
    spineVis,
    chestVis,
    headVis,
    legL.hip,
    legL.knee,
    legL.ankle,
    legR.hip,
    legR.knee,
    legR.ankle,
    armL.upperVis,
    armL.elbow,
    armL.hand,
    armR.upperVis,
    armR.elbow,
    armR.hand,
  ];
  const bodySkeleton = new THREE.Skeleton(bodyBones);
  const bodyMesh = new THREE.SkinnedMesh(proto.bodyGeo, toonMat);
  bodyMesh.name = 'AvatarBody';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.frustumCulled = true;
  bodyMesh.boundingSphere = proto.bodyGeo.boundingSphere;
  bodyMesh.bind(bodySkeleton);
  model.add(bodyMesh);

  model.scale.setScalar(modelScale);
  model.position.y = -soleY * modelScale;

  // 表情面板（1 个 Mesh，按需懒构建缓存几何体实现 12 种表情 + 眨眼 + 说话口型）
  const hasFullHelmet = Boolean(L.outfitId === 'outfit_carbon_biker');
  const faceMesh = new THREE.Mesh(proto.getFaceGeo('neutral'), toonMat);
  faceMesh.name = 'AvatarFace';
  faceMesh.castShadow = false;
  faceMesh.receiveShadow = true;
  if (hasFullHelmet) faceMesh.visible = false;
  head.add(faceMesh);

  // ---------- 29 校复古校服动态校徽印花（仅穿戴 outfit_school_retro 时挂载，1 Mesh / 4 tris） ----------
  let schoolCrestMesh = null;
  if (L.outfitId === 'outfit_school_retro') {
    const theme = resolveSchoolUniformTheme(L.homeSchool);
    const crest = getSchoolCrestAsset(theme, L.gender === 'female');
    schoolCrestMesh = new THREE.Mesh(crest.geo, crest.mat);
    schoolCrestMesh.name = 'SchoolUniformCrest';
    schoolCrestMesh.castShadow = false;
    schoolCrestMesh.receiveShadow = false;
    schoolCrestMesh.userData.skipAnimeOutline = true;
    chestVis.add(schoolCrestMesh);
  }

  // ---------- Phase 2 可切换背饰与常驻手持件（按需懒创建，严格复用共享缓存几何与材质） ----------
  let activeBackpackId = L.backpackId || '';
  let activeHandheldId = L.handheldId || '';
  let backpackMesh = null;
  let handheldMesh = null;
  let torsoVisibleFlag = true;
  let inVehicleFlag = false;
  let emotePropActiveFlag = false;

  // ---------- 萝卜洲 Club 2.0：3D 手持快饮/火焰一口闷、DJ 耳机打碟、节拍热舞与 3D 头顶醉酒碎碎念气泡 ----------
  const heldDrinkMount = new THREE.Group();
  heldDrinkMount.name = 'AvatarHeldDrinkMount';
  heldDrinkMount.position.set(0.01, -0.075, 0.055);
  heldDrinkMount.rotation.set(1.34, 0, 0.06);
  heldDrinkMount.userData.obstacle = false; // collision-allow-passthrough: held 3D cocktail prop mount
  armR.hand.add(heldDrinkMount);

  let heldDrinkCtrl = null;
  let heldDrinkId = null;
  let heldDrinkIsFlaming = false;
  let heldDrinkRatio = 1;
  let drinkSipTimer = 0;
  let drinkSipDur = 1.35;
  let drinkSlamMode = false;
  let drinkToastTimer = 0;
  let djModeActive = false;
  let djHeadphonesCtrl = null;
  let djScratchTimer = 0;
  let djScratchDeck = 'A';
  let djScratchVel = 1;
  let djFistPumpTimer = 0;
  let clubDanceActive = false;
  let clubBeatPhase = 0;
  let clubKickPulse = 0;
  let tipsyLevel = 0;
  let banterSprite = null;
  let banterMat = null;
  let banterTex = null;
  let banterTimer = 0;
  let banterDur = 4.2;

  function markBarPropPassthrough(obj) {
    if (!obj) return;
    obj.traverse((node) => {
      node.userData.obstacle = false; // collision-allow-passthrough: bar drink/dj/banter avatar attachment
      node.userData.walkable = false;
    });
  }

  function renderBanterTexture(text) {
    if (typeof document === 'undefined') return null;
    const clean = String(text || '').trim().slice(0, 28);
    if (!clean) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 512, 128);
    ctx.font = '900 30px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
    const tw = Math.min(448, Math.ceil(ctx.measureText(clean).width));
    const padX = 28;
    const bw = Math.max(150, tw + padX * 2);
    const bh = 68;
    const bx = (512 - bw) * 0.5;
    const by = 16;
    const r = 24;

    const roundPath = (x, y, w, h, rad) => {
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + w - rad, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
      ctx.lineTo(x + w, y + h - rad);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
      ctx.lineTo(x + rad, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.closePath();
    };

    // 漫画硬边投影
    ctx.fillStyle = '#14181f';
    roundPath(bx + 5, by + 5, bw, bh, r);
    ctx.fill();

    // 暖白纸感气泡底 + 珊瑚金下尖角
    ctx.fillStyle = '#fffaf0';
    roundPath(bx, by, bw, bh, r);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#14181f';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(242, by + bh - 2);
    ctx.lineTo(256, by + bh + 20);
    ctx.lineTo(270, by + bh - 2);
    ctx.closePath();
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    ctx.stroke();

    // 顶部霓虹酸橙装饰条
    ctx.fillStyle = '#ccf73a';
    roundPath(bx + 18, by + 6, bw - 36, 7, 3.5);
    ctx.fill();

    ctx.fillStyle = '#14181f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clean, 256, by + bh * 0.5 + 3, bw - 28);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function updateBanterBubble(dt) {
    if (!banterSprite) return;
    if (banterTimer <= 0) {
      banterSprite.visible = false;
      return;
    }
    banterTimer = Math.max(0, banterTimer - dt);
    if (banterTimer <= 0) {
      banterSprite.visible = false;
      return;
    }
    const elapsed = banterDur - banterTimer;
    const pop = elapsed < 0.22 ? 0.65 + 0.42 * Math.sin((elapsed / 0.22) * Math.PI * 0.5) : 1.0;
    const fade = banterTimer < 0.45 ? banterTimer / 0.45 : 1.0;
    banterSprite.visible = state.lod === 0 && state.headVisible;
    banterSprite.position.set(0, 2.08 + Math.sin(state.breathe * 2.1) * 0.035, 0);
    banterSprite.scale.set(1.62 * pop, 0.41 * pop, 1);
    if (banterMat) banterMat.opacity = fade;
  }

  function setDrunkBanter(text, durationSec = 4.2) {
    const clean = String(text || '').trim();
    if (!clean) {
      banterTimer = 0;
      if (banterSprite) banterSprite.visible = false;
      return false;
    }
    const nextTex = renderBanterTexture(clean);
    if (!nextTex) return false;
    if (!banterSprite) {
      banterMat = new THREE.SpriteMaterial({
        map: nextTex,
        transparent: true,
        depthWrite: false,
        depthTest: true,
      });
      banterSprite = new THREE.Sprite(banterMat);
      banterSprite.name = 'AvatarDrunkBanterBubble';
      banterSprite.renderOrder = 14;
      banterSprite.userData.obstacle = false; // collision-allow-passthrough: 3D overhead drunk banter bubble
      banterSprite.userData.skipAnimeOutline = true;
      root.add(banterSprite);
    } else {
      if (banterTex) banterTex.dispose();
      banterMat.map = nextTex;
      banterMat.needsUpdate = true;
    }
    banterTex = nextTex;
    banterDur = Math.max(1.5, Number(durationSec) || 4.2);
    banterTimer = banterDur;
    updateBanterBubble(0);
    return true;
  }

  function syncCosmeticVisibility() {
    const lod0 = state.lod === 0;
    if (schoolCrestMesh) schoolCrestMesh.visible = lod0 && torsoVisibleFlag;
    if (backpackMesh) backpackMesh.visible = lod0 && torsoVisibleFlag && !inVehicleFlag;
    if (handheldMesh) {
      handheldMesh.visible =
        lod0 && state.armsVisible && !inVehicleFlag && !emotePropActiveFlag && !heldDrinkCtrl;
    }
    if (heldDrinkCtrl?.group) {
      heldDrinkCtrl.group.visible =
        lod0 && state.armsVisible && !inVehicleFlag && !emotePropActiveFlag && !djModeActive;
    }
    if (djHeadphonesCtrl?.group) {
      djHeadphonesCtrl.group.visible = lod0 && state.headVisible && !inVehicleFlag && djModeActive;
    }
  }

  function setHeldDrink(drinkOrId, sipsRatio = 1) {
    const ratio = THREE.MathUtils.clamp(Number.isFinite(Number(sipsRatio)) ? Number(sipsRatio) : 1, 0, 1);
    if (!drinkOrId || ratio <= 0) {
      if (heldDrinkCtrl) {
        heldDrinkCtrl.group?.removeFromParent();
        heldDrinkCtrl.dispose?.();
        heldDrinkCtrl = null;
      }
      heldDrinkId = null;
      heldDrinkIsFlaming = false;
      heldDrinkRatio = 0;
      syncCosmeticVisibility();
      return;
    }
    const spec = typeof drinkOrId === 'string' ? getCocktailById(drinkOrId) : drinkOrId;
    if (!spec) return;
    const nextId = String(spec.id || 'custom_drink');
    heldDrinkRatio = ratio;
    heldDrinkIsFlaming = Boolean(spec.isFlaming);
    if (heldDrinkCtrl && heldDrinkId === nextId) {
      heldDrinkCtrl.setFillRatio?.(ratio);
      syncCosmeticVisibility();
      return;
    }
    if (heldDrinkCtrl) {
      heldDrinkCtrl.group?.removeFromParent();
      heldDrinkCtrl.dispose?.();
      heldDrinkCtrl = null;
    }
    heldDrinkCtrl = createCocktail3D(spec, {
      sipsRatio: ratio,
      scale: 1.32,
      includeCoaster: false,
    });
    if (heldDrinkCtrl?.group) {
      markBarPropPassthrough(heldDrinkCtrl.group);
      heldDrinkMount.add(heldDrinkCtrl.group);
    }
    heldDrinkId = nextId;
    syncCosmeticVisibility();
  }

  function triggerDrinkSip(opts = {}) {
    if (!heldDrinkCtrl) return false;
    drinkSlamMode = Boolean(opts?.isFlaming || opts?.bottomsUp || heldDrinkIsFlaming);
    drinkSipDur = drinkSlamMode ? 1.15 : 1.35;
    drinkSipTimer = drinkSipDur;
    drinkToastTimer = 0;
    return true;
  }

  function triggerDrinkToast() {
    if (!heldDrinkCtrl) return false;
    drinkToastTimer = 1.65;
    drinkSipTimer = 0;
    drinkSlamMode = false;
    return true;
  }

  function setDjMode(active) {
    const next = Boolean(active);
    djModeActive = next;
    if (!next) {
      djScratchTimer = 0;
      djFistPumpTimer = 0;
    }
    if (next && !djHeadphonesCtrl) {
      djHeadphonesCtrl = createDJHeadphones3D({ scale: 1.06 });
      if (djHeadphonesCtrl?.group) {
        djHeadphonesCtrl.group.position.set(0, 0.138, 0.005);
        markBarPropPassthrough(djHeadphonesCtrl.group);
        headVis.add(djHeadphonesCtrl.group);
      }
    }
    syncCosmeticVisibility();
  }

  function triggerDjScratch(deck = 'A', velocity = 1) {
    if (!djModeActive) return false;
    djScratchDeck = deck === 'B' ? 'B' : 'A';
    const v = Number(velocity);
    djScratchVel = Number.isFinite(v) && Math.abs(v) > 0.05 ? THREE.MathUtils.clamp(v, -3, 3) : 1.2;
    djScratchTimer = 0.42;
    return true;
  }

  function triggerDjFistPump(durationSec = 1.65) {
    if (!djModeActive) return false;
    djFistPumpTimer = Math.max(djFistPumpTimer, THREE.MathUtils.clamp(Number(durationSec) || 1.65, 0.6, 3.2));
    return true;
  }

  function setClubDance(active, beatPhase = 0, kickPulse = 0) {
    clubDanceActive = Boolean(active);
    if (Number.isFinite(Number(beatPhase))) clubBeatPhase = Number(beatPhase);
    if (Number.isFinite(Number(kickPulse))) clubKickPulse = THREE.MathUtils.clamp(Number(kickPulse), 0, 1);
  }

  function setBartenderApron() {
    // Club 2.0 已移除旧调酒围裙，保留空方法防止任何旧调用抛错
  }

  function setTipsyLevel(level) {
    tipsyLevel = THREE.MathUtils.clamp(Number(level) || 0, 0, 100);
  }

  function applyCosmeticAttachments({ backpack, backpackId, handheld, handheldId } = {}) {
    const nextBack = getBackpackDef(backpackId ?? backpack ?? activeBackpackId).id;
    const nextHand = getHandheldDef(handheldId ?? handheld ?? activeHandheldId).id;
    if (nextBack !== activeBackpackId || (nextBack && !backpackMesh)) {
      activeBackpackId = nextBack;
      if (backpackMesh) {
        backpackMesh.removeFromParent();
        backpackMesh = null;
      }
      const geo = getBackpackGeometry(activeBackpackId);
      if (geo) {
        backpackMesh = new THREE.Mesh(geo, toonMat);
        backpackMesh.name = 'AvatarBackpack';
        backpackMesh.castShadow = false;
        backpackMesh.receiveShadow = true;
        chestVis.add(backpackMesh);
      }
    }
    if (nextHand !== activeHandheldId || (nextHand && !handheldMesh)) {
      activeHandheldId = nextHand;
      if (handheldMesh) {
        handheldMesh.removeFromParent();
        handheldMesh = null;
      }
      const geo = getHandheldGeometry(activeHandheldId);
      if (geo) {
        handheldMesh = new THREE.Mesh(geo, toonMat);
        handheldMesh.name = 'AvatarHandheld';
        handheldMesh.castShadow = false;
        handheldMesh.receiveShadow = true;
        armR.hand.add(handheldMesh);
      }
    }
    syncCosmeticVisibility();
  }

  // ---------- 手持道具（各合批为 1 个共享几何 Mesh，默认隐藏不占默认 visMeshes） ----------
  const props = {};
  {
    const phone = new THREE.Mesh(propProto.phoneGeo, toonMat);
    phone.name = 'PropPhone';
    phone.position.set(0, -0.1, 0.05);
    phone.rotation.x = -0.25;
    phone.castShadow = false;
    phone.receiveShadow = true;
    phone.visible = false;
    armR.hand.add(phone);
    props.phone = phone;

    const bowl = new THREE.Mesh(propProto.bowlGeo, toonMat);
    bowl.name = 'PropBowl';
    bowl.position.set(0.02, -0.1, 0.07);
    bowl.castShadow = false;
    bowl.receiveShadow = true;
    bowl.visible = false;
    armL.hand.add(bowl);
    props.bowl = bowl;

    const chopsticks = new THREE.Mesh(propProto.chopGeo, toonMat);
    chopsticks.name = 'PropChopsticks';
    chopsticks.position.set(0, -0.08, 0.02);
    chopsticks.rotation.x = 0.5;
    chopsticks.castShadow = false;
    chopsticks.receiveShadow = true;
    chopsticks.visible = false;
    armR.hand.add(chopsticks);
    props.chopsticks = chopsticks;
  }

  // Phase 2 进阶动作按需懒挂载道具（零空闲面数与 Mesh 开销）
  const lazyProProps = {
    skateboard: null,
    guitar: null,
    basketball: null,
  };
  function ensureProProp(name) {
    if (lazyProProps[name]) return lazyProProps[name];
    const geo = getProEmotePropGeometry(name);
    if (!geo) return null;
    const m = new THREE.Mesh(geo, toonMat);
    m.name = `Prop_${name}`;
    m.castShadow = false;
    m.receiveShadow = true;
    m.visible = false;
    if (name === 'skateboard') {
      m.position.set(0, -0.92, 0.02);
      hips.add(m);
    } else if (name === 'guitar') {
      m.position.set(0, -0.02, 0.02);
      chestVis.add(m);
    } else if (name === 'basketball') {
      m.position.set(0, -0.08, 0.02);
      armR.hand.add(m);
    }
    lazyProProps[name] = m;
    return m;
  }

  // 脚底假影贴片（LOD0 隐藏由实时阴影负责；LOD1 开启并关闭实时阴影）
  const blobShadow = createBlobShadow(0.32, 0.32, 0.36);
  blobShadow.visible = false;
  root.add(blobShadow);

  // 头顶表情气泡（仅本机/NPC 创建；远端玩家由 RemotePlayerManager 气泡与互动爆发接管，跳过冗余 SpriteMaterial 分配）
  let bubble = null;
  if (!isRemote) {
    bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    bubble.position.set(0, AVATAR_HEIGHT + 0.28, 0);
    bubble.visible = false;
    bubble.renderOrder = 5;
    bubble.userData.skipAnimeOutline = true;
    root.add(bubble);
  }

  // ---------- 状态与动画 ----------
  const isFemaleRig = L.gender === 'female';
  const palmLocalOffset = new THREE.Vector3(0, isFemaleRig ? -0.028 : -0.03, isFemaleRig ? 0.004 : 0.005);
  const ARM_L1 = 0.29;
  const ARM_L2 = 0.27 + Math.abs(palmLocalOffset.y);
  const rig = { root, model, modelScale, soleY, hips, spine, chest, neck, head, armL, armR, legL, legR, HIP_Y };

  // 零 GC 二连杆解析 3D 手臂 IK 暂存向量/矩阵
  const _ikTargetL = new THREE.Vector3();
  const _ikTargetR = new THREE.Vector3();
  const _ikTarget = new THREE.Vector3();
  const _ikV = new THREE.Vector3();
  const _ikU = new THREE.Vector3();
  const _ikPole = new THREE.Vector3();
  const _ikBend = new THREE.Vector3();
  const _ikUpper = new THREE.Vector3();
  const _ikFore = new THREE.Vector3();
  const _ikShX = new THREE.Vector3();
  const _ikShY = new THREE.Vector3();
  const _ikShZ = new THREE.Vector3();
  const _ikMat = new THREE.Matrix4();

  function getPalmWorldPosition(side, out = new THREE.Vector3()) {
    const arm = side >= 0 ? armL : armR;
    root.updateMatrixWorld(true);
    return arm.hand.localToWorld(out.copy(palmLocalOffset));
  }

  function solveSingleArmIK(arm, side, worldTarget, poleOut = 0.42, poleBack = 0.35) {
    _ikTarget.copy(worldTarget);
    chest.worldToLocal(_ikTarget);
    _ikV.subVectors(_ikTarget, arm.shoulder.position);
    const rawDist = _ikV.length();
    if (rawDist < 1e-5) return 0;

    const minD = Math.abs(ARM_L1 - ARM_L2) + 0.03;
    const maxD = ARM_L1 + ARM_L2 - 0.0015;
    const d = THREE.MathUtils.clamp(rawDist, minD, maxD);
    _ikU.copy(_ikV).divideScalar(rawDist);

    // 肘部自然极向量（在胸腔局部空间中：朝下 -Y、略向后 -Z、自然外展 side * +X）
    _ikPole.set(side * poleOut, -1.0, -poleBack).normalize();
    const projPole = _ikPole.dot(_ikU);
    _ikBend.copy(_ikPole).addScaledVector(_ikU, -projPole);
    if (_ikBend.lengthSq() < 1e-6) {
      _ikBend.set(side, 0, -0.2);
      _ikBend.addScaledVector(_ikU, -_ikBend.dot(_ikU));
    }
    _ikBend.normalize();

    // 余弦定理求肘关节精确位置与上下臂方向向量
    const a = (ARM_L1 * ARM_L1 + d * d - ARM_L2 * ARM_L2) / (2 * d);
    const h = Math.sqrt(Math.max(0, ARM_L1 * ARM_L1 - a * a));
    _ikUpper.copy(_ikU).multiplyScalar(a).addScaledVector(_ikBend, h).normalize();
    _ikFore.copy(_ikU).multiplyScalar(d).addScaledVector(_ikUpper, -ARM_L1).normalize();

    // 构建肩关节正交旋转基：-Y 指向大臂 _ikUpper，+Z 指向前臂弯曲平面，+X = Y × Z
    _ikShY.copy(_ikUpper).negate();
    _ikShZ.copy(_ikFore).addScaledVector(_ikUpper, -_ikFore.dot(_ikUpper));
    if (_ikShZ.lengthSq() < 1e-6) {
      _ikShZ.copy(_ikBend).negate();
      _ikShZ.addScaledVector(_ikUpper, -_ikShZ.dot(_ikUpper));
    }
    _ikShZ.normalize();
    _ikShX.crossVectors(_ikShY, _ikShZ).normalize();
    _ikShZ.crossVectors(_ikShX, _ikShY).normalize();

    _ikMat.makeBasis(_ikShX, _ikShY, _ikShZ);
    arm.shoulder.quaternion.setFromRotationMatrix(_ikMat);

    const cosBend = THREE.MathUtils.clamp(_ikUpper.dot(_ikFore), -1, 1);
    const bendAngle = Math.acos(cosBend);
    arm.elbow.rotation.set(-bendAngle, 0, 0);
    arm.hand.rotation.set(0.04, 0, 0);
    return Math.max(0, rawDist - maxD);
  }

  /**
   * 精确 3D 双臂握持解析 IK：先在人体工学范围内微调躯干前倾与坐姿前移确保双肩进入舒适臂展，
   * 再对左右臂进行无奇异点的 3D 二连杆解析求解，保证双掌稳稳贴合车把握把或方向盘轮缘。
   */
  function solveArmGrips(leftWorldTarget, rightWorldTarget, optsIn = {}) {
    if (!leftWorldTarget || !rightWorldTarget) return;
    const poleOut = Number.isFinite(optsIn.poleOut) ? optsIn.poleOut : 0.42;
    const poleBack = Number.isFinite(optsIn.poleBack) ? optsIn.poleBack : 0.35;
    const allowTorsoReach = optsIn.allowTorsoReach !== false;
    const maxSpineX = Number.isFinite(optsIn.maxSpineX) ? optsIn.maxSpineX : 0.96;
    const maxHipShiftZ = Number.isFinite(optsIn.maxHipShiftZ) ? optsIn.maxHipShiftZ : 0.24;
    const comfortReach = (ARM_L1 + ARM_L2) * 0.968;
    const hardReach = (ARM_L1 + ARM_L2) * 0.992;

    const measureMaxLocalDist = () => {
      root.updateMatrixWorld(true);
      _ikTargetL.copy(leftWorldTarget);
      _ikTargetR.copy(rightWorldTarget);
      chest.worldToLocal(_ikTargetL);
      chest.worldToLocal(_ikTargetR);
      const dL = _ikTargetL.distanceTo(armL.shoulder.position);
      const dR = _ikTargetR.distanceTo(armR.shoulder.position);
      return Math.max(dL, dR);
    };

    if (allowTorsoReach) {
      let curDist = measureMaxLocalDist();
      // 阶段 1：温和前倾脊柱让双肩贴近目标，同步反向抬头保持视线平视前方
      if (curDist > comfortReach && spine.rotation.x < maxSpineX) {
        const baseSpineX = spine.rotation.x;
        const baseNeckX = neck.rotation.x;
        let lo = baseSpineX;
        let hi = maxSpineX;
        spine.rotation.x = hi;
        const distAtMax = measureMaxLocalDist();
        if (distAtMax >= comfortReach) {
          // 即使倾至上限仍偏远，保留上限并进入阶段 2 坐姿微前移
          curDist = distAtMax;
        } else {
          // 5 次二分精准收敛至刚进入舒适臂展的最小前倾角，动作自然不过度驼背
          for (let iter = 0; iter < 5; iter++) {
            const mid = (lo + hi) * 0.5;
            spine.rotation.x = mid;
            if (measureMaxLocalDist() > comfortReach) lo = mid;
            else hi = mid;
          }
          spine.rotation.x = hi;
          curDist = measureMaxLocalDist();
        }
        const addedLean = spine.rotation.x - baseSpineX;
        neck.rotation.x = THREE.MathUtils.clamp(baseNeckX - addedLean * 0.68, -1.05, 0.45);
      }

      // 阶段 2：若特殊长轴巡航车/大巴座椅离把手仍略超臂展，沿骨盆局部 +Z 微调坐点贴近把手
      if (curDist > hardReach && maxHipShiftZ > 0) {
        let lo = hips.position.z;
        let hi = hips.position.z + maxHipShiftZ;
        hips.position.z = hi;
        if (measureMaxLocalDist() < hardReach) {
          for (let iter = 0; iter < 5; iter++) {
            const mid = (lo + hi) * 0.5;
            hips.position.z = mid;
            if (measureMaxLocalDist() > hardReach) lo = mid;
            else hi = mid;
          }
          hips.position.z = hi;
        }
      }
    }

    root.updateMatrixWorld(true);
    solveSingleArmIK(armL, 1, leftWorldTarget, poleOut, poleBack);
    solveSingleArmIK(armR, -1, rightWorldTarget, poleOut, poleBack);
    root.updateMatrixWorld(true);
  }
  const state = {
    phase: 0,
    speedS: 0,
    air: 0,
    land: 0,
    breathe: 0,
    lean: 0,
    turn: 0,
    swimBlend: 0,
    swimPhase: 0,
    swimMoveS: 0,
    swimSprintS: 0,
    swimActive: false,
    swimSpeedCache: 0,
    swimSprintCache: false,
    blink: 2.5,
    faceT: 0,
    expr: 'neutral',
    faceGeoKey: 'neutral',
    bubbleT: 0,
    bubbleEmoji: null,
    headVisible: true,
    armsVisible: true,
    lod: 0,
  };
  const JOINTS = {
    hips,
    spine,
    chest,
    neck,
    sL: armL.shoulder,
    eL: armL.elbow,
    hL: armL.hand,
    sR: armR.shoulder,
    eR: armR.elbow,
    hR: armR.hand,
    tL: legL.hip,
    kL: legL.knee,
    aL: legL.ankle,
    tR: legR.hip,
    kR: legR.knee,
    aR: legR.ankle,
  };
  const ALL_JOINTS = Object.values(JOINTS);
  const JOINT_ENTRIES = Object.entries(JOINTS);
  const PROP_LIST = [props.phone, props.bowl, props.chopsticks];
  const PROP_ENTRIES = [
    ['phone', props.phone],
    ['bowl', props.bowl],
    ['chopsticks', props.chopsticks],
  ];
  const LEG_PAIRS = [
    [legL, 1],
    [legR, -1],
  ];
  const ARM_PAIRS = [
    [armL, 1],
    [armR, -1],
  ];
  function hideAllProps() {
    for (let i = 0; i < PROP_LIST.length; i++) PROP_LIST[i].visible = false;
    if (lazyProProps.skateboard) lazyProProps.skateboard.visible = false;
    if (lazyProProps.guitar) lazyProProps.guitar.visible = false;
    if (lazyProProps.basketball) lazyProProps.basketball.visible = false;
    emotePropActiveFlag = false;
    syncCosmeticVisibility();
  }

  // 初始化默认背饰/手持件
  applyCosmeticAttachments({ backpackId: L.backpackId, handheldId: L.handheldId });

  function setExpression(name, dt) {
    const eName = name in EXPR ? name : 'neutral';
    const e = EXPR[eName];
    state.faceT += dt;
    let geoKey = eName;
    if (eName === 'talk') {
      geoKey = Math.sin(state.faceT * 15) > 0 ? 'talkOpen' : 'talk';
    } else if (eName === 'neutral' && !e.noBlink) {
      state.blink -= dt;
      if (state.blink < 0.12) geoKey = 'blink';
      if (state.blink < 0) state.blink = 3 + Math.random() * 2.2;
    }
    if (state.faceGeoKey !== geoKey) {
      state.faceGeoKey = geoKey;
      if (state.lod === 0) {
        faceMesh.geometry = proto.getFaceGeo(geoKey);
      }
    }
    state.expr = eName;
  }
  setExpression('neutral', 0);

  function setBubble(emoji, dt) {
    if (!bubble) return;
    if (!emoji) {
      bubble.visible = false;
      state.bubbleEmoji = null;
      return;
    }
    if (state.bubbleEmoji !== emoji) {
      const tex = getBubbleTexture(emoji);
      if (tex) {
        bubble.material.map = tex;
        bubble.material.needsUpdate = true;
      }
      state.bubbleEmoji = emoji;
      state.bubbleT = 0;
    }
    state.bubbleT += dt;
    const pop = Math.min(1, state.bubbleT / 0.18);
    const sc = 0.42 * (pop < 1 ? pop * 1.15 : 1 + Math.sin(state.bubbleT * 3) * 0.03);
    bubble.scale.set(sc, sc, 1);
    bubble.position.y = AVATAR_HEIGHT + 0.28 + Math.sin(state.bubbleT * 2.4) * 0.03;
    bubble.visible = state.lod === 0;
  }

  function applyEmote(em, dt) {
    const def = em.def;
    const w = Math.max(0, Math.min(1, em.w));
    const P = def.pose(em.t);
    if (P) {
      for (let i = 0; i < JOINT_ENTRIES.length; i++) {
        const pair = JOINT_ENTRIES[i];
        const r = P[pair[0]];
        if (!r) continue;
        const j = pair[1];
        j.rotation.x += (r[0] - j.rotation.x) * w;
        j.rotation.y += (r[1] - j.rotation.y) * w;
        j.rotation.z += (r[2] - j.rotation.z) * w;
      }
      if (P.hipsY) hips.position.y += P.hipsY * w;
    }
    const defProps = def.props;
    const showProps = state.lod === 0 && w > 0.35 && Boolean(defProps);
    emotePropActiveFlag = showProps;
    for (let i = 0; i < PROP_ENTRIES.length; i++) {
      const pair = PROP_ENTRIES[i];
      pair[1].visible = showProps && defProps.includes(pair[0]);
    }
    for (const pName of ['skateboard', 'guitar', 'basketball']) {
      const want = showProps && defProps.includes(pName);
      if (want) {
        const pm = ensureProProp(pName);
        if (pm) {
          pm.visible = true;
          if (pName === 'skateboard') {
            const flipT = Math.min(1, Math.max(0, (em.t - 0.55) / 1.1));
            pm.rotation.z = flipT * Math.PI * 2;
          }
        }
      } else if (lazyProProps[pName]) {
        lazyProProps[pName].visible = false;
      }
    }
    syncCosmeticVisibility();
    setExpression(w > 0.3 ? def.face || 'neutral' : 'neutral', dt);
    setBubble(w > 0.3 ? def.bubble : null, dt);
  }

  function ridePose(dt, m) {
    state.breathe += dt * 1.6;
    const v = Math.min(1, Math.abs(m.speed || 0) / 10);
    hips.position.set(0, RIDE_HIP_Y / modelScale + Math.sin(state.breathe * 3.1) * 0.004 * v, 0);
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(0.2 + v * 0.14, 0, 0);
    chest.rotation.set(0, 0, 0);
    chest.scale.setScalar(1);
    neck.rotation.set(-0.12 - v * 0.12, (m.steer || 0) * 0.5, 0);
    for (let i = 0; i < LEG_PAIRS.length; i++) {
      const leg = LEG_PAIRS[i][0];
      const side = LEG_PAIRS[i][1];
      leg.hip.rotation.set(-1.62, 0, side * 0.1);
      leg.knee.rotation.set(1.62, 0, 0);
      leg.ankle.rotation.set(0, 0, 0);
    }
    for (let i = 0; i < ARM_PAIRS.length; i++) {
      const arm = ARM_PAIRS[i][0];
      const side = ARM_PAIRS[i][1];
      arm.shoulder.rotation.set(-1.05 - v * 0.12, 0, side * 0.06 + (m.steer || 0) * 0.12);
      arm.elbow.rotation.set(-0.32, 0, 0);
      arm.hand.rotation.set(0.2, 0, 0);
    }
    state.speedS = 0;
    state.air = 0;
    state.land = 0;
    setExpression(m.wheelie ? 'laugh' : 'neutral', dt);
    setBubble(null, dt);
    hideAllProps();
    const wk = m.wheelie || 0;
    if (wk > 0.001) {
      spine.rotation.x -= 0.45 * wk;
      neck.rotation.x += 0.2 * wk;
      armL.elbow.rotation.x += 0.25 * wk;
      armR.elbow.rotation.x += 0.25 * wk;
    }
  }

  function pillionPose(dt, m) {
    state.breathe += dt * 1.6;
    const v = Math.min(1, Math.abs(m.speed || 0) / 10);
    const steer = m.steer || 0;
    const wk = m.wheelie || 0;
    hips.position.set(0, (RIDE_HIP_Y + 0.02) / modelScale + Math.sin(state.breathe * 3.1) * 0.004 * v, 0);
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(0.14 + v * 0.1 - 0.34 * wk, 0, -steer * 0.06);
    chest.rotation.set(0, 0, 0);
    chest.scale.setScalar(1);
    neck.rotation.set(-0.08 - v * 0.08 + 0.18 * wk, steer * 0.35 + Math.sin(state.breathe * 0.42) * 0.12, 0);
    for (let i = 0; i < LEG_PAIRS.length; i++) {
      const leg = LEG_PAIRS[i][0];
      const side = LEG_PAIRS[i][1];
      leg.hip.rotation.set(-1.42, 0, side * 0.22);
      leg.knee.rotation.set(1.52, 0, 0);
      leg.ankle.rotation.set(-0.1, 0, 0);
    }
    for (let i = 0; i < ARM_PAIRS.length; i++) {
      const arm = ARM_PAIRS[i][0];
      const side = ARM_PAIRS[i][1];
      arm.shoulder.rotation.set(-0.78 - v * 0.08 - 0.22 * wk, -side * 0.08, side * 0.15);
      arm.elbow.rotation.set(-0.62 - 0.2 * wk, 0, 0);
      arm.hand.rotation.set(0.16, 0, 0);
    }
    state.speedS = 0;
    state.air = 0;
    state.land = 0;
    setExpression(wk > 0.2 ? 'laugh' : m.face || 'neutral', dt);
    setBubble(null, dt);
    hideAllProps();
  }

  const gripRotation = new THREE.Quaternion();
  const gripAxis = new THREE.Vector3(0, 1, 0);
  function carDriverPose(dt, m) {
    state.breathe += dt * 1.5;
    const steer = Math.max(-1, Math.min(1, m.steer || 0));
    hips.position.set(0, CAR_HIP_Y + Math.sin(state.breathe * 2.1) * 0.002, 0);
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(-0.18, 0, -steer * 0.04);
    chest.rotation.set(0.06, 0, 0);
    chest.scale.setScalar(1);
    neck.rotation.set(0.11, steer * 0.34, 0);
    for (let i = 0; i < LEG_PAIRS.length; i++) {
      const leg = LEG_PAIRS[i][0];
      const side = LEG_PAIRS[i][1];
      leg.hip.rotation.set(-1.38, 0, side * 0.1);
      leg.knee.rotation.set(1.08, 0, 0);
      leg.ankle.rotation.set(0.28, 0, 0);
    }
    armL.shoulder.rotation.set(-1.12 - steer * 0.22, -0.1, 0.1 + steer * 0.08);
    armL.elbow.rotation.set(-0.48 + steer * 0.1, 0, 0);
    armL.hand.rotation.set(0.22, 0, 0);
    armR.shoulder.rotation.set(-1.12 + steer * 0.22, 0.1, -0.1 + steer * 0.08);
    armR.elbow.rotation.set(-0.48 - steer * 0.1, 0, 0);
    armR.hand.rotation.set(0.22, 0, 0);
    if (m.gripYaw) {
      armL.shoulder.quaternion.premultiply(gripRotation.setFromAxisAngle(gripAxis, -m.gripYaw));
      armR.shoulder.quaternion.premultiply(gripRotation.setFromAxisAngle(gripAxis, m.gripYaw));
    }
    state.speedS = 0;
    state.air = 0;
    state.land = 0;
    setExpression(m.drift ? 'laugh' : m.face || 'neutral', dt);
    setBubble(null, dt);
    hideAllProps();
  }

  function carPassengerPose(dt, m) {
    state.breathe += dt * 1.4;
    hips.position.set(0, CAR_HIP_Y + Math.sin(state.breathe * 1.3) * 0.0025, 0);
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(-0.19, 0, Math.sin(state.breathe * 0.45) * 0.015);
    chest.rotation.set(0.06, 0, 0);
    chest.scale.setScalar(1 + Math.sin(state.breathe) * 0.006);
    neck.rotation.set(0.1 + Math.sin(state.breathe * 0.52) * 0.03, Math.sin(state.breathe * 0.36) * 0.3, 0);
    for (let i = 0; i < LEG_PAIRS.length; i++) {
      const leg = LEG_PAIRS[i][0];
      const side = LEG_PAIRS[i][1];
      leg.hip.rotation.set(-1.42, 0, side * 0.09);
      leg.knee.rotation.set(1.22, 0, 0);
      leg.ankle.rotation.set(0.18, 0, 0);
    }
    for (let i = 0; i < ARM_PAIRS.length; i++) {
      const arm = ARM_PAIRS[i][0];
      const side = ARM_PAIRS[i][1];
      arm.shoulder.rotation.set(-0.56, -side * 0.12, side * 0.12);
      arm.elbow.rotation.set(-0.88, 0, 0);
      arm.hand.rotation.set(0.12, 0, 0);
    }
    state.speedS = 0;
    state.air = 0;
    state.land = 0;
    setExpression(m.face || 'neutral', dt);
    setBubble(null, dt);
    hideAllProps();
  }

  function normalizeWatercraftPoseType(raw) {
    const id = typeof raw === 'string' ? raw : raw?.poseType || raw?.craftId || raw?.type || '';
    if (id === 'surfboard' || id === 'efoil_board') return 'surfboard';
    if (id === 'jetski' || id === 'jet_ski') return 'jetski';
    if (id === 'painted_boat' || id === 'yaobu_huafang') return 'painted_boat';
    if (id === 'party_yacht') return 'party_yacht';
    return 'party_yacht';
  }

  function watercraftPose(dt, m) {
    const wp = m.watercraftPose && typeof m.watercraftPose === 'object' ? m.watercraftPose : null;
    const poseType = normalizeWatercraftPoseType(wp || m.watercraftPose);
    const steer = THREE.MathUtils.clamp(Number(wp?.steer ?? m.steer ?? 0) || 0, -1, 1);
    const speedNorm = THREE.MathUtils.clamp(
      Number(wp?.speedNorm ?? Math.min(1, Math.abs(m.speed || 0) / 14)) || 0,
      0,
      1
    );
    const rollRad = THREE.MathUtils.clamp(Number(wp?.rollRad ?? 0) || 0, -0.45, 0.45);

    for (let i = 0; i < ALL_JOINTS.length; i++) ALL_JOINTS[i].rotation.set(0, 0, 0);
    state.breathe += dt * 1.6;
    chest.scale.setScalar(1);
    state.speedS = 0;
    state.air = 0;
    state.land = 0;
    setBubble(null, dt);
    hideAllProps();

    if (poseType === 'surfboard') {
      // 柳江竞速冲浪板 (efoil_board)：经典侧身冲浪架势（~50° 侧身、屈膝压低重心、双臂侧展保持平衡、随转向压刃）
      const waveBob = Math.sin(state.breathe * 2.4) * (0.011 + speedNorm * 0.013);
      const waveSway = Math.sin(state.breathe * 1.9) * (0.05 + speedNorm * 0.05);
      hips.position.set(0, rig.HIP_Y - 0.11 + waveBob, 0);
      hips.rotation.set(0, -0.88, -steer * 0.08 - rollRad * 0.25);
      spine.rotation.set(0.22 + speedNorm * 0.08, 0.14, -steer * 0.16 - rollRad * 0.35);
      chest.rotation.set(0.06, 0.18, -steer * 0.06);
      neck.rotation.set(-0.16, 0.56 + steer * 0.24, steer * 0.05);

      legL.hip.rotation.set(-0.46, 0.12, 0.26);
      legL.knee.rotation.set(0.68, 0, 0);
      legL.ankle.rotation.set(-0.22, 0, -0.22);
      legR.hip.rotation.set(-0.38, -0.14, -0.28);
      legR.knee.rotation.set(0.62, 0, 0);
      legR.ankle.rotation.set(-0.24, 0, 0.24);

      armL.shoulder.rotation.set(-0.26 - speedNorm * 0.10, 0.18, 1.06 + steer * 0.22 + waveSway);
      armL.elbow.rotation.set(-0.34, 0, 0);
      armL.hand.rotation.set(0.10, 0, -0.16);
      armR.shoulder.rotation.set(0.18, -0.16, -1.12 + steer * 0.24 - waveSway);
      armR.elbow.rotation.set(-0.38, 0, 0);
      armR.hand.rotation.set(0.10, 0, 0.16);

      setExpression(speedNorm > 0.65 ? 'laugh' : m.face || 'happy', dt);
      return;
    }

    if (poseType === 'jetski') {
      // 摩托艇 (jet_ski)：跨骑俯身压弯坐姿（臀部落座鞍、双腿外展跨骑、小腿回勾踩脚踏槽、上半身前倾 ~20° 双手握把随转向推拉）
      const chop = Math.sin(state.breathe * 3.4) * 0.006 * (0.2 + speedNorm);
      hips.position.set(0, CAR_HIP_Y + chop, 0);
      hips.rotation.set(0, 0, -steer * 0.07 - rollRad * 0.22);
      spine.rotation.set(0.32 + speedNorm * 0.12, steer * 0.06, -steer * 0.14 - rollRad * 0.30);
      chest.rotation.set(0.06, 0, 0);
      neck.rotation.set(-0.24 - speedNorm * 0.08, steer * 0.42, steer * 0.05);

      for (let i = 0; i < LEG_PAIRS.length; i++) {
        const leg = LEG_PAIRS[i][0];
        const side = LEG_PAIRS[i][1];
        leg.hip.rotation.set(-1.66, 0, side * 0.27);
        leg.knee.rotation.set(2.02, 0, -side * 0.14);
        leg.ankle.rotation.set(-0.22, 0, side * 0.06);
      }

      armL.shoulder.rotation.set(-1.18 - speedNorm * 0.08 + steer * 0.18, -0.06, 0.22 + steer * 0.06);
      armL.elbow.rotation.set(-0.34 - steer * 0.12, 0, 0);
      armL.hand.rotation.set(0.18, 0, 0);
      armR.shoulder.rotation.set(-1.18 - speedNorm * 0.08 - steer * 0.18, 0.06, -0.22 + steer * 0.06);
      armR.elbow.rotation.set(-0.34 + steer * 0.12, 0, 0);
      armR.hand.rotation.set(0.18, 0, 0);

      setExpression(speedNorm > 0.7 ? 'laugh' : m.face || 'neutral', dt);
      return;
    }

    if (poseType === 'painted_boat') {
      // 窑埠画舫 (yaobu_huafang)：端坐船长舵位（稳坐木凳、双腿前屈 90° 踏甲板、挺胸自然双手握辐条舵轮）
      hips.position.set(0, CAR_HIP_Y + Math.sin(state.breathe * 1.8) * 0.003, 0);
      hips.rotation.set(0, 0, -rollRad * 0.12);
      spine.rotation.set(-0.04, 0, -steer * 0.04 - rollRad * 0.10);
      chest.rotation.set(0.05, 0, 0);
      neck.rotation.set(0.02, steer * 0.28 + Math.sin(state.breathe * 0.45) * 0.05, 0);

      for (let i = 0; i < LEG_PAIRS.length; i++) {
        const leg = LEG_PAIRS[i][0];
        const side = LEG_PAIRS[i][1];
        leg.hip.rotation.set(-1.55, 0, side * 0.11);
        leg.knee.rotation.set(1.46, 0, 0);
        leg.ankle.rotation.set(0.09, 0, 0);
      }

      armL.shoulder.rotation.set(-1.30 - steer * 0.24, -0.08, 0.08 + steer * 0.06);
      armL.elbow.rotation.set(-0.34 + steer * 0.12, 0, 0);
      armL.hand.rotation.set(0.20, 0, 0);
      armR.shoulder.rotation.set(-1.30 + steer * 0.24, 0.08, -0.08 + steer * 0.06);
      armR.elbow.rotation.set(-0.34 - steer * 0.12, 0, 0);
      armR.hand.rotation.set(0.20, 0, 0);

      setExpression(m.face || 'happy', dt);
      return;
    }

    // 派对游艇 (party_yacht)：飞桥船长桶椅坐姿（落坐船长椅、双脚踏稳飞桥甲板、舒展握持游艇方向盘随转向转动）
    hips.position.set(0, CAR_HIP_Y + Math.sin(state.breathe * 1.6) * 0.003, 0);
    hips.rotation.set(0, 0, -rollRad * 0.14);
    spine.rotation.set(-0.08, 0, -steer * 0.05 - rollRad * 0.12);
    chest.rotation.set(0.06, 0, 0);
    neck.rotation.set(0.04, steer * 0.30, 0);

    for (let i = 0; i < LEG_PAIRS.length; i++) {
      const leg = LEG_PAIRS[i][0];
      const side = LEG_PAIRS[i][1];
      leg.hip.rotation.set(-1.48, 0, side * 0.12);
      leg.knee.rotation.set(1.38, 0, 0);
      leg.ankle.rotation.set(0.10, 0, 0);
    }

    armL.shoulder.rotation.set(-0.82 - steer * 0.26, -0.10, 0.10 + steer * 0.06);
    armL.elbow.rotation.set(-0.68 + steer * 0.12, 0, 0);
    armL.hand.rotation.set(0.20, 0, 0);
    armR.shoulder.rotation.set(-0.82 + steer * 0.26, 0.10, -0.10 + steer * 0.06);
    armR.elbow.rotation.set(-0.68 - steer * 0.12, 0, 0);
    armR.hand.rotation.set(0.20, 0, 0);

    setExpression(m.face || 'happy', dt);
  }

  function applyParkourPose(pk, dt, m) {
    for (let i = 0; i < ALL_JOINTS.length; i++) ALL_JOINTS[i].rotation.set(0, 0, 0);
    hips.position.x = 0;
    hips.position.z = 0;
    chest.scale.setScalar(1);
    hideAllProps();
    setBubble(null, dt);
    state.breathe += dt * 1.6;
    state.land = 0;

    const kind = pk.state;
    const p = THREE.MathUtils.clamp((pk.t || 0) / Math.max(0.05, pk.dur || 0.4), 0, 1);
    const side = pk.side && pk.side < 0 ? -1 : 1;
    let expr = m.face || 'neutral';

    if (kind === 'vault') {
      // 单手撑墙翻越：上半身前倾微扭、支撑手下压撑墙、双腿收膝侧掠后伸展准备落地
      const arc = Math.sin(p * Math.PI);
      const land = THREE.MathUtils.smoothstep(p, 0.62, 1.0);
      const supArm = side >= 0 ? armR : armL;
      const freeArm = side >= 0 ? armL : armR;
      const supSign = side >= 0 ? -1 : 1;

      hips.position.y = rig.HIP_Y + 0.08 * arc - 0.05 * land;
      hips.rotation.set(0.14 * arc, -0.22 * side * arc, -0.35 * side * arc);
      spine.rotation.set(0.55 * (1 - land * 0.45), 0.12 * side * arc, 0.12 * side * arc);
      chest.rotation.set(0.12 * arc, 0.35 * side * arc, 0);
      neck.rotation.set(-0.34 * (1 - land * 0.4), -0.22 * side * arc, 0);

      supArm.shoulder.rotation.set(
        THREE.MathUtils.lerp(-0.95, -0.25, land),
        0,
        supSign * THREE.MathUtils.lerp(0.25, 0.18, land)
      );
      supArm.elbow.rotation.set(-0.18 - 0.25 * land, 0, 0);
      supArm.hand.rotation.set(0.38 * (1 - land), 0, 0);

      freeArm.shoulder.rotation.set(
        THREE.MathUtils.lerp(0.68, -0.35, land),
        0,
        -supSign * (0.48 * arc + 0.16)
      );
      freeArm.elbow.rotation.set(-0.55, 0, 0);
      freeArm.hand.rotation.set(-0.1, 0, 0);

      legL.hip.rotation.set(THREE.MathUtils.lerp(-1.35, -0.32, land), 0, 0.14 * arc);
      legL.knee.rotation.set(THREE.MathUtils.lerp(1.55, 0.45, land), 0, 0);
      legL.ankle.rotation.set(0.28 * (1 - land), 0, 0);
      legR.hip.rotation.set(THREE.MathUtils.lerp(-1.18, -0.18, land), 0, -0.14 * arc);
      legR.knee.rotation.set(THREE.MathUtils.lerp(1.42, 0.32, land), 0, 0);
      legR.ankle.rotation.set(0.22 * (1 - land), 0, 0);
      expr = 'laugh';
    } else if (kind === 'hang') {
      // 双手扒墙悬垂：双臂高举紧抓墙沿、躯干轻摆、双腿微曲顶墙
      const sway = Math.sin(state.breathe * 1.4) * 0.045;
      hips.position.y = rig.HIP_Y - 0.12 + Math.sin(state.breathe * 1.1) * 0.012;
      hips.rotation.set(0.05, 0, sway);
      spine.rotation.set(-0.08, 0, sway * 0.5);
      chest.rotation.set(-0.04, 0, 0);
      neck.rotation.set(-0.22, Math.sin(state.breathe * 0.7) * 0.08, 0);

      armL.shoulder.rotation.set(-2.85, 0, 0.12);
      armL.elbow.rotation.set(-0.22, 0, 0);
      armL.hand.rotation.set(-0.42, 0, 0);
      armR.shoulder.rotation.set(-2.85, 0, -0.12);
      armR.elbow.rotation.set(-0.22, 0, 0);
      armR.hand.rotation.set(-0.42, 0, 0);

      legL.hip.rotation.set(-0.45 + sway * 0.6, 0, 0.06);
      legL.knee.rotation.set(0.85, 0, 0);
      legL.ankle.rotation.set(0.3, 0, 0);
      legR.hip.rotation.set(-0.25 - sway * 0.6, 0, -0.06);
      legR.knee.rotation.set(0.65, 0, 0);
      legR.ankle.rotation.set(0.25, 0, 0);
    } else if (kind === 'mantle') {
      // 双臂发力撑身上墙：前 50% 下拉撑体+左膝高抬上台，后 50% 蹬直站起
      const k1 = THREE.MathUtils.smoothstep(p, 0, 0.5);
      const k2 = THREE.MathUtils.smoothstep(p, 0.5, 1.0);
      const shX = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-2.8, -0.7, k1), -0.15, k2);
      const shZ = THREE.MathUtils.lerp(0.14, 0.34, k1 * (1 - k2)) + 0.16 * k2;
      const elX = THREE.MathUtils.lerp(-0.22 - 0.85 * Math.sin(k1 * Math.PI), -0.32, k2);

      hips.position.y = rig.HIP_Y - THREE.MathUtils.lerp(0.14, 0.22, k1) * (1 - k2);
      spine.rotation.set(THREE.MathUtils.lerp(0.06, 0.68, k1) * (1 - k2 * 0.85), 0, 0);
      chest.rotation.set(0.14 * k1 * (1 - k2), 0, 0);
      neck.rotation.set(-spine.rotation.x * 0.65, 0, 0);

      armL.shoulder.rotation.set(shX, 0, shZ);
      armL.elbow.rotation.set(elX, 0, 0);
      armL.hand.rotation.set(0.35 * (1 - k2), 0, 0);
      armR.shoulder.rotation.set(shX, 0, -shZ);
      armR.elbow.rotation.set(elX, 0, 0);
      armR.hand.rotation.set(0.35 * (1 - k2), 0, 0);

      legL.hip.rotation.set(THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.45, -1.75, k1), -0.06, k2), 0, 0.08 * (1 - k2));
      legL.knee.rotation.set(THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.85, 1.45, k1), 0.1, k2), 0, 0);
      legL.ankle.rotation.set(0.25 * (1 - k2), 0, 0);
      legR.hip.rotation.set(THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.25, -0.55, k1), -0.12, k2), 0, -0.06 * (1 - k2));
      legR.knee.rotation.set(THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.65, 1.1, k1), 0.14, k2), 0, 0);
      legR.ankle.rotation.set(0.2 * (1 - k2), 0, 0);
    } else if (kind === 'slide') {
      // 冲刺低姿滑铲（支持空中扑跃落地后的前趴腹滑变体 pk.belly）
      const enter = THREE.MathUtils.smoothstep(p, 0, 0.14);
      const exit = THREE.MathUtils.smoothstep(p, 0.78, 1.0);
      const w = enter * (1 - exit * 0.75);

      if (pk.belly) {
        hips.position.y = rig.HIP_Y - 0.58 * w;
        hips.rotation.set(1.34 * w, 0, 0.06 * side * w);
        spine.rotation.set(-0.22 * w, 0, 0);
        chest.rotation.set(-0.14 * w, 0, 0);
        neck.rotation.set(-0.72 * w, 0, 0);

        armL.shoulder.rotation.set(-2.15 * w, 0, 0.58 * w + 0.16 * (1 - w));
        armL.elbow.rotation.set(-0.75 * w - 0.25 * (1 - w), 0, 0);
        armL.hand.rotation.set(0.32 * w, 0, 0);
        armR.shoulder.rotation.set(-2.15 * w, 0, -0.58 * w - 0.16 * (1 - w));
        armR.elbow.rotation.set(-0.75 * w - 0.25 * (1 - w), 0, 0);
        armR.hand.rotation.set(0.32 * w, 0, 0);

        legL.hip.rotation.set(0.18 * w, 0, 0.12 * w);
        legL.knee.rotation.set(0.45 * w, 0, 0);
        legL.ankle.rotation.set(0.45 * w, 0, 0);
        legR.hip.rotation.set(0.12 * w, 0, -0.12 * w);
        legR.knee.rotation.set(0.55 * w, 0, 0);
        legR.ankle.rotation.set(0.45 * w, 0, 0);
      } else {
        hips.position.y = rig.HIP_Y - 0.54 * w;
        hips.rotation.set(0.08 * w, 0.22 * side * w, -0.1 * side * w);
        spine.rotation.set(-0.62 * w, -0.1 * side * w, 0.08 * side * w);
        chest.rotation.set(-0.08 * w, -0.1 * side * w, 0);
        neck.rotation.set(0.48 * w, -0.08 * side * w, 0);

        legL.hip.rotation.set(-1.48 * w, 0, 0.08 * w);
        legL.knee.rotation.set(0.12 * w + 0.08 * (1 - w), 0, 0);
        legL.ankle.rotation.set(0.35 * w, 0, 0);
        legR.hip.rotation.set(-0.35 * w, 0, -0.16 * w);
        legR.knee.rotation.set(2.08 * w + 0.12 * (1 - w), 0, 0);
        legR.ankle.rotation.set(0.42 * w, 0, 0);

        armR.shoulder.rotation.set(0.88 * w, 0, -0.45 * w - 0.16 * (1 - w));
        armR.elbow.rotation.set(-0.22 * w - 0.25 * (1 - w), 0, 0);
        armR.hand.rotation.set(0.55 * w, 0, 0);
        armL.shoulder.rotation.set(-0.78 * w, -0.35 * w, 0.22 * w + 0.16 * (1 - w));
        armL.elbow.rotation.set(-1.35 * w - 0.25 * (1 - w), 0, 0);
        armL.hand.rotation.set(-0.15, 0, 0);
      }
      expr = 'laugh';
    } else if (kind === 'dive') {
      // 空中扑跃（超人前伸飞扑）：身体前倾近水平、双臂全力前伸够台/拍钟、双腿微摆后伸
      const enter = THREE.MathUtils.smoothstep(p, 0, 0.16);
      const prep = THREE.MathUtils.smoothstep(p, 0.78, 1.0);
      const flutter = Math.sin(p * Math.PI * 3.0) * 0.12;

      hips.position.y = rig.HIP_Y - 0.14 * enter - 0.12 * prep;
      hips.rotation.set(THREE.MathUtils.lerp(0.88, 1.24, enter) - 0.06 * prep, 0, Math.sin(p * Math.PI * 2) * 0.04);
      spine.rotation.set(0.24 * enter, 0, 0);
      chest.rotation.set(0.12 * enter, 0, 0);
      neck.rotation.set(-0.92 * enter, 0, 0);

      armL.shoulder.rotation.set(-2.78 * enter, 0, 0.22 + 0.1 * prep);
      armL.elbow.rotation.set(-0.14 - 0.28 * prep, 0, 0);
      armL.hand.rotation.set(-0.22, 0, 0);
      armR.shoulder.rotation.set(-2.82 * enter, 0, -0.22 - 0.1 * prep);
      armR.elbow.rotation.set(-0.14 - 0.28 * prep, 0, 0);
      armR.hand.rotation.set(-0.22, 0, 0);

      legL.hip.rotation.set(0.26 * enter + flutter, 0, 0.07);
      legL.knee.rotation.set(0.22 + 0.22 * prep, 0, 0);
      legL.ankle.rotation.set(0.45 * enter, 0, 0);
      legR.hip.rotation.set(0.18 * enter - flutter, 0, -0.07);
      legR.knee.rotation.set(0.32 + 0.22 * prep, 0, 0);
      legR.ankle.rotation.set(0.45 * enter, 0, 0);
      expr = 'laugh';
    } else if (kind === 'stumble') {
      // 受击失衡踉跄：大幅后仰、双臂风车般惊慌乱挥、脚步趔趄
      const t = pk.t || 0;
      const w = 1 - THREE.MathUtils.smoothstep(p, 0.72, 1.0);
      const flail = t * 18.0;
      const step = Math.sin(flail * 0.55) * 0.45;

      hips.position.y = rig.HIP_Y - 0.1 * w + Math.abs(Math.sin(flail * 0.5)) * 0.04 * w;
      hips.rotation.set(
        -0.18 * w,
        Math.sin(flail * 0.45) * 0.22 * w,
        (-0.18 * side + Math.cos(flail * 0.5) * 0.12) * w
      );
      spine.rotation.set(-0.42 * w, Math.sin(flail * 0.6) * 0.16 * w, 0.14 * side * w);
      chest.rotation.set(-0.18 * w, -Math.sin(flail * 0.6) * 0.18 * w, 0);
      neck.rotation.set(0.36 * w, Math.sin(flail * 0.7) * 0.2 * w, -0.12 * side * w);

      armL.shoulder.rotation.set(
        (-1.55 + Math.sin(flail) * 0.85) * w,
        0,
        (0.95 + Math.cos(flail) * 0.28) * w + 0.16 * (1 - w)
      );
      armL.elbow.rotation.set((-0.45 - Math.abs(Math.cos(flail)) * 0.55) * w, 0, 0);
      armL.hand.rotation.set(-0.25 * w, 0, 0);
      armR.shoulder.rotation.set(
        (-1.55 - Math.sin(flail) * 0.85) * w,
        0,
        (-0.95 - Math.cos(flail) * 0.28) * w - 0.16 * (1 - w)
      );
      armR.elbow.rotation.set((-0.45 - Math.abs(Math.sin(flail)) * 0.55) * w, 0, 0);
      armR.hand.rotation.set(-0.25 * w, 0, 0);

      legL.hip.rotation.set((-0.38 + step) * w, 0, 0.18 * w);
      legL.knee.rotation.set((0.68 + Math.max(0, -step) * 0.5) * w, 0, 0);
      legL.ankle.rotation.set(-0.15 * w, 0, 0);
      legR.hip.rotation.set((-0.38 - step) * w, 0, -0.18 * w);
      legR.knee.rotation.set((0.68 + Math.max(0, step) * 0.5) * w, 0, 0);
      legR.ankle.rotation.set(-0.15 * w, 0, 0);
      expr = 'surprise';
    } else if (kind === 'water_flail') {
      // 落水喜剧扑腾：双臂高举交替拍打水面、双腿踩水狂蹬、脑袋左右晃动惊呼
      const t = Number.isFinite(pk.t) ? pk.t : state.breathe;
      const wf = t * 15.0;
      const kickL = Math.sin(wf * 1.15);
      const kickR = -kickL;

      hips.position.y = rig.HIP_Y - 0.18 + Math.sin(wf * 0.6) * 0.06;
      hips.rotation.set(
        -0.12 + Math.sin(wf * 0.5) * 0.08,
        Math.sin(wf * 0.45) * 0.24,
        Math.cos(wf * 0.55) * 0.16
      );
      spine.rotation.set(
        -0.16 + Math.sin(wf * 0.6) * 0.08,
        -Math.sin(wf * 0.45) * 0.14,
        Math.sin(wf * 0.55) * 0.12
      );
      chest.rotation.set(-0.08, Math.cos(wf * 0.5) * 0.14, 0);
      neck.rotation.set(
        -0.22 + Math.sin(wf * 0.8) * 0.1,
        Math.sin(wf * 0.65) * 0.28,
        Math.cos(wf * 0.6) * 0.12
      );

      armL.shoulder.rotation.set(-2.35 + Math.sin(wf) * 0.65, 0, 0.62 + Math.cos(wf) * 0.28);
      armL.elbow.rotation.set(-0.55 - Math.max(0, Math.sin(wf)) * 0.55, 0, 0);
      armL.hand.rotation.set(0.35 * Math.cos(wf), 0, 0);
      armR.shoulder.rotation.set(-2.35 - Math.sin(wf) * 0.65, 0, -0.62 - Math.cos(wf) * 0.28);
      armR.elbow.rotation.set(-0.55 - Math.max(0, -Math.sin(wf)) * 0.55, 0, 0);
      armR.hand.rotation.set(-0.35 * Math.cos(wf), 0, 0);

      legL.hip.rotation.set(-0.72 + kickL * 0.55, 0, 0.14);
      legL.knee.rotation.set(0.95 + Math.max(0, -kickL) * 0.75, 0, 0);
      legL.ankle.rotation.set(0.35 + kickL * 0.25, 0, 0);
      legR.hip.rotation.set(-0.72 + kickR * 0.55, 0, -0.14);
      legR.knee.rotation.set(0.95 + Math.max(0, -kickR) * 0.75, 0, 0);
      legR.ankle.rotation.set(0.35 + kickR * 0.25, 0, 0);
      expr = 'surprise';
    } else if (kind === 'roll') {
      // 高空落地前滚翻缓冲：完整 360° 团身前翻并在末尾平滑展身回位
      const unfold = THREE.MathUtils.smoothstep(p, 0.80, 1.0);
      const tuck = 1 - unfold;

      hips.position.y = rig.HIP_Y - 0.36 * Math.sin(p * Math.PI);
      hips.rotation.set(p * Math.PI * 2, 0, 0.1 * side * Math.sin(p * Math.PI));
      spine.rotation.set(0.52 * tuck, 0, 0);
      chest.rotation.set(0.28 * tuck, 0, 0);
      neck.rotation.set(0.45 * tuck, 0, 0);

      legL.hip.rotation.set(THREE.MathUtils.lerp(-1.55, -0.22, unfold), 0, 0.08 * tuck);
      legL.knee.rotation.set(THREE.MathUtils.lerp(1.95, 0.35, unfold), 0, 0);
      legL.ankle.rotation.set(0.32 * tuck, 0, 0);
      legR.hip.rotation.set(THREE.MathUtils.lerp(-1.55, -0.15, unfold), 0, -0.08 * tuck);
      legR.knee.rotation.set(THREE.MathUtils.lerp(1.95, 0.25, unfold), 0, 0);
      legR.ankle.rotation.set(0.32 * tuck, 0, 0);

      armL.shoulder.rotation.set(THREE.MathUtils.lerp(-1.2, -0.25, unfold), 0, THREE.MathUtils.lerp(0.22, 0.18, unfold));
      armL.elbow.rotation.set(THREE.MathUtils.lerp(-1.5, -0.35, unfold), 0, 0);
      armL.hand.rotation.set(-0.2, 0, 0);
      armR.shoulder.rotation.set(THREE.MathUtils.lerp(-1.2, -0.25, unfold), 0, THREE.MathUtils.lerp(-0.22, -0.18, unfold));
      armR.elbow.rotation.set(THREE.MathUtils.lerp(-1.5, -0.35, unfold), 0, 0);
      armR.hand.rotation.set(-0.2, 0, 0);
    } else if (kind === 'wallkick') {
      // 蹬墙反跳：单腿蹬伸、另一膝高提、双臂上扬张开、躯干微反弓
      const k = Math.sin(Math.min(1, p * 1.15) * Math.PI * 0.5);
      const rel = THREE.MathUtils.smoothstep(p, 0.72, 1.0);
      const driveLeg = side >= 0 ? legL : legR;
      const kickLeg = side >= 0 ? legR : legL;

      hips.position.y = rig.HIP_Y + 0.05 * k;
      hips.rotation.set(-0.14 * k, 0.26 * side * (1 - rel), -0.16 * side * (1 - rel));
      spine.rotation.set(-0.22 * k * (1 - rel * 0.5), -0.18 * side * (1 - rel), 0.1 * side * (1 - rel));
      chest.rotation.set(-0.12 * k, -0.14 * side * (1 - rel), 0);
      neck.rotation.set(0.2 * k, 0.12 * side * (1 - rel), 0);

      driveLeg.hip.rotation.set(-1.38 * (1 - rel * 0.35), 0, side * 0.12);
      driveLeg.knee.rotation.set(1.58 * (1 - rel * 0.3), 0, 0);
      driveLeg.ankle.rotation.set(0.25, 0, 0);
      kickLeg.hip.rotation.set(0.55 * (1 - rel * 0.5), 0, -side * 0.08);
      kickLeg.knee.rotation.set(0.18 + 0.35 * rel, 0, 0);
      kickLeg.ankle.rotation.set(0.45 * (1 - rel), 0, 0);

      armL.shoulder.rotation.set(-1.75 * (1 - rel * 0.4), 0, 0.68 * (1 - rel * 0.3));
      armL.elbow.rotation.set(-0.42, 0, 0);
      armL.hand.rotation.set(-0.15, 0, 0);
      armR.shoulder.rotation.set(-1.55 * (1 - rel * 0.4), 0, -0.68 * (1 - rel * 0.3));
      armR.elbow.rotation.set(-0.48, 0, 0);
      armR.hand.rotation.set(-0.15, 0, 0);
      expr = 'laugh';
    } else {
      return false;
    }

    setExpression(expr, dt);
    return true;
  }

  // 零 GC 游泳姿态暂存缓冲（供 0.15s 平滑入水/上岸混合，0 额外 Draw Call / 0 骨骼残留）
  const _swimTargets = {
    hipsY: HIP_Y,
    hipsZ: 0,
    hips: [0, 0, 0],
    spine: [0, 0, 0],
    chest: [0, 0, 0],
    neck: [0, 0, 0],
    sL: [0, 0, 0],
    eL: [0, 0, 0],
    hL: [0, 0, 0],
    sR: [0, 0, 0],
    eR: [0, 0, 0],
    hR: [0, 0, 0],
    tL: [0, 0, 0],
    kL: [0, 0, 0],
    aL: [0, 0, 0],
    tR: [0, 0, 0],
    kR: [0, 0, 0],
    aR: [0, 0, 0],
  };

  function computeSwimTargets(dt, swimSpeed, swimSprint, turnRate) {
    state.breathe += dt * 1.6;
    const spRaw = Math.max(0, Number(swimSpeed) || 0);
    const moveTarget = THREE.MathUtils.smoothstep(spRaw, 0.25, 0.90);
    const sprintTarget = swimSprint && moveTarget > 0.30 ? 1 : 0;
    const rateM = Math.min(1, dt * 7.5);
    const rateS = Math.min(1, dt * 6.5);
    state.swimMoveS += (moveTarget - state.swimMoveS) * rateM;
    state.swimSprintS += (sprintTarget - state.swimSprintS) * rateS;
    state.turn += ((turnRate || 0) - state.turn) * Math.min(1, dt * 6);

    const mv = state.swimMoveS;
    const fs = state.swimSprintS;
    // 踩水频率 1.15Hz -> 蛙泳 1.48Hz -> 自由泳冲刺 2.15Hz
    const freq = THREE.MathUtils.lerp(1.15, THREE.MathUtils.lerp(1.48, 2.15, fs), mv);
    state.swimPhase = (state.swimPhase + dt * freq * Math.PI * 2) % (Math.PI * 400);
    const ph = state.swimPhase;
    const sinP = Math.sin(ph);
    const cosP = Math.cos(ph);

    // 1) 原地踩水（treading water）：挺拔微前倾 ~10°，轻盈浮沉，双肩轻贴水面、下巴与头部稳稳高出水面 + 水下八字划手与轻踢
    const treadBob = Math.sin(state.breathe * 1.65) * 0.036;
    const treadHipsY = rig.HIP_Y - 0.15 + treadBob;
    const treadHipsX = 0.17;
    const treadSpineX = -0.05;
    const treadNeckX = -0.10;
    const treadNeckY = Math.sin(state.breathe * 0.45) * 0.14;

    const treadArmLX = -0.58 + sinP * 0.22;
    const treadArmLZ = 0.68 + cosP * 0.28;
    const treadElbLX = -0.72 + sinP * 0.18;
    const treadArmRX = -0.58 - sinP * 0.22;
    const treadArmRZ = -0.68 - cosP * 0.28;
    const treadElbRX = -0.72 - sinP * 0.18;

    const treadKick = Math.sin(ph * 1.25);
    const treadHipLX = -0.34 + treadKick * 0.28;
    const treadKneeLX = 0.68 + Math.max(0, -treadKick) * 0.34;
    const treadHipRX = -0.34 - treadKick * 0.28;
    const treadKneeRX = 0.68 + Math.max(0, treadKick) * 0.34;

    // 2) 舒展蛙泳（breaststroke，正常游泳速度）：前倾流线 ~68°，双臂对称划水 + 蹬夹蛙腿 + 头部稳稳露出水面！
    const bsGlide = Math.sin(ph);
    const bsSweep = Math.cos(ph);
    const bsPull = THREE.MathUtils.clamp((bsSweep + 1) * 0.5, 0, 1); // 0=前伸滑行, 1=外划抱水
    const bsHipsY = rig.HIP_Y + 0.24 + bsGlide * 0.032;
    const bsHipsX = 1.08 - bsGlide * 0.05;
    const bsSpineX = 0.11;
    const bsNeckX = -(bsHipsX + bsSpineX) * 0.84 + bsGlide * 0.04;

    const bsArmX = THREE.MathUtils.lerp(-2.35, -0.72, bsPull);
    const bsArmZ = 0.22 + Math.sin(bsPull * Math.PI) * 1.12;
    const bsElbX = -0.18 - Math.pow(bsPull, 1.3) * 1.08;

    // 蛙泳腿滞后划手约 1.15 rad：收腿外分 -> 蹬直并拢滑行
    const bsKickT = (Math.sin(ph - 1.15) + 1) * 0.5; // 1=收腿蓄力, 0=蹬直滑行
    const bsHipX = THREE.MathUtils.lerp(0.18, -0.68, bsKickT);
    const bsHipZ = THREE.MathUtils.lerp(0.06, 0.34, bsKickT);
    const bsKneeX = THREE.MathUtils.lerp(0.14, 1.32, bsKickT);
    const bsAnkX = THREE.MathUtils.lerp(0.58, 0.12, bsKickT);

    // 3) 疾速自由泳（freestyle crawl，Shift 加速）：流线体态 ~74°，左右交替高肘过水划臂 + 滚肩换气 + 高频打水
    const fsRoll = sinP * 0.16;
    const fsHipsY = rig.HIP_Y + 0.28 + Math.sin(ph * 2) * 0.022;
    const fsHipsX = 1.16;
    const fsSpineX = 0.10;
    const fsNeckX = -(fsHipsX + fsSpineX) * 0.85;
    const fsNeckY = sinP * 0.32;

    const evalCrawlArm = (pArm, side) => {
      const s = Math.sin(pArm);
      const c = Math.cos(pArm);
      // c > 0: 空中高肘前移恢复；c < 0: 水下强力后划推进
      const shX = -1.25 - c * 1.35;
      const shZ = side * (0.28 + Math.max(0, s) * 0.48 + Math.max(0, -s) * 0.18);
      const elX = -0.24 - Math.max(0, s) * 1.05 - Math.max(0, -c) * 0.35;
      return [shX, shZ, elX];
    };
    const [fsArmLX, fsArmLZ, fsElbLX] = evalCrawlArm(ph, 1);
    const [fsArmRX, fsArmRZ, fsElbRX] = evalCrawlArm(ph + Math.PI, -1);

    const fsKick = Math.sin(ph * 2.0);
    const fsHipLX = 0.14 + fsKick * 0.34;
    const fsKneeLX = 0.22 + Math.max(0, -fsKick) * 0.34;
    const fsHipRX = 0.14 - fsKick * 0.34;
    const fsKneeRX = 0.22 + Math.max(0, fsKick) * 0.34;

    // 混合：蛙泳 <-> 自由泳（fs），再与原地踩水混合（mv）
    const activeHipsY = THREE.MathUtils.lerp(bsHipsY, fsHipsY, fs);
    const activeHipsX = THREE.MathUtils.lerp(bsHipsX, fsHipsX, fs);
    const activeSpineX = THREE.MathUtils.lerp(bsSpineX, fsSpineX, fs);
    const activeNeckX = THREE.MathUtils.lerp(bsNeckX, fsNeckX, fs);
    const activeNeckY = THREE.MathUtils.lerp(0, fsNeckY, fs);
    const activeRoll = fsRoll * fs;

    _swimTargets.hipsY = THREE.MathUtils.lerp(treadHipsY, activeHipsY, mv);
    _swimTargets.hipsZ = -0.10 * mv;
    _swimTargets.hips[0] = THREE.MathUtils.lerp(treadHipsX, activeHipsX, mv);
    _swimTargets.hips[1] = 0;
    _swimTargets.hips[2] = activeRoll * mv - state.turn * 0.14 * mv;

    _swimTargets.spine[0] = THREE.MathUtils.lerp(treadSpineX, activeSpineX, mv);
    _swimTargets.spine[1] = 0;
    _swimTargets.spine[2] = -state.turn * 0.08 * mv;

    _swimTargets.chest[0] = 0.04 * mv;
    _swimTargets.chest[1] = THREE.MathUtils.lerp(0, sinP * 0.18, fs) * mv;
    _swimTargets.chest[2] = activeRoll * 0.65 * mv;

    _swimTargets.neck[0] = THREE.MathUtils.lerp(treadNeckX, activeNeckX, mv);
    _swimTargets.neck[1] = THREE.MathUtils.lerp(treadNeckY, activeNeckY, mv) + state.turn * 0.22;
    _swimTargets.neck[2] = -activeRoll * 0.45 * mv;

    _swimTargets.sL[0] = THREE.MathUtils.lerp(treadArmLX, THREE.MathUtils.lerp(bsArmX, fsArmLX, fs), mv);
    _swimTargets.sL[1] = 0;
    _swimTargets.sL[2] = THREE.MathUtils.lerp(treadArmLZ, THREE.MathUtils.lerp(bsArmZ, fsArmLZ, fs), mv);
    _swimTargets.eL[0] = THREE.MathUtils.lerp(treadElbLX, THREE.MathUtils.lerp(bsElbX, fsElbLX, fs), mv);
    _swimTargets.eL[1] = 0;
    _swimTargets.eL[2] = 0;
    _swimTargets.hL[0] = THREE.MathUtils.lerp(0.18 * cosP, 0.12, mv);
    _swimTargets.hL[1] = 0;
    _swimTargets.hL[2] = 0;

    _swimTargets.sR[0] = THREE.MathUtils.lerp(treadArmRX, THREE.MathUtils.lerp(bsArmX, fsArmRX, fs), mv);
    _swimTargets.sR[1] = 0;
    _swimTargets.sR[2] = THREE.MathUtils.lerp(treadArmRZ, THREE.MathUtils.lerp(-bsArmZ, fsArmRZ, fs), mv);
    _swimTargets.eR[0] = THREE.MathUtils.lerp(treadElbRX, THREE.MathUtils.lerp(bsElbX, fsElbRX, fs), mv);
    _swimTargets.eR[1] = 0;
    _swimTargets.eR[2] = 0;
    _swimTargets.hR[0] = THREE.MathUtils.lerp(-0.18 * cosP, 0.12, mv);
    _swimTargets.hR[1] = 0;
    _swimTargets.hR[2] = 0;

    _swimTargets.tL[0] = THREE.MathUtils.lerp(treadHipLX, THREE.MathUtils.lerp(bsHipX, fsHipLX, fs), mv);
    _swimTargets.tL[1] = 0;
    _swimTargets.tL[2] = THREE.MathUtils.lerp(0.08, THREE.MathUtils.lerp(bsHipZ, 0.06, fs), mv);
    _swimTargets.kL[0] = THREE.MathUtils.lerp(treadKneeLX, THREE.MathUtils.lerp(bsKneeX, fsKneeLX, fs), mv);
    _swimTargets.kL[1] = 0;
    _swimTargets.kL[2] = 0;
    _swimTargets.aL[0] = THREE.MathUtils.lerp(0.32, THREE.MathUtils.lerp(bsAnkX, 0.62, fs), mv);
    _swimTargets.aL[1] = 0;
    _swimTargets.aL[2] = 0;

    _swimTargets.tR[0] = THREE.MathUtils.lerp(treadHipRX, THREE.MathUtils.lerp(bsHipX, fsHipRX, fs), mv);
    _swimTargets.tR[1] = 0;
    _swimTargets.tR[2] = THREE.MathUtils.lerp(-0.08, THREE.MathUtils.lerp(-bsHipZ, -0.06, fs), mv);
    _swimTargets.kR[0] = THREE.MathUtils.lerp(treadKneeRX, THREE.MathUtils.lerp(bsKneeX, fsKneeRX, fs), mv);
    _swimTargets.kR[1] = 0;
    _swimTargets.kR[2] = 0;
    _swimTargets.aR[0] = THREE.MathUtils.lerp(0.32, THREE.MathUtils.lerp(bsAnkX, 0.62, fs), mv);
    _swimTargets.aR[1] = 0;
    _swimTargets.aR[2] = 0;
  }

  function applySwimTargets(w, dt, m, isSprinting) {
    if (w >= 0.999) {
      hips.position.set(0, _swimTargets.hipsY, _swimTargets.hipsZ);
      chest.scale.setScalar(1);
      for (let i = 0; i < JOINT_ENTRIES.length; i++) {
        const [key, j] = JOINT_ENTRIES[i];
        const t = _swimTargets[key];
        if (t) j.rotation.set(t[0], t[1], t[2]);
      }
      state.speedS = 0;
      state.air = 0;
      state.land = 0;
      hideAllProps();
      setBubble(null, dt);
      setExpression(m.face || (isSprinting ? 'laugh' : 'happy'), dt);
    } else {
      hips.position.y = THREE.MathUtils.lerp(hips.position.y, _swimTargets.hipsY, w);
      hips.position.z = THREE.MathUtils.lerp(hips.position.z, _swimTargets.hipsZ, w);
      for (let i = 0; i < JOINT_ENTRIES.length; i++) {
        const [key, j] = JOINT_ENTRIES[i];
        const t = _swimTargets[key];
        if (!t) continue;
        j.rotation.x = THREE.MathUtils.lerp(j.rotation.x, t[0], w);
        j.rotation.y = THREE.MathUtils.lerp(j.rotation.y, t[1], w);
        j.rotation.z = THREE.MathUtils.lerp(j.rotation.z, t[2], w);
      }
      if (w > 0.35) {
        hideAllProps();
        setExpression(m.face || (isSprinting ? 'laugh' : 'happy'), dt);
      }
    }
  }

  const _drinkHandQ = new THREE.Quaternion();
  const _drinkTiltQ = new THREE.Quaternion();
  const _drinkAxisX = new THREE.Vector3(1, 0, 0);

  function alignHeldDrinkUpright(tiltX = 0) {
    _drinkHandQ
      .copy(hips.quaternion)
      .multiply(spine.quaternion)
      .multiply(chest.quaternion)
      .multiply(armR.shoulder.quaternion)
      .multiply(armR.elbow.quaternion)
      .multiply(armR.hand.quaternion);
    heldDrinkMount.quaternion.copy(_drinkHandQ).invert();
    if (Math.abs(tiltX) > 1e-4) {
      _drinkTiltQ.setFromAxisAngle(_drinkAxisX, tiltX);
      heldDrinkMount.quaternion.multiply(_drinkTiltQ);
    }
  }

  function applySwimHeldDrinkPose(w, dt) {
    if (!heldDrinkCtrl) return;
    // 泳池水中游吧端酒姿态：无论踩水/蛙泳/自由泳，右臂始终稳举高出水面、杯身绝对竖直不洒液，且支持水中啜饮/举杯干杯
    const torsoX = hips.rotation.x + spine.rotation.x + chest.rotation.x;
    const torsoZ = hips.rotation.z + spine.rotation.z + chest.rotation.z;
    const bob = Math.sin(state.breathe * 1.45) * 0.032;
    let worldUpperX = -1.94 + bob;
    let worldForearmX = -2.74 + bob * 0.6;
    let shY = 0;
    let shZ = -0.24 - torsoZ * 0.65;
    let tiltX = 0;
    if (drinkToastTimer > 0) {
      const p = 1 - drinkToastTimer / 1.65;
      const bell =
        Math.sin(Math.min(1, p / 0.22) * Math.PI * 0.5) *
        (p > 0.74 ? Math.cos(((p - 0.74) / 0.26) * Math.PI * 0.5) : 1);
      worldUpperX = THREE.MathUtils.lerp(-1.94, -2.38, bell);
      worldForearmX = THREE.MathUtils.lerp(-2.74, -3.02, bell);
      shZ = THREE.MathUtils.lerp(shZ, -0.30 - torsoZ * 0.65, bell);
      setExpression('laugh', dt);
    } else if (drinkSipTimer > 0) {
      const p = 1 - drinkSipTimer / 1.35;
      const bell =
        Math.sin(Math.min(1, p / 0.28) * Math.PI * 0.5) *
        (p > 0.72 ? Math.cos(((p - 0.72) / 0.28) * Math.PI * 0.5) : 1);
      worldUpperX = THREE.MathUtils.lerp(-1.94, -1.78, bell);
      worldForearmX = THREE.MathUtils.lerp(-2.74, -2.42, bell);
      shY = 0.26 * bell;
      shZ = THREE.MathUtils.lerp(shZ, 0.06, bell);
      tiltX = -0.52 * bell;
      setExpression('happy', dt);
    }
    const targetShX = worldUpperX - torsoX;
    const targetElX = worldForearmX - worldUpperX;
    if (w >= 0.999) {
      armR.shoulder.rotation.set(targetShX, shY, shZ);
      armR.elbow.rotation.set(targetElX, 0, 0);
      armR.hand.rotation.set(0, 0, 0);
    } else {
      armR.shoulder.rotation.x = THREE.MathUtils.lerp(armR.shoulder.rotation.x, targetShX, w);
      armR.shoulder.rotation.y = THREE.MathUtils.lerp(armR.shoulder.rotation.y, shY, w);
      armR.shoulder.rotation.z = THREE.MathUtils.lerp(armR.shoulder.rotation.z, shZ, w);
      armR.elbow.rotation.x = THREE.MathUtils.lerp(armR.elbow.rotation.x, targetElX, w);
      armR.elbow.rotation.y = THREE.MathUtils.lerp(armR.elbow.rotation.y, 0, w);
      armR.elbow.rotation.z = THREE.MathUtils.lerp(armR.elbow.rotation.z, 0, w);
      armR.hand.rotation.set(0, 0, 0);
    }
    alignHeldDrinkUpright(tiltX);
  }

  function setSwimming(active, swimSpeed = 0, isSprinting = false) {
    state.swimActive = Boolean(active);
    state.swimSpeedCache = Math.max(0, Number(swimSpeed) || 0);
    state.swimSprintCache = Boolean(isSprinting);
  }

  // Use the padded surface as the origin. All rigs share the same world-space
  // contact point, including short avatars and the local first-person model.
  function furniturePose(m) {
    const recline = m.rest === REST_RECLINE;
    const bed = m.rest === REST_BED || recline;
    const high = m.rest === REST_STOOL;
    const table = m.rest === REST_TABLE;
    const reach = table ? m.reach || 0 : 0;
    const breath = Math.sin(state.breathe);
    hips.position.set(0, soleY + (bed ? 0.128 : 0.098) / modelScale, 0);
    hips.rotation.set(bed ? -Math.PI / 2 : 0, 0, 0);
    spine.rotation.set(recline ? 0.52 : bed ? 0.013 : table ? 0.13 + 0.13 * reach : -0.072, 0, 0);
    chest.rotation.set(0.018 + 0.008 * breath, 0, 0);
    neck.rotation.set(
      bed ? 0.17 : table ? 0.16 + 0.09 * reach : 0.047,
      (bed ? -0.16 : 0) + Math.sin(state.breathe * 0.44) * 0.065,
      0
    );
    for (const [leg, side] of LEG_PAIRS) {
      leg.hip.rotation.set(bed ? -0.052 : high ? -1.385 : -1.57, 0, side * (bed ? 0.055 : 0.095));
      leg.knee.rotation.set(bed ? 0.091 : high ? 1.72 : 1.51, 0, 0);
      leg.ankle.rotation.set(bed ? 0.15 : high ? -0.12 : 0.06, side * 0.08, 0);
    }
    for (const [arm, side] of ARM_PAIRS) {
      const hand = arm === armR ? reach : 0;
      arm.shoulder.rotation.set(
        bed ? -0.078 : table ? -0.55 - 0.58 * hand : -0.32,
        bed ? 0 : -side * 0.117,
        side * (bed ? 0.145 : 0.075)
      );
      arm.elbow.rotation.set(bed ? -0.14 : table ? -0.96 + 0.38 * hand : -0.81, 0, 0);
      arm.hand.rotation.set(0.075, 0, 0);
    }
    blobShadow.visible = false;
  }

  function animate(dt, m = {}) {
    const nextInVeh = Boolean(m.carDriver || m.carPassenger || m.pillion || m.ride || m.watercraftPose);
    if (nextInVeh !== inVehicleFlag) {
      inVehicleFlag = nextInVeh;
      syncCosmeticVisibility();
    }
    if (m.carDriver) {
      state.swimBlend = 0;
      blobShadow.visible = state.lod !== 0;
      carDriverPose(dt, m);
      return;
    }
    if (m.carPassenger) {
      state.swimBlend = 0;
      blobShadow.visible = state.lod !== 0;
      carPassengerPose(dt, m);
      return;
    }
    if (m.pillion) {
      state.swimBlend = 0;
      blobShadow.visible = state.lod !== 0;
      pillionPose(dt, m);
      return;
    }
    if (m.ride) {
      state.swimBlend = 0;
      blobShadow.visible = state.lod !== 0;
      ridePose(dt, m);
      return;
    }
    if (m.watercraftPose) {
      state.swimBlend = 0;
      blobShadow.visible = state.lod !== 0;
      watercraftPose(dt, m);
      return;
    }
    if (m.parkour && m.parkour.state && applyParkourPose(m.parkour, dt, m)) {
      state.swimBlend = 0;
      blobShadow.visible = state.lod !== 0;
      return;
    }

    // 巴厘无边泳池 3D 游泳状态（支持 motion.swim / motion.swimming / setSwimming，~0.15s 丝滑混合入水与上岸！）
    const wantSwim = m.swim !== undefined ? Boolean(m.swim) : m.swimming !== undefined ? Boolean(m.swimming) : state.swimActive;
    const swimRate = Math.min(1, dt / 0.15);
    state.swimBlend = wantSwim
      ? Math.min(1, state.swimBlend + swimRate)
      : Math.max(0, state.swimBlend - swimRate);
    // 主角和交车人脚下复用现有软影，补上日影偏移和无阴影画质下的空隙。
    blobShadow.visible = (state.lod !== 0 || m.contactShadow === true) && state.swimBlend <= 0.3;

    if (state.swimBlend > 0.001) {
      const swSpeed = Number.isFinite(m.swimSpeed) ? m.swimSpeed : Number.isFinite(m.speed) ? m.speed : state.swimSpeedCache;
      const swSprint = m.swimSprint !== undefined ? Boolean(m.swimSprint) : m.sprint !== undefined ? Boolean(m.sprint) : state.swimSprintCache;
      computeSwimTargets(dt, swSpeed, swSprint, m.turnRate || 0);
      if (state.swimBlend >= 0.999) {
        applySwimTargets(1.0, dt, m, swSprint);
        if (drinkSipTimer > 0) drinkSipTimer = Math.max(0, drinkSipTimer - dt);
        if (drinkToastTimer > 0) drinkToastTimer = Math.max(0, drinkToastTimer - dt);
        if (heldDrinkCtrl) {
          heldDrinkCtrl.update?.(dt, state.breathe);
          applySwimHeldDrinkPose(1.0, dt);
        }
        updateBanterBubble(dt);
        return;
      }
      // 混合过渡阶段先算正常站走姿态，末尾按 swimBlend 平滑插值
      m = { ...m, _blendSwimSprint: swSprint };
    } else {
      state.swimMoveS = 0;
      state.swimSprintS = 0;
    }
    const speed = Math.max(0, m.speed || 0);
    for (let i = 0; i < ALL_JOINTS.length; i++) ALL_JOINTS[i].rotation.set(0, 0, 0);
    state.speedS += (speed - state.speedS) * Math.min(1, dt * 8);
    const s = state.speedS;
    const run = THREE.MathUtils.smoothstep(s, 2.6, 4.2);
    const sprint = THREE.MathUtils.smoothstep(s, 5.6, 7.2);
    const move = THREE.MathUtils.smoothstep(s, 0.15, 0.9);
    // 低速步行区（s < 2.6）按真实移速平滑缩放步频与摆腿幅度，消除慢走太空步/高频滑步，同时完全保留奔跑/冲刺手感
    const walkRatio = THREE.MathUtils.clamp(s / 2.25, 0.35, 1.15);
    const walkStride = 1.65 * walkRatio;
    const stride = THREE.MathUtils.lerp(walkStride, 2.55, run) + sprint * 0.35;
    state.phase += dt * stride * Math.PI * 2 * Math.max(move, 0.0001);
    const ph = state.phase;
    state.breathe += dt * 1.6;
    const airT = m.grounded ? 0 : 1;
    state.air += (airT - state.air) * Math.min(1, dt * 10);
    if (m.landed) state.land = 1;
    state.land = Math.max(0, state.land - dt * 4);
    state.turn += ((m.turnRate || 0) - state.turn) * Math.min(1, dt * 6);

    const sw = Math.sin(ph);
    const walkAmpScale = THREE.MathUtils.lerp(THREE.MathUtils.clamp(0.54 + walkRatio * 0.46, 0.65, 1.05), 1.0, run);
    const legAmp = THREE.MathUtils.lerp(0.42 * walkAmpScale, 0.85, run) * move;
    const armAmp = THREE.MathUtils.lerp(0.32 * walkAmpScale, 0.9, run) * move;

    applyLegPose(legL, ph, legAmp, run, move);
    applyLegPose(legR, ph + Math.PI, legAmp, run, move);

    applyArmPose(armL, ph, 1, armAmp, run, move);
    applyArmPose(armR, ph + Math.PI, -1, armAmp, run, move);

    const bob = Math.abs(sw) * THREE.MathUtils.lerp(0.025, 0.055, run) * move;
    hips.position.set(0, rig.HIP_Y - bob + (0.5 + 0.5 * Math.sin(state.breathe)) * 0.001 * (1 - move) - state.land * 0.08, 0);
    const lean = THREE.MathUtils.lerp(0.04, 0.2, run) * move + sprint * 0.08;
    state.lean += (lean - state.lean) * Math.min(1, dt * 6);
    spine.rotation.x = state.lean;
    hips.rotation.y = sw * 0.12 * move * (1 - run * 0.5);
    hips.rotation.z = sw * 0.05 * move * (1 - run) - state.turn * 0.04;
    chest.rotation.y = -sw * 0.18 * move;
    chest.rotation.z = -state.turn * 0.05;
    chest.scale.setScalar(1 + Math.sin(state.breathe) * 0.008 * (1 - move));
    neck.rotation.x = -state.lean * 0.7 + Math.abs(sw) * 0.03 * move;
    neck.rotation.y = -chest.rotation.y * 0.6 + (1 - move) * Math.sin(state.breathe * 0.37) * 0.15;

    if (state.air > 0.01) {
      const a = state.air;
      const rising = m.velY > 0 ? 1 : 0;
      legL.hip.rotation.x = THREE.MathUtils.lerp(legL.hip.rotation.x, -0.65, a);
      legL.knee.rotation.x = THREE.MathUtils.lerp(legL.knee.rotation.x, 1.1, a);
      legR.hip.rotation.x = THREE.MathUtils.lerp(legR.hip.rotation.x, -0.15 - rising * 0.2, a);
      legR.knee.rotation.x = THREE.MathUtils.lerp(legR.knee.rotation.x, 0.5, a);
      armL.shoulder.rotation.x = THREE.MathUtils.lerp(armL.shoulder.rotation.x, -0.6, a);
      armR.shoulder.rotation.x = THREE.MathUtils.lerp(armR.shoulder.rotation.x, 0.4, a);
      armL.shoulder.rotation.z = THREE.MathUtils.lerp(armL.shoulder.rotation.z, 0.55, a);
      armR.shoulder.rotation.z = THREE.MathUtils.lerp(armR.shoulder.rotation.z, -0.55, a);
    }
    if (state.land > 0.01) {
      const k = state.land;
      legL.knee.rotation.x += k * 0.6;
      legR.knee.rotation.x += k * 0.6;
      legL.hip.rotation.x -= k * 0.3;
      legR.hip.rotation.x -= k * 0.3;
    }
    const crw = m.crouch || 0;
    if (crw > 0.001) {
      for (let i = 0; i < LEG_PAIRS.length; i++) {
        const leg = LEG_PAIRS[i][0];
        leg.hip.rotation.x += -0.95 * crw;
        leg.knee.rotation.x += 1.45 * crw;
        leg.ankle.rotation.x += -0.5 * crw;
      }
      spine.rotation.x += 0.38 * crw;
      neck.rotation.x -= 0.3 * crw;
      hips.position.y -= 0.246 * crw;
      armL.elbow.rotation.x -= 0.5 * crw;
      armR.elbow.rotation.x -= 0.5 * crw;
    }
    if (m.emote) {
      applyEmote(m.emote, dt);
    } else {
      hideAllProps();
      setExpression(m.face || 'neutral', dt);
      setBubble(null, dt);
    }

    // 萝卜洲 Club 2.0 姿态叠层：醉酒律动 + DJ 打碟搓盘 + 电音节拍放飞热舞 + 火焰一口闷/干杯 + 3D 头顶碎碎念气泡
    if (tipsyLevel >= 25 && state.swimBlend < 0.25 && !djModeActive) {
      const swayK = THREE.MathUtils.clamp((tipsyLevel - 20) / 80, 0, 1);
      const tSw = state.breathe * 1.25;
      hips.rotation.z += Math.sin(tSw) * 0.065 * swayK;
      spine.rotation.z += Math.sin(tSw + 0.6) * 0.082 * swayK;
      spine.rotation.x += Math.cos(tSw * 0.7) * 0.036 * swayK;
      neck.rotation.z += Math.cos(tSw + 0.4) * 0.072 * swayK;
    }

    if (djScratchTimer > 0) djScratchTimer = Math.max(0, djScratchTimer - dt);
    if (djFistPumpTimer > 0) djFistPumpTimer = Math.max(0, djFistPumpTimer - dt);

    if (djModeActive && state.swimBlend < 0.25) {
      djHeadphonesCtrl?.update?.(dt, state.breathe);
      const beatT = clubBeatPhase > 0 ? clubBeatPhase * Math.PI * 2 : state.breathe * 2.6;
      const bounce = clubKickPulse * 0.06 + Math.abs(Math.sin(beatT)) * 0.032;
      const baseScratch = Math.sin(beatT * 2.0) * 0.24;
      hips.position.y = rig.HIP_Y - bounce;
      spine.rotation.x = 0.14 + bounce * 0.6;
      chest.rotation.y = Math.sin(beatT * 0.5) * 0.14;
      neck.rotation.x = -0.06 + Math.sin(beatT) * 0.16 + clubKickPulse * 0.14;
      if (djFistPumpTimer > 0) {
        // 炸场 DROP / Hands Up：双臂高举过头顶随重拍狂甩带动全场高潮！
        const pump = Math.sin(beatT * 2.0) * 0.36;
        hips.position.y = rig.HIP_Y - bounce * 0.4 + Math.max(0, Math.sin(beatT)) * 0.07;
        spine.rotation.x = -0.04;
        armL.shoulder.rotation.set(-2.55 + pump, 0.18, 0.42);
        armL.elbow.rotation.set(-0.28 + Math.abs(pump) * 0.4, 0, 0);
        armR.shoulder.rotation.set(-2.55 - pump, -0.18, -0.42);
        armR.elbow.rotation.set(-0.28 + Math.abs(pump) * 0.4, 0, 0);
        armR.hand.rotation.set(0, 0, 0);
        setExpression('laugh', dt);
      } else if (djScratchTimer > 0) {
        // 真实搓碟动作：对应 Deck A/B 手掌高速前后推拉转盘，另一只手按耳机监听！
        const whip = Math.sin((0.42 - djScratchTimer) * 34) * 0.48 * Math.sign(djScratchVel || 1);
        const onLeft = djScratchDeck === 'A';
        const scratchArm = onLeft ? armL : armR;
        const cueArm = onLeft ? armR : armL;
        const sSign = onLeft ? 1 : -1;
        chest.rotation.y = sSign * 0.22 + whip * 0.14;
        scratchArm.shoulder.rotation.set(-1.05 + whip * 0.55, sSign * 0.14, sSign * 0.24);
        scratchArm.elbow.rotation.set(-0.72 - whip * 0.48, 0, 0);
        scratchArm.hand.rotation.set(0.32, whip * 0.45, 0);
        cueArm.shoulder.rotation.set(-1.40, -sSign * 0.36, -sSign * 0.42);
        cueArm.elbow.rotation.set(-1.52, 0, 0);
        setExpression('laugh', dt);
      } else {
        // 常规混音：左手扶耳机听拍 / 强拍举臂，右手搓黑胶唱盘！
        if (clubKickPulse > 0.68) {
          armL.shoulder.rotation.set(-2.35 + Math.sin(beatT) * 0.25, 0.15, 0.48);
          armL.elbow.rotation.set(-0.35, 0, 0);
        } else {
          armL.shoulder.rotation.set(-1.38, -0.35, 0.42);
          armL.elbow.rotation.set(-1.52, 0, 0);
        }
        armR.shoulder.rotation.set(-0.92 + baseScratch * 0.35, -0.12 + baseScratch * 0.4, -0.22);
        armR.elbow.rotation.set(-0.78 - baseScratch * 0.3, 0, 0);
        armR.hand.rotation.set(0.28, baseScratch * 0.35, 0);
        setExpression(clubKickPulse > 0.5 ? 'laugh' : 'happy', dt);
      }
    } else if (clubDanceActive && !m.emote && move < 0.35 && state.swimBlend < 0.25) {
      const beatT = clubBeatPhase > 0 ? clubBeatPhase * Math.PI * 2 : state.breathe * 2.8;
      const groove = Math.sin(beatT);
      const halfGroove = Math.sin(beatT * 0.5);
      const hop = Math.pow(Math.max(0, clubKickPulse), 1.4) * 0.095;
      const dip = (1 - Math.abs(groove)) * 0.085;
      hips.position.y = rig.HIP_Y - dip + hop;
      hips.rotation.y = halfGroove * 0.26;
      hips.rotation.z = halfGroove * 0.12;
      spine.rotation.x = 0.08 + dip * 0.45;
      spine.rotation.z = -halfGroove * 0.14;
      chest.rotation.y = -halfGroove * 0.22;
      neck.rotation.x = -0.08 + groove * 0.15;
      neck.rotation.y = halfGroove * 0.16;
      legL.hip.rotation.set(-0.28 - dip * 1.4, 0, 0.14);
      legL.knee.rotation.set(0.45 + dip * 2.2, 0, 0);
      legR.hip.rotation.set(-0.28 - dip * 1.4, 0, -0.14);
      legR.knee.rotation.set(0.45 + dip * 2.2, 0, 0);
      // 双臂随电音节拍高举挥舞；若右手端酒则左臂狂挥、右臂高举酒杯稳持！
      armL.shoulder.rotation.set(-2.22 + groove * 0.38 - clubKickPulse * 0.24, 0.18, 0.48 + halfGroove * 0.22);
      armL.elbow.rotation.set(-0.46 - Math.max(0, groove) * 0.32, 0, 0);
      if (!heldDrinkCtrl) {
        armR.shoulder.rotation.set(-2.22 - groove * 0.38 - clubKickPulse * 0.24, -0.18, -0.48 + halfGroove * 0.22);
        armR.elbow.rotation.set(-0.46 - Math.max(0, -groove) * 0.32, 0, 0);
      }
      setExpression(clubKickPulse > 0.45 ? 'laugh' : 'happy', dt);
    }

    if (m.rest) furniturePose(m);
    if (drinkSipTimer > 0) drinkSipTimer = Math.max(0, drinkSipTimer - dt);
    if (drinkToastTimer > 0) drinkToastTimer = Math.max(0, drinkToastTimer - dt);

    if (heldDrinkCtrl && !djModeActive && m.rest !== REST_BED && m.rest !== REST_RECLINE) {
      heldDrinkCtrl.update?.(dt, state.breathe);
      if (!m.emote && state.swimBlend < 0.35) {
        if (drinkToastTimer > 0) {
          const p = 1 - drinkToastTimer / 1.65;
          const bell = Math.sin(Math.min(1, p / 0.22) * Math.PI * 0.5) *
            (p > 0.74 ? Math.cos(((p - 0.74) / 0.26) * Math.PI * 0.5) : 1);
          const shX = THREE.MathUtils.lerp(-0.52, -1.86, bell);
          const elX = THREE.MathUtils.lerp(-0.82, -0.28, bell);
          armR.shoulder.rotation.set(shX, 0.14 * bell, THREE.MathUtils.lerp(-0.08, -0.24, bell));
          armR.elbow.rotation.set(elX, 0, 0);
          armR.hand.rotation.set(0, 0, 0);
          chest.rotation.x -= 0.07 * bell;
          alignHeldDrinkUpright(0);
          setExpression('laugh', dt);
        } else if (drinkSipTimer > 0) {
          const p = 1 - drinkSipTimer / Math.max(0.2, drinkSipDur);
          const bell = Math.sin(Math.min(1, p / 0.24) * Math.PI * 0.5) *
            (p > 0.70 ? Math.cos(((p - 0.70) / 0.30) * Math.PI * 0.5) : 1);
          if (drinkSlamMode) {
            // 火焰一口闷仰头豪饮！仰脖猛灌 + 畅快大笑！
            const shX = THREE.MathUtils.lerp(-0.52, -1.36, bell);
            const elX = THREE.MathUtils.lerp(-0.82, -1.52, bell);
            armR.shoulder.rotation.set(shX, 0.32 * bell, THREE.MathUtils.lerp(-0.08, 0.14, bell));
            armR.elbow.rotation.set(elX, 0, 0);
            armR.hand.rotation.set(0, 0, 0);
            chest.rotation.x -= 0.18 * bell;
            neck.rotation.x -= 0.52 * bell;
            alignHeldDrinkUpright(-1.18 * bell);
            setExpression('laugh', dt);
          } else {
            const shX = THREE.MathUtils.lerp(-0.52, -1.18, bell);
            const elX = THREE.MathUtils.lerp(-0.82, -1.44, bell);
            armR.shoulder.rotation.set(shX, 0.28 * bell, THREE.MathUtils.lerp(-0.08, 0.12, bell));
            armR.elbow.rotation.set(elX, 0, 0);
            armR.hand.rotation.set(0, 0, 0);
            alignHeldDrinkUpright(-0.55 * bell);
            neck.rotation.x -= 0.16 * bell;
            setExpression('happy', dt);
          }
        } else if (clubDanceActive && move < 0.35) {
          // 端着酒热舞：右臂高举稳托酒杯跟节拍晃动，酒液水平绝不泼洒！
          const beatT = clubBeatPhase > 0 ? clubBeatPhase * Math.PI * 2 : state.breathe * 2.8;
          armR.shoulder.rotation.set(-1.45 + Math.sin(beatT) * 0.14, 0.08, -0.26);
          armR.elbow.rotation.set(-0.62, 0, 0);
          armR.hand.rotation.set(0, 0, 0);
          alignHeldDrinkUpright(0);
        } else {
          // 优雅稳持鸡尾酒：杯身严格竖直保持液面水平，步行/落座均自动消除躯干倾角
          const walkSway = sw * 0.06 * move;
          armR.shoulder.rotation.set(-0.52 + walkSway, 0.05, -0.08);
          armR.elbow.rotation.set(-0.82 - walkSway * 0.5, 0, 0);
          armR.hand.rotation.set(0, 0, 0);
          alignHeldDrinkUpright(0);
        }
      }
    }
    if (state.swimBlend > 0.001) {
      applySwimTargets(state.swimBlend, dt, m, Boolean(m._blendSwimSprint));
      if (heldDrinkCtrl) {
        applySwimHeldDrinkPose(state.swimBlend, dt);
      }
    }
    updateBanterBubble(dt);
  }

  // ---------- 第一人称显隐控制（零额外 Draw Call） ----------
  const setHeadVisible = (v) => {
    state.headVisible = Boolean(v);
    headVis.scale.setScalar(state.headVisible ? 1 : 0.0001);
    faceMesh.visible = !hasFullHelmet && state.headVisible && state.lod === 0;
  };
  const setTorsoVisible = (v) => {
    torsoVisibleFlag = Boolean(v);
    const sc = torsoVisibleFlag ? 1 : 0.0001;
    spineVis.scale.setScalar(sc);
    chestVis.scale.setScalar(sc);
    syncCosmeticVisibility();
  };
  const setUpperArmsVisible = (v) => {
    const sc = v ? 1 : 0.0001;
    armL.upperVis.scale.setScalar(sc);
    armR.upperVis.scale.setScalar(sc);
  };
  const setArmsVisible = (v) => {
    state.armsVisible = Boolean(v);
    const sc = state.armsVisible ? 1 : 0.0001;
    armL.shoulder.scale.setScalar(sc);
    armR.shoulder.scale.setScalar(sc);
    syncCosmeticVisibility();
  };

  // ---------- 三级 LOD 切换（LOD0 单体主轮廓 1 阴影 / LOD1 关阴影切 BlobShadow） ----------
  function setLod(level) {
    const lv = level >= 1 ? 1 : 0;
    state.lod = lv;
    const isLod0 = lv === 0;
    bodyMesh.castShadow = isLod0;
    if (isLod0) {
      const targetFaceGeo = proto.getFaceGeo(state.faceGeoKey);
      if (faceMesh.geometry !== targetFaceGeo) faceMesh.geometry = targetFaceGeo;
    }
    faceMesh.visible = !hasFullHelmet && isLod0 && state.headVisible;
    blobShadow.visible = !isLod0 && state.swimBlend <= 0.3;
    if (!isLod0) {
      if (bubble) bubble.visible = false;
      hideAllProps();
    }
    syncCosmeticVisibility();
    return lv;
  }

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (heldDrinkCtrl) {
      heldDrinkCtrl.group?.removeFromParent();
      heldDrinkCtrl.dispose?.();
      heldDrinkCtrl = null;
    }
    if (djHeadphonesCtrl) {
      djHeadphonesCtrl.group?.removeFromParent();
      djHeadphonesCtrl.dispose?.();
      djHeadphonesCtrl = null;
    }
    if (banterSprite) {
      banterSprite.removeFromParent();
      banterSprite = null;
    }
    if (banterTex) {
      banterTex.dispose();
      banterTex = null;
    }
    if (banterMat) {
      banterMat.dispose();
      banterMat = null;
    }
    safeDisposeInstance(root);
    bodySkeleton.dispose?.();
    releaseAvatarPrototype(protoKey);
  }

  if (Number.isFinite(opts.lod) && opts.lod > 0) setLod(opts.lod);

  const eyePoint = new THREE.Vector3(0, L.gender === 'female' ? 0.132 : 0.135, 0.11);
  root.userData.standingEyeHeight = (layout.head[1] + eyePoint.y - soleY) * modelScale;
  root.userData.getEyePosition = (out) => head.localToWorld(out.copy(eyePoint));
  root.userData.getPalmWorldPosition = getPalmWorldPosition;
  root.userData.solveArmGrips = solveArmGrips;
  root.userData.animate = animate;
  root.userData.setSwimming = setSwimming;
  root.userData.setHeadVisible = setHeadVisible;
  root.userData.setTorsoVisible = setTorsoVisible;
  root.userData.setUpperArmsVisible = setUpperArmsVisible;
  root.userData.setArmsVisible = setArmsVisible;
  root.userData.setExpression = (name) => setExpression(name, 0);
  root.userData.setLod = setLod;
  root.userData.setCosmetics = applyCosmeticAttachments;
  root.userData.setHeldDrink = setHeldDrink;
  root.userData.triggerDrinkSip = triggerDrinkSip;
  root.userData.triggerDrinkToast = triggerDrinkToast;
  root.userData.setDjMode = setDjMode;
  root.userData.triggerDjScratch = triggerDjScratch;
  root.userData.triggerDjFistPump = triggerDjFistPump;
  root.userData.setClubDance = setClubDance;
  root.userData.setDrunkBanter = setDrunkBanter;
  root.userData.setBartenderApron = setBartenderApron;
  root.userData.setTipsyLevel = setTipsyLevel;
  root.userData.getHeldDrinkId = () => heldDrinkId;
  root.userData.dispose = dispose;
  root.userData.blobShadow = blobShadow;
  root.userData.rig = rig;
  root.userData.look = L;

  root.setLod = setLod;
  root.setCosmetics = applyCosmeticAttachments;
  root.setHeldDrink = setHeldDrink;
  root.triggerDrinkSip = triggerDrinkSip;
  root.triggerDrinkToast = triggerDrinkToast;
  root.setDjMode = setDjMode;
  root.triggerDjScratch = triggerDjScratch;
  root.triggerDjFistPump = triggerDjFistPump;
  root.setClubDance = setClubDance;
  root.setDrunkBanter = setDrunkBanter;
  root.setBartenderApron = setBartenderApron;
  root.setTipsyLevel = setTipsyLevel;
  root.dispose = dispose;
  root.blobShadow = blobShadow;
  return root;
}
