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

Frame time is well over the 16.7 ms target wherever it has been measured: headless Chrome at 1440x900, ANGLE Metal, Apple M3, on a machine busy with other work (load average above 50). Medians ran from 100 to 150 ms in forced frames, and the old and new renderers alternated within that noise. It has not been measured on an idle machine, in a visible window or on a phone. When frames stay slow the game lowers its render scale.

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
