# Eldermere rendering guide

[Fly to Deer Pond](http://127.0.0.1:4196/#showcase) and press **F8** for frame timings. The first line shows the renderer that is actually drawing the scene. Select **Stag showcase** or press **C** for the native-resolution Cinematic camera and **H** to hide the flight controls.

![Native WebGPU render at Deer Pond](Native.jpg)

## Controls

| Scene setting | Effect |
| --- | --- |
| Renderer | Automatic tries native WebGPU first. WebGL 2 selects the compatibility path directly. Switching renderers reloads the viewer and restarts the simulation. |
| Graphics | Auto adapts to sustained frame rate. Performance, High and Ultra use progressively larger pixel budgets. Cinematic disables adaptive resolution and uses the display’s pixel ratio up to device limits. |
| Terrain cache | Set the WebGPU virtual texture cache to 16, 32, 48, 64, 96 or 128 MiB. The default is 48 MiB. Changes take effect in flight. The preference persists where browser storage is available. |
| Pass timings | **F8** opens or closes the timing panel independently of the flight overlay. |

The page budget applies to two terrain atlases. Source maps, the terrain survey, displacement data, mesh and instance buffers, shadow maps, depth, HDR colour and frame history have separate allocations. The displayed texture payload sums one copy of each loaded static map. Mesh buffers cover indexed scene geometry and skin data. No counter in the panel represents total device memory.

Try these links from the local server. The same options work on the standalone HTML.

- [Automatic with timings](http://127.0.0.1:4196/?stats#showcase)
- [WebGPU with a 16 MiB terrain cache](http://127.0.0.1:4196/?renderer=webgpu&vt=16&stats#showcase)
- [WebGL 2 comparison](http://127.0.0.1:4196/?renderer=webgl&stats#showcase)
- [Original source images](http://127.0.0.1:4196/?textures=source&stats#showcase)
- [Prefer ETC2 on supported devices](http://127.0.0.1:4196/?textures=etc2&stats#showcase)

## What happens each frame

1. **Backend selection.** The viewer keeps the same Three.js scene graph, navigation, animal simulation and controls. The native path configures a WebGPU canvas directly, submits WGSL compute and graphics passes, and renders to HDR colour, motion and reverse-Z 32-bit floating point depth. WebGL 2 uses the existing Three.js renderer. Missing adapters and unsupported WebGPU contexts fall back to WebGL. A device loss or validation failure after the canvas has been claimed triggers one reload into WebGL. Add `strictGPU` to surface failures during native development and check the actual backend in the panel.
2. **Geometry and vegetation.** Mesh vertex and index data stay on the GPU while in use. Geometry streams into a cache when first needed and is evicted after 180 unused frames or on disposal. JavaScript still simulates animals, updates poses, manages tree batches and chooses active regions. Compute shaders select meadow plants from deterministic world-space candidates using habitat, the ground surface, trampling, weather and distance. They emit compact instance buffers and indirect draws for the camera and sun. Cinematic evaluates up to 422,400 meadow sites near the ground. This count includes rejected candidates.
3. **Visibility.** A compute pass reduces reverse-Z depth to a minimum-depth pyramid. The following frame projects conservative bounds against the previous view and checks the covered texels. The renderer bypasses history during cuts and rapid movement, and periodically refreshes visibility. Terrain, scene and plant draws use GPU-generated counts without waiting for the CPU to read them. Sun visibility has its own command lists.
4. **Texture compression.** Local Basis Universal workers transcode mipmapped KTX2 derivatives to BC, ASTC or ETC2 according to supported formats. Missing derivatives and unsupported formats fall back to original files. All source images are retained. See the [texture guide](tools/README.md) for rebuild commands, format selection, checks and credits.
5. **Virtual texturing.** The CPU requests visible tiles across 12 mip levels and tracks reuse in a rolling page table. Compute shaders bake up to 12 new pages per frame from the survey and material library. Each page contains two 128 × 128 RGBA8 tiles with borders. At 128 KiB per pair, the default budget holds 384 pages. Missing fine tiles use coarser data or the source shader while the cache fills. Teleports can briefly soften surface detail.
6. **Terrain streaming.** GPU threads select patches from nested distance bands, preserve shore detail and join edges with different resolutions. The vertex shader reconstructs each patch from shared grid indices, the survey and nearby displacement pages. This streams draw geometry from a local dataset. The island survey and material library stay resident and no network tile service is required.
7. **Motion and lighting.** Current and previous camera, object and joint transforms capture movement, including wind deformation. The temporal pass reprojects HDR history, rejects depth changes, clamps outliers using a 3 × 3 colour neighborhood and reduces accumulation during motion. View changes and resizes invalidate history. Performance mode skips temporal accumulation. The water and sky bypass opaque history to avoid trails. WebGPU draws an extra mirrored view of the nearby pond or the main water plane. The reflected view has a wider projection to cover displaced samples at the image edges. Other water uses screen-space reflections and sky fill. A tiled wave field and depth sampled from the original land survey control shoreline colour and foam. WebGL uses planar mirrors and blended shadow cascades. The two renderers can differ in reflections, lighting and foliage. Very fine foliage and specular ripples may shimmer in motion.
8. **Timings.** Native GPU timestamps use three asynchronous readback slots. WebGL uses the disjoint timer extension when available. Without timestamp support, the panel labels CPU encoding or submission time explicitly. The pass sum excludes simulation, presentation, browser scheduling and some uploads. Small passes can round to zero. Use frame rate to assess the entire application.

![Shoreline, vegetation and deer from the far bank](NativePond.jpg)

## Lighting checks

Compare [River Landing](http://127.0.0.1:4196/?cinematic#landing) at 16:00 and midnight. Visit [the bridge lantern](http://127.0.0.1:4196/?night&cinematic#lantern) to inspect the light and shadow on the ironwork. The WebGPU renderer uses separate shadow maps for close detail, the valley and the distant hills. Warm direct and reflected sunlight varies with the hour. At night the local lamp field is applied to the material before reflections and tone mapping. Frosted glass emits light, with darker glass around the edges, while the frames and posts receive light.

[Harbour Lights](http://127.0.0.1:4196/?night&cinematic#sailboat) looks across the stern of a lateen boat. The moving glass, light on the sail and timber, and soft halo all follow the local boat frame. The two sailboats carry lamps. The open rowing boat has no fixture.

![Stern lamp and reflection](HarbourLantern.jpg)

![Stonebridge lantern at night](StonebridgeLantern.jpg)

![View across the water from River Landing](RiverLanding.jpg)

## Shadow range and material detail

At low altitude the three native maps have half-widths of 52, 222 and 910 metres. Their centres sit ahead of the viewer and move in whole shadow texels. Circular blend regions keep the edges of the projections out of view. Each layer has its own list of casters. The outer projections skip objects completely covered by the inner maps. WebGL uses two layers and adds close contact shadows in Cinematic. Both renderers expand coverage as the camera climbs.

Building surfaces reuse fine stone and timber scans over the primary normal maps. The detailed layer fades as its features become too small to resolve. Packed occlusion and roughness vary the skylight and broad highlights. Look at [Stone Lane](http://127.0.0.1:4196/?cinematic#walls), [the cottage shutters](http://127.0.0.1:4196/?cinematic#windows) and the dock.

![Stonebridge masonry](AshlarDetail.jpg)

![Landing stage timbers](TimberDetail.jpg)

Tree branches, trunks and distant views share a blue-noise texture. Each level draws a complementary range of the same pixel ranks, including during shadow rendering. Distant leaves and trunks can change outline as a tree rotates into view.

## Repeatable checks

Start the server from the source directory and leave it running.

```sh
node server.mjs 4196
```

In another terminal, run the wildlife tests and transcode checks. The browser test additionally needs a WebGPU-capable Chrome installation and the optional Playwright Core package.

```sh
node --test wildlife.test.mjs
node tools/check-textures.mjs
npm install --no-save --package-lock=false --ignore-scripts --prefix tools playwright-core
node tools/check-renderer.mjs
node tools/check-tree-lod.mjs
```

The tree check isolates three existing trees through browser test overrides and measures coverage before temporal filtering. It requires the local server. The renderer check exercises a five-second 1080p frame sample, timings, cache changes, camera jumps, an odd-sized viewport, pause and resume, renderer switching and a WebGPU-disabled original-texture run. Set `ELDERMERE_BROWSER` to `msedge` for Edge. Pass the standalone document’s file URL as the first argument to test it with the network disabled.

Run `node portable.mjs` after editing the source. The standalone build embeds the original textures, compressed derivatives, decoder and viewer code. The offline package is larger because both texture sets are preserved.
