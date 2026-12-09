// 星钻圣诞树 · 领航星碎钻火花、天降钻石银河雨、地起极光星潮升空、超大三层五彩碎钻烟花与许愿星
import * as THREE from 'three';
import { TREE_BASE_Y, TREE_HEIGHT, TREE_BASE_R, THEMES } from './config.js';

const GEM_SPARK_VERT = `
  attribute float aLife;
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uWhite;
  varying vec3 vColor;
  varying float vLife;
  varying float vTwinkle;
  void main() {
    vColor = color;
    vLife = clamp(aLife, 0.0, 1.0);
    vTwinkle = 0.5 + 0.5 * sin(uTime * 9.0 + aPhase);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float pop = sin(min(1.0, vLife * 1.45) * 1.5707);
    gl_PointSize = vLife > 0.01 ? clamp(aSize * (0.68 + 0.56 * vTwinkle) * pop * uPixelRatio * (26.0 / max(1.0, -mv.z)), 1.3, 18.0) : 0.0;
    gl_Position = projectionMatrix * mv;
  }
`;

const GEM_SPARK_FRAG = `
  uniform vec2 uWhite;
  varying vec3 vColor;
  varying float vLife;
  varying float vTwinkle;
  void main() {
    if (vLife < 0.01) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 40.0);
    float cH = exp(-abs(uv.y) * 42.0) * exp(-abs(uv.x) * 6.4);
    float cV = exp(-abs(uv.x) * 42.0) * exp(-abs(uv.y) * 6.4);
    float shape = clamp(core + (cH + cV) * (0.58 + 0.52 * vTwinkle), 0.0, 1.0);
    vec3 col = mix(vColor, vec3(1.0), clamp(core * uWhite.x + vTwinkle * uWhite.y, 0.0, 0.92));
    gl_FragColor = vec4(col, shape * pow(vLife, 0.72));
  }
`;

// 银白 + 祖母绿 双色系烟花色盘（随机取一套，每朵都不一样）
const FIREWORK_PALETTES = [
  // 银白为主、边缘泛祖母绿
  {
    outer: ['#ffffff', '#f6fffb', '#dcfff0', '#a6f3d4', '#63e4b2'],
    mid: ['#ffffff', '#eafff8', '#93f2cc', '#4fe0a8'],
    core: ['#ffffff', '#fcfffe', '#dcffe9'],
  },
  // 祖母绿为主、顶端洒银白
  {
    outer: ['#38e29a', '#5cf0b4', '#8ef8d0', '#e8fff6', '#ffffff'],
    mid: ['#ffffff', '#7cf0bd', '#3fdb95'],
    core: ['#ffffff', '#eafff7', '#baffdd'],
  },
];

// 右滑「地起极光星潮升空」梦幻极光流光色盘
const AURORA_COLORS = ['#6ef7d8', '#68c8ff', '#b99cff', '#ff9ed8', '#e8f9ff', '#ffffff'];

function createSparkPool(parent, maxCount, dpr, whiteA = 0.55, whiteB = 0.22) {
  const pos = new Float32Array(maxCount * 3);
  const vel = new Float32Array(maxCount * 3);
  const col = new Float32Array(maxCount * 3);
  const life = new Float32Array(maxCount);
  const maxLife = new Float32Array(maxCount);
  const size = new Float32Array(maxCount);
  const phase = Float32Array.from({ length: maxCount }, () => Math.random() * Math.PI * 2);
  let cursor = 0;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));

  const mat = new THREE.ShaderMaterial({
    vertexShader: GEM_SPARK_VERT, fragmentShader: GEM_SPARK_FRAG,
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: dpr }, uWhite: { value: new THREE.Vector2(whiteA, whiteB) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
  });
  parent.add(new THREE.Points(geo, mat));

  const tmpC = new THREE.Color();
  function spawnOne(x, y, z, vx, vy, vz, hex, sz, dur) {
    const idx = cursor;
    cursor = (cursor + 1) % maxCount;
    const i3 = idx * 3;
    pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
    vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
    tmpC.set(hex);
    col[i3] = tmpC.r; col[i3 + 1] = tmpC.g; col[i3 + 2] = tmpC.b;
    size[idx] = sz; maxLife[idx] = dur; life[idx] = 1.0;
  }

  function step(dt, elapsed, gravity, drag) {
    mat.uniforms.uTime.value = elapsed;
    let active = false;
    for (let i = 0; i < maxCount; i++) {
      if (life[i] <= 0) continue;
      active = true;
      life[i] -= dt / (maxLife[i] || 1);
      if (life[i] < 0) life[i] = 0;
      const i3 = i * 3;
      vel[i3] *= drag;
      vel[i3 + 1] = vel[i3 + 1] * drag - dt * gravity;
      vel[i3 + 2] *= drag;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
    }
    if (active) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      geo.attributes.aLife.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
    }
  }

  function clear() { life.fill(0); geo.attributes.aLife.needsUpdate = true; }
  return { spawnOne, step, clear };
}

export function createStarEffects(root, scene, starTex) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let activeThemeKey = 'emerald';

  // 1. 领航星主体 + 碎钻炸裂火花池
  const leadSpriteMat = new THREE.SpriteMaterial({
    map: starTex, color: 0xffffff, transparent: true, opacity: 1,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const leadSprite = new THREE.Sprite(leadSpriteMat);
  leadSprite.scale.set(2.4, 2.4, 1);
  root.add(leadSprite);

  const leadPool = createSparkPool(root, 900, dpr);

  // 领航星螺旋升到最高处：一圈一圈粒子从树顶向外散开
  let ringBurst = null;
  function fireRingBurst(x, y, z) {
    if (ringBurst) {
      root.remove(ringBurst.pts);
      ringBurst.geo.dispose();
      ringBurst.mat.dispose();
      ringBurst = null;
    }
    const RINGS = 3, PER = 150, n = RINGS * PER;
    const aAng = new Float32Array(n);
    const aRing = new Float32Array(n);
    const aRnd = new Float32Array(n);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / PER), k = i % PER;
      aAng[i] = (k / PER) * Math.PI * 2 + r * 0.16 + (Math.random() - 0.5) * 0.05;
      aRing[i] = r;
      aRnd[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aAng', new THREE.BufferAttribute(aAng, 1));
    geo.setAttribute('aRing', new THREE.BufferAttribute(aRing, 1));
    geo.setAttribute('aRnd', new THREE.BufferAttribute(aRnd, 1));

    const palette = THEMES[activeThemeKey].treeColors;
    const cA = new THREE.Color(palette[0]).lerp(new THREE.Color('#ffffff'), 0.55);
    const cB = new THREE.Color(palette[1 % palette.length]).lerp(new THREE.Color('#ffffff'), 0.75);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uT: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uColorA: { value: cA },
        uColorB: { value: cB },
      },
      vertexShader: `
        attribute float aAng;
        attribute float aRing;
        attribute float aRnd;
        uniform float uT;
        uniform float uPixelRatio;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          float t0 = uT - aRing * 0.09;
          float t = clamp(t0 / 0.78, 0.0, 1.0);
          float e = 1.0 - pow(1.0 - t, 1.7);
          float rad = 0.55 + e * (13.4 + aRnd * 1.5);
          // 光波在水平面里一圈圈向外铺开（像涟漪），平面垂直于树身轴线
          vec3 p = vec3(
            cos(aAng) * rad,
            (aRnd - 0.5) * 0.3 + e * 0.55,
            sin(aAng) * rad
          );
          float alive = step(0.0, t0) * step(t, 0.999);
          vAlpha = alive * pow(1.0 - t, 1.5) * (0.5 + 0.5 * aRnd);
          vColor = mix(uColorA, uColorB, aRnd);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float sz = (2.4 + aRnd * 3.6) * (1.0 - 0.5 * t) * uPixelRatio;
          gl_PointSize = clamp(sz * (26.0 / max(1.0, -mv.z)), 1.0, 9.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float a = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(vColor, a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const pts = new THREE.Points(geo, mat);
    pts.position.set(x, y, z);
    pts.frustumCulled = false;
    // 挂在树身上：随树一起旋转/倾斜，平面始终垂直于树身（水平的圆环）
    root.add(pts);
    ringBurst = { pts, geo, mat, t: 0 };
  }

  function updateRingBurst(dt) {
    if (!ringBurst) return;
    ringBurst.t += dt / 1.05;
    ringBurst.mat.uniforms.uT.value = ringBurst.t;
    if (ringBurst.t > 1.06) {
      root.remove(ringBurst.pts);
      ringBurst.geo.dispose();
      ringBurst.mat.dispose();
      ringBurst = null;
    }
  }

  function emitSparkBurst(x, y, z, count, speedMul = 1.0, upward = 0.0) {
    const palette = THEMES[activeThemeKey].treeColors;
    for (let k = 0; k < count; k++) {
      const u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1);
      const sp = (0.45 + Math.random() * 1.85) * speedMul;
      leadPool.spawnOne(
        x + (Math.random() - 0.5) * 0.14, y + (Math.random() - 0.5) * 0.14, z + (Math.random() - 0.5) * 0.14,
        Math.sin(v) * Math.cos(u) * sp, Math.cos(v) * sp * 0.85 + upward, Math.sin(v) * Math.sin(u) * sp,
        palette[Math.floor(Math.random() * palette.length)], 2.4 + Math.random() * 4.8, 0.65 + Math.random() * 0.9
      );
    }
  }

  function resetTrail() { leadPool.clear(); leadSprite.visible = false; }

  function updateLeadStar(p, visible, fadeOut, emitNow) {
    leadSprite.visible = visible;
    if (!visible) return;
    const h = Math.max(0, Math.min(1, p));
    const y = TREE_BASE_Y + h * (TREE_HEIGHT + 0.52);
    const r = Math.max(0, (1 - h) * (TREE_BASE_R * 1.07));
    const angle = h * Math.PI * 2 * 5.5;
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    leadSprite.position.set(x, y, z);
    leadSpriteMat.opacity = fadeOut;
    leadSprite.scale.setScalar(2.0 + 0.9 * Math.sin(h * Math.PI));
    if (emitNow) emitSparkBurst(x, y, z, 11, 1.05, 0.25);
  }

  // 2. 单指左滑：天降「碎钻银河流星雨」（星沙长尾）
  const METEOR_COUNT = 26;
  const meteors = Array.from({ length: METEOR_COUNT }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, active: false, wait: 0 }));
  const rainPool = createSparkPool(scene, 3600, dpr);
  let rainRemaining = 0;

  function respawnMeteor(m, staggered = false) {
    m.x = -8 + Math.random() * 34; m.y = 14 + Math.random() * 14; m.z = -14 + Math.random() * 22;
    const sp = 0.72 + Math.random() * 0.55;
    m.vx = -6.2 * sp; m.vy = -8.6 * sp;
    m.wait = staggered ? Math.random() * 2.4 : Math.random() * 0.5;
    m.active = true;
  }
  function triggerDiamondRain(duration = 8.0) {
    rainRemaining = Math.max(rainRemaining, duration);
    meteors.forEach((m) => { if (!m.active) respawnMeteor(m, true); });
  }

  // 3. 单指右滑：地起「极光星潮升空」（24 股璀璨极光碎钻螺旋扶摇直上夜空，与左滑天地对偶！）
  const STREAM_COUNT = 24;
  const streams = Array.from({ length: STREAM_COUNT }, () => ({
    angle: 0, radius: 7, y: TREE_BASE_Y, vy: 5.5, omega: 0.9, colorIdx: 0, active: false, wait: 0,
  }));
  let auroraRemaining = 0;

  function respawnStream(st, staggered = false) {
    st.angle = Math.random() * Math.PI * 2;
    st.radius = 4.6 + Math.random() * 10.5;
    st.y = TREE_BASE_Y - 0.1;
    st.vy = 4.6 + Math.random() * 3.8;
    st.omega = (0.7 + Math.random() * 0.85) * (Math.random() < 0.5 ? 1 : -1);
    st.colorIdx = Math.floor(Math.random() * AURORA_COLORS.length);
    st.wait = staggered ? Math.random() * 2.0 : Math.random() * 0.45;
    st.active = true;
  }
  function triggerAuroraRise(duration = 7.5) {
    auroraRemaining = Math.max(auroraRemaining, duration);
    streams.forEach((st) => { if (!st.active) respawnStream(st, true); });
  }

  // 4. 银白 + 祖母绿 双层碎钻烟花（绕树一圈随机绽放，含树后方与高空，大小不一）
  const fwPool = createSparkPool(scene, 9000, dpr, 0.2, 0.05);

  function spawnFirework(customOrigin) {
    // 位置：全屏均匀分布（含树后、树下、上方与两侧）
    const o = customOrigin || new THREE.Vector3(
      (Math.random() - 0.5) * 26,
      -3.5 + Math.random() * 15.5,
      -9.5 + Math.random() * 14
    );

    const emerald = ['#12b46f', '#1ecb80', '#2fe098', '#45eeae'];
    const silver = ['#ffffff', '#f1fffa', '#d2ffe9'];
    const s = 0.5 + Math.random() * 1.15;    // 每朵大小不一
    const d = 0.62 + Math.random() * 0.5;    // 密度也明显不同
    const lifeMul = 0.5 + Math.random() * 1.15;   // 整朵寿命：有的短促、有的慢慢飘散
    // 有快有慢：14% 是一闪就没的亮片
    const dur = (base) => base * lifeMul * (Math.random() < 0.14 ? 0.26 : 1);

    // 第一层：祖母绿外壳（少量银白点缀，拉得开，不糊成团）
    const n1 = Math.round(170 * d);
    for (let i = 0; i < n1; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1);
      const sp = (8.4 + Math.random() * 5.0) * s;
      const col = (Math.random() < 0.18 ? silver : emerald)[Math.floor(Math.random() * 3)];
      fwPool.spawnOne(
        o.x, o.y, o.z,
        Math.sin(v) * Math.cos(u) * sp, Math.cos(v) * sp * 0.92 + 1.1, Math.sin(v) * Math.sin(u) * sp,
        col, (2.2 + Math.random() * 2.8) * (0.7 + 0.6 * s), dur((4.6 + Math.random() * 5.8) * (0.7 + 0.5 * s))
      );
    }
    // 第二层：银白中层（掺祖母绿）
    const n2 = Math.round(88 * d);
    for (let i = 0; i < n2; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1);
      const sp = (4.2 + Math.random() * 3.1) * s;
      const col = (Math.random() < 0.32 ? emerald : silver)[Math.floor(Math.random() * 3)];
      fwPool.spawnOne(
        o.x, o.y, o.z,
        Math.sin(v) * Math.cos(u) * sp, Math.cos(v) * sp * 0.95 + 0.7, Math.sin(v) * Math.sin(u) * sp,
        col, (2.0 + Math.random() * 2.4) * (0.7 + 0.55 * s), dur((3.8 + Math.random() * 4.6) * (0.75 + 0.45 * s))
      );
    }
    // 第三层：亮白星芯 + 几缕细流苏
    const n3 = Math.round(46 * d);
    for (let i = 0; i < n3; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1);
      const sp = (1.1 + Math.random() * 1.9) * s;
      fwPool.spawnOne(
        o.x, o.y, o.z,
        Math.sin(v) * Math.cos(u) * sp, Math.cos(v) * sp + 0.3, Math.sin(v) * Math.sin(u) * sp,
        Math.random() < 0.8 ? '#ffffff' : '#c8ffe6',
        (1.8 + Math.random() * 2.2) * (0.8 + 0.4 * s), dur((3.2 + Math.random() * 3.6))
      );
    }
  }

  // 4b. 流星火箭：从底部升空、拖尾，到高处再炸开
  const rockets = [];
  const ROCKET_COLORS = ['#ffffff', '#d8fff0', '#2fe098'];

  function launchRocket(targetY) {
    rockets.push({
      x: (Math.random() - 0.5) * 16,
      y: TREE_BASE_Y + 0.25,
      z: -8 + Math.random() * 12,
      vy: 12 + Math.random() * 6,
      targetY: targetY || (7.5 + Math.random() * 5.5),
    });
  }

  // 4c. 文字烟花：粒子从中心飞成「HENRY」，亮一会儿再炸开
  const TEXT_COLORS = ['#ffffff', '#eafff6', '#2fe098', '#18c47c'];
  let textFW = null;

  function sampleTextPoints(str) {
    const W = 512, H = 150;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 118px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, W / 2, H / 2 + 4);
    const data = ctx.getImageData(0, 0, W, H).data;
    const pts = [];
    const step = 4;
    for (let y = 0; y < H; y += step) {
      for (let x = 0; x < W; x += step) {
        if (data[(y * W + x) * 4] > 150 && Math.random() < 0.85) pts.push([x / W - 0.5, -(y / H - 0.5)]);
      }
    }
    return pts;
  }

  function triggerTextFirework(str = 'HENRY') {
    // 疏朗的两层：细点铺字形 + 少量大星芒
    const dense = sampleTextPoints(str);
    if (!dense.length) return;
    const sparse = dense.filter(() => Math.random() < 0.09);

    const cw = 11.0, ch = cw * (150 / 512);
    const cx = 0, cy = 12.35, cz = 3.5;

    const buildLayer = (list, size, colors) => {
      const n = list.length;
      const target = new Float32Array(n * 3);
      const from = new Float32Array(n * 3);
      const pos = new Float32Array(n * 3);
      const vel = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        target[i * 3] = cx + list[i][0] * cw + (Math.random() - 0.5) * 0.12;
        target[i * 3 + 1] = cy + list[i][1] * ch + (Math.random() - 0.5) * 0.12;
        target[i * 3 + 2] = cz + (Math.random() - 0.5) * 0.5;
        // 起点：从字外一圈慢慢聚拢过来（不是从同一个点喷出）
        const a = Math.random() * Math.PI * 2;
        const rr = 3.5 + Math.random() * 6.5;
        from[i * 3] = target[i * 3] + Math.cos(a) * rr;
        from[i * 3 + 1] = target[i * 3 + 1] + Math.sin(a) * rr * 0.6;
        from[i * 3 + 2] = target[i * 3 + 2] + (Math.random() - 0.5) * 4;
        pos[i * 3] = from[i * 3]; pos[i * 3 + 1] = from[i * 3 + 1]; pos[i * 3 + 2] = from[i * 3 + 2];
        // 消散时各自的漂移方向与速度
        vel[i * 3] = Math.cos(a) * (0.15 + Math.random() * 0.5);
        vel[i * 3 + 1] = Math.sin(a) * (0.1 + Math.random() * 0.35) - 0.12;
        vel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
        c.set(colors[Math.floor(Math.random() * colors.length)]);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size, map: starTex, vertexColors: true, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
        opacity: 0,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      return { n, geo, mat, points, target, from, vel };
    };

    const layers = [
      buildLayer(dense, 0.5, ['#ffffff', '#f0fff8', '#d8ffe9', '#c8ffe0']),
      buildLayer(sparse, 1.3, ['#ffffff', '#ffffff', '#eafff4']),
    ];

    if (textFW) {
      scene.remove(textFW.group);
      textFW.layers.forEach((l) => { l.geo.dispose(); l.mat.dispose(); });
    }
    const group = new THREE.Group();
    layers.forEach((l) => group.add(l.points));
    scene.add(group);
    textFW = { group, layers, cx, cy, cz, t: 0, fired: false };
  }

  // 5. 许愿流星
  const wishMeteors = [];
  function launchWishStar(themeKey) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTex, color: THEMES[themeKey].starTint, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.scale.set(1.5, 1.5, 1);
    root.add(sp);
    wishMeteors.push({ mesh: sp, t: 0 });
  }

  function updateTransients(dt, elapsed) {
    updateRingBurst(dt);
    leadPool.step(dt, elapsed, 1.45, 0.975);
    rainPool.step(dt, elapsed, 0.55, 0.968);
    fwPool.step(dt, elapsed, 2.45, 0.962);

    // 火箭上升 + 尾迹，到点炸开
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.y += r.vy * dt;
      fwPool.spawnOne(
        r.x + (Math.random() - 0.5) * 0.18, r.y, r.z + (Math.random() - 0.5) * 0.18,
        (Math.random() - 0.5) * 0.5, -1.4 + Math.random() * 0.9, (Math.random() - 0.5) * 0.5,
        ROCKET_COLORS[Math.floor(Math.random() * ROCKET_COLORS.length)],
        1.5 + Math.random() * 1.7, 0.42 + Math.random() * 0.35
      );
      if (r.y >= r.targetY) {
        spawnFirework(new THREE.Vector3(r.x, r.y, r.z));
        rockets.splice(i, 1);
      }
    }

    // 文字烟花：从四周慢慢聚拢成形 → 悬停 → 慢慢散开淡去
    if (textFW) {
      const T = textFW;
      T.t += dt;
      const GROW = 2.2, HOLD = 5.6, FADE = 8.2;   // 慢慢聚拢 2.2s，清晰停留到 5.6s，再慢慢散掉
      const grow = Math.min(1, T.t / GROW);
      const e = 1 - Math.pow(1 - grow, 3);
      // 消散：从 HOLD 之后逐渐加速向外飘 + 整体变淡
      const disperse = Math.max(0, T.t - HOLD);
      const opa = T.t < HOLD ? Math.min(1, T.t / 0.9) : Math.max(0, 1 - disperse / (FADE - HOLD));
      for (const L of T.layers) {
        const arr = L.geo.attributes.position.array;
        L.mat.opacity = opa;
        for (let i = 0; i < L.n; i++) {
          const i3 = i * 3;
          const wob = Math.sin(elapsed * 1.7 + i) * 0.06;
          arr[i3] = L.from[i3] + (L.target[i3] - L.from[i3]) * e + L.vel[i3] * disperse * disperse * 0.55 + wob;
          arr[i3 + 1] = L.from[i3 + 1] + (L.target[i3 + 1] - L.from[i3 + 1]) * e + L.vel[i3 + 1] * disperse * disperse * 0.55 - disperse * 0.12;
          arr[i3 + 2] = L.from[i3 + 2] + (L.target[i3 + 2] - L.from[i3 + 2]) * e + L.vel[i3 + 2] * disperse * disperse * 0.4;
        }
        L.geo.attributes.position.needsUpdate = true;
      }
      if (T.t > FADE) {
        scene.remove(T.group);
        T.layers.forEach((l) => { l.geo.dispose(); l.mat.dispose(); });
        textFW = null;
      }
    }

    // 推动天降碎钻银河流星雨
    if (rainRemaining > 0) rainRemaining = Math.max(0, rainRemaining - dt);
    const rainColors = THEMES[activeThemeKey].treeColors;
    for (let i = 0; i < METEOR_COUNT; i++) {
      const m = meteors[i];
      if (!m.active) continue;
      if (m.wait > 0) { m.wait -= dt; continue; }
      const px = m.x, py = m.y, pz = m.z;
      m.x += m.vx * dt; m.y += m.vy * dt;
      // 头部：更亮更实的一点白光
      rainPool.spawnOne(m.x, m.y, m.z, m.vx * 0.08, m.vy * 0.08, 0, '#ffffff', 6.4, 0.14);
      // 拖尾：沿本帧位移铺开，头白尾彩、头粗尾细，越靠尾抖得越松，成一条会化开的星沙线
      const dx = m.x - px, dy = m.y - py, dz = m.z - pz;
      for (let s = 0; s < 7; s++) {
        const f = 0.9 - s * 0.13;
        const wob = (0.08 + (1 - f) * 0.52) * (0.55 + Math.random() * 0.9);
        const tint = s === 0 ? '#ffffff' : rainColors[(s + i) % rainColors.length];
        rainPool.spawnOne(
          px + dx * f + (Math.random() - 0.5) * wob,
          py + dy * f + (Math.random() - 0.5) * wob,
          pz + dz * f + (Math.random() - 0.5) * wob,
          (Math.random() - 0.5) * 0.55, 0.12 + Math.random() * 0.35, (Math.random() - 0.5) * 0.55,
          tint, 0.85 + f * 3.7, 0.42 + (1 - f) * 0.55
        );
      }
      if (m.y <= TREE_BASE_Y) {
        if (Math.hypot(m.x, m.z) < 23) {
          for (let k = 0; k < 8; k++) {
            const ang = Math.random() * Math.PI * 2, spd = 0.6 + Math.random() * 1.4;
            rainPool.spawnOne(m.x, TREE_BASE_Y + 0.08, m.z, Math.cos(ang) * spd, 1.0 + Math.random() * 1.5, Math.sin(ang) * spd, rainColors[k % rainColors.length], 2.0 + Math.random() * 2.8, 0.55 + Math.random() * 0.5);
          }
        }
        if (rainRemaining > 0) respawnMeteor(m, false);
        else m.active = false;
      }
    }

    // 推动地起极光星潮升空（由银河底螺旋飞舞扶摇直上夜空）
    if (auroraRemaining > 0) auroraRemaining = Math.max(0, auroraRemaining - dt);
    for (let i = 0; i < STREAM_COUNT; i++) {
      const st = streams[i];
      if (!st.active) continue;
      if (st.wait > 0) { st.wait -= dt; continue; }
      st.angle += st.omega * dt;
      st.y += st.vy * dt;
      st.radius += dt * 0.35;
      const sx = Math.cos(st.angle) * st.radius;
      const sz = Math.sin(st.angle) * st.radius;
      const col = AURORA_COLORS[(st.colorIdx + Math.floor(elapsed * 2)) % AURORA_COLORS.length];
      rainPool.spawnOne(sx, st.y, sz, 0, 1.1, 0, '#ffffff', 6.8, 0.22);
      for (let s = 0; s < 4; s++) {
        rainPool.spawnOne(
          sx + (Math.random() - 0.5) * 0.38, st.y + (Math.random() - 0.5) * 0.3, sz + (Math.random() - 0.5) * 0.38,
          (Math.random() - 0.5) * 1.1, 1.2 + Math.random() * 1.4, (Math.random() - 0.5) * 1.1,
          col, 2.2 + Math.random() * 3.8, 0.9 + Math.random() * 0.95
        );
      }
      if (st.y > 16.5) {
        if (auroraRemaining > 0) respawnStream(st, false);
        else st.active = false;
      }
    }

    // 推动许愿流星
    for (let i = wishMeteors.length - 1; i >= 0; i--) {
      const w = wishMeteors[i];
      w.t += dt * 0.48;
      const rad = (1 - w.t) * (TREE_BASE_R * 1.25), ang = w.t * Math.PI * 2 * 3.5;
      const wx = Math.cos(ang) * rad, wy = TREE_BASE_Y + w.t * (TREE_HEIGHT + 0.55), wz = Math.sin(ang) * rad;
      w.mesh.position.set(wx, wy, wz);
      if (Math.random() < 0.65) emitSparkBurst(wx, wy, wz, 3, 0.65, 0.15);
      if (w.t >= 1) {
        emitSparkBurst(0, TREE_BASE_Y + TREE_HEIGHT + 0.52, 0, 95, 1.65, 0.35);
        spawnFirework();
        setTimeout(() => spawnFirework(), 260);
        root.remove(w.mesh); w.mesh.material.dispose(); wishMeteors.splice(i, 1);
      }
    }
  }

  function setEffectTheme(key, th) {
    activeThemeKey = key;
    leadSpriteMat.color.set(th.starTint);
  }

  return {
    resetTrail, updateLeadStar, emitSparkBurst, fireRingBurst,
    triggerDiamondRain, triggerAuroraRise, spawnFirework, launchWishStar,
    launchRocket, triggerTextFirework,
    updateTransients, setEffectTheme,
  };
}
