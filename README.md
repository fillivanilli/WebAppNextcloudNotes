# FillNotes

Responsive Nextcloud-Web-App für Notizen im Google-Keep-Stil.

## Funktionen

- Listen- und Kachelansicht für Notizen, Kacheln über die volle Fensterbreite
- Eigene `.md`-Notizen im Nextcloud-Notes-Ordner anzeigen, erstellen, bearbeiten und löschen
- Von anderen Nextcloud-Nutzern oder Gruppen freigegebene Notizen einbinden
- Freigabe eigener Notizen an Nextcloud-Benutzer oder Gruppen mit Lese- oder Bearbeitungsrecht
- Konfigurierbarer Notes-Ordner für Quelle und Ablage, auch verschachtelte Pfade wie `Curio/Notizen`
- Dateiname folgt dem Notiztitel, Leerzeichen werden durch Bindestriche ersetzt; Freigaben landen im Unterordner `freigaben` des Notes-Ordners, doppelte Ordnerabschnitte werden bereinigt und fehlende Zielordner werden automatisch angelegt
- Live-Suche zum Filtern der Notizen; das Suchfeld bleibt beim Scrollen sichtbar
- Kontextmenü auf Kacheln und in der Liste per Rechtsklick oder Long-Press mit Teilen und Löschen
- Rich-Text-Editor mit Markdown-Speicherung, iconbasierten Formatierungs- und Aktions-Buttons, Formatreset und interaktiven Checklisten mit Durchstreichung
- Auf Smartphones ein blockbasierter Editor mit Textabsätzen, nativem Return und echten Checkboxen in Checklistenzeilen
- Kompakte Desktop- und Mobil-Header; auf Smartphones überlagert das horizontal scrollbare Formatierungsmenü bei Bedarf die Aktionsbuttons und besitzt einen X-Schließen-Button
- Benutzerauswahl bei Freigaben und dauerhaft gespeicherte Listen-/Kachelansicht
- Automatisches Speichern mit sichtbarem Häkchen und Konfliktdialog bei gleichzeitigen Änderungen

## Anforderungen

- Nextcloud 28 bis 35
- PHP 8.1 oder neuer
- Nextcloud-App `notes` und Dateifreigaben müssen aktiviert sein

## Installation

Die App in das Nextcloud-Apps-Verzeichnis kopieren und `fillnotes` aktivieren. Es sind keine eigenen Datenbanktabellen erforderlich; Notizen bleiben als `.md`-Dateien im Nextcloud-Notes-Ordner.

## Entwicklung

Backend: PHP mit Nextcloud App Framework und Nextcloud Files/Sharing APIs. Frontend: Vanilla JavaScript ohne Build-Schritt oder npm-Abhängigkeiten.

Frontend-Checks:

```bash
node --check js/utils.js
node --check js/editor.js
node --check js/main.js
node tests/utils.test.js
node tests/editor.test.js
```

## Hinweis

Die App verwendet Polling für die Aktualisierung offener Notizen. Bei überlappenden gleichzeitigen Änderungen wird ein Konfliktdialog angezeigt.
