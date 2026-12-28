# Sync test

The reader's sync is checked by a real browser, not by eye.

    npm i playwright-core          # uses a local Chrome via executablePath
    node tools/synctest.mjs https://momtale-reader.github.io/momtale-v5/ --n=40

`truth.mjs` reads segments.js, data/toc.js and data/book.js from momtale-v3 (the same files the
site reads) and answers what should be on screen at a given second. `synctest.mjs` drives the live
page in headless Chrome: start of book, end of book, end of every chapter, random word positions,
plus audio position, playback, click-a-word and segment-boundary checks.

Parts can be run separately: `--parts=sweep,audio,play,click,bounds`.

After a new narration is pushed to momtale-v3, run it again: nothing in this site needs rebuilding.
