// 图像记忆单词 · Cloudflare Worker 后端（加固版）
// 提供：注册 / 登录 / 修改密码 / 会话校验 / 学习进度读写（D1）
// 新增：登录与注册限流、PUT 体积与结构校验、可配置 CORS 白名单、no-store 缓存策略

const enc = new TextEncoder();
const dec = new TextDecoder();

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 天免登录
const PBKDF2_ITERATIONS = 100000;
const MAX_PROGRESS_BYTES = 512 * 1024; // 单用户进度体上限 512KB
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 分钟窗口
const RATE_MAX_AUTH = 25; // 单 IP 每 10 分钟最多 25 次认证请求

// 轻量单实例滑动窗口限流（与 Cloudflare Dashboard WAF/Rate Limiting 互补）
const rateBuckets = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const key = ip || 'unknown';
  const prev = rateBuckets.get(key) || [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_AUTH) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets) {
      if (!v.length || now - v[v.length - 1] >= RATE_WINDOW_MS) rateBuckets.delete(k);
    }
  }
  return true;
}

function buildCorsHeaders(request, env) {
  const origin = request.headers.get('origin') || '';
  const allowList = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let allowOrigin = '*';
  if (allowList.length > 0) {
    allowOrigin = allowList.includes(origin) ? origin : allowList[0];
  }

  return {
    'access-control-allow-origin': allowOrigin,
    'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization',
    'access-control-max-age': '86400',
    'cache-control': 'no-store',
    vary: 'Origin',
  };
}

function json(data, status = 200, corsHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders },
  });
}

// ---------- 编码工具 ----------

function bytesToB64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- 密码 ----------

async function hashPassword(password, saltB64) {
  const salt = saltB64 ? b64urlToBytes(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  const hash = new Uint8Array(bits);
  return {
    salt: bytesToB64url(salt),
    hash: bytesToB64url(hash),
  };
}

async function verifyPassword(password, stored) {
  const [iterStr, salt, hash] = String(stored).split('$');
  if (!salt || !hash) return false;
  const iterations = parseInt(iterStr, 10) || PBKDF2_ITERATIONS;
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: b64urlToBytes(salt), iterations, hash: 'SHA-256' },
    key,
    256,
  );
  return timingSafeEqual(bytesToB64url(new Uint8Array(bits)), hash);
}

// ---------- 令牌（HMAC-SHA256 签名的 JWT 风格） ----------

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signToken(secret, user) {
  const header = bytesToB64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const now = Math.floor(Date.now() / 1000);
  const payload = bytesToB64url(
    enc.encode(JSON.stringify({ sub: user.id, email: user.email, iat: now, exp: now + TOKEN_TTL_SECONDS })),
  );
  const data = `${header}.${payload}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(data));
  return `${data}.${bytesToB64url(sig)}`;
}

async function verifyToken(secret, token) {
  try {
    const parts = String(token).split('.');
    if (parts.length !== 3) return null;
    const [header, payload, sig] = parts;
    const ok = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      b64urlToBytes(sig),
      enc.encode(`${header}.${payload}`),
    );
    if (!ok) return null;
    const data = JSON.parse(dec.decode(b64urlToBytes(payload)));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}

// ---------- 请求工具 ----------

function normalizeEmail(v) {
  return String(v || '').trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

async function readJson(request, maxBytes = 64 * 1024) {
  try {
    const text = await request.text();
    if (enc.encode(text).length > maxBytes) return { __tooLarge: true };
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function requireUser(request, env) {
  const auth = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (!m) return null;
  const data = await verifyToken(env.AUTH_SECRET, m[1]);
  if (!data || !data.sub) return null;
  return { id: data.sub, email: data.email };
}

// ---------- 路由处理 ----------

async function handleSignup(request, env, cors) {
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (!checkRateLimit(ip)) return json({ error: '请求过于频繁，请稍后再试' }, 429, cors);

  const body = await readJson(request, 8192);
  if (!body || body.__tooLarge) return json({ error: '请求格式不正确' }, 400, cors);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  if (!validEmail(email)) return json({ error: '邮箱格式不正确' }, 400, cors);
  if (password.length < 6 || password.length > 128) return json({ error: '密码长度需在 6–128 位之间' }, 400, cors);

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) return json({ error: '该邮箱已注册，请直接登录' }, 409, cors);

  const id = crypto.randomUUID();
  const pw = await hashPassword(password);
  const pwHash = `${PBKDF2_ITERATIONS}$${pw.salt}$${pw.hash}`;
  try {
    await env.DB.prepare('INSERT INTO users (id, email, pw_hash, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, email, pwHash, new Date().toISOString())
      .run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e && e.message))) return json({ error: '该邮箱已注册，请直接登录' }, 409, cors);
    throw e;
  }
  const token = await signToken(env.AUTH_SECRET, { id, email });
  return json({ token, user: { id, email } }, 201, cors);
}

async function handleSignin(request, env, cors) {
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (!checkRateLimit(ip)) return json({ error: '尝试次数过多，请 10 分钟后再试' }, 429, cors);

  const body = await readJson(request, 8192);
  if (!body || body.__tooLarge) return json({ error: '请求格式不正确' }, 400, cors);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  if (!validEmail(email) || !password || password.length > 128) return json({ error: '请输入邮箱和密码' }, 400, cors);

  const row = await env.DB.prepare('SELECT id, email, pw_hash FROM users WHERE email = ?').bind(email).first();
  if (!row) return json({ error: '邮箱或密码不正确' }, 401, cors);
  const ok = await verifyPassword(password, row.pw_hash);
  if (!ok) return json({ error: '邮箱或密码不正确' }, 401, cors);

  const token = await signToken(env.AUTH_SECRET, { id: row.id, email: row.email });
  return json({ token, user: { id: row.id, email: row.email } }, 200, cors);
}

async function handleChangePassword(request, env, cors) {
  const user = await requireUser(request, env);
  if (!user) return json({ error: '未登录或登录已过期' }, 401, cors);
  const body = await readJson(request, 8192);
  if (!body || body.__tooLarge) return json({ error: '请求格式不正确' }, 400, cors);

  const oldPassword = String(body.oldPassword || '');
  const newPassword = String(body.newPassword || '');
  if (newPassword.length < 6 || newPassword.length > 128) {
    return json({ error: '新密码长度需在 6–128 位之间' }, 400, cors);
  }

  const row = await env.DB.prepare('SELECT pw_hash FROM users WHERE id = ?').bind(user.id).first();
  if (!row) return json({ error: '用户不存在' }, 404, cors);
  const ok = await verifyPassword(oldPassword, row.pw_hash);
  if (!ok) return json({ error: '当前密码不正确' }, 401, cors);

  const pw = await hashPassword(newPassword);
  const pwHash = `${PBKDF2_ITERATIONS}$${pw.salt}$${pw.hash}`;
  await env.DB.prepare('UPDATE users SET pw_hash = ? WHERE id = ?').bind(pwHash, user.id).run();
  return json({ ok: true }, 200, cors);
}

async function handleMe(request, env, cors) {
  const user = await requireUser(request, env);
  if (!user) return json({ error: '未登录或登录已过期' }, 401, cors);
  const row = await env.DB.prepare('SELECT id, email FROM users WHERE id = ?').bind(user.id).first();
  if (!row) return json({ error: '未登录或登录已过期' }, 401, cors);
  return json({ user: { id: row.id, email: row.email } }, 200, cors);
}

async function handleGetProgress(request, env, cors) {
  const user = await requireUser(request, env);
  if (!user) return json({ error: '未登录或登录已过期' }, 401, cors);
  const row = await env.DB.prepare(
    'SELECT progress, stories, quiz_count, last_day, updated_at FROM user_progress WHERE user_id = ?',
  )
    .bind(user.id)
    .first();
  if (!row) return json({ data: null }, 200, cors);
  let progress = {};
  let stories = {};
  try {
    progress = JSON.parse(row.progress || '{}');
  } catch {}
  try {
    stories = JSON.parse(row.stories || '{}');
  } catch {}
  return json(
    {
      data: {
        progress,
        stories,
        quizCount: row.quiz_count || 0,
        lastDay: row.last_day || '',
        updatedAt: row.updated_at,
      },
    },
    200,
    cors,
  );
}

async function handlePutProgress(request, env, cors) {
  const user = await requireUser(request, env);
  if (!user) return json({ error: '未登录或登录已过期' }, 401, cors);
  const body = await readJson(request, MAX_PROGRESS_BYTES);
  if (!body) return json({ error: '请求格式不正确' }, 400, cors);
  if (body.__tooLarge) return json({ error: '进度数据超出大小限制' }, 413, cors);
  if (body.progress !== undefined && (typeof body.progress !== 'object' || Array.isArray(body.progress) || body.progress === null)) {
    return json({ error: 'progress 必须是对象' }, 400, cors);
  }
  if (body.stories !== undefined && (typeof body.stories !== 'object' || Array.isArray(body.stories) || body.stories === null)) {
    return json({ error: 'stories 必须是对象' }, 400, cors);
  }

  const progress = JSON.stringify(body.progress ?? {});
  const stories = JSON.stringify(body.stories ?? {});
  const quizCount = Math.max(0, Math.min(1000000, Math.floor(Number(body.quizCount) || 0)));
  const lastDay = String(body.lastDay || '').slice(0, 32);
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO user_progress (user_id, progress, stories, quiz_count, last_day, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       progress = excluded.progress,
       stories = excluded.stories,
       quiz_count = excluded.quiz_count,
       last_day = excluded.last_day,
       updated_at = excluded.updated_at`,
  )
    .bind(user.id, progress, stories, quizCount, lastDay, now)
    .run();

  return json({ ok: true, updatedAt: now }, 200, cors);
}

// ---------- 入口 ----------

export default {
  async fetch(request, env) {
    const cors = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/' || path === '/api/health') {
        return json({ ok: true, service: 'word-memory-api', time: new Date().toISOString() }, 200, cors);
      }
      if (path === '/api/signup' && request.method === 'POST') return await handleSignup(request, env, cors);
      if (path === '/api/signin' && request.method === 'POST') return await handleSignin(request, env, cors);
      if (path === '/api/password' && request.method === 'POST') return await handleChangePassword(request, env, cors);
      if (path === '/api/me' && request.method === 'GET') return await handleMe(request, env, cors);
      if (path === '/api/progress' && request.method === 'GET') return await handleGetProgress(request, env, cors);
      if (path === '/api/progress' && request.method === 'PUT') return await handlePutProgress(request, env, cors);

      return json({ error: '接口不存在' }, 404, cors);
    } catch (e) {
      console.error('worker error:', (e && e.stack) || e);
      return json({ error: '服务器内部错误，请稍后重试' }, 500, cors);
    }
  },
};
