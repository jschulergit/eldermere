# Eldermere
An original island for real-time flight in a desktop browser.

## Launch

Open the standalone **Eldermere.html** in a desktop browser with WebGL 2 and hardware acceleration enabled. This edition includes all models, code and textures and works offline.

For the source edition, extract the entire ZIP and use Node.js 20 or newer. Double-click **Launch Eldermere.cmd** on Windows, or run `node server.mjs 4196` from the extracted folder. Visit [Eldermere](http://127.0.0.1:4196/) in Chrome or Edge. The source edition's `index.html` loads separate modules and terrain files and requires the local server.

If you edit the source, run `node portable.mjs` to rebuild the standalone HTML in the same folder.

## First flight

Hold **Space** to fly toward the top of the screen. This direction follows the camera as you tilt it. Use **Q** and **E** for vertical movement relative to the ground. Press **Escape** during flight to stop and reset the camera to Crown Vale. If a panel is open, Escape closes it first.

Press **G** to follow a 108-second loop over the bridge, past the castle, across Mirror Lake and back to the windmill. Press **G** again to pause or resume, or take control with the mouse and movement keys. Press **H** to hide the interface and **F** to enter fullscreen.

| Control | Action |
| --- | --- |
| Drag the scene or use arrow keys | Look around |
| W, A, S, D | Fly forward, left, back and right |
| Space | Hold to move along the camera’s local up axis |
| Q / E | Descend / ascend vertically |
| Shift / Z | Hold to accelerate / slow down |
| Mouse wheel | Change cruising speed |
| 1 to 6 | Visit Crown Vale, Stonebridge, Millfields, Mirror Lake, the Watchtower or the island overlook |
| 7 / 8 | Enter the Priory / Great Hall |
| 9 | Hover just above the river at the landing and look through the arches of Stonebridge |
| 0 | Visit Oak Grove beside the windmill and inspect the bark and canopy at low speed |
| T | Start or pause a 10-minute day and night cycle at the current time |
| N | Toggle Night and the last daylight setting, including during a guided flight |
| M | Open the map. Click a label for a composed view or the terrain to fly over that location |
| Escape | Stop flight and reset the camera to Crown Vale |
| G | Start, pause or resume the guided flight |
| H / F | Toggle the interface / fullscreen |
| ? | Show controls |

Press **7** and fly up the aisle to see the rose window, stone ribs and candlelit altar. Press **8** for a view from the keep's entrance toward the throne. Both rooms open directly onto the landscape. Back out through the doors with **S**. Flight slows near each doorway for close inspection. Hold **Z** for finer control or **Shift** to accelerate.

Press **0** to start beside an old oak. Hold **Z** and use **A** or **D** to move sideways across the bark. Follow the trunk upward with **E** to see how the branches divide. Move beyond the grove to return to cruising speed. Use **H** to hide the interface. The local server also accepts a [direct link to Oak Grove](http://127.0.0.1:4196/#grove).

## Time of day

Click **Auto** beside the clock or press **T** to run a complete 24-hour cycle in 10 real minutes. Press **T** again to pause at the current light. Try [starting with Auto on](http://127.0.0.1:4196/?auto) for a morning flight. Auto follows elapsed time, so it runs at the same speed across frame rates and continues during guided flight. It works independently of the wind and water animation setting.

Open **Scene settings** with the sliders button and drag **Time of day** to see the sky, shadows, village lights and water change as you drag. You can also choose Sunrise, High noon, Afternoon, Golden hour, Sunset or Night. Choosing a specific time pauses the clock. Check **Auto day / night** to continue from that time.

Click the moon in the toolbar or press **N** to switch to night. Click the sun or press **N** again to restore your last daytime setting. To launch after dark, use the [nighttime link](http://127.0.0.1:4196/?night) with the local server. You can also press **N** in the standalone edition.

Visit **9** for the moon and lantern reflections under Stonebridge. Try **3** or **0** for fireflies in the fields, or fly through the illuminated doors at **7** and **8**. The stars, cloud banks and moon render in the same directions in the sky and in the water. The moon appears larger than life for visibility. A shared volume of light around the town, keep and windmill lets hundreds of surfaces pick up the glow of nearby windows and lanterns.

## Graphics

Scene settings shows frame rate, render resolution, altitude, depth mode and the current graphics preset.

- **Auto** starts with a resolution budget and adjusts it using sustained frame rates. On slower systems it also reduces the cost of geometry, reflections, shadows and postprocessing.
- **High** uses detailed vegetation, reflections and ambient occlusion.
- **Ultra** extends the range of tree and rock geometry and increases reflection and shadow resolution.
- **Performance** uses a smaller render target and skips multisampling and the heavier postprocessing passes.

All modes try a 32-bit floating-point depth buffer. The viewer uses reversed Z when the browser also exposes clip control. Otherwise it uses standard Z, with a 24-bit fallback if the driver rejects 32-bit depth. The camera adjusts its clipping range with altitude and proximity to buildings. The browser's default canvas depth can differ from the depth buffer used to render the landscape.

## How it works

The 2.56 km square terrain grid has 2,049 samples on each axis, at 1.25 m intervals. Mesh tiles change detail with distance. Neighbouring edges share sample locations to keep the surface closed. All four terrain levels retain the same 42,046 triangles crossing the waterline. Submerged land is clipped from the colour and depth passes while the water shader reads the complete height field for colour and foam. The tallest peak reaches about 268 m above sea level.

The island combines original terrain, a branching tidal waterway, a lake, outlying islets, a medieval town, a hilltop citadel and a ruined tower. More than 20,000 trees use detailed branch meshes nearby and views rendered from those same trees in the distance. The renderer combines slope-based terrain materials, wind animation, reflected scenery, depth-dependent water colour, shoreline foam, drifting mist and cloud shadows. High and Ultra use an HDR pass with screen-space ambient occlusion, glow and atmospheric scattering.

Each of the 16 tree forms has four levels of detail. Close trees have sculpted trunk ridges, spreading roots, collars at branch junctions, folded leaves and needle sprays. The wood uses scanned colour, tangent-space normals, height, ambient occlusion and roughness maps. The shader follows the curve of each limb, traces the depth of bark cracks near the camera and blends the parent trunk texture into the base of the branch. Foliage combines layered cutouts and curved, individually modelled leaves. Near and middle tree models overlap and fade using complementary per-pixel masks. The distant crowns blend between viewing angles.

The Priory and Great Hall have furnished interiors. The other buildings are exterior models. The free camera follows terrain, water and interior floor limits and can pass through walls, trees, furniture and rocks. The sea, tidal channels and lake share a common water level.

## References and credits

The moon uses the LROC colour map from NASA’s [CGI Moon Kit](https://science.nasa.gov/svs/cgi-moon-kit/), visualized by Ernie Wright at NASA’s Scientific Visualization Studio with data from NASA, GSFC and Arizona State University. The star field is procedural.

Eldermere has its own layout, models, roads, terrain and artwork. The setting was informed by the training settlement, port and ruined town described in the official [New Haven guide](https://uo.com/wiki/ultima-online-wiki/world/cities-and-towns/cities-and-towns-new-haven/), the farmland in [Ocllo](https://uo.com/wiki/ultima-online-wiki/world/cities-and-towns/cities-and-towns-ocllo/) and the hilly fishing island and inland sea in [UOGuide](https://www.uoguide.com/Ocllo). It contains no extracted Ultima Online terrain, characters or client assets.

The following images are from [Poly Haven](https://polyhaven.com/license) under CC0. The terrain and architecture use locally compressed colour, normal and surface maps. The sky uses an encoded upper hemisphere of the original lighting panorama. The tree atlases, Priory textures, stained glass and heraldry were made for Eldermere.

- [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest
- [Leafy Grass](https://polyhaven.com/a/leafy_grass) by Charlotte Baglioni
- [Jolcham Oak Bark 01](https://polyhaven.com/a/jolcham_oak_bark_01) by Charlotte Baglioni
- [Pine Bark](https://polyhaven.com/a/pine_bark) by Dimitrios Savva
- [Sakura Bark](https://polyhaven.com/a/sakura_bark) by Charlotte Baglioni
- [Seaside Rock](https://polyhaven.com/a/seaside_rock) by Dimitrios Savva
- [Rock Ground](https://polyhaven.com/a/rock_ground) by Rob Tuytel
- [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock)
- [Coast Sand Rocks 02](https://polyhaven.com/a/coast_sand_rocks_02)
- [Stone Brick Wall 001](https://polyhaven.com/a/stone_brick_wall_001)
- [Rough Wood](https://polyhaven.com/a/rough_wood)
- [Roof Slates 03](https://polyhaven.com/a/roof_slates_03)
- [Roof Tiles](https://polyhaven.com/a/roof_tiles)
- [Worn Mossy Plasterwall](https://polyhaven.com/a/worn_mossy_plasterwall)
- [Patterned Slate Tiles](https://polyhaven.com/a/patterned_slate_tiles)
- [Cobblestone Pavement](https://polyhaven.com/a/cobblestone_pavement)

The viewer includes [Three.js r180](https://github.com/mrdoob/three.js/tree/r180). Its MIT licence is included in the lib folder.
