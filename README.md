# Snake

A snake game with pushable rocks, coins and a shop, written in TypeScript with no game engine.

```sh
npm install
npm run build   # compile src/ to dist/
npm run dev     # serve the game locally
```

Arrow keys move, `s` opens the shop, `enter` confirms and `esc` closes the shop. The game needs a browser with WebGL 2.

## Rendering

The look is dark, lit pixel art inspired by Dead Cells. The game world is drawn at a low resolution as height maps, lit per pixel, then scaled up without smoothing. All art is generated in code, so there are no image files.

The code is in [`src/render/`](src/render/). It only reads game state and never changes it.

### How a frame is made

1. **Fill the buffer (CPU).** The ground, grass, items, snake and particles are drawn into a `GBuffer` of 320×240 art pixels (16×12 cells of 20 pixels each). Each pixel stores color, glow, surface direction (normal), height and gloss. Where things overlap, the higher pixel wins.
2. **Light it (WebGL 2).** `Lighting` applies moonlight, up to 16 point lights, and shadows traced through the stored heights. Light levels are rounded into bands to keep the pixel art look. Bloom, color grading and a vignette follow.
3. **Copy to the page.** The result is drawn onto the game's 2D canvas at 3× (960×720). Text and menus are drawn on top with Canvas 2D.

Colors in `palette.ts` are unlit, so they look much brighter there than in the game.

### Files

| File | Purpose |
|---|---|
| `GameRenderer.ts` | Entry point. Runs a frame, and handles screen shake and time |
| `Scene.ts` | What the renderer needs to know: snake, items and progress |
| `GBuffer.ts` | The low resolution buffer |
| `Lighting.ts` | WebGL setup and shaders |
| `Sprite.ts` | Turns a height function into a sprite |
| `Ground.ts` | Floor (generated once per game) and swaying grass |
| `SnakePainter.ts`, `SnakePath.ts` | The snake, and the line its body follows |
| `ItemPainter.ts` | Rocks, coins and food, including their sprites |
| `Particles.ts` | Smoke, debris, sparks and fireflies |
| `noise.ts`, `palette.ts` | Seeded noise and color ramps |

### Animation

The game still updates in discrete steps. Between updates, `progress` goes from 0 to 1 and the renderer animates from the previous state to the current one. The snake moves during the first 42% of an update, then waits.

- **Rocks** crack the ground, push up over their 5 warning updates, then erupt.
- **Eaten rocks** split into pieces that slide apart and sink into the ground.
- **Coins** pop out of a puff of smoke.
- **Food** sprouts leaves, then grows a fruit.
- **The snake** breathes, sways, blinks, flicks its tongue and looks at food.

Coins and food can be eaten as soon as they appear, even if their animation is still playing.

### Good to know

- **Eating happens before it is visible.** An item is consumed at the start of an update, but the head arrives a moment later. `ItemPainter` keeps drawing the item until then.
- **The renderer has its own clock.** The game stops updating when the snake dies or the shop is open, but ambient and death animations continue.
- **Create only one `GameRenderer`.** Each one has its own WebGL context, and browsers limit how many can exist. `Engine` creates it and shares it with the main menu and every game.
- **Teleporting** is handled in `SnakePath`, which keeps the path continuous past the edge. `SnakePainter` then draws the snake on both sides.

### Tweaking

| To change | Edit |
|---|---|
| How snappy movement is | `MOVE_PORTION` in `GameRenderer.ts` (1 is constant movement) |
| Overall brightness | `AMBIENT` and `MOON_COLOR` in `Lighting.ts` |
| Length of moon shadows | `MOON_SLOPE` in `Lighting.ts` (lower is longer) |
| Number of light bands | `LIGHT_BANDS` in `Lighting.ts` |
| Colors | `palette.ts` |
| Snake thickness | `BODY_RADIUS` in `SnakePainter.ts` |

To add a new item, create its sprite with `createSprite` and add a case for it in `ItemPainter.render`. Items without a case are not drawn.

### Performance

Most of the cost is drawing the snake's body on the CPU. On a desktop with a GTX 1080 Ti, a frame took about 1.3 ms with a 25 cell snake and about 7 ms with 170 cells. A frame at 60 fps has 16.7 ms.
