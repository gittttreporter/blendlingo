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
