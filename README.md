# AYVO Shop (Version 8.12)

Ein echter kleiner Online-Shop für das **AYVO Smart-Home-Display** und Zubehör:
Konfigurator, Warenkorb, Kasse mit **Mollie**, Rabattcodes, Kundenkonto und ein
geschütztes **Team-Panel unter `/team`**.

> **Hinweis:** Preise und Angaben vor dem Start im Team-Panel prüfen.

---

## 8.12 = Zentrales Ayvo-Panel (26.12.)
- Bestellungen, Produkte, Nachrichten, Rabattcodes und Shop-Status lassen sich zusätzlich im zentralen Ayvo-Panel bearbeiten. Beide arbeiten auf denselben Daten, deshalb ist alles sofort überall gleich.
- **Sicher:** Das Panel unterschreibt jede Anfrage (Ed25519). Hier liegt in `panel-schluessel.json` nur der öffentliche Schlüssel, der darf im Repo stehen. Jede Unterschrift gilt 60 Sekunden, einmal, nur für diesen Shop. Leerer Schlüssel = Verbindung aus.
- Mitarbeiter, Zahlungsdaten, Mail-Schlüssel und Sicherung bleiben für das Panel gesperrt (`PANEL_DARF` in `src/app.js`).
- Prüfung in `src/zentrale.js`, Tests in `test/panel.test.js`.

## 8.11 = Punkte aus dem Re-Scan (22.12.)
- **Kontaktformular:** Jeder Versuch zählt (max. 6 in 10 Minuten, 5 Nachrichten pro Stunde und Besucher). Ein ausgefülltes Honeypot-Feld gibt 400 statt still „ok“.
- **Garantie:** Es gelten nur Seriennummern, die im Team-Panel unter „Garantie“ eingetragen sind. Leere Liste = Registrierung geschlossen.
- **Kundenkonto:** nach 5 Fehlversuchen in 15 Minuten 429, pro Besucher.
- **Header:** CORP überall, COEP `credentialless`. Hat ein veröffentlichtes Produkt ein YouTube-/Vimeo-Video, bleibt COEP aus, weil Browser das Video sonst blockieren.
- **TLS 1.3** wird nicht im Shop-Code, sondern im Webserver/Proxy davor eingestellt (nginx: `ssl_protocols TLSv1.2 TLSv1.3;`).

## 8.10 = Sicherheits-Update (22.12.)
- **`/api/settings` gibt es nicht mehr** (404). Der Shop lädt `/api/shop/start` mit nur dem, was er zum Anzeigen braucht. Nicht mehr öffentlich in den Shop-Daten: EmailJS-Daten, Mail-Texte, Bankdaten, Discord-Server-ID, interne Adressen, Kontaktdaten. Impressum und Kontakt lädt der Shop erst auf der jeweiligen Seite (die müssen öffentlich sein).
- **EmailJS:** Die IDs bekommt nur noch der Browser, der gerade selbst bestellt hat, und nur bis die Bestätigung verschickt ist.
- **Zahlung:** Der Status kommt nur noch vom Team oder von Mollie, und Mollie muss den vollen Betrag melden.
- **Stabilität:** Kaputte Anfragen können den Server nicht mehr beenden, langsame werden gekappt, zu viele gebremst.
- **Bremsen gelten pro Besucher:** Der Server erkennt hinter dem Proxy die echte Adresse (`X-Forwarded-For`, nur vom internen Netz).
- **Sicherung:** ohne Team-Zugänge und EmailJS-Schlüssel. Beim Einspielen bleiben die aktuellen Zugänge.
- **Behoben:** „Einstellungen speichern“ hat Shop-Status und Firmendaten gelöscht.
- **Tests:** `test/security.test.js` spielt die Angriffe nach. Neues Feld in `shopStart()` (src/app.js)? Dann schlägt der Test an, denn dort ist alles für jeden sichtbar.

## 8.6 = Community-Zahlen von der Ayvo-API (18.12.)
- Mitglieder, gerade online und „im Sprachkanal“ kommen jetzt von `https://api.ayvo-home.eu/v1/public/stats`.
- Der Shop-Server fragt die API ab (60 Sekunden Zwischenspeicher) unter `/api/community/stats`; die Netlify-/HTML-Version fragt direkt.
- Discord-Widget (Server-ID) liefert nur noch Servername und Avatare und springt ein, wenn die Ayvo-API nicht antwortet.
- Adresse im Team-Panel unter Einstellungen → Community änderbar (leer = aus), Test-Knopf prüft beides.

## 8.5 = Automatische E-Mails (18.12.)
Der Shop schreibt jetzt von selbst, wenn sich etwas tut. Einstellbar im Team-Panel unter
**Einstellungen → Automatische E-Mails** (jede Mail-Art einzeln an/aus, mit Test-Knopf).

An Kunden: Zahlung angekommen · Zahlung hat nicht geklappt (Mollie abgebrochen, abgelaufen, fehlgeschlagen, mit „Jetzt bezahlen“-Knopf) ·
versendet (mit Sendungsnummer und Verfolgen-Link, wenn eingetragen) · storniert · Geld erstattet · Retoure angemeldet ·
Retoure genehmigt / Paket erhalten / erstattet / abgelehnt (mit Team-Hinweis).
Ans Team: neue Bestellung oder Anfrage · neue Retoure · neue Kontakt-Nachricht (Antworten geht direkt an den Kunden).

Jede Mail geht pro Bestellung nur einmal raus und steht im Verlauf der Bestellung. Fehler stoppen nie eine Bestellung.

**Einrichten (einmal):** Versand über EmailJS vom Server – zweite Vorlage aus `emailjs-vorlage-status.html` anlegen
(Anleitung steht in der Datei), in EmailJS „Allow EmailJS API for non-browser applications“ einschalten, dann
Template ID + Private Key im Team-Panel eintragen. Alternativ Resend über `.env` (`RESEND_API_KEY`, `MAIL_FROM`).
Der Private Key ist geheim: er bleibt auf dem Server, wird nie an Browser geschickt und nie mit veröffentlicht.

## 8.4 = Release-Stand (18.12.)
- Alle Demo- und Konzept-Hinweise sind raus (Bilder, Startseite, Sprachassistent, Fußzeile, Team-Panel).
- Beispiel-Banner und Demo-Hinweis sind aus; bestehende Daten werden beim Start einmal angepasst (Migration `release`).
- Ausführungen Weiß und Sand nutzen jetzt genau die Farben aus den Blender-Materialien (Weiß #e9e6df, Sand #c2a37a).
- 3D-Modelle: die gelieferte ZIP `02_3D_Web_Models` ist identisch mit den Modellen, die seit 7.3 eingebaut sind.

## 8.1 = Verschlüsseltes Start-Passwort im Repo (17.12.)

Auf einem echten Server (z. B. shop.ayvo-home.eu) gibt es kein festes Passwort wie `ayvo-home-eu`
(das gilt nur für die Netlify-Version und die HTML-Datei). Damit man trotzdem ohne `.env` reinkommt:

- `team-start.json` im Repo enthält das Start-Passwort **nur als scrypt-Hash** (verschlüsselt, kein Klartext).
- Beim **allerersten** Start (noch kein Team-Konto in `data/`) legt der Server damit den Inhaber-Zugang an.
- Anmelden auf `/team`: Benutzername **leer** lassen, Start-Passwort eingeben (hat David). Danach verlangt das Panel sofort ein eigenes neues Passwort.
- Neues Start-Passwort erzeugen: `node scripts/start-passwort.js "Neues-Start-Passwort-42"` und `team-start.json` neu hochladen.
- Gibt es schon ein Team-Konto, setzt ein **neuer** Hash in `team-start.json` beim nächsten Server-Start das Inhaber-Passwort **einmal** zurück (Notfall, wenn niemand mehr reinkommt). Gleicher Hash = nichts passiert. Damit Konten und Bestellungen bleiben, braucht der Server einen festen Speicher für `DATA_DIR`.

## 8.0 = Neuer Look im verspielten Stil + Geist-Logo + Discord live (17.12.)

Hallo Christoph, das ist neu in Version 8:

- **Neuer Look.** Das Design ist von verspielten Lern-App-Seiten inspiriert: großes blaues
  Startfeld mit riesiger, fetter Überschrift, dicke runde Knöpfe mit „3D-Kante“, ein Laufband
  mit Bereichen, aufgefächerte Karten, große Zahlen und ein großer, runder Fußbereich mit
  riesigem „AYVO“. Das ist eine **eigene Umsetzung in den Ayvo-Farben** (Schwarz, Weiß, Grau,
  Ayvo-Blau). Keine fremden Texte, Bilder oder Figuren übernommen.
- **Geist-Logo überall.** Der Ayvo-Geist steht jetzt in Kopfzeile und Fußbereich, im Favicon
  (Tab-Symbol), im Ladebild, auf dem Gerätebildschirm im 3D-Modell, im Vorschaubild für
  geteilte Links (`og.png`), im Team-Panel und auf dem Knopf „Frag Ayvo“. Auf der Startseite
  lugt der Geist frech ins blaue Feld.
- **Neue Ausführung „Sand“** (warmes, helles Beige). Bei bestehenden Shop-Daten wird sie
  **einmalig automatisch** bei Produkten mit Farbauswahl ergänzt. Wer Sand danach im
  Team-Panel löscht, bekommt sie nicht wieder.
- **Discord live.** Auf der Startseite im Abschnitt „Unsere Community“ stehen die echte
  Mitgliederzahl, wie viele gerade online sind, und kleine Profilbilder. Ohne Einrichtung
  erscheint nur ein Beitreten-Knopf (oder „Der Community-Link folgt.“), **keine erfundenen Zahlen**.
- **Englisch:** Die neuen Texte der Startseite und des Discord-Blocks sind übersetzt
  (ein paar unsichtbare Screenreader-Texte mit Zahlen bleiben noch deutsch).

Logo-Dateien: `public/assets/logo.svg` (dunkel, für hellen Grund), `public/assets/logo-hell.svg`
(hell, für dunklen Grund), `public/assets/favicon.svg` (Geist auf blauem Quadrat),
`public/assets/geist.svg` (nur der Geist).

### Discord-Zahlen einschalten (Schritt für Schritt)

1. In **Discord** deinen Server öffnen → **Servereinstellungen** → **Widget**.
2. **„Server-Widget aktivieren“** einschalten.
3. Dort die **Server-ID** kopieren (lange Zahl, 17 bis 20 Ziffern).
4. Im selben Fenster einen **Einladungskanal** wählen. Nur dann kennt der Shop auch die
   **Gesamtzahl** der Mitglieder (sonst nur „gerade online“).
5. **Team-Panel** → **Einstellungen** → Kasten **Community**:
   **Discord-Einladungslink** (z. B. `https://discord.gg/…`) und **Discord-Server-ID** eintragen.
6. **„Verbindung testen“** drücken. Der Shop sagt dir, ob das Widget an ist und welche Zahlen ankommen.
7. **„Einstellungen speichern“**.
8. **Netlify-Version:** danach **Veröffentlichen** und die neue `shop-daten.json` hochladen,
   genau wie unter [Netlify: „Veröffentlichen“ (wichtig!)](#netlify-veröffentlichen-wichtig) beschrieben.
   Sonst siehst nur du die Änderung.

Ehrlich:
- Die Discord-Abfrage wurde aus der Entwicklungsumgebung **nicht live gegen Discord getestet**,
  nur mit nachgebauten Antworten. Bitte nach dem Einrichten einmal selbst auf der Startseite ansehen.
- Die Zahlen holt der **Browser des Besuchers direkt bei discord.com** (öffentliche Widget- und
  Einladungs-Daten, kein Passwort, kein Token). Unser Server ist nicht beteiligt.
- Die Zahlen werden pro Besucher **5 Minuten zwischengespeichert**. Sie sind also nicht sekundengenau.
- Ist das Widget aus, die ID falsch oder Discord nicht erreichbar, zeigt der Shop nur den
  Beitreten-Knopf, ohne Zahlen.

---

## 7.3 = Davids eigene 3D-Modelle (16.12.)

Alle 3D-Ansichten (Startseite, Produktseite, Store-Karten, Räume) nutzen jetzt die
Blender-Modelle aus `02_3D_Web_Models.zip` statt der selbst gerechneten Formen:

- `public/assets/models/ayvo-standard.glb` (Klappfuß + Kabel, Montage „ohne“),
  `ayvo-tischstaender.glb` (Montage „Standfuß“), `ayvo-wandhalterung.glb` (Montage „Wand“)
  und `ayvo-grain-normal.webp` (feine Oberflächen-Struktur).
- **Aufbereitet fürs Web:** Draco entpackt (sonst bräuchte der Browser einen Decoder von
  einem fremden Server – das verbietet unsere strenge CSP), Punkte quantisiert
  (`KHR_mesh_quantization`, kann three.js direkt), Texturen ausgelagert. Zusammen ca. 1,2 MB
  (gzip ca. 530 KB) statt 2,7 MB.
- Es wird nur die Graphit-Variante geladen. Die **Farbe kommt aus dem Shop** (Ausführung im
  Team-Panel), mit Davids Materialwerten: dunkel = leicht metallisch mit Klarlack, hell = matt.
- Bildschirm zeigt weiter die **live** gezeichnete Ayvo-Oberfläche (Uhr läuft, Antippen geht),
  Lichtleisten folgen der LED-Farbe, Explosionsansicht funktioniert auch mit den neuen Modellen.
- Falls die Modelle nicht laden (alter Browser, Datei fehlt), zeigt der Shop automatisch die
  alten gerechneten Modelle. Gemerkte 3D-Bilder im Browser: neue Version `ayvo3d-v8`.
- HTML-Einzeldatei: die Modelle sind dort eingebettet (Datei ca. 3,4 MB).
- `public/vendor/three-kit.js` enthält jetzt zusätzlich den `GLTFLoader` (three.js r187).

Neue Modelle austauschen: GLB (am besten ohne Draco) unter gleichem Namen nach
`public/assets/models/` legen. Wichtig sind die Namen `Ayvo_Device`, `M_Gehaeuse_*`,
`M_Display` und `M_LED` – daran erkennt der Shop Gehäuse, Bildschirm und Lichtleisten.

## 7.2 = beide 7.1-Runden zusammengeführt

Zwei Durchgänge liefen parallel und sind hier vereint: die Qualitäts-Runde nach dem
Master-Framework und der Vibe-UI-Feinschliff (Handy, Kasse, Fehlerseite).

### 7.1a Qualitäts-Runde (Website Development Master Framework)

Geprüft wurde, nicht nur angeschaut:
- **Interaktionen:** alle sichtbaren Links und Knöpfe auf 15 Seiten (keine toten Links),
  Suche, Frag Ayvo, Raum-Ansicht, Handy-Menü (Esc schließt, Fokus kommt zurück),
  FAQ und Szenen per Tastatur, Warteliste mit Fehler- und Erfolgsmeldung.
- **Responsive:** 360, 390, 768, 1024 × 768, 1440 px und 200 % Zoom ohne Überlauf.
- **Kontrast (WCAG AA):** alle Text-/Hintergrund-Paare ab 4,6 : 1.
- **SEO:** eigene Titel + Beschreibungen je Seite, `noindex` für Warenkorb, Kasse, Konto, Bestellstatus.

Behoben: fehlende Hauptüberschrift in leeren Zuständen, Store-Überschriften-Sprung,
gleiche Beschreibung auf allen Seiten, Tab-Fokus in der Suche, Cookie-Hinweis bei Zoom.

Nicht geprüft (ehrlich): echter Screenreader, echte iPhones/Safari, Lighthouse-Messung.

### 7.1b Vibe-UI-Feinschliff (16.12.)

Nur Fehlerbehebungen, Design und Farben bleiben wie in v7. Geändert: `public/assets/store.css` (Block "Schicht v7.1" ganz unten) und eine Stelle in `public/assets/store.js`.

1. **Warteliste am Handy:** Das E-Mail-Feld war ein riesiges Oval (220 px hoch). Ursache: eine alte Regel `#waitForm .in{flex:1 1 220px}`. Jetzt 50 px.
2. **Kasse:** Die Schritt-Überschriften (1 Kontakt, 2 Rechnungsadresse …) lagen auf der Kartenlinie. Jetzt sitzen sie sauber in der Karte.
3. **"Frag Ayvo" am Handy:** Der Knopf hat in Kasse und Kontakt Eingabefelder verdeckt. Dort ist er jetzt ein kleiner runder Knopf und verschwindet, solange man tippt.
4. **Fußzeile:** "Größere Schrift", "Mehr Kontrast" und "Cookie-Hinweis" haben mind. 24 px Klickhöhe.
5. **Startseite:** "• Vorbestellbar" bricht am Handy nicht mehr allein in die nächste Zeile.
6. **Fehlerseite** (falscher Link, nur beim eigenen Server): dunkel im AYVO-Look statt weiß.

Bild: `vorschau/v7-1-vorher-nachher.jpg`

## 7. Neu in Version 7 – neuer Look + Ayvo-Richtlinie

**Design „Stille Bühne“** (angelehnt an ruhige Hardware-Seiten, nichts kopiert):
- Startseite komplett neu: großes 3D-Gerät oben, eine klare Aussage, „Wand oder Tisch“,
  Oberfläche ausprobieren, was es kann, Details, Zusammenstellen, Zubehör, Ablauf,
  Warteliste, Fragen. Vorher war die Seite über 16.000 px lang mit vielen Spielereien,
  jetzt ist sie kürzer und jede Sektion hat einen Zweck.
- Design-Tokens unten in `public/assets/store.css` (Abschnitt „Designsystem v7“):
  Systemschrift (SF Pro auf Apple-Geräten), Schwarz als Bühne, zwei Textstufen,
  Ayvo-Blau als einziger Akzent. Hell-Modus bleibt.
- 3D-Modell (`public/assets/ayvo3d.js`): Gehäuse wie eloxiertes Aluminium, polierte
  Glaskante, schlanker Standfuß mit ovaler Platte. Cache-Version `ayvo3d-v7`.
- Handy: Sprache, Hell/Dunkel und Klick-Töne stehen unter 480 px im Menü.

**Ayvo-Dev-Richtlinie umgesetzt:**
- Keine Emojis in der Oberfläche, nur Linien-SVG-Icons.
- Kein Inline-CSS: frühere `style="…"` sind Klassen (`.u-…`) in `store.css`.
  Werte, die erst beim Laufen feststehen, stehen in `data-style` und werden in
  `theme.js` über das CSSOM gesetzt. Dadurch geht die CSP ohne `'unsafe-inline'`.
- Kein Inline-Skript (auch nicht im Versandlabel, das nutzt jetzt `team/label.css`).
- Tipp-Flächen mindestens 44 px, Eingabefelder 16 px, `prefers-reduced-motion` beachtet.
- `node scripts/check.js` (oder `npm run check`) prüft Logik mit `assert` und die
  Regeln (Emojis, Inline-CSS/-Skript, CSP, Geheimnisse, `.env.example`).
- Update-Texte als Vorlage in `vorlagen/updates.json` (wird nirgends automatisch gepostet).
- `ayvo-email.js` (eigene EmailJS-Werte) und die gebaute `ayvo-shop.html` sind in
  `.gitignore`. Vorlage: `ayvo-email.example.js`.
- Rechte entscheidet immer der Server (`src/extras.js` → `allowed`). Die Netlify- und
  HTML-Version sind nur Vorschauen ohne echten Server.

**Noch offen (ehrlich):** Die Richtlinie beschreibt ein Haupt-Repo mit Discord-Bot,
`src/shop.js` und ES-Modulen. Dieser Shop ist ein eigenes Projekt (CommonJS, ohne
Abhängigkeiten). Das Einbauen ins Haupt-Repo ist ein eigener Schritt.

## 6.1 Neu in Version 6.1 (16.12. abends)

- **Admin-Seitenleiste neu:** Gruppen (Verkauf, Marketing, Shop-Inhalte, Zahlen, Einstellungen) zum Auf-/Zuklappen, Suchfeld „Seite suchen …“ (Enter öffnet), scrollt, wenn sie lang ist. Am Handy: Menü schließt mit Tipp daneben oder Esc.
- **Kasse:** Menge ändern und Artikel entfernen direkt in „Deine Auswahl“.
- **Events** (Team-Panel → Marketing → Events): Black Week, Eröffnung, Sale, Verkaufsstart oder eigenes Event. Start/Ende, Text, Rabattcode, Link. Shop zeigt Leiste oben + Karte auf der Startseite mit Countdown. Nach dem Ende verschwindet es von selbst. Den Rabatt selbst unter „Rabattcodes“ anlegen.
- **Daten & Sicherung** (Einstellungen): Sicherung als Datei herunterladen, wieder einspielen (nur Inhaber), Daten zurücksetzen (Bestellungen/Einnahmen, Nachrichten, Statistik …) mit Bestätigungswort LÖSCHEN – vorher automatisch eine Sicherung.
- **Wartungsmodus** (Shop-Status): Besucher sehen „Gleich wieder da“, Bestellen ist gesperrt, Impressum/Datenschutz bleiben erreichbar. Du selbst: Shop mit `?vorschau=1` öffnen.
- **Rechtliches** (Einstellungen): Firmendaten einmal eintragen → erscheinen in Impressum/Datenschutz/AGB. Zeigt pro Text, wie viele Platzhalter noch offen sind. Solange etwas offen ist, steht auf der Seite „Vorlage“. **Vorlagen, keine Rechtsberatung – bitte prüfen lassen.**
- **Status-Link für Kunden** in jeder Bestellung (kopieren → per WhatsApp/Mail schicken).
- **Farben Schwarz/Weiß** (Schwarz = wie das echte Gerät, Standard). **Sale:** „Alter Preis“ im Produkt → durchgestrichen + rotes „−X %“. Pflicht: alter Preis = niedrigster Preis der letzten 30 Tage.
- **Teilen-Vorschau** (WhatsApp & Co.): Bild + Text mit voller Adresse.
- **Bugfixes:** Seitenleiste wurde bei vielen Punkten abgeschnitten; „Abbrechen“ beim Verlassen einer ungespeicherten Seite ließ Menü und Adresse falsch stehen; Eingaben-Zähler liefen auf anderen Seiten weiter.

### Eigene Domain (z. B. shop.ayvo-home.eu)
1. Netlify → Domain management → Add a domain → Anweisungen folgen (Netlify zeigt genau, was beim Domain-Anbieter einzutragen ist).
2. Team-Panel → Shop-Status → SEO → **Website-Adresse** = `https://deine-domain.de` → Speichern → Veröffentlichen.
3. Neu bauen (`netlify-bauen.bat`), damit Teilen-Bild, Sitemap und Google-Feed die neue Adresse haben. Mollie findet die Domain von selbst (Netlify gibt sie der Funktion mit).
Nichts im Shop ist fest auf „netlify.app“ eingestellt.

## 6. Neu in Version 6 (16.12.)

**Davids Wünsche**
- **Mollie** (PayPal, Karte, Apple Pay, Klarna, SEPA …) – Team-Panel → Zahlung → Mollie. Zwei Arten:
  - *Automatisch (empfohlen):* genauer Betrag, Status „bezahlt“ kommt von selbst. Braucht den **geheimen API-Key**.
  - *Einfacher Zahlungslink:* ohne Key. Kunde tippt den Betrag auf der Mollie-Seite selbst ein, ihr prüft von Hand.
- **Schneller:** Ladebildschirm kürzer (endet, sobald die Seite steht), 3D-Ansichten starten erst, wenn man hinscrollt, fertige 3D-Bilder werden im Browser gespeichert (2. Besuch fast sofort).
- **Nur Versand** – Abholen gibt es nicht mehr (auch alte Daten werden umgestellt).
- **Rabattcodes** – Team-Panel → Rabattcodes: Prozent oder Betrag, wie oft insgesamt, wie oft pro Kunde (E-Mail), Start/Ende, Mindestbestellwert, an/aus. Kunde löst an der Kasse ein, der Server rechnet nach.
- **Passwort:** Netlify-Version und HTML-Datei: `ayvo-home-eu`. Server-Version: eigenes Passwort beim ersten Start.
- **Hinweis „Alle Bilder sind Demo-Darstellungen“** oben, unter den Produktbildern und unten im Shop (Team-Panel → Shop-Status änderbar).
- **Bestell-Schalter** – Team-Panel → Shop-Status. Steht am Anfang auf **AUS**: niemand kann bestellen, Kunden sehen „Bestellen ist noch nicht freigeschaltet“ + Warteliste.

**Deine Ideen (Ja-Liste)**: Sets mit Rabatt, Warenkorb-Erinnerung, „Passt dazu“ im Warenkorb/an der Kasse, Gutscheinkarten (kaufen + einlösen), Vorbestell-Bonus für die ersten X, Gratis-Versand-Anzeige, Kundenkonto mit Bestellungen + Adressen, Bestellstatus-Seite mit Sendungsverfolgung, Bewertungen nur von Käufern (mit Freigabe), Retoure online anmelden, „Benachrichtige mich“, Umsatz-Seite, Lagerbestand-Warnung, Versandlabel drucken, Mitarbeiter-Rollen (Inhaber, Admin, Support, Redaktion), interne Notizen, Mail-Vorlagen, Aktionsleiste, Besucher-Statistik ohne Cookies, Deutsch/Englisch, Produktvideo (YouTube/Vimeo/MP4, lädt erst beim Klick), „Frag Ayvo“-Chat (feste Antworten, keine KI), Kompatibilitäts-Check, größere Schrift + mehr Kontrast, Rechtstext-Vorlagen, Cookie-Hinweis, Garantie registrieren, Datenschutz-FAQ, Teilen-Bild, Sitemap + Google-Shopping-Feed (`/feed.xml`).

### Mollie auf Netlify (Schritt für Schritt)
Der API-Key ist **geheim** und darf nie in den Website-Code. Darum läuft Mollie über eine kleine
Netlify-Funktion (`netlify/functions/mollie`). Sie lädt `shop-daten.json`, **rechnet den Preis selbst nach**
und legt erst dann die Zahlung an.
1. mollie.com → Entwickler → API-Schlüssel → **Test-Key** (`test_…`) kopieren.
2. Netlify → deine Seite → *Project configuration* → *Environment variables* → **MOLLIE_API_KEY** = Key.
3. **Wichtig:** Funktionen baut Netlify nur, wenn die Seite **über GitHub** kommt (reines Drag & Drop baut sie nicht):
   den entpackten Netlify-Ordner in ein GitHub-Repo hochladen → Netlify *Add new project → Import from GitHub* →
   Repo wählen → Build command leer, Publish directory `.` → Deploy.
4. Team-Panel → Zahlung → Mollie: „Verbindung testen“ → Mollie **an** → Speichern → **Veröffentlichen**.
5. Mit Test-Key eine Bestellung testen. Danach in Netlify den **Live-Key** (`live_…`) eintragen.
Ohne GitHub: Modus „Einfacher Zahlungslink“ (Mollie → Zahlungslinks → wiederverwendbarer Link, „Kunde legt Betrag fest“).

### Netlify: „Veröffentlichen“ (wichtig!)
Netlify hat keinen Server. Was du im Team-Panel änderst (Produkte, Rabattcodes, Bestell-Schalter, Mollie an …),
gilt erst **nur in deinem Browser**. Für alle: Team-Panel → **Veröffentlichen** → `shop-daten.json` herunterladen →
im Netlify-Ordner ersetzen → neu hochladen. Jeder Besucher bekommt die neuen Daten beim nächsten Besuch.

### Ehrlich: was ohne Server nur pro Browser geht (Netlify + HTML-Datei)
- **Bestellungen** liegen im Browser des Kunden. Du erfährst davon per **E-Mail** (EmailJS, Kopie an dich) und in **Mollie**.
- Rabattcode-Limits („wie oft“) und der Vorbestell-Zähler zählen nur im jeweiligen Browser. Ablaufdatum, Mindestwert, an/aus gelten überall.
- Gutscheinkarten brauchen einen Server (der Code muss überall gelten). Darum ist das Produkt „Gutscheinkarte“ in der Netlify-Version und der HTML-Datei **ausgeblendet**. Selbst angelegte Karten (Team-Panel → Gutscheinkarten) gehen nur mit Vorkasse, ihr prüft von Hand.
- Kundenkonto, Bewertungen, Retouren, Garantie, Statistik: nur im jeweiligen Browser.
- **Passwort-Sicherheit:** `ayvo-home-eu` steckt als Hash in `shop-daten.json`. Gegen normale Besucher reicht das, Profis können es knacken. Wer das Team-Panel „knackt“, ändert aber nur **seinen eigenen** Browser, nicht deinen Shop. Echte Sicherheit + gemeinsame Bestellungen: Node-Server (`start.bat`) auf einem kleinen Server.
- In der **Server-Version** (`start.bat`) funktioniert alles davon wirklich für alle (inkl. Mollie mit Webhook, Limits, Gutscheinkarten). `MOLLIE_API_KEY` in `.env` oder im Team-Panel.

---


## 000. Neu (15.12. abends) – Bestellbestätigung + Lieferzeitraum

**Lieferzeitraum mit echten Daten:** Im Team-Panel → Versand & Texte → „Lieferzeit & Bestellbestätigung“
trägst du ein, nach wie vielen Werktagen frühestens/spätestens geliefert wird (z. B. 3 und 7).
Der Kunde sieht dann z. B. „Lieferung ca. Fr, 18.12. – Do, 24.12.“ auf der Produktseite, im Warenkorb, an der Kasse,
auf der Danke-Seite und in der E-Mail. Gezählt wird Mo–Fr (Feiertage nicht). Liegt der Verkaufsstart in der Zukunft,
wird ab dem Starttermin gerechnet.

**Danke-Seite = Bestätigung:** Nummer, Artikel, Summe, Lieferzeitraum. Ohne E-Mail steht dort
„Diese Seite ist deine Bestätigung“ mit Knopf zum Drucken.

### E-Mail mit EmailJS (Standard – direkt aus der Website, ohne Server, ohne Domain)

So richtest du es ein (ca. 10 Minuten):
1. Auf **emailjs.com** kostenlos registrieren.
2. **Email Services → Add New Service → Gmail** (oder dein Anbieter) → mit deinem Konto verbinden → speichern.
   Die **Service ID** (z. B. `service_ab12cd3`) notieren.
3. **Email Templates → Create New Template**:
   - **Subject:** `Bestellbestätigung {{order_number}} – Ayvo`
   - **To Email:** `{{to_email}}`
   - **From Name:** `Ayvo` · **Reply To:** deine E-Mail · **Bcc:** deine E-Mail (dann bekommst du jede Bestellung als Kopie!)
   - **Content:** auf „Edit Content“ → Code-Ansicht → den Inhalt von **`emailjs-vorlage.html`** einfügen.
   - Speichern und die **Template ID** (z. B. `template_xyz789`) notieren.
4. **Account → General:** den **Public Key** kopieren.
5. Im Team-Panel → Versand & Texte → die drei Werte eintragen → **„Test-Mail senden“** → Postfach prüfen → **Speichern**.
6. Empfohlen: In EmailJS unter Account → Security die erlaubten Domains auf deine Website begrenzen (falls angeboten).

**Wichtig bei der Netlify-Version:** Dort gibt es keinen Server, alles Gespeicherte bleibt nur in *deinem* Browser.
Damit **jeder Kunde** die E-Mail bekommt: im Team-Panel auf **„ayvo-email.js herunterladen“** klicken
(oder die Datei `ayvo-email.js` im Netlify-Ordner mit dem Editor öffnen und die drei Werte eintragen),
die Datei im Ordner ersetzen und den Ordner neu auf Netlify hochladen.

Die drei Werte sind laut EmailJS zum Veröffentlichen gedacht. Das Gmail-Passwort steht nirgends im Shop.
Der kostenlose EmailJS-Plan hat ein Monatslimit an E-Mails, das reicht für den Start.
Was in der E-Mail steht, siehst du in `emailjs-vorlage.html` – Platzhalter: `{{to_name}} {{order_number}} {{order_type}} {{intro}}
{{{items_html}}} {{items}} {{shipping}} {{total}} {{delivery}} {{address}} {{gift}} {{bank_info}}`.

### Profi-Option: E-Mail über Resend (Server bzw. Netlify-Funktion)
Nur nötig, wenn du später eine eigene Domain hast. Server-Version: `RESEND_API_KEY`, `MAIL_FROM`, `MAIL_BCC` in `.env`.
Netlify: dieselben Werte unter Site configuration → Environment variables; die Funktion liegt in `netlify/functions/`
und läuft nur, wenn die Seite über GitHub oder die Netlify-CLI veröffentlicht wird. Ohne Domain-Bestätigung bei Resend
gehen E-Mails nur an deine eigene Resend-Adresse.

### Netlify: hochladen (Drag & Drop)
1. ZIP `ayvo-shop-v5-netlify.zip` entpacken (Rechtsklick → Alle extrahieren).
2. Optional: `ayvo-email.js` mit deinen EmailJS-Werten füllen (siehe oben).
3. **app.netlify.com/drop** öffnen und den **entpackten Ordner** ins Fenster ziehen. Fertig, Netlify zeigt dir den Link.
4. Für ein Update: in Netlify deine Seite → **Deploys** → den Ordner wieder ins Feld ziehen.
Team-Panel: `/team`, Passwort `ayvo-home-eu`.

---

## 00. Neu (15.12. spät) – 20 Erlebnis-Ideen, Admin in der HTML-Datei, neues Logo

**Neues Logo überall:** das Zwei-Striche-Zeichen + „Ayvo“ wie auf dem Gerät (Kopf, Fuß, Tab-Symbol, Team-Panel).
Die SVG-Dateien liegen in `public/assets/` (logo.svg für hell, logo-hell.svg für dunkel, favicon.svg).

**Startseite – was neu ist (alles mit echten Shop-Daten, nichts erfunden):**
1. **Live-3D oben** zum Drehen, mit Schaltern **Tisch/Wand**, **Lichtfarbe** (Blau, Warm, RGB) und **Morgen–Nacht-Regler**.
2. Der blaue Schein **folgt der Maus**. Tipp auf den Bildschirm im 3D-Modell schaltet Licht, Musik oder Temperatur.
3. **Live-Uhr**: Das Gerät zeigt die echte Uhrzeit.
4. **„Einmal rundherum“**: Beim Scrollen dreht sich das Gerät, am Ende als **Explosionsansicht** (Glas, Platine, Lautsprecher).
5. **„Hey Ayvo“-Sprach-Demo**: per Mikro (Chrome) oder getippt, z. B. „Licht an“, „Kino“. Steuert nur die Vorschau.
6. **„So könnte dein Tag aussehen“** – deutlich als **Beispielwerte** markiert.
7. **Groß oder Mini?** – Vergleich. Mini steht als „geplant“, Preis „folgt“, bis du im Team-Panel ein Mini-Produkt anlegst.
8. **Raum-Planer**: Räume antippen → Vorschlag, wie viele Displays, mit Knopf „in den Warenkorb“.
9. **Countdown zum Verkaufsstart** + **Warteliste** (landet im Team-Panel unter Nachrichten).
10. **Community**: Kundenstimmen und Discord-Knopf kommen nur aus dem Team-Panel. Leer = „Noch keine Stimmen“.
11. **FAQ als Chat** (antwortet aus deinen FAQ-Texten).
12. **Geschenk-Modus** an der Kasse (Geschenkverpackung + Grußkarte, sieht man in der Bestellung).
13. **Klick-Töne** (Lautsprecher-Knopf oben, abschaltbar) und eine kurze **Start-Animation** beim ersten Besuch.
14. **„Ins Zimmer stellen“**: Kamera an, Gerät per Finger verschieben und Größe ändern. Das ist eine Kamera-Vorschau, **kein echtes AR-Tracking**.
Wer „Bewegung reduzieren“ eingestellt hat, bekommt alles ohne Animation.

**Team-Panel neu:** Einstellungen → „Verkaufsstart“ (Datum + Text für den Countdown) und „Community“ (Discord-Link, Kundenstimmen).

**Admin auch in der HTML-Datei:** `ayvo-shop.html?team` öffnen (oder unten im Shop auf „Team-Zugang“).
Test-Passwort **ayvo-home-eu**. Alles, was du dort änderst, sieht man sofort im Shop – aber nur in diesem Browser.

---

## 0. Neu (15.12. abends) – echtes Gerät in 3D, Ayvo-Blau, eine HTML-Datei

**3D-Bilder nach deinem Produktfoto** (alles weiter live in 3D gerechnet, keine Fotos kopiert):
- Dickes, weich gerundetes Gehäuse mit schwarzer Glasfront und breitem Rand.
- **Blaue Lichtleiste** unten und an der rechten Seite.
- Bildschirm wie auf dem Foto: Uhr 21:37 + Datum, WLAN/Haus oben rechts, leuchtendes Ayvo-Zeichen (zwei Striche + „Ayvo“),
  Karte „Alle Geräte sind verbunden“, unten Smart Home · Musik · 22 °C.
- **Tischständer**: flacher, ausgestellter Fuß mit schrägem Hals. **Wandhalterung**: kompakter Block mit Rastpunkt.
- Szenen bei Nacht mit kühlem Licht und blauem Schein hinter dem Gerät (Bühne, Wand, Wohnzimmer-Sideboard).
- Die Startseite zeigt die dunkelste Ausführung (wie auf dem Foto). Im Konfigurator sieht man weiter die gewählte Farbe.

**Shop-Akzent jetzt Ayvo-Blau** statt Amber (Kontraste hell + dunkel geprüft). Die Farbe für „Vorbestellbar“ bleibt als Status-Farbe.

**Shop als EINE HTML-Datei:** `ayvo-shop.html` – Doppelklick, läuft ohne Server und ohne Internet.
Alles ist drin (Design, Schrift, Logo, 3D, Produkte). Warenkorb und Testbestellungen bleiben nur in diesem Browser.
Unterseiten laufen über `#`, z. B. `ayvo-shop.html#/store`. Team-Panel: `ayvo-shop.html?team` (Passwort ayvo-home-eu).
Neu bauen (nach Änderungen): Doppelklick auf `html-bauen.bat` (Windows) bzw. `html-bauen.command` (Mac) oder `npm run html`.

---

## 0a. Neu in Version 5 (15.12.) – Look „AYVO Graphit“

Stil-Vorlage war **novaireai.de** (moderne App-Landingpage). Übernommen wurde nur der **Aufbau und die Stimmung**,
nichts kopiert: Alle Daten, Texte, Preise, das Logo und die 3D-Bilder sind weiter **AYVO**.

**Look**
- Graphit statt Schwarz (#111214), kein Raster mehr, nur ein weiches Abendlicht oben. Ruhige, deckende Karten statt Glas.
- Haupt-Knopf jetzt **weiß auf dunkel** (im hellen Modus dunkel auf hell). Amber nur noch für kleine Akzente.
- Hell/Dunkel bleibt (Sonne/Mond-Knopf). Kontraste in beiden Modi geprüft (WCAG AA).

**Startseite – neu aufgebaut wie eine App-Seite**
1. **Zentrierte Bühne:** großer Titel, zwei Knöpfe, darunter das Display schwebend im warmen Licht.
   (Lädt das Team im Panel ein eigenes Titelbild hoch, wird das stattdessen gezeigt.)
2. **Zahlenleiste:** Preis ab, Anzahl Szenen, Montage-Optionen, versandkostenfrei ab – alles aus den echten Shop-Daten.
3. **„Aus einem Tipp wird Stimmung.“** Nummerierte Schritte 01–04 links, Live-Vorschau rechts. Klick auf einen Schritt
   schaltet die Szene in der Vorschau – und umgekehrt. Mit Tastatur bedienbar.
4. **Bento-Karten** fürs AYVO System: Wand/Standfuß-Bild groß, dazu Licht, Raumklima, Beschattung, Sicherheit, Szenen mit kleinen Grafiken.
5. Schnell-Konfigurator, **„Wähle dein Setup.“** (Zubehör), Ablauf als **Zeitleiste**, Lifestyle-Bild, FAQ, Schluss-Karte „Dein Zuhause wartet.“

**Behoben:** Lifestyle-Bild konnte durch die Bewegung beim Scrollen verrutschen (jetzt begrenzt, am Handy ganz aus).

**Geprüft:** 13/13 Server-Tests, 52 Klick-Fälle am PC (1440 px) und Handy (390 px) + 320 px und „weniger Bewegung“,
kein seitliches Verrutschen auf 8 Seiten, keine Konsolen-Fehler. Netlify-Test-Version neu gebaut.
Screenshots: Ordner `vorschau/` (00 = vorher).

---

## 0b. Neu in Version 4 (15.12.) – was besser wurde

Basis ist **dein** Shop aus Version 3: dein Code, dein Logo, deine Texte, deine 3D-Bilder.
Als Messlatte diente shop.ayvo-home.eu – von dort wurde **nichts kopiert** (kein Code, kein Text, kein Bild),
nur Ideen übernommen und in deinem Stil neu gebaut.

**Look „AYVO Nacht“ (wie deine Website)**
- Startet im tiefen Schwarz mit feinem Raster im Hintergrund, Headlines fett in Weiß mit Grau-Verlauf,
  Glas-Karten mit dünnen Rahmen, alles als Pill-Buttons. Hell gibt es weiter über den Sonne/Mond-Knopf (wird gemerkt).
- Akzent: Ayvo-Blau (seit 15.12. abends). Kontraste geprüft (WCAG AA).

**Startseite – neu aufgebaut**
- **Faktenleiste** unter dem Titelbild: Vorbestellen, versandkostenfrei ab …, Anfrage/Vorkasse, Wand oder Standfuß.
  Alles kommt aus den Shop-Einstellungen (ändert sich automatisch, wenn du im Team-Panel Versand/Zahlung änderst).
- **Live-Vorschau der AYVO-Oberfläche** („Probier es aus“): echte Uhr, Begrüßung je nach Tageszeit,
  Szenen-Pills (Morgen, Abend, Kino, Alles aus) und 6 Raum-Kacheln mit Glühbirne, Temperatur und Licht-Prozent.
  Antippen schaltet Licht an/aus, mit Tastatur bedienbar. (Nur Beispielwerte, es wird nichts gesteuert.)
- **Schnell-Konfigurator** („Mach es zu deinem“): Farbe + Montage wählen, das 3D-Display ändert sich sofort,
  Preis rechnet live mit, direkt in den Warenkorb. Gleiche Preislogik wie die Produktseite.
- **Ablauf in 3 Schritten** (Zusammenstellen → Anfragen/Bestellen → Wir melden uns).
- FAQ: neue Fragen „Wie bezahle ich?“ und „Was kostet der Versand?“ – Antworten aus den Einstellungen.

**Produktseite**
- Fehler behoben: Die Linie lief bei „Ausführung“ durch die Überschrift.
- Unter dem Kaufen-Knopf: Versand, Lieferung, Zahlung kurz und ehrlich erklärt.
- 3D-Ansicht gibt beim Seitenwechsel den Grafikspeicher frei (vorher sammelten sich WebGL-Kontexte an).

**Store, Warenkorb, Navigation**
- Store: **Sortieren** (Preis auf-/absteigend, Name) und „Filter zurücksetzen“.
- Warenkorb: **Balken bis zum kostenlosen Versand** („Noch 12,00 € bis …“), Anzahl Artikel im Titel.
- Leerer Warenkorb: klare Wege zurück + 3 Produkte als Vorschlag.
- Handy-Menü: ganze Fläche, weich eingeblendet, Esc/Antippen außerhalb schließt, Symbol wird zum X.
- Warenkorb-Zähler hüpft kurz beim Hinzufügen und wird vorgelesen („Warenkorb, 2 Artikel“).
- Aktiver Menüpunkt wird jetzt wirklich markiert (vorher falsches aria-current).
- Scroll-Animationen mit Sicherheitsnetz: Inhalte bleiben nicht mehr unsichtbar, wenn man schnell springt oder druckt.
- Anker-Sprünge landen nicht mehr unter der Navigation.
- Kontakt-Seite: Platzhalter-Kästen lagen übereinander – jetzt sauber untereinander.

**Geprüft:** 13/13 Server-Tests, Klick-Test am PC (1440 px) und Handy (390 px) für Startseite, Live-Vorschau,
Schnell-Konfigurator, Store, Produkt, Warenkorb, Kasse bis zur Bestätigung, Suche, Hell/Dunkel, Menü,
kein seitliches Verrutschen am Handy, keine Fehler in der Konsole. Netlify-Test-Version inkl. Team-Login gebaut und geprüft.
Screenshots: Ordner `vorschau/`.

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
- **Hell/Dunkel:** Sonne/Mond-Knopf oben rechts. Startet im AYVO-Nachtlook, merkt sich die Wahl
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

## 7c. Test-Version auf Netlify (mit Team-Panel)

Netlify (per Drag & Drop) zeigt nur fertige Dateien an, es läuft dort **kein Server**. Darum läuft in der
Test-Version der echte Server-Code aus `src/` direkt im Browser (`assets/demo-server.js`). Gleiche Prüfungen, gleiche Preise.

1. Doppelklick auf `netlify-bauen.bat` (Windows) bzw. `netlify-bauen.command` (Mac).
   Das nimmt **deine** Produkte, Texte und Bilder und baut den Ordner `netlify-demo/`.
2. https://app.netlify.com/drop öffnen (kostenloses Konto) und den Ordner `netlify-demo` ins Fenster ziehen.
3. Fertig – du bekommst einen Link wie `https://irgendwas.netlify.app`.

**Team-Zugang:** Link „Team-Zugang“ unten im Shop (oder `/team`), Passwort **ayvo-home-eu**.
Im Panel geht alles wie im echten Shop: Produkte, Bilder, Startseite, Zahlung, Bestellungen.
„Test-Daten zurücksetzen“ (unten links) holt den Original-Stand zurück.

Wichtig, ehrlich:
- Alles, was du dort änderst, bleibt **nur in deinem Browser** (localStorage/IndexedDB). Andere Besucher sehen den Original-Stand.
  Dauerhaft ändern: im echten Shop (start.bat) ändern und die Test-Version neu bauen.
- Das Passwort ayvo-home-eu ist fest und steht (als Hash) in der Test-Version – also **nur zum Testen**, nicht für echte Daten.
- Bestellungen und Nachrichten werden nicht verschickt, es wird nichts bezahlt.
- Nicht mit in die Test-Version kommen: echte Passwörter, Kundendaten, Bestellungen, Bankdaten, Zahlungs-Schlüssel.
- Für den echten Shop braucht es einen Node-Server (siehe 7b).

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

- Designsystem (Farben, Schrift, Abstände, Radien, Bewegung) als CSS-Variablen in `public/assets/store.css`. Neueste Schicht: „Designsystem v5 – AYVO Nacht“ ganz unten (neue Regeln nur dort).
- Schrift: **Manrope** (SIL Open Font License), lokal in `public/assets/fonts/` – kein Google-Server nötig.
- Logo: `public/assets/logo.svg` (hell) und `logo-hell.svg` (für dunklen Grund).
- Animationen respektieren die Einstellung „Bewegung reduzieren“.
- Hell/Dunkel: startet dunkel (AYVO Nacht), Umschalten in `public/assets/theme.js`. Wer Hell wählt, behält Hell.
- Icons: eigene Linien-Icons im Stil der Navigation (1,7 px Strich), keine fremden Icon-Pakete.

## 11. Ordner

```
server.js            Start
src/                 Server: app.js (API), auth.js, db.js, pricing.js, validate.js, payments.js, seed.js
public/              Shop (index.html, assets/), Team-Panel (team/), 3D-Bibliothek (vendor/)
test/api.test.js     Tests
scripts/             build-netlify.js (Test-Version bauen), netlify/demo-runtime.js
start.bat / .command Start per Doppelklick
netlify-bauen.*      Test-Version für Netlify per Doppelklick
```
