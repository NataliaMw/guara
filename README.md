# Guara: the raft with no rudder

A balsa raft leaves the Guayas. There is no rudder. There are seven hardwood boards, the guaras, that you push down between the logs or pull up, and one rope on the sail.

The Guayas carries silt, so the river here is brown.

**Play it:** https://nataliamw.github.io/guara/

![A board held down, seen with the river cut open: the blade goes down into brown water](docs/section.png)

![Leaving Guayaquil: stilt houses under Cerro Santa Ana, the raft in the foreground](docs/departure.png)

![The raft under sail on the brown river, mangroves on both banks](docs/sailing.png)

| Loading at the landing | The chart on a spread sail |
| --- | --- |
| ![Choosing where the cargo sits](docs/loading.png) | ![The wake painted in achiote on the sail cloth](docs/chart.png) |

## Run it

```sh
npm install
npm run build
open dist/index.html
```

`dist/` is a static folder with its own font. It works from disk and offline. `npm run serve` serves it on `127.0.0.1:4173` if you prefer.

## Sailing

| Do | With a pointer or finger | With a keyboard |
| --- | --- | --- |
| Sink or raise a board | drag it down or up | `1` to `7`, then arrow down or up |
| Look under the water | keep holding the board | keep holding the arrow |
| Swing the sail | drag the wooden toggle on the rope | `S`, then arrow left or right |
| Stow cargo | drag a bale or basket | `Tab`, then arrows |
| Push off | pull the rope | `Enter` |
| Start the voyage again | | `R` |
| Sound, off at first | the gourd | `Tab` to the gourd, then `Enter` |

A board down near the bow turns the raft up into the wind. A board down near the stern bears it away. More boards down means less sideways slip. The boards keep their wet line after you raise them, so you can read how deep each one was a moment ago.

To go about, sink the bow boards, raise the stern ones and swing the sail across while the raft still has way on.

Dark ruffled patches on the water are gusts. Their ripples lie across the wind and travel with it, and the red pennant streams the same way.

Three voyages: a bank and a bend; a tide that turns halfway, with cotton and spondylus aboard; and a beat upriver against the wind. The date picks the wind, so everyone gets the same one on the same day, and your best run stays on the water as a faint line of foam. The chart is the sail itself: your course brushed on in achiote red, a knot for every ten seconds. Hold a course for 30 seconds without touching anything and the chart is marked with a hand.

For a set date or voyage: `dist/index.html?date=2026-12-25&voyage=3`.

## What is history and what is tuned

This is a game informed by history. It is not a reconstruction, and it should not be cited as one.

Taken from historical accounts, as commonly reported in later literature. The original 18th century and 1953 texts were not consulted for this project:

- Balsa rafts from this coast were steered with guaras, boards pushed down between the logs, together with the sail.
- Lowering a board near the bow makes the raft luff, lowering one near the stern makes it bear away, as in Jorge Juan and Antonio de Ulloa's account, published in 1748.
- A square sail on a bipod mast follows the 18th century drawing. Earlier Spanish accounts describe triangular sails.
- An odd number of logs, the longest in the middle.
- Emilio Estrada and Thor Heyerdahl worked on guara handling in Ecuador in 1953.

Invented or tuned for play:

- Every number in `src/sim/tuning.ts`: masses, drag, grip, sail force, turning rates.
- The centre of pressure that shifts with the wind angle, which lets the raft settle on a course.
- The push a swung sail gives near the eye of the wind, which lets the raft go about.
- Seven boards in these positions, one sheet rope, the drawn sail being braced less than the physics braces it.
- The rivers, tides, winds, cargo weights, mangroves and landings. No voyage shows a real chart.
- The scenery. Cerro Santa Ana, stilt houses, dugouts and herons belong to Guayaquil, but the shape of the hill, the chapel on it, the houses and where everything stands are drawn from imagination, for no particular year.
- The river section under a held board is an illustration. You could not see that far into the Guayas.
- Poling off the mud happens on its own.

## Numbers

Measured in headless Chrome, ANGLE Metal, Apple M3, 1408x840 at device scale factor 2, old and new builds taking turns, on a machine that was busy the whole time (load average 45 to 80). Median time between animation frames, three rounds each:

| Scene | Before | After |
| --- | --- | --- |
| Opening shot | 33 to 67 ms | 17 to 33 ms |
| Sailing | 33 to 50 ms | 33 to 50 ms |
| Close board camera | 50 ms | 33 to 50 ms |

In a visible browser window (749x852, scale factor 2) on the same Mac when it was quieter, the opening shot of both builds had a median of 8.4 to 8.6 ms between frames, with 95th percentiles of 41 to 75 ms. The change matters on a loaded or slow machine, not on a free one. It has not been measured on a phone. Forced frames, which wait for the GPU, had medians of 81 to 134 ms before and 60 to 82 ms after. The opening and board cameras now draw about 0.4 million triangles instead of 1.1 million: mangroves outside the view are skipped and distant ones have fewer, larger leaves.

The picture is traded for speed. The game starts near one canvas pixel per CSS pixel, drops as low as 0.72 within about a second of slow frames, and sharpens again after they stay smooth. Sailing and the opening shot run on elapsed time, so a slow frame does not slow them down.

## Checks

```sh
npm test
npm run check
npm run build && node scripts/shots.mjs scripts/accept.mjs /tmp/guara-accept
```

The first runs the physics, the three voyages, the hands off mark and the touch layout. The last drives a local Chrome with a throwaway profile: touch drags at 390 wide, keyboard, water hue, reduced motion, the canvas fallback and frame time. `npm run shots` remakes the pictures above.

Without WebGL2 the game falls back to a plain 2D canvas with the same physics and controls.

## Licences

Code: MIT. Font: IM Fell English by Igino Marini, SIL Open Font License, in `public/fonts/`.
