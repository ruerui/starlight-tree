// 瑞星回忆林 · 云端读写（Supabase 公共树：照片 / 留言 / 存储桶）
// 不依赖 supabase-js，全部走 REST + Storage HTTP 接口；CONFIG 为空时整体自动降级为本地模式。

import { SUPABASE_URL, SUPABASE_ANON_KEY, PHOTO_BUCKET } from './cloud-config.js';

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

export function isMyCloudPhoto(p) {
  return !!(p && p.source === 'cloud' && p.owner && p.owner === MY_OWNER);
}

// —— 内存缓存：给同步渲染用（listNotes / loadAllPhotos 都是同步接口）——
let photoList = [];
let noteMap = {};
let loadedOnce = false;

export function cloudPhotos() { return photoList; }
export function cloudNoteRows(photoId) { return noteMap[photoId] || []; }
export function cloudLoaded() { return loadedOnce; }
export function cloudPhotoCount() { return photoList.length; }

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
    source: 'cloud',
    nick,
  };
}

// 拉取公共树上的全部照片与留言
export async function refreshCloud() {
  if (!cloudReady) return false;
  try {
    const [pRes, nRes] = await Promise.all([
      fetch(`${BASE}/rest/v1/tree_photos?select=id,url,path,nick,owner,created_at&order=created_at.desc&limit=60`, { headers: hdr() }),
      fetch(`${BASE}/rest/v1/tree_notes?select=photo_id,nick,body,created_at&order=created_at.asc&limit=1500`, { headers: hdr() }),
    ]);
    if (!pRes.ok) throw new Error(`photos ${pRes.status}`);
    const rows = await pRes.json();
    photoList = (Array.isArray(rows) ? rows : []).filter((r) => r && r.url).map(mapPhoto);

    const next = {};
    if (nRes.ok) {
      const nRows = await nRes.json();
      (Array.isArray(nRows) ? nRows : []).forEach((r) => {
        if (!r || !r.photo_id || !r.body) return;
        const key = String(r.photo_id);
        (next[key] = next[key] || []).push({
          nick: String(r.nick || '').trim() || '匿名星旅人',
          text: String(r.body),
          at: Date.parse(r.created_at) || 0,
        });
      });
    }
    noteMap = next;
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

function pickExt(type) {
  const t = String(type || '').toLowerCase();
  if (t.includes('png')) return 'png';
  if (t.includes('webp')) return 'webp';
  if (t.includes('gif')) return 'gif';
  return 'jpg';
}

// 单张：先传存储桶，再写一条照片记录
export async function uploadCloudPhoto(file, nick) {
  if (!cloudReady) return null;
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

  const url = `${BASE}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`;
  const insRes = await fetch(`${BASE}/rest/v1/tree_photos`, {
    method: 'POST',
    headers: hdr({ 'Content-Type': 'application/json', Prefer: 'return=representation' }),
    body: JSON.stringify({ url, path, nick: cleanNick(nick), owner: MY_OWNER, tree_name: TREE_NAME }),
  });
  if (!insRes.ok) throw new Error(`写入照片记录失败 ${insRes.status}`);
  const rows = await insRes.json();
  const row = Array.isArray(rows) ? rows[0] : null;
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
    body: JSON.stringify({ photo_id: String(photoId), nick: name, body }),
  });
  if (!res.ok) throw new Error(`留言写入失败 ${res.status}`);
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  return { nick: name, text: body, at: row ? (Date.parse(row.created_at) || Date.now()) : Date.now() };
}

// 删掉自己挂的一张照片：先删数据库记录（树上立刻消失），再尽力清掉存储桶里的原文件
export async function deleteCloudPhoto(photo) {
  if (!cloudReady || !photo || !photo.cloudId) return false;
  const delRes = await fetch(`${BASE}/rest/v1/tree_photos?id=eq.${encodeURIComponent(photo.cloudId)}`, {
    method: 'DELETE',
    headers: hdr({ Prefer: 'return=minimal' }),
  });
  if (!delRes.ok) throw new Error(`删除失败 ${delRes.status}`);

  if (photo.path) {
    try {
      await fetch(`${BASE}/storage/v1/object/${PHOTO_BUCKET}/${photo.path}`, {
        method: 'DELETE',
        headers: hdr({ Prefer: 'return=minimal' }),
      });
    } catch (err) {
      console.warn('[cloud] 原文件没删掉，不影响树上显示：', err);
    }
  }
  // 留言一并清掉，免得留下没有照片的孤儿留言
  try {
    await fetch(`${BASE}/rest/v1/tree_notes?photo_id=eq.${encodeURIComponent(photo.cloudId)}`, {
      method: 'DELETE',
      headers: hdr({ Prefer: 'return=minimal' }),
    });
  } catch {}
  photoList = photoList.filter((p) => p.cloudId !== photo.cloudId);
  delete noteMap[String(photo.cloudId)];
  return true;
}
