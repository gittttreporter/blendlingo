# BlendLingo

Learn Blender shortcuts through short interactive lessons, a 60-second Blitz mode, a shortcut dictionary and a small 3D editor that works like Blender, used for hands-on lessons and free modeling. Available in Romanian, English, German and French.

**Live:** https://gittttreporter.github.io/blendlingo/

## Development

```sh
npm install
npx playwright install chromium   # once, for the tests
npm run build   # writes dist/index.html
npm test        # builds, then runs every check in tests/
```

| File | Contents |
| --- | --- |
| `src/index.html` | page, texts, lessons, app logic |
| `src/practice.js` | hands-on 3D lessons |
| `src/editor/mesh.js` | geometry: extrude, inset, loop cut, bevel, subdivision |
| `src/editor/render.js` | drawing with WebGL, or 2D canvas without a graphics card |
| `src/editor/editor.js` | the editor: tools, shortcuts, mouse and touch |
| `src/profile/cosmetics.js` | **everything the shop sells** |
| `src/profile/blocks.js` | **the blocks of a profile page** |
| `src/profile/profile.js` | profile, leaderboard and shop pages |
| `src/profile/progress.js` | rules for freezes, spending, weeks and merging two devices |
| `src/profile/cloud.js` | Firebase: sign-in, sync, leaderboard |
| `firestore.rules` | who may read and write what online |

Edit the files, build, then open `dist/index.html` in a browser. The build compiles the Tailwind classes and embeds the Lucide icons, so the result is a single file.

Every push to `main` builds the app and runs the tests. It is deployed to GitHub Pages only if they all pass. Pull requests run the same tests without deploying.

If a deploy is blocked, open the failed run under Actions and download `playwright-report` to see what broke.

To test with an installed Chrome instead of Playwright's browser, set `CHROME_PATH`.

## How mistakes work

Each question gets one try. A wrong answer shows the right one, pays no XP and goes to Review Mistakes. Fixing it there pays 25 XP (`XP_PER_FIXED_MISTAKE`), more than any lesson question. Questions missed again stay on the list.

## Adding a hands-on task

Add a step to a lesson in `src/practice.js`:

```js
task(
    { ro, en, de, fr },                              // what to do
    { ghosts: [{ type: 'cube', loc: [3, 0, 0] }] },  // starting scene; ghosts are the green outlines
    [{
        text: { ro, en, de, fr },
        do: ['G', 'X', '3', 'Enter'],                // one solution, used for hints, the demo and the tests
        done: ed => ed.onGhost(0)                    // checks the scene, so any way of getting there counts
    }]
)
```

The tests play every `do` with a real keyboard and mouse, so a task that cannot be solved never gets deployed. "Show solution" counts as a mistake.

## Adding something to the shop

Add one object to `COSMETICS` in `src/profile/cosmetics.js`. Shop, profile and leaderboard pick it up:

```js
{ id: 'frame_ice', slot: 'frame', price: 200, name: L('Gheață', 'Ice', 'Eis', 'Glace'), css: 'linear-gradient(#e0f2fe,#38bdf8)' }
```

| Slot | Needs |
| --- | --- |
| `avatar` | `svg`, use `avatar(background, shapes)` for a 64x64 drawing |
| `frame`, `banner` | `css`, any CSS background |
| `nameStyle` | `color` or `gradient` |
| `title` | `text` in four languages |
| `theme` | `color` |

`price` is in XP, or in gems with `currency: 'gems'`. Price 0 gives it to everybody. Never change an `id` after release, players have it saved.

A new kind of cosmetic is a new entry in `COSMETIC_SLOTS`. A new part of the profile page is a new entry in `PROFILE_BLOCKS` in `src/profile/blocks.js`, and with a `price` it is sold in the shop. The tests check that every entry is complete.

Spending XP raises `xpSpent`, the total `xp` never drops. So levels and the leaderboard are not affected by shopping.

## Connecting Firebase

Without a config the app works on one device, with profile and shop but without accounts and leaderboard. To connect:

1. [Firebase console](https://console.firebase.google.com): create a project (the free Spark plan is enough).
2. Build > Authentication > Sign-in method: enable **Google**. Under Settings > Authorized domains add `gittttreporter.github.io`.
3. Build > Firestore Database: create it in **production mode**. Under Rules paste `firestore.rules` and publish.
4. Project settings > Your apps: add a web app and copy its config into `src/profile/firebase-config.js`.
5. Sign-in opens Google's page in the same tab and comes back, because pop-ups stay blank in browsers inside other apps. That needs two things:
   - `clientId` in the config: the Web client ID under Authentication > Sign-in method > Google > Web SDK configuration.
   - [Google Cloud console > Clients](https://console.cloud.google.com/auth/clients): open that client and add the address of the app, `https://gittttreporter.github.io/blendlingo/`, to the authorized redirect URIs.

The config is public by design, the rules protect the data. `npm run test:firebase` tests the rules and the real SDK with the emulators (needs Java 25).

The rules make cheating slow and stop impossible values, but XP is counted in the browser, so a determined person can still fake some. Preventing that completely would need a server that checks every answer.
