# Erste Schritte

Konto Planer beantwortet eine Frage: **Wie viel Geld muss bis zum nächsten Gehalt auf dem Girokonto bleiben – und wie viel ist frei?** Damit das klappt, braucht die App deine Konten und die regelmäßigen Zahlungen.

## Konten anlegen

Unter **Konten › +** (nur Admin) legst du an:

- **Girokonto**: das Konto für den Alltag; nur hier rechnet die App den Mindestbestand.
- **Sparbuch**: Geld zum Zurücklegen, mit Zinsen und Sparzielen.
- **Kreditkarte**: Umsätze werden einmal im Monat vom gewählten Girokonto ausgeglichen (siehe [Kreditkarte](04-planen-und-sparen.md#kreditkarte)).

Wichtig ist der **Startsaldo mit Datum** („Stand am“): Der Kontostand ist dieser Betrag plus alle Buchungen ab diesem Tag – gemeint ist also der Stand am Morgen dieses Tages (der Endstand des Vortags). Ältere Buchungen werden gespeichert, zählen aber nicht mit. Stimmt der Stand später nicht, hilft **Kontostand korrigieren** auf der Kontoseite. Ist das Konto im Minus (Dispo, offene Umsätze der Kreditkarte), wechselt der Knopf **+/−** neben dem Betrag das Vorzeichen – die Zahlentastatur am Handy hat kein Minuszeichen.

Die IBAN ist optional; der Umsatzimport prüft damit, ob die Datei zum Konto passt.

## Die Seite eines Kontos

Ein Tipp auf ein Konto öffnet seine Seite mit dem Kontostand oben und Reitern darunter:

- **Übersicht**: verfügbar und Mindestbestand bis zum Stichtag, Sparziele (Sparbuch), Abrechnung (Kreditkarte), dazu Buchungen, offene Zahlungen, „Kontostand korrigieren“ und der CSV-Import
- **Zinsen** (nur Sparbuch): Zinssatz, erwartete Gutschrift und Verlauf
- **Verlauf**: die Vorschau für 12 Monate und die Monatsübersicht
- **Bearbeiten**: Kontodaten, Zugriff der Benutzer, archivieren und löschen

## Monatsübersicht eines Kontos

Auf der Kontoseite zeigt **Monatsübersicht** für die letzten zwölf Monate, was vom Konto abgegangen ist: die Summe aller **Abbuchungen** (jede Buchung mit Minusbetrag – Lastschriften, Kartenzahlungen, Überweisungen, auch Umbuchungen auf eigene Konten und die Kreditkartenabrechnung), ihre Anzahl, die Eingänge und den Saldo des Monats. „Umgebucht“ nennt den Teil der Abbuchungen, der auf eigene Konten ging. Ein Tipp auf einen Monat öffnet die Buchungsliste mit genau diesen Abbuchungen. Gezählt wird ab dem Startsaldo-Datum und bis heute; der laufende Monat ist mit „bisher“ gekennzeichnet.

## Dauerposten erfassen

Unter **Dauerposten** trägst du alles ein, was regelmäßig kommt oder geht: Gehalt, Miete, Strom, Versicherungen, Abos, Umbuchungen aufs Sparbuch. Je Posten wählst du Betrag, Intervall und erste Fälligkeit. Fällt die Fälligkeit auf ein Wochenende oder einen Feiertag, rechnet die App mit dem nächsten Bankarbeitstag.

Ist eine Zahlung schon als Buchung da (von Hand erfasst oder importiert), geht es schneller: die Buchung öffnen und **Dauerposten daraus machen** tippen. Bezeichnung, Betrag, Konto, Kategorie und Empfänger sind dann schon ausgefüllt, und die Buchung zählt als erste Zahlung. Das geht auch bei einer **Umbuchung** zwischen deinen Konten – egal ob du den Ausgang oder den Eingang öffnest: Es entsteht ein Dauerposten der Art Umbuchung vom zahlenden auf das empfangende Konto, und beide Seiten zählen als erste Zahlung.

Am Fälligkeitstag bucht die App den Posten **vorläufig**. Kommt später der Umsatzimport, ersetzt die echte Buchung die vorläufige.

Ändert sich ein Betrag, trage ihn mit **Änderung planen** und „gültig ab“ ein – die Vorschau rechnet ab dann damit.

### Übersicht der Dauerposten

Die Seite **Dauerposten** öffnet mit einer Übersicht:

- **Pro Monat**: Einnahmen, Ausgaben und was bleibt – über alle deine Konten, monatlich gerechnet (ein jährlicher Posten zählt ein Zwölftel, ein vierteljährlicher ein Drittel). Der Balken zeigt, welcher Teil der Einnahmen für Ausgaben draufgeht. Umbuchungen zwischen deinen Konten zählen hier nicht mit – außer du schaltest **Umbuchungen mitzählen** ein (siehe [Auswertungen](04-planen-und-sparen.md#umbuchungen-mitzaehlen)); dann zählt eine Umbuchung als Ausgabe beim Konto, von dem sie abgeht, und als Einnahme beim Konto, auf dem sie ankommt. Pausierte, beendete und archivierte Posten zählen nicht.
- **Konten**: je Konto eine Karte mit Einnahmen, Ausgaben und dem, was im Monat bleibt. Mit **Umbuchungen mitzählen** zählt eine Umbuchung auf dem Konto, auf dem sie ankommt, als Einnahme und auf dem, von dem sie abgeht, als Ausgabe („davon Umbuchungen“). Ein Tipp öffnet die Dauerposten dieses Kontos – dort legst du an, öffnest und bearbeitest sie wie gewohnt. **Alle Dauerposten** zeigt die Liste aller Konten.
- **Kreditkarten** haben keine eigene Karte: Ihre Dauerposten stehen als monatlicher Betrag beim Konto, von dem die Abrechnung abgebucht wird, und zählen dort zu den Ausgaben („davon Kreditkarte“). Ein Tipp auf die Zeile der Kreditkarte öffnet ihre Dauerposten. Siehst du das Abbuchungskonto nicht, erscheint die Kreditkarte wie jedes andere Konto.
- **Kategorien**: die Ausgaben bzw. Einnahmen (Umschalter) je Hauptkategorie als Ring und als Liste mit Anteil, Anzahl und den Unterkategorien. Ein Tipp auf eine Kategorie zeigt ihre Dauerposten.
- Darunter **Bald kündbar** und **Geplante Änderungen**.

Das Suchfeld oben sucht in allen Konten. Der Pfeil „Dauerposten“ oben links führt aus einer Liste zurück zur Übersicht.

### Die Liste eines Kontos

Über der Liste eines Kontos (und der Liste aller Konten) steht **Die nächsten 12 Monate**: ein Balkendiagramm mit den Ausgaben und Einnahmen, die in jedem Monat fällig werden – ab dem laufenden Monat, jeder Betrag im Monat seiner Fälligkeit (auf den nächsten Bankarbeitstag verschoben). So siehst du, in welchem Monat Jahresbeiträge und Versicherungen zusammenkommen; darunter steht der teuerste Monat. Umbuchungen zählen als Ausgabe, wo sie abgehen, und als Einnahme, wo sie ankommen – in der Liste aller Konten also beides. Das Diagramm folgt der Suche und den Filtern.

Ein Konto öffnet mit den **Kategorien**: eine **Kachel je Hauptkategorie** – getrennt nach Ausgaben und Einnahmen, mit dem Betrag im Monat (monatlich gerechnet wie in der Übersicht), der Zahl der Posten, dem Anteil und den **Unterkategorien** mit ihren Beträgen („allgemein“ = Dauerposten direkt in der Hauptkategorie). Umbuchungen stehen in der Kachel „Umbuchungen“ mit dem Hinweis „zählt nicht mit“ – ihr Betrag gehört nicht zur Summe. Mit **Umbuchungen mitzählen** steht eine Umbuchung in der Kachel ihrer Kategorie – als Ausgabe, wo sie abgeht, als Einnahme, wo sie ankommt; nur Umbuchungen ohne Kategorie bleiben in der Kachel „Umbuchungen“. Kreditkarten, die von diesem Konto abgebucht werden, haben eine eigene Kachel. Ein Tipp auf eine Kachel öffnet die Liste mit genau diesen Dauerposten, „Zurück“ bringt dich wieder zu den Kacheln. Der Umschalter **Kategorien | Liste** zeigt alle Zeilen des Kontos. „Alle Dauerposten“ und eine gefilterte Liste öffnen gleich mit den Zeilen.

### Umbuchung zwischen eigenen Konten

Geht Geld regelmäßig von einem deiner Konten auf ein anderes (Sparrate, Haushaltsgeld), wähle als Art **Umbuchung** und dazu **Von Konto** und **Auf Konto**. Es bleibt ein einziger Dauerposten; er erscheint bei beiden Konten – mit Minus, wo das Geld abgeht, mit Plus, wo es ankommt. In Übersicht, Auswertungen und Budgets ist eine Umbuchung keine Ausgabe – mit dem Schalter **Umbuchungen mitzählen** zählt sie beim einen Konto als **Ausgabe** und beim anderen als **Einnahme**. Wie eine Ausgabe bekommt die Umbuchung eine **Kategorie** (z. B. „Sparen › Sparplan“); sie gilt für beide Seiten.

Anlegen, ändern, pausieren, archivieren und löschen darf eine Umbuchung, wer eines der beiden Konten **bearbeiten** darf – auch vom Zielkonto aus. Das andere Konto muss dir nicht gehören; du siehst dann nur seinen Namen. Dasselbe gilt für das Verschieben oder Zurücknehmen ihrer vorläufigen Buchungen. Eine einmalige Umbuchung planst du unter **Geplante Zahlungen**.

Im Reiter **Buchungen** einer Umbuchung stehen sich je Zahlung **Ausgang** („Von …“, links) und **Eingang** („Auf …“, rechts) gegenüber, jeweils mit dem Zeichen des Abgleichs mit der Bank. Hat erst ein Konto die Zahlung gebucht – etwa weil nur dort schon ein Import kam oder weil der Dauerposten aus einem Import-Vorschlag entstand und erst später zur Umbuchung wurde –, sucht die App auf dem anderen Konto die passende Buchung (die Gegenbuchung oder eine Zahlung über genau den Betrag, bis sieben Tage daneben – auch aus eingelesenen Auszügen vor dem Startsaldo-Datum) und stellt sie daneben. Gibt es dort keine, bucht sie die Seite vorläufig dazu, damit beide Kontostände stimmen; kommt die Buchung der Bank später, ersetzt sie die vorläufige. Eine Buchung auf einem Konto, das du nicht siehst, steht mit Tag, Betrag und Kontoname da, lässt sich aber nicht öffnen.

Einen vorhandenen Dauerposten wandelst du unter **Bearbeiten** um: Art auf „Umbuchung“ stellen und die beiden Konten wählen – oder umgekehrt aus einer Umbuchung wieder eine Ausgabe oder Einnahme machen. Vorläufige Buchungen ziehen mit um. Buchungen von der Bank bleiben, wie sie sind; berührt der Dauerposten ihr Konto nicht mehr, gehören sie nur nicht mehr zu ihm. Mit einem Darlehen oder einem verknüpften Sparziel lässt sich ein Dauerposten nicht umwandeln.

### Die Seite eines Dauerpostens

Ein Tipp auf einen Dauerposten öffnet seine Seite. Sie ist in Reiter aufgeteilt, damit nicht alles untereinander steht:

- **Übersicht**: die nächsten Fälligkeiten, Pause, Vertrag mit Kündigungsfrist, Rücklage und Sparziele
- **Buchungen**: alles, was zu dem Dauerposten gebucht ist – importiert, von Hand zugeordnet oder vorläufig – mit Anzahl und Summe; ein Tipp öffnet die Buchung
- **Betrag**: der Betragsverlauf mit „Änderung planen“ und, bei Krediten, die Darlehensdaten
- **Bearbeiten**: die Angaben ändern, archivieren oder löschen
- **Mehr**: Dokumente (PDF), Tags, Logo und die Namen, unter denen der Import den Dauerposten erkennt

Der Reiter bleibt beim Sichern stehen; wer von einer Buchung zurückkommt, landet wieder im selben Reiter.

### Dauerposten finden

Ganz oben wählst du das Konto über seine **Kachel** (ein zweiter Tipp oder **Alle Konten** zeigt wieder alle). Darunter steht ein Suchfeld: Es sucht in Name, alternativer Bezeichnung, Empfänger, Kategorie, IBAN und Notiz. Daneben filterst du nach Art (Ausgaben, Einnahmen, Umbuchungen – eine Umbuchung zählt bei „Ausgaben“ auf dem Konto, von dem sie abgeht, und bei „Einnahmen“ auf dem, auf dem sie ankommt), Kategorie und Rhythmus und wählst die Reihenfolge – nächste Fälligkeit, Name, Betrag oder Kategorie. Die Liste bleibt nach Konten gruppiert; die Monatssummen gelten dann für die Auswahl. So siehst du zum Beispiel mit dem Filter „Versicherungen“, was sie dich im Monat kosten.

Läuft ein Dauerposten jährlich, halbjährlich, vierteljährlich oder alle paar Monate, steht in seiner Zeile und oben auf seiner Seite der Monatsanteil – etwa „1/12 = 10,00 € im Monat“ bei 120 € im Jahr. Mit diesem Anteil rechnen alle Monatssummen.

Jede Zeile zeigt den Rhythmus farbig hinterlegt und die Kategorie – mit einem Punkt in ihrer Farbe links oben, wie in der Buchungsliste.

### Alternative Bezeichnung

Banken schreiben den Empfänger oft sperrig („FUNKNETZ GMBH 4711“). Trägst du am Dauerposten eine **Alternative Bezeichnung** ein, zeigen seine Buchungen diese als Titel – zum Beispiel „Handy Lisa“. Die eigentliche Bezeichnung bleibt erhalten; sie steht in der Buchungsliste wie gewohnt in der Zeile darunter.

Auf den Seiten mit Buchungen (Buchungsliste, einzelne Buchung, Jahresliste eines Tags, Ausgleich) schaltest du mit **Alternative Bezeichnungen** zwischen deinem Namen und dem der Bank um. Derselbe Schalter steht auf der Dauerposten-Seite und am Dauerposten selbst: Eingeschaltet heißt der Dauerposten auch dort so; seine eigentliche Bezeichnung steht in der Liste in der Zeile darunter. Die Wahl gilt für dich überall; andere Benutzer entscheiden für sich. Der Schalter erscheint nur, wo es eine alternative Bezeichnung gibt.

Der Name von der Bank geht nicht verloren: Er steht an der Buchung unter „Empfänger/Zahler“, und Import, Logos und Auswertungen arbeiten weiter damit. Die Suche findet beide Namen.

### Kategorie aus den Buchungen

Hat ein Dauerposten keine Kategorie, seine Buchungen aber schon (von Hand, durch eine Regel oder aus dem Import), trägt die App die Kategorie der jüngsten Buchung am Dauerposten ein. Sie gilt dann auch für künftige Buchungen und für die Fixkosten in den Auswertungen. Eine Kategorie, die du selbst am Dauerposten gewählt hast, bleibt immer stehen.

## Gehalt und Stichtag

Markiere dein Gehalt beim Dauerposten als **Gehalt**. Bis zu diesem Tag rechnet die App den Mindestbestand („Stichtag“). Auf der Kontoseite kannst du den Stichtag auch auf das Monatsende oder ein festes Datum stellen.

## Mindestbestand verstehen

Die App geht alle Zahlungen bis zum Stichtag durch – pro Tag erst die Ausgänge, dann die Eingänge – und merkt sich den tiefsten Punkt. **Mindestbestand** ist, was heute auf dem Konto sein muss, damit es bis zum Stichtag nie unter null fällt, plus ein optionaler **Puffer**. **Verfügbar** ist der Rest. Der Dispo zählt nie als verfügbar.

Rutscht das Konto nach Plan ins Minus oder reicht der Dispo nicht, zeigt die Kontoseite eine Warnung mit dem Tag und dem fehlenden Betrag.

## Die Übersicht

Die Startseite zeigt den Haushalt auf einen Blick. Ganz oben steht **Verfügbar** mit jedem Girokonto einzeln, darunter die Summe aller Konten, dann die nächsten Zahlungen, bald kündbare Verträge, Budgets, offene Überweisungen und Hinweise wie neue Abos oder Preiserhöhungen. Ein Sparvorschlag am Gehaltstag steht ganz unten.

Dazu kommen Grafiken: der **Vermögensverlauf** der letzten sechs Monate mit gestrichelter Vorschau auf die nächsten 30 Tage, die **Ausgaben des Monats nach Kategorie** als Ring, **Einnahmen und Ausgaben** der letzten sechs Monate und je Girokonto eine kleine Linie bis zum Stichtag – der rote Punkt markiert den tiefsten Stand. Budgets und Sparziele zeigen ihren Fortschritt als Ring.

## Bedienung am Handy

Das runde **Plus** über der Tab-Leiste öffnet die Schnellerfassung. Auf Seiten mit eigenem Anlegen-Formular (Konten, Buchungen, Dauerposten, Sparziele, Kategorien …) legt es direkt dort an.

**Kategorie** und **Konto** wählst du in einem Blatt von unten: Die Kategorien stehen nach Hauptkategorie gruppiert mit ihrer Farbe, die Konten mit Farbe und Kontoart; bei vielen Einträgen hilft das Suchfeld oben. Ein Tipp wählt und schließt das Blatt, **Abbrechen** lässt alles, wie es war.

Bei langen Formularen bleibt der Knopf **Sichern** beim Scrollen unten am Bildschirm stehen – du musst nicht bis ans Ende scrollen. Nach dem Speichern bestätigt die App kurz in der Mitte des Bildschirms: **Erfolgreich gespeichert**.

Unter **Mehr** (am Desktop in der Seitenleiste) sind die Seiten zum Vorausplanen in der Gruppe **Planen** zusammengefasst: Geplante Zahlungen, Sparziele, Rücklagen, Budgets, Ausgleich und Was wäre wenn. Ein Tipp auf „Planen“ klappt die Gruppe auf oder zu; die App merkt sich das, und auf einer dieser Seiten ist sie am Desktop von selbst offen.
Ist ein Text zu lang für seinen Platz, endet er mit **…**. Tippe ihn an, dann zeigt ein kleines Fenster den ganzen Text; ein Tipp daneben, **Fertig** oder die Escape-Taste schließt es. Steht der Text in einem Verweis oder Knopf, öffnet der Tipp wie gewohnt die Seite dahinter – dort steht er vollständig. Am Computer zeigt der Mauszeiger als Hand, wo das geht.
