# QR-Code Generator

Eine reine Web-App ohne Server und ohne Build-Schritt. Sie läuft vollständig im Browser, deshalb verlassen Texte und Logos nie das Gerät.

## Funktionen

- **Adresse oder Text eingeben**, die Vorschau aktualisiert sich sofort. Webadressen ohne `https://`, E-Mail-Adressen und Telefonnummern werden erkannt und so kodiert, dass Smartphones sie direkt öffnen.
- **Muster:** quadratisch, Punkte, abgerundet, stark abgerundet, elegant und elegant rund.
- **Ecken:** Rahmen und Mitte lassen sich getrennt gestalten.
- **Farben:** Code- und Hintergrundfarbe, Farbverlauf, eigene Farbe für die Ecken, transparenter Hintergrund und Farbvorlagen.
- **Logo oder Bild:** hochladen per Klick, Drag & Drop oder Einfügen aus der Zwischenablage. Größe und Abstand sind einstellbar. Mit Logo wird automatisch die höchste Fehlerkorrektur gewählt.
- **Lesbarkeitstest:** Jeder Code wird nach jeder Änderung im Browser dekodiert. So sieht man sofort, ob er noch scanbar ist.
- **Export** als PNG, SVG oder JPG (bis 4096 px) oder direkt in die Zwischenablage.
- Die Einstellungen werden lokal im Browser gespeichert.

## Auf GitHub Pages veröffentlichen

1. Im Repository auf **Settings → Pages** gehen.
2. Unter *Build and deployment* als Quelle **Deploy from a branch** wählen.
3. Den Branch (z. B. `main`) und den Ordner **/ (root)** auswählen und speichern.

Nach etwa einer Minute ist die Seite unter `https://<benutzername>.github.io/qr-generator/` erreichbar.

## Lokal starten

Irgendeinen statischen Webserver im Projektordner starten, zum Beispiel:

```bash
python3 -m http.server 8000
```

Danach `http://localhost:8000` öffnen.

## Aufbau

```
index.html      Seite
css/style.css   Gestaltung
js/app.js       Logik (Vorschau, Upload, Export, Lesbarkeitstest)
vendor/         Mitgelieferte Bibliotheken
```

## Verwendete Bibliotheken

- [qr-code-styling](https://github.com/kozakdenys/qr-code-styling) 1.9.2 (MIT) erzeugt die QR-Codes.
- [jsQR](https://github.com/cozmo/jsQR) 1.4.0 (Apache-2.0) übernimmt den Lesbarkeitstest.

Beide liegen im Ordner `vendor/`, die Seite braucht also kein CDN.
