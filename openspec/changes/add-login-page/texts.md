# Texts

Copy them as they are. `{...}` is filled in by the page. The legal parts are a draft that the owner has checked before the release, so they may still change a little.

## Headings and form

| Key | Deutsch | English |
| --- | --- | --- |
| Page title | Cookidoo verbinden | Connect Cookidoo |
| Heading `connect` | Cookidoo mit deiner KI verbinden | Connect Cookidoo to your AI |
| Heading `renew` | Bei Cookidoo neu anmelden | Log in to Cookidoo again |
| Heading `account` | Einstellungen öffnen | Open your settings |
| Intro `connect` | Melde dich mit deinem Cookidoo-Konto an. Danach kann deine KI Rezepte unter „Meine Kreationen“ speichern. | Log in with your Cookidoo account. Your AI can then save recipes under "Created Recipes". |
| Intro `renew` | Deine Anmeldung ist abgelaufen. Melde dich mit demselben Cookidoo-Konto an, dann geht es im Chat weiter. | Your login has ended. Log in with the same Cookidoo account to carry on in your chat. |
| Intro `account` | Melde dich mit Cookidoo an, um deine Einstellungen zu sehen oder deine Daten zu löschen. | Log in with Cookidoo to see your settings or delete your data. |
| Email | E-Mail bei Cookidoo | Cookidoo email |
| Password | Passwort bei Cookidoo | Cookidoo password |
| Show password | Anzeigen | Show |
| Hide password | Verbergen | Hide |
| Country | Land deines Cookidoo-Kontos | Country of your Cookidoo account |
| Button `connect` | Verbinden | Connect |
| Button `renew`, `account` | Anmelden | Log in |
| Button while waiting | Anmeldung läuft … | Logging in … |
| After 8 seconds | Das dauert etwas länger als sonst. Bitte lass die Seite offen. | This is taking longer than usual. Please keep this page open. |
| Target `web` | Danach geht es zurück zu {host}. | You will then return to {host}. |
| Target `local` | Danach geht es zurück zu einer App auf diesem Computer. | You will then return to an app on this computer. |
| Target `account` | Danach öffnen sich deine Einstellungen. | Your settings will then open. |

## Notice above the button (always visible)

**Deutsch:** Inoffiziell, nicht von Vorwerk. Dein Passwort wird einmal zum Anmelden benutzt und nicht gespeichert. Gespeichert wird ein verschlüsselter Schlüssel, mit dem dieser Server auf dein Cookidoo-Konto zugreifen kann, bis du die Verbindung trennst. Deine KI kann damit deine eigenen Rezepte anlegen, ändern und löschen.

**English:** Unofficial, not from Vorwerk. Your password is used once to log in and is not stored. What is stored is an encrypted key that lets this server access your Cookidoo account until you disconnect. Your AI can use it to create, change and delete your own recipes.

## Details (closed at first)

Label: **Was wird gespeichert und wer ist verantwortlich?** / **What is stored and who is responsible?**

**Deutsch**

- **Was:** deine Cookidoo-E-Mail und Kontonummer, das gewählte Land, der Name der verbundenen KI-App, Zeitpunkte und der verschlüsselte Schlüssel. Für etwa einen Tag auch unkenntlich gemachte Werte deiner E-Mail und IP-Adresse, um zu viele Anmeldeversuche zu stoppen.
- **Nicht gespeichert:** dein Passwort und deine Rezepte.
- **Was der Schlüssel kann:** Er gilt für dein ganzes Cookidoo-Konto. Dieser Server benutzt ihn nur für deine eigenen Rezepte.
- **Wo:** in einer Datenbank von Neon in Frankfurt. Der Server läuft bei Vercel, ebenfalls in Frankfurt.
- **Verschlüsselung:** Alle Verbindungen sind verschlüsselt. Den gespeicherten Schlüssel kann nur deine KI-App zusammen mit diesem Server öffnen. Der Betreiber kann ihn nicht aus der Datenbank lesen. Er betreibt aber den Server, der dein Passwort beim Anmelden kurz verarbeitet.
- **Wie lange:** bis du die Verbindung trennst, sonst bis 30 Tage nach Ablauf deiner Anmeldung. Aus den Sicherungen verschwinden gelöschte Daten nach etwa 6 Stunden.
- **Löschen:** Bitte deine KI, die Cookidoo-Einstellungen zu öffnen, oder öffne {account_url}.
- **Haftung:** Das ist ein kostenloses, privates Projekt ohne Gewähr. Soweit das Gesetz es zulässt, übernimmt der Betreiber keine Verantwortung für die gespeicherten Schlüssel und dafür, was eine KI in deinem Konto macht.
- **Betreiber:** {operator_name}, {operator_contact}. Der Code ist öffentlich: {repo_url}

**English**

- **What:** your Cookidoo email and account number, the country you chose, the name of the connected AI app, times and the encrypted key. For about a day also scrambled values of your email and IP address, to stop too many login attempts.
- **Not stored:** your password and your recipes.
- **What the key can do:** it is valid for your whole Cookidoo account. This server only uses it for your own recipes.
- **Where:** in a Neon database in Frankfurt. The server runs on Vercel, also in Frankfurt.
- **Encryption:** all connections are encrypted. Only your AI app and this server together can open the stored key. The operator cannot read it from the database, but does run the server that handles your password for a moment when you log in.
- **How long:** until you disconnect, otherwise until 30 days after your login has ended. Deleted data leaves the backups after about 6 hours.
- **Deleting:** ask your AI to open the Cookidoo settings, or open {account_url}.
- **Liability:** this is a free, private project without warranty. As far as the law allows, the operator takes no responsibility for the stored keys or for what an AI does in your account.
- **Operator:** {operator_name}, {operator_contact}. The code is public: {repo_url}

`{account_url}` is the address of this server followed by `/account`.

## Messages

| `error` | Deutsch | English |
| --- | --- | --- |
| `invalid_input` | Bitte fülle alle Felder aus. | Please fill in all fields. |
| `invalid_credentials` | Cookidoo hat E-Mail oder Passwort nicht angenommen. | Cookidoo did not accept the email or password. |
| `nothing_stored` | Für dieses Konto ist hier nichts gespeichert. | Nothing is stored here for this account. |
| `different_account` | Das ist ein anderes Cookidoo-Konto. Bitte nimm das Konto, mit dem du verbunden warst. | This is a different Cookidoo account. Please use the one you were connected with. |
| `request_expired` | Diese Anmeldung ist nicht mehr gültig. Bitte starte sie in deiner KI-App neu. | This login is no longer valid. Please start again from your AI app. |
| `too_many_attempts` | Zu viele Versuche. Bitte warte {minutes} Min. und versuche es dann noch einmal. | Too many attempts. Please wait {minutes} min and try again. |
| `cookidoo_unavailable` | Cookidoo antwortet gerade nicht. Bitte versuche es in ein paar Minuten noch einmal. | Cookidoo is not answering right now. Please try again in a few minutes. |
| `unavailable` | Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal. | The server is not available right now. Please try again shortly. |
| anything else | Das hat nicht geklappt. Bitte versuche es noch einmal. | That did not work. Please try again. |
| No JavaScript | Diese Seite braucht JavaScript. / This page needs JavaScript. | (both languages together) |
