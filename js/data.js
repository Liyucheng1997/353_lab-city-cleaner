// ============ 车辆 ============
export const VEHICLES = {
  mower: {
    name: '驾乘式割草机', short: '割草机', icon: '🌿', price: 0, level: 1, upBase: 120,
    desc: '灵巧的驾乘式割草机，适合公园与社区草坪的日常养护。',
    base: { maxSpeed: 6.5, accel: 5.5, maxSteer: 0.62, tool: 1.3, capacity: 0 },
    toolName: '割幅', toolUnit: 'm', capName: null,
  },
  sweeper: {
    name: '道路清扫车', short: '扫路车', icon: '🧹', price: 600, level: 2, upBase: 260,
    desc: '双侧盘刷 + 中置吸嘴，可清扫落叶、纸屑、饮料罐等路面垃圾。',
    base: { maxSpeed: 11, accel: 4.2, maxSteer: 0.6, tool: 3.0, capacity: 110 },
    toolName: '清扫宽度', toolUnit: 'm', capName: '料斗容量', capUnit: '件',
  },
  water: {
    name: '洒水降尘车', short: '洒水车', icon: '💧', price: 1200, level: 3, upBase: 380,
    desc: '10 吨水罐，尾部扇形喷淋 + 侧喷，为道路降尘降温。',
    base: { maxSpeed: 12, accel: 3.6, maxSteer: 0.6, tool: 7.5, capacity: 100 },
    toolName: '喷洒宽度', toolUnit: 'm', capName: '水罐容量', capUnit: '吨×10',
  },
  garbage: {
    name: '侧装式垃圾收运车', short: '垃圾车', icon: '🚛', price: 2000, level: 4, upBase: 520,
    desc: '自动侧装机械臂，一人即可完成垃圾桶的抓取、倾倒与复位。',
    base: { maxSpeed: 12, accel: 3.4, maxSteer: 0.6, tool: 1.0, capacity: 6 },
    toolName: '机械臂速度', toolUnit: 'x', capName: '车厢容量', capUnit: '桶',
  },
  jetter: {
    name: '高压管道疏通车', short: '疏通车', icon: '🚿', price: 3200, level: 6, upBase: 700,
    desc: '高压射流 + 大口径卷管器，专治堵塞的下水道与路面积水。',
    base: { maxSpeed: 12, accel: 3.4, maxSteer: 0.6, tool: 1.0, capacity: 18 },
    toolName: '射流水压', toolUnit: 'x', capName: '水箱容量', capUnit: '次',
  },
};
export const VEHICLE_ORDER = ['mower', 'sweeper', 'water', 'garbage', 'jetter'];

export const UPGRADES = {
  engine: { name: '动力升级', icon: '⚙️', desc: '最高速度与加速 +12%' },
  tool: { name: '作业装置', icon: '🛠️', desc: '作业宽度 / 效率 +18%' },
  capacity: { name: '容量扩充', icon: '📦', desc: '容量 +30%' },
};
export const MAX_UP = 3;
export const upgradeCost = (vtype, kind, lvl) => Math.round(VEHICLES[vtype].upBase * [1, 2.2, 4][lvl] * (kind === 'engine' ? 1 : kind === 'tool' ? 1.15 : 0.9));

export function vehicleStats(vtype, up = {}) {
  const b = VEHICLES[vtype].base;
  const e = up.engine || 0, t = up.tool || 0, c = up.capacity || 0;
  return {
    maxSpeed: b.maxSpeed * (1 + 0.12 * e),
    accel: b.accel * (1 + 0.12 * e),
    maxSteer: b.maxSteer,
    tool: b.tool * (1 + 0.18 * t),
    capacity: Math.round(b.capacity * (1 + 0.3 * c)),
  };
}

// ============ 等级 ============
export const LEVEL_XP = [0, 90, 250, 470, 770, 1150, 1600, 2150, 2800, 3600];
export const MAX_LEVEL = LEVEL_XP.length;
export function levelFromXp(xp) {
  let l = 1;
  for (let i = 1; i < LEVEL_XP.length; i++) if (xp >= LEVEL_XP[i]) l = i + 1;
  return l;
}
export const LEVEL_TITLES = ['见习清洁员', '清洁员', '高级清洁员', '道路养护员', '环卫技师', '高级技师', '班组长', '环卫队长', '片区主管', '城市守护者'];

// ============ 任务 ============
export const MISSION_TYPES = {
  mow: { name: '草坪修剪', icon: '🌿', color: '#3ecf6e', vehicle: 'mower' },
  sweep: { name: '道路清扫', icon: '🧹', color: '#ff9a3c', vehicle: 'sweeper' },
  water: { name: '洒水降尘', icon: '💧', color: '#3aa8ff', vehicle: 'water' },
  garbage: { name: '垃圾收运', icon: '🚛', color: '#2ecc71', vehicle: 'garbage' },
  sewer: { name: '管道疏通', icon: '🚿', color: '#5b8cff', vehicle: 'jetter' },
};

const DEPOT_SPAWN = { depot: true };

export const MISSIONS = [
  {
    id: 'M1', env: 'morning', type: 'mow', name: '社区小草坪', diff: 1, level: 1, reward: 150, xp: 60, par: 110,
    desc: '社区公园的草长高了，居民希望周末前修剪整齐。驶入草地，把高草全部割掉即可。',
    spawn: { x: -1.5, z: -87, heading: Math.PI },
    cfg: { area: [-12, -122, 8, -104] },
  },
  {
    id: 'S1', env: 'dawn', type: 'sweep', name: '主干道清扫', diff: 1, level: 2, reward: 260, xp: 90, par: 100,
    desc: '昨夜大风，主干道上落满了树叶与杂物。驾驶扫路车沿路清扫干净。',
    spawn: { x: -82, z: -25, heading: Math.PI / 2 },
    cfg: { segs: [['h', 2, 1], ['h', 2, 2]], density: 46 },
  },
  {
    id: 'M2', env: 'noon', type: 'mow', name: '街心公园养护', diff: 2, level: 2, reward: 320, xp: 120, par: 200,
    desc: '街心公园面积更大，园内有花坛与树木。注意避开花坛，压坏鲜花会被扣款！',
    spawn: { x: -31, z: -58, heading: -Math.PI / 2 },
    cfg: { area: [-72, -72, -40, -40] },
  },
  {
    id: 'W1', env: 'morning', type: 'water', name: '降尘洒水', diff: 1, level: 3, reward: 380, xp: 130, par: 120,
    desc: '施工车辆带来了扬尘。按 F 开启喷淋，把三段道路全部洒湿。水不够时可到取水点补水。',
    spawn: { x: -88, z: 87, heading: Math.PI / 2 },
    cfg: { segs: [['h', 4, 1], ['h', 4, 2], ['h', 4, 3]] },
  },
  {
    id: 'S2', env: 'dusk', type: 'sweep', name: '商业街清扫', diff: 2, level: 3, reward: 480, xp: 160, par: 200,
    desc: '商业街人流量大，垃圾很多。料斗装满后需要回环卫中心或回收中心卸料。',
    spawn: { x: 25, z: -137, heading: 0 },
    cfg: { segs: [['v', 3, 0], ['v', 3, 1], ['v', 3, 2], ['v', 3, 3]], density: 56 },
  },
  {
    id: 'G1', env: 'morning', type: 'garbage', name: '社区垃圾收运', diff: 1, level: 4, reward: 550, xp: 180, par: 240,
    desc: '从环卫中心出发，收运附近 5 个满溢的垃圾桶，最后运到再生资源回收中心卸货。垃圾桶需位于车辆右侧。',
    spawn: DEPOT_SPAWN,
    cfg: { bins: [['h', 4, 1, 0.25, -1], ['h', 4, 1, 0.75, 1], ['v', 1, 3, 0.75, 1], ['h', 3, 0, 0.25, 1], ['v', 2, 4, 0.25, -1]] },
  },
  {
    id: 'W2', env: 'noon', type: 'water', name: '夏日道路洒水', diff: 2, level: 4, reward: 620, xp: 210, par: 230,
    desc: '高温天气，需要为一整条南北大道洒水降温。路线较长，记得中途补水。',
    spawn: { x: -31, z: -137, heading: 0 },
    cfg: { segs: [['v', 2, 0], ['v', 2, 1], ['v', 2, 2], ['v', 2, 3], ['v', 2, 4], ['h', 3, 2]] },
  },
  {
    id: 'M3', env: 'golden', type: 'mow', name: '中央公园大修剪', diff: 3, level: 5, reward: 750, xp: 260, par: 260, limit: 360,
    desc: '中央公园要迎接市民文化节！限时内修剪全部草坪，避开花坛、树木与喷泉。',
    spawn: { x: 6, z: 25, heading: Math.PI },
    cfg: { area: [-18.5, -18.5, 18.5, 18.5] },
  },
  {
    id: 'G2', env: 'overcast', type: 'garbage', name: '跨区垃圾收运', diff: 2, level: 5, reward: 900, xp: 280, par: 380,
    desc: '9 个垃圾桶分布在城市中部。车厢容量有限，可能需要往返回收中心卸货。',
    spawn: DEPOT_SPAWN,
    cfg: { bins: [['h', 2, 0, 0.75, 1], ['v', 1, 2, 0.25, 1], ['v', 1, 1, 0.75, -1], ['h', 1, 2, 0.25, -1], ['h', 1, 3, 0.75, 1], ['v', 3, 2, 0.25, -1], ['v', 3, 3, 0.75, 1], ['h', 3, 2, 0.75, -1], ['v', 2, 4, 0.75, 1]] },
  },
  {
    id: 'D1', env: 'overcast', type: 'sewer', name: '暴雨后疏通', diff: 1, level: 6, reward: 700, xp: 250, par: 150,
    desc: '一场暴雨后，路口下水道堵塞形成积水。驾驶疏通车到达现场，用高压射流疏通管道。',
    spawn: DEPOT_SPAWN,
    cfg: { holes: [['h', 3, 1, 0.5, 3]], hp: 5, speed: 0.75, zone: 0.24 },
  },
  {
    id: 'S3', env: 'dawn', type: 'sweep', name: '节后大扫除', diff: 3, level: 6, reward: 1000, xp: 320, par: 330, limit: 480,
    desc: '节日庆典结束，七段主路一片狼藉。限时完成全部清扫，让城市恢复整洁！',
    spawn: { x: -137, z: -81, heading: Math.PI / 2 },
    cfg: { segs: [['h', 1, 0], ['h', 1, 1], ['h', 1, 2], ['h', 1, 3], ['v', 4, 1], ['v', 4, 2], ['v', 4, 3]], density: 60 },
  },
  {
    id: 'W3', env: 'noon', type: 'water', name: '全城降温行动', diff: 3, level: 7, reward: 1300, xp: 380, par: 330, limit: 480,
    desc: '高温红色预警！限时为城市北环与东环共 10 段道路洒水降温。',
    spawn: { x: -137, z: -137, heading: Math.PI / 2 },
    cfg: { segs: [['h', 0, 0], ['h', 0, 1], ['h', 0, 2], ['h', 0, 3], ['h', 0, 4], ['v', 5, 0], ['v', 5, 1], ['v', 5, 2], ['v', 5, 3], ['v', 5, 4]] },
  },
  {
    id: 'D2', env: 'rain', type: 'sewer', name: '积水抢险', diff: 2, level: 7, reward: 1200, xp: 380, par: 300, limit: 480,
    desc: '三处下水道同时告急！限时内全部疏通，水箱用完记得补水。',
    spawn: DEPOT_SPAWN,
    cfg: { holes: [['v', 1, 1, 0.5, -3], ['h', 2, 3, 0.4, 3], ['v', 4, 3, 0.6, 3]], hp: 6, speed: 1.05, zone: 0.18 },
  },
  {
    id: 'G3', env: 'night', type: 'garbage', name: '全城垃圾大收运', diff: 3, level: 8, reward: 1800, xp: 450, par: 560, limit: 780,
    desc: '16 个垃圾桶遍布全城，限时完成收运并全部运抵回收中心。规划好路线！',
    spawn: DEPOT_SPAWN,
    cfg: { bins: [['h', 4, 2, 0.25, 1], ['h', 4, 3, 0.75, -1], ['v', 4, 3, 0.25, -1], ['v', 4, 2, 0.75, 1], ['h', 2, 3, 0.25, 1], ['h', 2, 4, 0.75, -1], ['v', 5, 1, 0.25, -1], ['v', 5, 3, 0.75, -1], ['h', 0, 3, 0.25, 1], ['h', 1, 4, 0.75, 1], ['v', 3, 0, 0.75, 1], ['h', 1, 1, 0.25, 1], ['v', 2, 1, 0.25, -1], ['h', 3, 1, 0.75, -1], ['v', 1, 2, 0.75, -1], ['h', 5, 2, 0.25, -1]] },
  },
  {
    id: 'D3', env: 'rainnight', type: 'sewer', name: '城市内涝大作战', diff: 3, level: 9, reward: 2400, xp: 600, par: 480, limit: 720,
    desc: '特大暴雨导致城市多处内涝，五处严重堵塞的下水道等待疏通。这是对一名老练环卫人的终极考验！',
    spawn: DEPOT_SPAWN,
    cfg: { holes: [['h', 1, 0, 0.5, -3], ['v', 2, 1, 0.5, 3], ['h', 3, 3, 0.5, -3], ['v', 4, 0, 0.4, 3], ['h', 4, 2, 0.6, -3]], hp: 8, speed: 1.35, zone: 0.14 },
  },
];

export const DIFF_NAMES = ['', '简单', '普通', '困难'];

// 星级：3★ ≤ 标准时间，2★ ≤ 1.5 倍，否则 1★
export function starsFor(m, time) {
  if (time <= m.par) return 3;
  if (time <= m.par * 1.5) return 2;
  return 1;
}
export const STAR_MULT = [0, 0.8, 1, 1.3];

// ============ 存档 ============
const KEY = 'cityCleaner_save_v1';
export function defaultSave() {
  return {
    money: 200, xp: 0,
    owned: { mower: true },
    upgrades: { mower: {}, sweeper: {}, water: {}, garbage: {}, jetter: {} },
    missions: {},
    stats: { completed: 0, earned: 0, playTime: 0 },
  };
}
export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s.money === 'number') return Object.assign(defaultSave(), s);
  } catch (e) { /* 忽略 */ }
  return null;
}
export function writeSave(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* 忽略 */ }
}
export function clearSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ }
}
