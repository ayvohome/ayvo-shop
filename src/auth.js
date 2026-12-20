'use strict';
/* =====================================================================
   Sicherheit: Passwort-Hashing, Sitzungen, Login-Bremse, CSRF
   ===================================================================== */
const crypto = require('crypto');

/* ---------- Passwörter (scrypt, mit Salz) ---------- */
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  try {
    const [algo, N, r, p, saltB64, keyB64] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const key = Buffer.from(keyB64, 'base64');
    const test = crypto.scryptSync(String(pw), Buffer.from(saltB64, 'base64'), key.length, { N: +N, r: +r, p: +p });
    return crypto.timingSafeEqual(key, test);
  } catch { return false; }
}
/* Mindestanforderung: 10 Zeichen, mind. 3 von 4 Zeichenarten */
function passwordProblems(pw) {
  pw = String(pw || '');
  const problems = [];
  if (pw.length < 10) problems.push('mindestens 10 Zeichen');
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length;
  if (kinds < 3) problems.push('mindestens 3 dieser Arten: kleine Buchstaben, große Buchstaben, Zahlen, Sonderzeichen');
  if (pw.length > 200) problems.push('höchstens 200 Zeichen');
  return problems;
}

/* ---------- Sitzungen ----------
   Im Cookie steht ein zufälliges Token. In der Datenbank liegt nur
   dessen SHA-256-Hash. So hilft ein geklauter Datenbank-Stand nicht. */
const SESSION_HOURS = 8;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  db.tx(d => {
    d.sessions = d.sessions.filter(s => s.expiresAt > now);       // abgelaufene aufräumen
    d.sessions.push({ id: sha(token), userId, csrf, createdAt: now, expiresAt: now + SESSION_HOURS * 3600e3 });
  });
  return { token, csrf };
}
function getSession(db, token) {
  if (!token) return null;
  const s = db.data.sessions.find(x => x.id === sha(token));
  if (!s || s.expiresAt < Date.now()) return null;
  const user = db.data.users.find(u => u.id === s.userId);
  if (!user) return null;
  return { session: s, user };
}
function destroySession(db, token) { if (token) db.tx(d => { d.sessions = d.sessions.filter(s => s.id !== sha(token)); }); }
function destroyAllSessions(db, userId, exceptToken) {
  const keep = exceptToken ? sha(exceptToken) : null;
  db.tx(d => { d.sessions = d.sessions.filter(s => s.userId !== userId || s.id === keep); });
}

/* ---------- Login-Bremse (Brute-Force-Schutz) ----------
   Pro IP höchstens 5 Fehlversuche in 15 Minuten. Zusätzlich global
   höchstens 30 Fehlversuche in 15 Minuten. */
function createLimiter({ max, windowMs }) {
  const hits = new Map();
  return {
    blocked(key) {
      const h = (hits.get(key) || []).filter(t => t > Date.now() - windowMs);
      hits.set(key, h);
      return h.length >= max;
    },
    hit(key) { const h = hits.get(key) || []; h.push(Date.now()); hits.set(key, h); },
    reset(key) { hits.delete(key); },
    retryAfter(key) { const h = hits.get(key) || []; return h.length ? Math.ceil((h[0] + windowMs - Date.now()) / 1000) : 0; },
  };
}

/* ---------- Erstes Team-Konto anlegen ---------- */
function ensureInitialUser(db, initialPassword, log = console.log, initialHash = '', fixed = false) {
  if (db.data.users.length) return { created: false };
  // v8.1: Start-Passwort nur als Hash (z. B. aus team-start.json im Repo) – Klartext steht nirgends
  if (!initialPassword && /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(String(initialHash || ''))) {
    db.tx(d => {
      d.users.push({ id: crypto.randomUUID(), username: 'team', role: 'owner', passwordHash: String(initialHash), mustChangePassword: !fixed, createdAt: new Date().toISOString(), passwordChangedAt: null });
      d.audit.push({ at: new Date().toISOString(), user: 'system', action: 'team.setup', detail: 'Initialer Team-Zugang aus Start-Hash angelegt' });
    });
    log('\n  ✓ Team-Zugang aus team-start.json angelegt. Beim ersten Login musst du das Passwort ändern.\n');
    return { created: true, fromHash: true };
  }
  if (!initialPassword) {
    log('\n  ⚠  Noch kein Team-Zugang eingerichtet.\n     Trage in der Datei .env ein:  INITIAL_TEAM_PASSWORD=dein-start-passwort\n     und starte den Server neu.\n');
    return { created: false, missing: true };
  }
  db.tx(d => {
    d.users.push({ id: crypto.randomUUID(), username: 'team', role: 'owner', passwordHash: hashPassword(initialPassword), mustChangePassword: true, createdAt: new Date().toISOString(), passwordChangedAt: null });
    d.audit.push({ at: new Date().toISOString(), user: 'system', action: 'team.setup', detail: 'Initialer Team-Zugang angelegt' });
  });
  log('\n  ✓ Team-Zugang angelegt. Beim ersten Login musst du das Passwort ändern.\n');
  return { created: true };
}

module.exports = { hashPassword, verifyPassword, passwordProblems, createSession, getSession, destroySession, destroyAllSessions, createLimiter, ensureInitialUser, SESSION_HOURS };
