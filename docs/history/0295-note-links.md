# 0295 — Note links
## What changed
The notes editor opens links and recognises named Markdown links and bare HTTP(S) URLs on load and paste.
## Why
Imported shopping notes contained literal URLs and native links did not open on click.
## Files touched
BlockEditor.tsx, noteLinks.ts, noteLinks.test.ts and the history index.
## How the pieces connect
The editor converts text to standard TipTap link marks without a database migration. Existing marks and code blocks are preserved. Single bare URLs pasted into empty paragraphs retain bookmark handling.
## How to modify this later
Extend the parser and tests together. Verify editing, pasting and navigation on desktop and mobile.
