# Shrimpin’ ’96 — Edisto

A browser-based shrimping and boating game set in the South Carolina Lowcountry in 1996. Built with Three.js, real coastal data, and questionable judgment.

[![Shrimpin’ ’96 opening, with a shrimp leaping out of the creek](docs/images/title.jpg)](https://shrimp.kudz.ooo/?solo)

**[Play online](https://shrimp.kudz.ooo/?solo)** · [First trip](docs/playing.md) · [Making the game](docs/making-of.md) · [Change the game](docs/development.md) · [Credits](ASSETS.md)

Head up Big Bay Creek, work a line of bait poles and get the shrimp on ice. Or spend the whole afternoon jumping wakes and taking lousy camcorder pictures of alligators.

## Run it on your computer

Use Node.js 22.18 or later in the 22 series, or Node.js 24 or newer. From the root of `shrimpin96-edisto`, run

    npm ci --ignore-scripts
    npm start

Open [127.0.0.1:4173](http://127.0.0.1:4173/) in a browser with WebGL 2. Tap **Ready?** and **Play Now** to take the wheel, or **Plan a Trip** to pick your boat and landing. Use the wheel and throttle on screen, or the arrow keys. Open the little chart in the lower right to travel.

![At the helm in Big Bay Creek, leaving the shrimp boats behind](docs/images/underway.jpg)

**Try one throw.** Jump to Fenwick Cut on the chart, slow below five knots and choose **Shrimp**. Drop bait in the ring, cast on green and haul on green. [The first trip guide](docs/playing.md) walks through the timing, fishing with a rod and Bean Run.

This is a game. Use real charts and local guidance on the water.

## What you get

This is the **30 December 2026 Edisto snapshot** for solo play. It includes the coast, boats, fishing, missions, wildlife, original soundtrack, voices and sound effects. After dependency installation you can play locally without a service account. Saves belong to your browser and the local address you used.

The linked online game evolves separately. This edition leaves out hosted multiplayer, voice chat, analytics and deployment infrastructure. Some shared modules still live in the fleet folder. The local build has no fleet credentials. There’s no scheduled update cycle for this snapshot.

## Explore the source

- Read [how an Edisto trip became a game](docs/making-of.md), from the angle of a boat ramp to the lettering on a souvenir shirt.
- Try [a new fishing spot, a different mission or a boat change](docs/development.md). Run the included tests with `npm test`.
- Build a static copy with `npm run build:solo`. To leave the recordings out, use `npm run build:quiet`. See [build and audio options](docs/development.md#build-and-audio-options).

## Credits and reuse

The project's code is under [Apache 2.0](LICENSE). Artwork, sound, data, typefaces and third-party components have separate terms. Check the [asset guide](ASSETS.md) before reusing or redistributing them.

For a bug or a rights question, open an issue in this repository with the affected path and what you observed. Please keep private details out of public issues.

> Shrimpin’ ’96 is a free, independent work of humor and fiction inspired by the South Carolina Lowcountry in 1996. It contains parody, exaggerated product references and fictional advertising. No endorsement or affiliation with any depicted company is implied. Third-party trademarks and artwork remain the property of their respective owners and are excluded from the project's open-source code license. Rights holders with concerns are welcome to contact the maintainer.
