# Texts

Copy them as they are. `{...}` is filled in by the page. The legal parts are a draft that the owner has checked before the release, so they may still change a little.

## Headings and form (login)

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

## Side panel

| Key | Deutsch | English |
| --- | --- | --- |
| Name | Rezept-Connector | Recipe Connector |
| Language switch | English | Deutsch |
| Step 1 | **Einmal anmelden.** Dein Passwort wird einmal benutzt und nicht gespeichert. | **Log in once.** Your password is used once and not stored. |
| Step 2 | **Nur ein Schlüssel bleibt.** Er wird verschlüsselt gespeichert, bis du die Verbindung trennst. | **Only a key stays.** It is stored encrypted until you disconnect. |
| Step 3 | **Zurück in den Chat.** Deine KI speichert Rezepte unter „Meine Kreationen“. | **Back to your chat.** Your AI saves recipes under "Created Recipes". |
| Bottom | Inoffiziell, nicht von Vorwerk. | Unofficial, not from Vorwerk. |

Step 3 is only shown for `connect` and `renew`.

## Notice above the button (always visible)

**Deutsch:** Inoffiziell, nicht von Vorwerk. Dein Passwort wird einmal zum Anmelden benutzt und nicht gespeichert. Gespeichert wird ein verschlüsselter Schlüssel, mit dem dieser Server auf dein Cookidoo-Konto zugreifen kann, bis du die Verbindung trennst. Deine KI kann damit deine eigenen Rezepte anlegen, ändern und löschen.

**English:** Unofficial, not from Vorwerk. Your password is used once to log in and is not stored. What is stored is an encrypted key that lets this server access your Cookidoo account until you disconnect. Your AI can use it to create, change and delete your own recipes.

## Details (closed at first, on both pages)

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

## Settings page

| Key | Deutsch | English |
| --- | --- | --- |
| Page title, heading | Einstellungen | Settings |
| Log out | Abmelden | Log out |
| Section 1 | Konto | Account |
| Email | E-Mail bei Cookidoo | Cookidoo email |
| Country | Land | Country |
| Country, explanation | Auf dieser Cookidoo-Seite werden deine Rezepte gespeichert. | Your recipes are saved on this Cookidoo site. |
| Saved | Gespeichert | Saved |
| Section 2 | Verbundene Apps | Connected apps |
| App, line below the name | Verbunden am {date}, zuletzt benutzt am {date} | Connected {date}, last used {date} |
| App, never used | Verbunden am {date}, noch nicht benutzt | Connected {date}, not used yet |
| Badge `current` | Diese App | This app |
| Badge `expired` | Anmeldung abgelaufen | Login ended |
| Log in again | Neu anmelden | Log in again |
| Expired, another app | Zum Neuanmelden öffne die Einstellungen aus dieser App. | To log in again, open the settings from that app. |
| Disconnect | Trennen | Disconnect |
| No apps | Es ist keine App verbunden. Verbinde Cookidoo in deiner KI-App neu, um Rezepte zu speichern. | No app is connected. Connect Cookidoo again in your AI app to save recipes. |
| Section 3 | Deine Daten | Your data |
| Delete | Alles löschen | Delete everything |
| Delete, explanation | Löscht deine Daten hier und trennt alle Apps. Deine Rezepte bleiben in Cookidoo. | Deletes your data here and disconnects all apps. Your recipes stay in Cookidoo. |

Dialogs:

| Key | Deutsch | English |
| --- | --- | --- |
| Disconnect, heading | {name} trennen? | Disconnect {name}? |
| Disconnect, text | Diese App kann dann nicht mehr auf dein Cookidoo-Konto zugreifen. Deine Rezepte bleiben in Cookidoo. | This app can then no longer access your Cookidoo account. Your recipes stay in Cookidoo. |
| Delete, heading | Wirklich alles löschen? | Delete everything? |
| Delete, text | Gelöscht werden deine Cookidoo-E-Mail, dein Land und alle verbundenen Apps. Das lässt sich nicht rückgängig machen. Deine Rezepte bleiben in Cookidoo. | This deletes your Cookidoo email, your country and all connected apps. It cannot be undone. Your recipes stay in Cookidoo. |
| Cancel | Abbrechen | Cancel |
| Confirm | Trennen / Alles löschen | Disconnect / Delete everything |

Afterwards:

| Key | Deutsch | English |
| --- | --- | --- |
| Disconnected | {name} ist getrennt. | {name} is disconnected. |
| Deleted, heading | Alles gelöscht | Everything is deleted |
| Deleted, text | Hier ist nichts mehr über dich gespeichert, außer für etwa einen Tag unkenntlich gemachte Werte gegen zu viele Anmeldeversuche und für etwa 6 Stunden Sicherungen. | Nothing about you is stored here any more, except scrambled values against too many login attempts for about a day, and backups for about 6 hours. |
| Added for `cookidoo_key: expires` | Mindestens ein Schlüssel ließ sich bei Cookidoo nicht sofort sperren. Er ist hier gelöscht und läuft dort in spätestens 30 Tagen ab. | At least one key could not be cancelled at Cookidoo right away. It is deleted here and expires there within 30 days. |
| Logged out, heading | Du bist abgemeldet | You are logged out |
| Logged out, text | Deine KI-Apps bleiben verbunden. | Your AI apps stay connected. |
| Visit ended, heading | Bitte melde dich neu an | Please log in again |
| Visit ended, text | Aus Sicherheitsgründen endet der Besuch nach 15 Minuten. | For your security, a visit ends after 15 minutes. |
| Button after both | Anmelden | Log in |
| Try again | Noch einmal versuchen | Try again |

Errors on this page use the texts for `unavailable` and "anything else" below.

## Messages

| `error` | Deutsch | English |
| --- | --- | --- |
| `invalid_input` | Bitte fülle alle Felder aus und prüfe die E-Mail-Adresse. | Please fill in all fields and check the email address. |
| `invalid_credentials` | Cookidoo hat E-Mail oder Passwort nicht angenommen. | Cookidoo did not accept the email or password. |
| `nothing_stored` | Für dieses Konto ist hier nichts gespeichert. | Nothing is stored here for this account. |
| `different_account` | Das ist ein anderes Cookidoo-Konto. Bitte nimm das Konto, mit dem du verbunden warst. | This is a different Cookidoo account. Please use the one you were connected with. |
| `request_expired` | Diese Anmeldung ist nicht mehr gültig. Bitte starte sie in deiner KI-App neu. | This login is no longer valid. Please start again from your AI app. |
| `too_many_attempts` | Zu viele Versuche. Bitte warte {minutes} Min. und versuche es dann noch einmal. | Too many attempts. Please wait {minutes} min and try again. |
| `cookidoo_unavailable` | Cookidoo antwortet gerade nicht. Bitte versuche es in ein paar Minuten noch einmal. | Cookidoo is not answering right now. Please try again in a few minutes. |
| `unavailable` | Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal. | The server is not available right now. Please try again shortly. |
| anything else | Das hat nicht geklappt. Bitte versuche es noch einmal. | That did not work. Please try again. |
| No JavaScript | Diese Seite braucht JavaScript. / This page needs JavaScript. | (both languages together) |
