[Home](../README.md) / Development

# From the dock to the draw call

Start with `npm ci --ignore-scripts` and `npm start`. Edit a module, then reload the local page. Press Ctrl+C to stop the server. If another copy is running, try `PORT=4174 npm start` on macOS or Linux. The other port has separate saves.

## Follow a trip through the code

| What you see | Where to start | What to follow |
| --- | --- | --- |
| Cover and planner | [windows.js](../previews/first-light/windows.js) · [plan.js](../previews/first-light/plan.js) | The cover opens a second page for the helm. The crew and rig choices go with you. |
| The first frame | [boot.js](../game/boot.js) · [main.js](../game/main.js) | Startup, graphics selection and the loop that steps the boat and draws the scene. |
| The coast | [basin.js](../game/basin.js) · [sea.js](../game/sea.js) · [shore](../game/shore/) | Clearance, bottom depth and the buildings and vegetation along the bank. |
| Water and light | [water.js](../game/water.js) · [sky.js](../game/sky.js) · [gpu](../game/gpu/) | Follow a change in the weather to the water surface and sky. |
| Boat and crew | [drive.js](../game/drive.js) · [boats.js](../game/boats.js) · [crew](../game/crew/) | Engine response, attachment points and character poses. |
| The throw | [shrimp.js](../game/fishing/shrimp.js) · [cast.js](../game/fishing/cast.js) · [creel.js](../game/fishing/creel.js) | The trip decides when a cast counts. The crew plays the motion and the creel keeps the catch. |
| Missions | [missions.json](../game/missions.json) · [missions.js](../game/missions/missions.js) | Course definitions, progress, finish conditions and best times. |
| Voices and saves | [calls.js](../game/audio/calls.js) · [trip-save.js](../game/trip-save.js) | Dialogue IDs map to recordings and captions. Trip state persists in browser storage. |

## Three small experiments

**Move a fishing spot.** In [pilot.js](../game/pilot.js), look for the grounds array. Fenwick Cut uses lane point 26. Try point 27 and compare the arrival angle and pole clearance. To add a practice stop, give an unused lane point a distinct name and keep the next point available for the bearing. Check the chart and auto drive at low tide. Watch for other code that uses the order of the destinations.

**Make Bean Run harder.** In [missions.json](../game/missions.json), change the first course’s `need` from 5 to 7. Leave the nine cans and finish in place. Launch from the Missions page. Cross the line with six cans, then with seven. The shipped [mission tests](../tests/missions.test.js) pin the original threshold. Restore it after the experiment or revise that expectation for your fork.

**Try a different rig.** The Montauk 17 entry in [boats.js](../game/boats.js) lists two motor ratings. Temporarily offer only the 75 and compare the planner with the boat on the water. In the [cover choices](../previews/first-light/windows-ink.js), change the same ratings list and set the stock power to 75. Run the [boat tests](../tests/boats.test.js). A new hull also needs a mould and rail in [hull.js](../game/hull.js), a shell in [montauk.js](../game/montauk.js) and crew, cooler and engine positions. Try backing it off the trailer before tuning top speed.

## Build and audio options

| Command | Result |
| --- | --- |
| `npm test` | Run the included Node tests for simulation, courses, saves and standalone behavior. |
| `npm start` | Run source on loopback with the full audio pack when present. |
| `npm run start:quiet` | Run source with timed captions and synthesized sound. |
| `npm run build:solo` | Write the full static game to `dist/solo/` with all recordings present. |
| `npm run build:quiet` | Write a recording-free copy to `dist/solo-no-recordings/`. |

The game treats the files in [recordings.mjs](../scripts/recordings.mjs) as one pack. If any recording is missing, a normal start or build also selects the recording-free mode. Use the output directory printed by the build. It leaves any earlier full build in place. A static server needs to serve the selected directory at the root of its origin. Opening index.html from disk will not load the modules correctly.

The quiet build changes the generated output only. It leaves recordings in the source tree. Both modes keep the same artwork.

## Checking a change

Run the tests, build Solo, then try a trip from the cover. Check a narrow portrait window as well as landscape. Cast and haul at Fenwick Cut, resume the trip after a reload and launch a mission. If a browser blocks something, include the browser version, viewport, steps and the first useful error when reporting it.

This edition contains the editable game and the prepared inputs its builder needs. Some comments mention the original research, capture and asset-generation tools. The snapshot omits those pipelines and the hosted services. The credits describe production of the whole game.
