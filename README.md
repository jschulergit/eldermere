# Eldermere

Fly over a medieval archipelago in a desktop browser. Follow the merchant roads through 17 towns, cross 15 bridges, explore the Priory and Great Hall, or watch the harbours light up at dusk.

![Sunset over the river and hilltop keep at Crown Vale](Sunset.jpg)

## Run locally

Use Node.js 20 or newer and a hardware-accelerated browser with WebGPU or WebGL 2. The repository includes Three.js and all the scene assets. No package installation is needed.

From the repository root, run

```sh
node server.mjs 4196
```

Open [Eldermere](http://127.0.0.1:4196/) or [start with the automatic day and night cycle](http://127.0.0.1:4196/?auto). On Windows, you can also double-click **Launch Eldermere.cmd**.

## Deer Pond in Cinematic

[Watch the stag from grass height](http://127.0.0.1:4196/#showcase) or select **Stag showcase** beside Guided flight. Press **C** to return to the stag at any time during flight. **H** hides the controls. Let the stag get up and rejoin the herd, then drag to take over the camera. Use **M → Places → Deer Pond** to look back from the far bank.

![A resting stag in the grass at Deer Pond](Native.jpg)

Cinematic keeps the native render resolution and streams dense vegetation, sculpted animals and ground detail as you fly. Choose Auto in scene settings to resume adaptive resolution.

WebGPU is the preferred renderer. The [WebGL 2 version](http://127.0.0.1:4196/?renderer=webgl#showcase) remains available on the same page. Press **F8** to compare timings and use **Scene settings → Terrain cache** to resize the native virtual texture cache. KTX2 derivatives and the original images ship together. See the [rendering guide](Renderer.md), [texture pipeline](tools/README.md) and [showcase notes](Showcase.md).

## Watch the wildlife

Open **M → Wildlife** and choose Portrait or Wide follow. The six species start in different parts of the islands. Try a [fox in the grass](http://127.0.0.1:4196/?cinematic#fox), a [boar family](http://127.0.0.1:4196/?cinematic#boar) or a [squirrel near the pond](http://127.0.0.1:4196/?cinematic#squirrel). Press **V** to follow the next individual. Under **M → Places**, visit [Fireweed](http://127.0.0.1:4196/?cinematic#fireweed) or [Bilberry Wood](http://127.0.0.1:4196/?cinematic#bilberry) to inspect the new woodland plants.

Fly down to [Meadow Pond](http://127.0.0.1:4196/#pond) or [Deer Pond](http://127.0.0.1:4196/#deerpond). The 65 ponds are cut into the terrain. Animals follow dry routes to the banks and lower their heads to drink.

| [Meadow Pond](MeadowPond.jpg) | [Deer Pond](DeerPond.jpg) |
| --- | --- |
| ![Cattails and reflections in a meadow pond](MeadowPond.jpg) | ![A herd above the waterline](DeerPond.jpg) |

Visit [goats in the mountain meadow](http://127.0.0.1:4196/#herd) or [deer grazing above the village](http://127.0.0.1:4196/#stags). Press **M** and choose **Wildlife** to find a herd or follow an individual. **V** switches to a [close-up](Billy.jpg). Wildlife loads in nearby sections and keeps its distance during free flight.

| [Goat herd](GoatMeadow.jpg) | [Field deer](FieldDeer.jpg) |
| --- | --- |
| ![Goats grazing in a mountain meadow](GoatMeadow.jpg) | ![A herd of deer near the village](FieldDeer.jpg) |

Start at [the water's edge](http://127.0.0.1:4196/#waterhole) to see other woodland wildlife. The [wildlife guide](Guide.md#wildlife) explains the controls, local simulation and how to inspect [a fox's route](http://127.0.0.1:4196/?paths#pursuit).

![A stag drinking near the old stone bridge](Waterline.jpg)

| [A woodland herd](Stag.jpg) | [Berry patches](Currants.jpg) | [Red squirrel](Squirrel.jpg) |
| --- | --- | --- |
| ![Deer in the riverside woods](Stag.jpg) | ![Boar feeding beside a berry bush](Currants.jpg) | ![Red squirrel among acorns](Squirrel.jpg) |

The [grid preview](TrailGrid.jpg) shows how trees and water block a path. [A fox stalking a rabbit](Pursuit.jpg) shows the wider tracking camera. Run `node --test wildlife.test.mjs` to check the navigation and behavior tests.

## A market day in Eldermere

Visit [Redford square](http://127.0.0.1:4196/#redford), [Little Wick's sheep pen](http://127.0.0.1:4196/?yard#littlewick) or the [arches at Longwater](http://127.0.0.1:4196/?above#longwater). Press **M** to choose **Towns** or **Bridges**. Pick a camera angle and a numbered pin, then use the arrows beside the location name to visit the next stop. The [guide to the merchant roads](Guide.md#merchant-roads) includes more routes.

![Villagers gathered at the well in Redford](MarketDay.jpg)

| [Longwater](Longwater.jpg) | [Little Wick farmyard](WickFarm.jpg) | [Little Wick at night](MarketNight.jpg) |
| --- | --- | --- |
| ![Stone arches across the southern inlet](Longwater.jpg) | ![Sheep beside the sea](WickFarm.jpg) | ![Lanterns around the market well](MarketNight.jpg) |

## Take a flight

Try [the meadow at 07:15](http://127.0.0.1:4196/?morning#flowers) to see backlit leaves and dew under the oak. Follow the [wind across the grain fields](http://127.0.0.1:4196/?morning&auto#grain) as the light changes. The [guide](Guide.md#wind-and-morning-light) explains the controls and how the plants respond to their surroundings.

![Morning sunlight through the oak above the mill meadow](MorningMeadow.jpg)

| Control | Action |
| --- | --- |
| Left drag or arrow keys | Look around |
| Hold right mouse | Fly forward at 360 m/s and drag to steer |
| Shift / Z | Fly at four times cruise speed / slow down |
| W A S D | Fly and strafe |
| Space | Move along the camera’s up axis |
| Q / E | Descend or ascend vertically |
| Esc | Close a panel or reset the camera to Crown Vale |
| C | Watch the Deer Pond stag in Cinematic |
| F8 | Toggle pass timings and memory counters |
| G | Start or pause the guided flight |
| T | Start or pause a full day and night every 10 minutes |
| N | Switch between night and the previous daylight setting |
| M | Open the map |
| V | Watch deer or switch to another individual of the current species |
| P | Toggle the A* grid and active wildlife paths |
| 9 / 0 | Visit River Landing or Oak Grove |
| H / F | Toggle the interface or fullscreen |

Drag **Time of day** in **Scene settings** to adjust the light. Press **T** to continue from the time you chose.

Press **M** and choose **Flora** viewpoints to explore eight plantings up close. Start at [Wildflowers](http://127.0.0.1:4196/#flowers) beside the mill or [Rose Walk](http://127.0.0.1:4196/#roses) at the Priory. The [flora guide](Guide.md#flora) lists all eight stops.

The map also has six [Village views](Guide.md#village). Start at [Grape Walk](http://127.0.0.1:4196/#grapes) and fly under the vines into the kitchen garden. Visit the [grain fields](http://127.0.0.1:4196/#grain) by the mill or the [roses at the Priory](http://127.0.0.1:4196/#rosarium).

| [Grape Walk](GrapeWalk.jpg) | [Grain Fields](GrainFields.jpg) |
| --- | --- |
| ![Wooden grape arbor at the inn garden](GrapeWalk.jpg) | ![Wheat and barley below the mill](GrainFields.jpg) |
| [Flower Boxes](FlowerBoxes.jpg) | [Priory Roses](PrioryRoses.jpg) |
| ![Flowers below a cottage window](FlowerBoxes.jpg) | ![Rose bushes framing the Priory entrance](PrioryRoses.jpg) |

## Build the standalone viewer

```sh
node portable.mjs
```

Open the generated **Eldermere.html** directly in a browser. It includes the renderer and assets in one file and works without a server.

See the [guide](Guide.md) for all viewpoints, graphics settings and [asset credits](Guide.md#references-and-credits). The [Three.js license](lib/LICENSE) is included.

| [River Landing](NightLanding.jpg) | [Oak Grove](OakGrove.jpg) |
| --- | --- |
| ![Lantern reflections at night](NightLanding.jpg) | ![Trees by the windmill](OakGrove.jpg) |
