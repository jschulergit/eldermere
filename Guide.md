# Eldermere
An original island for real-time flight in a desktop browser.

## Launch

Open the standalone **Eldermere.html** in a desktop browser with hardware acceleration enabled. The viewer uses WebGPU when available and falls back to WebGL 2. This edition includes all models, code and textures and works offline.

For the source edition, extract the entire ZIP and use Node.js 20 or newer. Double-click **Launch Eldermere.cmd** on Windows, or run `node server.mjs 4196` from the extracted folder. Visit [Eldermere](http://127.0.0.1:4196/) in Chrome or Edge. The source edition's `index.html` loads separate modules and terrain files and requires the local server.

If you edit the source, run `node portable.mjs` to rebuild the standalone HTML in the same folder.

## Deer Pond in Cinematic

Click **Stag showcase** beside Guided flight or press **C** to watch the resident stag from grass height. This activates Cinematic and closes the overhead trail grid. The **V** key returns to ordinary animal tracking. In the source edition, [start at Deer Pond](http://127.0.0.1:4196/#showcase) for the opening composition. Press **H** to hide or restore the interface. The same viewpoint appears under **M → Wildlife → Deer Pond · Cinematic**.

On a fresh visit the stag rests for about 32 seconds of simulation time. He can then stand, forage or head to the water. The camera follows him. A return visit follows the live animal wherever he has moved. Reload the showcase link to restart the scene. Drag or use movement keys to leave observation mode. Hold **Z** for a slow approach.

For a wider view, choose **M → Places → Deer Pond**. Press **N** for moonlight or **T** for a ten-minute day and night cycle. Start [at dawn](http://127.0.0.1:4196/?morning#showcase) for dew. Pressing **C** selects afternoon light when automatic time is off. Your graphics preset stays in effect as you fly away. Choose **Auto** in scene settings to restore adaptive quality.

Cinematic uses the display's pixel ratio up to the device’s texture and render-target limits. Use **Scene settings → Renderer** to change backends. This reloads the island. Press **F8** for pass timings, texture payloads and live WebGPU terrain page counts. The **Terrain cache** setting adjusts the page budget in flight between 16 and 128 MiB. Its 48 MiB default covers the terrain tiles only.

The viewer carries the original textures and KTX2 derivatives. For comparison, open [the original maps](http://127.0.0.1:4196/?textures=source#showcase) or [the WebGL 2 renderer](http://127.0.0.1:4196/?renderer=webgl#showcase). See the [rendering guide](Renderer.md) and [texture pipeline](tools/README.md) for details and checks.

## First flight

Switching to another window or tab pauses rendering, guided flight and the automatic day and night cycle. They resume where you left off when the viewer regains focus. Press any movement keys again to continue flying manually.

Hold **Space** to fly toward the top of the screen. This direction follows the camera as you tilt it. Use **Q** and **E** for vertical movement relative to the ground. Press **Escape** during flight to stop and reset the camera to Crown Vale. If a panel is open, Escape closes it first.

Press **G** to follow a 108-second loop over the bridge, past the castle, across Mirror Lake and back to the windmill. Press **G** again to pause or resume, or take control with the mouse and movement keys. Press **H** to hide the interface and **F** to enter fullscreen.

| Control | Action |
| --- | --- |
| Left drag or arrow keys | Look around |
| Hold right mouse | Fly forward at 360 m/s and drag to steer. Release to return to keyboard control. |
| W, A, S, D | Fly forward, left, back and right |
| Space | Hold to move along the camera’s local up axis |
| Q / E | Descend / ascend vertically |
| Shift / Z | Fly at four times the selected cruise speed / slow down |
| Mouse wheel | Change cruising speed |
| 1 to 6 | Visit Crown Vale, Stonebridge, Millfields, Mirror Lake, the Watchtower or the island overlook |
| 7 / 8 | Enter the Priory / Great Hall |
| 9 | Hover just above the river at the landing and look through the arches of Stonebridge |
| 0 | Visit Oak Grove beside the windmill and inspect the bark and canopy at low speed |
| T | Start or pause a 10-minute day and night cycle at the current time |
| N | Toggle Night and the last daylight setting, including during a guided flight |
| M | Open the map. Choose Places, Towns, Bridges or Wildlife, or click directly on the terrain |
| V | Start watching deer, or switch to another individual of the species you are watching |
| P | Toggle the wildlife navigation grid and current routes |
| Escape | Stop flight and reset the camera to Crown Vale |
| G | Start, pause or resume the guided flight |
| H / F | Toggle the interface / fullscreen |
| ? | Show controls |

Press **7** and fly up the aisle to see the rose window, stone ribs and candlelit altar. Press **8** for a view from the keep's entrance toward the throne. Both rooms open directly onto the landscape. Back out through the doors with **S**. Ordinary flight slows near each doorway and at Oak Grove for close inspection. Hold **Z** for finer control. **Shift** and the right mouse button bypass that slowdown. Neither changes the speed set with the wheel.

Press **0** to start beside an old oak. Hold **Z** and use **A** or **D** to move sideways across the bark. Follow the trunk upward with **E** to see how the branches divide. Move beyond the grove to return to cruising speed. Use **H** to hide the interface. The local server also accepts a [direct link to Oak Grove](http://127.0.0.1:4196/#grove).

## Wildlife

Under **M → Wildlife**, choose **Portrait** for a 39° lens that follows individual animals, or **Wide follow** to use your flight lens. Select a species to find one of its residents. The camera follows the animal when it moves. The selected animal keeps its full sculpt, coat and facial animation on every graphics preset.

Press **M** and choose **Wildlife**. Select [Goat herd](http://127.0.0.1:4196/#herd) or [Deer herd](http://127.0.0.1:4196/#stags) for a view across a whole pasture. Bright dots show active animals. Dim dots mark the last positions of animals in unloaded areas. Select either kind to visit. The map lists the population of each species and the number currently active nearby.

Press **V** for an individual close-up, then press it again to switch animals. The arrows change species. **H** hides the controls. The normal observer camera is silent. In the low Cinematic view, passing herd members give the camera a little room. Use movement keys, arrow keys or a mouse drag to take control. Hold **Z** to approach slowly. When you get within about eight feet at ground level, the animal steps back just far enough to give you about ten feet of room. Other herd members keep grazing. Animals ignore feeding, hunting and social routes that would bring them closer to a nearby viewer. **Escape** returns to Crown Vale.

| Watch | What to look for |
| --- | --- |
| [Red deer](http://127.0.0.1:4196/#deer) | Stags, does and spotted fawns grazing and drinking in woodland groups and open meadows |
| [Goats](http://127.0.0.1:4196/#goat) | Horned bucks, does and kids grazing among the wildflowers and visiting ponds |
| [Red fox](http://127.0.0.1:4196/#fox) | A low stalking gait, a sprint after a rabbit, then a pounce or a pause to listen |
| [Wild rabbit](http://127.0.0.1:4196/#rabbit) | Ears raised on alert, zigzag escapes and returns to a warren |
| [Wild boar](http://127.0.0.1:4196/#boar) | Family groups rooting, taking berries or resting in mud |
| [Red squirrel](http://127.0.0.1:4196/#squirrel) | Squirrels playing, handling acorns and escaping up a tree |

The activity buttons look for [drinking](http://127.0.0.1:4196/#waterhole), [berry feeding](http://127.0.0.1:4196/#berries) and [hunting](http://127.0.0.1:4196/#pursuit). An animal may still be approaching the site or may finish while you watch. If there is no current match, the camera selects a likely animal. These are live encounters. No animal is removed after a pounce and food patches replenish implicitly.

### Reading the trail grid

Press **P** or check **Show trail grid** in Wildlife. This cuts away the nearby canopy to reveal the forest floor and raises the camera while following. In free flight you can move around the grid yourself. Green squares are passable, red squares are blocked, and muted blue marks passable terrain in a separate region. Gold lines trace current routes to diamond-shaped destinations. Resting animals have no active route. Press **P** again to restore the canopy and hide the grid. Try [a fox with the trail grid on](http://127.0.0.1:4196/?paths#pursuit).

The simulation builds a 1,025 × 1,025 navigation grid with 2.5-metre spacing from the same graded terrain used for rendering. It checks both triangles of each terrain quad, reserves space around trunks, rocks, logs, buildings and bridge approaches, then groups the remaining cells into connected regions. A* considers eight directions, penalizes elevation changes and prevents diagonal shortcuts through blocked corners. Smoothing checks every cell crossed. A blocked or over-budget search leaves the animal free to choose another goal. Access to water and bark uses short, individually checked approaches from the last safe cell.

### Nearby wildlife

The islands have 82 principal woodland territories and 59 large pastures, each with 12–18 goats or deer. Another 55 smaller groups live at meadow edges, around wet woodland and on higher slopes. Together they bring the population to 1,866 mammals. Animals choose separate grazing spots, take turns at watering sites and return to their herd. Time of day, hunger, thirst, fatigue, curiosity and nearby threats affect their decisions.

The viewer splits the world into 80-metre squares for wildlife loading. Both thresholds use the shortest distance from the camera to the section's terrain bounds. A section loads within 156 metres and stays active until you move beyond 192 metres. This leaves a 36-metre margin when you turn around near an edge or corner. Height counts too, so flying high enough lets all the wildlife sleep.

Unloaded areas retain lightweight records of positions and needs. Animals there have no active movement, pathfinding or models. Returning to a section resumes its residents. The map resets on reload. Within active sections distant animals share simplified models drawn in batches. Closer animals have individual animated skeletons. Losing focus pauses the simulation. Run `node --test wildlife.test.mjs` from the source folder to check navigation, spawning, distance limits and behavior.

## Merchant roads

Press **M** and select **Towns** or **Bridges**. Gold lines trace the merchant roads. Blue spans mark the crossings. Choose the view first, then click a numbered pin or a name. The arrows beside the location name keep the current view as you move through that list.

The eight inhabited islands have 17 gathering places connected by roads and 15 bridges. Seven tiny shoals carry navigation lights. Fountain Court surrounds the original fountain. The 16 newer squares each have a covered well. Follow the cart tracks from the paving to the cottages, workshops and fenced yards. Watch for baskets, trade colours, barrels, drying racks and smoke from the hearths.

| Start here | What to look for |
| --- | --- |
| [Redford market square](http://127.0.0.1:4196/#redford) | Wine casks and a timber inn below the mountain. Follow the road south to Redford Arches. |
| [Little Wick farmyard](http://127.0.0.1:4196/?yard#littlewick) | Sheep beside the sea. Follow the path past the well toward the two wooden crossings. |
| [Eastwatch overlook](http://127.0.0.1:4196/?above#eastwatch) | The island square and the stone approach across Eastgate. |
| [Longwater overlook](http://127.0.0.1:4196/?above#longwater) | A 133-metre stone bridge across the southern inlet. Descend over the water to fly through an arch. |
| [Little Wick after dark](http://127.0.0.1:4196/?night#littlewick) | Lanterns light the paving as the market crowd thins. |

Porters and shoppers walk and gesture in the squares. Livestock and carts are posed scenery. Trade goods identify each town's craft. There is no trading simulation. The local links above also work as query strings and fragments appended to the offline file.

## Flora

Press **M** and choose one of the eight **Flora** views. The arrows beside the viewpoint name also take you through them, starting just after Oak Grove. The links below open the local server edition. In the offline viewer, use the same names on the map.

| View | What to look for |
| --- | --- |
| [Wildflowers](http://127.0.0.1:4196/#flowers) | Lupines, lavender, cornflowers, poppies, oxeye daisies, buttercups, clover and dandelions beside the wheat and barley fields |
| [Lily Bank](http://127.0.0.1:4196/#lilies) | Pink and white water lilies, duckweed, irises, cattails, rushes and willow branches over the river |
| [Meadow Pond](http://127.0.0.1:4196/#pond) | Cattails and irises in the shallows, with the trees reflected across the water |
| [Deer Pond](http://127.0.0.1:4196/#deerpond) | A view from the lily pads toward the herd. Press **P** to see how animals walk around the water. |
| [Fireweed](http://127.0.0.1:4196/?cinematic#fireweed) | Pink spikes on a bright grassy clearing at the woodland edge. |
| [Bilberry Wood](http://127.0.0.1:4196/?cinematic#bilberry) | Fruiting bilberries, fallen timber and a shady bank. |
| [Rose Walk](http://127.0.0.1:4196/#roses) | Roses outside the Priory and a grape pergola leading to beds of vegetables, herbs and flowers. Follow the path to the red maple |
| [Orchard](http://127.0.0.1:4196/#orchard) | Apple and pear trees, fallen fruit and cottage window boxes |
| [Fallen Oak](http://127.0.0.1:4196/#woodland) | Bracket fungi, mushrooms, moss, pinecones, leaves and twigs in a clearing surrounded by foxgloves, ferns and bluebells |
| [Ivy Tower](http://127.0.0.1:4196/#ivy) | Ivy climbing the masonry, lightning-damaged trees, gorse and Scots pines |
| [Heather Ridge](http://127.0.0.1:4196/#heather) | A view across the lake from the heather and alpine starwort above the valley. Look along the ridge for junipers |
| [Thrift Point](http://127.0.0.1:4196/#coast) | Pink sea thrift and clumps of marram grass on the south coast |

Hold **Z** for a slow flight between plants. Around the woodlands, look for silver birches, spreading beeches and veteran oaks. Press **9** for a wider view of the willows and lilies from the landing.

## Village

Press **M** and choose a **Village** view. For a short flight, start at **Grape Walk**. Hold **Z** and **W** to pass under the vines between the pumpkins and flowering chives, then follow the stone path past the bean poles. Turn right at the gap in the wall to reach the road.

| View | What to look for |
| --- | --- |
| [Stone Lane](http://127.0.0.1:4196/#walls) | Ivy and small flowers growing between the weathered capstones along the hill road |
| [Flower Boxes](http://127.0.0.1:4196/#windows) | Trailing blooms beneath the cottage windows. Press **N** to see them by lantern light |
| [Kitchen Beds](http://127.0.0.1:4196/#vegetables) | Raised beds of runner beans, onions, lettuce, basil and rosemary behind the inn |
| [Grain Fields](http://127.0.0.1:4196/#grain) | A path between golden wheat and pale barley leading toward the windmill |
| [Grape Walk](http://127.0.0.1:4196/#grapes) | A timber arbor with green and purple grapes. Across the road to the right, more vines grow in rows on low trellises |
| [Priory Roses](http://127.0.0.1:4196/#rosarium) | Rose bushes flanking the church doors and climbing roses around the arch and buttresses |

## Time of day

Click **Auto** beside the clock or press **T** to run a complete 24-hour cycle in 10 real minutes. Press **T** again to pause at the current light. Try [starting with Auto on](http://127.0.0.1:4196/?auto) for a morning flight. Auto follows elapsed time, so it runs at the same speed across frame rates and continues during guided flight. It works independently of the wind, water and townsfolk animation setting.

Open **Scene settings** with the sliders button and drag **Time of day** to see the sky, shadows, village lights and water change as you drag. You can also choose Sunrise, Morning dew, High noon, Afternoon, Golden hour, Sunset or Night. Choosing a specific time pauses the clock. Check **Auto day / night** to continue from that time.

Click the moon in the toolbar or press **N** to switch to night. Click the sun or press **N** again to restore your last daytime setting. To launch after dark, use the [nighttime link](http://127.0.0.1:4196/?night) with the local server. You can also press **N** in the standalone edition.

Visit **9** for the moon and lantern reflections under Stonebridge. Open [Harbour Lights](http://127.0.0.1:4196/?night&cinematic#sailboat) to see the stern lamp move with the sailboat. Its glow falls across the lower sail, rigging and hull. Choose **M → Places → Bridge Lantern** for the close-up, or [start beside the lantern at night](http://127.0.0.1:4196/?night&cinematic#lantern). Try **3** or **0** for fireflies in the fields, or fly through the illuminated doors at **7** and **8**. The stars, cloud banks and moon render in the same directions in the sky and in the water. The moon appears larger than life for visibility. A shared volume of light around the town, keep and windmill lets hundreds of surfaces pick up the glow of nearby windows and lanterns.

## Wind and morning light

Open the [meadow at 07:15](http://127.0.0.1:4196/?morning#flowers). In the offline viewer, select **Morning dew** in Scene settings, then open the map with **M** and select **Wildflowers**. Between 06:00 and 10:00 that viewpoint faces east from the shade of the old oak. Press **H** to hide the controls.

Watch the sunlit tips of the grasses and the small reflections on the petals as a gust passes. The same gust reaches the barley, reeds and tree crowns at different times. Clear **Animate wildlife, wind, water and people** to hold the plants still while you scrub the time slider. The moisture highlights fade through the morning and disappear by 10:39.

## Graphics

Scene settings shows frame rate, render resolution, altitude, depth mode and the current graphics preset.

- **Auto** starts with a resolution budget and adjusts it using sustained frame rates. On slower systems it also reduces the cost of geometry, reflections, shadows and postprocessing.
- **High** uses detailed vegetation, reflections and ambient occlusion.
- **Ultra** extends the range of detailed vegetation and rocks and increases reflection and shadow resolution.
- **Cinematic** adds high-resolution shadows, volumetric light, a screen-space diffuse bounce, temporal antialiasing, ground displacement, detailed animals and meadow plants. The camera meters the scene and adapts to changes in brightness. Look for fine hairs along the stag’s neck, grass bending around resting animals and ripples as they drink.

Every preset uses the full model for the animal you follow and for all mammals within six metres of the camera. A large animal in the frame also gets priority when you zoom in. The detailed model stays active out to eight metres to avoid repeated switches. Performance, High and Ultra normally budget three, six and twelve detailed animals respectively, expanding that budget as needed for close encounters. Cinematic streams full coats throughout the individual animation range.
- **Performance** uses a smaller render target, draws fine plant geometry over a shorter distance and skips multisampling and the heavier postprocessing passes.

All modes try a 32-bit floating-point depth buffer. The viewer uses reversed Z when the browser also exposes clip control. Otherwise it uses standard Z, with a 24-bit fallback if the driver rejects 32-bit depth. The camera adjusts its clipping range with altitude and proximity to buildings. The browser's default canvas depth can differ from the depth buffer used to render the landscape.

## How it works

The habitat map samples terrain every five metres. It estimates sunlight from five points on the sun's path, including hill shadows and tree cover. Elevation, slope, drainage and distance from the river, lake and sea influence moisture. These values guide the choice and size of woodland trees at existing planting sites, the growth of scrub, and the distribution of meadow species. Authored gardens and landmark clearings retain their layouts. The map stays fixed through the day.

A shared wind function moves the leading edge of a gust at about 6.7 metres per second. The plant shaders use different bending weights for roots, branches, stems and tips. Transmitted light and dew highlights use the sun's colour and shadow visibility. Small glints are attached to the resting leaf surface so they stay with the plant in motion.

The GPU draws repeated trees, flowers, grasses and grain in groups of instances. Nearby fields add blades and seed heads that shrink back to the stalk as you move away. The renderer adjusts detail distances gradually when a quality preset changes. It allocates the tree batches from the densest area in range of the camera.

The 2.56 km square terrain grid has 2,049 samples on each axis, at 1.25 m intervals. Mesh tiles change detail with distance. Neighbouring edges share sample locations to keep the surface closed. All four terrain levels retain the same 42,046 triangles crossing the waterline. Submerged land is clipped from the colour and depth passes while the water shader reads the complete height field for colour and foam. The tallest peak reaches about 268 m above sea level.

The island combines original terrain, a branching tidal waterway, a lake, outlying islets, a medieval town, a hilltop citadel and a ruined tower. More than 20,000 trees use detailed branch meshes nearby and views rendered from those same trees in the distance. The renderer combines slope-based terrain materials, wind animation, reflected scenery, depth-dependent water colour, shoreline foam, drifting mist and cloud shadows. High and Ultra use an HDR pass with screen-space ambient occlusion, glow and atmospheric scattering.

Each of the 16 tree forms has four levels of detail. Close trees have sculpted trunk ridges, spreading roots, collars at branch junctions, folded leaves and needle sprays. The wood uses scanned colour, tangent-space normals, height, ambient occlusion and roughness maps. The shader follows the curve of each limb, traces the depth of bark cracks near the camera and blends the parent trunk texture into the base of the branch. Foliage combines layered cutouts and curved, individually modelled leaves. Near and middle tree models overlap and fade using complementary per-pixel masks. The distant crowns blend between viewing angles.

The Priory and Great Hall have furnished interiors. The other buildings are exterior models. The free camera follows terrain, water and interior floor limits and can pass through walls, trees, furniture and rocks. The sea, tidal channels and lake share a common water level.

## References and credits

The moon uses the LROC colour map from NASA’s [CGI Moon Kit](https://science.nasa.gov/svs/cgi-moon-kit/), visualized by Ernie Wright at NASA’s Scientific Visualization Studio with data from NASA, GSFC and Arizona State University. The star field is procedural.

Eldermere has its own layout, models, roads, terrain and artwork. The setting was informed by the training settlement, port and ruined town described in the official [New Haven guide](https://uo.com/wiki/ultima-online-wiki/world/cities-and-towns/cities-and-towns-new-haven/), the farmland in [Ocllo](https://uo.com/wiki/ultima-online-wiki/world/cities-and-towns/cities-and-towns-ocllo/) and the hilly fishing island and inland sea in [UOGuide](https://www.uoguide.com/Ocllo). It contains no extracted Ultima Online terrain, characters or client assets.

The forest floor includes [Tree Stump 01](https://polyhaven.com/a/tree_stump_01) and [Dead Tree Trunk](https://polyhaven.com/a/dead_tree_trunk) by Rob Tuytel and [Bark Debris 01](https://polyhaven.com/a/bark_debris_01) photographed by Greg Zaal and modeled by Jenelle van Heerden. These [Poly Haven CC0](https://polyhaven.com/license) scans use local mesh buffers and compressed colour, OpenGL normal, occlusion and roughness maps. The deer, other animals and coat textures were created for Eldermere. The packed earth surface atlas combines material details from the terrain set below.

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
