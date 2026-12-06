// 瑞星回忆林 · 账号（Supabase Auth，账号名 + 密码，纯 REST 不引 SDK）
// 登录后私密树才能跨设备：私密照片按账号存在云端，只有本人能读。
// Supabase 底层只认邮箱，所以把「账号名」映射成 name@rui-tree.pages.dev，用户端不出现邮箱。

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './cloud-config.js';

const BASE = String(SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = 'xinzuan_auth_v1';
export const authReady = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

let session = null;
try { session = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { session = null; }

function save(next) {
  session = next || null;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {}
}

export function getSession() { return session; }
export function currentUser() { return (session && session.user) || null; }
export function accessToken() { return (session && session.access_token) || ''; }
export function userEmail() { return (session && session.user && session.user.email) || ''; }

// 账号名 → Supabase 内部邮箱。带 @ 的原样当邮箱（兼容老账号），否则补内部后缀。
export const ACCOUNT_DOMAIN = 'rui-tree.pages.dev';
export function accountToEmail(name) {
  const n = String(name || '').trim();
  if (!n) return '';
  if (n.includes('@')) return n.toLowerCase();
  return `${n.toLowerCase()}@${ACCOUNT_DOMAIN}`;
}
export function displayName() {
  const mail = userEmail();
  if (!mail) return '';
  const at = mail.lastIndexOf('@');
  return at > 0 && mail.slice(at + 1) === ACCOUNT_DOMAIN ? mail.slice(0, at) : mail;
}

function authHdr(extra = {}) {
  return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json', ...extra };
}

// 取一个新账号（8 位纯数字，用满 99999999 后自然涨到 9 位）
export async function nextAccount() {
  if (!authReady) throw new Error('云端没配置，暂时不能注册');
  const res = await fetch(`${BASE}/rest/v1/rpc/next_account`, {
    method: 'POST',
    headers: authHdr(),
    body: '{}',
  });
  if (!res.ok) throw new Error('分配账号失败，稍后再试');
  const n = await res.json();
  return String(n);
}

// 占一个昵称：同一个昵称只归第一个用它的账号
export async function claimNickname(nick) {
  if (!authReady) return 'ok';
  const name = String(nick || '').trim().slice(0, 10);
  if (!name) return 'empty';
  try {
    const res = await fetch(`${BASE}/rest/v1/rpc/claim_nickname`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken() || SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_nick: name }),
    });
    if (!res.ok) return 'error';
    const v = await res.json();
    return typeof v === 'string' ? v : 'error';
  } catch { return 'error'; }
}

// 这个账号名是不是已经有主了（注册前先问一句，不然 Supabase 会直接把号建出来）
export async function accountTaken(account) {
  if (!authReady) return false;
  const name = String(account || '').trim();
  if (!name) return false;
  try {
    const res = await fetch(`${BASE}/rest/v1/rpc/account_taken`, {
      method: 'POST',
      headers: authHdr(),
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return false;
    const v = await res.json();
    return v === true;
  } catch { return false; }
}

async function readError(res) {
  try {
    const j = await res.json();
    return j.error_description || j.msg || j.message || j.error || `错误 ${res.status}`;
  } catch { return `错误 ${res.status}`; }
}

export async function signUp(account, password) {
  if (!authReady) throw new Error('云端没配置，暂时不能注册');
  const email = accountToEmail(account);
  const res = await fetch(`${BASE}/auth/v1/signup`, {
    method: 'POST',
    headers: authHdr(),
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  if (data.access_token) save(data);
  return { needsConfirm: !data.access_token, user: data.user || null };
}

export async function signIn(account, password) {
  if (!authReady) throw new Error('云端没配置，暂时不能登录');
  const email = accountToEmail(account);
  const res = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: authHdr(),
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  save(data);
  return data.user || null;
}

export async function refreshSession() {
  if (!authReady || !session || !session.refresh_token) return false;
  try {
    const res = await fetch(`${BASE}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: authHdr(),
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
    if (!res.ok) { save(null); return false; }
    const data = await res.json();
    save({ ...data, user: data.user || session.user });
    return true;
  } catch { return false; }
}

export async function signOut() {
  if (authReady && session && session.access_token) {
    try {
      await fetch(`${BASE}/auth/v1/logout`, {
        method: 'POST',
        headers: authHdr({ Authorization: `Bearer ${session.access_token}` }),
      });
    } catch {}
  }
  save(null);
}
