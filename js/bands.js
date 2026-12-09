// 树后文字带：把「留言」与「许愿」画进 3D 平面，挂在相机前方偏后，
// 让圣诞树、相框、星尘自然遮挡文字（真实深度，不用叠层画布）。
import * as THREE from 'three';

const STEP_SEC = 0.55;      // 每排停留 0.55 秒（与旧的滚动带同速）
const REVEAL_ROW_GAP = 0.11;      // 相邻两排的起笔间隔（自上而下）
const REVEAL_CHAR_JITTER = 0.42;  // 同一排里每个字的随机延迟，散着飘进来
const REVEAL_FADE = 1.3;          // 单个字从「散」到「归位」的时长
const DEPTH = 36;           // 平面离相机 36，比树（约 30）更远 → 在树后面
const DPR_CAP = 2;
const MQ_COLS = 15;         // 每排 15 个字

export function createTextBands({ camera, scene }) {
  const DPR = Math.min(window.devicePixelRatio || 1, DPR_CAP);
  const group = new THREE.Group();
  group.renderOrder = -1;
  camera.add(group);
  if (!camera.parent) scene.add(camera);

  const FONT_FAMILY = (() => {
    try { return getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { return 'sans-serif'; }
  })();

  const COLORS = {
    text: 'rgba(226,255,243,0.76)',
    accent: 'rgba(150,246,206,0.95)',
    star: 'rgba(255,255,255,0.9)',
  };

  const state = {
    introDone: false,
    revealStarted: false,
    revealDone: false,
    revealT: 0,
    revealDur: 3.0,
    stepSec: 0.55,
    beatClock: 0,
    prevBass: 0,
  };

  function rnd(seed) {
    const x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }

  function makeSide(key) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    const mat = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, depthWrite: false, depthTest: true, toneMapped: false, fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.renderOrder = -3;
    mesh.visible = false;
    group.add(mesh);
    return {
      key, canvas, ctx, texture, mat, mesh,
      items: [], lines: [], enabled: true,
      rows: 20, cols: 12, fontCss: 11, rowCss: 17,
      scroll: 0, acc: 0, dirty: true, needsLayout: true,
    };
  }

  const sides = [makeSide('left'), makeSide('right')];
  const left = sides[0];
  const right = sides[1];

  function metrics() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const portrait = vw <= 760 && vh > vw * 1.2;
    const baseW = portrait
      ? Math.max(92, Math.min(132, vw * 0.28))
      : Math.min(206, Math.max(168, vw * 0.15));
    const rowCss = portrait ? 15 : 17;
    const fontCss = portrait ? 10 : 11;
    // 每排固定 15 个字，带宽至少能容下 15 个汉字（+左右留白）
    const bandW = Math.max(baseW, fontCss * 15 + 10);
    // 窗口里固定 20 排（和原来右侧许愿带一致），高度跟着排数走
    const bandH = rowCss * 20;
    return {
      portrait,
      rowCss,
      fontCss,
      widthCss: bandW,
      heightCss: bandH,
      // 两条带整体再往下挪 4 排（手机 4×15=60px，桌面 4×17=68px）
      topCss: (portrait ? Math.max(74, vh * 0.115) : Math.max(84, Math.min(150, vh * 0.155))) + rowCss * 4,
      marginCss: portrait ? 8 : 12,
    };
  }

  // —— 折行：按实际像素宽度折，中英混排也不会顶出画布 ——
  const measureCtx = document.createElement('canvas').getContext('2d');
  function wrapWidth(head, body, maxW, fontStr, maxChars) {
    measureCtx.font = fontStr;
    const headW = head ? measureCtx.measureText(head).width : 0;
    const headChars = head ? Array.from(head).length : 0;
    const chars = Array.from(String(body || '').replace(/\s+/g, ' ').trim());
    const out = [];
    let cur = '';
    let x = 0;
    let n = headChars;
    let first = true;
    chars.forEach((ch) => {
      const w = measureCtx.measureText(ch).width;
      const avail = maxW - (first ? headW : 0);
      if (cur && (x + w > avail || n >= maxChars)) {
        out.push({ head: first ? head : '', t: cur });
        cur = '';
        x = 0;
        n = 0;
        first = false;
      }
      cur += ch;
      x += w;
      n += 1;
    });
    if (cur || !out.length) out.push({ head: first ? head : '', t: cur });
    // 最后一行只剩一个字：从上一行挪一个字下来，别让孤字单独成排
    if (out.length > 1 && Array.from(out[out.length - 1].t).length === 1) {
      const prev = out[out.length - 2];
      const prevChars = Array.from(prev.t);
      if (prevChars.length > 1) {
        prev.t = prevChars.slice(0, -1).join('');
        out[out.length - 1].t = prevChars[prevChars.length - 1] + out[out.length - 1].t;
      }
    }
    return out;
  }

  // 逐字排版：每个字带自己的宽度、颜色和「散开」偏移（固定随机，不抖动）
  function decorate(side, fontStr) {
    measureCtx.font = fontStr;
    side.lines.forEach((line, li) => {
      const chars = [];
      let width = 0;
      const push = (str, style) => {
        Array.from(String(str || '')).forEach((ch) => {
          const cw = measureCtx.measureText(ch).width;
          const idx = chars.length;
          chars.push({
            ch, w: cw, style,
            dx: (rnd(li * 97 + idx * 13) - 0.5) * 2,
            dy: (rnd(li * 31 + idx * 7) - 0.5) * 2,
            jit: rnd(li * 57 + idx * 3),
          });
          width += cw;
        });
      };
      if (line.head) push(line.head, line.headType === 'star' ? 'star' : 'accent');
      push(line.t, 'text');
      line.chars = chars;
      line.width = width;
    });
  }

  function buildLines(side) {
    const maxW = (side.wCss - 8) * DPR;
    const fontStr = `${side.fontCss * DPR}px ${FONT_FAMILY}`;
    const out = [];
    side.items.forEach((item) => {
      if (side.key === 'left') {
        const nick = Array.from(String(item.nick || '路过的人').trim()).slice(0, 12).join('');
        const body = String(item.text || '');
        if (!body) return;
        wrapWidth(`${nick} `, body, maxW, fontStr, MQ_COLS).forEach((ln) => out.push({
          head: ln.head, t: ln.t, headType: 'accent',
        }));
      } else {
        const body = typeof item === 'string' ? item : String((item && item.text) || '');
        if (!body) return;
        wrapWidth('★ ', body, maxW, fontStr, MQ_COLS).forEach((ln) => out.push({
          head: ln.head, t: ln.t, headType: 'star',
        }));
      }
    });
    if (!out.length) out.push({ head: '', t: '' });
    while (out.length < side.rows + 1) out.push({ head: '', t: '' });
    side.lines = out;
    decorate(side, fontStr);
  }

  function layout() {
    const m = metrics();
    const fov = (camera.fov * Math.PI) / 180;
    const viewH = 2 * DEPTH * Math.tan(fov / 2);
    const viewW = viewH * (camera.aspect || (window.innerWidth / window.innerHeight));
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    sides.forEach((side) => {
      side.fontCss = m.fontCss;
      side.rowCss = m.rowCss;
      const cw = Math.round(m.widthCss * DPR);
      const ch = Math.round(m.heightCss * DPR);
      if (side.canvas.width !== cw || side.canvas.height !== ch) {
        side.canvas.width = cw;
        side.canvas.height = ch;
        side.texture.dispose();
        side.texture = new THREE.CanvasTexture(side.canvas);
        side.texture.colorSpace = THREE.SRGBColorSpace;
        side.texture.minFilter = THREE.LinearFilter;
        side.texture.magFilter = THREE.LinearFilter;
        side.texture.generateMipmaps = false;
        side.mat.map = side.texture;
        side.mat.needsUpdate = true;
      }
      side.wCss = m.widthCss;
      side.hCss = m.heightCss;
      side.rows = Math.max(5, Math.floor(m.heightCss / m.rowCss));
      side.cols = Math.max(6, Math.floor((m.widthCss - 8) / m.fontCss));
      const worldW = (viewW * m.widthCss) / vw;
      const worldH = (viewH * m.heightCss) / vh;
      side.mesh.scale.set(worldW, worldH, 1);
      const margin = (viewW * m.marginCss) / vw;
      const x = side.key === 'left'
        ? -viewW / 2 + margin + worldW / 2
        : viewW / 2 - margin - worldW / 2;
      const y = viewH / 2 - (viewH * m.topCss) / vh - worldH / 2;
      side.mesh.position.set(x, y, -DEPTH);
      side.dirty = true;
    });
    sides.forEach(buildLines);
    state.revealDur = Math.max(
      ...sides.map((s) => s.rows * REVEAL_ROW_GAP + REVEAL_CHAR_JITTER + REVEAL_FADE),
    );
  }

  function easeOutCubic(p) {
    return 1 - Math.pow(1 - p, 3);
  }

  function draw(side) {
    const { ctx, canvas } = side;
    const W = canvas.width;
    const H = canvas.height;
    const fontPx = side.fontCss * DPR;
    const rowPx = side.rowCss * DPR;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!side.lines.length) return;
    ctx.font = `${fontPx}px ${FONT_FAMILY}`;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const total = side.lines.length;
    const start = ((side.scroll % total) + total) % total;
    const padX = 3 * DPR;
    const revealing = state.revealStarted && !state.revealDone;
    const dispX = side.wCss * DPR * 0.5;    // 横向散开的幅度（字从两侧飘回）
    const dispY = rowPx * 3.0;              // 纵向散开的幅度（上下都散一点）
    const styles = { text: COLORS.text, accent: COLORS.accent, star: COLORS.star };
    for (let i = 0; i < side.rows; i++) {
      const line = side.lines[(start + i) % total];
      if (!line || !line.chars || !line.chars.length) continue;
      const baseY = i * rowPx + fontPx * 0.88;
      const x0 = side.key === 'left' ? padX : Math.max(padX, W - padX - line.width);
      if (!revealing) {
        let x = x0;
        let curStyle = '';
        line.chars.forEach((c) => {
          if (styles[c.style] !== curStyle) {
            ctx.fillStyle = styles[c.style];
            curStyle = styles[c.style];
          }
          ctx.fillText(c.ch, x, baseY);
          x += c.w;
        });
        continue;
      }
      // 逐字：从四周的散点慢慢飘到位，边飘边亮起来（自上而下逐排起笔）
      let x = x0;
      line.chars.forEach((c) => {
        const p = (state.revealT - i * REVEAL_ROW_GAP - c.jit * REVEAL_CHAR_JITTER) / REVEAL_FADE;
        if (p > 0) {
          const e = easeOutCubic(p > 1 ? 1 : p);
          const rem = 1 - e;
          ctx.globalAlpha = 0.08 + 0.92 * e;
          ctx.fillStyle = styles[c.style];
          ctx.fillText(c.ch, x + c.dx * dispX * rem, baseY + c.dy * dispY * rem);
        }
        x += c.w;
      });
      ctx.globalAlpha = 1;
    }
    // 上下边缘淡出，和以前 mask-image 一样的感觉
    ctx.globalCompositeOperation = 'destination-in';
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(0,0,0,0.28)');
    grad.addColorStop(Math.min(0.12, (17 * DPR) / H), 'rgba(0,0,0,1)');
    grad.addColorStop(Math.max(0.88, 1 - (17 * DPR) / H), 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    side.texture.needsUpdate = true;
    side.dirty = false;
  }

  function refreshVisibility() {
    sides.forEach((side) => {
      side.mesh.visible = !!side.enabled && side.items.length > 0 && state.revealStarted;
    });
  }

  function setNotes(items) {
    left.items = Array.isArray(items) ? items : [];
    left.enabled = left.items.length > 0;
    buildLines(left);
    left.scroll = 0;
    left.acc = 0;
    left.dirty = true;
    refreshVisibility();
  }

  function setWishes(items) {
    right.items = Array.isArray(items) ? items : [];
    right.enabled = right.items.length > 0;
    buildLines(right);
    right.scroll = 0;
    right.acc = 0;
    right.dirty = true;
    refreshVisibility();
  }

  function setNotesEnabled(on) {
    left.enabled = on;
    refreshVisibility();
  }
  function setWishesEnabled(on) {
    right.enabled = on;
    refreshVisibility();
  }

  function setIntroDone(on) {
    if (!on || state.introDone) return;
    state.introDone = true;
    state.revealStarted = true;
    state.revealDone = false;
    state.revealT = 0;
    sides.forEach((s) => { s.dirty = true; });
    refreshVisibility();
  }

  function reset() {
    state.introDone = false;
    state.revealStarted = false;
    state.revealDone = false;
    state.revealT = 0;
    sides.forEach((side) => { side.scroll = 0; side.acc = 0; side.dirty = true; side.mesh.visible = false; });
    refreshVisibility();
  }

  function resize() {
    layout();
    sides.forEach((s) => { s.scroll = 0; s.acc = 0; });
  }

  function update(dt, ctrl) {
    const d = Math.min(0.05, Math.max(0, dt || 0));
    const revealing = state.revealStarted && !state.revealDone;
    if (revealing) {
      state.revealT += d;
      sides.forEach((s) => { s.dirty = true; });
      if (state.revealT >= state.revealDur) {
        state.revealDone = true;
        sides.forEach((s) => { s.dirty = true; });
      }
    }
    // 滚动速度跟着音乐走：没音乐就是原来的 0.55 秒一排，
    // 音乐能量上来整体加速（最低 0.34 秒一排），低音重的时候再踩一点油门。
    const energy = ctrl
      ? Math.max(0, Math.min(1.25, (ctrl.bass || 0) * 0.65 + (ctrl.treble || 0) * 0.35))
      : 0;
    const targetStep = Number.isFinite(STEP_SEC - 0.21 * energy)
      ? Math.max(0.34, STEP_SEC - 0.21 * energy)
      : STEP_SEC;
    state.stepSec += (targetStep - state.stepSec) * Math.min(1, d * 5);

    // 重音踩点：低音突然抬起来就往前顶一排（最少隔 0.3 秒，别连击）
    const bass = ctrl ? Math.max(0, ctrl.bass || 0) : 0;
    state.beatClock += d;
    if (bass > 0.38 && bass - state.prevBass > 0.2 && state.beatClock > 0.3 && !revealing) {
      state.beatClock = 0;
      sides.forEach((side) => {
        if (!side.mesh.visible) return;
        side.scroll += 1;
        side.acc = 0;
        side.dirty = true;
      });
    }
    state.prevBass = bass;
    sides.forEach((side) => {
      if (!side.mesh.visible) return;
      if (!revealing) {
        side.acc += d;
        while (side.acc >= state.stepSec) {
          side.acc -= state.stepSec;
          side.scroll += 1;
          side.dirty = true;
        }
      }
      if (side.dirty) draw(side);
    });
  }

  layout();

  return {
    setNotes, setWishes, setNotesEnabled, setWishesEnabled,
    setIntroDone, reset, resize, update,
    get sides() { return sides; },
  };
}
