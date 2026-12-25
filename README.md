# BlendLingo

Learn Blender shortcuts through short interactive lessons, a 60-second Blitz mode, a shortcut dictionary and a small 3D sandbox. Available in Romanian, English, German and French.

**Live:** https://gittttreporter.github.io/blendlingo/

## Development

```sh
npm install
npx playwright install chromium   # once, for the tests
npm run build   # writes dist/index.html
npm test        # builds, then runs every check in tests/
```

Edit `src/index.html`, build, then open `dist/index.html` in a browser. The build compiles the Tailwind classes and embeds the Lucide icons, so the result is a single file.

Every push to `main` builds the app and runs the tests. It is deployed to GitHub Pages only if they all pass. Pull requests run the same tests without deploying.

If a deploy is blocked, open the failed run under Actions and download `playwright-report` to see what broke.

To test with an installed Chrome instead of Playwright's browser, set `CHROME_PATH`.

## How mistakes work

Each question gets one try. A wrong answer shows the right one, pays no XP and goes to Review Mistakes. Fixing it there pays 25 XP (`XP_PER_FIXED_MISTAKE`), more than any lesson question. Questions missed again stay on the list.
