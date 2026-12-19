# Italian Vocabulary Master (A2)

An interactive flashcard web app for **every word** of the *Nuovo Espresso 2 – Glossario* (lessons 1–10): **1501 words**, each with its Persian meaning, part of speech, grammar (articles, plural, adjective forms, verb group), an A1-level example sentence with Persian translation, and Italian text-to-speech.

Plain HTML/CSS/JavaScript: no framework, no build step, no backend. Progress is stored in your browser.

## Run it

- **Online:** GitHub Pages — https://homayounfallahi.github.io/A2-Italian/
- **Locally:** open `index.html` in a browser (works from `file://`), or serve the folder: `python3 -m http.server` and visit http://localhost:8000.
- **Offline:** when served over http(s) a service worker caches the app.

## Features

- Four modes sharing one database: **Flashcards**, **Vocabulary list**, **Review**, **Bookmarks** (Review/Bookmarks work per lesson or across all lessons, as cards or list).
- Card: tap to flip; Previous / Next; **Known**, **Needs review**, **Bookmark**; "N / total" counter; swipe left/right on touch screens.
- Nouns: gender, singular/plural, definite article (il/i, lo/gli, l'/gli, la/le, l'/le) in a Word / Article / Complete form table. Adjectives show only the forms that exist (4, 2 or 1). Verbs show infinitive, group (-ARE/-ERE/-IRE) and reflexive status.
- **Pronunciation** with the Web Speech API (it-IT) for the word and the example. Quality depends on the voices installed on your device; a warning appears if no Italian voice exists. Voice and speed are selectable in Settings.
- **Global search** in all modes: Italian, Persian, examples, grammar and lesson names; instant, case/accent-insensitive; each result shows its lesson; click to jump to the word. Press `/` to focus.
- Collapsible lessons with counts and progress; a scrollable, clickable/draggable **progress strip** (new / known / review / current), slider, and ±10 / first / last buttons.
- **Automatic resume** at the exact mode, lesson and word; a **Last position** button.
- **Export / Import** progress as JSON (validated, with an overwrite confirmation). The vocabulary database is never mixed into progress data.
- Light / dark / auto theme, responsive layout, portrait and landscape, keyboard shortcuts (←/→, Space, K, R, B, S, E).

## Project structure

```
index.html            app shell
css/style.css         styles (themes, card flip, responsive)
js/config.js          profile name, LinkedIn URL, storage key
js/ui.js              DOM helpers, icons, toasts, dialogs
js/storage.js         localStorage wrapper, export/import validation
js/progress.js        progress state and persistence
js/speech.js          text-to-speech
js/search.js          search index
js/flashcards.js      flashcard rendering and swipe
js/listview.js        collapsible lesson list
js/app.js             controller: modes, sidebar, progress strip, resume
data/vocabulary.json  the vocabulary database (source of truth)
data/vocabulary.js    same data as a script (used on file:// and as fallback)
tools/source/*.txt    hand-checked entries per glossary page
tools/compile_vocab.py  builds the two data files from tools/source
assets/fonts/         Vazirmatn, Fraunces, Inter (all SIL OFL), bundled locally
sw.js                 offline cache
```

## Data structure

`data/vocabulary.json`:

```json
{ "meta": {...}, "lessons": [
  { "number": 1, "id": "L01", "title": "Lezione 1", "count": 199, "words": [
    { "id": "L01-001", "n": 1, "it": "Materiale", "fa": "جنس", "pos": "Nome", "posEn": "Noun", "tts": "materiale",
      "grammar": { "kind": "noun", "gender": "m", "singular": "materiale", "plural": "materiali",
                   "articleSingular": "il", "articlePlural": "i", "fullSingular": "il materiale", "fullPlural": "i materiali" },
      "example": { "it": "Il *materiale* della giacca è lana.", "fa": "…", "tts": "Il materiale della giacca è lana." } } ] } ] }
```

`grammar.kind` is `noun`, `adjective` (with `forms`), `verb` (`infinitive`, `group`, `reflexive`) or another part of speech. `*…*` in an example marks the target word.

## Add or modify vocabulary

1. Edit (or add) a line in `tools/source/pNN.txt`: `Italian|grammar|Persian|Italian example with *target*|Persian example`. Start a lesson with `#LEZIONE n`.
   Grammar codes: `nm:plurale` / `nf:plurale` (nouns; `-` = no plural, `@x` = plural-only, `!f` = plural takes feminine article), `=` invariable, `a4` / `a2` / `ai` (adjectives), `v:ARE|ERE|IRE[=infinitive]`, `adv`, `prep`, `conj`, `pron`, `intj`, `det`, `loc`, `phr`.
2. Run `python3 tools/compile_vocab.py` — it validates the entries and regenerates `data/vocabulary.json` and `data/vocabulary.js`.
3. Bump `VERSION` in `sw.js` so offline users receive the update.

## Settings

- **LinkedIn link:** set `profile.linkedin` in `js/config.js` (left empty because no URL was provided; the icon shows a hint until it is set).

## Limitations

- Persian meanings are taken as printed in the glossary; example sentences were written for this app and should be proofread by a native speaker.
- Speech quality depends on the browser/OS voices.
- Progress lives in the browser's local storage: use Export to move it between devices.

## Credits

Vocabulary from *Nuovo Espresso 2 – Glossario*. App by Homayoun Fallahi Hatkelouei. Fonts: Vazirmatn, Fraunces, Inter (SIL Open Font License).

## License

[MIT](LICENSE) © 2026 Homayoun Fallahi
