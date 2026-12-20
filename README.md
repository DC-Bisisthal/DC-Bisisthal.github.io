# DC Bisisthal

Website des DC Bisisthal: https://dc-bisisthal.github.io

Veröffentlicht mit GitHub Pages aus dem Branch `main`. GitHub Pages baut die Seite mit Jekyll:
`index.html` ist die Vorlage, der ganze Inhalt (Texte, Abschnitte, Bilder) steht in `_data/seite.yml`.

## Website bearbeiten

Die Seite ist mit Benutzername und Passwort geschützt. Nach der Anmeldung unten rechts auf **«✎ Bearbeiten»** tippen:
Texte direkt antippen und ändern, Bilder ersetzen, Abschnitte einfügen, gestalten, verschieben und löschen,
unter **«📄 Seiten»** Seiten und Unterseiten fürs Menü anlegen, unter **«🎨 Design»** Farben, Schrift und Titelbild wählen.
**«Speichern»** schreibt die Änderungen direkt ins Repository, sie sind sofort für alle sichtbar.

Technisch: `seite.js` baut die Seite aus `_data/seite.json` auf, `bearbeiten.js` ist der Editor. Der GitHub-Token
(Fine-grained, nur dieses Repository, «Contents: Read and write») liegt AES-verschlüsselt in `zugang.json`;
der Schlüssel ergibt sich aus Benutzername und Passwort. Neue Bilder landen in `media/`, Vorschaubilder in `media/klein/`.
