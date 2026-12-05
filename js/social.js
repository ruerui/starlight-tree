// 星钻圣诞树 · 社交层（树名 / 公用树与私人树 / 照片背面留言）
// 当前用本地存储实现，接口保持不变；接 Supabase 时只替换 storage 的读写实现即可。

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
// 本地版：公用树 = 库存示例照 + 所有上传；私人树 = 只显示自己上传的
export function filterPhotos(list) {
  if (getMode() === 'private') return list.filter((p) => p.source === 'upload');
  return list;
}

// —— 照片背面留言 ——
export function listNotes(photoId) {
  const all = readState().notes;
  const rows = all[photoId] || [];
  const only = getMode() === 'private';
  return rows.filter((n) => (only ? n.mine : true));
}

export function addNote(photoId, nick, text) {
  const s = readState();
  const cleanText = String(text || '').trim().slice(0, 80);
  if (!cleanText) return null;
  const cleanNick = String(nick || '').trim().slice(0, 10) || '匿名星旅人';
  const row = { nick: cleanNick, text: cleanText, at: Date.now(), mine: true };
  if (!s.notes[photoId]) s.notes[photoId] = [];
  s.notes[photoId].push(row);
  s.pickedNicks.last = cleanNick;
  writeState(s);
  return row;
}

export function lastNick() {
  return readState().pickedNicks.last || '';
}

// 给演示留一个"别人的留言"，方便看公用树的效果
export function seedNotesIfEmpty(photoId) {
  const s = readState();
  if (s.notes[photoId] && s.notes[photoId].length) return;
  s.notes[photoId] = [
    { nick: '路过的星星', text: '这张好温柔，替我留一句：冬天也要好好吃饭 ✦', at: Date.now() - 86400000, mine: false },
  ];
  writeState(s);
}
