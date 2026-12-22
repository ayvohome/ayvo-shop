'use strict';
/* =====================================================================
   Eingaben prüfen und säubern (Team-Panel + Checkout)
   Alles, was vom Browser kommt, ist erstmal nicht vertrauenswürdig.
   ===================================================================== */
const crypto = require('crypto');

class BadRequest extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

const str = (v, max = 500, { required = false, name = 'Feld' } = {}) => {
  // unsichtbare Steuerzeichen raus (Zeilenumbruch + Tab bleiben)
  const s = v == null ? '' : String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (required && !s) throw new BadRequest(`${name} fehlt.`);
  if (s.length > max) throw new BadRequest(`${name} ist zu lang (max. ${max} Zeichen).`);
  return s;
};
const num = (v, { min = 0, max = 1e7, name = 'Zahl', nullable = false } = {}) => {
  if (nullable && (v === null || v === '' || v === undefined)) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new BadRequest(`${name} ist keine gültige Zahl.`);
  if (n < min || n > max) throw new BadRequest(`${name} muss zwischen ${min} und ${max} liegen.`);
  return Math.round(n * 100) / 100;
};
const oneOf = (v, list, name) => { if (!list.includes(v)) throw new BadRequest(`${name} ist ungültig.`); return v; };
const arr = (v, max = 100, name = 'Liste') => { if (v == null) return []; if (!Array.isArray(v)) throw new BadRequest(`${name} muss eine Liste sein.`); if (v.length > max) throw new BadRequest(`${name}: zu viele Einträge.`); return v; };
const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : null);
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const email = v => { const s = str(v, 200, { required: true, name: 'E-Mail' }); if (!/^[^\s@,;:<>()[\]"\\]+@[^\s@,;:<>()[\]"\\]+\.[^\s@,;:<>()[\]"\\]{2,}$/.test(s)) throw new BadRequest('Bitte eine gültige E-Mail-Adresse eingeben.'); return s; };

const STATUSES = ['draft', 'published', 'archived'];
const AVAIL = ['in_stock', 'preorder', 'out_of_stock', 'coming_soon'];
const VISUALS = ['display', 'mini', 'wallmount', 'stand', 'bundle', 'none'];
const ORDER_STATUS = ['neu', 'bestaetigt', 'in_bearbeitung', 'versandbereit', 'versendet', 'abgeschlossen', 'storniert'];
const PAYMENT_STATUS = ['keine_zahlung', 'offen', 'bezahlt', 'erstattet'];

/* Produkt aus dem Team-Panel prüfen */
function cleanProduct(input, { db, existing }) {
  const p = {};
  p.name = str(input.name, 120, { required: true, name: 'Produktname' });
  p.slug = slugify(input.slug || p.name);
  if (!p.slug) throw new BadRequest('URL-Slug ist ungültig.');
  if (db.data.products.some(x => x.slug === p.slug && x.id !== existing?.id)) throw new BadRequest('Dieser URL-Slug wird schon von einem anderen Produkt benutzt.');
  p.short = str(input.short, 200, { name: 'Kurzbeschreibung' });
  p.description = str(input.description, 8000, { name: 'Beschreibung' });
  p.price = num(input.price, { name: 'Preis', max: 100000 });
  p.comparePrice = num(input.comparePrice, { name: 'Vergleichspreis', max: 100000, nullable: true });
  p.currency = 'EUR';
  p.categoryId = input.categoryId ? str(input.categoryId, 64) : null;
  if (p.categoryId && !db.data.categories.some(c => c.id === p.categoryId)) throw new BadRequest('Kategorie existiert nicht.');
  p.status = oneOf(input.status || 'draft', STATUSES, 'Status');
  p.availability = oneOf(input.availability || 'in_stock', AVAIL, 'Verfügbarkeit');
  p.stock = num(input.stock, { name: 'Lagerbestand', max: 1e6, nullable: true });
  if (p.stock != null) p.stock = Math.floor(p.stock);
  p.sku = str(input.sku, 60, { name: 'SKU' });
  p.visual = VISUALS.includes(input.visual) ? input.visual : 'none';
  p.features = arr(input.features, 30, 'Merkmale').map(f => str(f, 200, { name: 'Merkmal' })).filter(Boolean);
  p.specs = arr(input.specs, 60, 'Technische Daten').map(s => ({ label: str(s.label, 80, { name: 'Bezeichnung' }), value: str(s.value, 300, { name: 'Wert' }) })).filter(s => s.label);
  p.inBox = arr(input.inBox, 30, 'Lieferumfang').map(f => str(f, 200, { name: 'Lieferumfang' })).filter(Boolean);
  p.faq = arr(input.faq, 30, 'FAQ').map(f => ({ q: str(f.q, 300, { name: 'Frage' }), a: str(f.a, 2000, { name: 'Antwort' }) })).filter(f => f.q);
  p.related = arr(input.related, 12, 'Passende Produkte').map(String).filter(id => id !== existing?.id && db.data.products.some(x => x.id === id));
  p.images = arr(input.images, 20, 'Bilder').map(im => {
    const m = db.data.media.find(x => x.id === im.mediaId);
    if (!m) throw new BadRequest('Ein Bild existiert nicht mehr. Bitte neu laden.');
    return { mediaId: m.id, alt: str(im.alt, 200, { name: 'Alternativtext' }) };
  });
  p.seoTitle = str(input.seoTitle, 70, { name: 'SEO-Titel' });
  p.seoDescription = str(input.seoDescription, 170, { name: 'SEO-Beschreibung' });
  p.devData = !!input.devData;
  // Version 6: Gutscheinkarte, Produktvideo, englische Texte
  p.giftCard = !!input.giftCard;
  p.video = str(input.video, 300, { name: 'Video-Link' });
  if (p.video && !/^https:\/\/(www\.youtube\.com\/watch\?v=[\w-]{6,}|youtu\.be\/[\w-]{6,}|vimeo\.com\/\d+|\S+\.(mp4|webm)(\?\S*)?)$/i.test(p.video)) throw new BadRequest('Video-Link: bitte einen YouTube-, Vimeo- oder direkten .mp4/.webm-Link (https://) eintragen.');
  const en = input.en || {};
  p.en = { name: str(en.name, 120, { name: 'Name (Englisch)' }), short: str(en.short, 200, { name: 'Kurzbeschreibung (Englisch)' }), description: str(en.description, 8000, { name: 'Beschreibung (Englisch)' }) };

  // Konfigurator
  const allIds = new Set();
  p.groups = arr(input.groups, 20, 'Optionsgruppen').map(g => {
    const group = {
      id: /^[\w-]{6,64}$/.test(g.id || '') ? g.id : crypto.randomUUID(),
      name: str(g.name, 60, { required: true, name: 'Name der Optionsgruppe' }),
      description: str(g.description, 300, { name: 'Gruppenbeschreibung' }),
      type: oneOf(g.type || 'single', ['single', 'multi'], 'Gruppentyp'),
      required: !!g.required,
      display: oneOf(g.display || 'card', ['card', 'swatch'], 'Darstellung'),
      visualRole: ['body', 'mount', null].includes(g.visualRole ?? null) ? (g.visualRole ?? null) : null,
    };
    group.options = arr(g.options, 30, 'Optionen').map(o => {
      const opt = {
        id: /^[\w-]{6,64}$/.test(o.id || '') ? o.id : crypto.randomUUID(),
        label: str(o.label, 80, { required: true, name: 'Name der Option' }),
        description: str(o.description, 300, { name: 'Optionsbeschreibung' }),
        price: num(o.price, { name: 'Aufpreis', min: -100000, max: 100000 }),
        available: o.available !== false,
        isDefault: !!o.isDefault,
        hex: hex(o.hex),
        requires: arr(o.requires, 10, 'Abhängigkeiten').map(String),
      };
      allIds.add(opt.id);
      return opt;
    });
    if (!group.options.length) throw new BadRequest(`Die Gruppe „${group.name}“ braucht mindestens eine Option.`);
    if (group.type === 'single' && group.options.filter(o => o.isDefault).length > 1) throw new BadRequest(`In „${group.name}“ darf nur eine Option vorausgewählt sein.`);
    if (group.display === 'swatch' && group.options.some(o => !o.hex)) throw new BadRequest(`In „${group.name}“ braucht jede Farbe einen Farbwert.`);
    return group;
  });
  // Abhängigkeiten nur auf existierende Optionen anderer Gruppen
  for (const g of p.groups) for (const o of g.options) {
    o.requires = o.requires.filter(r => allIds.has(r) && !g.options.some(x => x.id === r));
  }
  if (p.status === 'published' && p.price <= 0 && !p.groups.length) throw new BadRequest('Ein veröffentlichtes Produkt braucht einen Preis.');
  return p;
}

function cleanCategory(input, { db, existing }) {
  const c = {
    name: str(input.name, 80, { required: true, name: 'Kategoriename' }),
    description: str(input.description, 400, { name: 'Beschreibung' }),
    sort: Math.floor(num(input.sort ?? 0, { name: 'Sortierung', min: -1000, max: 1000 })),
    published: input.published !== false,
    imageMediaId: input.imageMediaId && db.data.media.some(m => m.id === input.imageMediaId) ? input.imageMediaId : null,
  };
  c.slug = slugify(input.slug || c.name);
  if (!c.slug) throw new BadRequest('URL-Slug ist ungültig.');
  if (db.data.categories.some(x => x.slug === c.slug && x.id !== existing?.id)) throw new BadRequest('Dieser Slug wird schon benutzt.');
  return c;
}

module.exports = { BadRequest, str, num, oneOf, arr, email, slugify, cleanProduct, cleanCategory, STATUSES, AVAIL, ORDER_STATUS, PAYMENT_STATUS };
