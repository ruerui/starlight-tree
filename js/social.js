// 星钻圣诞树 · 社交层（树名 / 公用树与私人树 / 照片背面留言）
// 公用树接 Supabase：留言读写走云端；私人树和离线状态仍然走 localStorage 兜底。

import {
  cloudReady, cloudLoaded, cloudNoteRows, appendCloudNote, postCloudNote,
} from './cloud.js';

const KEY = 'xinzuan_social_v1';

const DEFAULT_STATE = {
  treeName: '',
  hideName: false,
  mode: 'public',          // 'public' | 'private'
  notes: {},               // { [photoId]: [{ nick, text, at, mine }] }
  pickedNicks: {},         // 记住用户上次用的昵称
};

function readState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_STATE, notes: {}, pickedNicks: {} };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_STATE,
      ...parsed,
      notes: parsed.notes || {},
      pickedNicks: parsed.pickedNicks || {},
    };
  } catch {
    return { ...DEFAULT_STATE, notes: {}, pickedNicks: {} };
  }
}

function writeState(next) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
}

function onlinePublic() {
  return getMode() === 'public' && cloudReady && cloudLoaded();
}

// —— 树名 ——
export function getTreeProfile() {
  const s = readState();
  return { name: s.treeName || '', hideName: !!s.hideName };
}

export function setTreeName(text) {
  const s = readState();
  s.treeName = String(text || '').slice(0, 12);
  writeState(s);
}

export function setHideName(flag) {
  const s = readState();
  s.hideName = !!flag;
  writeState(s);
}

// —— 公 / 私 模式 ——
export function getMode() {
  return readState().mode === 'private' ? 'private' : 'public';
}

export function setMode(mode) {
  const s = readState();
  s.mode = mode === 'private' ? 'private' : 'public';
  writeState(s);
}

// 顶部显示的那行字（隐藏名字时整块都不显示）
export function getTreeLabel() {
  const { name, hideName } = getTreeProfile();
  if (hideName) return '';
  if (getMode() === 'public') return '瑞星回忆林';
  return name || '我的圣诞树';
}

// —— 照片可见性 ——
// 公用树 = 库存示例照 + 本机上传 + 云端的照片；私人树 = 只显示自己上传的
export function filterPhotos(list) {
  if (getMode() === 'private') return list.filter((p) => p.source === 'upload');
  return list;
}

// —— 照片背面留言 ——
export function listNotes(photoId) {
  if (onlinePublic()) {
    const me = lastNick();
    return cloudNoteRows(photoId).map((n) => ({ ...n, mine: !!me && n.nick === me }));
  }
  const all = readState().notes;
  const rows = all[photoId] || [];
  const only = getMode() === 'private';
  return rows.filter((n) => (only ? n.mine : true));
}

function rememberNick(nick) {
  const s = readState();
  s.pickedNicks.last = nick;
  writeState(s);
}

export async function addNote(photoId, nick, text) {
  const cleanText = String(text || '').trim().slice(0, 80);
  if (!cleanText) return null;
  const cleanNick = String(nick || '').trim().slice(0, 10) || '匿名星旅人';
  rememberNick(cleanNick);

  // 公共树：优先写云端，所有人立刻能看见
  if (getMode() === 'public' && cloudReady) {
    try {
      const row = await postCloudNote(photoId, cleanNick, cleanText);
      if (row) {
        appendCloudNote(photoId, row);
        return { ...row, mine: true };
      }
    } catch (err) {
      console.warn('[social] 留言没写上云端，先存在本机：', err);
    }
  }

  const s = readState();
  const row = { nick: cleanNick, text: cleanText, at: Date.now(), mine: true };
  if (!s.notes[photoId]) s.notes[photoId] = [];
  s.notes[photoId].push(row);
  writeState(s);
  return row;
}

export function lastNick() {
  return readState().pickedNicks.last || '';
}

// 给演示留一个"别人的留言"，方便看公用树的效果（只在没有云端时用）
export function seedNotesIfEmpty(photoId) {
  if (cloudReady && cloudLoaded()) return;   // 云端才是真的，不塞假留言
  const s = readState();
  if (s.notes[photoId] && s.notes[photoId].length) return;
  s.notes[photoId] = [
    { nick: '路过的星星', text: '这张好温柔，替我留一句：冬天也要好好吃饭 ✦', at: Date.now() - 86400000, mine: false },
  ];
  writeState(s);
}
