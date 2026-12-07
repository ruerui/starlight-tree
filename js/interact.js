// 星钻圣诞树 · 交互控制、照片 360° 旋飞出入、钻石银河雨、音乐律动与精准手势对接
import { createStarlightScene } from './scene.js';
import { createGestureController } from './gestures.js';
import { loadPhotoNotes, savePhotoNote, loadWishes, saveWish } from './config.js';
import { loadAllPhotos, saveUploadedFiles, clearUploadedPhotos, deleteUploadedPhoto } from './photoStore.js?v=389';
import {
  cloudReady, refreshCloud, uploadCloudPhotos, deleteCloudPhoto, isMyCloudPhoto,
  loadPrivatePhotos, uploadPrivatePhotos, deletePrivatePhoto, ADMIN_MODE,
  cloudWishes, postCloudWish, deleteCloudWishAsAdmin,
} from './cloud.js?v=389';
import {
  authReady, currentUser, userEmail, displayName, nextAccount, signIn, signUp, signOut, refreshSession, accountTaken, claimNickname,
} from './auth.js';
import {
  getMode, setMode, getTreeProfile, setTreeName, setHideName, getTreeLabel,
  filterPhotos, listNotes, addNote, deleteNote, lastNick, setNick, seedNotesIfEmpty,
} from './social.js?v=389';

const $ = (id) => document.getElementById(id);
const container = $('canvas-container');
const toastEl = $('toast');
let toastTimer = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2300);
}

let currentPhotoIdx = -1;
let photoOpen = false;
let photoAnimTimer = null;

const app = createStarlightScene(container, (idx) => openPolaroid(idx));

// —— 上方竖排滚动留言：只滚动文字，每行约 15 个字 ——
const marqueeEl = $('photoMarquee');
const marqueeTrack = $('marqueeTrack');
const MQ_COLS = 15;    // 每排 15 个字
const MQ_ROWS = 20;    // 窗口里同时显示 20 排
let mqSig = '';

function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
  ));
}

function cutText(s, n) {
  const arr = Array.from(String(s || ''));
  return arr.length > n ? arr.slice(0, n).join('') + '…' : arr.join('');
}

// 按字数硬折行（中文一个算 1 个），排满 15 个字就换到下一排
function wrapCols(s, n) {
  const chars = Array.from(String(s || ''));
  const out = [];
  for (let i = 0; i < chars.length; i += n) out.push(chars.slice(i, i + n).join(''));
  return out.length ? out : [''];
}

// —— 留言板块（上方滚动留言带）可以整块藏起来，开关记在本机 ——
const NOTES_HIDE_KEY = 'rui_tree_notes_hidden_v1';
const WISH_HIDE_KEY = 'rui_tree_wish_hidden_v1';
function notesHidden() {
  try { return localStorage.getItem(NOTES_HIDE_KEY) === '1'; } catch { return false; }
}
function wishHidden() {
  try { return localStorage.getItem(WISH_HIDE_KEY) === '1'; } catch { return false; }
}
function markNotesToggle() {
  const b = $('hideNotesBtn');
  if (b) {
    const on = notesHidden();
    b.textContent = `💬 隐藏留言板块：${on ? '开' : '关'}`;
    b.classList.toggle('active', on);
  }
  const w = $('hideWishBtn');
  if (w) {
    const on2 = wishHidden();
    w.textContent = `★ 隐藏许愿内容：${on2 ? '开' : '关'}`;
    w.classList.toggle('active', on2);
  }
}

function buildMarquee() {
  if (!marqueeEl || !marqueeTrack) return;
  if (notesHidden()) {                        // 藏起来了就彻底不生成，省得每 12 秒又冒出来
    marqueeEl.hidden = true;
    marqueeTrack.innerHTML = '';
    mqSig = '';
    return;
  }
  const photos = app.photos || [];
  const rows = [];
  photos.forEach((p) => {
    listNotes(p.id).forEach((n) => {          // 有多少条留言就排多少排，全部滚
      if (!n.text) return;
      const nick = cutText((n.nick || '路过的人').trim(), 10);
      const chunks = wrapCols(`${nick} ${n.text}`, MQ_COLS);
      chunks.forEach((c, i) => {
        const body = i === 0 ? `<b>${escHtml(nick)}</b> ${escHtml(c.slice(nick.length + 1))}` : escHtml(c);
        rows.push(`<div class="mq-line">${body}</div>`);
      });
    });
  });
  const sig = rows.join('');
  if (sig === mqSig && !marqueeEl.hidden) return;      // 内容没变就不重启动画
  mqSig = sig;
  if (!rows.length) {
    marqueeEl.hidden = true;
    marqueeTrack.innerHTML = '';
    return;
  }
  const html = rows.join('');
  marqueeEl.hidden = false;
  if (rows.length <= MQ_ROWS) {                // 不够 20 排就不滚，静态贴住
    marqueeTrack.style.animation = 'none';
    marqueeTrack.innerHTML = `<div class="marquee-group">${html}</div>`;
    return;
  }
  marqueeTrack.innerHTML = `<div class="marquee-group">${html}</div>`
    + `<div class="marquee-group" aria-hidden="true">${html}</div>`;
  marqueeTrack.style.animation = 'none';
  void marqueeTrack.offsetWidth;
  // 一格一格往上挪（每排停 0.55 秒），排与排始终对齐淡出格
  marqueeTrack.style.animation = `marquee-run ${(rows.length * 0.55).toFixed(2)}s steps(${rows.length}, end) infinite`;
}
// 启动时自动加载 photos/ 文件夹 + 浏览器本地导入的回忆照片（空相册也能优雅运行）
async function syncPhotos(silent = true) {
  const raw = await loadAllPhotos();
  const list = filterPhotos(raw);      // 公共树看全部，私人树只看自己挂的
  app.rebuildPhotos(list);
  buildMarquee();
  const hasUploads = raw.some((p) => p.source === 'upload');
  $('clearPhotosBtn').hidden = !hasUploads;
  if (!silent) showToast(`已挂上 ${list.length} 张回忆照片 ✦`);
}

// —— 树名与公/私切换 ——
// —— 账号：登录后私密树可跨设备 ——
function refreshAccountUI() {
  const u = currentUser();
  const label = $('accountState');
  if (label) {
    label.textContent = u ? `已登录：${displayName()}` : '未登录（私密树只在本机）';
    label.classList.toggle('warn', !u);
  }
  if ($('logoutBtn')) $('logoutBtn').hidden = !u;
  if ($('loginBtn')) $('loginBtn').hidden = !!u;
  if ($('signupBtn')) $('signupBtn').hidden = !!u;
  if ($('authEmail')) $('authEmail').hidden = !!u;
  if ($('authPassword')) $('authPassword').hidden = !!u;
}

function authInputs() {
  return { email: $('authEmail') ? $('authEmail').value.trim() : '', password: $('authPassword') ? $('authPassword').value : '' };
}

// 账号是纯数字：8 位起，用满 99999999 自动涨到 9 位
// 密码规则：8 个数字 + 2 个小写字母，共 10 位
const PWD_RE = /^(?=(?:[^0-9]*[0-9]){8})(?=(?:[^a-z]*[a-z]){2})[0-9a-z]{10}$/;

function checkAccount(name) {
  if (!name) return '';
  if (name.includes('@')) return '';
  if (!/^\d{8,12}$/.test(name)) return '账号是纯数字，至少 8 位';
  return '';
}

async function afterAuth() {
  await loadPrivatePhotos();
  await syncPhotos(true);
  refreshAccountUI();
}

// 待用账号：分配后先存本机，刷新页面也不会把号弄丢
const PENDING_KEY = 'xinzuan_pending_acc';
function takePending() { try { return localStorage.getItem(PENDING_KEY) || ''; } catch { return ''; } }
function setPending(v) { try { v ? localStorage.setItem(PENDING_KEY, v) : localStorage.removeItem(PENDING_KEY); } catch {} }

// 启动时若还没登录、且之前分配过号码，就填回去
if (!currentUser()) {
  const pend = takePending();
  if (pend && $('authEmail')) $('authEmail').value = pend;
}

$('loginBtn')?.addEventListener('click', async () => {
  const { email, password } = authInputs();
  if (!email || password.length < 6) { showToast('填账号和密码'); return; }
  const btn = $('loginBtn'); btn.disabled = true;
  try {
    await signIn(email, password);
    setPending('');
    await afterAuth();
    showToast(`登录成功，欢迎回来 ${displayName()} ✦`);
  } catch (err) { showToast(String(err.message || '登录失败').replace('Invalid login credentials', '账号或密码不对')); }
  finally { btn.disabled = false; }
});

$('signupBtn')?.addEventListener('click', async () => {
  const btn = $('signupBtn');
  const { email, password } = authInputs();

  // 账号框空着：自动分配一个号填进去，等用户设密码；不满意可以直接删掉自己填
  if (!email) {
    btn.disabled = true;
    try {
      const acc = await nextAccount();
      if ($('authEmail')) $('authEmail').value = acc;
      setPending(acc);
      showToast(`账号已生成：${acc}，设好密码再点一次注册`);
    } catch (err) {
      showToast(String(err.message || '分配账号失败，稍后再试'));
    } finally {
      btn.disabled = false;
    }
    return;
  }

  // 手填/保留下来的账号：先看格式，再看密码
  const bad = checkAccount(email);
  if (bad) { showToast(bad); return; }
  if (!PWD_RE.test(password)) { showToast('密码要 8 个数字 + 2 个小写字母，共 10 位'); return; }

  btn.disabled = true;
  try {
    // 先问清楚这个号有没有主：Supabase 对已存在的号会直接放行并顶掉密码，必须自己拦
    if (await accountTaken(email)) {
      if ($('authEmail')) $('authEmail').value = '';
      setPending('');
      showToast('该账号已被使用，换一个，或再点一次注册生成新号');
      return;
    }
    const r = await signUp(email, password);
    if (r.needsConfirm) {
      refreshAccountUI();
      showToast('注册成功，去邮箱点确认后再登录');
    } else {
      setPending('');
      await afterAuth();
      showToast(`注册成功，你的账号是 ${displayName()}，记好了 ✦`);
    }
  } catch (err) {
    const msg = String(err.message || '注册失败');
    if (/already|exists|registered/i.test(msg)) {
      // 这个号已经有人注册：说清楚，并腾空输入框，方便直接再点一次生成新号
      if ($('authEmail')) $('authEmail').value = '';
      setPending('');
      showToast('该账号已被使用，换一个，或再点一次注册生成新号');
    } else {
      showToast(msg);
    }
  } finally {
    btn.disabled = false;
  }
});

$('logoutBtn')?.addEventListener('click', async () => {
  await signOut();
  await loadPrivatePhotos();
  await syncPhotos(true);
  refreshAccountUI();
  showToast('已退出登录');
});
refreshAccountUI();

function refreshTreeLabel() {
  const label = $('treeLabel');
  if (label) {
    const text = getTreeLabel();
    label.textContent = text;
    label.hidden = !text;          // 隐藏名字时整块标签都不出现
    label.style.display = text ? '' : 'none';
  }
  const { name, hideName } = getTreeProfile();
  const nameInput = $('treeNameInput');
  if (nameInput && document.activeElement !== nameInput) nameInput.value = name;
  const hideBtn = $('hideNameBtn');
  if (hideBtn) {
    hideBtn.textContent = `◎ 隐藏名字：${hideName ? '开' : '关'}`;
    hideBtn.classList.toggle('active', hideName);
  }
  document.querySelectorAll('#modeGroup .pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === getMode());
  });
}

$('modeGroup').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-mode]');
  if (!btn) return;
  // 没登录就待在公共树：自己的树要登录才挂得上照片，公共树的留言谁都能看
  if (btn.dataset.mode === 'private' && !currentUser()) {
    setMode('public');
    refreshTreeLabel();
    await syncPhotos(true);
    showToast('登录后才能建自己的树哦，公共树上大家的留言谁都能看 ✦');
    return;
  }
  setMode(btn.dataset.mode);
  refreshTreeLabel();
  await syncPhotos(true);
});

$('treeNameSaveBtn').addEventListener('click', () => {
  const v = $('treeNameInput').value.trim();
  setTreeName(v);
  refreshTreeLabel();
  
});

$('treeNameInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('treeNameSaveBtn').click();
});

// —— 我的昵称：挂照片、留言都署这个名字 ——
$('nickSaveBtn').addEventListener('click', async () => {
  const v = $('nickInput').value.trim();
  if (!v) { showToast('先写一个昵称再保存 ✦'); return; }
  // 昵称不重复：先跟云端占一下这个名字
  if (cloudReady) {
    if (!currentUser()) { showToast('登录后才可以取昵称哦 ✦'); return; }
    const r = await claimNickname(v);
    if (r === 'taken') { showToast('这个昵称已经有人用了，换一个吧 ✦'); return; }
    if (r === 'need_login') { showToast('登录后才可以取昵称哦 ✦'); return; }
    if (r === 'error') { showToast('云端没连上，昵称先记在本机了 ✦'); }
  }
  setNick(v);
  const noteNick = $('noteNickInput');
  if (noteNick) noteNick.value = v;
  if (currentPhotoIdx >= 0 && app.photos[currentPhotoIdx]) refreshPolaroidTitles(app.photos[currentPhotoIdx]);
  showToast(`记好了，以后都叫「${v}」 ✦`);
});
$('nickInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('nickSaveBtn').click();
});

$('hideNameBtn').addEventListener('click', () => {
  const { hideName } = getTreeProfile();
  setHideName(!hideName);
  refreshTreeLabel();
  
});

if ($('hideNotesBtn')) {
  $('hideNotesBtn').addEventListener('click', () => {
    let now = true;
    try {
      now = !notesHidden();
      localStorage.setItem(NOTES_HIDE_KEY, now ? '1' : '0');
    } catch {}
    markNotesToggle();
    buildMarquee();
    showToast(now ? '留言板块收起来了 ✦' : '留言板块回来了 ✦');
  });
}
if ($('hideWishBtn')) {
  $('hideWishBtn').addEventListener('click', () => {
    let now = true;
    try {
      now = !wishHidden();
      localStorage.setItem(WISH_HIDE_KEY, now ? '1' : '0');
    } catch {}
    markNotesToggle();
    buildWishMarquee();
    showToast(now ? '许愿内容收起来了 ✦' : '许愿内容回来了 ✦');
  });
}
markNotesToggle();

refreshTreeLabel();
if ($('nickInput')) $('nickInput').value = lastNick() || '';
// 先渲染本地相册，再拉一次云端的公共树照片，拿到后立刻补挂上去
(async () => {
  // 上次停在「我的树」但这次没登录：先回公共树，不然一张照片一条留言都看不到
  if (!currentUser() && getMode() === 'private') {
    setMode('public');
    refreshTreeLabel();
  }
  await syncPhotos(true);
  if (cloudReady && await refreshCloud()) {
    await syncPhotos(true);
    await migrateLocalWishes();   // 本机以前写的许愿，第一次上云时搬进去
    buildWishMarquee();
  }
  if (currentUser()) {
    await refreshSession();
    if (await loadPrivatePhotos()) await syncPhotos(true);
    refreshAccountUI();
  }
})();
// 每 12 秒对一次滚动带（别人新留的言、云端更新也能滚上来）
setInterval(() => buildMarquee(), 12000);
// 右侧愿望带：启动即渲染，之后定期刷新
buildWishMarquee();
setInterval(() => buildWishMarquee(), 20000);

$('photoFileInput').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []).filter((f) => String(f.type).startsWith('image/'));
  e.target.value = '';
  if (!files.length) return;

  // 必须登录才能挂照片：照片得跟着账号走，不然就是一条没人认领的记录
  if (!currentUser()) {
    showToast('挂照片要先登录哦，照片会跟着你的账号走 ✦');
    setDockOpen(true);
    const acc = $('authEmail');
    if (acc) {
      acc.focus();
      if (acc.scrollIntoView) acc.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    return;
  }

  // 还没取过昵称：挂照片前先问一句，这样别人打开时看到的是「昵称 挂的回忆」
  if (!lastNick()) {
    const input = window.prompt('给自己取个昵称吧（10 字内），别人打开这张照片会看到「昵称 挂的回忆」', '');
    const nick = setNick(input);
    if (nick) {
      if ($('nickInput')) $('nickInput').value = nick;
      if ($('noteNickInput')) $('noteNickInput').value = nick;
    }
  }

  // 昵称是唯一身份：挂照片前确认这个名字还归自己
  if (cloudReady && lastNick()) {
    const nr = await claimNickname(lastNick());
    if (nr === 'taken' || nr === 'need_login') {
      showToast('这个昵称已经有人用了，先在侧栏换一个再挂 ✦');
      setDockOpen(true);
      const ni = $('nickInput');
      if (ni) { ni.focus(); if (ni.select) ni.select(); }
      return;
    }
  }

  // 私密树：照片只存在本机浏览器，不上云端，别人打开看不到
  const isPrivateTree = getMode() === 'private';

  // 私密树 + 已登录：照片进自己账号的私有云空间，换设备登录同一账号也能看到
  if (isPrivateTree && currentUser()) {
    showToast('正在挂到我的树（账号云端）…');
    const { photos: uploaded, failed } = await uploadPrivatePhotos(files, lastNick());
    if (uploaded.length) {
      await loadPrivatePhotos();
      await syncPhotos(true);
      showToast(failed
        ? `已挂上 ${uploaded.length} 张，${failed} 张没传上去 ✦`
        : `已挂到我的树，只有你能看到 ✦`);
      return;
    }
    showToast('云端没传上去，先存在本机浏览器里');
  }

  // 公共树在线：照片直接进云端，所有人都能看到（不再存一份本地的，免得出现两张一样的）
  if (cloudReady && !isPrivateTree) {
    showToast('正在挂到公共树上…');
    const { photos: uploaded, failed } = await uploadCloudPhotos(files, lastNick());
    if (uploaded.length) {
      await refreshCloud();
      await syncPhotos(true);
      showToast(failed
        ? `已挂上 ${uploaded.length} 张，${failed} 张没传上去 ✦`
        : `已挂到公共树上，大家都看得到 ✦`);
      return;
    }
    // 云端全挂了，退回本地，至少自己还能看
    const added = await saveUploadedFiles(files, isPrivateTree ? 'private' : 'public');
    await syncPhotos(true);
    showToast(added.length ? '云端没连上，先存在本机浏览器里了' : '照片没挂上去，再试一次吧');
    return;
  }

  const added = await saveUploadedFiles(files, isPrivateTree ? 'private' : 'public');
  if (!added.length) return;
  await syncPhotos(true);
  showToast(isPrivateTree
    ? `已挂到我的树，只有你自己能看 ✦`
    : `已添加 ${added.length} 张照片并保存在本机浏览器 ✦`);
});

$('clearPhotosBtn').addEventListener('click', async () => {
  if (photoOpen) closePolaroid();
  await clearUploadedPhotos();
  await syncPhotos(true);
  showToast('已清空网页导入的照片');
});

// 1. 鼠标/触控拖拽旋转与滚轮缩放
let dragging = false, moved = false, lastX = 0, lastY = 0, lastMoveT = 0, spinVel = 0;
container.addEventListener('pointerdown', (e) => {
  dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY;
  lastMoveT = performance.now(); spinVel = 0;   // 上手即接管，停掉余速
  app.ctrl.dragging = true; app.ctrl.lastTurnAt = performance.now();
  try { container.setPointerCapture(e.pointerId); } catch {}
});
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
  const follow = dx * 0.0115;
  app.ctrl.targetRotY += follow;
  app.ctrl.targetRotX = Math.max(-0.42, Math.min(0.55, app.ctrl.targetRotX + dy * 0.0072));
  // 按真实时间换算角速度（rad/s），供松手后继承
  const now = performance.now();
  const dtm = Math.max(8, now - lastMoveT);
  lastMoveT = now;
  const v = follow / (dtm / 1000);
  spinVel = Math.max(-16, Math.min(16, spinVel * 0.55 + v * 0.45));
  lastX = e.clientX; lastY = e.clientY;
  app.ctrl.lastTurnAt = now;
});
window.addEventListener('pointerup', (e) => {
  if (dragging && !moved) app.hitTestPhoto(e.clientX, e.clientY);
  dragging = false;
  app.ctrl.dragging = false; app.ctrl.lastTurnAt = performance.now();
  if (performance.now() - lastMoveT > 90) spinVel = 0;   // 松手前停过就别再甩
});
window.addEventListener('pointercancel', () => {
  dragging = false; app.ctrl.dragging = false; app.ctrl.lastTurnAt = performance.now();
});
// 松手后的余速：指数衰减，慢慢回落到原本的自转速度
let lastGlideT = performance.now();
(function glideStep() {
  requestAnimationFrame(glideStep);
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastGlideT) / 1000);
  lastGlideT = now;
  if (dragging) return;
  // 角色形态停手一会儿就把余速快速吃掉，不然会和回正互相拽
  if (app.ctrl.character && now - (app.ctrl.lastTurnAt || 0) > 1500) spinVel *= Math.exp(-8 * dt);
  if (Math.abs(spinVel) > 0.003) {
    app.ctrl.targetRotY += spinVel * dt;
    spinVel *= Math.exp(-1.15 * dt);   // 约 2 秒衰减到 1/10，手感像有阻尼的转盘
  } else if (spinVel !== 0) {
    spinVel = 0;
  }
})();
container.addEventListener('wheel', (e) => {
  e.preventDefault();
  const b = app.ctrl.baseZoom || 30.2;
  app.ctrl.targetZoom = Math.max(b * 0.55, Math.min(b * 1.35, app.ctrl.targetZoom + e.deltaY * 0.016));
}, { passive: false });

// 2. 四大主题、四大形态、重播点亮与钻石银河雨
function selectShape(shapeKey, label) {
  document.querySelectorAll('#shapeGroup .pill').forEach((b) => b.classList.toggle('active', b.dataset.shape === shapeKey));
  document.querySelectorAll('[data-shape-quick]').forEach((b) => b.classList.toggle('active', b.dataset.shapeQuick === shapeKey));
  app.setShape(shapeKey);
}

const themeGroupEl = $('themeGroup');
if (themeGroupEl) themeGroupEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-theme]');
  if (!btn) return;
  document.querySelectorAll('#themeGroup .pill').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  app.setTheme(btn.dataset.theme);
  
});
$('shapeGroup').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-shape]');
  if (btn) selectShape(btn.dataset.shape, btn.textContent);
});
$('bottomBar').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-shape-quick]');
  if (btn) selectShape(btn.dataset.shapeQuick, btn.title);
});

function triggerReplay() {
  if (photoOpen) closePolaroid();
  selectShape('tree');
  app.replayIntro();
}
$('replayBtn').addEventListener('click', triggerReplay);
$('replayDockBtn').addEventListener('click', triggerReplay);

function triggerRain() {
  app.triggerDiamondRain();
  
}
$('rainBtn').addEventListener('click', triggerRain);
$('quickRainBtn').addEventListener('click', triggerRain);
$('quickWishBtn').addEventListener('click', openWishModal);
$('quickFireworkBtn').addEventListener('click', triggerFireworks);

let photosShown = true;
$('togglePhotosBtn').addEventListener('click', () => {
  photosShown = !photosShown;
  app.setPhotosVisible(photosShown);
  $('togglePhotosBtn').textContent = photosShown ? '◈ 记忆星片：开' : '◈ 记忆星片：关';
  $('togglePhotosBtn').classList.toggle('active', photosShown);
});

function setDockOpen(open) {
  $('controlDock').classList.toggle('ui-hidden', !open);
  $('toggleUiBtn').classList.toggle('hidden-tab', open);
}
$('toggleUiBtn').addEventListener('click', () => setDockOpen(true));
$('closeDockBtn').addEventListener('click', () => setDockOpen(false));
function toggleUi() {
  const isClosed = $('controlDock').classList.contains('ui-hidden');
  setDockOpen(isClosed);
}

// 底部圆钮栏：可整条收起，只留一个淡淡的此起彼伏小箭头唤回（状态记在本机）
const BAR_KEY = 'xinzuan_bar_hidden_v1';
function applyBarHidden(hidden, tip) {
  $('bottomBar').classList.toggle('bar-hidden', hidden);
  $('barRestoreBtn').hidden = !hidden;
}
function setBarHidden(hidden, tip = true) {
  applyBarHidden(hidden, tip);
  try { localStorage.setItem(BAR_KEY, hidden ? '1' : '0'); } catch {}
}
$('barHideBtn').addEventListener('click', (e) => { e.stopPropagation(); setBarHidden(true); });
$('barRestoreBtn').addEventListener('click', () => setBarHidden(false));
applyBarHidden((() => { try { return localStorage.getItem(BAR_KEY) === '1'; } catch { return false; } })(), false);

// 3. 无反光拍立得双面浮层：正转 360° 飞到眼前 / 反转 360° 挂回树梢 / 顺切不卡死
const photoModal = $('photoModal');
const polaroidStage = $('polaroidStage');
const polaroidCard = $('polaroidCard');
const polaroidImg = $('polaroidImg');
const polaroidBgImg = $('polaroidBgImg');
const noteInput = $('photoNoteInput');

function refreshNotePreview(id) {
  const rows = listNotes(id);
  const txt = rows.length ? rows[rows.length - 1].text : '';
  const hintEl = document.querySelector('.polaroid-hint');
  if (hintEl) {
    hintEl.textContent = txt ? `✎ 「${txt.slice(0, 14)}${txt.length > 14 ? '…' : ''}」` : '轻点照片翻面留言';
  }
}

function photoDisplayTitle(item) {
  if (!item) return '';
  const nick = (lastNick() || '').trim();
  if (item.source === 'upload') return `${nick || '我'} 挂的回忆`;
  if (item.source === 'cloud' && nick && isMyCloudPhoto(item)) return `${nick} 挂的回忆`;
  return item.title || '一张回忆';
}
function refreshPolaroidTitles(item) {
  const name = photoDisplayTitle(item);
  $('polaroidTitle').textContent = `✦ ${name}`;
  $('polaroidBackTitle').textContent = `✦ ${name} 背面`;
}

function fillPolaroidContent(idx) {
  const item = app.photos[idx];
  polaroidCard.classList.remove('flipped');
  polaroidImg.onerror = () => {
    polaroidImg.onerror = null;
    polaroidImg.src = item.fallbackUrl;
    if (polaroidBgImg) polaroidBgImg.src = item.fallbackUrl;
  };
  polaroidImg.src = item.url;
  if (polaroidBgImg) polaroidBgImg.src = item.url;
  refreshPolaroidTitles(item);
  // 只有自己挂上去的照片才出现"删掉这张"
  const delBtn = $('deletePhotoBtn');
  if (delBtn) {
    // 云端照片谁都能点删除，但会要求管理员口令（只有管理员删得动）
    const canDel = item.source === 'cloud' ? (isMyCloudPhoto(item) || ADMIN_MODE) : item.source === 'upload';
    delBtn.hidden = !canDel;
  }
  // 留言：公共树上大家都能留、都能看；私人树只留自己的
  $('noteNickInput').value = lastNick() || '';
  noteInput.value = '';
  if (getMode() === 'public') seedNotesIfEmpty(item.id);
  renderNoteList(item.id);
  $('noteSavedTip').textContent = getMode() === 'private' ? '只有你能看到这些留言' : '这些留言所有人都能看到';
  refreshNotePreview(item.id);
  buildMarquee();          // 换到哪张照片，滚动的都是「所有照片的全部留言」
}

function setFlyOrigin(idx) {
  const { dx, dy } = app.getPhotoScreenOffset(idx);
  polaroidStage.style.setProperty('--fly-x', `${dx.toFixed(1)}px`);
  polaroidStage.style.setProperty('--fly-y', `${dy.toFixed(1)}px`);
}

function openPolaroid(idx) {
  if (!app.photos.length) {
    setDockOpen(true);
    return;
  }
  clearTimeout(photoAnimTimer);
  const nextIdx = (idx + app.photos.length) % app.photos.length;

  // 若已在看照片，丝滑 360° 旋出再旋入下一张（绝不卡死）
  if (photoOpen && !photoModal.hidden) {
    currentPhotoIdx = nextIdx;
    app.setPhotoHiddenIndex(nextIdx);
    polaroidStage.classList.remove('entering', 'leaving');
    polaroidStage.classList.add('switching');
    photoAnimTimer = setTimeout(() => {
      fillPolaroidContent(nextIdx);
      polaroidStage.classList.remove('switching');
      polaroidStage.classList.add('entering');
      setFlyOrigin(nextIdx);
      void polaroidStage.offsetWidth;
      requestAnimationFrame(() => polaroidStage.classList.remove('entering'));
    }, 240);
    return;
  }

  currentPhotoIdx = nextIdx;
  photoOpen = true;
  fillPolaroidContent(nextIdx);
  setFlyOrigin(nextIdx);
  app.setPhotoHiddenIndex(nextIdx);

  polaroidStage.classList.remove('leaving', 'switching');
  polaroidStage.classList.add('entering');
  photoModal.hidden = false;
  photoModal.classList.remove('open');
  void polaroidStage.offsetWidth;

  requestAnimationFrame(() => {
    photoModal.classList.add('open');
    polaroidStage.classList.remove('entering');
  });
}

function closePolaroid() {
  if (!photoOpen) return;
  clearTimeout(photoAnimTimer);
  photoOpen = false;
  polaroidCard.classList.remove('flipped');
  // 实时追踪此刻树上对应星片的最新屏幕位置，反方向 360° 精准挂回原位
  setFlyOrigin(currentPhotoIdx);
  polaroidStage.classList.remove('entering', 'switching');
  polaroidStage.classList.add('leaving');
  photoModal.classList.remove('open');

  photoAnimTimer = setTimeout(() => {
    photoModal.hidden = true;
    polaroidStage.classList.remove('leaving');
    app.setPhotoHiddenIndex(-1);
  }, 600);
}

function nextSequentialPhoto() {
  if (!app.photos.length) {
    setDockOpen(true);
    showToast('树上还没有照片，点右侧「＋ 添加回忆照片」马上挂上去 ✦');
    return;
  }
  const next = currentPhotoIdx < 0 ? 0 : (currentPhotoIdx + 1) % app.photos.length;
  openPolaroid(next);
}

$('randomPhotoBtn').addEventListener('click', nextSequentialPhoto);
$('quickPhotoBtn').addEventListener('click', nextSequentialPhoto);
function flipToBack() {
  polaroidCard.classList.add('flipped');
  setTimeout(() => noteInput.focus(), 380);
}
function flipToFront() {
  polaroidCard.classList.remove('flipped');
  noteInput.blur();
}

$('prevPhotoBtn').addEventListener('click', () => openPolaroid(currentPhotoIdx - 1));
$('nextPhotoBtn').addEventListener('click', () => openPolaroid(currentPhotoIdx + 1));
$('flipPhotoBtn').addEventListener('click', () => {
  if (polaroidCard.classList.contains('flipped')) flipToFront();
  else flipToBack();
});
$('fitPhotoBtn').addEventListener('click', () => {
  const isContain = $('polaroidWindow').classList.toggle('fit-contain');
  $('fitPhotoBtn').textContent = isContain ? '⤢ 满框铺满' : '⤢ 完整图';
});
$('flipBackBtn').addEventListener('click', (e) => { e.stopPropagation(); flipToFront(); });
$('polaroidWindow').addEventListener('click', flipToBack);
$('closePhotoBtn').addEventListener('click', closePolaroid);

// 删掉自己挂上去的照片（云端：连库记录和文件一起清；本机导入：从浏览器相册里删）
$('deletePhotoBtn').addEventListener('click', async (e) => {
  e.stopPropagation();
  const item = app.photos[currentPhotoIdx];
  if (!item) return;
  if (!window.confirm('把这张回忆从树上取下来？取下来就找不回来了')) return;
  const btn = $('deletePhotoBtn');
  if (btn.dataset.busy === '1') return;
  btn.dataset.busy = '1';
  try {
    if (item.source === 'cloud') {
      await deleteCloudPhoto(item);
      await refreshCloud();
    } else {
      await deleteUploadedPhoto(item.id);
    }
    closePolaroid();
    await syncPhotos(true);
    showToast('这张回忆已经取下来了 ✦');
  } catch (err) {
    console.warn('[delete] 没删掉：', err);
    showToast(err && err.message ? err.message : '没删掉，可能是网络问题，等一下再试');
  } finally {
    btn.dataset.busy = '0';
  }
});
photoModal.addEventListener('click', (e) => { if (e.target === photoModal) closePolaroid(); });

// —— 「查看我添加的图片」：集中管理自己挂的照片与背面留言 ——
const myPhotosModal = $('myPhotosModal');
const myPhotosList = $('myPhotosList');

function myPhotos() {
  const mine = [];
  const others = [];
  (app.photos || []).forEach((p) => {
    if (p.source === 'upload' || p.source === 'private' || isMyCloudPhoto(p)) mine.push(p);
    else if (p.source === 'cloud') others.push(p);
  });
  return { mine, others };
}

function renderMyPhotos() {
  if (!myPhotosList) return;
  const { mine, others } = myPhotos();
  if (!mine.length && !others.length) {
    myPhotosList.innerHTML = '<div class="my-empty">你还没有挂过照片，点「＋ 添加回忆照片」挂第一张吧 ✦</div>';
    return;
  }

  const card = (p, deletable) => {
    const notes = listNotes(p.id);
    const noteHtml = notes.length
      ? notes.map((n, i) => `<div class="my-note">
          <span class="my-note-txt"><b>${escHtml(n.nick || '路过的人')}</b> ${escHtml(n.text)}</span>
          ${n.mine ? `<button class="my-note-del" data-photo="${escHtml(p.id)}" data-note="${i}">删留言</button>` : ''}
        </div>`).join('')
      : '<div class="my-note-empty">这张还没有留言</div>';
    return `<div class="my-item" data-photo="${escHtml(p.id)}">
      <img class="my-thumb" src="${escHtml(p.url)}" alt="" loading="lazy" />
      <div class="my-info">
        <div class="my-name">✦ ${escHtml(photoDisplayTitle(p))}</div>
        <div class="my-sub">${notes.length ? `${notes.length} 条留言` : '还没有留言'
          } · <span class="my-go">点开看留言 / 写留言 ›</span></div>
        <div class="my-notes">${noteHtml}</div>
      </div>
      ${deletable
        ? `<button class="my-del" data-photo="${escHtml(p.id)}">删除照片</button>`
        : '<span class="my-lock">别人的照片<br />只能本人删</span>'}
    </div>`;
  };

  const part = [];
  if (mine.length) part.push(`<div class="my-group">我挂的（${mine.length}）</div>${mine.map((p) => card(p, true)).join('')}`);
  if (others.length) part.push(`<div class="my-group">公共树上其他人挂的（${others.length}）</div>${others.map((p) => card(p, false)).join('')}`);
  myPhotosList.innerHTML = part.join('');
}

async function removePhoto(item) {
  if (!item) return false;
  if (item.source === 'cloud') {
    await deleteCloudPhoto(item);
    await refreshCloud();
  } else if (item.source === 'private') {
    await deletePrivatePhoto(item);
    await loadPrivatePhotos();
  } else {
    await deleteUploadedPhoto(item.id);
  }
  await syncPhotos(true);
  return true;
}

if ($('myPhotosBtn')) {
  $('myPhotosBtn').addEventListener('click', () => {
    renderMyPhotos();
    myPhotosModal.hidden = false;
  });
}
if ($('myPhotosCloseBtn')) {
  $('myPhotosCloseBtn').addEventListener('click', () => { myPhotosModal.hidden = true; });
}
myPhotosModal.addEventListener('click', (e) => { if (e.target === myPhotosModal) myPhotosModal.hidden = true; });

myPhotosList.addEventListener('click', async (e) => {
  const noteBtn = e.target.closest('.my-note-del');
  if (noteBtn) {
    const photoId = noteBtn.dataset.photo;
    const note = listNotes(photoId)[Number(noteBtn.dataset.note)];
    if (!note) { renderMyPhotos(); return; }
    if (!window.confirm(`删掉这条留言？\n\n${note.nick || '路过的人'}：${note.text}`)) return;
    noteBtn.disabled = true;
    try {
      await deleteNote(photoId, note);
      renderMyPhotos();
      buildMarquee();
      if (currentPhotoIdx >= 0 && app.photos[currentPhotoIdx] && app.photos[currentPhotoIdx].id === photoId) {
        renderNoteList(photoId);
        refreshNotePreview(photoId);
      }
      showToast('这条留言删掉了 ✦');
    } catch (err) {
      console.warn('[myPhotos] 留言没删掉：', err);
      showToast('留言没删掉，可能是网络问题，等一下再试');
      noteBtn.disabled = false;
    }
    return;
  }

  const delBtn = e.target.closest('.my-del');
  if (delBtn) {
    const item = (app.photos || []).find((p) => p.id === delBtn.dataset.photo);
    if (!item) { renderMyPhotos(); return; }
    if (!window.confirm('把这张回忆从树上取下来？照片和它背面的留言都会一起删掉，找不回来')) return;
    delBtn.disabled = true;
    try {
      await removePhoto(item);
      renderMyPhotos();
      buildMarquee();
      showToast('这张回忆已经取下来了 ✦');
    } catch (err) {
      console.warn('[myPhotos] 照片没删掉：', err);
      showToast('没删掉，可能是网络问题，等一下再试');
      delBtn.disabled = false;
    }
    return;
  }

  // 点卡片任意位置：直接飞进这张照片，翻到背面看留言、写留言
  const itemEl = e.target.closest('.my-item');
  if (itemEl && itemEl.dataset.photo) {
    const idx = (app.photos || []).findIndex((p) => p.id === itemEl.dataset.photo);
    if (idx < 0) { showToast('这张照片暂时不在树上，刷新一下再试 ✦'); return; }
    myPhotosModal.hidden = true;
    openPolaroid(idx);
    // 等卡片飞进画面的动画走完再翻面，避免两层动画抢戏
    setTimeout(() => polaroidCard.classList.add('flipped'), 280);
  }
});

function renderNoteList(photoId) {
  const listEl = $('noteList');
  if (!listEl) return;
  const rows = listNotes(photoId);
  if (!rows.length) {
    listEl.innerHTML = `<div class="note-empty">${getMode() === 'private'
      ? '这里只有你自己，先写下第一句吧' : '还没有人留言，做第一个挂念的人 ✦'}</div>`;
    return;
  }
  listEl.innerHTML = rows.map((n) => `
    <div class="note-item">
      <div class="note-name">${escHtml(n.nick)}${n.mine ? ' <span class="note-mine">我</span>' : ''}</div>
      <div class="note-text">${escHtml(n.text)}</div>
    </div>`).join('');
  listEl.scrollTop = listEl.scrollHeight;
}

noteInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('noteSendBtn').click();
});

$('noteSendBtn').addEventListener('click', async () => {
  if (currentPhotoIdx < 0) return;
  const item = app.photos[currentPhotoIdx];
  const btn = $('noteSendBtn');
  if (btn.dataset.busy === '1') return;
  btn.dataset.busy = '1';
  try {
    const row = await addNote(item.id, $('noteNickInput').value, noteInput.value);
    if (!row) { return; }
    noteInput.value = '';
    $('noteNickInput').value = row.nick;
    renderNoteList(item.id);
    buildMarquee();
    $('noteSavedTip').textContent = getMode() === 'private'
      ? '已留在我的树上 ✓' : '已公开留在公共树上 ✓';
    refreshNotePreview(item.id);
  } finally {
    btn.dataset.busy = '0';
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'h') toggleUi();
  if (k === 'b') setBarHidden(!$('bottomBar').classList.contains('bar-hidden'));
  if (k === 'r') triggerReplay();
  if (e.key === 'Escape') { closePolaroid(); $('wishModal').hidden = true; }
  if (photoOpen && e.key === 'ArrowRight') openPolaroid(currentPhotoIdx + 1);
  if (photoOpen && e.key === 'ArrowLeft') openPolaroid(currentPhotoIdx - 1);
});

// 4. 放飞许愿星与碎钻烟花
const wishModal = $('wishModal');

// 许愿数据：云端优先（所有人共享）；云端还没拉到时，先用本机旧数据顶上，不让右侧空着
const WISH_MIGRATED_KEY = 'rui_tree_wish_migrated_v1';
function wishSource() {
  const raw = cloudWishes().length ? cloudWishes() : loadWishes();
  return raw
    .map((w) => ({ id: String((w && w.id) || ''), text: String((w && w.text) || '').trim(), at: w && w.at }))
    .filter((w) => w.text);
}
function wishDate(at) {
  if (!at) return '';
  const d = typeof at === 'number' ? new Date(at) : new Date(String(at));
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('zh-CN');
}
// 本机以前写的许愿，第一次连上云端时搬进去；全部搬成功才清本地，失败下次再试
async function migrateLocalWishes() {
  try {
    if (localStorage.getItem(WISH_MIGRATED_KEY)) return;
    const local = loadWishes().filter((w) => w && String(w.text || '').trim());
    if (!local.length) { localStorage.setItem(WISH_MIGRATED_KEY, '1'); return; }
    let ok = 0;
    for (const w of local.slice().reverse()) {
      try { if (await postCloudWish(String(w.text))) ok++; } catch {}
    }
    if (ok === local.length) {
      localStorage.setItem(WISH_MIGRATED_KEY, '1');
      localStorage.removeItem('xinzuan_wishes_v1');
    }
  } catch {}
}

// 右侧愿望带的每排字数：最多 15 个字；手机竖屏窄，按容器宽度自动减到 8 个字左右
function wishCols() {
  const el = $('wishMarquee');
  const mobile = (() => { try { return window.matchMedia('(max-width: 720px) and (orientation: portrait)').matches; } catch { return false; } })();
  const fs = mobile ? 10 : 11;
  const w = (el && el.clientWidth) || (mobile ? 96 : 192);
  const usable = w - 14;                       // 留出 ★ 和右边一点空隙
  return Math.max(6, Math.min(15, Math.floor(usable / fs)));
}

// 右侧愿望带：只滚愿望本身，不显示昵称
function buildWishMarquee() {
  const el = $('wishMarquee');
  const track = $('wishTrack');
  if (!el || !track) return;
  if (wishHidden()) {                       // 许愿内容整块藏起来
    el.hidden = true;
    track.style.animation = 'none';
    track.innerHTML = '';
    return;
  }
  let list = wishSource();
  // 本地验收用：?wishdemo=1 时补几条示例愿望，只用于看滚动效果，不写进本地存储
  if (/[?&]wishdemo=1/.test(location.search)) {
    const demo = [
      '希望瑞瑞和大家都天天开心',
      '第一次和瑞宝见面，那天真的好漂亮，超级幸福',
      '愿这里一直亮着，一起过好多好多个圣诞',
    ];
    const has = new Set(list.map((w) => String(w.text)));
    demo.forEach((t) => { if (!has.has(t)) list.push({ text: t, at: '' }); });
  }
  if (!list.length) { el.hidden = true; track.innerHTML = ''; return; }
  el.hidden = false;
  track.style.animation = 'none';
  // 每条愿望按 15 个字硬折行，排满就换到下一排；
  // 超过 15 个字的部分不再被截断，而是完整换行显示。
  const COLS = wishCols();
  const blocks = list.map((w) => {
    const chars = Array.from(String(w.text).replace(/\s+/g, ' ').trim());
    const firstLen = Math.min(chars.length, Math.max(1, COLS - 1));  // 第一排给 ★ 留一格，不顶边
    const pieces = [chars.slice(0, firstLen)];
    for (let i = firstLen; i < chars.length; i += COLS) pieces.push(chars.slice(i, i + COLS));
    // 最后一段只剩 1 个字时，从上一段挪 1 个字下来，别让孤零零一个字单独成排
    if (pieces.length > 1 && pieces[pieces.length - 1].length === 1) {
      const last = pieces.pop();
      const prev = pieces[pieces.length - 1];
      pieces[pieces.length - 1] = prev.slice(0, -1);
      pieces.push(prev.slice(-1).concat(last));
    }
    return pieces.map((p, i) => `<div class="mq-line">${i === 0 ? '<span class="star">★</span>' : ''}${escHtml(p.join(''))}</div>`);
  });
  const totalRows = blocks.reduce((n, b) => n + b.length, 0);
  // 和图上的留言带同一套滚法：不足 20 排就用空行把每条隔开，再整条匀速上移
  const VIS_ROWS = MQ_ROWS;
  const need = Math.max(0, VIS_ROWS - totalRows);
  const padEach = blocks.length ? Math.floor(need / blocks.length) : 0;
  const extra = need - padEach * blocks.length;
  const lines = [];
  blocks.forEach((b, i) => {
    b.forEach((l) => lines.push(l));
    const pads = padEach + (i < extra ? 1 : 0);
    for (let k = 0; k < pads; k++) lines.push('<div class="mq-line" aria-hidden="true">&nbsp;</div>');
  });
  const html = lines.join('');
  const rows = lines.length;
  track.innerHTML = `<div class="marquee-group">${html}</div>`
    + `<div class="marquee-group" aria-hidden="true">${html}</div>`;
  void track.offsetWidth;
  // 和左侧留言带同一节奏：每排 0.55 秒，两边看起来一起慢慢走
  track.style.animation = `marquee-run ${(rows * 0.55).toFixed(2)}s steps(${rows}, end) infinite`;
}

// 横竖屏或窗口宽度变了，每排字数会变，重排一次
let wishColsTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(wishColsTimer);
  wishColsTimer = setTimeout(() => { try { buildWishMarquee(); } catch {} }, 300);
});

function openWishModal() {
  renderWishes();
  wishModal.hidden = false;
  $('wishInput').focus();
}

function renderWishes() {
  const list = wishSource().slice().reverse();   // 最新的排在最上面
  $('wishWall').innerHTML = list.length
    ? list.map((w) => {
        const d = wishDate(w.at);
        // 只有 ?admin=1 打开时才出现删除按钮，普通访客看不到
        const del = ADMIN_MODE && w.id
          ? `<button class="wish-del" data-wish="${escHtml(w.id)}" title="删掉这条许愿">✕</button>`
          : '';
        return `<div class="wish-item"><span class="wish-text">★ ${escHtml(w.text)}${d ? ` <span style="opacity:.5">· ${d}</span>` : ''}</span>${del}</div>`;
      }).join('')
    : '<div class="wish-item" style="opacity:.55">还没有心愿，写下第一颗许愿星吧</div>';
}

// 管理员模式：许愿列表里点 ✕ 删任何一条（要口令）
$('wishWall').addEventListener('click', async (e) => {
  const btn = e.target.closest && e.target.closest('.wish-del');
  if (!btn) return;
  const id = btn.dataset.wish;
  if (!id || btn.disabled) return;
  if (!confirm('确定删掉这条许愿吗？删了就找不回来了')) return;
  btn.disabled = true;
  try {
    await deleteCloudWishAsAdmin(id);
    renderWishes();
    buildWishMarquee();
    showToast('已删掉这条许愿 ✦');
  } catch (err) {
    btn.disabled = false;
    showToast((err && err.message) || '没删掉，再试一次');
  }
});
$('wishBtn').addEventListener('click', openWishModal);
$('wishCancelBtn').addEventListener('click', () => { wishModal.hidden = true; });
wishModal.addEventListener('click', (e) => { if (e.target === wishModal) wishModal.hidden = true; });
$('wishSendBtn').addEventListener('click', async () => {
  const txt = $('wishInput').value.trim();
  if (!txt) { return; }
  const btn = $('wishSendBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    // 许愿进云端，所有人打开都能看到；写不进去就不假装成功
    const saved = await postCloudWish(txt);
    if (!saved) {                        // 云端没配置或表没建：退回本机，至少不丢
      showToast('云端没连上，先存在本机 ✦');
      saveWish(txt);
    }
  } catch (err) {
    console.warn('[wish] 写入云端失败：', err);
    showToast('许愿星没飞出去，检查下网络再试一次 ✦');
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  $('wishInput').value = '';
  wishModal.hidden = true;
  buildWishMarquee();
  app.launchWishStar();
});

// 烟花：一轮三朵，连着炸两轮；偶尔夹一枚从底部升空再炸的流星火箭，第一轮还放一次 HENRY
let fwRound = 0;
function fireOneRound(withText) {
  fwRound++;
  if (Math.random() < 0.7) app.launchRocket(8 + Math.random() * 5);   // 流星式上升再炸
  app.spawnFirework();
  setTimeout(() => app.spawnFirework(), 320);
  setTimeout(() => app.spawnFirework(), 680);
  if (withText) setTimeout(() => app.triggerTextFirework('HENRY'), 850);
}
function triggerFireworks() {
  fireOneRound(true);
  setTimeout(() => fireOneRound(false), 2400);
}
$('fireworkBtn').addEventListener('click', triggerFireworks);

// 5. 音乐律动（三合一：八音盒 / 联动网易云外放实时收音 / 捕获网页内录音频 / 本地音频）
let audioCtx = null, analyser = null, audioEl = null, liveStream = null, liveSource = null;
let boxEl = null, boxSource = null, boxIsAudio = false;
let audioMode = 'off'; // 'off' | 'box' | 'file' | 'mic' | 'tab'
let boxTimer = null;

// 八音盒：按《09's》（张函瑞）原曲和弦走向重编的八音盒分解（G# 大调，26 秒循环）
const BOX_NOTES = [
  [1244.51, 311.13],
  [932.33, 0],
  [783.99, 0],
  [932.33, 0],
  [1244.51, 466.16],
  [783.99, 0],
  [1244.51, 0],
  [932.33, 0],
  [830.61, 207.65],
  [622.25, 0],
  [523.25, 0],
  [622.25, 0],
  [830.61, 311.13],
  [523.25, 0],
  [830.61, 0],
  [622.25, 0],
  [1479.98, 369.99],
  [1108.73, 0],
  [880.0, 0],
  [1108.73, 0],
  [1479.98, 554.37],
  [880.0, 0],
  [1479.98, 0],
  [1108.73, 0],
  [1244.51, 311.13],
  [932.33, 0],
  [783.99, 0],
  [932.33, 0],
  [1244.51, 466.16],
  [783.99, 0],
  [1244.51, 0],
  [932.33, 0],
  [830.61, 207.65],
  [622.25, 0],
  [523.25, 0],
  [622.25, 0],
  [830.61, 311.13],
  [523.25, 0],
  [830.61, 0],
  [622.25, 0],
  [1318.51, 329.63],
  [987.77, 0],
  [783.99, 0],
  [987.77, 0],
  [1318.51, 493.88],
  [783.99, 0],
  [1318.51, 0],
  [987.77, 0],
  [1479.98, 369.99],
  [1108.73, 0],
  [932.33, 0],
  [1108.73, 0],
  [1479.98, 554.37],
  [932.33, 0],
  [1479.98, 0],
  [1108.73, 0],
  [1046.5, 261.63],
  [783.99, 0],
  [659.26, 0],
  [783.99, 0],
  [1046.5, 392.0],
  [659.26, 0],
  [1046.5, 0],
  [783.99, 0],
  [830.61, 207.65],
  [622.25, 0],
  [523.25, 0],
  [622.25, 0],
  [830.61, 311.13],
  [523.25, 0],
  [830.61, 0],
  [622.25, 0],
  [1244.51, 311.13],
  [932.33, 0],
  [783.99, 0],
  [932.33, 0],
  [1244.51, 466.16],
  [783.99, 0],
  [1244.51, 0],
  [932.33, 0],
  [830.61, 207.65],
  [622.25, 0],
  [523.25, 0],
  [622.25, 0],
  [830.61, 311.13],
  [523.25, 0],
  [830.61, 0],
  [622.25, 0],
  [1479.98, 369.99],
  [1108.73, 0],
  [880.0, 0],
  [1108.73, 0],
  [1479.98, 554.37],
  [880.0, 0],
  [1479.98, 0],
  [1108.73, 0],
  [1244.51, 311.13],
  [932.33, 0],
  [783.99, 0],
  [932.33, 0],
  [1244.51, 466.16],
  [783.99, 0],
  [1244.51, 0],
  [932.33, 0],
];
let noteIdx = 0;
const simEnergy = { bass: 0, mid: 0, treble: 0 };

async function ensureAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') await audioCtx.resume();
}

function stopAllAudio() {
  clearInterval(boxTimer);
  if (audioEl) audioEl.pause();
  if (boxEl) { boxEl.pause(); boxIsAudio = false; }
  if (liveSource) { try { liveSource.disconnect(); } catch {} liveSource = null; }
  if (liveStream) { liveStream.getTracks().forEach((t) => t.stop()); liveStream = null; }
  audioMode = 'off';
  simEnergy.bass = simEnergy.mid = simEnergy.treble = 0;
  $('musicBtn').textContent = '♪ 音乐律动：关';
  $('musicBtn').classList.remove('active');
  $('liveListenBtn').textContent = '🎙 联动外放音乐：关';
  $('liveListenBtn').classList.remove('active');
  $('tabAudioBtn').textContent = '🖥 捕获网页音频（耳机）';
  $('tabAudioBtn').classList.remove('active');
}

function strikeTone(freq, vol, dur, type = 'sine') {
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0008, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(vol, audioCtx.currentTime + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0005, audioCtx.currentTime + dur);
  osc.connect(gain); gain.connect(audioCtx.destination);
  osc.start(); osc.stop(audioCtx.currentTime + dur + 0.03);
}

function playBoxNote() {
  if (audioMode !== 'box' || !audioCtx) return;
  const [mel, bass] = BOX_NOTES[noteIdx++ % BOX_NOTES.length];
  strikeTone(mel, 0.105, 0.72, 'sine');
  strikeTone(mel * 2, 0.024, 0.34, 'triangle');
  if (bass > 0) { strikeTone(bass, 0.085, 0.95, 'sine'); simEnergy.bass = 1.0; }
  else simEnergy.bass = Math.max(simEnergy.bass, 0.45);
  simEnergy.mid = 0.88; simEnergy.treble = 0.95;
}

// 音频直出时的模拟节拍：让树的呼吸跟着歌走
function pulseVisual() {
  if (audioMode !== 'box') return;
  simEnergy.bass = 0.45 + Math.random() * 0.4;
  simEnergy.mid = 0.55 + Math.random() * 0.35;
  simEnergy.treble = 0.6 + Math.random() * 0.35;
}
// 八音盒曲目：① 星钻圣诞树（原曲改编） ② 新上传曲目
let boxTrack = 2;   // 打开默认放曲目 ②
const boxCache = {};

function ensureAnalyser() {
  if (!analyser) {
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    analyser.connect(audioCtx.destination);
  }
}

function getBoxAudio(track) {
  // 曲目②优先复用页面开头预加载的那个元素，别拿两个元素同时放同一首歌
  if (track === 2 && window.__bgm) return { el: window.__bgm };
  if (boxCache[track]) return boxCache[track];
  const el = new Audio(`./assets/${track === 2 ? 'musicbox2' : 'musicbox'}.m4a?v=203`);
  el.loop = true;
  el.volume = 0.9;
  el.preload = 'auto';
  // 直出扬声器：不经 WebAudio，手机的静音键/静音模式也不会把它掐掉
  boxCache[track] = { el };
  return boxCache[track];
}

function markBoxUI(track, on) {
  $('musicBtn').textContent = on ? `♪ 音乐 · 曲目${track}：开` : '♪ 音乐律动：关';
  $('musicBtn').classList.toggle('active', on);
  document.querySelectorAll('#boxTrackGroup .pill').forEach((b) => {
    b.classList.toggle('active', on && Number(b.dataset.track) === track);
  });
}

// 开始放某首曲目：整段里不 await 任何异步，保证 play() 就在用户手势的同步栈里（手机才肯放）
function startBox(track) {
  const { el } = getBoxAudio(track);
  if (boxEl && boxEl !== el) { try { boxEl.pause(); } catch {} }
  if (audioEl) { try { audioEl.pause(); } catch {} }
  if (liveStream) { liveStream.getTracks().forEach((t) => t.stop()); liveStream = null; }
  try { el.currentTime = 0; } catch {}
  boxEl = el;
  boxIsAudio = true;
  boxTrack = track;
  audioMode = 'box';
  window.__boxEl = el;
  clearInterval(boxTimer);
  boxTimer = setInterval(pulseVisual, 170);
  markBoxUI(track, true);
  const p = el.play();
  if (p && p.catch) {
    p.catch((err) => {
      console.warn('[music] 播放被拦：', err && err.name);
      if (boxEl === el) { boxEl = null; boxIsAudio = false; audioMode = 'off'; markBoxUI(track, false); }
    });
  }
  return p;
}

$('musicBtn').addEventListener('click', () => {
  if (audioMode === 'box' || audioMode === 'file') {
    stopAllAudio();
    markBoxUI(boxTrack, false);
    try { localStorage.setItem('rui_tree_music_off', '1'); } catch {}
    return;
  }
  try { localStorage.removeItem('rui_tree_music_off'); } catch {}
  if (audioEl) {
    audioMode = 'file';
    audioEl.play();
    $('musicBtn').textContent = '♪ 本地音乐律动：开';
    $('musicBtn').classList.add('active');
    
  } else {
    startBox(boxTrack);
  }
});

// 打开页面默认放曲目 ②：进来先试一次；被浏览器拦住后，每次点/摸屏幕都在手势里同步开播
function kickMusic() {
  if (audioMode === 'file') return;
  if (window.__bgm && !window.__bgm.paused) { adoptBgm(); return; }   // 页面开头那段已经放起来了，只接管 UI
  if (audioMode === 'box' && boxEl && !boxEl.paused) return;
  let off = '';
  try { off = localStorage.getItem('rui_tree_music_off') || ''; } catch {}
  if (off === '1') return;
  startBox(boxTrack);
}
['pointerdown', 'touchstart', 'click', 'keydown'].forEach((ev) => {
  window.addEventListener(ev, kickMusic, { capture: true, passive: true });
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(kickMusic, 60); });
setTimeout(kickMusic, 400);
// 还没响就在屏幕下方给一个明显的「点这里播放音乐」按钮
setTimeout(() => {
  if (boxEl && !boxEl.paused) return;
  try { if (localStorage.getItem('rui_tree_music_off') === '1') return; } catch {}
  if (document.getElementById('musicHint')) return;
  const tip = document.createElement('button');
  tip.id = 'musicHint';
  tip.textContent = '♪ 点这里播放音乐';
  tip.style.cssText = 'position:fixed;left:50%;bottom:110px;transform:translateX(-50%);z-index:9999;padding:11px 20px;border-radius:999px;border:1px solid rgba(150,255,215,.55);background:rgba(6,32,26,.85);color:#dcfff1;font-size:15px;letter-spacing:1px;box-shadow:0 6px 22px rgba(0,0,0,.35);backdrop-filter:blur(6px)';
  tip.addEventListener('click', (e) => {
    e.stopPropagation();
    kickMusic();
    setTimeout(() => { if (boxEl && !boxEl.paused) tip.remove(); }, 400);
  });
  document.body.appendChild(tip);
  // 只要真的响起来了，就别再杵着这个按钮
  const killer = setInterval(() => {
    const playing = (boxEl && !boxEl.paused) || (window.__bgm && !window.__bgm.paused);
    if (playing) { clearInterval(killer); tip.remove(); }
  }, 500);
}, 1800);
const boxTrackGroupEl = $('boxTrackGroup');
if (boxTrackGroupEl) {
  boxTrackGroupEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-track]');
    if (!btn) return;
    const track = Number(btn.dataset.track);
    boxTrack = track;
    startBox(track);
  });
}
// 联动网易云 / QQ音乐等任意正在外放的播放器（高保真关闭降噪收音）
$('liveListenBtn').addEventListener('click', async () => {
  if (audioMode === 'mic') { stopAllAudio();  return; }
  try {
    await ensureAudioCtx();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    stopAllAudio();
    liveStream = stream;
    liveSource = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    liveSource.connect(analyser);
    audioMode = 'mic';
    $('liveListenBtn').textContent = '🎙 联动外放音乐：开';
    $('liveListenBtn').classList.add('active');
    
  } catch {
    
  }
});

// 戴耳机听网页版网易云/歌厅音乐时：纯数字捕获浏览器标签页音频
$('tabAudioBtn').addEventListener('click', async () => {
  if (audioMode === 'tab') { stopAllAudio();  return; }
  try {
    await ensureAudioCtx();
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    stream.getVideoTracks().forEach((t) => t.stop());
    if (!stream.getAudioTracks().length) {
      
      return;
    }
    stopAllAudio();
    liveStream = stream;
    liveSource = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    liveSource.connect(analyser);
    audioMode = 'tab';
    $('tabAudioBtn').textContent = '🖥 网页音频捕获：开';
    $('tabAudioBtn').classList.add('active');
    stream.getAudioTracks()[0].addEventListener('ended', stopAllAudio);
    
  } catch {
    
  }
});

$('musicFileInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  await ensureAudioCtx();
  stopAllAudio();
  if (audioEl) { audioEl.pause(); URL.revokeObjectURL(audioEl.src); }
  audioEl = new Audio(URL.createObjectURL(file));
  audioEl.loop = true;
  const src = audioCtx.createMediaElementSource(audioEl);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.72;
  src.connect(analyser); analyser.connect(audioCtx.destination);
  await audioEl.play();
  audioMode = 'file';
  $('musicBtn').textContent = '♪ 本地音乐律动：开';
  $('musicBtn').classList.add('active');
  
});

const freqData = new Uint8Array(128);
(function tickBeat() {
  requestAnimationFrame(tickBeat);
  let tBass = 0, tMid = 0, tTreble = 0;
  const liveAudio = audioMode === 'file' || audioMode === 'mic' || audioMode === 'tab'
    || (audioMode === 'box' && boxIsAudio);
  if (liveAudio && analyser) {
    analyser.getByteFrequencyData(freqData);
    let bSum = 0, mSum = 0, hSum = 0;
    for (let i = 0; i < 7; i++) bSum += freqData[i];
    for (let i = 7; i < 28; i++) mSum += freqData[i];
    for (let i = 28; i < 68; i++) hSum += freqData[i];
    const gainBoost = audioMode === 'mic' ? 1.55 : 1.0;
    tBass = Math.min(1.25, Math.pow((bSum / (7 * 255)) * gainBoost, 1.1) * 1.7);
    tMid = Math.min(1.15, (mSum / (21 * 255)) * 1.6 * gainBoost);
    tTreble = Math.min(1.15, (hSum / (40 * 255)) * 1.8 * gainBoost);
  } else if (audioMode === 'box') {
    simEnergy.bass *= 0.945;
    simEnergy.mid *= 0.955;
    simEnergy.treble *= 0.93;
    tBass = simEnergy.bass;
    tMid = simEnergy.mid;
    tTreble = simEnergy.treble;
  }
  app.ctrl.bass += (tBass - app.ctrl.bass) * 0.22;
  app.ctrl.mid += (tMid - app.ctrl.mid) * 0.2;
  app.ctrl.treble += (tTreble - app.ctrl.treble) * 0.24;
  app.ctrl.beat = Math.min(1.1, app.ctrl.bass * 0.65 + app.ctrl.treble * 0.35);
})();

// 6. 接入防误触精准手势控制器
// 摄像头预览窗可以收成小圆点：收起后只藏画面，识别照常跑
const CAM_MINI_KEY = 'rui_tree_cam_mini_v1';
function applyCamMini(on) {
  const box = $('camBox');
  if (!box) return;
  box.classList.toggle('mini', !!on);
  const btn = $('camMiniBtn');
  if (btn) {
    btn.textContent = on ? '◉' : '◌';
    btn.title = on ? '展开摄像头预览' : '收起摄像头预览';
  }
  try { localStorage.setItem(CAM_MINI_KEY, on ? '1' : '0'); } catch {}
}
if ($('camMiniBtn')) {
  $('camMiniBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const box = $('camBox');
    applyCamMini(!box.classList.contains('mini'));
  });
}
try { if (localStorage.getItem(CAM_MINI_KEY) === '1') applyCamMini(true); else applyCamMini(false); } catch {}
createGestureController({
  video: $('webcam'),
  camBox: $('camBox'),
  gestureBtn: $('gestureBtn'),
  gestureTag: $('gestureTag'),
  onToast: showToast,
  handlers: {
    isPhotoOpen: () => photoOpen,
    isTypingPaused: () => polaroidCard.classList.contains('flipped') || !wishModal.hidden,
    onPalmSteer: (delta) => { app.ctrl.targetRotY += delta; },
    onPinchPhoto: nextSequentialPhoto,
    onClosePhoto: closePolaroid,
    onGatherTree: () => selectShape('tree', '圣诞树'),
    onScatterNebula: () => selectShape('nebula', '散落星云'),
    onFirework: () => {
      app.spawnFirework();
      setTimeout(() => app.spawnFirework(), 260);
      setTimeout(() => app.spawnFirework(), 540);
      
    },
    onDiamondRain: triggerRain,
    // 手势调景别：✌🏻 拉远、🤟 拉近、🫰🏻 回到默认
    onZoomFar: () => {
      const b = app.ctrl.baseZoom || 30.2;
      app.ctrl.targetZoom = Math.min(b * 1.35, app.ctrl.targetZoom + b * 0.1);
    },
    onZoomNear: () => {
      const b = app.ctrl.baseZoom || 30.2;
      app.ctrl.targetZoom = Math.max(b * 0.55, app.ctrl.targetZoom - b * 0.1);
    },
    onZoomReset: () => {
      app.ctrl.targetZoom = app.ctrl.baseZoom || 30.2;
    },
  },
});

// —— 管理员模式：带 ?admin 打开时，树上每一张照片都能删（要口令） ——
if (ADMIN_MODE) {
  document.body.classList.add('admin-mode');
  setTimeout(() => {
    showToast('管理员模式：树上任何一张都能删 ✦');
  }, 2600);
}
// 页面开头那段脚本可能已经把曲目②放起来了：把 UI、节拍、提示按钮一起接上
function adoptBgm() {
  const el = window.__bgm;
  if (!el || el.paused) return false;
  if (boxEl === el) return true;
  boxEl = el;
  audioMode = 'box';
  boxTrack = 2;
  boxIsAudio = true;
  clearInterval(boxTimer);
  boxTimer = setInterval(pulseVisual, 170);
  markBoxUI(2, true);
  const tip = document.getElementById('musicHint');
  if (tip) tip.remove();
  return true;
}
if (!adoptBgm()) {
  setTimeout(adoptBgm, 600);
  setTimeout(adoptBgm, 1600);
}