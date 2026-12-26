// Builds src/ into one self-contained dist/index.html
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const lucide = require('lucide');
const lucideVersion = require('lucide/package.json').version;

// Icons whose names are only chosen in JavaScript
const EXTRA_ICONS = ['volume-x', 'volume-2', 'check', 'refresh-cw', 'flame', 'lock', 'trophy', 'swords', 'hand', 'zoom-in', 'user', 'shopping-bag', 'pencil', 'arrow-up', 'arrow-down', 'eye-off'];

const fill = (html, marker, value) => {
    if (!html.includes(marker)) throw new Error(`Marker not found in src/index.html: ${marker}`);
    return html.replace(marker, () => value);
};

let html = readFileSync('src/index.html', 'utf8');

const scripts = ['editor/mesh', 'editor/render', 'editor/editor', 'practice', 'profile/texts', 'profile/progress', 'profile/cosmetics', 'profile/blocks', 'profile/firebase-config', 'profile/cloud', 'profile/profile']
    .map(f => readFileSync(`src/${f}.js`, 'utf8'));

const names = new Set([...html.matchAll(/data-lucide="([a-z0-9-]+)"/g)].map(m => m[1]).concat(EXTRA_ICONS));
// icon: 'flame' in the shop and profile lists, iconHtml('flame') anywhere
for (const [, name] of scripts.join('\n').matchAll(/(?:\bicon: |iconHtml\()'([a-z0-9-]+)'/g)) names.add(name);
const icons = [...names].sort().map(name => {
    const node = lucide.icons[name.split('-').map(p => p[0].toUpperCase() + p.slice(1)).join('')];
    if (!node) throw new Error(`Unknown Lucide icon: ${name}`);
    const svg = node.map(([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
    return `            '${name}': '${svg}'`;
});
html = fill(html, '/*__EDITOR__*/', scripts.join('\n'));
html = fill(html, '/*__ICONS__*/{}', `{\n${icons.join(',\n')}\n        }`);
html = fill(html, '__LUCIDE_VERSION__', lucideVersion);

mkdirSync('dist', { recursive: true });
const css = execFileSync(process.execPath,
    [require.resolve('tailwindcss/lib/cli.js'), '--content', 'src/**/*.{html,js}', '--minify'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
html = fill(html, '/*__TAILWIND__*/', css.trim());

writeFileSync('dist/index.html', html);
console.log(`dist/index.html: ${(html.length / 1024).toFixed(0)} KB, ${icons.length} icons`);
