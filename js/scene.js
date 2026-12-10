// 星钻圣诞树 · 慢节奏星海绽开 + 外圈薄纱 + 碎钻北极星 + 360° 照片定位主引擎
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  THEMES, TREE_BASE_Y, TREE_HEIGHT, TREE_BASE_R,
  buildTreeSandPositions, buildGalaxySea,
} from './config.js';
import {
  TREE_SAND_VERT, TREE_SAND_FRAG, SEA_VERT, SEA_FRAG,
  createNeedleStarTexture, buildSpiralRibbonGeometry,
} from './shaders.js';
import {
  createGossamerVeil, createDiamondPolaris, createFallingDiamonds,
} from './veil.js?v=424';
import { createStarEffects } from './effects.js?v=424';
import { createTextBands } from './bands.js?v=424';

const TREE_COUNT = 36000;
const SEA_COUNT = 38000;
const PHOTO_SIZES = [0.64, 0.38, 0.54, 0.42, 0.60, 0.36, 0.48, 0.58, 0.40, 0.46];

// 开场三幕舒缓节奏参数（总计约 11 秒）
const SEA_DUR = 3.8;      // 银河从漩涡中心慢慢绽开耗时
const LEAD_START = 1.6;   // 银河绽开近半时，领航星从容起飞
const LEAD_DUR = 7.8;     // 领航星优雅缓慢盘旋上升耗时（比之前慢一倍）
const LEAD_END = LEAD_START + LEAD_DUR; // 9.4s 落定树顶

export function createStarlightScene(container, onPhotoClick) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#040b1e');
  scene.fog = new THREE.FogExp2('#040b1e', 0.011);
  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 220);
  camera.position.set(0, 7.2, 30.2);
  camera.lookAt(0, 2.45, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.42, 0.38, 0.78);
  composer.addPass(bloomPass);

  const root = new THREE.Group();
  scene.add(root);

  const starTex = createNeedleStarTexture();
  const effects = createStarEffects(root, scene, starTex);
  const veil = createGossamerVeil(root);
  const polaris = createDiamondPolaris(root, starTex);
  const diamondSnow = createFallingDiamonds(scene);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // 树后的文字带（留言 / 许愿）：3D 平面，真实深度遮挡
  const bands = createTextBands({ camera, scene });

  // 1. 脚下浩瀚螺旋银河涟漪星海（38000 颗细沙，慢慢旋转绽开）
  const seaData = buildGalaxySea(SEA_COUNT);
  const seaGeo = new THREE.BufferGeometry();
  seaGeo.setAttribute('position', new THREE.BufferAttribute(seaData.positions, 3));
  seaGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SEA_COUNT * 3), 3));
  seaGeo.setAttribute('aRadius', new THREE.BufferAttribute(seaData.radii, 1));
  seaGeo.setAttribute('aCrest', new THREE.BufferAttribute(seaData.crestWeights, 1));
  seaGeo.setAttribute('aPhase', new THREE.BufferAttribute(seaData.phases, 1));
  const seaMat = new THREE.ShaderMaterial({
    vertexShader: SEA_VERT, fragmentShader: SEA_FRAG,
    uniforms: {
      uTime: { value: 0 }, uPixelRatio: { value: dpr },
      uSeaReveal: { value: 0 }, uPulseR: { value: 0 }, uSpread: { value: 0 },
      uBass: { value: 0 }, uMid: { value: 0 }, uTreble: { value: 0 },
    },
    transparent: true, depthWrite: false, blending: THREE.NormalBlending, vertexColors: true,
  });
  const seaPoints = new THREE.Points(seaGeo, seaMat);
  root.add(seaPoints);

  // 2. 36000 颗极细碎钻树身
  const shapes = buildTreeSandPositions(TREE_COUNT);
  window.__shapes = shapes;

  // 5. 咪菇（v279）：纯线稿素材 → 背景泛洪抠形 → 按区域密度撒点 + 厚度
  shapes.migu = new Float32Array(shapes.tree);
  shapes.miguDark = new Uint8Array(TREE_COUNT);
  (function loadMiguShape() {
    const img = new Image();
    img.onload = () => {
      try {
        const s = sampleMiguEdges(img, 300);
        if (!s || !s.pts.length) return;
        const { pts, bbox } = s;
        const bH = bbox.h, bW = bbox.w;
        const H_WORLD = 13.9;
        const bottomY = -3.3;
        const cx = bbox.x + bW / 2, cy = bbox.y + bH / 2;
        const arr = new Float32Array(TREE_COUNT * 3);
        for (let i = 0; i < TREE_COUNT; i++) {
          const p = pts[(Math.random() * pts.length) | 0];
          const u = (p[0] - cx) / bH;
          const v = (cy - p[1]) / bH;
          arr[i * 3] = u * H_WORLD + (Math.random() - 0.5) * 0.07;
          arr[i * 3 + 1] = bottomY + (0.5 + v) * H_WORLD + (Math.random() - 0.5) * 0.07;
          // 统一厚度（v289 手感）：所有黑块一起鼓，眼睛自然陷进毛发里
          const th = Math.abs(p[2]);
          const zh = 1.3 * th;
          const t = Math.random();
          // 只在前后两片壳上撒点，不往中间填 → 侧面是干净的两片，中间没有贯穿亮线
          arr[i * 3 + 2] = (t < 0.5 ? -1 : 1) * zh * (0.72 + 0.28 * Math.random());
        }
        shapes.migu = arr;
        if (activeShape === 'migu') setShape('migu');
      } catch (err) { console.warn('咪菇形态生成失败：', err); }
    };
    img.onerror = () => console.warn('咪菇立绘加载失败');
    img.src = 'assets/migu.png?v=366';
  })();

  // 6. 樱桃小瑞：同一套线稿采样，换素材和尺寸
  shapes.cherry = new Float32Array(shapes.tree);
  (function loadCherryShape() {
    const img = new Image();
    img.onload = () => {
      try {
        const s = sampleMiguEdges(img, 480, { bgBright: true, hairDensity: 0.02, eyeDensity: 0.6, magThresh: 0.34, redPop: true });
        if (!s || !s.pts.length) return;
        const { pts, bbox } = s;
        const bH = bbox.h;
        const H_WORLD = 13.2;
        const bottomY = -3.2;
        const cx = bbox.x + bbox.w / 2, cy = bbox.y + bH / 2;
        const arr = new Float32Array(TREE_COUNT * 3);
        for (let i = 0; i < TREE_COUNT; i++) {
          const p = pts[(Math.random() * pts.length) | 0];
          const u = (p[0] - cx) / bH;
          const v = (cy - p[1]) / bH;
          arr[i * 3] = u * H_WORLD + (Math.random() - 0.5) * 0.07;
          arr[i * 3 + 1] = bottomY + (0.5 + v) * H_WORLD + (Math.random() - 0.5) * 0.07;
          // 与咪菇完全同一套厚度：只落前后两片壳，侧面就是完整的两片
          const th = Math.abs(p[2]);
          const zh = 1.3 * th;
          const t = Math.random();
          arr[i * 3 + 2] = (t < 0.5 ? -1 : 1) * zh * (0.72 + 0.28 * Math.random());
        }
        shapes.cherry = arr;
        if (activeShape === 'cherry') setShape('cherry');
      } catch (err) { console.warn('樱桃小瑞生成失败：', err); }
    };
    img.onerror = () => console.warn('樱桃小瑞素材加载失败');
    img.src = 'assets/cherry.webp?v=366';
  })();

  // 7. 小花蕊：金发的浅发量，靠轮廓线起形，粉花单独点亮
  shapes.huarui = new Float32Array(shapes.tree);
  (function loadHuaruiShape() {
    const img = new Image();
    img.onload = () => {
      try {
        const s = sampleMiguEdges(img, 480, { bgBright: true, hairDensity: 0.03, eyeDensity: 0.65, magThresh: 0.42, pinkPop: true, goldHair: true, skinDensity: 0.03, bgNeutral: true });
        if (!s || !s.pts.length) return;
        const { pts, bbox } = s;
        const bH = bbox.h;
        const H_WORLD = 13.0;
        const bottomY = -3.2;
        const cx = bbox.x + bbox.w / 2, cy = bbox.y + bH / 2;
        const arr = new Float32Array(TREE_COUNT * 3);
        for (let i = 0; i < TREE_COUNT; i++) {
          const p = pts[(Math.random() * pts.length) | 0];
          const u = (p[0] - cx) / bH;
          const v = (cy - p[1]) / bH;
          arr[i * 3] = u * H_WORLD + (Math.random() - 0.5) * 0.07;
          arr[i * 3 + 1] = bottomY + (0.5 + v) * H_WORLD + (Math.random() - 0.5) * 0.07;
          const th = Math.abs(p[2]);
          const zh = 1.3 * th;
          const t = Math.random();
          arr[i * 3 + 2] = (t < 0.5 ? -1 : 1) * zh * (0.72 + 0.28 * Math.random());
        }
        shapes.huarui = arr;
        if (activeShape === 'huarui') setShape('huarui');
      } catch (err) { console.warn('小花蕊生成失败：', err); }
    };
    img.onerror = () => console.warn('小花蕊素材加载失败');
    img.src = 'assets/huarui.webp?v=366';
  })();

  // 8. 安豹：灰白毛色，靠中灰大眼 + 轮廓线 + 淡绿鼻尖起形
  shapes.anbao = new Float32Array(shapes.tree);
  (function loadAnbaoShape() {
    const img = new Image();
    img.onload = () => {
      try {
        const s = sampleMiguEdges(img, 480, {
          bgBright: true, bgNeutral: true, grayHair: true, greenPop: true,
          hairDensity: 0.008, eyeDensity: 0.12, magThresh: 0.62,
          smallRatio: 1.2, darkLum: 0.68, skinDensity: 0.022,
        });
        if (!s || !s.pts.length) return;
        const { pts, bbox } = s;
        const bH = bbox.h;
        const H_WORLD = 13.0;
        const bottomY = -3.2;
        const cx = bbox.x + bbox.w / 2, cy = bbox.y + bH / 2;
        const arr = new Float32Array(TREE_COUNT * 3);
        for (let i = 0; i < TREE_COUNT; i++) {
          const p = pts[(Math.random() * pts.length) | 0];
          const u = (p[0] - cx) / bH;
          const v = (cy - p[1]) / bH;
          arr[i * 3] = u * H_WORLD + (Math.random() - 0.5) * 0.07;
          arr[i * 3 + 1] = bottomY + (0.5 + v) * H_WORLD + (Math.random() - 0.5) * 0.07;
          const th = Math.abs(p[2]);
          const zh = 1.3 * th;
          const t = Math.random();
          arr[i * 3 + 2] = (t < 0.5 ? -1 : 1) * zh * (0.72 + 0.28 * Math.random());
        }
        shapes.anbao = arr;
        if (activeShape === 'anbao') setShape('anbao');
      } catch (err) { console.warn('安豹生成失败：', err); }
    };
    img.onerror = () => console.warn('安豹素材加载失败');
    img.src = 'assets/anbao.webp?v=366';
  })();

  // 9. 呆蜹：黑发大块 + 白脸，沿用樱桃那套黑块稀疏 + 眼睛亮圈
  shapes.daier = new Float32Array(shapes.tree);
  (function loadDaierShape() {
    const img = new Image();
    img.onload = () => {
      try {
        const s = sampleMiguEdges(img, 480, {
          bgBright: true, bgNeutral: true, hairDensity: 0.02, eyeDensity: 0.6, magThresh: 0.34,
        });
        if (!s || !s.pts.length) return;
        const { pts, bbox } = s;
        const bH = bbox.h;
        const H_WORLD = 13.2;
        const bottomY = -3.2;
        const cx = bbox.x + bbox.w / 2, cy = bbox.y + bH / 2;
        const arr = new Float32Array(TREE_COUNT * 3);
        for (let i = 0; i < TREE_COUNT; i++) {
          const p = pts[(Math.random() * pts.length) | 0];
          const u = (p[0] - cx) / bH;
          const v = (cy - p[1]) / bH;
          arr[i * 3] = u * H_WORLD + (Math.random() - 0.5) * 0.07;
          arr[i * 3 + 1] = bottomY + (0.5 + v) * H_WORLD + (Math.random() - 0.5) * 0.07;
          const th = Math.abs(p[2]);
          const zh = 1.3 * th;
          const t = Math.random();
          arr[i * 3 + 2] = (t < 0.5 ? -1 : 1) * zh * (0.72 + 0.28 * Math.random());
        }
        shapes.daier = arr;
        if (activeShape === 'daier') setShape('daier');
      } catch (err) { console.warn('呆蜹生成失败：', err); }
    };
    img.onerror = () => console.warn('呆蜹素材加载失败');
    img.src = 'assets/daier.webp?v=366';
  })();

  // 10. 火腿张：纯黑碗状短发 + 白脸大眼，蓝色小星鼻单独点亮
  shapes.huotui = new Float32Array(shapes.tree);
  (function loadHuotuiShape() {
    const img = new Image();
    img.onload = () => {
      try {
        const s = sampleMiguEdges(img, 480, {
          bgBright: true, bgNeutral: true, bluePop: true,
          hairDensity: 0.02, eyeDensity: 0.6, magThresh: 0.34,
        });
        if (!s || !s.pts.length) return;
        const { pts, bbox } = s;
        const bH = bbox.h;
        const H_WORLD = 13.2;
        const bottomY = -3.2;
        const cx = bbox.x + bbox.w / 2, cy = bbox.y + bH / 2;
        const arr = new Float32Array(TREE_COUNT * 3);
        for (let i = 0; i < TREE_COUNT; i++) {
          const p = pts[(Math.random() * pts.length) | 0];
          const u = (p[0] - cx) / bH;
          const v = (cy - p[1]) / bH;
          arr[i * 3] = u * H_WORLD + (Math.random() - 0.5) * 0.07;
          arr[i * 3 + 1] = bottomY + (0.5 + v) * H_WORLD + (Math.random() - 0.5) * 0.07;
          const th = Math.abs(p[2]);
          const zh = 1.3 * th;
          const t = Math.random();
          arr[i * 3 + 2] = (t < 0.5 ? -1 : 1) * zh * (0.72 + 0.28 * Math.random());
        }
        shapes.huotui = arr;
        if (activeShape === 'huotui') setShape('huotui');
      } catch (err) { console.warn('火腿张生成失败：', err); }
    };
    img.onerror = () => console.warn('火腿张素材加载失败');
    img.src = 'assets/huotui.webp?v=366';
  })();

  // 背景从四边泛洪抠掉；剩下的是主体。轮廓+细线→亮粒子，黑块（头发/眼睛）→暗粒子
  function sampleMiguEdges(img, targetW, opt) {
    const smallRatio = (opt && opt.smallRatio) || 0.35;
    const skinDensity = (opt && opt.skinDensity !== undefined) ? opt.skinDensity : 0.06;
    const hairDensity = (opt && opt.hairDensity) || 0.28;
    const eyeDensity = (opt && opt.eyeDensity) || 0.24;
    const magThresh = (opt && opt.magThresh) || 0.16;
    const W = targetW;
    const H = Math.max(2, Math.round(targetW * (img.height / img.width)));
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);
    const d0 = ctx.getImageData(0, 0, W, H).data;
    const lum = new Float32Array(W * H);
    for (let k = 0; k < W * H; k++) {
      lum[k] = (0.299 * d0[k * 4] + 0.587 * d0[k * 4 + 1] + 0.114 * d0[k * 4 + 2]) / 255;
    }
    // 樱桃这种高饱和红色要被单独认出来，否则它会并进黑色头发，形状就丢了
    const redMask = new Uint8Array(W * H);
    if (opt && opt.redPop) {
      for (let k = 0; k < W * H; k++) {
        const r = d0[k * 4], g = d0[k * 4 + 1];
        if (r - g > 70 && r > 120) redMask[k] = 1;
      }
    }
    // 浅金发：低饱和浅暖色，单独认出来按头发稀疏处理，否则整片头发会铺满
    const goldMask = new Uint8Array(W * H);
    if (opt && opt.goldHair) {
      for (let k = 0; k < W * H; k++) {
        const r = d0[k * 4], g = d0[k * 4 + 1], b = d0[k * 4 + 2];
        if (r > 198 && r - b > 26 && r - g > 6) goldMask[k] = 1;
      }
    }
    // 中性灰发（灰白毛色）：靠冷暖中性 + 中等亮度认出来，按头发稀疏铺
    const grayMask = new Uint8Array(W * H);
    if (opt && opt.grayHair) {
      for (let k = 0; k < W * H; k++) {
        const r = d0[k * 4], g = d0[k * 4 + 1], b = d0[k * 4 + 2];
        const nl = lum[k];
        if (Math.abs(r - g) <= 4 && Math.abs(g - b) <= 4 && nl > 0.62 && nl < 0.93) grayMask[k] = 1;
      }
    }
    // 粉色小花（发饰）同理：浅色容易混进皮肤，单独点亮一小簇
    if (opt && opt.pinkPop) {
      for (let k = 0; k < W * H; k++) {
        const r = d0[k * 4], g = d0[k * 4 + 1], b = d0[k * 4 + 2];
        if (r > 195 && r - g > 32 && b > 120 && b - g > 8) redMask[k] = 1;
      }
    }
    // 淡绿（鼻子/叶子这类小色块）也单独点亮
    if (opt && opt.greenPop) {
      for (let k = 0; k < W * H; k++) {
        const r = d0[k * 4], g = d0[k * 4 + 1], b = d0[k * 4 + 2];
        if (g > 205 && g - r > 6 && g - b > 18) redMask[k] = 1;
      }
    }
    // 淡蓝（小星星鼻这类点缀）
    if (opt && opt.bluePop) {
      for (let k = 0; k < W * H; k++) {
        const r = d0[k * 4], g = d0[k * 4 + 1], b = d0[k * 4 + 2];
        if (b > 190 && b - r > 30 && g > 170) redMask[k] = 1;
      }
    }
    // 1) 取主体：线稿用「黑线当墙 + 四边泛洪」；彩图没有包边，直接按亮度抠主体
    const mask = new Uint8Array(W * H);
    if (opt && opt.bgBright) {
      // 彩图：只把「接近纯白」的当背景，脸色（0.96 左右）要保住
      const bgm = new Uint8Array(W * H);
      const st0 = [];
      const seed0 = (x, y) => {
        const i = y * W + x;
        if (bgm[i]) return;
        const k = i * 4;
        const cr = d0[k], cg = d0[k + 1], cb = d0[k + 2];
        let isBg;
        if (opt && opt.bgNeutral) {
          // 白底稿要么纯白要么中性灰 254；身体/脸是暖白（通道之间有差），不能当背景吃掉
          const neutral = Math.abs(cr - cg) <= 3 && Math.abs(cg - cb) <= 3 && Math.abs(cr - cb) <= 3;
          isBg = neutral && cr >= 249 && cg >= 249 && cb >= 249;
        } else {
          isBg = cr > 250 && cg > 250 && cb > 250;
        }
        if (isBg) { bgm[i] = 1; st0.push(i); }
      };
      for (let x = 0; x < W; x++) { seed0(x, 0); seed0(x, H - 1); }
      for (let y = 0; y < H; y++) { seed0(0, y); seed0(W - 1, y); }
      while (st0.length) {
        const p = st0.pop(), px = p % W, py = (p - px) / W;
        if (px > 0) seed0(px - 1, py);
        if (px < W - 1) seed0(px + 1, py);
        if (py > 0) seed0(px, py - 1);
        if (py < H - 1) seed0(px, py + 1);
      }
      const fg = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) if (!bgm[i]) fg[i] = 1;
      const seen = new Int32Array(W * H).fill(-1);
      const lab = new Int32Array(W * H).fill(-1);
      let cur = 0, bestLab = -1, bestN = 0;
      const stack = [];
      for (let s = 0; s < W * H; s++) {
        if (!fg[s] || seen[s] >= 0) continue;
        cur++; let n = 0;
        seen[s] = cur; lab[s] = cur; stack.length = 0; stack.push(s);
        while (stack.length) {
          const p = stack.pop(); n++;
          const px = p % W, py = (p - px) / W;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = px + dx, ny = py + dy;
              if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
              const q = ny * W + nx;
              if (fg[q] && seen[q] < 0) { seen[q] = cur; lab[q] = cur; stack.push(q); }
            }
          }
        }
        if (n > bestN) { bestN = n; bestLab = cur; }
      }
      for (let i = 0; i < W * H; i++) if (lab[i] === bestLab) mask[i] = 1;
    } else {
      const wall = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) if (lum[i] < 0.45) wall[i] = 1;
      for (let k = 0; k < 2; k++) {
        const b = new Uint8Array(W * H);
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const i = y * W + x;
            if (wall[i] || wall[i - 1] || wall[i + 1] || wall[i - W] || wall[i + W]) b[i] = 1;
          }
        }
        wall.set(b);
      }
      const bg = new Uint8Array(W * H);
      const st = [];
      const seed = (x, y) => {
        const i = y * W + x;
        if (!bg[i] && !wall[i]) { bg[i] = 1; st.push(i); }
      };
      for (let x = 0; x < W; x++) { seed(x, 0); seed(x, H - 1); }
      for (let y = 0; y < H; y++) { seed(0, y); seed(W - 1, y); }
      while (st.length) {
        const p = st.pop(), px = p % W, py = (p - px) / W;
        if (px > 0) seed(px - 1, py);
        if (px < W - 1) seed(px + 1, py);
        if (py > 0) seed(px, py - 1);
        if (py < H - 1) seed(px, py + 1);
      }
      for (let i = 0; i < W * H; i++) if (!bg[i]) mask[i] = 1;
    }
    let minX = W, maxX = 0, minY = H, maxY = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!mask[y * W + x]) continue;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    if (maxX <= minX) return null;
    // 2) 距离变换：得到每个主体像素离轮廓多远（决定厚度和“是不是线”）
    const INF = 1e6;
    const dist = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) dist[i] = mask[i] ? INF : 0;
    const rel = (i, j, w) => Math.min(dist[i], dist[j] + w);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!mask[i]) continue;
        if (x > 0) dist[i] = rel(i, i - 1, 1);
        if (y > 0) { dist[i] = rel(i, i - W, 1); if (x > 0) dist[i] = rel(i, i - W - 1, 1.41); if (x < W - 1) dist[i] = rel(i, i - W + 1, 1.41); }
      }
    }
    for (let y = H - 1; y >= 0; y--) {
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (!mask[i]) continue;
        if (x < W - 1) dist[i] = rel(i, i + 1, 1);
        if (y < H - 1) { dist[i] = rel(i, i + W, 1); if (x < W - 1) dist[i] = rel(i, i + W + 1, 1.41); if (x > 0) dist[i] = rel(i, i + W - 1, 1.41); }
      }
    }
    let maxD = 1;
    for (let i = 0; i < W * H; i++) if (dist[i] > maxD && dist[i] < INF) maxD = dist[i];
    // 3) 黑块（开运算掉细线）：只剩头发、眼睛这种大色块
    const dark0 = new Uint8Array(W * H);
    const darkLum = (opt && opt.darkLum) ? opt.darkLum : 0.55;
    for (let i = 0; i < W * H; i++) if (mask[i] && lum[i] < darkLum) dark0[i] = 1;
    const erode = (src, n) => {
      let a = src;
      for (let k = 0; k < n; k++) {
        const b = new Uint8Array(W * H);
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const i = y * W + x;
            if (a[i] && a[i - 1] && a[i + 1] && a[i - W] && a[i + W]) b[i] = 1;
          }
        }
        a = b;
      }
      return a;
    };
    const dilate = (src, n) => {
      let a = src;
      for (let k = 0; k < n; k++) {
        const b = new Uint8Array(W * H);
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const i = y * W + x;
            if (a[i] || a[i - 1] || a[i + 1] || a[i - W] || a[i + W]) b[i] = 1;
          }
        }
        a = b;
      }
      return a;
    };
    const solid = dilate(erode(dark0, 5), 5);
    const atL = (x, y) => lum[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
    // 黑块按面积分大小：最大块是头发（给体积），其余小块是眼珠/嘴，贴前表面才不会糊
    const label = new Uint8Array(W * H);
    const areas = [];
    let bestArea = 0;
    for (let sy = 0; sy < H; sy++) {
      for (let sx = 0; sx < W; sx++) {
        const si = sy * W + sx;
        if (!solid[si] || label[si]) continue;
        const id = areas.length + 1;
        let area = 0;
        const q = [si];
        label[si] = id;
        while (q.length) {
          const p0 = q.pop(), px = p0 % W, py = (p0 - px) / W;
          area++;
          if (px > 0 && !label[p0 - 1] && solid[p0 - 1]) { label[p0 - 1] = id; q.push(p0 - 1); }
          if (px < W - 1 && !label[p0 + 1] && solid[p0 + 1]) { label[p0 + 1] = id; q.push(p0 + 1); }
          if (py > 0 && !label[p0 - W] && solid[p0 - W]) { label[p0 - W] = id; q.push(p0 - W); }
          if (py < H - 1 && !label[p0 + W] && solid[p0 + W]) { label[p0 + W] = id; q.push(p0 + W); }
        }
        areas.push(area);
        if (area > bestArea) bestArea = area;
      }
    }
    const isSmallBlk = new Uint8Array(areas.length + 1);
    for (let k = 0; k < areas.length; k++) isSmallBlk[k + 1] = areas[k] < bestArea * smallRatio ? 1 : 0;
    const pts = [];
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!mask[i]) continue;
        const d = dist[i] >= INF ? 0 : dist[i];
        const thick = Math.min(1, Math.sqrt(d / (maxD * 0.55)));
        const gx = (atL(x + 1, y - 1) + 2 * atL(x + 1, y) + atL(x + 1, y + 1))
                 - (atL(x - 1, y - 1) + 2 * atL(x - 1, y) + atL(x - 1, y + 1));
        const gy = (atL(x - 1, y + 1) + 2 * atL(x, y + 1) + atL(x + 1, y + 1))
                 - (atL(x - 1, y - 1) + 2 * atL(x, y - 1) + atL(x + 1, y - 1));
        const mag = Math.sqrt(gx * gx + gy * gy);
        if (redMask[i]) {
          // 樱桃发饰：高饱和红块整块点亮，贴在前表面一层，形状才读得出来
          if (Math.random() < 0.92) pts.push([x, y, -0.55]);
          continue;
        }
        if (mag > magThresh) {
          // 明暗交界（眼线、睫毛、嘴、发际线）：贴在前表面，正面才清楚
          if (Math.random() < 0.9) pts.push([x, y, -(0.3 + 0.7 * thick)]);
        } else if (d <= 1.5) {
          // 外轮廓：整圈亮线，头型、耳朵、脖子边缘靠它立住
          if (Math.random() < 0.95) pts.push([x, y, -0.05]);
        } else if (solid[i]) {
          // 头发给体积；眼睛这类小块薄薄一层，不然会被前后点盖糊
          if (isSmallBlk[label[i]]) {
            if (Math.random() < eyeDensity) pts.push([x, y, -(0.35 + 0.65 * thick)]);
          } else if (Math.random() < hairDensity) {
            pts.push([x, y, 0.35 + 0.65 * thick]);
          }
        } else if (goldMask[i] || grayMask[i]) {
          if (Math.random() < hairDensity) pts.push([x, y, 0.35 + 0.65 * thick]);
        } else if (Math.random() < skinDensity) {
          // 皮肤：薄薄铺在前表面，留空才有线稿的通透
          pts.push([x, y, -0.8 * thick]);
        }
      }
    }
    return { pts, bbox: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } };
  }
  const curPos = new Float32Array(shapes.tree);
  let targetPos = shapes.tree;
  const treeGeo = new THREE.BufferGeometry();
  treeGeo.setAttribute('position', new THREE.BufferAttribute(curPos, 3));
  treeGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TREE_COUNT * 3), 3));
  const treeSizes = Float32Array.from({ length: TREE_COUNT }, (_, i) => {
    const isDeco = i >= shapes.decoStart && i < shapes.decoStart + shapes.decoCount;
    if (isDeco) return 3.2 + Math.random() * 1.5;          // 音符与谱线：更细更实，字形清晰
    return shapes.isAccent[i] > 0.7 ? (4.6 + Math.random() * 4.2) : (1.55 + Math.random() * 1.95);
  });
  const treePhases = Float32Array.from({ length: TREE_COUNT }, () => Math.random() * Math.PI * 2);
  treeGeo.setAttribute('aSize', new THREE.BufferAttribute(treeSizes, 1));
  treeGeo.setAttribute('aPhase', new THREE.BufferAttribute(treePhases, 1));
  treeGeo.setAttribute('aBirth', new THREE.BufferAttribute(shapes.births, 1));
  treeGeo.setAttribute('aHeight', new THREE.BufferAttribute(shapes.heights, 1));
  treeGeo.setAttribute('aAccent', new THREE.BufferAttribute(shapes.isAccent, 1));

  const treeMat = new THREE.ShaderMaterial({
    vertexShader: TREE_SAND_VERT, fragmentShader: TREE_SAND_FRAG,
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: dpr }, uGrow: { value: 0 }, uSweep: { value: 0 }, uSpread: { value: 0 }, uBeat: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.NormalBlending, vertexColors: true,
  });
  root.add(new THREE.Points(treeGeo, treeMat));
  window.__scene = scene; window.__root = root;

  // 树底堆放的礼物盒：同样是细碎钻粒子，靠棱线和缎带勾出形体
  const giftData = (() => {
    const P = [], C = [], S = [], PH = [], BI = [], HH = [], AC = [];
    const pal = THEMES.emerald.treeColors;
    const cBody = new THREE.Color(pal[0]).lerp(new THREE.Color('#ffffff'), 0.46);
    const cEdge = new THREE.Color('#eafff6');
    const cRib = new THREE.Color('#ffd98a');
    const BOTTOM = TREE_BASE_Y + 0.45;
    function add(x, y, z, col, size, accent) {
      P.push(x, y, z);
      C.push(col.r, col.g, col.b);
      S.push(size);
      PH.push(Math.random() * Math.PI * 2);
      BI.push(0.80 + Math.random() * 0.13);
      HH.push(1.25);              // 礼物不参与落定扫光，避免开场整片闪一下
      AC.push(accent);
    }
    function box(cx, cz, s, rot, baseY) {
      const hx = s * 0.5, hz = s * 0.5, hy = s * 0.40;
      const cy = baseY + hy;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const tr = (lx, ly, lz) => [cx + lx * cs - lz * sn, cy + ly, cz + lx * sn + lz * cs];
      const V = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) V.push([sx * hx, sy * hy, sz * hz]);
      const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
      // 12 条棱：粒子密一点，盒子的轮廓才立得住
      for (const [a, b] of E) {
        const p0 = V[a], p1 = V[b];
        for (let i = 0; i <= 26; i++) {
          const t = i / 26;
          const w = tr(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t);
          add(w[0], w[1], w[2], cEdge, 4.2 + Math.random() * 1.9, 0.9);
        }
      }
      // 缎带：顶面十字 + 四个侧面竖带
      const ribW = s * 0.09;
      for (let i = 0; i <= 14; i++) {
        const t = -1 + i / 7;
        for (const off of [-ribW, ribW]) {
          let w = tr(t * hx, hy, off); add(w[0], w[1], w[2], cRib, 5.0 + Math.random() * 1.5, 0.95);
          w = tr(off, hy, t * hz); add(w[0], w[1], w[2], cRib, 5.0 + Math.random() * 1.5, 0.95);
        }
      }
      for (const sz of [-1, 1]) {
        for (let i = 0; i <= 10; i++) {
          const t = -1 + i / 5;
          for (const off of [-ribW, ribW]) {
            const w = tr(off, t * hy, sz * hz);
            add(w[0], w[1], w[2], cRib, 4.6 + Math.random() * 1.4, 0.95);
          }
        }
      }
      for (const sx of [-1, 1]) {
        for (let i = 0; i <= 10; i++) {
          const t = -1 + i / 5;
          for (const off of [-ribW, ribW]) {
            const w = tr(sx * hx, t * hy, off);
            add(w[0], w[1], w[2], cRib, 4.6 + Math.random() * 1.4, 0.95);
          }
        }
      }
      // 面上稀疏碎钻，让盒子有体积感
      for (let i = 0; i < 150; i++) {
        const side = Math.floor(Math.random() * 6);
        let l;
        if (side === 0) l = [(Math.random() * 2 - 1) * hx, hy, (Math.random() * 2 - 1) * hz];
        else if (side === 1) l = [(Math.random() * 2 - 1) * hx, -hy, (Math.random() * 2 - 1) * hz];
        else if (side === 2) l = [hx, (Math.random() * 2 - 1) * hy, (Math.random() * 2 - 1) * hz];
        else if (side === 3) l = [-hx, (Math.random() * 2 - 1) * hy, (Math.random() * 2 - 1) * hz];
        else if (side === 4) l = [(Math.random() * 2 - 1) * hx, (Math.random() * 2 - 1) * hy, hz];
        else l = [(Math.random() * 2 - 1) * hx, (Math.random() * 2 - 1) * hy, -hz];
        const w = tr(l[0], l[1], l[2]);
        add(w[0], w[1], w[2], cBody, 2.2 + Math.random() * 1.3, 0.24);
      }
      return hy * 2;
    }
    // 都放在树的前半圈（z 为正＝朝向镜头），避开树裙和银河环最密的区域
    // 随手堆的感觉：左边三只挤成一簇，右边两只，中间再散落两只，大小也不一样
    // 三堆：左边一大簇、右边一小簇、后面一小簇，数量和高低都不一样
    const specs = [
      [-4.55, 3.55, 1.92, 0.42],
      [-5.40, 2.25, 1.34, -0.55],
      [-3.85, 1.65, 1.02, 0.62],
      [4.90, 3.15, 1.74, -0.40],
      [5.80, 2.00, 1.12, 0.55],
      [-1.55, -4.05, 1.42, 0.30],
      [-2.90, -3.25, 1.05, -0.44],
    ];
    const tops = [];
    for (const [x, z, s, r] of specs) tops.push([x, z, s, r, box(x, z, s, r, BOTTOM)]);
    // 左边那簇和右边各压一个小盒
    for (const k of [0, 3, 5]) {
      const [x, z, s, r, h] = tops[k];
      box(x + 0.18 * s, z - 0.12 * s, s * 0.58, r + 0.42, BOTTOM + h);
    }
    return { P: new Float32Array(P), C: new Float32Array(C), S: new Float32Array(S), PH: new Float32Array(PH), BI: new Float32Array(BI), HH: new Float32Array(HH), AC: new Float32Array(AC), n: S.length };
  })();

  const giftGeo = new THREE.BufferGeometry();
  giftGeo.setAttribute('position', new THREE.BufferAttribute(giftData.P, 3));
  giftGeo.setAttribute('color', new THREE.BufferAttribute(giftData.C, 3));
  giftGeo.setAttribute('aSize', new THREE.BufferAttribute(giftData.S, 1));
  giftGeo.setAttribute('aPhase', new THREE.BufferAttribute(giftData.PH, 1));
  giftGeo.setAttribute('aBirth', new THREE.BufferAttribute(giftData.BI, 1));
  giftGeo.setAttribute('aHeight', new THREE.BufferAttribute(giftData.HH, 1));
  giftGeo.setAttribute('aAccent', new THREE.BufferAttribute(giftData.AC, 1));
  const giftPoints = new THREE.Points(giftGeo, treeMat);
  giftPoints.frustumCulled = false;
  root.add(giftPoints);   // 跟着树一起转

  // 3. 两条极纤细流光银丝
  const ribbonMat1 = new THREE.LineBasicMaterial({ color: 0xe6f5ff, transparent: true, opacity: 0.3 });
  const ribbonMat2 = new THREE.LineBasicMaterial({ color: 0xb7e4ff, transparent: true, opacity: 0.16 });
  const ribbonGeo1 = buildSpiralRibbonGeometry(5.5, 0, 1.035, 420);
  const ribbonGeo2 = buildSpiralRibbonGeometry(3.8, Math.PI, 1.07, 420);
  const ribbon1 = new THREE.Line(ribbonGeo1, ribbonMat1);
  const ribbon2 = new THREE.Line(ribbonGeo2, ribbonMat2);
  root.add(ribbon1, ribbon2);

  // 4. 动态满钻雪花相框小吊坠（支持 0 张空相册、文件夹自动扫图、网页随时多选追加）
  const photoGroup = new THREE.Group();
  root.add(photoGroup);
  let photoMeshes = [];
  let photos = [];
  const loader = new THREE.TextureLoader();

  // —— 相框贴图：先缩到小尺寸再上传显存 ——
  // 以前 120 张两三千像素的原图一起丢给 GPU，iPhone 上贴图直接爆掉，整树变成灰白方块。
  // 现在客户端先把长边缩到 384（手机）/ 720（电脑），并限制同时解码的数量。
  const TEX_MAX_SIDE = (window.innerWidth <= 760 ? 384 : 720);
  const TEX_CONCURRENCY = 4;
  let texQueue = [];
  let texActive = 0;
  let texToken = 0;

  function cancelTexJobs() {
    texToken += 1;
    texQueue = [];
  }

  function blobToImage(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
      img.src = url;
    });
  }

  async function decodeSmall(url) {
    const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!resp.ok) throw new Error(`http ${resp.status}`);
    const blob = await resp.blob();
    let src = null;
    try {
      src = await createImageBitmap(blob);
    } catch {
      src = await blobToImage(blob);      // Safari 走这里也能解 HEIC
    }
    const sw = src.width || src.naturalWidth;
    const sh = src.height || src.naturalHeight;
    if (!sw || !sh) throw new Error('empty image');
    const scale = Math.min(1, TEX_MAX_SIDE / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(src, 0, 0, w, h);
    if (src.close) src.close();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }

  function pumpTexQueue() {
    while (texActive < TEX_CONCURRENCY && texQueue.length) {
      const job = texQueue.shift();
      if (job.token !== texToken) continue;
      texActive += 1;
      decodeSmall(job.url)
        .then((tex) => {
          if (job.token === texToken) job.onReady(tex);
          else tex.dispose();
        })
        .catch(() => { if (job.token === texToken) job.onFail(); })
        .finally(() => { texActive -= 1; pumpTexQueue(); });
    }
  }

  function loadSmallTexture(url, onReady, onFail) {
    texQueue.push({ url, token: texToken, onReady, onFail });
    pumpTexQueue();
  }
  // 树上相框：现场用 canvas 画一圈极细的祖母绿边框（比旧满钻框细得多，缩小后仍看得见）
  function makeEmeraldFrameTexture() {
    const W = 256, H = Math.round(W * 878 / 622);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const rrect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };
    const BW = 10;                      // 细框边宽（像素）
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#9dffdf');
    g.addColorStop(0.28, '#35dca8');
    g.addColorStop(0.55, '#0f9a70');
    g.addColorStop(0.8, '#40e6b4');
    g.addColorStop(1, '#a8ffe0');
    ctx.fillStyle = g;
    rrect(0, 0, W, H, 12); ctx.fill();
    // 中间掏空，只留细边
    ctx.globalCompositeOperation = 'destination-out';
    rrect(BW, BW, W - BW * 2, H - BW * 2, 9); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // 内沿一道亮线
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ccfff0';
    rrect(BW + 1.2, BW + 1.2, W - BW * 2 - 2.4, H - BW * 2 - 2.4, 8); ctx.stroke();
    // 四角小钻
    ctx.fillStyle = '#e8fff8';
    [[BW / 2, BW / 2], [W - BW / 2, BW / 2], [BW / 2, H - BW / 2], [W - BW / 2, H - BW / 2]].forEach(([cx, cy]) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 4.2); ctx.lineTo(cx + 4.2, cy); ctx.lineTo(cx, cy + 4.2); ctx.lineTo(cx - 4.2, cy); ctx.closePath(); ctx.fill();
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }
  const realFrameTex = makeEmeraldFrameTexture();
  let photosVisible = true;
  let hiddenPhotoIdx = -1;

  const FRAME_ASPECT = 622 / 878;
  function rebuildPhotos(newList) {
    cancelTexJobs();
    // 清理旧挂件释放显存
    while (photoGroup.children.length) {
      const cg = photoGroup.children[0];
      cg.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (obj.material.map && obj.material.map !== realFrameTex) obj.material.map.dispose();
          obj.material.dispose();
        }
      });
      photoGroup.remove(cg);
    }
    photoMeshes = [];
    photos = Array.isArray(newList) ? newList : [];   // 全量：左栏「我挂的照片」列表靠它，不能砍
    // 树上相框数量上限：651 张全挂会下载近 1GB 原图、GPU 也扛不住
    const FRAME_CAP = window.innerWidth <= 760 ? 150 : 240;
    let renderList = photos;
    if (photos.length > FRAME_CAP) {
      const mine = photos.filter((p) => p && p._mine);
      const rest = photos.filter((p) => !(p && p._mine));
      const keepMine = mine.slice(-Math.min(mine.length, Math.floor(FRAME_CAP * 0.5)));
      const remain = Math.max(0, FRAME_CAP - keepMine.length);
      const picked = rest.length <= remain ? rest
        : Array.from({ length: remain }, (_, k) => rest[Math.round((k * (rest.length - 1)) / Math.max(1, remain - 1))]);
      const keep = new Set(keepMine);
      picked.forEach((p) => keep.add(p));
      renderList = photos.filter((p) => keep.has(p));
    }
    const total = renderList.length;
    if (!total) return;

    renderList.forEach((item, idx) => {
      const t = total === 1 ? 0.45 : (0.08 + (idx / (total - 1)) * 0.78);
      const y = TREE_BASE_Y + t * TREE_HEIGHT;
      const r = (1 - t) * TREE_BASE_R + 0.44;
      const angle = idx * 2.39996 + 0.5;
      // 每张照片大小都随机（0.68~1.0 倍），最大就是原来这一档，不会更大
      const sizeJitter = 0.80 + Math.random() * 0.20;
      const baseSize = PHOTO_SIZES[idx % PHOTO_SIZES.length] * sizeJitter * (1.12 - t * 0.28);

      const fh = baseSize * 1.38;
      const fw = fh * FRAME_ASPECT;
      const pw = fw * 0.9219;   // 细框内窗（canvas 256 宽、边宽 10px）
      const ph = fh * 0.9446;
      const boxAsp = pw / ph;

      const cardGroup = new THREE.Group();
      cardGroup.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      cardGroup.scale.setScalar(introTime >= LEAD_END ? 1.0 : 0.001);

      const rimMat = new THREE.MeshBasicMaterial({ map: realFrameTex, transparent: true, alphaTest: 0.03, depthWrite: false });
      const rimMesh = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), rimMat);
      rimMesh.position.z = 0.014;

      const picMat = new THREE.MeshBasicMaterial({ color: 0xdddddd });
      const picMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), picMat);
      picMesh.position.set(0, 0, 0.004);
      picMesh.userData = { photoIndex: idx, item };
      rimMesh.userData = { photoIndex: idx, item };
      cardGroup.add(picMesh, rimMesh);

      const applyTex = (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const img = tex.image;
        if (img?.width && img?.height) {
          const imgAsp = img.width / img.height;
          if (imgAsp > boxAsp) {
            tex.repeat.set(boxAsp / imgAsp, 1);
            tex.offset.set((1 - boxAsp / imgAsp) / 2, 0);
          } else {
            tex.repeat.set(1, imgAsp / boxAsp);
            tex.offset.set(0, (1 - imgAsp / boxAsp) / 2);
          }
        }
        picMat.color.setRGB(0.92, 0.92, 0.92);
        picMat.map = tex;
        picMat.needsUpdate = true;
      };
      const useThumb = !!(item.thumbUrl && item.thumbUrl !== item.url);
      const fallbackChain = () => {
        // 小图解码失败：退回原来的直接贴图（少量 HEIC 仍可能只剩灰底，但不影响整棵树）
        if (item.fallbackUrl) {
          loadSmallTexture(item.fallbackUrl, applyTex, () => {
            loader.load(item.url, (tex) => applyTex(tex), undefined, () => {});
          });
        } else {
          loader.load(item.url, (tex) => applyTex(tex), undefined, () => {});
        }
      };
      // 树上只加载缩略图；点开看大图（polaroid 弹窗）仍用原图 url
      loadSmallTexture(useThumb ? item.thumbUrl : item.url, applyTex,
        useThumb ? () => loadSmallTexture(item.url, applyTex, fallbackChain) : fallbackChain);

      const nebAng = idx * 2.39996, nebR = 6.8 + (idx % 3) * 2.0;
      cardGroup.userData = {
        heightNorm: t,
        tilt: ((idx % 5) - 2) * 0.045,
        treePos: cardGroup.position.clone(),
        nebulaPos: new THREE.Vector3(Math.cos(nebAng) * nebR, -1.5 + t * 9.5, Math.sin(nebAng) * nebR),
      };
      photoGroup.add(cardGroup);
      photoMeshes.push(picMesh, rimMesh);
    });
  }

  // 主题、形态与开场导演状态机
  let activeTheme = 'emerald', activeShape = 'tree', introTime = 0, introLandedBurst = false;
  // 开场运镜：与树的长势同步，近景一路拉到远景
  const DOLLY_NEAR = 0.72, DOLLY_LIFT = 1.25;

  function replayIntro() {
    introTime = 0;
    introLandedBurst = false;
    bands.reset();
    treeMat.uniforms.uGrow.value = 0;
    treeMat.uniforms.uSweep.value = 0;
    seaMat.uniforms.uSeaReveal.value = 0;
    seaMat.uniforms.uPulseR.value = 0;
    ribbonGeo1.setDrawRange(0, 0);
    ribbonGeo2.setDrawRange(0, 0);
    veil.update(0, 0);
    effects.resetTrail();
    photoGroup.children.forEach((cg) => cg.scale.setScalar(0.001));
    if (activeShape !== 'tree') setShape('tree');
  }

  function setTheme(key) {
    if (!THEMES[key]) return;
    activeTheme = key;
    const th = THEMES[key];
    document.documentElement.style.setProperty('--bg-top', th.bgTop);
    document.documentElement.style.setProperty('--bg-mid', th.bgMid);
    document.documentElement.style.setProperty('--bg-bot', th.bgBot);
    document.documentElement.style.setProperty('--accent', th.accent);
    document.documentElement.style.setProperty('--title-glow', th.titleGlow);
    const arcStop = document.getElementById('arcStopMid');
    if (arcStop) arcStop.setAttribute('stop-color', th.accent);
    scene.background.set(th.sceneBg);
    scene.fog.color.set(th.sceneBg);

    ribbonMat1.color.set(th.ribbonColor);
    ribbonMat2.color.set(th.accent);
    veil.setTheme(th);
    polaris.setTheme(th);
    diamondSnow.setTheme(th);
    effects.setEffectTheme(key, th);

    const tc = new THREE.Color();
    const colAttr = treeGeo.attributes.color;
    const dS = shapes.decoStart, dE = shapes.decoStart + shapes.decoCount;
    for (let i = 0; i < TREE_COUNT; i++) {
      // 音符与谱线用最亮的一档冷白，从树身里"跳"出来但不改风格
      tc.set(i >= dS && i < dE ? '#ffffff' : th.treeColors[i % th.treeColors.length]);
      colAttr.setXYZ(i, tc.r, tc.g, tc.b);
    }
    colAttr.needsUpdate = true;

    const gcol = giftGeo.attributes.color;
    const gRib = new THREE.Color('#ffe9b8');
    const gBody = new THREE.Color(th.treeColors[0]).lerp(new THREE.Color('#ffffff'), 0.08);
    const gEdge = new THREE.Color(th.treeColors[1 % th.treeColors.length]).lerp(new THREE.Color('#ffffff'), 0.45);
    for (let i = 0; i < giftData.n; i++) {
      const a = giftData.AC[i];
      tc.copy(a > 0.5 ? gRib : (a > 0.1 ? gEdge : gBody));
      gcol.setXYZ(i, tc.r, tc.g, tc.b);
    }
    gcol.needsUpdate = true;

    const cDeep = new THREE.Color(th.seaDeep), cMid = new THREE.Color(th.seaMid), cCrest = new THREE.Color(th.seaCrest);
    const seaCol = seaGeo.attributes.color;
    for (let i = 0; i < SEA_COUNT; i++) {
      const w = seaData.crestWeights[i];
      if (w < 0.55) tc.copy(cDeep).lerp(cMid, w / 0.55);
      else tc.copy(cMid).lerp(cCrest, (w - 0.55) / 0.45);
      seaCol.setXYZ(i, tc.r, tc.g, tc.b);
    }
    seaCol.needsUpdate = true;
  }

  function setShape(key) {
    window.__dbgSetShape = (window.__dbgSetShape || []); window.__dbgSetShape.push(key + ':' + (shapes[key] ? 'has' : 'none'));
    if (!shapes[key]) return;
    activeShape = key;
    giftPoints.visible = key === 'tree';
    targetPos = shapes[key];
    // 咪菇/樱桃是逐点线稿，慢慢过渡会先变成两片竖条，直接瞬移到位更稳
    if ((key === 'migu' || key === 'cherry' || key === 'huarui' || key === 'anbao' || key === 'daier' || key === 'huotui') && shapes[key]) {
      curPos.set(shapes[key]);
      treeGeo.attributes.position.array.set(shapes[key]);
      treeGeo.attributes.position.needsUpdate = true;
    }
    const isTree = key === 'tree';
    ribbon1.visible = isTree;
    ribbon2.visible = isTree;
    veil.group.visible = isTree;
    polaris.group.visible = isTree;
    photoGroup.visible = (key === 'migu' || key === 'cherry' || key === 'huarui' || key === 'anbao' || key === 'daier' || key === 'huotui') ? false : photosVisible;
    if (!isTree && introTime < LEAD_END) {
      introTime = LEAD_END + 1.5;
      treeMat.uniforms.uGrow.value = 1;
      seaMat.uniforms.uSeaReveal.value = 1;
      effects.updateLeadStar(1, false, 0, false);
    }
    // 咪菇是线稿，正对镜头才看得清：自动摆正并暂停自转
    if (key === 'migu' || key === 'cherry' || key === 'huarui' || key === 'anbao' || key === 'daier' || key === 'huotui') {
      ctrl.targetRotY = Math.round(ctrl.rotY / (Math.PI * 2)) * Math.PI * 2;
      ctrl.targetRotX = 0.02;
    }
    setTheme(activeTheme);
  }

  // 咪菇配色：黑块（头发、眼珠）压成近黑，其余沿用主题色，黑白分明
  function paintMiguColors() {
    const colAttr = treeGeo.attributes.color;
    const flags = shapes.miguDark;
    const th = THEMES[activeTheme] || THEMES.emerald;
    if (!flags || !th) return;
    const base = new THREE.Color(th.treeColors[0]);
    const darkC = new THREE.Color(0.015, 0.025, 0.025);
    const lightC = new THREE.Color(0.90, 1.0, 0.95).lerp(base, 0.22);
    for (let i = 0; i < TREE_COUNT; i++) {
      const c = flags[i] ? darkC : lightC;
      colAttr.setXYZ(i, c.r, c.g, c.b);
    }
    colAttr.needsUpdate = true;
  }

  function setPhotosVisible(v) { photosVisible = v; photoGroup.visible = v; }
  function setPhotoHiddenIndex(idx) { hiddenPhotoIdx = idx; }

  // 算出树上第 idx 张照片在屏幕中心坐标系下的实时偏移像素（供 360° 旋飞出入使用）
  const projVec = new THREE.Vector3();
  function getPhotoScreenOffset(idx) {
    const cg = photoGroup.children[idx];
    if (!cg) return { dx: 0, dy: 80 };
    root.updateMatrixWorld();
    cg.getWorldPosition(projVec);
    projVec.project(camera);
    return {
      dx: projVec.x * (window.innerWidth * 0.5),
      dy: -projVec.y * (window.innerHeight * 0.5),
    };
  }

  setTheme('emerald');
  replayIntro();

  // 竖屏手机视野更窄：按宽高比自动拉远镜头，保证整棵树和树顶爱心完整入画
  const BASE_ZOOM = 30.2;
  function fitZoom() {
    const h = window.innerHeight;
    const aspect = window.innerWidth / h;
    let k = 1;
    if (aspect < 1) {
      // 竖屏：横向视野更窄，按宽高比拉远
      k = Math.min(1.42, Math.max(1, Math.pow(1 / aspect, 0.45)));
    } else if (h < 600) {
      // 横屏矮屏（手机横置）：纵向留白被压扁，稍微退远一点给标题与按钮让位
      k = Math.min(1.14, Math.max(1, Math.pow(600 / h, 0.45)));
    }
    return BASE_ZOOM * k;
  }

  const ctrl = {
    rotY: 0, rotX: 0.02, targetRotY: 0, targetRotX: 0.02,
    dragging: false, lastTurnAt: 0, character: false,
    zoom: fitZoom(), targetZoom: fitZoom(), baseZoom: fitZoom(), autoSpin: true,
    beat: 0, bass: 0, mid: 0, treble: 0,
  };
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  window.__ctrl = ctrl;
  function hitTestPhoto(clientX, clientY) {
    if (!photosVisible) return false;
    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(photoMeshes, false);
    if (hits.length && hits[0].object.userData.photoIndex !== undefined) {
      onPhotoClick(hits[0].object.userData.photoIndex);
      return true;
    }
    return false;
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    ctrl.baseZoom = fitZoom();
    ctrl.targetZoom = ctrl.baseZoom;
    bands.resize();
  });

  let prevTargetRotY = 0, spinSpeed = 0, seaSpread = 0;
  const invRootQuat = new THREE.Quaternion();
  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;
    introTime += dt;

    treeMat.uniforms.uTime.value = elapsed;
    treeMat.uniforms.uBeat.value = ctrl.beat;
    seaMat.uniforms.uTime.value = elapsed;
    seaMat.uniforms.uBass.value = ctrl.bass;
    seaMat.uniforms.uMid.value = ctrl.mid;
    seaMat.uniforms.uTreble.value = ctrl.treble;

    // 1. 银河星海从容旋转绽开（0 ~ 3.8s）
    const seaRaw = Math.min(1, introTime / SEA_DUR);
    seaMat.uniforms.uSeaReveal.value = seaRaw * seaRaw * (3 - 2 * seaRaw);

    // 2. 领航星优雅缓慢螺旋上升（1.6s ~ 9.4s）→ 落定树顶碎钻北极星绽放
    let grow = 0, starOpacity = 0, starScale = 0.001;
    if (introTime < LEAD_START) {
      const pre = Math.max(0, (introTime - 0.8) / (LEAD_START - 0.8));
      effects.updateLeadStar(0, pre > 0.01, pre, pre > 0.5 && Math.random() < 0.35);
    } else if (introTime < LEAD_END) {
      const p = (introTime - LEAD_START) / LEAD_DUR;
      grow = 0.25 * p + 0.75 * (0.5 - 0.5 * Math.cos(p * Math.PI));
      treeMat.uniforms.uGrow.value = grow;
      ribbonGeo1.setDrawRange(0, Math.floor(grow * 421));
      ribbonGeo2.setDrawRange(0, Math.floor(Math.max(0, grow - 0.06) / 0.94 * 421));
      effects.updateLeadStar(grow, true, 1.0, true);
    } else {
      grow = 1.0;
      treeMat.uniforms.uGrow.value = 1.0;
      ribbonGeo1.setDrawRange(0, 421);
      ribbonGeo2.setDrawRange(0, 421);
      const after = introTime - LEAD_END;
      if (!introLandedBurst && activeShape === 'tree') {
        introLandedBurst = true;
        effects.emitSparkBurst(0, TREE_BASE_Y + TREE_HEIGHT + 0.62, 0, 95, 1.65, 0.3);
        effects.fireRingBurst(0, TREE_BASE_Y + TREE_HEIGHT + 0.62, 0);
      }
      const leadFade = Math.max(0, 1 - after / 0.65);
      effects.updateLeadStar(1.0, leadFade > 0.01, leadFade, false);
      const pop = Math.min(1, after / 0.85);
      const easeOut = 1 - Math.pow(1 - pop, 3);
      starOpacity = easeOut;
      starScale = easeOut * (1.0 + 0.06 * Math.sin(elapsed * 2.5) + ctrl.beat * 0.18);
      treeMat.uniforms.uSweep.value = Math.min(1.2, after * 0.75);
      seaMat.uniforms.uPulseR.value = Math.min(28, after * 14.0);
    }

    veil.update(elapsed, grow);

    // 缓缓优雅自转
    if (ctrl.autoSpin && activeShape !== 'migu' && activeShape !== 'cherry' && activeShape !== 'huarui' && activeShape !== 'anbao' && activeShape !== 'daier' && activeShape !== 'huotui') ctrl.targetRotY += dt * (introTime < LEAD_END ? 0.12 : 0.16);

    // 角色形态：手停下来一会儿，就慢慢转回正面，方便看脸
    ctrl.character = activeShape === 'migu' || activeShape === 'cherry' || activeShape === 'huarui' || activeShape === 'anbao' || activeShape === 'daier' || activeShape === 'huotui';
    if (ctrl.character && !ctrl.dragging && performance.now() - (ctrl.lastTurnAt || 0) > 1500) {
      const tau = Math.PI * 2;
      const faceY = Math.round(ctrl.targetRotY / tau) * tau;
      const back = Math.min(1, dt * 2.6);
      ctrl.targetRotY += (faceY - ctrl.targetRotY) * back;
      ctrl.targetRotX += (0.02 - ctrl.targetRotX) * back;
    }
    // 与帧率无关的平滑跟随，手感更顺
    const follow = Math.min(1, dt * 16);
    ctrl.rotY += (ctrl.targetRotY - ctrl.rotY) * follow;
    ctrl.rotX += (ctrl.targetRotX - ctrl.rotX) * follow;
    ctrl.zoom += (ctrl.targetZoom - ctrl.zoom) * Math.min(1, dt * 10);
    root.rotation.set(ctrl.rotX, ctrl.rotY, 0);
    // 拖拽旋转越快，脚下银河一圈圈向外散开；松手后随惯性慢慢收拢回原样
    const dTarget = Math.abs(ctrl.targetRotY - prevTargetRotY);
    prevTargetRotY = ctrl.targetRotY;
    spinSpeed += ((dTarget / Math.max(dt, 0.001)) - spinSpeed) * Math.min(1, dt * 12);
    // 转得越快，脚下银河被离心力甩开越彻底；松手后随惯性慢慢收拢
    // 慢转不散：加死区，只有真正甩起来才把星尘吹开
    const spreadGoal = Math.min(0.98, Math.max(0, spinSpeed - 2.8) * 0.17);
    seaSpread += (spreadGoal - seaSpread) * Math.min(1, dt * (spreadGoal > seaSpread ? 7 : 1.15));
    seaMat.uniforms.uSpread.value = seaSpread;
    treeMat.uniforms.uSpread.value = seaSpread;
    seaPoints.rotation.y = elapsed * 0.045;
    // 运镜与树的生长同步：树越长越大，镜头同步从近景退到远景，落定那刻正好收尾
    const pull = DOLLY_NEAR + (1 - DOLLY_NEAR) * grow;
    const zoomEff = ctrl.zoom * pull;
    camera.position.z = zoomEff;
    camera.position.y = 7.2 * (zoomEff / 30.2);
    // 近景时视线略往上抬，保证树顶爱心不被切掉
    camera.lookAt(0, 2.45 + DOLLY_LIFT * (1 - grow), 0);

    invRootQuat.copy(root.quaternion).invert();
    polaris.update(elapsed, starOpacity, starScale, invRootQuat, camera.quaternion);

    const posArr = treeGeo.attributes.position.array;
    const speed = Math.min(1, dt * 3.6);
    for (let i = 0; i < posArr.length; i++) posArr[i] += (targetPos[i] - posArr[i]) * speed;
    treeGeo.attributes.position.needsUpdate = true;

    const targetPhotoScale = activeShape === 'tree' ? 1.0 : 2.15;
    photoGroup.children.forEach((cg, idx) => {
      const dst = activeShape === 'tree' ? cg.userData.treePos : cg.userData.nebulaPos;
      cg.position.lerp(dst, speed * 0.9);
      cg.position.y += Math.sin(elapsed * 1.3 + idx) * 0.0016;
      const shouldShow = grow >= cg.userData.heightNorm && idx !== hiddenPhotoIdx;
      const goal = shouldShow ? targetPhotoScale : 0.001;
      cg.scale.setScalar(THREE.MathUtils.lerp(cg.scale.x, goal, Math.min(1, dt * 6.0)));
      cg.quaternion.copy(invRootQuat).multiply(camera.quaternion);
      cg.rotateZ(cg.userData.tilt + Math.sin(elapsed * 1.1 + idx) * 0.03);
    });

    diamondSnow.update(dt, elapsed);
    effects.updateTransients(dt, elapsed);
    // 树成形之后，留言/许愿带才自上而下淡入
    bands.setIntroDone(introTime >= LEAD_END);
    bands.update(dt, ctrl);
    composer.render();
  }
  animate();

  return {
    setTheme, setShape, setPhotosVisible, setPhotoHiddenIndex, getPhotoScreenOffset, replayIntro, rebuildPhotos,
    bands,
    triggerDiamondRain: () => effects.triggerDiamondRain(8.0),
    spawnFirework: () => effects.spawnFirework(),
    launchRocket: (y) => effects.launchRocket(y),
    triggerTextFirework: (txt) => effects.triggerTextFirework(txt),
    launchWishStar: () => effects.launchWishStar(activeTheme),
    hitTestPhoto, ctrl,
    get photos() { return photos; },
  };
}



































