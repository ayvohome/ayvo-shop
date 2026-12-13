# AYVO Shop (Version 3)

Ein echter kleiner Online-Shop für das **AYVO Smart-Home-Display** und Zubehör:
Konfigurator wie bei großen Tech-Stores, Warenkorb, Kasse (als unverbindliche Anfrage)
und ein geschütztes **Team-Panel unter `/team`**.

> ⚠️ Alle Produkte, Preise und technischen Angaben sind **Beispieldaten**.
> Die 3D-Bilder sind **Konzept-Darstellungen**, keine Produktfotos.
> Es wird **nichts bezahlt**. Rechtstexte sind Platzhalter.

---

## 1. Starten (in 1 Minute)

1. **Node.js** installieren (einmalig): https://nodejs.org → Version „LTS“.
2. Ordner entpacken.
3. **Windows:** Doppelklick auf `start.bat`
   **Mac:** Doppelklick auf `start.command` (beim ersten Mal: Rechtsklick → Öffnen)
4. Beim allerersten Start fragt das Fenster nach einem **Start-Passwort** (z. B. `AYVO123`).
5. Der Browser öffnet `http://localhost:3000`. Team-Panel: `http://localhost:3000/team`.
6. Beim ersten Login im Team-Panel **musst** du das Passwort ändern.

Ohne Doppelklick geht es auch: `node server.js` (vorher `.env.example` zu `.env` kopieren).

**Warum ein Server und nicht nur eine HTML-Datei?**
Ein Passwort, Bestellungen und hochgeladene Bilder kann man in einer reinen HTML-Datei
nicht sicher speichern – jeder könnte den Code lesen und alles umgehen.
Der Server prüft Passwort, Preise und Rechte, bevor etwas gespeichert wird.
Er braucht **keine Zusatzpakete** (kein `npm install`).

---

## 2. Was alles fertig ist

**Shop**
- Startseite, Store mit Kategorien, Suche, Filtern (Kategorie, Preis von–bis, Verfügbarkeit, Typ)
- Produktseite mit Galerie, drehbarem 3D-Modell, Konfigurator
  (Pflicht-/Zusatzoptionen, Aufpreise, nicht verfügbare Optionen, Abhängigkeiten wie
  „Kabelabdeckung nur mit Wandmontage“), Preis aktualisiert sich live
- Warenkorb (bleibt gespeichert, Konfigurationen als eigene Positionen, Menge ändern, entfernen)
- Kasse in 5 Schritten → **unverbindliche Anfrage** oder **Vorkasse (Überweisung)**, Bestellnummer + Bestätigungsseite (bei Vorkasse mit Bankdaten und Verwendungszweck zum Kopieren)
- **Dunkelmodus:** Mond-Knopf oben rechts. Merkt sich die Wahl, startet sonst wie dein Gerät (hell/dunkel)
- Über AYVO, Hilfe/FAQ, Kontaktformular, Rechtsseiten (Platzhalter)
- Handy-tauglich, Tastatur-bedienbar, SEO-Titel/Beschreibungen pro Seite

**Team-Panel `/team`**
- Login mit Passwort (Hash mit scrypt, max. 5 Fehlversuche / 15 Min.), Pflicht-Passwortwechsel
- Navigation in Gruppen (Verkauf · Shop · Einstellungen) mit Zählern für neue Bestellungen, offene Zahlungen und Nachrichten
- Übersicht: „Zu erledigen“-Karten, echte Zahlen (keine erfundenen), Checkliste „Vor dem Verkaufsstart“
- **Zahlung:** eigene Seite, siehe Abschnitt 7
- Hell/Dunkel-Schalter unten links
- Produkte: anlegen, bearbeiten, duplizieren, Entwurf/veröffentlichen/archivieren, löschen (mit Rückfrage)
- Editor mit 11 Bereichen + Live-Vorschau; Shop-Vorschau auch für Entwürfe
- Bilder: hochladen (mehrere, Drag & Drop), Hauptbild, Reihenfolge, Alternativtext, Mediathek
- Konfigurator verwalten: Gruppen, Optionen, Aufpreise, Standard, Pflicht, Verfügbarkeit, Abhängigkeiten
- **Startseite:** Titelbild, „Das AYVO System“-Bild und Lifestyle-Bild austauschen + Texte ändern (ohne eigenes Bild = 3D-Konzeptbild)
- Kategorien (Löschen nur, wenn Produkte vorher verschoben werden)
- Bestellungen: Suche, Filter (auch nach Zahlungsstatus), Bestellstatus **und** getrennter Zahlungsstatus, Knopf „Zahlung eingegangen“, interne Notiz, Verlauf
- Nachrichten aus dem Kontaktformular, Shop-Einstellungen, Sicherheit + Protokoll

---

## 3. Sicherheit (kurz erklärt)

| Was | Wie |
|---|---|
| Passwort | Nie im Klartext gespeichert. Nur ein scrypt-Hash in `data/db.json`. Das Start-Passwort wird nach dem ersten Start automatisch aus `.env` gelöscht. |
| Anmeldung | Sicheres Cookie (HttpOnly, SameSite=Strict), läuft nach 8 Std. ab |
| Schutz vor fremden Formularen | CSRF-Token bei jeder Änderung |
| Admin-Rechte | Jede Team-Funktion wird **auf dem Server** geprüft, nicht nur versteckt |
| Preise | Der Server rechnet jeden Preis selbst nach – manipulierte Preise werden abgelehnt |
| Bilder | Nur JPG/PNG/WebP bis 8 MB, Dateiinhalt wird geprüft |
| Browser-Schutz | Content-Security-Policy, kein Inline-JavaScript |

Passwort vergessen? Server stoppen, `data/db.json` sichern, in der Datei den Eintrag unter `"users"` löschen,
`INITIAL_TEAM_PASSWORD=` in `.env` setzen und neu starten.

---

## 4. Einstellungen (`.env`)

| Variable | Bedeutung |
|---|---|
| `PORT` | Port, Standard 3000 |
| `BASE_URL` | Öffentliche Adresse, z. B. `https://store.ayvo.de` |
| `INITIAL_TEAM_PASSWORD` | Nur für den allerersten Start, wird danach automatisch geleert |
| `DATA_DIR` | Ordner für Datenbank und Bilder, Standard `./data` |

`.env` und `data/` werden **nicht** auf GitHub hochgeladen (`.gitignore`).

## 5. Datenbank

- Eine Datei: `data/db.json` (wird beim ersten Start mit Beispieldaten angelegt).
- Bilder: `data/uploads/`.
- **Backup:** einfach den Ordner `data/` kopieren.
- Speichern ist „atomar“ (erst temporäre Datei, dann umbenennen) – nichts geht halb kaputt.
- `schemaVersion` + Migrationen in `src/db.js`, falls sich das Datenformat später ändert.
- Für viele Bestellungen später: auf SQLite/PostgreSQL umsteigen (nur `src/db.js` betroffen).

## 6. Produkte und Bilder hinzufügen

1. `/team` → **Neues Produkt** → Name, Preis, Kategorie ausfüllen.
2. Bereich 4 „Bilder“ → **Bilder hochladen** (werden automatisch verkleinert). Erstes Bild = Hauptbild.
3. Bereich 9 „Konfigurator“ → Optionsgruppe + Optionen, Aufpreis, ggf. „Nur wählbar mit …“.
4. **Speichern & veröffentlichen.** Vorher mit „Vorschau ↗“ prüfen.
5. Bei echten Produkten den Haken **„Als Beispieldaten kennzeichnen“** entfernen.

**Startseiten-Bilder:** `/team` → **Startseite** → „Bild hochladen“, Alternativtext eintragen, speichern.
Nur eigene Fotos oder Bilder mit Nutzungsrecht verwenden – keine Bilder von anderen Marken.

---

## 7. Zahlung (Team-Panel → Zahlung)

| Zahlungsart | Stand | Was passiert |
|---|---|---|
| Unverbindliche Anfrage | **fertig** | Kunde fragt an, es wird nichts bezahlt. |
| Vorkasse (Überweisung) | **fertig** | Kontoinhaber, IBAN (wird geprüft), BIC, Bank, Zahlungsfrist eintragen + einschalten. Kunde sieht nach der Bestellung die Bankdaten, Zahlungsstatus = „offen“. Wenn das Geld da ist: Bestellung öffnen → **„Zahlung eingegangen“**. |
| Stripe | vorbereitet | Publishable Key, Secret Key, Webhook-Secret speicherbar. Wird Kunden **noch nicht** angezeigt. |
| PayPal | vorbereitet | Client-ID + Secret speicherbar. Wird Kunden **noch nicht** angezeigt. |

- Geheime Schlüssel (Secret Key, Webhook-Secret, PayPal-Secret) liegen **nur** auf dem Server in `data/db.json`.
  Sie werden nie an den Browser geschickt (nur „••••1234“), nie ins Protokoll geschrieben. Feld leer lassen = Schlüssel bleibt.
- Kein Zahlungsstatus springt automatisch auf „bezahlt“. Für Stripe/PayPal fehlt noch die echte Anbindung
  (Bezahlseite serverseitig erstellen + Webhook, der „bezahlt“ meldet). Erst danach dürfen sie für Kunden sichtbar werden.
- Mindestens eine Zahlungsart muss an sein, sonst lässt sich nicht speichern.

## 7b. Externe Dienste (noch nicht eingebaut)

- **E-Mail** (Bestellbestätigung): noch nicht verbunden – z. B. SMTP-Anbieter.
- **Hosting:** jeder Server mit Node.js 20+ (z. B. Render, Railway, eigener VPS) + HTTPS.

## 7c. Test-Version auf Netlify

Netlify (per Drag & Drop) zeigt nur fertige Dateien an, es läuft dort **kein Server**. Darum gibt es eine extra Test-Version:

1. Doppelklick auf `netlify-bauen.bat` (Windows) bzw. `netlify-bauen.command` (Mac).
   Das nimmt **deine** Produkte, Texte und Bilder aus dem Team-Panel und baut den Ordner `netlify-demo/`.
2. https://app.netlify.com/drop öffnen (kostenloses Konto) und den Ordner `netlify-demo` ins Fenster ziehen.
3. Fertig – du bekommst einen Link wie `https://irgendwas.netlify.app`.

Was dort geht: Startseite, Store, Suche, Produktseiten mit 3D + Konfigurator, Warenkorb, Kasse, Hell/Dunkel.
Was dort **nicht** geht: Team-Panel, echte Bestellungen, Nachrichten, Zahlung. Bestellungen landen nur im Browser
des Besuchers und sind klar als „Test-Version“ markiert. Bankdaten, Passwörter, Kundendaten und Schlüssel kommen
**nicht** mit in die Test-Version. Für den echten Shop braucht es einen Node-Server (siehe 7b).
- **E-Mail** (Bestellbestätigung): noch nicht verbunden – z. B. SMTP-Anbieter.
- **Hosting:** jeder Server mit Node.js 20+ (z. B. Render, Railway, eigener VPS) + HTTPS.

## 8. Vor dem echten Verkaufsstart (Pflicht!)

- [ ] Impressum, Datenschutz, AGB, Widerruf, Versand- und Zahlungsinfos – **rechtlich prüfen lassen**
- [ ] Echte Firmen- und Kontaktdaten eintragen
- [ ] Echte Preise, Lieferzeiten, technische Daten, echte Produktfotos
- [ ] Beispieldaten-Kennzeichnung bei allen Produkten entfernen, Hinweis-Banner anpassen
- [ ] Vorkasse-Bankdaten eintragen, Stripe/PayPal fertig anbinden, E-Mail-Versand einrichten
- [ ] HTTPS, Backups, starkes Team-Passwort

## 9. Tests

```
npm test
```
13 automatische Tests: Preisberechnung, Abhängigkeiten, Versand, Passwort-Hashing,
Rechte (401/403), CSRF, Login-Sperre, Entwurf/Veröffentlichung, Bild-Upload-Prüfung,
Bestellung mit Server-Preis, doppeltes Absenden, Lagerbestand, Startseiten-Bilder,
Zahlung (IBAN-Prüfung, Secrets bleiben geheim, Vorkasse-Bestellung).

## 10. Design

- Designsystem (Farben, Schrift, Abstände, Radien, Bewegung) als CSS-Variablen in `public/assets/store.css` unter „Designsystem v4“.
- Schrift: **Manrope** (SIL Open Font License), lokal in `public/assets/fonts/` – kein Google-Server nötig.
- Logo: `public/assets/logo.svg` (hell) und `logo-hell.svg` (für dunklen Grund).
- Animationen respektieren die Einstellung „Bewegung reduzieren“.
- Dunkelmodus: eigene Farb-Tokens unter „Dunkelmodus“ in `store.css`, Umschalten in `public/assets/theme.js`.

## 11. Ordner

```
server.js            Start
src/                 Server: app.js (API), auth.js, db.js, pricing.js, validate.js, payments.js, seed.js
public/              Shop (index.html, assets/), Team-Panel (team/), 3D-Bibliothek (vendor/)
test/api.test.js     Tests
scripts/             build-netlify.js (Test-Version bauen), netlify/demo-api.js
start.bat / .command Start per Doppelklick
netlify-bauen.*      Test-Version für Netlify per Doppelklick
```
"# ayvo-shop" 
"# ayvo-shop" 
