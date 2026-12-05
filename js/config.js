// 星钻圣诞树 · 四大珠宝色盘、高密极细星沙与银河涟漪星海坐标生成器

export const TREE_BASE_Y = -5.4;
export const TREE_HEIGHT = 16.0;
export const TREE_BASE_R = 5.35;

export const THEMES = {
  silver: {
    name: '星海银钻',
    sceneBg: '#040b1c',
    bgTop: '#030816',
    bgMid: '#091834',
    bgBot: '#020610',
    accent: '#b0e2ff',
    titleGlow: 'rgba(150, 214, 255, 0.56)',
    // 饱和度调柔约 20%，保留清透冰银亮泽
    treeColors: ['#e8f6ff', '#b5e1ff', '#8dceff', '#74bdff', '#f2faff', '#9ed7ff', '#ffffff'],
    seaCrest: '#ebf7ff',
    seaMid: '#7bc0f7',
    seaDeep: '#224b8f',
    ribbonColor: '#e6f5ff',
    starTint: '#eef8ff',
    photoRim: '#b5e1ff',
  },
  champagne: {
    name: '香槟金钻',
    sceneBg: '#0b0906',
    bgTop: '#090704',
    bgMid: '#1c150c',
    bgBot: '#050402',
    accent: '#ffe394',
    titleGlow: 'rgba(255, 222, 128, 0.58)',
    // 饱和度调柔约 20%：高级轻奢淡香槟金钻，亮而不艳
    treeColors: ['#ffecb3', '#ffd97d', '#ffe59e', '#f2c86b', '#fff5d6', '#fad887', '#ffe8a8'],
    seaCrest: '#fff0bd',
    seaMid: '#e8bf68',
    seaDeep: '#664a1c',
    ribbonColor: '#ffefc2',
    starTint: '#ffe8a3',
    photoRim: '#ffe394',
  },
  rose: {
    name: '玫瑰粉钻',
    sceneBg: '#140811',
    bgTop: '#12070f',
    bgMid: '#260f21',
    bgBot: '#090308',
    accent: '#ffa3ce',
    titleGlow: 'rgba(255, 148, 202, 0.60)',
    // 饱和度调柔约 20%：柔嫩通透的樱花玫瑰粉钻，闪亮清雅
    treeColors: ['#ffa3cf', '#ff80ba', '#ffc2e0', '#ff91c5', '#ffe2f0', '#f78abf', '#ffb5d9'],
    seaCrest: '#ffcce5',
    seaMid: '#f282b8',
    seaDeep: '#6e244c',
    ribbonColor: '#ffc2e0',
    starTint: '#ffb5d9',
    photoRim: '#ffa3ce',
  },
  emerald: {
    name: '祖母绿夜',
    sceneBg: '#04110c',
    bgTop: '#030e0a',
    bgMid: '#08241a',
    bgBot: '#020705',
    accent: '#82f5c7',
    titleGlow: 'rgba(105, 240, 186, 0.58)',
    // 饱和度调柔约 20%：冰翠通透薄荷祖母绿钻
    treeColors: ['#7ef5c5', '#52e0a7', '#adffde', '#42d198', '#d6ffed', '#ffeba6', '#6eebba'],
    seaCrest: '#bdffe4',
    seaMid: '#4ed19c',
    seaDeep: '#15543c',
    ribbonColor: '#bdffe4',
    starTint: '#a3ffd9',
    photoRim: '#82f5c7',
  },
};

export const PHOTO_COUNT = 19;

export function getPhotoList() {
  const list = [];
  for (let i = 1; i <= PHOTO_COUNT; i++) {
    list.push({
      id: `photo-${i}`,
      index: i,
      title: `回忆 #${i}`,
      url: `./photos/(${i}).jpg`,
      fallbackUrl: `./photos/(${i}).png`,
    });
  }
  return list;
}

// 生成 32000 颗极细碎钻的 4 种目标形态 + 开场螺旋生长时间权重 births
// —— 树身装饰：用同一批粒子拼出各式五线谱符号 + 五线谱段（同色、同风格、跟树一起转）——
const _quad = (p0, p1, p2, n = 11) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([
      (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
      (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
};
const _arc = (cx, cy, rx, ry, a0, a1, n = 13) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * (i / n);
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
};

const HEAD_RX = 0.26, HEAD_RY = 0.185, HEAD_ROT = -0.30;
const headAt = (x, y, filled, scaleHead = 1) => ({
  t: 'e', c: [x, y], rx: HEAD_RX * scaleHead, ry: HEAD_RY * scaleHead, rot: HEAD_ROT,
  hollow: !filled, thick: 0.055, weight: filled ? 2.3 : 1.5,
});
const head = (filled) => headAt(0, 0, filled);
const stem = (top = 1.0) => ({ t: 'l', a: [0.20, 0.02], b: [0.18, top], w: 0.028, weight: 1.05 });
const dotMark = (x = 0.47, y = 0.10) => ({ t: 'e', c: [x, y], rx: 0.04, ry: 0.04, rot: 0, weight: 0.42 });
const flagCurve = (from, ctrl, to) => ({
  t: 'p', pts: _quad(from, ctrl, to), jw: 0.032, weight: 0.95,
});

// 每种符号 = 若干笔画（线 / 椭圆 / 折线），统一在"音符单位"坐标里画
const NOTE_GLYPHS = {
  // 全音符：空心大椭圆
  whole: () => [{ t: 'e', c: [0.08, 0.05], rx: 0.34, ry: 0.235, rot: -0.3, hollow: true, thick: 0.075, weight: 2.6 }],
  // 二分音符：空心符头 + 符干
  half: () => [head(false), stem()],
  // 四分音符：实心符头 + 符干
  quarter: () => [head(true), stem()],
  // 八分音符：一条小旗
  eighth: () => [head(true), stem(), flagCurve([0.19, 1.0], [0.62, 0.98], [0.42, 0.50])],
  // 十六分音符：两条小旗
  sixteenth: () => [head(true), stem(),
    flagCurve([0.19, 1.0], [0.62, 0.98], [0.42, 0.50]),
    flagCurve([0.19, 0.84], [0.55, 0.82], [0.38, 0.36])],
  // 附点二分音符
  dottedhalf: () => [head(false), stem(), dotMark()],
  // 附点四分音符
  dottedquarter: () => [head(true), stem(), dotMark()],
  // 二八节奏：两音符 + 横梁
  twobeam: () => [
    headAt(-0.34, -0.02, true), headAt(0.36, 0.02, true),
    { t: 'l', a: [-0.12, 0.0], b: [-0.14, 1.0], w: 0.026, weight: 1.0 },
    { t: 'l', a: [0.56, 0.04], b: [0.54, 1.02], w: 0.026, weight: 1.0 },
    { t: 'l', a: [-0.14, 1.0], b: [0.54, 1.02], w: 0.05, weight: 1.25 },
  ],
  // 四个十六：四音符 + 双横梁
  fourbeam: () => [
    headAt(-0.62, -0.02, true), headAt(-0.20, 0.02, true), headAt(0.22, -0.02, true), headAt(0.64, 0.02, true),
    { t: 'l', a: [-0.44, 0.0], b: [-0.46, 1.0], w: 0.022, weight: 0.85 },
    { t: 'l', a: [-0.02, 0.04], b: [-0.04, 1.02], w: 0.022, weight: 0.85 },
    { t: 'l', a: [0.40, 0.0], b: [0.38, 1.0], w: 0.022, weight: 0.85 },
    { t: 'l', a: [0.82, 0.04], b: [0.80, 1.02], w: 0.022, weight: 0.85 },
    { t: 'l', a: [-0.47, 1.0], b: [0.81, 1.02], w: 0.045, weight: 1.1 },
    { t: 'l', a: [-0.47, 0.86], b: [0.81, 0.88], w: 0.04, weight: 0.95 },
  ],
  // 升号
  sharp: () => [
    { t: 'l', a: [-0.11, 0.04], b: [-0.11, 0.88], w: 0.045, weight: 1.0 },
    { t: 'l', a: [0.13, 0.0], b: [0.13, 0.84], w: 0.045, weight: 1.0 },
    { t: 'l', a: [-0.26, 0.20], b: [0.28, 0.34], w: 0.05, weight: 0.75 },
    { t: 'l', a: [-0.26, 0.46], b: [0.28, 0.60], w: 0.05, weight: 0.75 },
  ],
  // 降号
  flat: () => [
    { t: 'l', a: [0.0, 0.02], b: [0.0, 1.06], w: 0.04, weight: 1.1 },
    { t: 'p', pts: _quad([0.0, 1.02], [0.44, 0.86], [0.02, 0.58], 12), jw: 0.03, weight: 1.25 },
  ],
};

function strokesToPoints(strokes, count) {
  const weights = strokes.map((s) => s.weight ?? 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const pts = [];
  strokes.forEach((s, idx) => {
    const n = Math.max(8, Math.round((count * weights[idx]) / total));
    if (s.t === 'l') {
      const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len, jw = s.w ?? 0.025;
      for (let k = 0; k < n; k++) {
        const u = Math.random();
        pts.push([
          s.a[0] + dx * u + nx * (Math.random() - 0.5) * jw * 1.7,
          s.a[1] + dy * u + ny * (Math.random() - 0.5) * jw * 1.7,
        ]);
      }
    } else if (s.t === 'p') {
      const seq = s.pts, jw = s.jw ?? 0.02;
      for (let k = 0; k < n; k++) {
        const u = Math.random() * (seq.length - 1);
        const i = Math.floor(u), f = u - i;
        const a = seq[i], b = seq[Math.min(i + 1, seq.length - 1)];
        pts.push([
          a[0] + (b[0] - a[0]) * f + (Math.random() - 0.5) * jw * 1.7,
          a[1] + (b[1] - a[1]) * f + (Math.random() - 0.5) * jw * 1.7,
        ]);
      }
    } else {
      const rot = s.rot ?? 0, cs = Math.cos(rot), sn = Math.sin(rot);
      for (let k = 0; k < n; k++) {
        const ang = Math.random() * Math.PI * 2;
        const rr = s.hollow ? 1 - (s.thick ?? 0.05) * (0.5 + Math.random() * 0.95) : Math.sqrt(Math.random());
        const px = Math.cos(ang) * s.rx * rr, py = Math.sin(ang) * s.ry * rr;
        pts.push([s.c[0] + px * cs - py * sn, s.c[1] + px * sn + py * cs]);
      }
    }
  });
  return pts;
}

function decorateTreeSurface(tree, births, heights, isAccent, count, startIdx) {
  const layout = [];
  const shellR = (h) => ((1 - h) * TREE_BASE_R + 0.06) * 1.14;   // 比树壳略靠外，符号浮在表面之上
  const put = (angle, h, ox, oy, accent) => {
    const R = shellR(h);
    const tx = -Math.sin(angle), tz = Math.cos(angle);
    layout.push([
      Math.cos(angle) * R + tx * ox,
      TREE_BASE_Y + h * TREE_HEIGHT + oy,
      Math.sin(angle) * R + tz * ox,
      h, accent,
    ]);
  };

  const drawGlyph = (kind, angle, h, s, accent, n) => {
    const strokes = NOTE_GLYPHS[kind]();
    strokesToPoints(strokes, n).forEach(([ox, oy]) => {
      put(angle, h, ox * s, oy * s, accent);
    });
  };
  // 大小不做统一，随机取几档，避免"一套模板复制粘贴"的雷同感
  const sizes = [0.62, 0.74, 0.86, 0.98, 1.12, 1.30];
  const pickSize = (bias = 0) => sizes[Math.min(sizes.length - 1, Math.max(0,
    Math.round(Math.random() * (sizes.length - 1) + bias)))] * (0.94 + Math.random() * 0.12);

  const GAP_H = 0.0118;              // 五线谱线距（归一化高度）
  const staves = [
    { a0: 0.48, span: 1.36, h: 0.545,
      notes: ['quarter', 'eighth', 'sixteenth', 'dottedquarter', 'twobeam', 'sharp'] },
    { a0: 3.34, span: 1.22, h: 0.365,
      notes: ['half', 'fourbeam', 'sixteenth', 'dottedhalf', 'eighth', 'whole'] },
  ];

  staves.forEach((staff) => {
    for (let j = 0; j < 5; j++) {
      const dh = (j - 2) * GAP_H;
      for (let k = 0; k < 150; k++) {
        const t = Math.random();
        const angle = staff.a0 + staff.span * t;
        put(angle, staff.h + dh + (Math.random() - 0.5) * 0.0009,
          (Math.random() - 0.5) * 0.022, (Math.random() - 0.5) * 0.022, 0.42);
      }
    }
    // 谱面上的音符：音高落在线与间上，大小与种类都错开
    const slots = [-1.5, -0.5, 1.0, 0.0, 1.5, -1.0];
    staff.notes.forEach((kind, n) => {
      const t = 0.18 + (n + 0.30) / (staff.notes.length + 0.6);
      const angle = staff.a0 + staff.span * t;
      const h = staff.h + slots[n % slots.length] * GAP_H;
      drawGlyph(kind, angle, h, pickSize(-0.8) * 0.95, 0.54, 430);
    });
  });

  // 树身上浮着的零散符号：三种谱号 + 各种音符 + 升降号 + 装饰记号
  const floats = [
    ['sharp', 0.90, 0.715, 3], ['whole', 2.26, 0.615, 4], ['sharp', 4.48, 0.455, 3],
    ['sixteenth', 5.66, 0.235, 1], ['quarter', 1.72, 0.805, 1], ['dottedhalf', 3.92, 0.565, 3],
    ['eighth', 5.08, 0.355, 2], ['dottedquarter', 0.34, 0.435, 1], ['whole', 2.92, 0.775, 1],
    ['quarter', 4.02, 0.335, 0], ['eighth', 5.36, 0.115, 0], ['dottedhalf', 1.30, 0.545, 1],
  ];
  floats.forEach(([kind, angle, h, bias]) => {
    drawGlyph(kind, angle, h, pickSize(bias), 0.56, 430);
  });

  const room = count - startIdx;
  const n = Math.min(layout.length, room);
  for (let k = 0; k < n; k++) {
    const i = startIdx + k;
    const [x, y, z, h, accent] = layout[k];
    tree[i * 3] = x;
    tree[i * 3 + 1] = y;
    tree[i * 3 + 2] = z;
    heights[i] = h;
    births[i] = Math.max(0, Math.min(0.99, h + (Math.random() - 0.5) * 0.02));
    isAccent[i] = accent;
  }
  return n;
}

export function buildTreeSandPositions(count) {
  const tree = new Float32Array(count * 3);
  const ring = new Float32Array(count * 3);
  const galaxy = new Float32Array(count * 3);
  const nebula = new Float32Array(count * 3);
  const births = new Float32Array(count);
  const heights = new Float32Array(count);
  const isAccent = new Float32Array(count);

  const spiralCount = Math.floor(count * 0.16);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    let h, rTree, angleTree;

    if (i < spiralCount) {
      // 16%：紧贴树身盘旋 5.5 圈的细密星沙光带
      const s = i / spiralCount;
      h = s * 0.985;
      const coneR = (1 - h) * TREE_BASE_R + 0.08;
      angleTree = h * Math.PI * 2 * 5.2 + (Math.random() - 0.5) * 0.24;
      rTree = coneR * (1.02 + (Math.random() - 0.5) * 0.06);
      isAccent[i] = Math.random() < 0.28 ? 1.0 : 0.35;
    } else {
      // 84%：按圆锥表面积均匀采样的极细碎钻（外亮壳 + 内深核，层次立体不糊白）
      h = 1.0 - Math.pow(Math.random(), 0.56);
      const coneR = (1 - h) * TREE_BASE_R + 0.05;
      const isShell = Math.random() < 0.78;
      const tierWave = 1.0 + 0.048 * Math.sin(h * Math.PI * 17.0);
      const shell = isShell ? (0.85 + Math.random() * 0.17) : (Math.sqrt(Math.random()) * 0.82);
      rTree = coneR * shell * tierWave;
      angleTree = Math.random() * Math.PI * 2;
      isAccent[i] = (isShell && Math.random() < 0.065) ? 1.0 : (isShell ? 0.25 : 0.05);
    }

    const yTree = TREE_BASE_Y + h * TREE_HEIGHT;
    tree[i3] = Math.cos(angleTree) * rTree;
    tree[i3 + 1] = yTree;
    tree[i3 + 2] = Math.sin(angleTree) * rTree;
    heights[i] = h;
    births[i] = Math.max(0.0, Math.min(0.99, h + (Math.random() - 0.5) * 0.042));

    // 2. 璀璨星环：双层倾斜土星钻环 + 星核
    if (i < count * 0.16) {
      const u = Math.random() * Math.PI * 2;
      const v = Math.acos(2 * Math.random() - 1);
      const rc = 0.9 + 1.8 * Math.cbrt(Math.random());
      ring[i3] = rc * Math.sin(v) * Math.cos(u);
      ring[i3 + 1] = rc * Math.cos(v) + 1.8;
      ring[i3 + 2] = rc * Math.sin(v) * Math.sin(u);
    } else {
      const a = Math.random() * Math.PI * 2;
      const band = Math.random() < 0.52 ? (4.8 + Math.random() * 2.2) : (7.6 + Math.random() * 2.8);
      const thick = (Math.random() - 0.5) * 0.45;
      const tilt = 0.42;
      const rx = Math.cos(a) * band;
      const rz = Math.sin(a) * band;
      ring[i3] = rx;
      ring[i3 + 1] = thick * Math.cos(tilt) - rz * Math.sin(tilt) + 1.8;
      ring[i3 + 2] = thick * Math.sin(tilt) + rz * Math.cos(tilt);
    }

    // 3. 银河漩涡：四悬臂星系
    const arm = i % 4;
    const radG = 0.6 + Math.pow(Math.random(), 0.72) * 11.2;
    const spin = radG * 0.58 + (arm * Math.PI) / 2;
    const sc = 0.3 + radG * 0.12;
    galaxy[i3] = Math.cos(spin) * radG + (Math.random() - 0.5) * sc;
    galaxy[i3 + 1] = (Math.random() - 0.5) * (1.7 * Math.exp(-radG * 0.22) + 0.28) + 1.5;
    galaxy[i3 + 2] = Math.sin(spin) * radG + (Math.random() - 0.5) * sc;

    // 4. 散落星云：悬浮璀璨穹顶
    const uN = Math.random() * Math.PI * 2;
    const vN = Math.acos(2 * Math.random() - 1);
    const rN = 3.5 + Math.pow(Math.random(), 0.68) * 9.5;
    nebula[i3] = rN * Math.sin(vN) * Math.cos(uN);
    nebula[i3 + 1] = rN * Math.cos(vN) * 0.78 + 1.8;
    nebula[i3 + 2] = rN * Math.sin(vN) * Math.sin(uN);
  }

  // 从树身外壳里让出一小部分粒子，拼成音符与五线谱
  const decoStart = spiralCount + Math.round((count - spiralCount) * 0.02);
  const decoCount = decorateTreeSurface(tree, births, heights, isAccent, count, decoStart);

  return { tree, ring, galaxy, nebula, births, heights, isAccent, decoStart, decoCount };
}

// 生成脚下浩瀚螺旋银河涟漪星海（26000 颗细沙，波峰晶亮、波谷深邃）
export function buildGalaxySea(count) {
  const positions = new Float32Array(count * 3);
  const radii = new Float32Array(count);
  const crestWeights = new Float32Array(count);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const angle = Math.random() * Math.PI * 2;
    // 中心略密、外圈延展至 27 单位铺满宽屏底部
    let r = 1.15 + Math.pow(Math.random(), 0.74) * 25.5;
    // 将粒子自然聚拢到双臂螺旋涟漪波峰上，在波谷留出深蓝夜空暗纹
    const rawPhase = r * 1.52 - angle * 2.0;
    r += Math.cos(rawPhase) * 0.58;
    r = Math.max(0.95, r);

    const wavePhase = r * 1.52 - angle * 2.0;
    const crest = 0.5 + 0.5 * Math.sin(wavePhase);
    const y = TREE_BASE_Y - 0.18 + Math.sin(wavePhase) * 0.22 + (Math.random() - 0.5) * 0.12;

    positions[i3] = Math.cos(angle) * r;
    positions[i3 + 1] = y;
    positions[i3 + 2] = Math.sin(angle) * r;
    radii[i] = r;
    crestWeights[i] = crest;
    phases[i] = Math.random() * Math.PI * 2;
  }

  return { positions, radii, crestWeights, phases };
}

// 本地手记与心愿持久化
const NOTE_KEY = 'xinzuan_photo_notes_v1';
const WISH_KEY = 'xinzuan_wishes_v1';

export function loadPhotoNotes() {
  try { return JSON.parse(localStorage.getItem(NOTE_KEY) || '{}'); } catch { return {}; }
}
export function savePhotoNote(id, text) {
  const all = loadPhotoNotes();
  all[id] = text;
  localStorage.setItem(NOTE_KEY, JSON.stringify(all));
}
export function loadWishes() {
  try { return JSON.parse(localStorage.getItem(WISH_KEY) || '[]'); } catch { return []; }
}
export function saveWish(text) {
  const list = loadWishes();
  list.unshift({ text, at: new Date().toLocaleDateString('zh-CN') });
  localStorage.setItem(WISH_KEY, JSON.stringify(list.slice(0, 30)));
  return list.slice(0, 30);
}
