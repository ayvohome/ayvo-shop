'use strict';
/* =====================================================================
   Start-Daten (ENTWICKLUNGSDATEN)
   Alle Produkte, Preise und Optionen hier sind Beispiele für die
   Vorschau. Sie sind mit devData: true markiert und im Team-Panel
   bearbeitbar oder löschbar. Es sind KEINE bestätigten Produktangaben.
   ===================================================================== */
const crypto = require('crypto');
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

const { RECHTSTEXTE, KONTAKT } = require('./rechtstexte');
const PLACEHOLDER = '[Platzhalter – vor dem Verkaufsstart ergänzen und rechtlich prüfen lassen]';

function seedData() {
  const t = now();
  const cat = (name, slug, description, sort) => ({ id: id(), name, slug, description, sort, published: true, imageMediaId: null, createdAt: t, updatedAt: t });
  const cDisplay = cat('Smart-Home-Display', 'display', 'Der zentrale Bildschirm für dein Zuhause.', 1);
  const cMount = cat('Halterungen & Montage', 'halterungen', 'Für die Montage an der Wand.', 2);
  const cStand = cat('Standfüße', 'standfuesse', 'Für Sideboard, Regal oder Küche.', 3);
  const cBundle = cat('Sets', 'sets', 'Display und Zubehör im Paket.', 4);
  const cAcc = cat('Zubehör', 'zubehoer', 'Ergänzungen für dein AYVO System.', 5);

  const finishes = (prefix = '') => ([
    { id: id(), label: 'Schwarz', description: 'Wie das echte Gerät: dunkles Gehäuse, schwarze Glasfront.', price: 0, available: true, isDefault: true, hex: '#16171a', requires: [] },
    { id: id(), label: 'Weiß', description: 'Helles Gehäuse für helle Räume.', price: 0, available: true, isDefault: false, hex: '#ecebe6', requires: [] },
    { id: id(), label: 'Sand', description: 'Warmes, helles Beige. Passt zu Holz und hellen Wänden.', price: 0, available: true, isDefault: false, hex: '#cdb999', requires: [] },
  ]);

  // ---------- Display ----------
  const dFinish = { id: id(), name: 'Ausführung', description: 'Die Farbe des Gehäuses.', type: 'single', required: true, display: 'swatch', visualRole: 'body', options: finishes() };
  const wall = { id: id(), label: 'Wandmontage', description: 'Mit flacher Wandhalterung.', price: 0, available: true, isDefault: true, requires: [] };
  const stand = { id: id(), label: 'Standfuß', description: 'Für Sideboard, Regal oder Küche.', price: 49, available: true, isDefault: false, requires: [] };
  const none = { id: id(), label: 'Ohne Halterung', description: 'Wenn du schon eine Halterung hast.', price: 0, available: true, isDefault: false, requires: [] };
  const dMount = { id: id(), name: 'Montage', description: 'Wie soll dein Display stehen oder hängen?', type: 'single', required: true, display: 'card', visualRole: 'mount', options: [wall, stand, none] };
  const cover = { id: id(), label: 'Kabelabdeckung', description: 'Verdeckt das Kabel an der Wand. Nur mit Wandmontage.', price: 19, available: true, isDefault: false, requires: [wall.id] };
  const service = { id: id(), label: 'Montage-Beratung', description: 'Wir melden uns und besprechen die Montage mit dir.', price: 0, available: true, isDefault: false, requires: [] };
  const dExtras = { id: id(), name: 'Extras', description: 'Kleine Extras für eine saubere Montage.', type: 'multi', required: false, display: 'card', visualRole: null, options: [cover, service] };

  const product = (o) => ({
    id: id(), currency: 'EUR', comparePrice: null, status: 'published', availability: 'preorder', stock: null, sku: '',
    images: [], features: [], specs: [], inBox: [], faq: [], related: [], groups: [], seoTitle: '', seoDescription: '',
    devData: true, createdAt: t, updatedAt: t, ...o,
  });

  const pDisplay = product({
    name: 'AYVO Smart-Home-Display', slug: 'ayvo-display', categoryId: cDisplay.id, visual: 'display', price: 399,
    short: 'Ein Bildschirm. Dein ganzes Zuhause.',
    description: 'Das AYVO Smart-Home-Display ist die zentrale Oberfläche für dein vernetztes Zuhause. Licht, Raumklima, Beschattung und Szenen sind übersichtlich auf einem klaren Touchscreen zusammengefasst.\n\nDie genauen technischen Daten werden ergänzt, sobald sie final sind.',
    features: ['Zentrale Übersicht für dein Zuhause', 'Klare Kacheln für Licht, Raumklima, Beschattung und Szenen', 'An der Wand oder auf dem Standfuß', 'Ruhiges, zeitloses Design'],
    specs: [], inBox: ['AYVO Smart-Home-Display', 'Gewählte Halterung'],
    faq: [{ q: 'Wann wird geliefert?', a: 'Der Liefertermin steht noch nicht fest. Deine Bestellung gilt als unverbindliche Vorbestellung bzw. Anfrage.' }],
    groups: [dFinish, dMount, dExtras],
    seoTitle: 'AYVO Smart-Home-Display', seoDescription: 'Der zentrale Bildschirm für dein Smart Home. Jetzt konfigurieren.',
  });

  const pWall = product({
    name: 'AYVO Wandhalterung', slug: 'ayvo-wandhalterung', categoryId: cMount.id, visual: 'wallmount', price: 39,
    short: 'Flach an der Wand. Fast unsichtbar.',
    description: 'Die AYVO Wandhalterung hält dein Display flach an der Wand.',
    features: ['Flache Montage', 'Passend zum AYVO Smart-Home-Display'], inBox: ['AYVO Wandhalterung'],
    groups: [{ id: id(), name: 'Ausführung', description: '', type: 'single', required: true, display: 'swatch', visualRole: 'body', options: finishes() }],
  });

  const pStand = product({
    name: 'AYVO Standfuß', slug: 'ayvo-standfuss', categoryId: cStand.id, visual: 'stand', price: 59,
    short: 'Für Sideboard, Regal und Küche.',
    description: 'Mit dem AYVO Standfuß steht dein Display sicher und im angenehmen Winkel.',
    features: ['Angenehmer Blickwinkel', 'Passend zum AYVO Smart-Home-Display'], inBox: ['AYVO Standfuß'],
    groups: [{ id: id(), name: 'Ausführung', description: '', type: 'single', required: true, display: 'swatch', visualRole: 'body', options: finishes() }],
  });

  const pSet = product({
    name: 'AYVO Display Set', slug: 'ayvo-display-set', categoryId: cBundle.id, visual: 'bundle', price: 469, comparePrice: 497,
    short: 'Display, Wandhalterung und Standfuß.',
    description: 'Das Set enthält das AYVO Smart-Home-Display, die AYVO Wandhalterung und den AYVO Standfuß. So kannst du jederzeit wechseln.',
    features: ['Display, Wandhalterung und Standfuß', 'Alles in derselben Ausführung'],
    inBox: ['AYVO Smart-Home-Display', 'AYVO Wandhalterung', 'AYVO Standfuß'],
    groups: [{ id: id(), name: 'Ausführung', description: 'Gilt für alle Teile im Set.', type: 'single', required: true, display: 'swatch', visualRole: 'body', options: finishes() }],
  });

  // Version 6: Gutscheinkarte (der Code wird nach Zahlungseingang freigeschaltet)
  const gv = v => ({ id: id(), label: `${v} €`, description: '', price: v - 25, available: true, isDefault: v === 50, requires: [] });
  const pGift = product({
    name: 'AYVO Gutscheinkarte', slug: 'ayvo-gutscheinkarte', categoryId: cAcc.id, visual: 'none', price: 25, availability: 'in_stock', giftCard: true, devData: false,
    short: 'Das Geschenk für ein smartes Zuhause.',
    description: 'Mit der AYVO Gutscheinkarte verschenkst du Guthaben für den AYVO Store. Den Code bekommst du nach Zahlungseingang auf deiner Bestellseite und kannst ihn an der Kasse einlösen.',
    features: ['Guthaben für den ganzen AYVO Store', 'Mehrmals einlösbar, bis das Guthaben aufgebraucht ist', 'Code direkt auf der Bestellseite'],
    groups: [{ id: id(), name: 'Wert', description: 'Wie viel Guthaben soll auf die Karte?', type: 'single', required: true, display: 'card', visualRole: null, options: [gv(25), gv(50), gv(100), gv(250)] }],
  });

  pDisplay.related = [pWall.id, pStand.id, pSet.id];
  pWall.related = [pDisplay.id, pStand.id];
  pStand.related = [pDisplay.id, pWall.id];
  pSet.related = [pDisplay.id];

  return {
    categories: [cDisplay, cMount, cStand, cBundle, cAcc],
    products: [pDisplay, pWall, pStand, pSet, pGift],
    media: [], orders: [], users: [], sessions: [], audit: [], messages: [],
    counters: { order: 0 },
    home: defaultHome(),
    payment: require('./payments').defaultPayment(),
    paymentSecrets: {},
    settings: {
      previewBanner: 'Alle Bilder sind Demo-Darstellungen. Das echte Produkt kann anders aussehen.',
      currency: 'EUR',
      vatRate: 19,
      pricesIncludeVat: true,
      shippingMethods: [
        { id: 'standard', label: 'Standardversand', price: 4.9, freeFrom: 99 },
      ],
      paymentProvider: 'none',
      contact: { email: KONTAKT.email, phone: '', address: KONTAKT.address },
      legal: {
        impressum: RECHTSTEXTE.impressum, datenschutz: RECHTSTEXTE.datenschutz, widerruf: PLACEHOLDER,
        versand: PLACEHOLDER, zahlung: 'Aktuell ist keine Online-Zahlung eingerichtet. Bestellungen werden als unverbindliche Anfrage übermittelt.', agb: RECHTSTEXTE.agb,
      },
    },
  };
}

/* Startseite: Bilder + Texte, im Team-Panel unter "Startseite" änderbar.
   mediaId = null -> es wird das 3D-Konzeptbild gezeigt. */
function defaultHome() {
  return {
    hero: { mediaId: null, alt: '', focus: 'center', eyebrow: 'AYVO Smart Home', title1: 'Dein Zuhause.', title2: 'Auf einen Blick.', text: 'Steuere dein Zuhause zentral über AYVO – klar gestaltet und intuitiv bedienbar.' },
    system: { mediaId: null, alt: '', focus: 'center', eyebrow: 'Das AYVO System', title1: 'Ein Bildschirm.', title2: 'Dein Zuhause.', text: 'Das AYVO Smart-Home-Display ist der zentrale Ort für dein vernetztes Zuhause. Alles Wichtige ist übersichtlich auf einem klaren Touchscreen zusammengefasst.' },
    lifestyle: { mediaId: null, alt: '', focus: 'center', eyebrow: 'Ein Zuhause, eine Übersicht', title1: 'Da, wo du es brauchst.', title2: '', text: 'An der Wand im Flur oder auf dem Standfuß in der Küche. AYVO passt sich deinem Alltag an.' },
  };
}

module.exports = { seedData, PLACEHOLDER, defaultHome };
