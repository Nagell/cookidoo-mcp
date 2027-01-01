## MODIFIED Requirements

### Requirement: Label language table
The server SHALL format mode labels and recognise setting-label words from a table selected by the locale of the caller's linked Cookidoo account (`de-*` → German, `en-*` → English); other locales SHALL fall back to German and log a warning.

#### Scenario: English mode label
- **WHEN** the locale is `en-GB` and a part is `{mode: {name: "steaming", time_s: 720, speed: "3", accessory: "varoma"}}`
- **THEN** the label is exactly what the web editor writes for that mode in English (captured from the editor's English UI)
