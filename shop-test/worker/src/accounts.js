// PullTopia Shop-Test: optionale Kundenkonten.
// Speicher: Cloudflare D1 (Binding DB). Sitzung: zufälliges Bearer-Token,
// im Browser nur in sessionStorage, in D1 nur als SHA-256-Hash.
// Geheimnisse (DISCORD_CLIENT_SECRET, STRIPE_SECRET_KEY) kommen nur aus Worker-Secrets.

const PBKDF2_ITER = 100000; // Maximum, das Cloudflare Workers für PBKDF2 erlauben
const SESSION_TTL = 7 * 24 * 3600; // Sekunden
const PW_MIN = 10;
const PW_MAX = 200;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const EMAIL_RE = /^[^\s@<>()"',;:]{1,64}@[^\s@<>()"',;:]{1,190}\.[a-z]{2,24}$/i;
const enc = new TextEncoder();

export const GENERIC_LOGIN_ERROR = "E-Mail oder Passwort ist falsch.";
const GENERIC_REGISTER_ERROR =
  "Registrierung nicht möglich. Prüfe deine Angaben oder melde dich mit deinem bestehenden Konto an.";
const RATE_ERROR = "Zu viele Versuche. Bitte warte ein paar Minuten.";

const now = () => Math.floor(Date.now() / 1000);

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken(n = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(n)));
}
async function sha256(str) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(str)));
}
async function pbkdf2(password, saltHex, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
  return hex(bits);
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function clientIp(req) {
  return req.headers.get("CF-Connecting-IP") || "unknown";
}

// Fester Fensterzähler in D1. Gibt false zurück, wenn das Limit erreicht ist.
async function rateHit(env, key, limit, windowSec) {
  const k = await sha256("rl:" + key);
  const t = now();
  const row = await env.DB.prepare("SELECT count, window_start FROM rate_limits WHERE k = ?").bind(k).first();
  if (!row || t - row.window_start >= windowSec) {
    await env.DB.prepare("INSERT OR REPLACE INTO rate_limits (k, count, window_start) VALUES (?, 1, ?)").bind(k, t).run();
    return true;
  }
  if (row.count >= limit) return false;
  await env.DB.prepare("UPDATE rate_limits SET count = count + 1 WHERE k = ?").bind(k).run();
  return true;
}
async function rateReset(env, key) {
  await env.DB.prepare("DELETE FROM rate_limits WHERE k = ?").bind(await sha256("rl:" + key)).run();
}

async function createSession(env, userId) {
  const token = randomToken(32);
  const t = now();
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), userId, t, t + SESSION_TTL)
    .run();
  // gelegentlich abgelaufene Einträge aufräumen
  if (Math.random() < 0.1) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(t),
      env.DB.prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(t),
      env.DB.prepare("DELETE FROM login_codes WHERE expires_at < ?").bind(t),
      env.DB.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(t - 86400),
    ]);
  }
  return token;
}

export async function userFromRequest(req, env) {
  if (!env.DB) return null;
  const auth = req.headers.get("Authorization") || "";
  const m = auth.match(/^Bearer ([A-Za-z0-9_-]{20,100})$/);
  if (!m) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.email, u.discord_id, u.discord_name, u.created_at, s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"
  ).bind(await sha256(m[1]), now()).first();
  return row || null;
}

function publicUser(u) {
  return {
    email: u.email || null,
    discordName: u.discord_name || null,
    method: u.discord_id ? "discord" : "email",
    createdAt: u.created_at,
  };
}

function normEmail(raw) {
  const e = String(raw || "").trim().toLowerCase();
  if (e.length > 254 || !EMAIL_RE.test(e)) return null;
  return e;
}

async function register(req, env, input) {
  const ip = clientIp(req);
  if (!(await rateHit(env, "reg-ip:" + ip, 10, 3600))) throw new HttpError(429, RATE_ERROR);
  const email = normEmail(input.email);
  const pw = String(input.password || "");
  if (!email) throw new HttpError(400, "Bitte gib eine gültige E-Mail-Adresse ein.");
  if (pw.length < PW_MIN) throw new HttpError(400, `Das Passwort braucht mindestens ${PW_MIN} Zeichen.`);
  if (pw.length > PW_MAX) throw new HttpError(400, "Das Passwort ist zu lang.");
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await pbkdf2(pw, salt, PBKDF2_ITER);
  const id = crypto.randomUUID();
  try {
    await env.DB.prepare(
      "INSERT INTO users (id, email, pass_hash, pass_salt, pass_iter, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(id, email, hash, salt, PBKDF2_ITER, now()).run();
  } catch {
    // E-Mail existiert bereits: keine Auskunft darüber geben
    throw new HttpError(400, GENERIC_REGISTER_ERROR);
  }
  const token = await createSession(env, id);
  return { token, user: publicUser({ id, email, created_at: now() }) };
}

const DUMMY_SALT = "70756c6c746f7069612d64756d6d7921";
async function login(req, env, input) {
  const ip = clientIp(req);
  const email = normEmail(input.email);
  const pw = String(input.password || "");
  if (!(await rateHit(env, "login-ip:" + ip, 30, 900))) throw new HttpError(429, RATE_ERROR);
  if (email && !(await rateHit(env, "login-em:" + email, 8, 900))) throw new HttpError(429, RATE_ERROR);
  if (!email || !pw || pw.length > PW_MAX) throw new HttpError(401, GENERIC_LOGIN_ERROR);
  const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  // auch ohne Konto rechnen, damit die Antwortzeit nichts verrät
  const hash = await pbkdf2(pw, u && u.pass_salt ? u.pass_salt : DUMMY_SALT, u && u.pass_iter ? u.pass_iter : PBKDF2_ITER);
  if (!u || !u.pass_hash || !safeEqual(hash, u.pass_hash)) throw new HttpError(401, GENERIC_LOGIN_ERROR);
  await rateReset(env, "login-em:" + email);
  const token = await createSession(env, u.id);
  return { token, user: publicUser(u) };
}

function cleanAddress(a) {
  const f = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
  const out = {
    name: f(a.name, 80),
    street: f(a.street, 120),
    extra: f(a.extra, 120),
    zip: f(a.zip, 12),
    city: f(a.city, 80),
    country: f(a.country, 60) || "Deutschland",
  };
  if (!out.name || !out.street || !out.zip || !out.city) {
    throw new HttpError(400, "Bitte fülle Name, Straße, PLZ und Ort aus.");
  }
  return out;
}

function cleanWishlist(ids) {
  if (!Array.isArray(ids)) throw new HttpError(400, "Ungültige Merkliste.");
  const set = [...new Set(ids.map((x) => String(x)).filter((x) => ID_RE.test(x)))];
  return set.slice(0, 200);
}

async function accountData(env, u) {
  const [addr, wl] = await Promise.all([
    env.DB.prepare("SELECT data FROM addresses WHERE user_id = ?").bind(u.id).first(),
    env.DB.prepare("SELECT product_id FROM wishlist WHERE user_id = ? ORDER BY added_at").bind(u.id).all(),
  ]);
  return {
    user: publicUser(u),
    address: addr ? JSON.parse(addr.data) : null,
    wishlist: (wl.results || []).map((r) => r.product_id),
  };
}

async function listOrders(env, u) {
  const rows = (await env.DB.prepare(
    "SELECT session_id, created_at, total_cents, items FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20"
  ).bind(u.id).all()).results || [];
  const key = String(env.STRIPE_SECRET_KEY || "");
  const canStripe = key.startsWith("sk_test_");
  return Promise.all(rows.map(async (r) => {
    let status = "offen";
    if (canStripe) {
      try {
        const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(r.session_id)}`, {
          headers: { authorization: `Bearer ${key}` },
        });
        if (res.ok) {
          const s = await res.json();
          if (s.livemode) status = "unbekannt";
          else if (s.payment_status === "paid") status = "bezahlt (Test)";
          else if (s.status === "expired") status = "abgelaufen";
          else if (s.status === "complete") status = "abgeschlossen (Test)";
          else status = "offen";
        }
      } catch { /* Status bleibt offen */ }
    }
    return {
      ref: r.session_id.slice(-8),
      createdAt: r.created_at,
      totalCents: r.total_cents,
      items: JSON.parse(r.items || "[]"),
      status,
    };
  }));
}

export async function recordOrder(env, u, sessionId, totalCents, lines) {
  if (!env.DB || !u || !sessionId) return;
  const items = lines.map((l) => ({ id: l.id, name: l.name, qty: l.quantity }));
  await env.DB.prepare("INSERT OR IGNORE INTO orders (session_id, user_id, created_at, total_cents, items) VALUES (?, ?, ?, ?, ?)")
    .bind(sessionId, u.id, now(), totalCents, JSON.stringify(items))
    .run();
}

async function deleteAccount(env, u) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM wishlist WHERE user_id = ?").bind(u.id),
    env.DB.prepare("DELETE FROM addresses WHERE user_id = ?").bind(u.id),
    env.DB.prepare("DELETE FROM orders WHERE user_id = ?").bind(u.id),
    env.DB.prepare("DELETE FROM login_codes WHERE user_id = ?").bind(u.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(u.id),
  ]);
}

// ---------- Discord OAuth2 ----------
function discordReady(env) {
  return !!(String(env.DISCORD_CLIENT_ID || "").match(/^\d{15,22}$/) && env.DISCORD_CLIENT_SECRET);
}
function redirectUri(req) {
  return new URL("/auth/discord/callback", req.url).toString();
}
function shopUrl(env) {
  return String(env.SHOP_URL || "https://pulltopia.github.io/pulltopia/shop-test/");
}

async function discordStart(req, env) {
  if (!discordReady(env)) {
    return Response.redirect(shopUrl(env) + "#konto?fehler=discord-folgt", 302);
  }
  const state = randomToken(24);
  await env.DB.prepare("INSERT INTO oauth_states (state, return_to, expires_at) VALUES (?, ?, ?)")
    .bind(state, "konto", now() + 600)
    .run();
  const u = new URL("https://discord.com/oauth2/authorize");
  u.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", redirectUri(req));
  u.searchParams.set("scope", "identify");
  u.searchParams.set("state", state);
  u.searchParams.set("prompt", "consent");
  return Response.redirect(u.toString(), 302);
}

async function discordCallback(req, env) {
  const url = new URL(req.url);
  const fail = (why) => Response.redirect(shopUrl(env) + "#konto?fehler=" + why, 302);
  if (!discordReady(env)) return fail("discord-folgt");
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  if (!code || !state || state.length > 100) return fail("discord");
  const st = await env.DB.prepare("SELECT state FROM oauth_states WHERE state = ? AND expires_at > ?").bind(state, now()).first();
  await env.DB.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();
  if (!st) return fail("discord");
  if (!(await rateHit(env, "discord-ip:" + clientIp(req), 30, 900))) return fail("zu-viele");
  const tokRes = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(req),
    }),
  });
  if (!tokRes.ok) return fail("discord");
  const tok = await tokRes.json();
  const meRes = await fetch("https://discord.com/api/users/@me", {
    headers: { authorization: `Bearer ${tok.access_token}` },
  });
  if (!meRes.ok) return fail("discord");
  const me = await meRes.json();
  if (!me || !/^\d{15,22}$/.test(String(me.id))) return fail("discord");
  const name = String(me.global_name || me.username || "Discord").slice(0, 64);
  let u = await env.DB.prepare("SELECT id FROM users WHERE discord_id = ?").bind(String(me.id)).first();
  if (u) {
    await env.DB.prepare("UPDATE users SET discord_name = ? WHERE id = ?").bind(name, u.id).run();
  } else {
    u = { id: crypto.randomUUID() };
    await env.DB.prepare("INSERT INTO users (id, discord_id, discord_name, created_at) VALUES (?, ?, ?, ?)")
      .bind(u.id, String(me.id), name, now())
      .run();
  }
  // Einmal-Code (60 s) statt Token in der URL; nur im #-Teil, wird nicht an Server gesendet
  const once = randomToken(24);
  await env.DB.prepare("INSERT INTO login_codes (code_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256(once), u.id, now() + 60)
    .run();
  return Response.redirect(shopUrl(env) + "#konto?code=" + once, 302);
}

async function exchangeCode(env, input) {
  const code = String(input.code || "");
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(code)) throw new HttpError(400, "Anmeldung fehlgeschlagen.");
  const h = await sha256(code);
  const row = await env.DB.prepare("SELECT user_id FROM login_codes WHERE code_hash = ? AND expires_at > ?").bind(h, now()).first();
  await env.DB.prepare("DELETE FROM login_codes WHERE code_hash = ?").bind(h).run();
  if (!row) throw new HttpError(400, "Anmeldung fehlgeschlagen. Bitte versuche es erneut.");
  const u = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(row.user_id).first();
  if (!u) throw new HttpError(400, "Anmeldung fehlgeschlagen.");
  const token = await createSession(env, u.id);
  return { token, user: publicUser(u) };
}

// ---------- Router ----------
export async function handleAccount(req, env, url, json, origin) {
  const p = url.pathname;
  if (!p.startsWith("/auth/") && p !== "/account" && !p.startsWith("/account/")) return null;
  if (!env.DB) return json(503, { error: "Kundenkonten sind gerade nicht verfügbar." }, origin);

  try {
    if (req.method === "GET" && p === "/auth/config") {
      return json(200, { accounts: true, discord: discordReady(env) }, origin);
    }
    if (req.method === "GET" && p === "/auth/discord/start") return await discordStart(req, env);
    if (req.method === "GET" && p === "/auth/discord/callback") return await discordCallback(req, env);

    // Nur JSON-POSTs von erlaubten Origins (CORS) für alles Weitere
    const readJson = async () => {
      const ct = req.headers.get("content-type") || "";
      if (!ct.includes("application/json")) throw new HttpError(415, "Ungültige Anfrage.");
      const text = await req.text();
      if (text.length > 20000) throw new HttpError(413, "Anfrage zu groß.");
      try { return JSON.parse(text || "{}"); } catch { throw new HttpError(400, "Ungültige Anfrage."); }
    };

    if (req.method === "POST" && p === "/auth/register") return json(200, await register(req, env, await readJson()), origin);
    if (req.method === "POST" && p === "/auth/login") return json(200, await login(req, env, await readJson()), origin);
    if (req.method === "POST" && p === "/auth/exchange") return json(200, await exchangeCode(env, await readJson()), origin);

    const u = await userFromRequest(req, env);
    if (req.method === "POST" && p === "/auth/logout") {
      if (u) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(u.token_hash).run();
      return json(200, { ok: true }, origin);
    }
    if (!u) throw new HttpError(401, "Bitte melde dich an.");

    if (req.method === "GET" && p === "/account") return json(200, await accountData(env, u), origin);
    if (req.method === "DELETE" && p === "/account") {
      await deleteAccount(env, u);
      return json(200, { ok: true, deleted: true }, origin);
    }
    if (req.method === "GET" && p === "/account/orders") return json(200, { orders: await listOrders(env, u) }, origin);
    if (req.method === "PUT" && p === "/account/address") {
      const a = cleanAddress(await readJson());
      await env.DB.prepare("INSERT OR REPLACE INTO addresses (user_id, data, updated_at) VALUES (?, ?, ?)")
        .bind(u.id, JSON.stringify(a), now())
        .run();
      return json(200, { address: a }, origin);
    }
    if (req.method === "DELETE" && p === "/account/address") {
      await env.DB.prepare("DELETE FROM addresses WHERE user_id = ?").bind(u.id).run();
      return json(200, { address: null }, origin);
    }
    if (req.method === "PUT" && p === "/account/wishlist") {
      const input = await readJson();
      const ids = cleanWishlist(input.ids);
      const t = now();
      const stmts = [env.DB.prepare("DELETE FROM wishlist WHERE user_id = ?").bind(u.id)];
      ids.forEach((id, i) => stmts.push(
        env.DB.prepare("INSERT INTO wishlist (user_id, product_id, added_at) VALUES (?, ?, ?)").bind(u.id, id, t + i)
      ));
      await env.DB.batch(stmts);
      return json(200, { wishlist: ids }, origin);
    }
    throw new HttpError(404, "Nicht gefunden");
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: err.message }, origin);
    console.error("account error", err && err.name);
    return json(500, { error: "Da ist etwas schiefgelaufen. Bitte versuche es später erneut." }, origin);
  }
}
