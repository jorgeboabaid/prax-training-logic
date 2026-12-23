# Prax training logic

[![Tests](https://github.com/jorgeboabaid/prax-training-logic/actions/workflows/test.yml/badge.svg)](https://github.com/jorgeboabaid/prax-training-logic/actions/workflows/test.yml)

[Prax](https://prax.vercel.app) is a web app I built to practise Counter-Strike 2: pick a map, train a list of plays, confirm which ones are ready, and see only those during a match.

This repository has the part that decides things, taken from the app. It is plain JavaScript with no dependencies. The plays, clips and images are not here, because some of that material belongs to other people.

## What is inside

- `js/rules.js` runs a training session and decides when a play counts as ready. Skipping or repeating a play never does. If a play changes, it has to be trained again.
- `js/ordem-treino.js` puts a session in order: side first, then smokes, then one position at a time.
- `js/ordem.js` sorts the list shown during a match.
- `js/filtros.js` is the filter drawer.
- `js/store.js` saves progress in the browser and upgrades data saved by older versions.
- `js/route.js` reads the page address.

Names and comments are in Portuguese.

## Tests

You need Node 20 or later.

```bash
npm test
```

I built this with AI coding assistants.
