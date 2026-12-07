// 星钻圣诞树 · 社交层（树名 / 公用树与私人树 / 照片背面留言）
// 公用树接 Supabase：留言读写走云端；私人树和离线状态仍然走 localStorage 兜底。

import {
  cloudReady, cloudLoaded, cloudNoteRows, appendCloudNote, postCloudNote, deleteCloudNote,
} from './cloud.js?v=389';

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
// 公共树 = 库存示例照 + 公共的本机上传 + 云端的公共照片；私人树 = 只显示自己私密挂的照片
export function filterPhotos(list) {
  if (getMode() === 'private') return list.filter((p) => p.scope === 'private');
  return list.filter((p) => p.scope !== 'private');
}

// —— 照片背面留言 ——
export function listNotes(photoId) {
  const all = readState().notes;
  const localRows = (all[photoId] || [])
    .filter((n) => !(n.nick === '路过的星星' && String(n.text || '').startsWith('这张好温柔')))  // 清掉早期塞的演示留言
    .filter((n) => (getMode() === 'private' ? n.mine : true));

  if (getMode() === 'private' || !cloudReady) return localRows;

  // 公用树：云端留言 + 本机兜底留言一起显示（云端没连上也不会像"没留上"）
  const me = lastNick();
  const seen = new Set();
  const rows = [];
  cloudNoteRows(photoId).forEach((n) => {
    const key = `${n.nick}|${n.text}`;
    if (seen.has(key)) return;               // 同一句话重复提交的只留一条
    seen.add(key);
    rows.push({ ...n, mine: !!me && n.nick === me });
  });
  localRows.forEach((n) => {
    const key = `${n.nick}|${n.text}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push(n);
  });
  return rows;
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

// 删掉一条自己留的言：云端和本机都清，别删完又冒出来
export async function deleteNote(photoId, note) {
  if (!note) return false;
  if (cloudReady && note.id) {
    try { await deleteCloudNote(note.id, !!note.mine); }
    catch (err) { console.warn('[social] 云端留言没删掉：', err); }
  }
  const s = readState();
  const rows = s.notes[photoId] || [];
  s.notes[photoId] = rows.filter((n) => !(n.nick === note.nick && n.text === note.text));
  writeState(s);
  return true;
}

// 主动取/改昵称：上传照片、留言都默认用它
export function setNick(nick) {
  const clean = String(nick || '').trim().slice(0, 10);
  if (clean) rememberNick(clean);
  return clean;
}

// 给演示留一个"别人的留言"，方便看公用树的效果（只在没有云端时用）
export function seedNotesIfEmpty(photoId) {
  return;   // 不再塞演示留言，滚动带只显示真实留言
  const s = readState();
  if (s.notes[photoId] && s.notes[photoId].length) return;
  s.notes[photoId] = [
    { nick: '路过的星星', text: '这张好温柔，替我留一句：冬天也要好好吃饭 ✦', at: Date.now() - 86400000, mine: false },
  ];
  writeState(s);
}
