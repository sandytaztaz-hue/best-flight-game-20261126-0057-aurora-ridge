# best-flight-game-20261126-0057-aurora-ridge

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/sandytaztaz-hue/best-flight-game-20261126-0057-aurora-ridge/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/sandytaztaz-hue/best-flight-game-20261126-0057-aurora-ridge/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

AURORA RIDGE — Dawn Valley Ring Run: Ten Rings Over the Mirror Lake. Pilot Rani “Dawn” Kusuma flies a detailed twin-engine jet through a purple nebula valley — a ringed blue planet overhead, glowing teal asteroids, a mirror lake below — threading ten glowing rings and landing on the lit runway 09, guided by Tower and old bush pilot Pak Idrus on the radio. Three run modes (Dawn Run, Lake Circuit, Free Flight), cockpit and chase cameras, a dense glowing HUD with compass strip, radar, hull integrity and systems panels, WebAudio engine and radio sounds, and best-grade saving. Pure 2D canvas renderer with a real 3D projection pipeline — no WebGL, so it runs cleanly in any browser.

## Screenshots

Four staged renders of the game's own code live in `screenshots/` (chase through a ring, full cockpit, final approach on runway 09, title screen). Each is a deterministic `?shot=` tableau, 1280x720 JPEG.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# then open out/game/index.html in desktop Chrome, or serve the game folder:
npx --yes serve out/game
# keyboard: arrows/WASD steer, Shift afterburner, V camera, P pause, M mute, H help
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=makefun-terrier-potato-jackal&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
