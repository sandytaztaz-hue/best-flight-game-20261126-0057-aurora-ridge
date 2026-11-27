[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Rank](https://make.fun/badge/best-flight-game-20261126-0057/sandytaztaz-hue/best-flight-game-20261126-0057-aurora-ridge/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Reward](https://make.fun/badge/best-flight-game-20261126-0057/sandytaztaz-hue/best-flight-game-20261126-0057-aurora-ridge/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

# AURORA RIDGE — Dawn Valley Ring Run: Ten Rings Over the Mirror Lake

A calm, photoreal-feeling dawn flight game: pilot Rani "Dawn" Kusuma threads ten glowing rings through a waking alpine valley — low over a mirror lake, between pine ridges, past a lit airstrip town — then lands on runway 09 while Tower and old bush pilot Pak Idrus talk her down the valley. Three run modes (Dawn Run with 10 rings, Lake Circuit with 5, Free Flight), cockpit and chase cameras, a full lit instrument panel, WebAudio engine and radio sounds, and a pure 2D-canvas renderer with a real 3D projection pipeline, so the game loads cleanly even where WebGL is unavailable. Zero combat — just sky, water and ten rings.

## Run

```sh
# Play in a browser (serve the repo root, then open game/index.html):
npx serve .
# or: python3 -m http.server 8080
# then open http://localhost:8080/game/index.html

# Build the entry (Node 22):
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

Steer with arrow keys / WASD, Shift for afterburner, V to toggle cockpit/chase camera, G gear, F flaps, P pause, M mute, H help, R restart, 1/2/3 to pick a run mode, Enter to confirm.

## Screenshots

Four staged renders of the game's own code (`?shot=1..4`): dawn chase over the lake, the full cockpit, final approach to runway 09, and the title screen at dawn.
