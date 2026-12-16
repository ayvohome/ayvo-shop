'use strict';
/* Netlify-Mollie-Funktion: rechnet sie genau wie der Shop? Nimmt sie falsche Preise an? */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createDb } = require('../src/db');
const Extras = require('../src/extras');
const Pricing = require('../src/pricing');
const fn = require('../scripts/netlify/functions/mollie');

function shop() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayvo-fn-'));
  const d = createDb(dir).data; Extras.migrate(d);
  d.discounts.push({ id: 'x', code: 'TEST10', type: 'percent', value: 10, active: true, maxUses: null, maxPerCustomer: null, minOrder: 0, startsAt: null, expiresAt: null });
  return d;
}

test('Funktion rechnet wie der Shop (mit Rabattcode)', () => {
  const d = shop();
  const p = d.products.find(x => x.visual === 'display');
  const items = [{ productId: p.id, qty: 2, selection: Pricing.defaultSelection(p) }];
  const q = Pricing.quote(p, items[0].selection);
  const lines = [{ productId: p.id, qty: 2, unit: q.unit, total: Pricing.round(q.unit * 2), preorder: p.availability === 'preorder' }];
  const cart = { lines, subtotal: lines[0].total };
  const server = Extras.priceCart(d, cart, { method: d.settings.shippingMethods[0], code: 'TEST10', email: 'a@b.de' });
  const viaFn = fn._price(d, { items, shippingMethod: d.settings.shippingMethods[0].id, discountCode: 'test10' });
  assert.strictEqual(viaFn.total, server.total);
  assert.ok(viaFn.total < cart.subtotal);
});

test('Funktion lehnt unbekannte Codes und leere Warenkörbe ab', () => {
  const d = shop();
  const p = d.products.find(x => x.visual === 'display');
  assert.throws(() => fn._price(d, { items: [], shippingMethod: 'x' }), /leer/);
  assert.throws(() => fn._price(d, { items: [{ productId: p.id, qty: 1, selection: Pricing.defaultSelection(p) }], discountCode: 'GIBTSNICHT' }), /gibt es nicht/);
});

test('Ohne Key: Funktion sagt ehrlich "nicht eingerichtet"', async () => {
  delete process.env.MOLLIE_API_KEY;
  const r = await fn.handler({ httpMethod: 'POST', body: '{}', queryStringParameters: {}, headers: {} });
  assert.strictEqual(r.statusCode, 503);
  const c = await fn.handler({ httpMethod: 'GET', queryStringParameters: { check: '1' }, headers: {} });
  assert.strictEqual(JSON.parse(c.body).ok, false);
});
