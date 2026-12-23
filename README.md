# Eldermere

Fly over a medieval archipelago in a desktop browser. Follow the merchant roads through 17 towns, cross 15 bridges, explore the Priory and Great Hall, or watch the harbours light up at dusk.

![Sunset over the river and hilltop keep at Crown Vale](Sunset.jpg)

## Run locally

Use Node.js 20 or newer and a browser with WebGL 2 and hardware acceleration. The repository includes Three.js and all the scene assets. No package installation is needed.

From the repository root, run

```sh
node server.mjs 4196
```

Open [Eldermere](http://127.0.0.1:4196/) or [start with the automatic day and night cycle](http://127.0.0.1:4196/?auto). On Windows, you can also double-click **Launch Eldermere.cmd**.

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
| Drag or use the arrow keys | Look around |
| W A S D | Fly and strafe |
| Space | Move along the camera’s up axis |
| Q / E | Descend or ascend vertically |
| Esc | Close a panel or reset the camera to Crown Vale |
| G | Start or pause the guided flight |
| T | Start or pause a full day and night every 10 minutes |
| N | Switch between night and the previous daylight setting |
| M | Open the map |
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
