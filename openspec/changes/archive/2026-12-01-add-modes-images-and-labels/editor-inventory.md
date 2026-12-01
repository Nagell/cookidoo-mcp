# Cookidoo editor inventory (captured 2026-11-29, recovered 2026-11-30)

Source: the sub-agent "Crawl Cookidoo editor inventory" (session f20edc17, agent a4258a11), which hit the usage limit before reporting. Everything below is read from its raw tool results in `editor-inventory-raw.md` (timestamps in UTC refer to that file). Test recipe "COOKIDOO Capture" (01M8MB4S19KVM19CN44Y6EMQYH).

Legend: **saved** = saved in the editor and the PATCH body was read (status 200). **UI** = option list or input behaviour seen in the editor, not saved. **open** = not determined.

## Label characters

Each mode label starts with the mode name, a space and a private-use icon character; several annotations in one step are separated by a no-break space (U+00A0) (saved, 23:34:53).

| Symbol | Code point |
| --- | --- |
| dough | U+E001 |
| speed soft | U+E002 |
| reverse | U+E003 |
| steaming | U+E008 |
| turbo | U+E00B |
| rice cooker | U+E00D |
| warm up | U+E019 |
| blend | U+E01E |
| browning | U+E026 |

## Modes on TM7

| Mode (`name`) | German label (saved) | English label (saved, en-GB) | Options offered (UI) | Time limits (UI) |
| --- | --- | --- | --- | --- |
| `dough` | `Teig kneten /1 Min. 30 Sek.` | `Dough /2 min` | time only | max 20 min; above some minutes only 30 s steps (19:59 → 19:30); seconds down to 1 s |
| `turbo` | `Turbo /0.5 Sek.` | `Turbo /1 sec` | time 0.5 / 1 / 2 s; pulses 1–9 x | fixed list |
| `browning` | `Anbraten ` (no time in label) | `Browning ` | temperature 140–160 in 5° steps; power Gentle / Intense | max 30 min; 1:15 → 1:10, 5:20 → 5:00 |
| `steaming` | `Dampfgaren /75 Min.` | `Steaming /20 min` | speed soft, 0.5–5; direction Normal / Linkslauf; accessory im Varoma / im Gareinsatz / in beidem | max 99 min; 0:01 and 0:59 accepted |
| `blend` | `Pürieren /30 Sek.` | `Blend /30 sec` | speed 6–8 in 0.5 steps | max 5 min; min 10 s (0:01 → 0:10, 0:09 → 0:10) |
| `warm_up` | `Erwärmen /70°C` | `Warm Up /70°C` | temperature 37–90 (95+ hidden); speed soft / 1 / 2 | no time field |
| `rice_cooker` | `Reis kochen ` | `Rice Cooker ` | none | none |

Mode order in the dropdown (UI): Teig kneten, Anbraten, Turbo, Dampfgaren, Pürieren, Erwärmen, Reis kochen. No modes beyond these seven were offered.

## Manual settings (TTS)

- **TM7** (UI, confirmed by the owner's screenshot 20:25:09): temperatures AUS ("Temperatur AUS"), 37, 40–120 in 5° steps, 98. **No 140–160 and no Varoma in manual settings on TM7** (those come only through the browning and steaming modes). Speeds soft, 0.5–10 in 0.5 steps; direction Normal / Linkslauf. With any temperature set (37° included), speeds 6.5–10 are greyed out.
- **Time grid** (UI, 22:59–23:03): max 99 min (999 → 99). Below 1 min: 1 s steps (0:59 kept, 0:75 → 0:59). From 1 min: 10 s steps (1:05 → 1:00, 4:55 → 4:50). From 5 min: 30 s steps (5:20 → 5:00, 5:40 → 5:30). From 20 min: whole minutes (20:30 → 20:00).
- **English** (saved, en-GB): `1 min 30 sec/100°C//speed ` for 90 s, 100 °C, reverse, soft. Units `min` / `sec`; `Stufe` → `speed`; Linkslauf → `Reverse`; accessories `in Varoma`, `in simmering basket`, `in both`.

## TM6 and TM5

Saving devices sends `{"tools":["TM6"]}` / `{"tools":["TM5"]}` / `{"tools":["TM7"]}` (saved).

- **Modes** (UI): on TM6 and TM5 the editor offers dough, turbo, blend, warm up and rice cooker; **browning and steaming are hidden**. Dough, turbo, blend and warm-up options and limits match TM7 (dough max 20 min, blend max 5 min).
- **Manual** (UI): temperatures up to 120 and Varoma; **140–160 hidden**; speeds and reverse as on TM7; max 99 min.
- **Varoma under TTS** (saved): switching the recipe to TM6 turned the existing `steaming` modes into `TTS` with `temperature: {"value":"varoma","unit":"C"}` (23:19:12); on TM5 the same without `unit` (23:25:35). Switching back to TM7 restored the `MODE/steaming` annotations (23:27:13). So `{"value":"varoma"}` is the Varoma encoding for manual settings, written by the editor itself.
- On TM6 the saved `turbo` annotation lost its `pulseCount` (`{"time":1}`), saved.

## Portions, times, fields

- **Yield** (saved): `{"value":2.75,"unitText":"cup"}`, so decimals are accepted. Min/max of the portion count: open (typed 10000 and 0; results only in screenshots).
- **Prep / total time** (saved): seconds; `{"totalTime":1800,"prepTime":4500}` was accepted, so the editor does **not** enforce prep ≤ total. An empty dialog sends `0` for both.
- **Field lengths** (UI): ingredient line max 500 characters, step text max 5000.
- **Same chip twice in one step**: open (the agent inserted "200 g Mehl" a second time; the outcome was not captured in text).

## Check against the owner's screenshots (2026-11-29 20:19–20:25, `C:\Users\dawid\Pictures\Screenshots`)

- Matches: time dialog "Weitere Informationen" with tabs Zubereitungszeit / Gesamtzeit / Portionsgröße and fields Stunden + Minuten; portion units Flaschen, Tassen, Gläser, Gramm, Becher, Liter, Unzen, Portionen, Stücke, Scheiben; ingredient menu Reihenfolge ändern / Zutat löschen; turbo 0.5 / 1 / 2 Sek. and 1–9 x; steaming speed soft–5, Linkslauf / Normal, im Varoma / im Gareinsatz / in beidem; browning 140–160°.
- New: browning power labels are **Leicht** (`Gentle`) and **Intensiv** (`Intense`). Popup title "Einstellung bearbeiten", tabs Manuell / Modi. The speed dropdown header shows `Stufe 3.0` (one decimal).
- Correction: TM7 manual settings offer no 140–160 and no Varoma (screenshot 20:25:09); fixed above.
- Nothing in the screenshots is missing from this inventory.

### German and English for everything on the screenshots (read from the editor HTML, 2026-11-30)

| Item (value sent) | de-DE | en-GB |
| --- | --- | --- |
| browning power `Gentle` / `Intense` | Leicht / Intensiv | Gentle / Intense |
| temperature `OFF` | Temperatur AUS | Temperature OFF |
| units `bottle`, `cup`, `glass`, `gram`, `jar`, `litre`, `ounce`, `portion`, `piece`, `slice` | Flaschen, Tassen, Gläser, Gramm, Becher, Liter, Unzen, Portionen, Stücke, Scheiben | bottles, cups, glasses, grams, jars, litres, ounces, portions, pieces, slices |
| time dialog tabs (`prepTime`, `totalTime`, serving size) | Zubereitungszeit, Gesamtzeit, Portionsgröße | Prep. time, Total time, Serving size |
| time fields | Stunden, Minuten | hours, minutes |
| step placeholder | Rezeptschritt eingeben | Describe step |
| modes, accessories, units, speed, direction | see "Where the editor's texts come from" | same |

## Open

- Portion count limits; duplicate chips in one step.
- English labels were saved on cookidoo.co.uk / en-GB; the region was **not** confirmed as switched back to Deutschland / Deutsch, and devices were set back to TM7 at 23:26.

## Where the editor's texts come from (checked 2026-11-30 in the logged-in browser)

- **No framework translation files.** The editor is Vorwerk's own web-component library ("patternlib": custom elements `cr-*` / `core-*` from `https://patternlib-all.prod.external.eu-tm-prod.vorwerk-digital.com/pl-customer-recipes-1.174.15-….js` and `pl-core-29.22.0-….js`). No React/Angular/Vue/Lit globals, no i18n JSON loaded at runtime, and the bundle (207 KB) contains none of the UI strings (`Teig kneten`, `Linkslauf`, `Sek.`).
- **The server renders all texts into the HTML per locale.** The step editor route `https://cookidoo.<cc>/created-recipes/<locale>/<id>/edit/ingredients-and-preparation-steps?active=steps` contains the whole settings popup with value/label pairs, for example `<input name="mode" value="dough" header-title="Teig kneten">`, `<input name="direction" value="CCW"> <label>Linkslauf</label>`, `<input name="accessory" value="SimmeringBasket" header-title="im Gareinsatz">`.
- **Label building blocks are explicit attributes:** `<cr-tts-time minutes-translation="Min." seconds-translation="Sek.">`, `<cr-tts-temperature varoma-translation="Varoma">`, `<cr-tts-speed speed-translation="Stufe">`. Speed soft is `header-title="Stufe <span class='icon icon--stirring'>"`.
- **Saved steps carry their data as attributes:** `<cr-mode time="90" time-unit="s" name="dough">Teig kneten /1 Min. 30 Sek.</cr-mode>`, `<cr-mode … name="browning" power="Gentle" temperature="160" temperature-unit="C">`.
- **Verified for two locales** by reading the edit route on cookidoo.de/de-DE and cookidoo.co.uk/en-GB:

  | Key | de-DE | en-GB |
  | --- | --- | --- |
  | `minutes-translation` / `seconds-translation` | `Min.` / `Sek.` | `min` / `sec` |
  | `speed-translation` | `Stufe` | `speed` |
  | `varoma-translation` | `Varoma` | `Varoma` |
  | modes dough, browning, turbo, steaming, blend, warm_up, rice_cooker | Teig kneten, Anbraten, Turbo, Dampfgaren, Pürieren, Erwärmen, Reis kochen | Dough, Browning, Turbo, Steaming, Blend, Warm Up, Rice Cooker |
  | accessory Varoma, SimmeringBasket, VaromaAndSimmeringBasket | im Varoma, im Gareinsatz, in beidem | in Varoma, in simmering basket, in both |
  | speed option titles | `Stufe 0.5` … `Stufe 1.0` … `Stufe 10` | `speed 0.5` … `speed 1.0` … `speed 10` |

  Direction labels are rendered around an icon span (`Linkslauf` / `Reverse`, `Normal`), seen in the earlier option dumps.
- **Use for the future:** fetching that edit route once per locale (logged in) and reading these attributes and value/label pairs gives the editor's wording for any language Cookidoo supports, without clicking through the editor. That is the way to build or check label tables for new locales, and to detect wrong labels in stored step texts.
