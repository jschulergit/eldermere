# Eldermere texture pipeline

The viewer ships with its KTX2 assets and Basis Universal decoder. It works offline without installing any build tools. The editable source archive contains both the original images in `assets` and the generated copies in `assets-ktx`. The exporter reads the originals and writes only to the generated set.

## Rebuild and check

Run these commands from the project root with Node.js 20 or newer. The check does not require npm packages or a GPU. It compares input and output lists, checks alpha and mip counts and transcodes all mips to BC, ETC2 and ASTC through the vendored WASM decoder.

```sh
node tools/check-textures.mjs
```

Install the pinned compiler dependencies to regenerate textures after editing the originals. The install requires access to the npm registry. The encoder uses the Basis Universal command-line program provided by `@gpu-tex-enc/basis` and uses Sharp for image preparation.

```sh
npm ci --prefix tools --ignore-scripts
node tools/encode-textures.mjs
node tools/check-textures.mjs
node portable.mjs
```

To update only a few maps, provide one or more case-sensitive source prefixes, relative to `assets`.

```sh
node tools/encode-textures.mjs arbor/oak pelage.jpg
```

If the bundled executable is unavailable on your build platform, set the `BASISU` environment variable to an installed compatible encoder. Re-run the checks before distributing the result. Keep source images, KTX2 derivatives, the grayscale height sidecar and the decoder together when moving the project.

## What is encoded

- Each original retains its filename and resolution. The exporter appends `.ktx2` and builds a full mip chain down to 1 × 1 pixels.
- Color and secondary maps generally use ETC1S. Normals, detailed surface maps, foliage with alpha and the 4096 × 4096 directional coat use UASTC with Zstandard. Each map keeps its original linear or sRGB sampling convention. The terrain shader handles its own diffuse transfer curve.
- Flipped maps are turned vertically once before encoding. Compressed blocks upload as stored. Normal mips are renormalized.
- The terrain relief builder reads the separate 1024 × 1024 grayscale copy of the blue elevation channel. The actual surface texture stays compressed on the GPU. Five ground diffuse layers are packed into an array. If one member fails, the whole group falls back to its original images to keep layer layouts consistent.
- Mutable or CPU-readable biome, cover, lane, height, track and light fields stay in their existing formats. The chart remains a regular image.
- Any added bitmap should be reviewed for color space, orientation, alpha, shader channel use and CPU access. The source list and image classification in `encode-textures.mjs` should agree with the renderer choices in `textures.js`.

## Runtime selection

`configureTextures` detects the selected device's compressed formats before material loading. Local workers transcode KTX2 into native blocks and release their heaps after the input queue settles. Both WebGL 2 and WebGPU use the supplied mip levels. If compression is unavailable or decoding fails, the renderer uses the original image. The browser does not need an external CDN.

- BC hardware can use BC1 for opaque color, BC4 for the single-channel coat and BC7 for detailed materials. The WebGL path also checks extension and mip-size restrictions.
- ETC2 handles opaque RGB and uses ETC2 with EAC alpha for leaf atlases. ASTC-capable devices can use 4 × 4 blocks.
- `?textures=source` bypasses compression for a visual comparison. `?textures=etc2` selects ETC2 when the hardware exposes it. The normal renderer decision applies otherwise.

For a local comparison, open [Deer Pond with native compression](http://127.0.0.1:4196/#showcase) and then [the original images](http://127.0.0.1:4196/?textures=source#showcase). When using the source edition, run this in the browser console to inspect each loaded map.

```js
const stats = (await import('./textures.js')).textureStats()
console.table(stats.entries)
```

## Measurement

The shipped set has 74 original maps and 813 mip levels. Values below sum the actual mip byte arrays for one complete copy of each static texture. They exclude render targets, depth buffers, duplicated array bindings, geometry and driver allocation overhead. A scene can draw a subset of these maps.

| Payload | MiB |
| --- | ---: |
| Equivalent RGBA8 with full mips | 848.67 |
| WebGPU BC1, BC4 and BC7 on the test device | 162.25 |
| WebGL 2 BC1, BC4 and BC7 on the test device | 180.96 |
| ETC2 and EAC alpha, software transcode | 112.17 |
| ASTC 4 × 4, software transcode | 212.17 |

The GPU memory savings come with a storage tradeoff. The 74 compressed derivatives total 126.29 MiB on disk, compared with 62.00 MiB for their original JPEG and WebP files. KTX2 includes mipmaps, and the high-detail maps use UASTC. The original images remain available for fallback and future ports.

## Optional shadow benchmark

With the local server running and Playwright Core installed as described in the [renderer guide](../Renderer.md#repeatable-checks), run `node tools/profile-shadows.mjs` in the project root. The default view is Deer Pond. This test requires WebGPU timestamps. It compares the production shader with a depth-only alternative, checks all three depth images and times terrain, grass, opaque and masked casters separately. Extra pass boundaries affect the absolute timings. Shader overrides apply only to the test page.

## Credits

The unmodified [Basis Universal](https://github.com/BinomialLLC/basis_universal) JavaScript and WebAssembly transcoder files came from [Three.js r180](https://github.com/mrdoob/three.js/tree/r180/examples/jsm/libs/basis). They are distributed as `transcoder.txt` and `transcoder.wasm` with the [Apache 2.0 license](../assets-ktx/basis/LICENSE.txt). See the [viewer guide](../Guide.md#references-and-credits) for asset provenance.
