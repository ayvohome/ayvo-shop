'use strict';
/* =====================================================================
   Brücke zum zentralen Ayvo-Admin-Panel (gleiche Datei auf jeder Website).

   Das Panel unterschreibt jede Anfrage mit seinem geheimen Ed25519-Schlüssel.
   Hier liegt nur der ÖFFENTLICHE Schlüssel: damit kann man prüfen, aber
   nichts fälschen. Er darf deshalb im Repo stehen.

   Eine Anfrage gilt nur
   - für genau diese Website (ziel), Methode, Adresse und Inhalt,
   - höchstens 60 Sekunden lang und nur ein einziges Mal (nonce).

   Unterschriebener Text (Zeilen mit \n verbunden):
     ayvo-panel-v1, ziel, METHODE, /pfad?query, zeit, nonce, nutzer, sha256hex(body)
   Kopfzeilen: x-ayvo-zeit (ms), x-ayvo-nonce, x-ayvo-nutzer, x-ayvo-signatur (base64url)

   Ticket (Knopf "Öffnen" im Panel, meldet auf der Website an):
     base64url(JSON {ziel,nutzer,bis,nonce}) + "." + base64url(Signatur über "ayvo-ticket-v1\n" + erster Teil)
   Ohne Schlüssel ist die Brücke aus.
   ===================================================================== */
const crypto = require('crypto');

const FENSTER_MS = 60e3;
const NUTZER = /^[a-z0-9._-]{3,30}$/;
const NONCE = /^[A-Za-z0-9_-]{16,64}$/;
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');

function createZentrale({ ziel, schluessel = '', now = () => Date.now() }) {
  let key = null;
  // Öffentlicher Schlüssel: base64url, 32 Byte
  if (/^[A-Za-z0-9_-]{43}$/.test(String(schluessel).trim())) key = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: String(schluessel).trim() }, format: 'jwk' });
  const benutzt = new Map();
  function einmal(nonce, bis) {
    const t = now();
    for (const [k, v] of benutzt) if (v < t) benutzt.delete(k);
    if (benutzt.has(nonce)) return false;
    benutzt.set(nonce, bis);
    return true;
  }
  const echt = (text, sig) => { try { const s = Buffer.from(String(sig || ''), 'base64url'); return s.length === 64 && crypto.verify(null, Buffer.from(text), key, s); } catch { return false; } };

  return {
    an: () => !!key,
    /* Kommt die Anfrage überhaupt vom Panel? (nur Kopfzeile, noch nicht geprüft) */
    gemeint: req => !!req.headers['x-ayvo-signatur'],
    /* Prüft alles. body = Buffer mit den rohen Bytes. Ergebnis: { nutzer } oder null */
    pruefe(req, body) {
      if (!key) return null;
      const h = req.headers, zeit = String(h['x-ayvo-zeit'] || ''), nonce = String(h['x-ayvo-nonce'] || ''), nutzer = String(h['x-ayvo-nutzer'] || '');
      if (!/^\d{13}$/.test(zeit) || Math.abs(now() - Number(zeit)) > FENSTER_MS || !NONCE.test(nonce) || !NUTZER.test(nutzer)) return null;
      const text = ['ayvo-panel-v1', ziel, req.method, req.url, zeit, nonce, nutzer, sha256(body || Buffer.alloc(0))].join('\n');
      if (!echt(text, h['x-ayvo-signatur'])) return null;
      return einmal(nonce, Number(zeit) + FENSTER_MS) ? { nutzer } : null;
    },
    pruefeTicket(ticket) {
      if (!key) return null;
      const [teil, sig, rest] = String(ticket || '').slice(0, 2000).split('.');
      if (!teil || !sig || rest !== undefined || !echt('ayvo-ticket-v1\n' + teil, sig)) return null;
      let d; try { d = JSON.parse(Buffer.from(teil, 'base64url').toString('utf8')); } catch { return null; }
      if (d.ziel !== ziel || !NUTZER.test(d.nutzer) || !NONCE.test(d.nonce) || !Number.isFinite(d.bis) || d.bis < now() || d.bis > now() + FENSTER_MS) return null;
      return einmal('t' + d.nonce, d.bis) ? { nutzer: d.nutzer } : null;
    },
  };
}

module.exports = { createZentrale };
