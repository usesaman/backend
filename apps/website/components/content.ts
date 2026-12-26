// Every text of the page, once per language. The keys are the same in both.
import type { SceneName } from './film/player';

type View = { scene: SceneName; name: string };
type Chapter = { scene: SceneName; name: string; title: string; text: string; facts: string[] };

export const content = {
  en: {
    title: 'Saman: boards, service desks and a wiki you host yourself',
    description: 'Work management on your own server: boards, sprints, service desks, operations, assets and a wiki. Open source, MIT.',
    nav: { menu: 'Menu', product: 'Product', install: 'Install', faq: 'Questions', docs: 'Docs', other: 'Deutsch', otherHref: 'de/' },
    hero: { kicker: 'Open source · MIT · self-hosted', h: 'Plan the work. Keep the data.', p: 'Boards, service desks, operations, assets and a wiki in one place, on a server that is yours.', demo: 'Try the demo yourself', code: 'Source on GitHub' },
    showcase: {
      label: 'What the preview shows', pause: 'Pause', play: 'Play',
      views: [
        { scene: 'board', name: 'Board' },
        { scene: 'issue', name: 'Issue' },
        { scene: 'portal', name: 'Customer portal' },
      ] satisfies View[],
    },
    film: {
      title: 'Everything your team works with',
      text: 'This is the app itself. Scroll, and it gets to work.',
      chapters: [
        {
          scene: 'backlog', name: 'Boards',
          title: 'Boards and sprints',
          text: 'Kanban for a steady flow, Scrum when you plan in sprints. Drag an issue from one sprint into another.',
          facts: ['Board, backlog, list, calendar and timeline', 'Workflows decide which columns take a card', 'Your own fields, issue types and columns'],
        },
        {
          scene: 'query', name: 'Filters',
          title: 'Ask your projects anything',
          text: 'A query language searches every project you may see, and suggests fields and values as you type.',
          facts: ['AND, OR, NOT and brackets', 'WAS and CHANGED look into the history', 'Save a search and use it on boards'],
        },
        {
          scene: 'desk', name: 'Service desks',
          title: 'Help people outside the team',
          text: 'Requests arrive through a portal or by e-mail. Your team works on them like any other issue.',
          facts: ['Customers only ever see their own requests', 'Replies and internal notes side by side', 'E-mail answers become comments'],
        },
        {
          scene: 'ops', name: 'Operations',
          title: 'From alert to review',
          text: 'Your monitoring raises an alert, the right person hears of it, and the incident keeps everyone informed.',
          facts: ['Speaks the Opsgenie Alert API: Alertmanager and Grafana work as they are', 'On-call rotations, overrides and escalation', 'Incidents end with a review in the wiki'],
        },
        {
          scene: 'wiki', name: 'Wiki',
          title: 'Write it down together',
          text: 'Runbooks, decisions and meeting notes in spaces and page trees, written by several people at once.',
          facts: ['See who is on a page right now', 'Every change is kept as a version', 'Limit a page to the people who should see it'],
        },
        {
          scene: 'assets', name: 'Assets',
          title: 'Know what you run',
          text: 'Servers, services, licences and contracts with their relations, so an incident can name what it hit.',
          facts: ['Your own object types and attributes', 'References between objects', 'Put objects into issue fields'],
        },
      ] satisfies Chapter[],
    },
    more: {
      title: 'Also in the box',
      items: [
        ['Automations', 'When something happens, move, assign, comment, create an issue, call a web address or send an e-mail.'],
        ['Notifications', 'In the app, by e-mail and in Slack. You choose which channels you use.'],
        ['AI that stays home', 'An assistant for a model on your own hardware, off until you connect one. Nothing leaves your server.'],
        ['MCP and REST API', 'AI agents work with your issues over MCP. Everything the app does is a documented REST call.'],
        ['Apps', 'Signed apps from repositories you trust, each limited to the permissions you approve.'],
        ['Roles and access', 'Viewer, member, admin and owner. Private projects, and guests who see only what you add them to.'],
      ],
    },
    facts: {
      title: 'What you need to run it',
      rows: [
        ['Server', 'Linux on amd64 or arm64, 2 GB of RAM and a few GB of disk'],
        ['With Docker', 'Docker Engine 24 or newer: web app, API and PostgreSQL in three containers'],
        ['Without Docker', 'Debian, Ubuntu, Fedora, RHEL, Rocky, Alma, NixOS, macOS or Windows'],
        ['Several replicas', 'A Helm chart for Kubernetes'],
        ['Backups', 'Daily to a folder, S3 or Azure, encrypted with AES-256 if you set a key'],
        ['Upgrades', 'Change the version and start again; the database updates itself'],
      ],
    },
    ownTitle: 'It stays yours',
    own: [
      ['Your server, your rules', 'Two containers and PostgreSQL. Backups are built in. No account with us, and it sends us no usage data.'],
      ['Sign-in done properly', 'Passkeys, authenticator codes, single sign-on with OIDC and SAML, revocable sessions, no default secrets.'],
      ['Privacy built in', 'Retention periods, a data export for every person and account deletion. You decide where the data lives.'],
    ],
    installTitle: 'Running in a few minutes',
    installText: 'Download the Compose file, fill in your secrets, start. No Docker? There is a native installer for Linux, macOS and Windows.',
    copy: 'Copy', copied: 'Copied', installMore: 'Installation guide',
    moveTitle: 'Coming from "work"?', moveText: 'Saman is the new name. One script takes an existing installation over and keeps your data.', moveLink: 'How to move',
    faqTitle: 'Questions',
    faq: [
      ['What does it cost?', 'Nothing. Saman is MIT licensed. You pay for the server you run it on.'],
      ['Is there a hosted version?', 'No. You run it yourself.'],
      ['Where is my data?', 'In your PostgreSQL database and in a folder or bucket you choose for files and backups.'],
      ['Does it have AI?', 'An assistant that is off until you connect a model, which can run on your own hardware.'],
      ['Which languages?', 'English and German, in light and dark.'],
      ['Do you handle the GDPR for me?', 'You run it, so you are the controller of the data. Saman has retention periods, a data export per person and account deletion to help you.'],
      ['Can my monitoring send alerts?', 'Yes. It speaks the Opsgenie Alert API, so Prometheus Alertmanager, Grafana and other tools with that integration work.'],
    ],
    guides: {
      title: 'Documentation',
      text: 'Pick the part that is yours.',
      items: [
        ['Use Saman', 'Boards, issues, queries, wiki and service desks.', 'getting-started'],
        ['Run Saman', 'Install, configure, back up and upgrade.', 'install'],
        ['Build on Saman', 'REST API, AI assistants and your own apps.', 'api'],
      ],
    },
    theme: 'Switch between light and dark',
    footer: { tagline: 'Work management you host yourself.', docs: 'Documentation', apps: 'Build apps', license: 'License', security: 'Security' },
  },
  de: {
    title: 'Saman: Boards, Service-Desks und Wiki zum Selbsthosten',
    description: 'Arbeit planen auf dem eigenen Server: Boards, Sprints, Service-Desks, Betrieb, Assets und Wiki. Open Source, MIT.',
    nav: { menu: 'Menü', product: 'Produkt', install: 'Installation', faq: 'Fragen', docs: 'Doku', other: 'English', otherHref: '../' },
    hero: { kicker: 'Open Source · MIT · selbst gehostet', h: 'Arbeit planen. Daten behalten.', p: 'Boards, Service-Desks, Betrieb, Assets und Wiki an einem Ort, auf einem Server, der dir gehört.', demo: 'Demo selbst testen', code: 'Quellcode auf GitHub' },
    showcase: {
      label: 'Was die Vorschau zeigt', pause: 'Anhalten', play: 'Abspielen',
      views: [
        { scene: 'board', name: 'Board' },
        { scene: 'issue', name: 'Vorgang' },
        { scene: 'portal', name: 'Kundenportal' },
      ] satisfies View[],
    },
    film: {
      title: 'Alles, womit dein Team arbeitet',
      text: 'Das ist die App selbst. Scroll, und sie legt los.',
      chapters: [
        {
          scene: 'backlog', name: 'Boards',
          title: 'Boards und Sprints',
          text: 'Kanban für den stetigen Fluss, Scrum, wenn du in Sprints planst. Zieh Vorgänge von einem Sprint in den anderen.',
          facts: ['Board, Backlog, Liste, Kalender und Zeitleiste', 'Abläufe legen fest, welche Spalte eine Karte annimmt', 'Eigene Felder, Vorgangstypen und Spalten'],
        },
        {
          scene: 'query', name: 'Filter',
          title: 'Frag deine Projekte alles',
          text: 'Eine Abfragesprache durchsucht alle Projekte, die du sehen darfst, und schlägt beim Tippen Felder und Werte vor.',
          facts: ['AND, OR, NOT und Klammern', 'WAS und CHANGED schauen in den Verlauf', 'Suche speichern und auf Boards nutzen'],
        },
        {
          scene: 'desk', name: 'Service-Desks',
          title: 'Hilfe für Leute außerhalb des Teams',
          text: 'Anfragen kommen über ein Portal oder per E-Mail. Dein Team bearbeitet sie wie jeden anderen Vorgang.',
          facts: ['Kunden sehen immer nur ihre eigenen Anfragen', 'Antworten und interne Notizen nebeneinander', 'Antwort-Mails werden zu Kommentaren'],
        },
        {
          scene: 'ops', name: 'Betrieb',
          title: 'Vom Alarm zur Nachbetrachtung',
          text: 'Dein Monitoring löst einen Alarm aus, die richtige Person erfährt davon, und die Störung hält alle auf dem Laufenden.',
          facts: ['Spricht die Opsgenie Alert API: Alertmanager und Grafana laufen direkt', 'Rufbereitschaft, Vertretung und Eskalation', 'Störungen enden mit einem Bericht im Wiki'],
        },
        {
          scene: 'wiki', name: 'Wiki',
          title: 'Gemeinsam aufschreiben',
          text: 'Runbooks, Entscheidungen und Protokolle in Bereichen und Seitenbäumen, gleichzeitig von mehreren geschrieben.',
          facts: ['Du siehst, wer gerade auf der Seite ist', 'Jede Änderung bleibt als Version erhalten', 'Seiten auf bestimmte Personen begrenzen'],
        },
        {
          scene: 'assets', name: 'Assets',
          title: 'Wissen, was läuft',
          text: 'Server, Dienste, Lizenzen und Verträge mit ihren Beziehungen, damit eine Störung benennen kann, was sie trifft.',
          facts: ['Eigene Objekttypen und Attribute', 'Verweise zwischen Objekten', 'Objekte in Vorgangsfelder eintragen'],
        },
      ] satisfies Chapter[],
    },
    more: {
      title: 'Außerdem dabei',
      items: [
        ['Automationen', 'Wenn etwas passiert: verschieben, zuweisen, kommentieren, Vorgang anlegen, Adresse aufrufen oder E-Mail senden.'],
        ['Benachrichtigungen', 'In der App, per E-Mail und in Slack. Du wählst die Kanäle.'],
        ['KI, die zu Hause bleibt', 'Ein Assistent für ein Modell auf deiner Hardware, aus, bis du eines anschließt. Nichts verlässt den Server.'],
        ['MCP und REST-API', 'KI-Agenten arbeiten über MCP mit deinen Vorgängen. Alles, was die App tut, ist ein dokumentierter REST-Aufruf.'],
        ['Apps', 'Signierte Apps aus Quellen, denen du vertraust, jede auf die freigegebenen Rechte begrenzt.'],
        ['Rollen und Zugriff', 'Viewer, Member, Admin und Owner. Private Projekte und Gäste, die nur sehen, wozu du sie einlädst.'],
      ],
    },
    facts: {
      title: 'Was du zum Betrieb brauchst',
      rows: [
        ['Server', 'Linux auf amd64 oder arm64, 2 GB RAM und ein paar GB Speicher'],
        ['Mit Docker', 'Docker Engine 24 oder neuer: Web-App, API und PostgreSQL in drei Containern'],
        ['Ohne Docker', 'Debian, Ubuntu, Fedora, RHEL, Rocky, Alma, NixOS, macOS oder Windows'],
        ['Mehrere Instanzen', 'Ein Helm-Chart für Kubernetes'],
        ['Backups', 'Täglich in einen Ordner, zu S3 oder Azure, mit Schlüssel AES-256-verschlüsselt'],
        ['Updates', 'Version ändern und neu starten, die Datenbank aktualisiert sich selbst'],
      ],
    },
    ownTitle: 'Es bleibt deins',
    own: [
      ['Dein Server, deine Regeln', 'Zwei Container und PostgreSQL. Backups sind eingebaut. Kein Konto bei uns, und es sendet uns keine Nutzungsdaten.'],
      ['Anmeldung richtig gemacht', 'Passkeys, Authenticator-Codes, Single Sign-on mit OIDC und SAML, widerrufbare Sitzungen, keine Standard-Geheimnisse.'],
      ['Datenschutz eingebaut', 'Löschfristen, Datenexport für jede Person und Kontolöschung. Du bestimmst, wo die Daten liegen.'],
    ],
    installTitle: 'In wenigen Minuten lauffähig',
    installText: 'Compose-Datei laden, Geheimnisse eintragen, starten. Kein Docker? Es gibt einen Installer für Linux, macOS und Windows.',
    copy: 'Kopieren', copied: 'Kopiert', installMore: 'Installationsanleitung',
    moveTitle: 'Du kommst von „work“?', moveText: 'Saman ist der neue Name. Ein Skript übernimmt eine bestehende Installation und behält deine Daten.', moveLink: 'So ziehst du um',
    faqTitle: 'Fragen',
    faq: [
      ['Was kostet das?', 'Nichts. Saman steht unter der MIT-Lizenz. Du zahlst nur den Server, auf dem es läuft.'],
      ['Gibt es eine gehostete Version?', 'Nein. Du betreibst es selbst.'],
      ['Wo liegen meine Daten?', 'In deiner PostgreSQL-Datenbank und in einem Ordner oder Bucket, den du für Dateien und Backups wählst.'],
      ['Gibt es KI?', 'Einen Assistenten, der aus ist, bis du ein Modell anschließt. Das kann auf deiner eigenen Hardware laufen.'],
      ['Welche Sprachen?', 'Deutsch und Englisch, hell und dunkel.'],
      ['Und die DSGVO?', 'Du betreibst es, also bist du für die Daten verantwortlich. Saman hilft mit Löschfristen, Datenexport pro Person und Kontolöschung.'],
      ['Kann mein Monitoring Alarme senden?', 'Ja. Saman spricht die Opsgenie Alert API, damit laufen Prometheus Alertmanager, Grafana und andere Werkzeuge mit dieser Anbindung.'],
    ],
    guides: {
      title: 'Dokumentation',
      text: 'Wähle deinen Teil. Die Doku ist auf Englisch.',
      items: [
        ['Saman nutzen', 'Boards, Vorgänge, Abfragen, Wiki und Service-Desks.', 'getting-started'],
        ['Saman betreiben', 'Installieren, einrichten, sichern und aktualisieren.', 'install'],
        ['Auf Saman aufbauen', 'REST-API, KI-Assistenten und eigene Apps.', 'api'],
      ],
    },
    theme: 'Zwischen hell und dunkel wechseln',
    footer: { tagline: 'Arbeit planen, selbst gehostet.', docs: 'Dokumentation', apps: 'Apps bauen', license: 'Lizenz', security: 'Sicherheit' },
  },
};

export type Lang = keyof typeof content;
