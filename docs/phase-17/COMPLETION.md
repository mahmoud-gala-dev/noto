# Phase 17 - search every note, and come back to the last one

Checked on the deployed site (https://mahmoud-gala-dev.github.io/noto/), in
Chrome, with three notes: the word in a title, twice in one body, and once
written with the short vowels.

## Searching every note

- **Ctrl+Shift+F** opens the search, and so does the **Search** button in the
  header. Escape closes it.
- It reads every note's title and text once, when the panel opens, and searches
  in memory, so typing after the first read does not touch the store. The open
  note is read as it stands, unsaved keystrokes included.
- Each row is one hit: the note's title, the snippet around the hit with the
  words themselves marked, and which hit of how many it is. A note whose title
  holds the query comes first, marked "In the title".
- Picking a row opens that note (in a tab, or an existing one), puts the caret on
  the hit, scrolls it into the middle and marks it. A bar at the corner says
  "2 of 7" and steps to the next or the previous hit in the same note.
- A note that is open in the rich view is switched to its text first, because a
  hit is an offset in the markdown.

### Arabic matching

`packages/core/src/search.ts` folds the text and the query to one shape before
comparing: the short vowels, the tanween, the shadda, the sukun and the tatweel
are dropped, and أ إ آ ٱ become ا, ى and ئ become ي, ؤ becomes و, ة becomes ه.
Latin is lower-cased. The fold keeps a map back to the original offsets, so a
match is highlighted where the word was actually typed: searching `تقرير` finds
`التقرير` and `التقْرير` in place.

## Coming back to the last note

The open tab is remembered as a preference every time it changes. On launch the
app reopens that tab with its caret where it was left, and puts the focus inside
the editor so typing works without a click. If that tab is gone, it opens the
first tab that is left, and with no tabs at all it does what it did before and
starts a new note. Nothing is said when there is nothing to restore.

Where it lives: `packages/core/src/search.ts` (`foldForSearch`, `findMatches`,
`makeSnippet`, `searchNotes`, `rankResults`), `packages/ui/src/SearchPanel.tsx`,
`reveal` and the hit mark in `packages/editor/src/CodeEditor.tsx`, and the
wiring in `apps/web/src/App.tsx`.

## Limits

- The search covers notes. An uploaded file (a picture, a PDF) is stored as
  bytes and has no text in the app to search; a picture's file name is not
  indexed either.
- A hit in a note's title opens the note at its top; there is nothing to mark.
- The corpus is read when the panel opens. A note saved by another device while
  the panel is open shows up on the next open.
