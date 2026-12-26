# BeeLine Deck Builder

BeeLine (formerly Print-a-Bee) builds print-order XML for Beespair's MTG proxy decks. It is a static site: the catalogue, the art picker, and the XML all run in the browser. There is no Python server and no backend.

Standard prints ship with the site. Deluxe and Partial Foil do not. A buyer unlocks those by pasting the Google Drive folder link from their Ko-fi order. The browser lists that folder with the Drive API and stores the result in `localStorage`. Paid file ids and folder ids are never written into this repo.

The XML matches the Art Picker's `build_xml` (`order`, `details`, `fronts`, `backs`, `cardback`) and adds a `printabee` block other tools ignore. The block keeps that name so Leyline's print script keeps reading it:

```xml
<printabee>
    <deck>Silksong</deck>
    <printType>standard</printType>
    <treatment>Standard Holo Rainbow</treatment>
</printabee>
```

`<treatment>` is left out when none is picked. A partial-foil order only contains partial-foil files, and its fronts are the converted PDF ids.

## Run it

```bash
npm install
npm test
npm run dev
```

Open [http://127.0.0.1:4178](http://127.0.0.1:4178).

A production folder, the thing you would later put on GitHub Pages, is:

```bash
npm run build
npm run preview
```

`dist/` is static. Asset paths are relative (`base: "./"`), so the same folder works at a domain root, a project-site subpath such as `https://<owner>.github.io/beeline-deck-builder/`, and `http://127.0.0.1:4178`. Nothing in this repo deploys by itself; see [GitHub Pages](#github-pages).

## What's in the box

The home page is a **Make a Deck** banner with two sections:

- **Foil / Non-Foil** lists decks that have standard files (the free Standard editions that shipped, plus a Deluxe edition after it is unlocked). Deluxe is still a normal print, so it stays in this section.
- **Partial Foil** lists only partial-foil files. It is empty until someone unlocks one.

Choosing a deck loads it as designed (one copy of each main-deck card on the art from Full Deck). From there you can:

- swap any card for an alternate art. The picker labels a tile by where the file came from (v0.1.40): Alternate Art, Extras, or Color / Black and White. The deck's own file has no such label
- add tokens and other extras, with a quantity on every card
- add more than one art of the same card (v0.1.41): every card, token and extra ends its art list with a short dashed bar with a clear **+** (44px tall so it is easy to tap, not a full card height). It opens the art picker; the picked art is added as its own line with one copy and its own count, whatever art the card is on now. Picking an art the card already has adds a copy to that line instead. A line at 0 copies is removed. This replaces v0.1.40's "Add another art" link, which added a second line on the deck's own art that then had to be changed by hand. Saves are unchanged: one row per card with one art-and-count pair per line, as before
- pick the card back
- give one card its own back in the card editor (click the card's art): **Card Back** (one of the deck's card backs), **Alt Back** (any extra that is not a token) or **Token Backs** (a token). It prints on every copy of that card. Without a pick the card uses the deck back, and a double-faced card keeps its own back face. A pick on a double-faced card replaces that face, and the editor says so. In SxF a pick on a Color or Black and White token or extra moves to that card's other file when you switch the print set. A card with a pick shows a small "Back:" label on its tile and the desktop card pop-up shows that back beside the front (see below); cards without one look as before. A Less Text Variant is not offered as an Alt Back (v0.1.40); a Less Text token is still a token back
- **All cards**, which sets every card in that deck and section to 1 copy, except Less Text Variants, which stay at 0 (v0.1.40). The page says so and points at the Less Text Variants section, where you add the ones you want
- **Random**, which picks a main-deck or alternate art for each main-deck card. Lock a card and Random leaves it alone. Less Text Variants are left out (v0.1.40)
- **Clear all**, which sets every card in the deck to 0: main deck, tokens and extras (locked cards too, the same as pressing − to 0). Per-card back picks stay. While a filter is on, **Clear shown (N)** sits beside it and sets only the N counted cards the filter shows to 0; the cards it hides keep their counts. Both say what they did in a status line with **Undo Clear all** / **Undo Clear shown**, which puts back every count from just before. Any other change ends the Undo
- filter the deck view (see below). The filter only changes what is shown, never a count
- save the deck, keep several, and export each as its own XML
- upload a BeeLine XML (**Import XML**, next to Import JSON) to open that order in the builder, edit it, and save or export it again
- export or import the saved-deck list as JSON

**Continue where you left off** sits under the banner whenever there is something to go back to. It reopens the last deck you were building, on the same edition, with its counts, deck back and per-card back picks, even after the page was closed (`localStorage` key `printabee.lastSession.v1`, written as you build; the tour's preview deck is never kept). With no such record yet, as after an upgrade from v0.1.34 or older, it offers the most recently saved deck instead. It is hidden when nothing is saved. Older save formats load through the same reader as the saved-deck list.

The banner's meridian card is the shiny one from Frame Lab's BeeLine splash (`public/brand/meridian-back.webp` and `meridian-front.webp`, byte-for-byte copies). A gloss sweeps across it once, 0.55s into the bee's flight, and comes to rest with its edge on the card's top-left corner. With reduced motion the card shows that resting frame and nothing moves. The bee's flight is measured on the art's original 437 x 673 size, so its path is the same as before.

### The desktop card pop-up

At desktop widths, hovering a card's art with a mouse (or focusing it with the keyboard) shows it larger, up to 400px wide, beside its row. It pops up with a quick fade and scale-in from the thumbnail (180ms, eased, no overshoot); with reduced motion it only fades, in 60ms. There is no flip any more. A card with its own back shows that back beside the front at half size, labelled: **Chosen back** for a back picked in the card editor (it wins, as it is what prints), or **Back face** for a double-faced card's own back. The pair shrinks a little when needed so it fits beside the row instead of covering it. A one-faced card without a pick shows only its front: its back is the deck's card back, the same for every card and shown in the Card back picker. Phones and touch never get the pop-up.

### The deck splash

The first time a deck is opened in a browser session (Build, a saved deck, Continue, or an imported XML), a short splash plays over it, then the deck view is there underneath. Click or tap anywhere, press Esc, or use **Skip** to end it early. It plays once per deck per session: "played" is kept in `sessionStorage` under `printabee.splash.v1.<deck id>`, so nothing in `localStorage` or the saved decks changes, and a new session plays it again. If `sessionStorage` can't be used, it doesn't play. With reduced motion it shows the splash's still (poster) frame for 1.2s instead. The splash never changes a count or a save, and nothing behind it can be reached while it shows. When it closes, focus goes back where it was, or to the deck's heading when the button that opened it is gone.

Each deck has its own splash by Frame Lab: original HTML/CSS/SVG pages with bundled fonts and no network requests, under `public/splash/`. `src/data/splash-assets.ts` maps deck ids to pages:

| deck id | page |
|---|---|
| `dr-eggman` | `splashes/eggman.html` |
| `floating-world` | `splashes/floating-world.html` |
| `horror-movie-poster-secret-lair` | `splashes/horror-c.html` (the creaky door) |
| `kpdh` | `splashes/kpdh.html` |
| `nier` | `splashes/nier.html` |
| `persona-5` | `splashes/persona5.html` |
| `silksong` | `splashes/silksong.html` (v2) |
| `sxf` | `splashes/sxf.html` |
| `tmnt` | `splashes/tmnt.html` |
| `vader` | `splashes/vader.html` |
| `x-men` | `splashes/xmen.html` |
| any other deck | `splashes/beeline.html` (the BeeLine fallback) |

A page is shown in a sandboxed iframe (`sandbox="allow-scripts"`, so it can't reach the app), loaded with `?noskip=1` (the app draws the one Skip button) and `?poster=1` for reduced motion. It reports `beeline-splash:ready` and `beeline-splash:end` with `postMessage`, and only messages from that frame count. A page that is missing or fails (no ready message within 2.5s) is skipped: the splash closes and the deck opens as usual. With no usable page at all, the app draws a generic splash (the bee and the deck's name). The app plays the pages itself. Frame Lab's `splash-player.js` is not shipped (since v0.1.33; before that it was shipped but never loaded), so its own "seen" flag in `localStorage` is never written.

`public/splash/` is Frame Lab's frozen list of 40 files (`scripts/splash-final.sha256`, their `FINAL.sha256` byte for byte) less `splash-player.js`: 39 files, copied by `npx tsx scripts/copy-splash.ts --from <Frame Lab folder>` from the allow-list in `scripts/splash-files.ts`. The copy refuses to run unless every source file matches the list, writes nothing when nothing changed, and removes anything in `public/splash/` that isn't on the allow-list. The Horror options not picked (`horror.html`, `horror-a`, `horror-b`), the fonts only they use (`fell-sc`, `vt323`), `splash-player.js`, the review page, `review/` and `tools/` are never copied; the player's line in the list is skipped (`SPLASH_NOT_SHIPPED`), not deleted. `npx tsx scripts/copy-splash.ts --check` checks that `public/splash/` matches the list (and, with `--from`, that Frame Lab's folder still does), that no file has a network URL, key, Drive id or user name, that every page's files and fonts are on the allow-list, and that the registry agrees with the pages. The checks read `scripts/splash-shipped.sha256`, which is `FINAL.sha256` less the `splash-player.js` line (a test and `--check` keep it so), so a plain `cd public/splash && sha256sum -c ../../scripts/splash-shipped.sha256` checks the copy too; `scripts/splash-final.sha256` stays Frame Lab's file byte for byte, for provenance. `splash-base.css` declares 22 fonts, all shipped; a test checks that every `url()` in the shipped splash CSS resolves to a shipped file, with no exceptions. (Frame Lab re-froze the set for v0.1.33 without the `BL VT323` and `BL Fell` declarations, which only the Horror options not picked used.)

Paid editions (Deluxe, Partial Foil) play their deck's own splash, like the free Standard edition; the BeeLine splash is only for a deck with no art of its own. A pasted P5 or Spy x Family edition is unlocked as its own deck (`p5`, `spy-x-family`, as before, so saves keep working) and plays the Persona 5 or SxF splash (`src/data/deck-aliases.ts`). Frame Lab's pages load their fonts from inside a sandboxed frame, which the browser treats as a cross-origin request, so the server must send `Access-Control-Allow-Origin` (GitHub Pages sends `*`).

The local zip (`local/` in this repository: `Start BeeLine.bat`, `serve_beeline.py`, `README.txt`, plus the built site as `site\`) starts `serve_beeline.py`, Python's standard `http.server` bound to 127.0.0.1:4178. It sends that header on files under `splash/` only, answers only when the Host header is `127.0.0.1:4178` or `localhost:4178` (403 otherwise, so a web page that points its own domain name at 127.0.0.1 can't read the site), never lists a folder (404), serves nothing outside `site\` (by `..` or by a link), and fixes the content types of the site's files. `src/lib/local-build.test.ts` checks the files and, when Python is installed, runs the server and checks each of these with raw requests.

The splash and the tour: the tour never plays a splash (not for the deck it opens as a preview, and not while it is open), and a splash covers the first-run prompt, which waits underneath until the splash ends. So a first visit that opens a deck straight away sees the splash first, then the prompt.

### The tour

On the first visit BeeLine asks "New to BeeLine? Want a quick tour?" with **Take the tour** and **No thanks**. The answer is stored under `printabee.tour.v1` (`taken` or `declined`), so the question never comes back on its own; Esc counts as No thanks. The **Tour** button replays it any time: it floats in the bottom-left corner on wider screens, and on a phone it sits at the end of the page, so it never covers a card. Six steps highlight the real controls with a short caption and Back, Next and Skip tour; Esc closes it at any point. The steps: pick a deck; unlock a paid deck with the Drive folder link from the Ko-fi order; click a card's art to swap its front and back (Card Back, Alt Back, Token Backs); the search box (`t:creature c:g mv<=3`); the Filters panel; Clear all and Clear shown. Started from the deck list, the deck-view steps use the deck being built; with none, the tour opens the first deck as an unsaved preview and closes it again at the end. Started inside a deck, the tour shows only its four deck-view steps and says so, so the deck view stays open with its search, its Undo and everything else. The tour never changes a count or a saved deck. While it is open the rest of the page is inert, pressing the dimmed backdrop does nothing, and keyboard focus can't leave its caption; focus goes back where it was when it closes. A control that isn't on screen (the phone's Add cards tab is open, say) gets its caption in the middle of the screen instead.

### Filtering the deck view

The search box takes plain words (all must be in the card's name, as before) and Scryfall-style terms; **Filters** opens the same filter as controls, and the controls write the query back into the box. Terms that are not understood are listed under the box and not used.

| Filter | Query | Controls |
| --- | --- | --- |
| name | `sol ring`, `"sol ring"`, `name:signet` | the box |
| color | `c:g`, `c:wu` (all of), `c=wu` (exactly), `c>=wu`, `(c:w or c:u)` (any of), `c:c` colorless, `c:m` multicolor, guild names (`c:izzet`) | W U B R G C Multi chips, any / all / exact |
| card type | `t:creature`, `t:creature t:artifact` (both), `(t:creature or t:instant)`; any other word is matched against the type line (`t:goblin`, `t:"legendary creature"`) | type chips, any / all, Type line contains |
| mana value | `mv=3`, `mv<3`, `mv>3`, `mv<=3`, `mv>=3`, `mv!=3`, a range `mv>=2 mv<=4` (also `cmc`) | = < > ≤ ≥ or range |
| rarity | `r:common`, `r:u`, `(r:rare or r:mythic)`; also special and bonus | rarity chips (any of) |
| rules text | `o:flying`, `o:"draw a card"` | Rules text contains |
| power / toughness | `pow>=3`, `tou<2`, ranges as for mana value | Power, Toughness |
| quick toggles | `qty>0` (or `is:indeck`), `is:dfc`, `is:token` (or `is:extra`), `is:basic` | Show only chips |

Terms are joined with "and"; `or` works inside one kind of term (types, colors, rarities). Parentheses group, nothing more. Color, type, mana value, rarity, rules text, power and toughness come from `src/data/card-lookup.ts`, a one-time cross-reference of every card name in the shipped decks against Scryfall's public API (the app never calls Scryfall; the lookup loads as its own file the first time the deck view opens). A double-faced card has both faces' colors, type lines and rules text, the front's power and toughness, and matches a type on either face. Rarity is that of the printing Scryfall returns for the name. A name Scryfall has no card for is **unmatched**, and a name several different Scryfall cards share (most tokens) is **ambiguous** and keeps only the facts they agree on. While filtering, such cards carry an "unmatched" or "ambiguous" marker; name search and the quick toggles still find them, but a filter on a fact they lack leaves them out, and the line under the box says how many were left out that way. If the card data file can't load (a dropped connection, say), the box says so with a **Try again** link and suggests reloading the page if that doesn't work (some browsers keep a failed load of the same file until the page is reloaded), and those filters are set aside rather than hiding every card: the list shows every card that matches the rest of the search.

Treatments live in `src/data/treatments.ts`. Foil / Non-Foil offers the White Holo and Standard Holo finishes. Partial Foil offers only the Standard Holo finishes. Add a row to offer another one. Until v0.1.44, choosing a treatment set `<foil>true</foil>`; see v0.1.45 below. Stock is `(S30) Standard Smooth`, the same default as the Art Picker.

## Deck lists

A deck list is a text file named `decklist.txt` or `decklist - <label>.txt` that sits directly in an edition folder (not in a subfolder). The dropdown shows the text after the dash; a bare `decklist.txt` uses the `Name` line under `About`, or "Deck list". When a folder has more than one list, the builder shows a **Deck list** dropdown. A new deck opens on "Complete Collection" when there is one, otherwise the first list. Each deck card on the homepage shows that opening total (the copies a new deck starts with), not the number of files in the main folder.

Lines can be Tapped Out style (`1x Name (SET) 123`, with `*F*` or `#tags` ignored) or plain (`1 Name`). `About`, `Commander`, `Deck`, and `Sideboard` headers are understood; `Maybeboard` is ignored. Commander lines count toward the main deck. Sideboard lines are kept apart and shown in a note; they are never added to the main counts (Vader's list has a five-card sideboard). Repeated lines for one card add up.

How a list sets counts:

- A listed card gets the list's quantity. When several files share the card's name (several arts), the copies are spread over them so each art keeps its own count.
- A main-folder card the list leaves out opens at 0. You can still add it.
- Basic lands follow the list. Only the basics the list asks for are kept: the listed copies are spread over that basic's arts, one each in turn, so a leftover art can open at 0, and a basic the list leaves out opens at 0. Without a list, basic lands never open at 0.
- Tokens in the main folder keep their folder count and stay in the main deck, even past 100.
- `Flip N`, `Front N`, and `Mask N` have no card title, so they keep their folder count.
- Double-faced prints are named `N_1_Front name` and `N_2_Back name` (a space after the face number also works, as in `1_2 Lost Vale`). `N_1` is the front and `N_2` the back, even when the two names differ, so the back is printed with its front and never counted as its own card. A back with no front is listed as an extra at 0. A deck saved before a pair was joined (for example a v0.1.11 save with The Ring Tempts You as its own token, or TMNT's old Lost Vale card) puts the back's copies on the paired card. If the deck already has that card, the back row is not counted again. A few known double-faced cards were once shared without the prefix (`KNOWN_UNPREFIXED_PAIRS` in `src/lib/faces.ts`: SxF's Hydroelectric Specimen and Hydroelectric Laboratory). Those files pair the same way when both faces are there, which covers a paid folder named before the rename and a pack unlocked before it. A folder that also has the renamed `1_1_`/`1_2_` files gets its card from those, and the old files join it as more arts of the same faces. Only this pair's old back row is folded in the deck's print set; other decks' saved back rows load exactly as before. In a Black and White SxF deck saved before the pair was joined, Specimen loads on the Black and White Laboratory (the saved Laboratory file when it is in that set), and new art rows always start on the back face in the deck's print set.
- A list line whose file name is spelled a little differently (one or two letters, a shortened name, the same first two words) is matched only when exactly one leftover file fits. Every list line with no file is listed in a note. Nothing is invented.

Shipped Standard lists live in `decklists/` and are copied into `public/decks/*.json` by `npx tsx scripts/attach-decklists.ts` (run it after `npm run catalogue`; `--check` verifies the JSON matches). Unlocked Deluxe and Partial Foil editions read the list files in their own folders through the Drive API. If a list there can't be read, the shipped copy with the same file name is used, and if there is none the deck opens on folder counts with a note.

Coverage of the shipped lists:

| Deck | Lists |
| --- | --- |
| Dr. Eggman, KPDH, NieR, Persona 5, Silksong, Spy x Family, TMNT, Vader, X-Men | one each |
| Floating World | six (25, Complete Collection, Fish of '97, Fish of Heat, Fish of Legends, Fish of Lies); the Standard and Deluxe folders only |
| Horror Movie Poster Secret Lair | none: every image opens at its default count |

TMNT and X-Men have no Partial Foil folder. There is no Dandan deck; Floating World lists that name Dandan, Red Herring, Filigree Familiar, or Slash Panther show those lines as missing because the folder has no file for them.

### Spy x Family Color and Black and White

Spy x Family keeps 35 always-color cards in Full Deck and 53 files (plus basic lands) twice under `IMPORTANT OPTIONS/Color` and `IMPORTANT OPTIONS/Black and White` (`Black & White` in Deluxe). Those become one card each with a Color file and a Black and White file, and the builder shows a **Print set** switch. Hydroelectric Laboratory is one of the 53, and it is the back face of Hydroelectric Specimen (`1_1_`/`1_2_` in the source since v0.1.28), so there are 52 option cards. Switching moves the option cards, Laboratory and the basics to that set and leaves the 35 alone. All cards and Random stay in the chosen set. Partial Foil never shows the switch.

## Silksong standard

The free files are generated from the public Drive folder **BeeLine** (`1LNzSj8t9BzojUvT2hjrrhitdqTxJaqc-`, `PUBLIC_ROOT` in `scripts/public-root.ts`). It holds one folder per deck (`3_Silksong` and so on), and each of those holds a Drive shortcut to that deck's Standard folder (**1_ Silksong Standard Edition**). The deck folders that hold the Deluxe and Partial Foil editions are Restricted and are not under BeeLine; only the Standard, Deluxe and Partial Foil folders themselves are shared by link, and the Ko-fi order links straight to the paid folder. The build follows the shortcuts to Standard and takes the deck's name from the BeeLine folder (or, for a shortcut placed straight under BeeLine, from the shortcut or Standard folder name; `src/data/deck-aliases.ts` maps `P5` to Persona 5 and `Spy x Family` to SxF), so deck ids, saves and totals are the same as before the move.

Inside Standard:

- `Full Deck` image files are the main deck. `1_1_` / `1_2_` prefixes are the two faces of one card, so Cecil and the other double-faced cards are a single slot with a back. Since v0.1.40 the two files also have to name the same card, so `1_1_The Ring` is not the back of Joshua // Phoenix.
- `Full Deck/Card Back` is the card backs.
- `Full Deck/Tokens` is the token list, not part of the 100.
- `Extras` folders are alternate arts when the name matches a main-deck card (`Sol Ring 2`, `Card Name (Variant) 2`, `Plains 3 1` under `Plains 3 (Crystal Peak)`). A folder of several different cards, or a loose file that isn't in the deck, becomes an extra.
- A folder named `Less Text`, `Less Text Version` or `Less Text Versions` (any case, `_` or `-` for a space) is not alternates (v0.1.40). Those prints are their own cards in a **Less Text Variants** section, one group of files per folder, so a Less Text Tokens folder keeps its own `1_1_` / `1_2_` pair. X-Men Standard lists 122 of them. Its main cards are still 100. Four of those have a second file, so the main art tiles are 104; they were 197 when the Less Text prints sat on the main cards.
- Ten KPDH files under Alternate Arts/Music are the same picture as the Full Deck file (`scripts/identical-standard-files.json`). v0.1.40 drops those copies and keeps the Full Deck file. A saved pick of one of those copies is gone, so that card opens on its default art with the note BeeLine already shows when a saved art id is gone. A saved pick of a Less Text file that is still in the deck moves onto the Less Text Variants card that owns the file.

The generated file is `public/decks/silksong.json`: 100 main cards, 10 tokens, 10 extras, 4 backs. The same public folder also ships Standard for X-Men, Vader, KPDH, Dr. Eggman, Nier, Persona 5, TMNT, Spy x Family, Floating World, and Horror Movie Poster Secret Lair. Thumbnails use `https://drive.google.com/thumbnail?id=<ID>&sz=w400` with no referrer, then `https://lh3.googleusercontent.com/d/<ID>=w400`.

Dr. Eggman was rebuilt from the public folder in v0.1.34 for its two new extras, Cryptothrall 2 and Scrap Trawler 2: 133 cards, still 100 main, with every older card and its order unchanged (so older saves print as before; see the v0.1.33 golden). No other deck was rebuilt.

### Names that needed a judgement

These are also in `editions[0].notes`.

The script could not treat this folder as alternates of a main-deck card, so the three cards are extras:

- **True Duals**: Scrubland (The Cradle), Tundra (Mount Fay), Underground Sea (Greenpath). The main deck has the shock lands with those themes, not these duals.

These were placed, and the note says the names don't match exactly:

- `Lochtwain Lancer (Last Judge)` is a one-letter typo for Locthwain. Kept as alternates.
- `Suppressor Skyguard (The Hive Knight)` sits in the Nyleth and Seth folder. Kept as an alternate.
- `Unsettled Mariner (Seth)` sits in the Crust King Khann folder. Kept as alternates.
- Folder titles that are longer or shorter than the deck file (`Island (Fog Canyon)`, `Plains 3 (Crystal Peak)`, `Teferi's Protection (Bench's Repose)`, `Watery Grave`, `Swamp (Shellwood)`) were matched and tagged `info`.

Loose files in Extras that are not in the main deck are extras, including Farewell and a few cards whose file names are spelled the way the folder spells them (`Muderous Rider`, `Zurgo,Helmsmasher`).

## Add a deck

Decks are data. The app reads `public/decks/index.json` and whatever JSON files it points at.

1. Under the BeeLine folder, add a folder named for the deck holding a shortcut to its Standard folder (a folder whose name contains "Standard" and "Edition", and not Deluxe or Partial Foil). Use the same Full Deck / Extras / Tokens / Card Back layout. Keep the Deluxe and Partial Foil folders out of BeeLine.
2. Rebuild:

```bash
npm run catalogue -- --deck vader
```

`--deck` is matched against folder names under the BeeLine folder above; `--all` rebuilds every deck in `public/decks/index.json`. Output defaults to `public/decks/<deck>.json` and the script adds the deck to `public/decks/index.json`.

The crawl uses `https://drive.google.com/embeddedfolderview?id=<ID>`, which lists names and ids with no sign-in. It waits a short beat between folders and retries a listing that fails (Drive sometimes answers a public folder with a 401). Before it builds anything it walks everything reachable from BeeLine, following shortcuts, as an allow-list: below the root it lists a folder only when its whole name path from the root (`1_TMNT / TMNT / Extras`) is in `scripts/public-folder-paths.ts` (every folder path in the live public tree, names only) and no name on the path looks paid. A name is allowed only in its own place, so an `Extras` that is fine inside one Standard folder is refused anywhere else. Shortcuts are followed only at deck level (straight under BeeLine, or inside a plain deck folder there); a shortcut deeper down is refused without being listed. A folder with an empty or missing name, or a listing with an empty or missing title, is refused too. A name with foil, delux, dlx, pf or premium in it (any case, with or without separators: "DLX Edition", "PF Edition", "Partial Foil Templates", "Deluxe PSD") or with a non-ASCII letter (a Cyrillic е in "Dеluxe") stops the build (`PaidFolderError`), even if it were on the list; a name that isn't on the list, or a folder that couldn't be read, stops it too (`PublicTreeError`). A shortcut's own name path is checked before its target is listed, and the path with the target's title in the shortcut's place before anything inside it is walked. Every message names the folder path, never an id. A new, moved or renamed public folder therefore stops the build until its path is checked and added to the list by hand. `npx tsx scripts/check-public-root.ts` runs only that walk and also reports a shipped deck with no shortcut to Standard or a deck under BeeLine that isn't shipped.

## Paid unlock and the API key

`public/config.js` is loaded as a plain script so it can be edited after a build:

```js
window.PRINTABEE_CONFIG = {
  googleApiKey: "YOUR_GOOGLE_API_KEY",
};
```

Until that placeholder is replaced, unlock explains that the key is missing and does not call Drive.

To create the key:

1. In Google Cloud, enable the **Google Drive API**.
2. Create an API key. Restrict it to that API.
3. Restrict the websites that can use it (HTTP referrers). Include the GitHub Pages origin, and `http://127.0.0.1:4178/*` if you want to try unlock locally.
4. For the GitHub Pages site, add it as a repository secret named `GOOGLE_API_KEY` (**Settings → Secrets and variables → Actions → New repository secret**). The Pages workflow writes it into the built `dist/config.js` at deploy time (see GitHub Pages below). Leave `public/config.js` as the placeholder: never commit the key.
5. For a local build or the local zip, paste the key into the built `config.js` (`dist/config.js`, or `site\config.js` in the local zip), or run `GOOGLE_API_KEY=… npx tsx scripts/write-config.ts dist/config.js` after `npm run build`.

The key is visible to anyone who can load the page. The referrer restriction is what stops other sites from using it. Do not use a key that can do anything besides read Drive. To limit what a leaked or abused key can cost, either put it in a separate Google Cloud project with no billing account attached (the Drive API's free quota still works, and nothing can be charged), or set a daily quota cap on the Drive API in that project (**APIs & Services → Google Drive API → Quotas**, lower "Queries per day") so a flood of requests stops at the cap.

The paid folder has to be visible to an API key, which means shared so anyone with the link can view it. The deck folder above it can be Restricted: the app never asks Drive for a crawled file's `parents` field (only `id`, `name`, `mimeType` and `shortcutDetails`), so the folder's own name decides the deck. The one exception (v0.1.39) is a pasted bare `Extras` or `Tokens` folder: BeeLine asks for that one folder's parent and then that parent's `name`, never higher, to refuse a Partial Foil Map subfolder (see Partial Foil Map links). The app calls Drive API v3 `files.list` with `'<id>' in parents` (a query, not the field), follows shortcuts, and walks subfolders. Only a pasted Deluxe or Partial Foil folder (the Ko-fi link, or a shortcut to it) opens a paid edition. Any other paste (the BeeLine folder, a deck folder, a shortcut, a Standard folder) skips every Deluxe or Partial Foil folder inside it, even behind an innocently named shortcut, and yields Standard only. If it finds `New Drive Link.txt`, it reads the file and continues from the newer folder link inside (up to three hops).

When Drive refuses a request, only a key reason (`keyInvalid`, `API_KEY_INVALID`, `API_KEY_HTTP_REFERRER_BLOCKED`, `API_KEY_SERVICE_BLOCKED` and the like) blames the API key. If the pasted link itself answers 403 or 404 (`insufficientFilePermissions`, `notFound`), its name can't be read; the paid edition folders are shared with "Anyone with the link" but the deck folders above them are Restricted, so the app says the link may be a deck folder and asks for the edition folder's own link. A subfolder or shortcut target that answers that way is named (by name, never id) as not shared with "Anyone with the link". Rate limits, quota and other errors read as before, with anything id-shaped blanked.

The unlock box says that **a Partial Foil link also unlocks that deck's Deluxe files**. While the box is out of view, a floating **Unlock Here** button (bottom centre, with arrows pointing toward the box) scrolls to it, smoothly or as an instant jump with reduced motion, and moves focus to its heading. It is found with an IntersectionObserver, never shows in the deck view, and keeps clear of the Tour button (bottom left) and Back to top (bottom right, deck view only). The home footer pads its bottom by the button's offset and height plus a gap (`--unlock-here-*` in `src/index.css`), so the button never covers the footer text.

**Restore code.** Under the unlock box, **Get my restore code** turns the unlocked folders on this device into one code (`BEELINE-RESTORE-1.` then the compressed stored deck lists and an 8-character check). Paste it into **Restore unlocks** on another device and those folders unlock there too, merged with any already unlocked; a code that is cut off, edited, from a newer BeeLine or not a restore code at all is refused with a message and changes nothing. There are no accounts and no server: the code is built and read in the browser and never sent or logged. It shows masked until **Reveal**, leaves the page only through **Copy code**, and has no share button. Both code fields are text inputs masked with CSS (`-webkit-text-security`, with a blur where that isn't supported), never password inputs, so no browser offers to save the code as a password. A pasted code over 1 MB is refused before it is decoded, and decompression stops past 8 MB, so a small crafted code can't fill memory. Every shipped deck unlocked as Partial Foil (with the Deluxe it brings) makes a code of about 611 KB, measured by a test. **Get my restore code** builds the code from the deck lists as a restore will read them, then reads it back the way a paste would: a code over either limit, or one that doesn't read back to the same deck lists, is never shown; the page says why instead (too many unlocked folders for one code, with its size and the limit). Each unlocked folder records when its deck list was read from Drive (`refreshedAt`); a restore replaces a deck list already on the device only when the code's copy was read later and has cards, and never removes a folder, so an older or empty code can't roll the list back or empty it. A code's times are counted as at most this device's clock plus one day, so a code stamped in the far future can't win every later restore. The tradeoff: the code carries the same file ids the paid links open, so anyone who has it gets those unlocks. The page warns not to post it publicly.

Unlocked catalogues stay in `localStorage` under `printabee.unlocked.v1`. Saved decks are `printabee.savedDecks.v1`. Export that JSON before upgrading BeeLine. The storage keys keep their old `printabee.` names so saved decks carry over. An upgrade can change how a saved Deluxe or Partial Foil deck finds its folder, and the export is the copy you can put back. Forgetting unlocked folders does not delete saved decks, but a saved Deluxe or Partial Foil deck cannot export until that folder is unlocked again on that browser. A saved deck remembers the first 12 characters of the SHA-256 of its folder, not the folder id. A hash from v0.1.5 still finds that folder and is replaced with the SHA-256 form. If that folder is not unlocked, the deck stays put and asks you to unlock it instead of opening a different pack. The unlocked list stores the deck catalogue and that hash. It does not store the Drive link. Paste the link again when you want to refresh a folder. On the first load after an upgrade, an older unlock record that still contains a folder id or a link is rewritten without them.

A pack is partial foil only when an edition folder's own name says partial foil (`Partial-Foil`, `partial_foil`, `PartialFoil`, and `Partial Foil Edition (Standard Holo)` all count). A pasted folder title does not decide the print type. `Nonstandard art` is not a Standard edition. Inside a partial foil edition, Deluxe and Standard folders are not partial-foil print sources. A nested Deluxe folder is unlocked as its own Foil / Non-Foil deck. Its id comes from the folder name, and an id that is already taken is skipped, so “Deluxe Edition 2” does not collide with a second “Deluxe Edition”. The edition label includes that folder name. If a pasted Deluxe pack and a nested Deluxe folder still share an id, both stay in the merged deck with different ids. A deck saved in v0.1.0–v0.1.2 with the edition id `deluxe` opens the only Deluxe edition when there is one. When there is more than one, the deck stays in the list with a note asking which edition to use. A PDF folder is used when its name says partial foil. If there is exactly one PDF folder and it sits directly under the edition, it is used and the deck shows a note naming that folder. A nested unnamed PDF folder is not used, and the largest folder is never chosen. `DeLuxe` and `deLuxe` count as Deluxe. Partial foil decks can turn on "Print flip backs as fronts". That also prints the back face of each double-faced main card, flip card, and token as its own card when the back is a partial-foil PDF. A back without that PDF stays a normal back. PNG previews are thumbnails only, and export refuses a partial foil XML if any front is not one of those PDFs. `npm test` fails if a Drive file id in the repo or in `dist/` is not listed in `src/lib/drive-allow-list.txt`, or if its SHA-256 is in `src/lib/drive-deny-list.txt` or in a local, untracked list of folder ids that must never ship (the deck parents, the old public root): the file named by `BEELINE_PRIVATE_IDS`, else `.beeline-private-ids.txt` in the repo (gitignored), one raw id or SHA-256 per line. Without that file only the committed lists are checked. `Front` / `Back` files named `Flip N` and `Token N` don't carry card titles, so they stay under those names and the deck shows a note. Folders named template or font, and `Readme.txt`, are skipped.

**Partial Foil Map links.** Inside a Partial Foil edition, `PDF Partial Foil Map` holds the printable PDFs (in `Full Deck + Tokens Folder`) and `Partial Foil Map` holds the PNG masks. A pasted edition root reads both exactly as before; neither folder is ever refused or skipped while an edition is crawled. Only the pasted link itself is checked. A pasted link that resolves to a map folder (after its shortcut and `New Drive Link.txt` hops) is refused before the folder is listed. Map names are matched the way the crawl reads them (`isFoilMaskFolderName`, `nameIsPdfPartialMap`): case, spacing, underscores, dashes, zero-width characters, a plural or a deck in front (`Partial_Foil_Map`, `Partial Foil Maps`, `P5 Partial Foil Map`, `PDF - Partial Foil Map`) all count, but never an edition folder (`Treasure Map Partial Foil Edition`). A folder reached through a map (a shortcut named for the map, or a `New Drive Link.txt` chain) is refused too, and so is a pasted bare `Extras` or `Tokens` folder whose one parent folder is a map: for that, and only that, BeeLine asks Drive for the pasted folder's parent and the parent's name (one folder up, never higher, nothing listed, the id never kept). If that lookup fails for any reason (network, 403, quota, no parent given), the link is accepted as before, so it never blocks a valid link. A refused link saves, lists and puts nothing in a restore code, and the unlock box shows a warning under the link field: "That's the Partial Foil Map folder. Paste the link for the folder labeled <Deck> Partial Foil Edition instead." The deck comes from a Partial Foil edition folder's name when the paste went through one, else from the map folder's own name (`P5 Partial Foil Map`); otherwise the wording is generic. Unlocks an older BeeLine saved from a map folder are dropped when the page loads and when a restore code is applied, with the same warning, judged from what the unlock stores about its own root: its deck name is a map name, or a note at its root names a map folder, or its Partial Foil deck name has no letter or digit left; a restore code made here never carries them. A saved unlock made from a bare `Extras` or `Tokens` link can't be recognised: BeeLine stores no folder id to look its parent up with.

**Show foiled area.** A Partial Foil folder also holds a `Partial Foil Map` folder of black-and-white PNG masks named like the cards (white = foil), with `Extras` and `Tokens` subfolders. A Partial Foil paste lists that folder for its masks only: the crawl marks it, and the masks are taken out before the catalogue is built, so cards, card ids, totals and XML are the same as without it. Each print file then gets the id of its mask by name (the face prefix such as `1_2_`, the underscore that stands for an apostrophe, case, Unicode NFC and stray spaces all handled; a mask in the card's own Extras or Tokens folder wins; when both names have a variant in parentheses the variants must be the same, and when a card has more than one art the variant must be exactly the same, no variant counting as its own value, and so must the art number, so `Forest (Greenpath)` never takes `Forest (Fog Canyon)`'s mask, a plain `Forest` among several arts never takes `Forest (Greenpath)`'s, and `Sol Ring 2` never takes `Sol Ring`'s), kept on the device with the catalogue like art ids and carried in the restore code. The mask folder is decided by the name it is listed under, so a `Partial Foil Map` shortcut to a folder with another name still gives masks. On an unlocked Partial Foil deck the toolbar shows one **Show foiled area** switch (a `role="switch"` button, remembered for the tab in `sessionStorage`); it is hidden for Standard and Deluxe, including the Deluxe a Partial Foil link unlocks. When it is on, thumbnails, the desktop pop-up and the art picker show each file's mask instead of its art, a caption beside the switch (linked by `aria-describedby`) says that white marks the foiled area, and a card with no mask keeps its art with a "no foil map" tag. A Partial Foil deck unlocked before v0.1.36 has no masks recorded (the stored pack has no folder id to read them from); with the switch on it shows a one-line note asking to paste the Drive link again.

**Last-resort foil map matching (v0.1.42).** After the name match above, a print file that still has no mask is tried against the masks no other print file took by name, in this order, and only when exactly one mask is left standing (a mask in the card's own group wins; the shallowest folder wins a tie, so `Tokens/Copies` beats `Tokens/Copies/Full Art`; nothing is guessed between two): (1) a numbered double-faced print with no card title, `Flip 2` (or `Front`/`Back`/`Mask` 2), takes the `2_1_` mask for its front and the `2_2_` mask for its back, from the card's own group only; (2) a loose name, which drops the face prefix, a leading `Token` and its dash, a `Copy` marker (`Token - Copy N`, a trailing ` - Copy`), case, spaces and punctuation but keeps the art number and any `(Variant)`, so `Token 3` meets `Token - Copy 3`, `Smaug` meets `Token - Smaug`, `Kraken 1` meets `Token - Kraken 1` and `DeflectingSwat` meets `Deflecting Swat` (`Copy Artifact` keeps its `Copy`); (3) one typo inside a word (`Assassn_s Trophy` and `Assassin_s Trophy`, `Crystal Skull` and `Crystall Skull`; names of 8 letters or more, same art number, the art has no loose match at all, and never a trailing `s`, so `Angel Wings` never takes `Angel Wing`; accepted risk: a substituted letter that spells a different name, such as `Lightning Bolt` and `Lightning Boll`, still matches, but only when exactly one unclaimed mask is that close); (4) the other face of a numbered pair whose title is spelled differently (`1_2_Token - The Ring Tempts You` and the mask `1_2_Token - The Ring`). Rule (4) needs the names to agree: the loose names are equal, or one is a word-boundary prefix of the other, and the art numbers must not conflict when both are numbered. So `1_1_Kraken` never takes `1_1_Terra`, `2_2_Token - Goblin` never takes `2_2_Angel`, and `Cecil ... 3` never takes `Cecil ... 2`. Untitled prints (`Flip`, `Front`, `Back`, `Mask` N) use rule (1) and are unchanged. A card only reaches into another group when that group is Tokens (`Smaug` takes the token mask `Token - Smaug`); a token never takes a main or extras mask. Every fallback pick is collected first, and a mask that more than one print file would take goes to none of them, so a fallback never gives one mask to two arts. The v0.1.42 leftover rule that paired the one unused `Forest 3` art with the one unused `Forest 2` map was dropped. The older by-card name match (which ignores the art number when a face has a single art) can still pair them when no other Forest art claims the map, for example a lone `Forest 3` with only a `Forest 2` map; when `Forest 1` has claimed its own map, `Forest 3` stays without one. Masks are still never cards, and these picks change only `maskId`: card ids, counts and XML are as before. Tested by `src/lib/foil-maps-persona.test.ts`, which uses the file names (no ids, no images) of the Persona 5 download in `src/lib/fixtures/persona-names.ts`.

**Shared Copy-token maps and the comma subtitle (v0.1.43).** In Persona the map folder holds `Token - Copy 1.png` to `Token - Copy 10.png`, the Tokens dialog shows the prints `Token 1` to `Token 16`, and the Extras dialog lists prints named `Token - Copy N`. The Extras print takes the `Token - Copy N` mask by its exact name, which took it out of the pool the loose fallback uses, so `Token N` stayed "no foil map". A token card named `Token N` may now share a mask that exact-name prints already use, when the loose names are equal (the `Copy` marker stripped, the same number). It is the same map, and the by-card match already shares masks. Only a token card qualifies, only masks claimed by name are considered, and only when exactly one such mask is left standing. There are no maps for `Token 11` to `Token 16`. The numbered-pair prefix rule (rule 4) now counts a word-boundary prefix only when a comma subtitle follows it: `Jace` and `Jace, the Mind Sculptor` agree, but `Sol` is not `Sol Ring`, `Goblin` is not `Goblin Guide` and `Angel` is not `Angel of Mercy`. An anchored pair rule keeps the Persona back `1_2_Token - The Ring Tempts You` mapped as on v0.1.42: when the other face of the same card (`1_1_Token - The Ring`) has a mask, and that mask's pair has exactly one unclaimed opposite-face mask in the same group (`1_2_Token - The Ring`), the print takes it. Without that anchor (no front mask, or two unclaimed opposite-face masks) nothing is guessed, so an un-anchored prefix such as `Sol` / `Sol Ring` still fails. The art numbers of the print and the opposite-face mask must agree too, so Silksong's `Cecil ... 3` does not take the `Cecil ... 1` mask.

**Deck scope, numbered-file names and missing previews (v0.1.44).** A Partial Foil edition folder is often called just "Partial Foil", so the unlock has no deck name, and every such pack shares that name. Matching "the same deck" by name then lined up different decks. Now a nameless pack is matched by its files: the one shipped deck that owns at least three of its print names, at least half of them, and at least twice what any other deck owns (`src/lib/deck-scope.ts`); otherwise no deck is guessed. That deck, and no other pack with the same name, gives the pack its Standard previews, and a Partial Foil extra named for its card ("Arid Archway (Abandoned Factory)") finds the Standard "Extra - Arid Archway" preview. Numbered files ("Flip 1", "Front 2", "Back 3", "Mask 1") name no card, so they are never a preview key. Stored packs get this on load, on a copy; nothing stored changes and no id changes. In the XML, a numbered file's `<name>` is the card's own name (from the identified deck's double-faced card N) plus `[Flip 1 <first 8 characters of its file id>]`, and its `<query>` is that card's name; without an identified deck the name is `[Flip 1 <id>].pdf`. The `<id>` is always the file's own. Two decks' "Flip 1.pdf" therefore never share a name, which a print tool that keeps or searches files by name needs. The export refuses a Partial Foil edition that holds a file whose full themed name belongs to another shipped deck and not to the deck the edition is. The thumbnail shows the card's name until its picture has loaded, and the pop-up shows the card's name instead of a broken image when Drive has no preview (Drive makes none for some PDFs over about 50 MB). Two token cards both named `Token N` no longer both take one shared Copy map.

**Import XML.** **Import XML** on the saved-decks row reads a BeeLine print order back into the builder. It accepts the current file (`<foil>` true/false, plus `<printabee><foilmode>foil|nonfoil|partial</foilmode>`) and the older ones that put `foil`, `nonfoil`, or `partial` in `<foil>`, or only the true/false flag. The deck name and print type pick the loaded edition (a shipped Standard deck or an unlocked Deluxe / Partial Foil deck). Quantities come back as separate art rows when one card was printed with more than one art, the deck back and any per-card or double-faced back come back with them, and Foil / Non-foil (or partial, for a Partial Foil order) and the treatment come back too. The order opens as an unsaved draft, so Save keeps it like any other deck. A Deluxe or Partial Foil file whose edition isn't unlocked on this device stays on the home page with the deck and edition to unlock, plus how many cards the file has and their names. File ids that aren't in the loaded edition are left out, and the deck says which names and ids those were. A file that isn't a BeeLine order gets an error and changes nothing.

**Foil mode in the XML (v0.1.45).** `<foil>` keeps true/false as before v0.1.45: `true` for a foil order, `false` for non-foil and partial foil. The foil mode goes in the `<printabee>` block as `<foilmode>foil</foilmode>`, `<foilmode>nonfoil</foilmode>` or `<foilmode>partial</foilmode>`, so a local print pipeline can pick the autoscript mode without reading the file name, while readers that expect true/false in `<foil>` still work. (The first v0.1.45 build and r2 wrote the mode into `<foil>` instead; r3 changed this.) `partial` is written only for a deck built in the Partial Foil section. A deck built in the Foil / Non-Foil section (the free Standard edition or an unlocked Deluxe edition, which James calls Ultimate/Deluxe) needs the person to pick **Foil** or **Non-foil** in the Export XML dialog; until then no XML is shown and Download and Copy stay off. The pick is saved with the deck. Exporting a saved deck from the home page uses the saved pick, and asks for it (open the deck and use Export XML) when there is none. When an order is split by print type, each XML gets its own mode. Saved decks from before v0.1.45 have no pick, so a Standard / Deluxe one asks the first time it is exported. Since v0.1.45 r2, picking Foil or Non-foil in the Export XML dialog of a saved deck writes the pick to that saved deck at once, so a later XML export from the home page uses the new pick without saving the deck again. If Non-foil is picked while a holo treatment is chosen, the dialog shows a warning; it does not block the export.

**Partial Foil mask names (v0.1.49).** A print and its black-and-white mask can use the two titles in opposite order (`Ultima, Origin of Oblivion` and `Zero, the Betrayer (Ultima, Origin of Oblivion)`). An extra print can drop the subtitle while its mask keeps a leading `Extra - ` (`Vesuva (City Ruins)` and `Extra - Vesuva`). A numbered token print `Token N` can take the mask that uses the token's real name, including a different art number when that name has only one mask (`21O` takes `21O 2`). When two tokens share a name, the faces and the leftover masks of that name are paired only when the counts are equal, in token-number order against art-number order (`Token 7` / `Token 8` take Spawn 2 and Spawn 5; Spirit 11 stays with the extra of that name). A pairing that is not unique stays `no foil map`. `Token 1` never takes a `Token 9` mask. Both faces of one double-faced `Token N` may share one Copy map. Mask ids are written when the folder is unlocked, and unused mask names are not stored, so a Partial Foil deck unlocked before this change needs its Drive link pasted again. Saved decks and golden fixtures are unchanged.

**Drive audit fixes (v0.1.48).** TMNT Standard is 115 cards: the six Full Deck files named with Drive's `(1)` copy suffix now hold the matching Extras print as an alternate. KPDH Standard is 138 cards: `Silundi Vision // Silundi Isle` and `Sink Into Stupor // Soporific Springs` are paired modal cards again, using the live `1_1_` / `2_1_` file names. Dr. Eggman Standard is 140 cards, including the seven `Extra -` arts that were on Drive and missing from the shipped catalogue. Vader Partial Foil Token 1–10 take Standard previews (Token 3's front PDF is too large for Drive to thumbnail). Floating World Partial Foil Dandan, Red Herring, Filigree Familiar, Slash Panther, and `Decklist_Speed` take Standard previews, including Optional prints that stay off the Standard card list. NieR Ultimate `Extra - Meteor Golem` finds the Standard `Extra - Metero Golem` preview across that one-letter Drive typo. A stored unlock is refreshed on load, on a copy; file ids do not change.

**NieR Partial Foil count and previews (v0.1.47).** NieR's Partial Foil extras include numbered arts of main cards (`Scrap Trawler (YoRHa No.9 Type S) 8`) and four cards that share a theme with a main card (`Vesuva (City Ruins)` beside `Ancient Tomb (City Ruins)`). The numbered arts stay alternates of the main card, including when the main file mistypes the theme (`YorRHa`). The shared-theme cards stay extras. **All cards** on that edition is 122: 99 named mains, Flip 1, 17 double-faced tokens, and 5 extras. Wastes 1 and Wastes 2 keep their own Standard previews. Flip 1 and Token 1–17 take Standard previews from the identified deck (Token 8's front PDF is too large for Drive to thumbnail). A stored unlock is refreshed on load, on a copy; file ids do not change. Re-unlocking is not required.

**Partial Foil card backs (v0.1.46).** A Partial Foil folder usually holds one file named "card back", while the Standard edition holds the deck's other backs (Silksong's Card Back 1–4). The Card back dialog for Partial Foil now lists that edition's own backs first, then the Standard edition's backs. The first back stays the Partial Foil file, so a saved cardback and the default for a new deck stay the same. A Partial Foil edition with no card back of its own stays empty, so a new deck still has no default back and a save with no cardback still cannot export. A Standard back is skipped only when it is the same Drive file as one already listed. Two different files with the same name are both kept, and the Standard one is labeled with its edition name so they can be told apart. Deluxe backs are not added. A deck with no Standard edition is unchanged. Shipped deck JSON is unchanged: the free decks have no Partial Foil edition, and a Standard back that exists only on an unlocked pack is joined in the browser, never written into the site. A Partial Foil XML may use that Standard image as its `<cardback>`; fronts are still PDFs from the Partial Foil folder. An order split into Standard and Partial Foil keeps that cardback on both.

## GitHub Pages

Suggested repository name: `beeline-deck-builder`. The site would then live at `https://<owner>.github.io/beeline-deck-builder/`.

`.github/workflows/pages.yml` builds with `npm ci` and `npm run build` (tests run first) and deploys `dist/` with the official Pages actions on every push to `main`, or by hand from the Actions tab. It does nothing until someone:

1. creates the repository and pushes this tree,
2. sets **Settings → Pages → Source** to **GitHub Actions**,
3. adds the repository secret `GOOGLE_API_KEY`: a browser key restricted to the Drive API and to the referrers `https://<owner>.github.io/beeline-deck-builder/*` and `http://127.0.0.1:4178/*` (local dev and preview).

After `npm run build`, the workflow's "Write the Google API key into dist/config.js" step runs `npx tsx scripts/write-config.ts dist/config.js` with the secret in the `GOOGLE_API_KEY` environment variable. The script replaces only the `googleApiKey: "YOUR_GOOGLE_API_KEY",` line, writing the key as a JSON string literal, so the file keeps the format the app reads. It never prints the key (its only output is one line saying whether it wrote a key or kept the placeholder), and the workflow passes the secret only through `env`, never on a command line, with no `echo`, `cat` or `set -x`. A key with spaces or line breaks fails the step without being shown. Without the secret, `dist/config.js` keeps the placeholder and paid unlock stays off, and the script prints that as a `::warning::` annotation so the run summary shows it (it reads `GITHUB_ACTIONS`; `pages.yml` itself is unchanged). `public/config.js` in the repository is always the placeholder. `src/lib/deploy-config.test.ts` checks the workflow text and does a dry run of the step with a fake key.

The key stays out of the bundle, so it can also be edited in the deployed `config.js`. Never commit a paid Drive file or folder id; `npm test` checks every id in the repo and in `dist/` against the allow list.

## Tests

```bash
npm test
```

Vitest covers:

- the XML builder (brackets, slot grouping, escaping, the `printabee` block, omitting treatment, rejecting a standard file in a partial-foil id set)
- catalogue grouping (Plains 1 vs Plains 3, alternates, double-faced cards, tokens, True Duals, the Locthwain typo, Less Text Variants as their own section, `1_1_`/`1_2_` pairing that also needs the card name, and byte-identical Standard copies dropped)
- the shipped crawl refusing to request Deluxe or Partial Foil ids; the public-root guard as an allow-list (a paid folder at the root, nested, behind a paid-named shortcut or an allowed shortcut name, or through a deck parent; an allowed name in the wrong place, such as an `Extras` shortcut to a paid edition's Extras folder; a shortcut below deck level; an empty name or title; DLX, PF, Partial Foil Templates, Deluxe PSD and a Cyrillic Deluxe; names not on the list; unreadable folders; all reported by name path only, and build-catalogue stopping on each); shortcuts in the folder view; building from BeeLine's shortcuts with the same deck names; `check-public-root`'s problems
- unlocking from a pasted link with a fake Drive: the BeeLine folder, a deck folder, a shortcut and a Standard folder give Standard only and never list a paid folder; each of the 17 paid folder names pasted directly gives the same deck as v0.1.32 and its deck's splash; no request asks for `parents`, and neither does any `fields=` in `src/`, `scripts/` or the built bundle
- the Partial Foil masks, including the v0.1.42 last-resort matching against the file names of the Persona 5 download (`Flip 1`/`Flip 2` against `1_1_`/`2_2_`, `Token N` against `Token - Copy N`, `Smaug` and `Kraken 1` against `Token - ...`, suffix variants, a typo, leftovers)
- the Drive client against a mocked `fetch` (pagination, `New Drive Link.txt`, a 403, reading deck list files)
- deck lists: file names and labels, both line formats, the shipped lists, list counts and every never-zero rule, folder fallbacks, Spy x Family Color and Black and White
- the banner copy, the shop link, the stacking rules, and the bee's flight path
- Clear all, Clear shown and their Undo; the deck filter's matching, the query box and the controls; the card lookup
- the first-run tour (the remembered answer, replay, Esc, focus, a missing control, no count or save changes, starting inside a deck, nothing behind it reachable); the deploy-time key step (workflow text and a dry run with a fake key)
- the desktop card pop-up (no flip, the pop-up timing and origin, backs beside the front, reduced motion); the deck splash (once per deck per session, skip, reduced motion, the registry and fallback, focus after it closes, missing or failed assets, the tour order); the splash files (a page for every deck, exactly Frame Lab's frozen list, the excluded files absent, the copy script's allow-list, idempotence and --check, the content checks); the local zip's `.bat` and server (localhost only, the Host check, the cross-origin header on splash files only, no folder listings, no path or link out of the site folder, content types)

Which extras are tokens comes from a one-time cross-reference of every extra and token name in the shipped decks against Scryfall's public API, committed as `src/data/token-lookup.ts`. The app never calls Scryfall. A name is a token when Scryfall's card has the layout token, double_faced_token or emblem, or "Token" in its type line. Names Scryfall has no card for, names that are both a token and a game card, and names whose only match is an art card or vanguard use the old rule (a Tokens folder, or a name starting with "Token"). `npx tsx scripts/token-lookup.ts` asks Scryfall again (about 165 requests, 8 a second) and rewrites the lookup; `--report <file>` writes the report from the committed lookup; `--check` fails when a shipped name has no entry or when a hand override matches no card. A few cards are decided by hand in `src/data/token-overrides.ts` (deck id and exact card name; the script never rewrites it), and those win over Scryfall and the old rule: Persona 5's Raphael, Thor and Titania, Silksong's Blood (Infection) and Vader's Shapeshifter 1-9 are tokens, and Persona 5's Lands (the Forest 3 art) is not. Nothing else uses the lookup: the Tokens and Extras lists still follow the folders.

The card facts come from `npx tsx scripts/card-lookup.ts [--cache <dir>]`, which asks Scryfall's `/cards/collection` for every card name (75 a request, 8 requests a second, backing off on a 429), tries `The <name>` and then Scryfall's fuzzy match for main-deck names it still has no card for (flagged for a check by eye in the report), and does an exact search with extras for tokens and names shared by several cards. `--report <file>` writes the report from the committed lookup; `--check` fails when a shipped card name has no entry or is listed as both matched and unmatched.

The golden tests `src/lib/v0127-golden.test.ts`, `v0128-golden.test.ts`, `v0129-golden.test.ts`, `v0130-golden.test.ts`, `v0131-golden.test.ts`, `v0132-golden.test.ts`, `v0133-golden.test.ts`, `v0134-golden.test.ts`, `v0135-golden.test.ts`, `v0136-golden.test.ts`, `v0137-golden.test.ts` and `v0138-golden.test.ts` load saves made by v0.1.27, v0.1.28, v0.1.29, v0.1.30, v0.1.31, v0.1.32, v0.1.33, v0.1.34, v0.1.35, v0.1.36, v0.1.37 and v0.1.38 (v0.1.33's including Dr. Eggman saves from before its two new extras; v0.1.34's adding saves that count those extras and a deck mid-build, also read back through Continue; v0.1.35's adding KPDH with backs, TMNT mid-build, and a Partial Foil unlock and restore code as v0.1.35 stored and made them, read as an unlock with no foil maps yet; v0.1.36's adding Silksong with tokens, Nier after Clear shown, and a Partial Foil unlock with foil masks, its restore codes and its mask pairing as v0.1.36 made them; v0.1.37's adding Vader with its last deck back, Persona 5 with two cards raised, and the Partial Foil Map unlocks and restore code v0.1.37 stored and made after a map folder was pasted, which v0.1.38 drops; v0.1.38's adding the unlocks and restore code v0.1.38 stored and made after map folders with fuzzy names were pasted, which v0.1.39 drops) and check that they store, load and export byte for byte as those versions did, the v0.1.28 ones including Spy x Family Color and Black and White decks with Hydroelectric. Two v0.1.27 X-Men Joshua saves are the exception since v0.1.40: an old filing mistake had merged a Less Text print and the Ring token into Joshua as an alternate back, and those rows now load on the Less Text Variants card that owns the file, so those two exports are no longer byte for byte. `v0137-pf-root-golden.test.ts` unlocks a pasted Partial Foil edition root laid out like a real one (PDFs in `PDF Partial Foil Map/Full Deck + Tokens Folder`, masks in `Partial Foil Map`, a Deluxe shortcut and Readme.txt; made-up ids) end to end through a fake Drive (`src/lib/fixtures/pf-root-pipeline.ts`) and checks the Drive requests, tree, catalogue, stored text, restore codes and XML against what v0.1.37 produced, byte for byte, and that the purge keeps it.

`npx tsx scripts/mutate.ts` breaks the code on purpose, one rule at a time, and fails if any test still passes. A mutation counts as killed only when vitest's JSON report lists a test that ran and failed (`scripts/mutate-verdict.ts`); a patch that stops a file loading, a filter that matches no test, or a patch that no longer applies is reported separately and also fails the run. `MUTATE_ONLY='<regex>'` runs only the mutations whose names match.

## Layout

```
public/config.js          API key, not bundled
public/decks/index.json   decks the site ships
public/decks/<deck>.json
scripts/build-catalogue.ts
src/data/treatments.ts
src/lib/group.ts          folder tree → cards
src/lib/xml.ts            order XML
src/lib/drive.ts          paid folder listing
src/lib/selection.ts      quantities, All cards, Random, print set, per-card backs
src/lib/art-source.ts     alternate tile labels (Alternate Art, Extras, Color, Black and White)
src/lib/identical.ts      drops byte-identical Standard copies
scripts/identical-standard-files.json
src/lib/tokens.ts         which extras are tokens
src/data/token-lookup.ts  static Scryfall token lookup (generated)
src/data/token-overrides.ts  hand token decisions (wins over the lookup)
scripts/token-lookup.ts
src/lib/card-facts.ts     Scryfall facts per card
src/lib/card-filter.ts    deck filter and its query syntax
src/lib/clear.ts          Clear all / Clear shown
src/data/card-lookup.ts   static Scryfall card facts (generated)
scripts/card-lookup.ts
src/components/Tour.tsx   first-run prompt, Tour button, coach marks
src/lib/tour.ts           tour steps and the printabee.tour.v1 flag
src/components/Splash.tsx the deck splash overlay
src/lib/splash.ts         splash bookkeeping (sessionStorage) and choice
src/data/splash-assets.ts splash registry by deck id, and the fallback
public/splash/            Frame Lab's splash pages, runtime, CSS, fonts (copied, never edited)
scripts/copy-splash.ts    copies and checks public/splash/ (allow-list in scripts/splash-files.ts)
local/                    the local zip's Start BeeLine.bat, serve_beeline.py and README.txt
src/lib/modal-guard.ts    keeps focus inside the tour and splash overlays
src/components/CardFlyout.tsx  desktop card pop-up
scripts/write-config.ts   writes the GOOGLE_API_KEY secret into dist/config.js at deploy time
src/lib/decklist.ts       deck list parsing and counts
src/lib/flight.ts         banner bee path
decklists/                shipped deck list text files
scripts/attach-decklists.ts
.github/workflows/pages.yml
```
