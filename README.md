# Pebble Pop

A match-3 puzzle adventure starring Pebble, a young dragon. Swap gems to line up three or more, build special gems, and clear goals across 100 levels in five lands. It runs in any modern browser, installs like an app (PWA) and plays offline.

**Play:** https://pebble-pop.vercel.app

## Features

- 100 hand-shaped levels in five lands (Sunny Meadow, Ember Canyon, Frost Peaks, Venom Marsh, Starfall Night), each tuned by a bot that plays every level many times
- Special gems: streak (4 in a row), blaze (L or T shape), prism orb (5 in a row), plus six fusions when two specials are swapped together
- Obstacles: ice, lava rocks, vines and dragon eggs that have to reach the bottom
- Dragon Fever: when the goals are done, the moves you have left turn into bonus streak gems
- Boosters (hammer, dragon breath, shuffle), a daily gift, and six dragon looks bought with coins earned in the game
- Six gem shapes as well as colours, so it is colour-blind friendly
- Mouse, touch and full keyboard play (arrows plus Enter); respects reduced motion
- Progress is saved on the device only. No account, no ads, no tracking

## Development

```bash
npm install
npm run dev         # http://localhost:5173
npm test            # rules-engine stress test (random games)
npm run tune        # re-tune levels with the bot (writes src/game/levels-data.js)
npm run build       # production build in dist/
npm run build:itch  # relative-path build for itch.io in dist-itch/
```

Stack: Vite, vanilla JavaScript, Canvas 2D and the Web Audio API. No runtime dependencies. The Fredoka font is self-hosted (SIL Open Font License).
