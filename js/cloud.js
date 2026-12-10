// 瑞星回忆林 · 云端读写（Supabase 公共树：照片 / 留言 / 存储桶）
// 不依赖 supabase-js，全部走 REST + Storage HTTP 接口；CONFIG 为空时整体自动降级为本地模式。

import { SUPABASE_URL, SUPABASE_ANON_KEY, PHOTO_BUCKET } from './cloud-config.js';
import { currentUser, accessToken } from './auth.js';

export const cloudReady = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

const BASE = String(SUPABASE_URL || '').replace(/\/+$/, '');
const TREE_NAME = '瑞星回忆林';
const MAX_SIDE = 1400;      // 上传前压到这个长边，省流量也省空间
const JPEG_QUALITY = 0.86;

function hdr(extra = {}) {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    ...extra,
  };
}

function cleanNick(nick) {
  return String(nick || '').trim().slice(0, 10) || '匿名星旅人';
}

// —— 本机身份：只用来判断"这张照片是不是我自己挂的"，存在浏览器里 ——
function readOwner() {
  try {
    let id = localStorage.getItem('xinzuan_owner_id_v1');
    if (!id) {
      id = `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem('xinzuan_owner_id_v1', id);
    }
    return id;
  } catch {
    return 'no-store';
  }
}
export const MY_OWNER = readOwner();

// 当前归属：登录了就跟着账号走（uid），换电脑/换浏览器也认得这些照片是自己的；没登录才退回本机码。
export function myOwner() {
  try {
    const u = typeof currentUser === 'function' ? currentUser() : null;
    if (u && u.id) return u.id;
  } catch {}
  return MY_OWNER;
}

// 本机记下自己传过的云端照片 id（表里没有 owner 列时也能认出哪些是自己挂的）
const MINE_KEY = 'xinzuan_my_cloud_ids_v1';
export function myCloudIds() {
  try { return JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); } catch { return []; }
}
function rememberMyCloudId(id) {
  if (!id) return;
  try {
    const list = myCloudIds();
    if (!list.includes(id)) {
      list.push(id);
      localStorage.setItem(MINE_KEY, JSON.stringify(list.slice(-300)));
    }
  } catch {}
}

export function isMyCloudPhoto(p) {
  if (!(p && p.source === 'cloud')) return false;
  if (p.owner && (p.owner === myOwner() || p.owner === MY_OWNER)) return true;
  return !!p.cloudId && myCloudIds().includes(String(p.cloudId));
}

// 登录后把「这台设备」以前上传的记录认领到账号名下（每台设备 + 每个账号只做一次，之后全自动）
export async function claimDeviceRecords() {
  const u = currentUser();
  if (!u || !u.id) return 0;
  const dev = MY_OWNER;
  if (!dev || dev === u.id) return 0;
  const flag = `xinzuan_claim_v1_${u.id}_${dev}`;
  try { if (localStorage.getItem(flag)) return 0; } catch {}
  let moved = 0;
  for (const table of ['tree_photos', 'tree_notes', 'tree_wishes']) {
    try {
      const res = await fetch(`${BASE}/rest/v1/${table}?owner=eq.${encodeURIComponent(dev)}&select=id`, {
        method: 'PATCH',
        headers: hdr({ 'Content-Type': 'application/json', Prefer: 'return=representation' }),
        body: JSON.stringify({ owner: String(u.id) }),
      });
      if (res.ok) {
        const rows = await res.json().catch(() => []);
        if (Array.isArray(rows)) moved += rows.length;
      }
    } catch {}
  }
  try { localStorage.setItem(flag, String(moved)); } catch {}
  return moved;
}

// 昵称跟着账号走：从该账号在云端留下的记录里读回最近用过的昵称（换设备/清缓存后自动恢复）
export async function fetchMyNick() {
  const u = typeof currentUser === 'function' ? currentUser() : null;
  if (!u || !u.id) return '';
  const uid = encodeURIComponent(u.id);
  for (const table of ['tree_photos', 'tree_notes']) {
    try {
      const res = await fetch(`${BASE}/rest/v1/${table}?owner=eq.${uid}&select=nick&order=created_at.desc&limit=12`, { headers: hdr() });
      if (!res.ok) continue;
      const rows = await res.json().catch(() => null);
      if (!Array.isArray(rows)) continue;
      for (const r of rows) {
        const n = String((r && r.nick) || '').trim();
        if (n && n !== '匿名星旅人') return n.slice(0, 10);
      }
    } catch {}
  }
  return '';
}

// —— 内存缓存：给同步渲染用（listNotes / loadAllPhotos 都是同步接口）——
let photoList = [];
let noteMap = {};
let loadedOnce = false;
let wishList = [];          // 云端许愿：{ id, owner, text, at }
let wishLoaded = false;

export function cloudPhotos() { return photoList; }
export function cloudNoteRows(photoId) { return noteMap[photoId] || []; }
export function cloudLoaded() { return loadedOnce; }
export function cloudPhotoCount() { return photoList.length; }
export function cloudWishes() { return wishList; }
export function wishCloudLoaded() { return wishLoaded; }

export function appendCloudNote(photoId, row) {
  const key = String(photoId);
  if (!noteMap[key]) noteMap[key] = [];
  noteMap[key].push(row);
}

function mapPhoto(row) {
  let nick = String(row.nick || '').trim();
  if (nick === '匿名星旅人') nick = '';          // 旧数据里的默认匿名名，统一按匿名显示
  return {
    id: `cloud-${row.id}`,
    cloudId: row.id,
    owner: String(row.owner || ''),
    path: String(row.path || ''),
    title: nick ? `${nick} 挂的回忆` : '路过的人 挂的回忆',
    url: row.url,
    // 树上用缩略图（tree-photos/thumbs/…），点开看大图时仍用原图 url
    thumbUrl: String(row.url || '').includes('/tree-photos/')
      ? String(row.url).replace('/tree-photos/', '/tree-photos/thumbs/')
      : '',
    source: 'cloud',
    nick,
  };
}

// Supabase 单次最多只回 1000 行，limit 写再大也会被静默截断 —— 所以必须分页取全量
const PAGE_MAX = 1000;
async function fetchAllRows(table, select, extraQ) {
  const rows = [];
  for (let off = 0; off < 20000; off += PAGE_MAX) {
    const url = `${BASE}/rest/v1/${table}?select=${select}${extraQ ? `&${extraQ}` : ''}&limit=${PAGE_MAX}&offset=${off}`;
    const res = await fetch(url, { headers: hdr() });
    if (!res.ok) return { ok: false, status: res.status, rows };
    const part = await res.json().catch(() => null);
    if (!Array.isArray(part)) return { ok: true, status: 200, rows };
    rows.push(...part);
    if (part.length < PAGE_MAX) break;
  }
  return { ok: true, status: 200, rows };
}

// 照片列表：表里有 owner 列就带上，没有就自动退回（否则整棵树一张照片都读不出来）
async function fetchPhotoRows() {
  const withOwner = await fetchAllRows('tree_photos', 'id,url,path,nick,owner,created_at', 'order=created_at.asc');
  if (withOwner.ok) return withOwner;
  return fetchAllRows('tree_photos', 'id,url,path,nick,created_at', 'order=created_at.asc');
}

// 拉取公共树上的全部照片与留言
export async function refreshCloud() {
  if (!cloudReady) return false;
  try {
    const [pRes, nRes, wRes] = await Promise.all([
      fetchPhotoRows(),
      fetch(`${BASE}/rest/v1/tree_notes?select=id,photo_id,nick,body,owner,created_at&order=created_at.asc&limit=1500`, { headers: hdr() }),
      fetchAllRows('tree_wishes', 'id,body,owner,created_at', 'order=created_at.asc').catch(() => null),
    ]);
    if (!pRes.ok) throw new Error(`photos ${pRes.status}`);
    const rows = pRes.rows || [];
    photoList = (Array.isArray(rows) ? rows : []).filter((r) => r && r.url).map(mapPhoto);

    const next = {};
    if (nRes.ok) {
      const nRows = await nRes.json();
      (Array.isArray(nRows) ? nRows : []).forEach((r) => {
        if (!r || !r.photo_id || !r.body) return;
        const key = String(r.photo_id);
        (next[key] = next[key] || []).push({
          id: String(r.id || ''),
          owner: String(r.owner || ''),
          nick: String(r.nick || '').trim() || '匿名星旅人',
          text: String(r.body),
          at: Date.parse(r.created_at) || 0,
          mine: !!r.owner && (String(r.owner) === myOwner() || String(r.owner) === MY_OWNER),
        });
      });
    }
    noteMap = next;

    // 许愿表还没建时这一步会 404，不影响照片和留言，先按空列表走
    if (wRes && wRes.ok) {
      const wRows = Array.isArray(wRes.rows) ? wRes.rows : [];
      wishList = (Array.isArray(wRows) ? wRows : [])
        .filter((r) => r && String(r.body || '').trim())
        .map((r) => ({
          id: String(r.id || ''),
          owner: String(r.owner || ''),
          text: String(r.body),
          at: Date.parse(r.created_at) || 0,
        }));
      wishLoaded = true;
    }

    loadedOnce = true;
    return true;
  } catch (err) {
    console.warn('[cloud] 读取失败，先用本地照片顶上：', err);
    return false;
  }
}

// 上传前把照片压小，避免几十兆的原图直接塞进免费空间
async function shrink(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const longest = Math.max(bitmap.width, bitmap.height) || 1;
    const scale = Math.min(1, MAX_SIDE / longest);
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (blob) return blob;
    return file;
  } catch {
    return file;
  }
}

// 缩略图：树上只加载这个（长边 360），点开看大图才用原图
async function makeThumbBlob(blob, side = 360) {
  try {
    const bmp = await createImageBitmap(blob);
    const longest = Math.max(bmp.width, bmp.height) || 1;
    const k = Math.min(1, side / longest);
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  } catch {
    return null;
  }
}

function pickExt(type) {  const t = String(type || '').toLowerCase();
  if (t.includes('png')) return 'png';
  if (t.includes('webp')) return 'webp';
  if (t.includes('gif')) return 'gif';
  return 'jpg';
}

// 单张：先传存储桶，再写一条照片记录
export async function uploadCloudPhoto(file, nick) {
  if (!cloudReady) return null;
  if (!currentUser()) throw new Error('先登录再挂照片');
  const blob = await shrink(file);
  const stamp = Date.now();
  const day = new Date(stamp).toISOString().slice(0, 10);
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${day}/${stamp}-${rand}.${pickExt(blob.type || file.type)}`;

  const upRes = await fetch(`${BASE}/storage/v1/object/${PHOTO_BUCKET}/${path}`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': blob.type || 'image/jpeg', 'x-upsert': 'true', 'cache-control': '31536000' }),
    body: blob,
  });
  if (!upRes.ok) throw new Error(`上传照片失败 ${upRes.status}`);

  // 同一张同时传一份缩略图到 thumbs/，树上就只下这张小图（失败不影响主流程）
  try {
    const thumb = await makeThumbBlob(blob, 360);
    if (thumb) {
      await fetch(`${BASE}/storage/v1/object/${PHOTO_BUCKET}/thumbs/${path}`, {
        method: 'POST',
        headers: hdr({ 'Content-Type': 'image/jpeg', 'x-upsert': 'true', 'cache-control': '31536000' }),
        body: thumb,
      });
    }
  } catch {}

  const url = `${BASE}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`;
  const baseBody = { url, path, nick: cleanNick(nick), tree_name: TREE_NAME };
  const post = (body) => fetch(`${BASE}/rest/v1/tree_photos`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': 'application/json', Prefer: 'return=representation' }),
    body: JSON.stringify(body),
  });
  // 表里有 owner 列就带上归属；没有这个列时自动退回，不让整次上传失败
  let insRes = await post({ ...baseBody, owner: myOwner() });
  if (!insRes.ok && insRes.status === 400) insRes = await post(baseBody);
  if (!insRes.ok) throw new Error(`写入照片记录失败 ${insRes.status}`);
  const rows = await insRes.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (row && row.id) rememberMyCloudId(String(row.id));
  return row ? mapPhoto(row) : null;
}

export async function uploadCloudPhotos(files, nick) {
  const list = Array.from(files || []).filter((f) => f && String(f.type).startsWith('image/'));
  const done = [];
  let failed = 0;
  for (const file of list) {
    try {
      const photo = await uploadCloudPhoto(file, nick);
      if (photo) done.push(photo);
      else failed += 1;
    } catch (err) {
      failed += 1;
      console.warn('[cloud] 单张照片没传上去：', err);
    }
  }
  return { photos: done, failed };
}

// 留言：写到某张照片背面，所有人可见
export async function postCloudNote(photoId, nick, text) {
  if (!cloudReady) return null;
  const body = String(text || '').trim().slice(0, 200);
  if (!body) return null;
  const name = cleanNick(nick);
  const res = await fetch(`${BASE}/rest/v1/tree_notes`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': 'application/json', Prefer: 'return=representation' }),
    body: JSON.stringify({ photo_id: String(photoId), nick: name, body, owner: myOwner() }),
  });
  if (!res.ok) throw new Error(`留言写入失败 ${res.status}`);
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  return {
    id: row ? String(row.id || '') : '',
    nick: name,
    text: body,
    at: row ? (Date.parse(row.created_at) || Date.now()) : Date.now(),
  };
}

// 许愿：写进云端，所有人可见；不带昵称，只存内容和本机随机标识
export async function postCloudWish(text) {
  const body = String(text || '').trim().slice(0, 120);
  if (!body || !cloudReady) return null;
  const res = await fetch(`${BASE}/rest/v1/tree_wishes`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': 'application/json', Prefer: 'return=representation' }),
    body: JSON.stringify({ body, owner: myOwner() }),
  });
  if (!res.ok) throw new Error(`许愿写入失败 ${res.status}`);
  const rows = await res.json().catch(() => []);
  const row = Array.isArray(rows) ? rows[0] : null;
  const item = {
    id: row ? String(row.id || '') : '',
    owner: myOwner(),
    text: body,
    at: row ? (Date.parse(row.created_at) || Date.now()) : Date.now(),
  };
  wishList = wishList.concat([item]);
  if (wishList.length > 2000) wishList = wishList.slice(-2000);
  wishLoaded = true;
  return item;
}

// 删掉自己写的许愿（别人的删不动）
export async function deleteCloudWish(wishId) {
  if (!cloudReady || !wishId) return false;
  const res = await fetch(`${BASE}/rest/v1/rpc/own_del_wish`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p: MY_OWNER, i: String(wishId) }),
  });
  if (!res.ok) return false;
  const rows = await res.json().catch(() => 0);
  const n = Array.isArray(rows) ? Number(rows[0]) || 0 : Number(rows) || 0;
  if (!n) return false;
  wishList = wishList.filter((w) => w.id !== String(wishId));
  return true;
}

// 管理员删许愿：只有 ?admin=1 的链接、输对口令才删得动
export async function deleteCloudWishAsAdmin(wishId) {
  if (!cloudReady || !wishId) return false;
  let pass = savedAdminPass();
  if (!pass) {
    pass = (window.prompt('输入管理员口令（只有管理员能删许愿）') || '').trim();
    if (!pass) return false;
  }
  const res = await fetch(`${BASE}/rest/v1/rpc/admin_delete_wish`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p_pass: pass, p_id: String(wishId) }),
  });
  if (res.status === 400 || res.status === 404) {
    saveAdminPass('');
    throw new Error('口令不对或权限没开，再试一次');
  }
  if (!res.ok) throw new Error(`删除失败 ${res.status}`);
  saveAdminPass(pass);
  const rows = await res.json().catch(() => 0);
  const n = Array.isArray(rows) ? Number(rows[0]) : Number(rows);
  if (!n) throw new Error('没删掉，这条可能已经被移除了');
  wishList = wishList.filter((w) => w.id !== String(wishId));
  return true;
}

// —— 管理员模式：只有带 ?admin 的链接才显示"谁都能删"，平时只能删自己挂的 ——
export const ADMIN_MODE = (() => {
  try {
    const q = new URLSearchParams(location.search);
    return q.has('admin') || q.has('管理');
  } catch { return false; }
})();

const ADMIN_KEY = 'rui_tree_admin_pass';

export function savedAdminPass() {
  try { return localStorage.getItem(ADMIN_KEY) || ''; } catch { return ''; }
}
export function saveAdminPass(pass) {
  try {
    if (pass) localStorage.setItem(ADMIN_KEY, pass);
    else localStorage.removeItem(ADMIN_KEY);
  } catch {}
}

// 删自己挂的：库里的 owner 跟本机身份对上才删得动
async function ownDelete(kind, id) {
  if (!cloudReady || !id) return 0;
  const res = await fetch(`${BASE}/rest/v1/rpc/own_del`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p: MY_OWNER, t: kind, i: String(id) }),
  });
  if (!res.ok) return 0;
  const rows = await res.json().catch(() => 0);
  return Array.isArray(rows) ? Number(rows[0]) || 0 : Number(rows) || 0;
}

async function adminDelete(kind, id) {
  if (!cloudReady || !id) return 0;
  let pass = savedAdminPass();
  if (!pass) {
    pass = (window.prompt('输入管理员口令（只有管理员能删别人的照片/留言）') || '').trim();
    if (!pass) return 0;
  }
  const res = await fetch(`${BASE}/rest/v1/rpc/adm`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p: pass, t: kind, i: String(id) }),
  });
  if (res.status === 400) {
    saveAdminPass('');
    throw new Error('口令不对，再试一次');
  }
  if (!res.ok) throw new Error(`删除失败 ${res.status}`);
  saveAdminPass(pass);
  const rows = await res.json().catch(() => 0);
  const n = Array.isArray(rows) ? Number(rows[0]) : Number(rows);
  if (!n) throw new Error('没删掉，这张可能已经被移除了');
  return n;
}

// 删掉某一条留言：自己的直接删，别人的只有管理员模式删得动
export async function deleteCloudNote(noteId, isMine) {
  if (!cloudReady || !noteId) return false;
  let done = isMine ? await ownDelete('note', noteId) : 0;
  if (!done && ADMIN_MODE) done = await adminDelete('note', noteId);
  if (!done) throw new Error('只能删自己的留言');
  Object.keys(noteMap).forEach((key) => {
    noteMap[key] = (noteMap[key] || []).filter((n) => n.id !== noteId);
  });
  return true;
}

// 删掉一张照片：自己的直接删，别人的只有管理员模式删得动（会问口令）
export async function deleteCloudPhoto(photo) {
  if (!cloudReady || !photo || !photo.cloudId) return false;
  let done = isMyCloudPhoto(photo) ? await ownDelete('photo', photo.cloudId) : 0;
  if (!done && ADMIN_MODE) done = await adminDelete('photo', photo.cloudId);
  if (!done) throw new Error('只能删自己挂的照片');
  photoList = photoList.filter((p) => p.cloudId !== photo.cloudId);
  delete noteMap[String(photo.cloudId)];
  return true;
}

// —— 私密树（登录后）：照片存私有存储桶 + private_photos 表，只有本人能读 ——
const PRIVATE_BUCKET = 'tree-private';
let privList = [];
let privLoaded = false;

export function privateCloudPhotos() { return privList; }
export function privateCloudLoaded() { return privLoaded; }

function userHdr(extra = {}) {
  const t = accessToken() || SUPABASE_ANON_KEY;
  return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${t}`, ...extra };
}

async function signPrivatePath(path) {
  if (!path) return '';
  try {
    const res = await fetch(`${BASE}/storage/v1/object/sign/${PRIVATE_BUCKET}/${path}`, {
      method: 'POST',
      headers: userHdr({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 7 }),
    });
    if (!res.ok) return '';
    const j = await res.json();
    if (!j || !j.signedURL) return '';
    return `${BASE}/storage/v1${j.signedURL}`;
  } catch { return ''; }
}

// 拉自己账号下的私密照片（换设备登录同一账号就能看到）
export async function loadPrivatePhotos() {
  const u = currentUser();
  if (!u) { privList = []; privLoaded = false; return false; }
  try {
    const res = await fetch(`${BASE}/rest/v1/private_photos?select=id,path,nick,created_at&order=created_at.desc&limit=80`, { headers: userHdr() });
    if (!res.ok) throw new Error(`private_photos ${res.status}`);
    const rows = await res.json();
    const out = [];
    for (const r of (Array.isArray(rows) ? rows : [])) {
      const url = await signPrivatePath(r.path);
      if (!url) continue;
      const nick = String(r.nick || '').trim();
      out.push({
        id: `priv-${r.id}`, cloudId: String(r.id), path: String(r.path || ''),
        owner: u.id, url, source: 'private', scope: 'private',
        title: nick ? `${nick} 挂的回忆` : '我挂的回忆',
        nick,
      });
    }
    privList = out;
    privLoaded = true;
    return true;
  } catch (err) {
    console.warn('[cloud] 私密照片读取失败：', err);
    return false;
  }
}

export async function uploadPrivatePhoto(file, nick) {
  const u = currentUser();
  if (!u) throw new Error('先登录再挂私密照片');
  const blob = await shrink(file);
  const stamp = Date.now();
  const path = `${u.id}/${stamp}-${Math.random().toString(36).slice(2, 8)}.${pickExt(blob.type || file.type)}`;

  const upRes = await fetch(`${BASE}/storage/v1/object/${PRIVATE_BUCKET}/${path}`, {
    method: 'POST',
    headers: userHdr({ 'Content-Type': blob.type || 'image/jpeg', 'x-upsert': 'true', 'cache-control': '31536000' }),
    body: blob,
  });
  if (!upRes.ok) throw new Error(`私密照片上传失败 ${upRes.status}`);

  const insRes = await fetch(`${BASE}/rest/v1/private_photos`, {
    method: 'POST',
    headers: userHdr({ 'Content-Type': 'application/json', Prefer: 'return=representation' }),
    body: JSON.stringify({ owner: u.id, path, nick: cleanNick(nick) }),
  });
  if (!insRes.ok) throw new Error(`私密照片记录写入失败 ${insRes.status}`);
  const rows = await insRes.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  const url = await signPrivatePath(path);
  const name = cleanNick(nick);
  const item = {
    id: row ? `priv-${row.id}` : `priv-${path}`,
    cloudId: row ? String(row.id) : '',
    path, owner: u.id, url, source: 'private', scope: 'private',
    title: `${name} 挂的回忆`, nick: name,
  };
  privList = [item, ...privList];
  return item;
}

export async function uploadPrivatePhotos(files, nick) {
  const list = Array.from(files || []).filter((f) => f && String(f.type).startsWith('image/'));
  const done = [];
  let failed = 0;
  for (const file of list) {
    try {
      const photo = await uploadPrivatePhoto(file, nick);
      if (photo) done.push(photo);
      else failed += 1;
    } catch (err) {
      failed += 1;
      console.warn('[cloud] 私密照片没传上去：', err);
    }
  }
  return { photos: done, failed };
}

export async function deletePrivatePhoto(photo) {
  if (!photo) return false;
  if (photo.cloudId) {
    const res = await fetch(`${BASE}/rest/v1/private_photos?id=eq.${encodeURIComponent(photo.cloudId)}`, {
      method: 'DELETE',
      headers: userHdr({ Prefer: 'return=minimal' }),
    });
    if (!res.ok) throw new Error(`私密照片删除失败 ${res.status}`);
  }
  if (photo.path) {
    try {
      await fetch(`${BASE}/storage/v1/object/${PRIVATE_BUCKET}/${photo.path}`, {
        method: 'DELETE',
        headers: userHdr({ Prefer: 'return=minimal' }),
      });
    } catch {}
  }
  privList = privList.filter((p) => p !== photo && (!photo.cloudId || p.cloudId !== photo.cloudId));
  return true;
}
