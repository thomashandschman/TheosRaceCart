# MEGA RACERS

Ein kindgerechtes Arcade-Rennspiel als installierbare PWA — mobile-first fürs iPhone.

**Spielen:** https://thomashandschman.github.io/TheosRaceCart/

Auf dem iPhone in Safari öffnen → Teilen → **Zum Home-Bildschirm**. Danach vom
Home-Bildschirm starten: Vollbild, ohne Safari-Leisten, und es funktioniert auch offline.

---

## Steuerung

Rechts liegen immer **GAS**, **BREMSE** (hält man sie im Stand weiter, fährt man rückwärts),
**SPRUNG**, **ANGRIFF** und **MEGA**.

Wie gelenkt wird, lässt sich im Auswahlbildschirm unter „Wie lenken?" umstellen. Die Wahl
wird gemerkt.

| Modus | So geht's | Wann sinnvoll |
| --- | --- | --- |
| **Tasten** (Standard) | Zwei große Pfeiltasten unten links | Immer. Braucht kein Fingergeschick und keine Erlaubnis. |
| **Neigen** | Handy kippen wie ein Lenkrad | Fühlt sich am meisten nach Autorennen an, lenkt fein dosierbar. |
| **Wischen** | Daumen links aufsetzen und seitlich ziehen | Ebenfalls fein dosierbar, ohne Tasten im Bild. |

Zur **Neigungssteuerung**: iOS verlangt einmalig eine Erlaubnis — dafür erscheint im Spiel der
Knopf „Neigung erlauben". Ein Tipp auf das Feld setzt die **Mitte neu**, falls man die Haltung
ändert (aufrecht sitzen vs. auf dem Sofa liegen). Und falls sie sich auf einem Gerät oder in
einer Halterichtung verkehrt herum anfühlt, gibt es neben den drei Modi den Schalter
**„↔ Lenkung umkehren"**.

Das Fahrgefühl aller drei Varianten ist im Tuning-Panel unter 🕹️ **Steuerung** einstellbar —
etwa wie schnell der Lenkeinschlag bei Tastendruck aufbaut, oder wie viel Neigung vollem
Einschlag entspricht.

---

## Für den Game Director 🎮

Alle wichtigen Werte lassen sich verstellen, **ohne zu programmieren**.

### Im Spiel

Die URL mit `?dev=1` aufrufen, also
`https://thomashandschman.github.io/TheosRaceCart/?dev=1`.
Oben rechts erscheint ein ⚙️-Knopf. Dahinter liegt für jeden Wert ein Regler:

- 🕹️ **Steuerung** — wie schnell der Lenkeinschlag aufbaut, Neigungswinkel für vollen Einschlag
- 🚗 **Auto** — Höchstgeschwindigkeit, Beschleunigung, Bremse, Lenkung, Drift, Sprunghöhe
- ⭐ **Mega-Modus** — Dauer, Tempo, Crashkraft, Flughöhe
- 🛹 **Rampen** — Absprungstärke, Höhe der beweglichen Rampe
- 💥 **Crashs** — Schubskraft, Drall, Schaden
- 🏁 **Rennen** — Anzahl Runden, Gegner, Countdown
- 🤖 **Gegner** — Tempo, Fahrkönnen, Fehlerquote

Jede Reglerbewegung wirkt **sofort im nächsten Bild**. Einstellungen überleben einen Neustart.

- **💾 Speichern** legt eine benannte Einstellung an („Super Schnell", „Papa Modus").
- **📋 Kopieren** legt die Werte in die Zwischenablage.
- **↺ Zurücksetzen** stellt alles auf Standard zurück.

### Weitere URL-Schalter

| Schalter | Wirkung |
| --- | --- |
| `?dev=1` | Tuning-Panel (⚙️ oben rechts). Auch per Vier-Finger-Tipp erreichbar. |
| `?cheat=1` | Start mit Megastern **und** voller Munition — zum Ausprobieren, ohne erst Items zu suchen. |
| `?debug=1` | Overlay mit FPS, Draw-Calls, Tempo und Fahrzeugzustand. |

Mehrere lassen sich kombinieren: `…/?dev=1&cheat=1`.

### Damit alle die neuen Werte bekommen

Die kopierten Werte in `public/tuning.json` einfügen und committen. Diese Datei wird
absichtlich **nicht** in den Offline-Cache gelegt, deshalb erreicht die Änderung jede
installierte App beim nächsten Start — ohne neuen Build.

Beispiel:

```json
{
  "car": { "maxSpeed": 44, "jumpV": 15 },
  "mega": { "duration": 14, "flyMaxAltitude": 40 }
}
```

Nur die Werte eintragen, die anders sein sollen. Die Struktur steht in
`src/config/tuning.ts`.

---

## Entwicklung

```bash
npm install
npm run dev          # Dev-Server, auch über die LAN-IP erreichbar
npm run test         # Physik- und Strecken-Tests (kein Browser nötig)
npm run build        # Typecheck + Produktions-Build
npm run smoke        # Headless-Browsertest gegen den Build
npm run screenshots  # Screenshots aus dem Build
npm run icons        # Icons neu erzeugen
```

### Auf dem iPhone testen

Zwei Wege, für verschiedene Aufgaben:

- **`npm run dev`** über die LAN-IP für alles, was *Gefühl* ist: Fahrwerte, Kamera,
  Knopfgrößen. Speichern, ~200 ms, Handy aktualisiert.
- **GitHub Pages** für alles PWA-Spezifische: Installation, Vollbild, Offline.
  Ein Service Worker registriert sich nur in einem sicheren Kontext, also über
  HTTPS — über einfaches HTTP im WLAN gibt es keinen Offline-Modus.

### Wenn die installierte App auf einem alten Stand hängt

Icon vom Home-Bildschirm löschen → Einstellungen → Safari → Erweitert →
Website-Daten → `github.io` entfernen → Seite neu öffnen und wieder hinzufügen.

---

## Aufbau

```
src/
  config/    tuning.ts — ALLE Zahlen des Spiels an einer Stelle
  core/      Mathe, Spielschleife, Events, Debug-Overlay
  physics/   Fahrphysik und Kollisionen (importiert kein three.js → testbar)
  track/     Strecken-Datenformat, Spline, Geometrie
  vehicles/  Fahrzeugdaten und -entität
  ai/        Computergegner
  abilities/ Element-Attacken
  items/     Item-Boxen und Megasterne
  modes/     Mega-Modus, Zerstörung und Reparatur
  render/    Renderer, Kamera, Auto-Darstellung, Partikel
  ui/        HUD, Menüs, Tuning-Panel
  audio/     prozedurales WebAudio (keine Sounddateien)
  pwa/       Service Worker und iOS-Eigenheiten
```

Zwei Regeln, die eingehalten werden müssen:

1. `src/physics/**` und `src/config/**` importieren **nichts** aus `three` und nichts
   aus `src/render/**`. Die heiße Schleife besteht aus reinen Funktionen über einfache
   Objekte — dadurch ist das Fahrverhalten ohne Browser messbar (siehe `tests/`).
2. Registries werden per Glob gefüllt. **Ein neues Auto ist eine neue Datei in
   `src/vehicles/defs/`. Eine neue Welt ist eine neue Datei in `src/track/tracks/`.**
   Sonst ändert sich nirgends Code.

### Zwei tragende Ideen

**Alles wird in Spline-Koordinaten `(s, u)` platziert, nie in Welt-XYZ.** `s` ist die
Position entlang der Mittellinie (0..1), `u` der seitliche Versatz in Metern. Eine
einzige Projektion liefert daraus Bandenkollision, Rundenzählung, Platzierung,
KI-Ideallinie und Respawn. Die Mittellinie zu ändern verschiebt die ganze Strecke mit.

**Fahrzeuge referenzieren das Tuning als Multiplikatoren, nie als Absolutwerte.**
`fire.ts` sagt `accelMul: 1.12`, nicht `accel: 34`. Dadurch bewegt der globale Regler
alle vier Autos gemeinsam, jedes behält aber seinen Charakter.
