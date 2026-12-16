'use strict';
/* =====================================================================
   Vorlagen für Rechtstexte (Version 6)
   WICHTIG: Das sind nur VORLAGEN mit Platzhaltern in [eckigen Klammern].
   Es sind keine echten Firmendaten erfunden. Vor dem Verkauf bitte alles
   ausfüllen und am besten rechtlich prüfen lassen (z. B. Händlerbund,
   IT-Recht-Kanzlei oder Anwalt).
   ===================================================================== */
const B = s => `[Bitte eintragen: ${s}]`;
// Felder aus dem Team-Panel (Rechtliches -> Firmendaten). Leer = bleibt „[Bitte eintragen: …]“.
const F = (key, label) => `{{${key}|${label}}}`;
const LEGAL_TEMPLATES = {
  impressum: `Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG)

${F('firma', 'Vor- und Nachname bzw. Firmenname mit Rechtsform')}
${F('strasse', 'Straße und Hausnummer')}
${F('ort', 'PLZ und Ort')}
Deutschland

Kontakt
Telefon: ${F('telefon', 'Telefonnummer')}
E-Mail: ${F('email', 'E-Mail-Adresse')}

${F('register', 'Falls vorhanden: Handelsregister, Registergericht und Registernummer')}
${F('ustid', 'Falls vorhanden: Umsatzsteuer-ID nach § 27a UStG')}

Verantwortlich für den Inhalt: ${F('verantwortlich', 'Name und Anschrift')}

Verbraucherstreitbeilegung: Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen. ${B('anpassen, falls ihr teilnehmt')}`,

  datenschutz: `Datenschutzerklärung (Vorlage)

1. Verantwortlicher
${F('anschrift', 'Name, Anschrift, E-Mail – wie im Impressum')}

2. Hosting
Diese Website wird bei ${F('hoster', 'Hoster, z. B. Netlify, Inc., USA')} gehostet. Beim Aufruf werden technisch nötige Daten (z. B. IP-Adresse, Zeitpunkt, aufgerufene Seite) kurz verarbeitet, damit die Seite ausgeliefert werden kann (Art. 6 Abs. 1 lit. f DSGVO).

3. Speicher im Browser
Der Shop speichert Warenkorb, Hell/Dunkel-Einstellung und Sprache im Speicher deines Browsers (localStorage). Es gibt keine Werbe- oder Tracking-Cookies.

4. Besucher-Statistik
Wir zählen Seitenaufrufe pro Tag und Seite – ohne Cookies, ohne IP-Adresse, ohne Wiedererkennung.

5. Bestellung und Kundenkonto
Für Bestellungen verarbeiten wir Name, Adresse, E-Mail, Telefon (optional) und die bestellten Artikel (Art. 6 Abs. 1 lit. b DSGVO). Für ein Kundenkonto zusätzlich dein Passwort (nur verschlüsselt gespeichert).

6. E-Mail-Versand
Bestellbestätigungen werden über ${B('Dienst, z. B. EmailJS (EmailJS Pte. Ltd.)')} verschickt.

7. Zahlung
Bei Online-Zahlung wirst du zu Mollie B.V., Keizersgracht 126, 1015 CW Amsterdam, Niederlande, weitergeleitet. Mollie verarbeitet deine Zahlungsdaten. ${B('Bitte Angaben bei Mollie prüfen')}

8. Deine Rechte
Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch sowie auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde.

Stand: ${B('Datum')}`,

  widerruf: `Widerrufsbelehrung (Vorlage)

Widerrufsrecht
Du hast das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag, an dem du oder ein von dir benannter Dritter, der nicht der Beförderer ist, die Waren in Besitz genommen hast.

Um dein Widerrufsrecht auszuüben, musst du uns (${F('anschrift', 'Name, Anschrift, E-Mail')}) mittels einer eindeutigen Erklärung (z. B. Brief oder E-Mail) über deinen Entschluss informieren. Du kannst auch die Retoure online in deiner Bestellung anmelden.

Folgen des Widerrufs
Wenn du diesen Vertrag widerrufst, zahlen wir dir alle Zahlungen, die wir von dir erhalten haben, einschließlich der Lieferkosten (mit Ausnahme zusätzlicher Kosten für eine andere als die günstigste Standardlieferung), unverzüglich und spätestens binnen vierzehn Tagen zurück. ${B('Wer trägt die Rücksendekosten?')}

Muster-Widerrufsformular: ${B('Formular nach Anlage 2 zu Art. 246a § 1 EGBGB einfügen')}`,

  agb: `Allgemeine Geschäftsbedingungen (Vorlage)

§ 1 Geltungsbereich
Diese AGB gelten für alle Bestellungen über ${F('shopurl', 'Shop-Adresse')} zwischen ${F('firma', 'Firmenname')} und dem Kunden.

§ 2 Vertragsschluss
Die Darstellung der Produkte ist kein bindendes Angebot. Mit dem Klick auf „Zahlungspflichtig bestellen“ gibst du ein verbindliches Angebot ab. Der Vertrag kommt mit unserer Bestätigung bzw. dem Versand zustande.

§ 3 Preise und Versand
Alle Preise inklusive gesetzlicher Mehrwertsteuer, zuzüglich Versandkosten. Wir liefern nur per Versand, keine Abholung.

§ 4 Zahlung
Zahlungsarten: ${B('z. B. Vorkasse, Mollie (PayPal, Karte, Klarna …)')}

§ 5 Eigentumsvorbehalt
Die Ware bleibt bis zur vollständigen Bezahlung unser Eigentum.

§ 6 Gewährleistung
Es gelten die gesetzlichen Gewährleistungsrechte. ${B('Herstellergarantie, falls angeboten')}

§ 7 Gutscheinkarten und Rabattcodes
Gutscheinkarten sind ${B('Gültigkeit, z. B. 3 Jahre')} gültig und nicht in bar auszahlbar. Rabattcodes sind nicht kombinierbar, sofern nicht anders angegeben.`,

  versand: `Wir liefern ausschließlich per Versand – eine Abholung ist nicht möglich.
Versandgebiet: ${B('z. B. Deutschland, Österreich, Schweiz')}
Versanddienst: ${B('z. B. DHL')}
Die voraussichtliche Lieferzeit siehst du auf der Produktseite und in der Kasse.`,

  zahlung: `Du kannst so bezahlen:
• Online über Mollie (z. B. PayPal, Kreditkarte, Apple Pay, Klarna, SEPA) – sofern im Shop angeboten
• Vorkasse per Überweisung – sofern im Shop angeboten
${B('weitere Hinweise')}`,
};
/* Firmendaten in einen Text einsetzen. „Falls vorhanden“-Zeilen verschwinden, wenn leer. */
const COMPANY_FIELDS = { firma: 'Firma / Name mit Rechtsform', strasse: 'Straße und Hausnummer', ort: 'PLZ und Ort', telefon: 'Telefon', email: 'E-Mail', register: 'Handelsregister (falls vorhanden)', ustid: 'USt-ID (falls vorhanden)', verantwortlich: 'Verantwortlich für den Inhalt (leer = Firma + Adresse)', hoster: 'Hoster (z. B. Netlify, Inc., USA)' };
function fillLegal(text, company = {}, siteUrl = '') {
  const c = { ...company };
  const addr = [c.firma, c.strasse, c.ort].filter(Boolean).join(', ');
  if (!c.verantwortlich && addr) c.verantwortlich = addr;
  c.anschrift = addr && c.email ? `${addr}, ${c.email}` : '';
  c.shopurl = siteUrl || '';
  return String(text || '').split('\n').map(line => {
    let drop = false;
    const out = line.replace(/\{\{(\w+)\|([^}]*)\}\}/g, (all, k, label) => {
      const v = String(c[k] || '').trim();
      if (v) return v;
      if (/^Falls vorhanden/.test(label)) { drop = true; return ''; }
      return `[Bitte eintragen: ${label}]`;
    });
    return drop && !out.trim() ? null : out;
  }).filter(l => l !== null).join('\n');
}
const openPlaceholders = t => (String(t || '').match(/\[Bitte eintragen:|\[Platzhalter/g) || []).length;
module.exports = { fillLegal, openPlaceholders, COMPANY_FIELDS, LEGAL_TEMPLATES };
