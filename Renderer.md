# Eldermere rendering guide

[Fly to Deer Pond](http://127.0.0.1:4196/#showcase) and press **F8** for frame timings. The first line shows the renderer that is actually drawing the scene. Select **Stag showcase** or press **C** for the native-resolution Cinematic camera and **H** to hide the flight controls.

![Native WebGPU render at Deer Pond](Native.jpg)

## Controls

| Scene setting | Effect |
| --- | --- |
| Renderer | Automatic tries native WebGPU first. WebGL 2 selects the compatibility path directly. Switching renderers carries the selected destination or free-flight camera and graphics preset across a reload. The simulation restarts. |
| Graphics | Auto adapts to sustained frame rate. Performance, High and Ultra use progressively larger pixel budgets. Cinematic disables adaptive resolution and uses the display’s pixel ratio up to device limits. |
| Terrain cache | Set the WebGPU virtual texture cache to 16, 32, 48, 64, 96 or 128 MiB. The default is 48 MiB. Changes take effect in flight. The preference persists where browser storage is available. |
| Pass timings | **F8** starts and stops per-pass timing. Closing the panel stops new timing queries and ignores late results. Auto resolution and the normal frame counter keep running. |

The page budget applies to two terrain atlases. Source maps, the terrain survey, displacement data, mesh and instance buffers, shadow maps, depth, HDR colour and frame history have separate allocations. The displayed texture payload sums one copy of each loaded static map. Mesh buffers cover indexed scene geometry and skin data. No counter in the panel represents total device memory.

Try these links from the local server. The same options work on the standalone HTML.

- [Automatic with timings](http://127.0.0.1:4196/?stats#showcase)
- [WebGPU with a 16 MiB terrain cache](http://127.0.0.1:4196/?renderer=webgpu&vt=16&stats#showcase)
- [WebGL 2 comparison](http://127.0.0.1:4196/?renderer=webgl&stats#showcase)
- [Original source images](http://127.0.0.1:4196/?textures=source&stats#showcase)
- [Prefer ETC2 on supported devices](http://127.0.0.1:4196/?textures=etc2&stats#showcase)

## What happens each frame

1. **Backend selection.** The viewer keeps the same Three.js scene graph, navigation, animal simulation and controls. The native path configures a WebGPU canvas directly, submits WGSL compute and graphics passes, and renders to HDR colour, motion and reverse-Z 32-bit floating point depth. WebGL 2 uses the existing Three.js renderer. Missing adapters and unsupported WebGPU contexts fall back to WebGL. A device loss or validation failure after the canvas has been claimed triggers one reload into WebGL. Add `strictGPU` to surface failures during native development and check the actual backend in the panel.
2. **Geometry and vegetation.** Mesh vertex and index data stay on the GPU while in use. Geometry streams into a cache when first needed and is evicted after 180 unused frames or on disposal. JavaScript still simulates animals, updates poses, manages tree batches and chooses active regions. Compute shaders select meadow plants from deterministic world-space candidates using habitat, the ground surface, trampling, weather and distance. They emit compact instance buffers and indirect draws for the camera and sun. Cinematic evaluates 422,400 lattice sites near the ground, plus up to 88,320 candidates in locally seeded wildflower and seed-head colonies. These counts include rejected candidates. A shared habitat survey supplies both renderers with colony positions, wet banks and feeding grounds. Individual stems can differ between renderers.
3. **Visibility.** A compute pass reduces reverse-Z depth to a minimum-depth pyramid. The following frame projects conservative bounds against the previous view and checks the covered texels. The renderer bypasses history during cuts and rapid movement, and periodically refreshes visibility. Terrain, scene and plant draws use GPU-generated counts without waiting for the CPU to read them. Sun visibility has its own command lists.
4. **Texture compression.** Local Basis Universal workers transcode mipmapped KTX2 derivatives to BC, ASTC or ETC2 according to supported formats. Missing derivatives and unsupported formats fall back to original files. All source images are retained. See the [texture guide](tools/README.md) for rebuild commands, format selection, checks and credits.
5. **Virtual texturing.** The CPU requests visible tiles across 12 mip levels and tracks reuse in a rolling page table. Compute shaders bake up to 12 new pages per frame from the survey and material library. Each page contains two 128 × 128 RGBA8 tiles with borders. At 128 KiB per pair, the default budget holds 384 pages. Missing fine tiles use coarser data or the source shader while the cache fills. Teleports can briefly soften surface detail.
6. **Terrain streaming.** GPU threads select patches from nested distance bands, preserve shore detail and join edges with different resolutions. The vertex shader reconstructs each patch from shared grid indices, the survey and nearby displacement pages. This streams draw geometry from a local dataset. The island survey and material library stay resident and no network tile service is required.
7. **Motion and lighting.** Current and previous camera, object and joint transforms capture movement, including wind deformation. The main and reflected views use fixed pixel centres. A directional filter smooths high-contrast edges and isolated foliage samples before the temporal pass reprojects HDR history, rejects depth changes, clamps outliers using a 3 × 3 colour neighborhood and reduces accumulation during motion. View changes and resizes invalidate history. Performance mode skips temporal accumulation. The water and sky bypass opaque history to avoid trails. Both renderers keep river and sea reflections independent from nearby ponds. WebGPU uses a wider reflected projection to cover displaced samples at the image edges. A tiled wave field and depth sampled from the original land survey control shoreline colour and foam. The two renderers can differ in reflections, lighting and foliage. Very fine foliage and specular ripples may shimmer in motion.
8. **Timings.** Native GPU timestamps use three asynchronous readback slots. WebGL uses the disjoint timer extension when available. Without timestamp support, the panel labels CPU encoding or submission time explicitly. The pass sum excludes simulation, presentation, browser scheduling and some uploads. Small passes can round to zero. Use frame rate to assess the entire application.

![Shoreline, vegetation and deer from the far bank](NativePond.jpg)

## What stays in memory

The WebGPU renderer uploads the horizon forest once, reuses flag and trail buffers, and keeps separate draw lists for the camera, water and sun. A previous-frame depth test uses the projection that wrote the depth. During a resize, each shadow map survives if its own resolution stays the same. Scene colour temporarily occupies the next history slot until lighting finishes, saving one full-size HDR image.

Both renderers use indexed building faces and the same deterministic pond and relief calculations. A worker prepares likely ground tiles ahead of the camera. The renderer immediately builds any missing tile needed for the current frame. Only the current set goes into the wrapped lookup table, even when returning to an earlier location. Native terrain skips WebGL-only geometry and tree attributes, shares the post-occlusion biome survey and uses compatible texture-array layers directly. Native uploads release consumed compressed mip data. A device recovery reloads the scene from the original package.

| Resource | Retention rule |
| --- | --- |
| Native scene meshes | Keep all current meshes. Evict unused meshes after 180 frames or sooner when idle buffers exceed 64 MiB. |
| Detailed animal coats | Build from the complete animal seed. Keep active coats pinned. Reuse identical indices and keep up to 48 MiB of idle geometry, including prefetched coats. |
| Village residents | Keep the current crew and up to two recently visited crews. |
| WebGL Cinematic meadow | Release dormant staging after eight seconds on another preset. Restore the saved ground heights and seeded rows when returning. Re-entry can cost a frame. |
| Local and standalone assets | The local server revalidates unchanged files. The standalone viewer releases consumed image pairs and retains deferred assets until needed. Both source and KTX2 files remain in the distribution. |

## Performance checks against 069fa58

These are samples from one machine running Chrome at 1920 × 1080 in Cinematic. Rerun on the target hardware. The browser memory counter covers main-page backing stores. GPU buffer counts exclude textures and driver allocations. Active herd sizes vary with elapsed time and travel.

| Measurement | Before | After |
| --- | ---: | ---: |
| WebGPU median frame-script time at Deer Pond, instrumented | 12.0 ms | 5.7 ms |
| WebGPU average buffer writes per frame there, including streaming | 5.06 MiB | 1.52 MiB |
| WebGPU main-page backing stores after three circuits and settling | 905 MiB | 714 MiB |
| Native mesh buffers immediately after the second return | 397 MiB | 283 MiB |
| Native mesh buffers after settling at Deer Pond | 157 MiB | 284 MiB |
| WebGL main-page backing stores after settling | 962 MiB | 1,044 MiB |
| WebGPU median / 95th percentile frame interval at Deer Pond | 26.7 / 53.2 ms | 26.6 / 40.0 ms |
| WebGL median / 95th percentile frame interval at Deer Pond | 26.6 / 26.8 ms | 26.6 / 26.8 ms |

Fixing seed collisions increases active herd memory. The old cache gave some different animals the same coat. The idle budgets leave those live animals at full detail. Fast travel can still hitch during compilation and cold builds. The worst frame on one 90-frame flight went from 414 to 267 ms on WebGPU and from 387 to 440 ms on WebGL. These flights cover different distances because they run for a fixed frame count.

Across 16 fixed-camera comparisons on the two renderers, the largest mean absolute RGB channel difference was 0.262 on a 0–255 scale. The detailed coats can differ where animals previously used another animal’s seed. The specialized shadow pass matched all 30,408,704 depth samples but gave no consistent timing gain in two runs. The production renderer keeps the existing shadow shaders, cascades and update rates.

## Lighting checks

At the [Eastwatch chimney at midnight](http://127.0.0.1:4196/?night&cinematic&flight=1197.60022,22.77858,-432.34579,-0.04428,-0.91105,58), follow the smoke from the roof across the ocean horizon. WebGPU blends the plume after water and sky in the same HDR pass. Roofs and trees still block it, and the water intersection test uses the same shoreline cells as the visible ponds. WebGL draws smoke after the depth-writing water surfaces.

At [Longwater at midnight](http://127.0.0.1:4196/?night&cinematic&flight=-169.04,47.32,796.86,-0.305258,0.20944,58), turn left and right. The arches should stay reflected as Deer Pond comes into view. Each nearby pond can have its own reflected camera, up to two at once. This covers the closest pairs on the current island. WebGPU fades pond mirrors to screen-space reflections and sky lighting from 48 to 58 metres. WebGL blends to environmental lighting from 26 to 48 metres. Distant ponds require no additional scene renders.

Compare [River Landing](http://127.0.0.1:4196/?cinematic#landing) at 16:00 and midnight. Visit [the bridge lantern](http://127.0.0.1:4196/?night&cinematic#lantern) to inspect the light and shadow on the ironwork. The WebGPU renderer uses separate shadow maps for close detail, the valley and the distant hills. Warm direct and reflected sunlight varies with the hour. At night, look down at [Lantern Walk](http://127.0.0.1:4196/?night&cinematic#lamplit) to see highlights along the edges of the paving.

Both renderers look up the lights that reach each five-metre square of the island. Each source uses its own direction, distance and range, the final mapped normal and the surface roughness. Two lanterns can illuminate the same brick from opposite sides. The light grid also feeds the reflection pass. These lights do not cast individual shadow maps. Frosted glass emits light while the frames and posts stay dark.

![Lamp light grazing the walkway](LanternWalk.jpg)

[Salt Lights](http://127.0.0.1:4196/?night&cinematic#saltlights) looks across the water toward Salt Crossing. Fly closer to see the distant points resolve into individual lanterns. From 28 to 105 metres both renderers blend the nearby glass halo into a bright core and a soft amber glow sized for the screen. Lit windows keep a smaller, dimmer glow when distant buildings switch to simpler geometry. The lights fade in haze, respect the depth buffer and reflect in the water. The exposure and the light falling on nearby surfaces stay the same.

![Salt Crossing and its reflections at midnight](SaltLights.jpg)

At [River Bend](http://127.0.0.1:4196/?night&cinematic#riverbend), look just below the wooded bank to the right of Stonebridge. The bridge lights should shimmer over the open channel and the near bank should stay dark. A ripple can shift the reflected view far enough that the ray crosses the water plane inside the bank. The reflection camera draws both sides of the ground so the far side of that bank blocks light from the town. Reflected lantern halos also test the route from the camera to the water and from the water to the lamp against terrain heights. This keeps the edges of a hidden glow from spilling past the bank. The main camera and shadow maps still cull back faces.

[Harbour Lights](http://127.0.0.1:4196/?night&cinematic#sailboat) looks across the stern of a lateen boat. The moving glass, light on the sail and timber, and soft halo all follow the local boat frame. Both sailboats update their lamp positions every frame. The open rowing boat has no fixture.

![Stern lamp and reflection](HarbourLantern.jpg)

![Stonebridge lantern at night](StonebridgeLantern.jpg)

![View across the water from River Landing](RiverLanding.jpg)

## Shadow range and material detail

At low altitude the three native maps have half-widths of 52, 222 and 910 metres. Their centres sit ahead of the viewer and move in whole shadow texels. Circular blend regions keep the edges of the projections out of view. Each layer has its own list of casters. The outer projections skip objects completely covered by the inner maps. WebGL uses two layers and adds close contact shadows in Cinematic. Both renderers expand coverage as the camera climbs.

Building surfaces reuse fine stone and timber scans over the primary normal maps. The detailed layer fades as its features become too small to resolve. Packed occlusion and roughness vary the skylight and broad highlights. Look at [Stone Lane](http://127.0.0.1:4196/?cinematic#walls), [the cottage shutters](http://127.0.0.1:4196/?cinematic#windows) and the dock.

![Stonebridge masonry](AshlarDetail.jpg)

![Landing stage timbers](TimberDetail.jpg)

### Surface close-ups

- At [River Pine](http://127.0.0.1:4196/?cinematic#riverpine), set the time to 16:00 and watch the light move across the bark. Pine, oak and cherry use their own scan sizes and normal strengths. A second, finer layer follows the grain. Nearby trunks also use the height scan to shift the surface detail as the camera moves.
- At [Roadside](http://127.0.0.1:4196/?cinematic#roadside), try 10:30. The gravel and grass normals blend across the verge. At close range the viewer traces the height of the surface in the original scans. The same offset positions the colour, normal and cavity shading. Switch to 15:00 to see the verge in shadow. The wheel tracks flatten the gravel and the raised strip between them carries patches of turf.
- At [Bridge Paving](http://127.0.0.1:4196/?cinematic#paving), look along the deck at 16:00. The paving uses the scanned blocks’ cavity map to shape the worn edges of the stones and simulate mortar recessed by up to 27 mm. The effect fades at a distance and leaves the collision surface unchanged.

Compare the same view with [normal mapping disabled for the test](TrunkFlat.jpg) and [normal mapping enabled](TrunkDetail.jpg). Both captures use the same lighting, bark colour and height map.

![Afternoon light on pine bark](TrunkDetail.jpg)

![Grass and gravel at the road edge](RoadDetail.jpg)

![Stonebridge deck](BridgePaving.jpg)

Tree branches, trunks and distant views share a blue-noise texture. Each level draws a complementary range of the same pixel ranks, including during shadow rendering. Distant leaves and trunks can change outline as a tree rotates into view.

From [Castle Shore](http://127.0.0.1:4196/?cinematic#castleshore), check the tower roofs and the treeline against the sky. Press **N** to see the windows and their reflections. With animation paused and the camera still, the silhouettes should stay in place across frames.

## Repeatable checks

Start the server from the source directory and leave it running.

```sh
node server.mjs 4196
```

In another terminal, run the wildlife tests and transcode checks. The browser test additionally needs a WebGPU-capable Chrome installation and the optional Playwright Core package.

```sh
node --test wildlife.test.mjs coat.test.mjs
node tools/check-relief.mjs
node tools/check-textures.mjs
npm install --no-save --package-lock=false --ignore-scripts --prefix tools playwright-core
node tools/check-renderer.mjs
node tools/check-background.mjs
node tools/check-longwater.mjs
node tools/check-smoke.mjs
node tools/check-stability.mjs
node tools/check-tree-lod.mjs
node tools/check-resources.mjs
node tools/check-wildlife.mjs
node tools/check-fauna-lod.mjs
```

The stability check holds the scene still at Castle Shore while rendering 17 consecutive frames at 16:00 and midnight. It measures changes in the roofs, trees and water on WebGPU and WebGL2. The tree check isolates three existing trees through browser test overrides and measures coverage before temporal filtering. It requires the local server. The renderer check exercises a five-second 1080p frame sample, timings, cache changes, camera jumps, right-button flight, an odd-sized viewport, pause and resume, renderer switching and a WebGPU-disabled original-texture run. Set `ELDERMERE_BROWSER` to `msedge` for Edge. Pass the standalone document’s file URL as the first argument to test it with the network disabled.

The resource and fauna LOD checks require the local server. They instrument only the test page. The resource check covers the two terrain round trips, prior clip planes, hidden queries, uploads, shadows and renderer handoff. The wildlife check accepts a standalone file URL and verifies real worker output in addition to close views.

Run `node portable.mjs` after editing the source. The standalone build embeds the original textures, compressed derivatives, decoder and viewer code. The offline package is larger because both texture sets are preserved.
