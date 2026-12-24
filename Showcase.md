# Deer Pond and the island wildlife

The six [wildlife views](Guide.md#wildlife) use the same tracking, terrain contact and coat detail throughout the island. Visit the [western stag](http://127.0.0.1:4196/?cinematic#deer) and [goat pasture](http://127.0.0.1:4196/?cinematic#goat), then use **V** to follow another individual. **C** returns to Deer Pond.

The 55 smaller habitats in `wildMargins.js` extend the population by 139 animals. They use existing reachable water, food, tree cover and paths. A terrain survey visited every new group and checked 116,699 simulated movement steps for water and blocked cells. The main woodland, pasture and pond layouts remain in place.

The comparison image sets the visual target for a live, flyable meadow. Keep the existing island, simulation, input and time controls. The pre-showcase restore point on main is b44c53f.

## Work sequence

1. Stage a wildlife observation point beside Deer Pond. Compose a low three-quarter view with a resting stag, a grazing herd, layered wildflowers, broken tree silhouettes and distant ridges. Take an equivalent frame before and after each major art pass.
2. Rebuild animal surfaces, silhouettes and motion. Start with red deer, then cover the other five species. Include age and sex variants, natural markings, anatomical transitions, coat direction and guard hairs, translucent ears, eyes, noses, antler detail, gait and ground contact. Check grazing, drinking, climbing, rest and escape.
3. Grow the meadow in height and in depth. Combine fine curved blades, ragged oats, seed heads, dry litter, multiple flower forms and dry/green populations. Target 20 grass forms, 30 flower forms, 10–20× density nearby and 150–250 m of cover. Couple wind, dew, trampling, resting and feeding to the same terrain and animal positions.
4. Refine the ground in distance bands from centimetres to the original 1.25 m grid. Stream displaced surfaces, natural materials, wet silt, embedded stones, tracks, eroded banks and tree roots. Recheck shorelines and dry drinking approaches.
5. Strengthen the forest foreground with scanned bark, branching, leaf groups, growth variation, lichen, moss, saplings, deadwood, vines and exposed roots. Add pollen, insects, butterflies, webs, litter, mushrooms, dust, dew and ripples at drinking sites.
6. Render the meadow with shadow cascades, local contact, diffuse bounce, light transmission, volumetric light, aerial perspective, water reflections and measured exposure. Keep sun, moon and cloud behavior continuous over the full day.
7. Add a native-resolution Cinematic preset, GPU computation for vegetation, occlusion and wind, streamed detail, and temporal reconstruction. Preserve WebGL rendering and a fallback when WebGPU is unavailable.
8. Test the running scene in Chrome and the offline build in Edge. Inspect multiple elevations, lighting, scene cuts, animal close-ups and motion. Verify the pond and A* simulation, older presets, lost focus and the packaged sources. Document the implementation and outstanding differences from the target.

## Implementation notes

| Area | What to look for | Source |
| --- | --- | --- |
| Observation | A low 35° view keeps focus on the stag and follows it as it leaves its bed. Use **C** to join it and **H** to hide the interface. The regular map stop gives a wide view over the water. | `pilot.js`, `wildwood.js` |
| Wildlife | Sculpted coats, articulated legs, wet eyes, muzzles and individual ear shapes. Detailed animals share a 4K fibre texture. Guard hairs and leg placement follow the skeleton and terrain. | `hart.js`, `fieldCoats.js`, `fieldFeatures.js`, `pelage.js`, `beasts.js` |
| Meadow | 24 grass forms and 36 wildflower forms in mixed drifts, four seed head types, fine fallen straw and eight overlapping distance bands. Cover reaches about 217 m. Look for grazing gaps, disturbed blades and recovering trails. | `prairie.js`, `meadowDrifts.js`, `pasturePlants.js`, `swardTracks.js` |
| Ground | Near the eye the renderer subdivides the original 1.25 m cells as finely as 3.9 cm. Shared edges join adjacent resolutions. Wet banks, stones, root details and hoof marks use the same terrain coordinates. | `relief.js`, `scree.js`, `terrain.js`, `spoor.js` |
| Woodland | Saplings and broken crowns at woodland edges. Ferns, wild garlic, bilberries and fireweed grow in groups selected for the local light, moisture and slope. Look for mushrooms and moss on fallen timber. | `woodlandEdge.js`, `woodlandFlora.js`, `forest.js`, `underwood.js`, `fallen.js` |
| Small motion | Bees and butterflies visit blooms as fine pollen lifts from the grass. Morning light catches dew and webs. Hooves kick up dust on dry ground and drinking sends rings across the water. | `nectar.js`, `foliage.js`, `spoor.js`, `water.js` |
| Light | Contact shading, transmission, screen-space bounce, sunlight scattering and metered exposure. WebGPU uses a stabilized sun map and a mirrored view for nearby water with screen-space and sky fallback. WebGL 2 retains cascades and planar mirrors. | `gpuPost.js`, `gpuWater.js`, `sunShadows.js`, `optics.js`, `daylight.js` |
| Rendering | WebGPU computes vegetation, screens bounds against hierarchical depth, emits indirect draws and reprojects motion into HDR history. Terrain patches share a 12-level virtual texture cache. WebGL 2 remains available. Both backends support compressed maps. | `gpuNative.js`, `gpuPrairie.js`, `gpuTerrain.js`, `gpuScene.js`, `textures.js` |

## Checks on this build

- At the nearest range the five new green grass bands offer about 1,042 potential blades per square metre. The original three bands offer about 91. Each figure comes from the number of candidate tufts per tile times the number of blades per tuft, before soil, paths, distance or trampling reduce visible density.
- All 46 base meadow meshes passed index and finite-coordinate checks. The grass contact map retained a trail after the animal moved and recovered after the animal left.
- The six species passed 288 pose checks across both model sets, including joint bounds and sloped ground. Nine navigation and wildlife tests passed. Run `node --test wildlife.test.mjs` in the source folder to repeat them.
- The island survey checked 65 ponds and 625 routes. Across 4,009,853 simulated animal steps, no bodies entered the water or crossed blocked cells.
- The browser test samples five seconds at 1920 × 1080 and separately reports the time spent drawing reflections and shadows. Timings vary with hardware, browser, camera and display refresh. See the [rendering guide](Renderer.md) for the repeatable check, cache limits and backend differences.

## Constraints

The animal meshes and motion are original procedural work. The scanned models are forest debris. Fine hair, thin leaves and quickly changing silhouettes can shimmer in motion. Other herd members give the low tracking camera room, but they can cross the sightline. The diffuse bounce and secondary water reflections depend on what is on screen. A per-frame mirror supplies nearby reflections of the surrounding landscape.

Cinematic has no adaptive resolution budget. Its shadows trade distant coverage for finer local samples. WebGPU draws a stabilized sun map every frame. The WebGL far cascade can reuse two frames between updates while the near one follows the animals every frame. Asset variation and distance bands control distribution, so grass density varies with the site and the height of the camera.

To repeat the opening shot, launch [Deer Pond](http://127.0.0.1:4196/#showcase) in a fresh tab. See the [guide](Guide.md) for controls, graphics modes and asset credits.
