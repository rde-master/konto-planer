# Buchungen und Import

## Buchen

Mit dem **+** unten rechts erfasst du eine Ausgabe oder Einnahme von jeder Seite aus: Betrag, Konto, Kategorie, optional Empfänger. Ohne Datum gilt heute. In der Buchungsliste öffnet das Plus gleich das vollständige Formular mit Datum und Umbuchung. Unter **Buchungen** findest du alle Buchungen mit Suche und Filtern (Konto, Zeitraum, Betrag, Kategorie, Tag). Die Konten stehen als **Kacheln** über der Liste: Tippe ein Konto an, um nur seine Buchungen zu sehen, tippe weitere dazu, um mehrere Konten zusammen zu sehen, und tippe ein gewähltes noch einmal, um es wieder abzuwählen. **Alle Konten** hebt die Auswahl auf.

In der Liste erkennst du auf einen Blick, was eine Buchung ist: Zahlungen, die zu einem **Dauerposten** gehören, sind blau hinterlegt mit einem Streifen am linken Rand und tragen den Hinweis „Dauerposten“ – mit dessen Namen, wenn die Bank die Zahlung anders nennt. **Umbuchungen** zwischen deinen Konten (auch die Umbuchungen für Sparziele) tragen rechts unten am Logo das Umbuchungs-Symbol (zwei Pfeile nach links und rechts) – auf beiden Seiten, beim Ausgang wie beim Eingang. Der **Punkt links oben** zeigt die Farbe der Kategorie; ohne Punkt hat die Buchung noch keine Kategorie.

Am **Computer** genügt es, mit der Maus kurz auf einer Buchung zu verweilen: Eine Kachel zeigt alles Wichtige – Tag, Konto, Umbuchung, Kategorie, Empfänger, Verwendungszweck, Dauerposten, Herkunft und den Abgleich mit der Bank – und unten, was ein Klick tut (zum Beispiel „Klicken zum Bearbeiten“). Über dem Umbuchungs-Symbol steht, auf welches oder von welchem Konto umgebucht wurde, über dem Punkt der Name der Kategorie. Das gilt in allen Listen mit einzelnen Buchungen, etwa auch unter „Ohne Kategorie“, bei Tags, in den Auswertungen, im Ausgleich und am Dauerposten. Am Handy öffnet ein Tipp die Buchung wie bisher. Ein **gelbes Fragezeichen** hinter dem Betrag und das gelbe Wort „vorläufig“ kennzeichnen Buchungen, die die App am Fälligkeitstag selbst gebucht hat und die die Bank noch nicht bestätigt hat.

**Vorlagen** (Einstellungen › Vorlagen) füllen häufige Buchungen mit einem Tipp aus, z. B. „Bäcker“ mit Konto und Kategorie.

### Die Seite einer Buchung

Die Seite einer Buchung hat drei Reiter: **Buchung** zeigt die Angaben (bei von Hand erfassten Buchungen und bei importierten Buchungen einer Kreditkarte zum Ändern, siehe [Kreditkarte](04-planen-und-sparen.md#umsaetze-der-karte-korrigieren-oder-loeschen)) und unter „Gehört zu“ den Dauerposten oder die Umbuchung, zu der sie gehört. **Einordnen** enthält Aufteilen, Tags, gemeinsame Ausgabe und Logo. Unter **Aktionen** stehen Dauerposten zuordnen, als Umbuchung kennzeichnen, „Immer so einordnen“, Vorlage und Löschen.

## Umbuchung zwischen zwei Konten

Geht Geld von einem eigenen Konto auf ein anderes (Girokonto → Sparbuch, Girokonto → Kreditkarte), ist das eine **Umbuchung**: beim einen Konto ein Ausgang, beim anderen ein Eingang. In den Auswertungen und Budgets zählt sie beim einen Konto als Ausgabe und beim anderen als Einnahme. Legt die App die Gegenbuchung an, bekommt sie die Kategorie der Buchung.

- **Neu erfassen:** Unter Buchungen › **+** im Feld **Umbuchung auf/von** das andere Konto wählen. Eine Ausgabe geht dorthin, eine Einnahme kommt von dort. Vom Sparbuch aufs Girokonto buchst du als Einnahme auf dem Girokonto.
- **Bestehende Buchung:** an der Buchung unter „Verwaltung“ **Als Umbuchung kennzeichnen** und das andere Konto wählen. Steht dort schon eine Buchung über denselben Betrag (bis drei Tage davor oder danach), werden beide verknüpft; sonst legt die App die Gegenbuchung an.
- **Auflösen:** an der Buchung **Umbuchung auflösen**. Eine Gegenbuchung, die die App angelegt hat, kannst du dabei gleich löschen; sie liegt dann 30 Tage im Papierkorb.

Änderst du Betrag oder Datum einer von Hand erfassten Umbuchung, zieht die von der App angelegte Gegenbuchung mit. Regelmäßige Umbuchungen legst du als Dauerposten der Art „Umbuchung“ an; der Import erkennt Umbuchungen selbst, wenn die IBAN des anderen Kontos in der Zeile steht.

## Splitbuchung, Tags und Logos

- **Aufteilen**: Eine Buchung lässt sich auf mehrere Kategorien verteilen (z. B. Supermarkt: Lebensmittel und Drogerie).
- **Tags** fassen Buchungen über Kategorien hinweg zusammen, z. B. „Urlaub 2026“.
- Für viele Firmen zeigt die App automatisch das **Logo**. Fehlt es, sucht die App das Symbol auf der Webseite der Firma (stündlich und nach jedem Import). Unter **Logo ändern** kannst du selbst eine Webseite wie `rewe.de` oder die Adresse eines Bildes eintragen, ein anderes Logo wählen oder bei den Initialen bleiben.

## Umsatzimport (CSV)

Auf der Kontoseite **CSV importieren** wählen und den Export deiner Bank hochladen (Format der Volksbank, Semikolon-getrennt; die Datei muss nicht auf „.csv“ enden). Am iPhone geht das auch per Kurzbefehl, siehe „Widgets, Kurzbefehl, Kalender und API“. Eine hochgeladene, noch nicht übernommene Datei steht auf der Übersicht unter **Import prüfen**. Die Vorschau zeigt für jede Zeile, was passiert:

- **neu**: wird als Buchung übernommen
- **Dauerposten**: gehört zu einer erwarteten Zahlung; die vorläufige Buchung wird ersetzt
- **ersetzt**: ersetzt eine manuelle Buchung mit gleichem Betrag (±3 Tage) – oder eine Buchung, die die App selbst angelegt hat: die Gegenbuchung aus dem Import des anderen Kontos, die Umbuchung für ein Sparziel, die berechnete Kreditkarten-Abrechnung
- **Dublette**: schon importiert („schon vorhanden“) oder von dir nach einem früheren Import gelöscht („von dir gelöscht“), wird übersprungen

Übernommen wird jede Zeile mit Haken. Über der Liste steht, wie viele das sind; **Alle auswählen** bzw. **Keine auswählen** setzt oder entfernt alle Haken auf einmal. Bei einer langen Datei helfen die Knöpfe darüber (**Neu**, **Dauerposten**, **Ersetzt**, **Umbuchung**, **Dublette**, jeweils mit Anzahl): Sie zeigen nur die Zeilen dieser Art – etwa um alle Umbuchungen abzuwählen. „Alle/Keine auswählen“ wirkt dann nur auf die gezeigten Zeilen. Der Filter blendet nur aus: Ausgeblendete Zeilen werden mit ihrem Haken trotzdem übernommen.

Einen Dauerposten erkennt der Import der Reihe nach an Mandat und Gläubiger-ID, an der IBAN, am Namen (mit einer Fälligkeit in den zehn Tagen davor oder danach) und zuletzt an Betrag und Datum (±3 Tage; bei Zahlungen ohne IBAN wie auf der Kreditkarte ±10 Tage, wenn nur ein Dauerposten mit genau diesem Betrag in Frage kommt). Beim Namen zählt nur, was bleibt: Datum, Uhrzeit und Belegnummern, die vor allem Kreditkartenabrechnungen an den Namen hängen („FILMDIENST 24.11.“), werden nicht mitverglichen. Hat ein Empfänger bei gleicher IBAN einen neuen Namen, gilt die Zahlung weiter als sein Dauerposten, wenn eine Fälligkeit in der Nähe liegt. Nur über den Namen erkannt wird eine Zahlung, wenn der Betrag höchstens 30 % vom Plan abweicht – außer bei Dauerposten mit schwankendem Betrag. So wird eine regelmäßige Kartenzahlung nicht doppelt geführt (vorläufig und importiert), sondern ersetzt die vorläufige Buchung.

Erkennt der Import eine Zahlung nicht – etwa weil sie auf der Karte jedes Mal anders heißt –, wählst du in der Vorschau unter **Dauerposten** den richtigen von Hand (oder „keiner“, wenn die App falsch zugeordnet hat). Die Zahlung nimmt dann die nächstgelegene offene Fälligkeit (bis 31 Tage davor oder danach) und ersetzt deren vorläufige Buchung. Die App merkt sich den Namen: Beim nächsten Import erkennt sie den Dauerposten daran. Die gemerkten Namen stehen am Dauerposten unter **Namen im Import** und lassen sich dort entfernen.

### Sparbuch importieren

Auch ein Sparbuch lässt sich importieren, wenn seine IBAN eingetragen ist. Nötig ist das nicht – die App bucht Eingänge vom Girokonto und die Zinsen selbst –, aber so stimmt der Stand auf den Cent mit der Bank überein. Damit nichts doppelt steht, ersetzen die Zeilen der Bank, was die App schon gebucht hat:

- **Umbuchungen:** Die Gegenbuchung aus dem Import des Girokontos, die vorläufige Buchung eines Dauerauftrags aufs Sparbuch und die Umbuchung für ein Sparziel werden durch die Zeile der Bank ersetzt (gleicher Betrag, bis drei Tage davor oder danach). Die Reihenfolge ist egal: Du kannst zuerst das Girokonto oder zuerst das Sparbuch importieren.
- **Zinsen:** Eine Zinsgutschrift der Bank (Buchungstext „Abschluss“ oder „Zinsen“ im Text, ohne Auftraggeber) ersetzt die berechnete Gutschrift der Zinsperiode, in deren Nähe sie gebucht ist (bis 15 Tage vor oder nach dem Periodenende). In der Vorschau steht dann „Zinsen bis …, ersetzt berechnete …“. Der Betrag der Bank bleibt, auch wenn die App später neu rechnet. Passt der Zinsrhythmus des Kontos nicht zur Bank – etwa jährlich eingestellt, aber die Bank zahlt monatlich –, stell ihn vorher auf der Kontoseite um; sonst stehen die Zinsen doppelt da.
- Neue Dauerposten schlägt der Import auf einem Sparbuch nicht vor.

Zu einem Dauerauftrag zwischen zwei eigenen Konten gehört nur die Zahlung in der Nähe seiner Fälligkeit (bis zehn Tage), bevorzugt die mit dem geplanten Betrag. Eine zusätzliche Überweisung aufs Sparbuch bleibt eine eigene Umbuchung.

### Über PayPal bezahlte Dauerposten

PayPal bucht alles unter seinem eigenen Namen, seiner IBAN und einem Mandat ab – egal, bei wem du gekauft hast. Der Händler steht nur im Verwendungszweck („PP.1234.PP . SPOTIFY, Ihr Einkauf bei SPOTIFY“). Die App liest ihn dort heraus und ordnet danach zu.

So erfasst du einen Dauerposten, der über PayPal läuft:

- **Empfänger**: der Händler, wie er im Verwendungszweck steht, zum Beispiel „Spotify“. Steht der Händlername schon in der Bezeichnung, reicht das auch.
- **IBAN, Mandatsreferenz, Gläubiger-ID**: leer lassen. Sie gehören PayPal und würden zu jedem anderen PayPal-Einkauf passen.
- Betrag, Intervall und erste Fälligkeit wie gewohnt.

Am einfachsten geht es aus einer vorhandenen Buchung: Buchung öffnen, **Aktionen › Dauerposten daraus machen** – die App trägt den Händler ein und lässt IBAN und Mandat weg. Nennt PayPal den Händler anders als erwartet, ordne die Buchung einmal von Hand zu; die App merkt sich dann den Händlernamen. Ein einzelner PayPal-Einkauf bleibt eine normale Buchung.

In der Buchungsliste steht bei PayPal-Einkäufen der Händler als Titel, darunter „über PayPal“. Auch die Empfänger-Auswertung zählt sie für den Händler. Kann die App keinen Händler lesen, bleibt PayPal stehen.

## Buchung einem Dauerposten zuordnen

Steht die Zahlung schon auf dem Konto, bevor es den Dauerposten gibt, bucht die App sie nicht noch einmal vorläufig: Eine Buchung ohne Dauerposten mit genau dem geplanten Betrag, bis drei Tage vor oder nach der Fälligkeit (bis zehn Tage, wenn auch Name, IBAN oder Mandat passen), gilt als die Zahlung und gehört dann zum Dauerposten. Passt das einmal nicht, löst du die Zuordnung an der Buchung wieder – die App ordnet sie dann nicht erneut von selbst zu.

Auch nach dem Import geht das: An einer Buchung ohne Dauerposten steht unter „Verwaltung“ **Dauerposten zuordnen**. Die Buchung gehört dann zum gewählten Dauerposten, die nächstgelegene offene Fälligkeit gilt als bezahlt und ihre vorläufige Buchung verschwindet – so steht die Zahlung nicht doppelt da. Das Blatt zeigt die passenden Dauerposten mit Farbe der Kategorie, Rhythmus und aktuellem Betrag; was zur Buchung passt („Name passt“, „gleicher Betrag“), steht oben und ist schon gewählt. Bei vielen Dauerposten hilft die Suche. Mit **Zuordnung lösen** machst du das rückgängig; die Fälligkeit ist dann wieder offen. Gibt es den Dauerposten noch nicht, nimm stattdessen **Dauerposten daraus machen**.

Auch eine **Umbuchung** zwischen deinen Konten – von Hand mit „Umbuchung auf/von“ erfasst oder vom Import an der IBAN eines eigenen Kontos erkannt – zählt als Zahlung einer Umbuchung unter den Dauerposten, wenn diese zwischen denselben beiden Konten läuft. Bei passendem Betrag (bis zu 10 Tage um die Fälligkeit) übernimmt die App beide Seiten von selbst; sonst ordnest du eine der beiden Seiten zu, die andere kommt mit. **Zuordnung lösen** löst ebenfalls beide Seiten. Solange das Paar zu einem Dauerposten gehört, lässt es sich nicht als Umbuchung auflösen – zuerst die Zuordnung lösen. Auf dem **empfangenden** Konto gehört zu einer regelmäßigen Umbuchung nur der Eingang, auf dem zahlenden nur die Abbuchung: Eine Abbuchung auf dem Empfängerkonto zählt nie dazu – auch nicht, wenn der Dauerposten vorher eine Ausgabe dieses Kontos war.

### Vom Dauerposten aus zuordnen

Im Reiter **Buchungen** eines Dauerpostens zeigt jede Buchung das Zeichen des Abgleichs mit der Bank wie in der Buchungsliste: grüner **Haken** = Zeile eines Imports, rotes **Kreuz** = im Zeitraum eines Imports, aber nicht im Auszug (bitte prüfen), gelbes **Fragezeichen** = von der Bank noch nicht gebucht. So siehst du auf einen Blick, welche Zahlungen bestätigt sind und welche fehlen.

Fehlen einem Dauerposten Zahlungen, musst du nicht jede Buchung einzeln öffnen: Am Dauerposten im Reiter **Buchungen** führt **Buchungen suchen und zuordnen** zu allen Buchungen des Kontos, die noch zu keinem Dauerposten gehören.

- Unter **Passt zum Dauerposten** stehen die Buchungen, bei denen der Name passt (bei PayPal der Händler) oder der Betrag einer ist, den der Dauerposten hatte. „Alle auswählen“ hakt sie an.
- Darunter folgen die übrigen Buchungen; die Suche findet nach Empfänger oder Verwendungszweck, auch ältere.
- **Filter und Sortierung**: „Alle“, „Passend“ und „Weitere“ zeigen alle Buchungen, nur die passenden oder nur die übrigen. **Sortieren nach** ordnet nach „Passende zuerst“, „Neueste zuerst“, „Älteste zuerst“ oder „Größter Betrag“. Mit **Gebucht ab** und **Gebucht bis** grenzt du den Zeitraum ein; bei einer Umbuchung tippst du außerdem auf die Kachel eines Kontos (Ausgang oder Eingang) – noch ein Tipp oder **Alle Konten** zeigt wieder beide. Die Leiste oben zeigt, wie viele Buchungen du angehakt hast und ihre Summe. „Filter zurücksetzen“ zeigt wieder alles.
- Fehlt bei einer Umbuchung im Reiter **Buchungen** eine Seite, führt **Buchung suchen** direkt hierher – mit dem richtigen Konto und den Tagen um die andere Seite.
- Anhaken und **Zuordnen**: Jede Buchung gilt als Zahlung der nächstgelegenen Fälligkeit, und die App merkt sich den Namen für den nächsten Import.

## Abweichungen und Abgleich

Weicht ein Betrag vom Dauerposten ab, kannst du den neuen Betrag übernehmen. Regelmäßige Zahlungen ohne Dauerposten schlägt der Import als neue Dauerposten vor. Nach dem Übernehmen vergleicht die App den Kontostand mit dem Saldo laut Bank.

Ein Import lässt sich rückgängig machen, solange er der jüngste auf dem Konto ist.

### Haken, Kreuz und Fragezeichen

Hinter dem Betrag jeder Buchung steht, was die Bank dazu sagt:

- **Grüner Haken**: Die Buchung stammt aus dem Auszug der Bank – sie ist gebucht.
- **Rotes Kreuz** („nicht im Import“): Die Buchung liegt in einem importierten Zeitraum, stand aber nicht im Auszug. Das ist eine vorläufige Buchung, die die Bank nicht gebucht hat, eine von Hand erfasste Buchung oder eine, die die App selbst berechnet hat. Diese Buchungen musst du prüfen – die Buchung selbst nennt die Möglichkeiten: verschieben oder zurücknehmen (vorläufige Buchung), Betrag und Tag korrigieren oder löschen (von Hand erfasst), oder die schon importierte Zahlung dem Dauerposten zuordnen, wenn sie unter anderem Namen oder Betrag kam. Eine berechnete Kartenabrechnung korrigierst oder löschst du (siehe [Kreditkarte](04-planen-und-sparen.md#abrechnung-korrigieren-oder-loeschen)).
- **Fragezeichen**: Die Bank hat die Buchung noch nicht gebucht, soweit die App weiß – vorläufige Buchungen und alles nach dem letzten Auszug. Der nächste Import macht daraus einen Haken oder ein Kreuz.

Der letzte Tag einer Datei zählt erst, wenn sie an einem späteren Tag importiert wurde – am selben Tag kann die Bank noch buchen. Konten, für die nie ein Auszug importiert wurde, zeigen nur bei vorläufigen Buchungen ein Fragezeichen.

Den Filter für die Kreuze findest du in der Buchungsliste unter **Filter › Nur nicht im Import**; die Übersicht nennt je Konto, wie viele Buchungen offen sind.

### Stimmt der Kontostand?

Auf der Kontoseite vergleicht **Abgleich mit der Bank** den Saldo aus dem letzten Auszug mit dem Stand der App am selben Tag. Gibt es eine Differenz, steht die Ursache darunter:

- Sie entspricht genau den Buchungen, die **nicht im Auszug** standen: Kläre diese Buchungen, dann stimmt der Stand.
- Sie entspricht den Buchungen vom Tag des **Startsaldos**: Der Startsaldo ist der Stand am Morgen dieses Tages. Hast du den Stand vom Abend eingetragen, zählen die Buchungen des Tages doppelt – setze „Stand am“ auf den Folgetag.
- Sonst passt der Startsaldo nicht, oder für einen Zeitraum seit dem Startsaldo fehlt der Import.

## Kategorien und Regeln

Kategorien (unter **Einstellungen › Kategorien**, Tags gleich darunter) haben zwei Ebenen (Haupt- und Unterkategorie); die Farbe kommt von der Hauptkategorie. **Regeln** (Kategorien › Regeln) ordnen importierte Buchungen automatisch zu, z. B. „Empfänger enthält REWE → Lebensmittel“. Wählst du bei einer Buchung eine Kategorie, merkt sich die App das für den Empfänger.

Rechts neben jeder Kategorie steht, wie viele Buchungen sie hat; bei einer Hauptkategorie mit Unterkategorien darunter zusätzlich, wie viele es zusammen sind (jede Buchung einmal). Eine aufgeteilte Buchung zählt bei jeder Kategorie ihrer Teile mit. Gezählt werden die Buchungen auf den Konten, die du sehen darfst – der Admin sieht alle.

Schneller geht es an der Buchung selbst: **Immer so einordnen** (unter „Verwaltung“) legt die Regel für dich an. Du kreuzt an, woran die App solche Buchungen erkennt: Empfänger, Verwendungszweck, IBAN, Buchungstext (z. B. „Basislastschrift“) oder Kategorie der Bank (z. B. „Technik“). Kreuzt du mehrere an, müssen alle zutreffen – so trennst du Zahlungen, die beim selben Händler landen. Der Empfänger ist vorausgefüllt – bei Kartenzahlungen ohne Empfänger der Name des Händlers aus dem Verwendungszweck –, und zwar ohne Datum und Nummern, die sich von Buchung zu Buchung ändern. Kürze den Text, wenn noch etwas Wechselndes darin steht (aus „APPLE.COM/BILL IRL CORK“ wird „APPLE.COM/BILL“), und wähle die Kategorie. Danach bekommt jede Buchung, auf die alles zutrifft, diese Kategorie: neue beim Import und beim Erfassen ohne Kategorie, dazu sofort alle vorhandenen ohne Kategorie. Buchungen, die schon eine Kategorie haben, bleiben unverändert. Die Regel steht an erster Stelle unter Kategorien › Regeln und lässt sich dort ändern.

Auch unter Kategorien › Regeln kann eine Regel mehrere Bedingungen haben: **Weitere Bedingung** fügt eine hinzu (höchstens fünf), und die Regel gilt nur, wenn alle zutreffen. Buchungstext und Kategorie der Bank gibt es nur bei importierten Buchungen.

### Buchungen umziehen

Willst du eine Kategorie aufräumen oder zwei zusammenlegen, tippe unter Kategorien auf die Kategorie und dann auf **Buchungen umziehen** (nur Admin). Das Blatt zeigt, wie viel umzieht. Unter **Nach** wählst du eine andere Kategorie oder „Neue Kategorie …“ – dann gibst du Name, Hauptkategorie und Farbe gleich mit an.

Es zieht alles um, was auf die Kategorie zeigt: Buchungen und Teile aufgeteilter Buchungen, Dauerposten, Regeln, die gemerkten Empfänger und Vorlagen. So landen auch künftige Importe gleich in der neuen Kategorie. Budgets ziehen mit, außer die neue Kategorie hat für dasselbe Konto schon eins. Bei einer Hauptkategorie zieht nur um, was direkt auf ihr liegt; die Unterkategorien behalten ihre Buchungen und lassen sich einzeln umziehen.

Mit **danach löschen** verschwindet die alte, nun leere Kategorie im selben Schritt in den Papierkorb (nicht bei Hauptkategorien mit Unterkategorien). Rückgängig machst du ein Umziehen, indem du zurückziehst – solange die Zielkategorie vorher leer war, ist danach alles wie zuvor.

### Buchungen ohne Kategorie

Oben in der Buchungsliste steht **Ohne Kategorie** mit der Anzahl der Buchungen, denen noch eine Kategorie fehlt. Die Seite dahinter zeigt zuerst die Kennzahlen: Anzahl und ältestes Datum, die Summe der Ausgaben ohne Kategorie, wie viele einen Vorschlag haben und welcher Anteil deiner Ausgaben der letzten 90 Tage schon eingeordnet ist. Darunter stehen die Empfänger mit den meisten Buchungen ohne Kategorie. Umbuchungen zwischen deinen Konten und aufgeteilte Buchungen fehlen hier: Eine Umbuchung kannst du einordnen, musst es aber nicht; aufgeteilte Buchungen sind über ihre Teile eingeordnet.

Tippst du auf eine Buchung, öffnet sich ein Blatt mit ihren Angaben und allen Kategorien zum Antippen; das Suchfeld grenzt sie ein. Ein Tipp auf eine Kategorie ordnet die Buchung sofort zu. Ist **Auch die gleichartigen Buchungen** eingeschaltet, bekommen alle anderen Buchungen desselben Empfängers ohne Kategorie sie mit.

**Mehrere auf einmal:** Mit **Auswählen** oben rechts bekommt jede Buchung ein Kästchen. Hake die Buchungen an, die zusammengehören – auch von verschiedenen Empfängern –, oder nimm **Alle auswählen** (höchstens 500 auf einmal). Die Leiste über der Liste zeigt, wie viele es sind und was sie zusammen ausmachen. **Kategorie zuordnen** öffnet die Kategorien; ein Tipp ordnet alle ausgewählten Buchungen ein. Haben alle denselben Vorschlag, steht er oben zum direkten Übernehmen. **Fertig** beendet die Auswahl, ohne etwas zu ändern.

**Vorschläge:** Die App schlägt eine Kategorie vor, wenn sie etwas über die Buchung weiß – in dieser Reihenfolge: eine Kategorie-Regel trifft zu, für den Empfänger ist eine Wahl gemerkt, frühere Buchungen desselben Empfängers haben meist diese Kategorie, oder es gibt eine eigene Kategorie mit dem Namen der Kategorie der Bank. Über der Liste filterst du nach Vorschlag: „Mit Vorschlag“, „Ohne Vorschlag“ oder eine vorgeschlagene Kategorie. Mit einer Kategorie gewählt übernimmt **Vorschlag für alle übernehmen** sie für alle angezeigten Buchungen; bei „Mit Vorschlag“ übernimmt **Alle Vorschläge übernehmen** jeden Vorschlag. Die gewählte Kategorie merkt sich die App für den Empfänger, damit der nächste Import sie selbst setzt.

## Papierkorb

Gelöschte Buchungen, Dauerposten, Kategorien und mehr liegen 30 Tage im **Papierkorb** und lassen sich mit einem Tipp wiederherstellen.

- **Nach Art filtern:** Über der Liste stehen nur die Arten, die gerade im Papierkorb liegen (Buchungen, Dauerposten, Kategorien, Sparziele, Vorlagen, Tags, Regeln), jeweils mit ihrer Anzahl. Ein Tipp zeigt nur diese Einträge.
- **Mehrere auf einmal:** Oben rechts **Auswählen** tippen, die Einträge ankreuzen (oder **Alle auswählen**) und **… wiederherstellen** tippen. Die App holt sie nacheinander zurück, zuletzt Gelöschtes zuerst – so ist z. B. eine Kategorie wieder da, bevor ihre Buchungen zurückkommen. Klappt ein Eintrag nicht (etwa weil es inzwischen einen gleichnamigen gibt oder sein Konto fehlt), nennt die App ihn mit dem Grund; die anderen werden trotzdem wiederhergestellt.
- **Endgültig löschen:** Der Admin kann die ausgewählten Einträge auch endgültig löschen. Sie lassen sich danach nicht mehr zurückholen.
