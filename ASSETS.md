[Home](README.md) / Credits and reuse

# What’s in the boat

The [Apache 2.0 license](LICENSE) covers the project’s code. It does not supply a blanket license for the recordings, typefaces, artwork, data or marks bundled with the game. This guide follows the project's source records. Check the terms for each item if you plan to distribute a fork or extract an asset. For concerns, open an issue naming the file or the scene.

## Sound

| Files | Source and use |
| --- | --- |
| [Radio and crew](game/calls/) | 193 recorded lines. ElevenLabs supplied the voices. [Call text](game/audio/calls.js) drives the timed captions. |
| [Effects](game/effects/) | 20 recorded effects and cue sheets, including generated effects from ElevenLabs, plus the mission win recording in mission.m4a. |
| [Opening music](previews/first-light/shrimply-happy.m4a) and [airtime](previews/first-light/airtime.m4a) | “Shrimply Happy” was made for the game with Suno. The opening uses a separate airtime cue sheet. |

These recordings are included for playback in the game. No separate grant to redistribute the tracks is offered here. The [audio options](docs/development.md#build-and-audio-options) explain how to generate a static build without them. Synthesized boat and water sounds are made in code.

## Maps, water and habitats

- [Land cover](game/cover-data.js) groups the original classes into six habitats. Zanaga et al. (2022), [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221), tile N30W081, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.
- Creek outlines and place names draw on [USGS hydrography](https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/6) and [geographic names](https://carto.nationalmap.gov/arcgis/rest/services/geonames/MapServer). [Soundings](game/soundings.js), water areas and the seabed use NOAA ENC Direct harbor and coastal chart data and NOAA NCEI’s [2023 Southeast Atlantic Coastal Relief Model, volume 2](https://doi.org/10.25921/5ZN5-KN44).
- [Tides](game/predictions.js) draw on NOAA’s [Edisto Marina station 8667676](https://tidesandcurrents.noaa.gov/noaatidepredictions.html?id=8667676). Currents draw on [NOAA predictions](https://api.tidesandcurrents.noaa.gov/api/prod/) for 24 stations. The game estimates conditions between readings. Geography, travel and water levels are adapted for play.
- [South Carolina aerial imagery](https://rfa.sc.gov/resources/mapping/statewide-aerial-imagery), the [Edisto boating guide](https://dnr.sc.gov/water/river/pdf/edistoboatingguide.pdf#page=63) and field photographs guided the landings.

## Models and surface art

- [Crew](game/castaways/) used [Visible Human Male Skull](https://3d.nih.gov/entries/3dpx-012260) by **kbrowne**, NIH 3D, 3DPX-012260 v4, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), as an anatomical guide. The source was welded, simplified, shaded and reshaped for the characters.
- [Wildlife](game/specimens/) uses Mint’s [American alligator](https://mint.gg/free-3d-models/american-alligator), [bald eagle](https://mint.gg/free-3d-models/flying-bald-eagle), [bottlenose dolphin](https://mint.gg/free-3d-models/bottlenose-dolphin) and [loggerhead turtle](https://mint.gg/free-3d-models/loggerhead-sea-turtle). The source models are listed as [CC0](https://creativecommons.org/publicdomain/zero/1.0/). They were reshaped, textured and rigged for animation.
- [Oyster reefs](game/reef/) use the Smithsonian National Museum of Natural History’s [eastern oyster scan, USNM 102449](https://3d.si.edu/object/3d/crassostrea-virginica:587a17cc-572f-4012-82c4-bc1d3a9199d4), CC0. A shell was separated, reshaped into five variants and baked into meshes and texture sheets.
- [Rocket paint and rust](game/rocket/) use recolored and combined [ambientCG](https://ambientcg.com/) scans PaintedMetal004, PaintedMetal006, Metal049A and Rust004, CC0. [Tree renders](game/trees/) use moss and bark from [Poly Haven](https://polyhaven.com/), including jolcham_oak_bark_01 and pine_bark, CC0.
- The crew, print sheets, [teak](game/teak.webp), cover art and menu illustrations include artwork made for the game with image generation and manual fitting. The [eyepiece](game/eyecup.webp) is a baked view of a Blender model. The [development images](docs/images/) are game screenshots and retain the respective credits for the material shown.

## Labels, boats and shirts

The [can models](game/missions/tins.js) use five unmodified Van Camp’s catalog fronts in [game/labels](game/labels/). Kroger supplied the listings for [Original](https://www.kroger.com/product/images/large/front/0005200001248), [Baked](https://www.kroger.com/product/images/large/front/0005200031250), [Chilee](https://www.kroger.com/product/images/large/front/0005200001249) and [Hickory](https://www.kroger.com/product/images/large/front/0005200002222). [Barbeque](https://cdnimages.opentip.com/thumbs/DOF/DOF-437111_576_576.jpg) came from Opentip. Additional bands include a reconstruction of Zestee and fictional flavors. The catalog images and marks remain third-party material.

The [snack sheet](game/labels/snacks.webp) includes interpretations of Pemmican, Pringles and Gatorade packaging. The cigar wrapper and foil band were drawn procedurally. The [Bait Binder illustration](game/bait-binder.svg) is an unpaid mock advertisement. The boat and truck designs reference period equipment including Boston Whaler and Chevrolet. Mercury, Coleman, the shirt prints, local businesses, school flags and other names or marks belong to their respective owners. No affiliation or endorsement is implied.

## Lettering and software

- [Knewave](game/finder/knewave.woff2) © 2011 Tyler Finck, [SIL Open Font License 1.1](game/finder/knewave-OFL.txt).
- [Basin Panel](game/finder/panel.woff2) supplies the instrument lettering. [Creek Audio](previews/first-light/type/speaker.woff2) supplies the speaker icons. No separate font license is documented for these two files. Treat them as game assets.
- Three.js and meshoptimizer are installed from the [lockfile](package-lock.json). The static build carries the Three.js license and the decoder’s MIT notice. The build also uses Sharp, TypeScript and es-module-lexer. Dependencies retain their own licenses.

Open Credits on the cover for the [in-game credits](previews/first-light/credits.html), including further research references and production tools used across editions.
