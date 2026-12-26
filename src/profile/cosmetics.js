/* ==================== SHOP: COSMETICS ====================
   To sell something new, add one object to COSMETICS. The shop, the profile and the leaderboard pick it up.
     id     never change it after release, it is saved with the player
     slot   one of COSMETIC_SLOTS
     price  in XP, or in gems with currency: 'gems'. 0 = everybody has it
     name   in all four languages
   plus whatever the slot needs: svg, css, color or text.

   To sell a new kind of thing, add a slot. apply() dresses every element marked data-part="..." inside root. */
const parts = (root, name) => root.querySelectorAll(`[data-part="${name}"]`);
const L = (ro, en, de, fr) => ({ ro, en, de, fr });

const COSMETIC_SLOTS = {
    avatar: { label: L('Avatar', 'Avatar', 'Avatar', 'Avatar'), base: 'avatar_cube', apply(root, item) { parts(root, 'avatar').forEach(el => { el.innerHTML = item.svg; }); } },
    frame: { label: L('Ramă', 'Frame', 'Rahmen', 'Cadre'), base: 'frame_plain', apply(root, item) { parts(root, 'frame').forEach(el => { el.style.background = item.css; }); } },
    banner: { label: L('Fundal', 'Banner', 'Banner', 'Bannière'), base: 'banner_graphite', apply(root, item) { parts(root, 'banner').forEach(el => { el.style.background = item.css; }); } },
    nameStyle: {
        label: L('Culoarea numelui', 'Name color', 'Namensfarbe', 'Couleur du nom'), base: 'name_white',
        apply(root, item) {
            parts(root, 'name').forEach(el => {
                Object.assign(el.style, item.gradient ? { background: item.gradient, webkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' } : { background: '', color: item.color });
            });
        }
    },
    title: { label: L('Titlu', 'Title', 'Titel', 'Titre'), base: 'title_rank', apply(root, item, p) { parts(root, 'title').forEach(el => { el.textContent = item.text ? tr(item.text) : rankOf(p.xp); }); } },
    theme: { label: L('Accent', 'Accent', 'Akzent', 'Accent'), base: 'theme_orange', apply(root, item) { root.style.setProperty('--pf-accent', item.color); } }
};

/** Avatars are 64x64 drawings on a coloured background. */
const avatar = (bg, shapes) => `<svg viewBox="0 0 64 64" class="block w-full h-full" aria-hidden="true"><rect width="64" height="64" fill="${bg}"/>${shapes}</svg>`;
const eyes = (x1, x2, y, r = 2.4) => `<circle cx="${x1}" cy="${y}" r="${r}" fill="#1a1a1d"/><circle cx="${x2}" cy="${y}" r="${r}" fill="#1a1a1d"/>`;

const COSMETICS = [
    /* ---------- Avatars ---------- */
    { id: 'avatar_cube', slot: 'avatar', price: 0, name: L('Cub', 'Cube', 'Würfel', 'Cube'),
        svg: avatar('#3a2a1c', `<path d="M32 12 50 21 32 30 14 21Z" fill="#ffb060"/><path d="M14 21 32 30V52L14 43Z" fill="#ea7600"/><path d="M50 21 32 30V52L50 43Z" fill="#a65300"/>${eyes(20, 27, 37)}`) },
    { id: 'avatar_ball', slot: 'avatar', price: 0, name: L('Sferă', 'Sphere', 'Kugel', 'Sphère'),
        svg: avatar('#16283c', `<circle cx="32" cy="33" r="19" fill="#3b82f6"/><circle cx="25" cy="25" r="6" fill="#93c5fd" opacity=".8"/>${eyes(27, 38, 36)}<path d="M28 43q5 4 9 0" stroke="#1a1a1d" stroke-width="2" fill="none" stroke-linecap="round"/>`) },
    { id: 'avatar_cone', slot: 'avatar', price: 100, name: L('Con de trafic', 'Traffic cone', 'Leitkegel', 'Cône de chantier'),
        svg: avatar('#1d3524', `<path d="M32 10 46 48H18Z" fill="#f97316"/><path d="M27.5 22h9l3 8h-15ZM21.6 38h20.8l2 6H19.6Z" fill="#fff"/><rect x="11" y="47" width="42" height="7" rx="2" fill="#c2410c"/>${eyes(28, 36, 34, 2)}`) },
    { id: 'avatar_ring', slot: 'avatar', price: 200, name: L('Inel glazurat', 'Glazed ring', 'Glasierter Ring', 'Anneau glacé'),
        svg: avatar('#3b1f35', `<circle cx="32" cy="32" r="16" fill="none" stroke="#c98a4b" stroke-width="13"/><circle cx="32" cy="31" r="16" fill="none" stroke="#f472b6" stroke-width="9"/><g stroke-width="2.2" stroke-linecap="round"><path d="M20 22l3-2M41 19l3 2M47 33l0 3M37 46l3-1M21 43l2 2M16 33l1-3" stroke="#fff"/><path d="M31 15l3 1M46 26l2 1M44 42l-2 2M27 47l-3 0M17 26l-1 2" stroke="#ffc800"/></g>`) },
    { id: 'avatar_crystal', slot: 'avatar', price: 300, name: L('Cristal', 'Crystal', 'Kristall', 'Cristal'),
        svg: avatar('#231a3d', '<path d="M32 8 46 22 32 56 18 22Z" fill="#ce82ff"/><path d="M32 8 38 22 32 56 26 22Z" fill="#ead0ff"/><path d="M18 22h28L32 8Z" fill="#a855f7" opacity=".55"/>') },
    { id: 'avatar_rocket', slot: 'avatar', price: 400, name: L('Rachetă', 'Rocket', 'Rakete', 'Fusée'),
        svg: avatar('#10233a', '<path d="M32 8c9 8 11 20 9 33H23C21 28 23 16 32 8Z" fill="#e5e7eb"/><circle cx="32" cy="25" r="5" fill="#3b82f6" stroke="#64748b" stroke-width="2"/><path d="M23 32 14 43v5l9-5ZM41 32l9 11v5l-9-5Z" fill="#ef4444"/><path d="M27 43h10l-5 14Z" fill="#ffc800"/>') },
    { id: 'avatar_robot', slot: 'avatar', price: 500, name: L('Robot', 'Robot', 'Roboter', 'Robot'),
        svg: avatar('#12302e', '<path d="M32 9v8" stroke="#94a3b8" stroke-width="3"/><circle cx="32" cy="9" r="3.5" fill="#ffc800"/><rect x="14" y="17" width="36" height="30" rx="8" fill="#94a3b8"/><rect x="19" y="24" width="26" height="12" rx="6" fill="#0f172a"/><circle cx="26" cy="30" r="3" fill="#5eead4"/><circle cx="38" cy="30" r="3" fill="#5eead4"/><path d="M25 41h14" stroke="#475569" stroke-width="3" stroke-linecap="round"/><rect x="22" y="49" width="20" height="8" rx="3" fill="#64748b"/>') },

    /* ---------- Frames: any CSS background, seen as a ring around the avatar ---------- */
    { id: 'frame_plain', slot: 'frame', price: 0, name: L('Simplă', 'Plain', 'Schlicht', 'Simple'), css: '#4a4a54' },
    { id: 'frame_orange', slot: 'frame', price: 80, name: L('Portocalie', 'Orange', 'Orange', 'Orange'), css: '#ff8800' },
    { id: 'frame_wire', slot: 'frame', price: 120, name: L('Wireframe', 'Wireframe', 'Wireframe', 'Wireframe'), css: 'repeating-linear-gradient(45deg,#4ade80 0 4px,#14532d 4px 8px)' },
    { id: 'frame_gold', slot: 'frame', price: 300, name: L('Aur', 'Gold', 'Gold', 'Or'), css: 'linear-gradient(135deg,#fff3b0,#ffc800 35%,#a16207 70%,#ffe27a)' },
    { id: 'frame_axes', slot: 'frame', price: 600, name: L('Axele XYZ', 'XYZ axes', 'XYZ-Achsen', 'Axes XYZ'), css: 'conic-gradient(#ef4444,#ffc800,#58cc02,#3b82f6,#ce82ff,#ef4444)' },

    /* ---------- Banners: any CSS background ---------- */
    { id: 'banner_graphite', slot: 'banner', price: 0, name: L('Grafit', 'Graphite', 'Graphit', 'Graphite'), css: 'linear-gradient(135deg,#3f3f48,#26262b)' },
    { id: 'banner_sunset', slot: 'banner', price: 100, name: L('Apus', 'Sunset', 'Sonnenuntergang', 'Coucher de soleil'), css: 'linear-gradient(160deg,#7c2d12,#ea7600 55%,#ffc800)' },
    { id: 'banner_ocean', slot: 'banner', price: 100, name: L('Ocean', 'Ocean', 'Ozean', 'Océan'), css: 'linear-gradient(160deg,#0c4a6e,#0ea5e9 60%,#5eead4)' },
    { id: 'banner_grid', slot: 'banner', price: 150, name: L('Viewport', 'Viewport', 'Viewport', 'Viewport'), css: 'linear-gradient(#ffffff1f 1px,transparent 1px) 0 0/20px 20px,linear-gradient(90deg,#ffffff1f 1px,transparent 1px) 0 0/20px 20px,#393939' },
    { id: 'banner_aurora', slot: 'banner', price: 350, name: L('Auroră', 'Aurora', 'Polarlicht', 'Aurore'), css: 'radial-gradient(at 20% 100%,#22c55e,transparent 60%),radial-gradient(at 80% 0,#a855f7,transparent 60%),#0f172a' },
    { id: 'banner_lava', slot: 'banner', price: 350, name: L('Lavă', 'Lava', 'Lava', 'Lave'), css: 'radial-gradient(at 30% 110%,#ffc800,transparent 45%),radial-gradient(at 75% 100%,#ef4444,transparent 60%),#2a0a0a' },

    /* ---------- Name: color, or gradient ---------- */
    { id: 'name_white', slot: 'nameStyle', price: 0, name: L('Alb', 'White', 'Weiß', 'Blanc'), color: '#ffffff' },
    { id: 'name_orange', slot: 'nameStyle', price: 80, name: L('Portocaliu', 'Orange', 'Orange', 'Orange'), color: '#ff9429' },
    { id: 'name_mint', slot: 'nameStyle', price: 80, name: L('Mentă', 'Mint', 'Minze', 'Menthe'), color: '#5eead4' },
    { id: 'name_gold', slot: 'nameStyle', price: 250, name: L('Aur', 'Gold', 'Gold', 'Or'), gradient: 'linear-gradient(90deg,#ffe27a,#ffc800,#fff3b0)' },
    { id: 'name_axes', slot: 'nameStyle', price: 500, name: L('Axele XYZ', 'XYZ axes', 'XYZ-Achsen', 'Axes XYZ'), gradient: 'linear-gradient(90deg,#ff7b7b,#ffc800,#7be32c,#7cb4ff,#dba6ff)' },

    /* ---------- Titles: text. Without text the rank of the current level is shown ---------- */
    { id: 'title_rank', slot: 'title', price: 0, name: L('Rangul tău', 'Your rank', 'Dein Rang', 'Votre rang') },
    ...[
        ['title_extrude', 100, L('Fan Extrude', 'Extrude fan', 'Extrude-Fan', 'Fan d’Extrude')],
        ['title_ninja', 200, L('Ninja al tastaturii', 'Keyboard ninja', 'Tastatur-Ninja', 'Ninja du clavier')],
        ['title_render', 200, L('Dependent de F12', 'F12 addict', 'F12-süchtig', 'Accro à F12')],
        ['title_vertex', 400, L('Îmblânzitor de vertexuri', 'Vertex tamer', 'Vertex-Bändiger', 'Dompteur de sommets')]
    ].map(([id, price, name]) => ({ id, slot: 'title', price, name, text: name })),

    /* ---------- Accent colour of the profile page ---------- */
    { id: 'theme_orange', slot: 'theme', price: 0, name: L('Portocaliu', 'Orange', 'Orange', 'Orange'), color: '#ff8800' },
    { id: 'theme_blue', slot: 'theme', price: 120, name: L('Albastru', 'Blue', 'Blau', 'Bleu'), color: '#60a5fa' },
    { id: 'theme_green', slot: 'theme', price: 120, name: L('Verde', 'Green', 'Grün', 'Vert'), color: '#58cc02' },
    { id: 'theme_purple', slot: 'theme', price: 120, name: L('Mov', 'Purple', 'Lila', 'Violet'), color: '#ce82ff' }
];
const COSMETICS_BY_ID = new Map(COSMETICS.map(item => [item.id, item]));

/* ---------- Things that get used up ---------- */
const SUPPLIES = [
    {
        id: 'freeze', icon: 'snowflake', price: 50, currency: 'gems', max: MAX_FREEZES,
        name: L('Streak Freeze', 'Streak Freeze', 'Streak Freeze', 'Streak Freeze'),
        desc: L('Îți salvează seria dacă ratezi o zi. Se folosește singur.', 'Saves your streak when you miss a day. Used automatically.', 'Rettet deine Serie, wenn du einen Tag verpasst. Wird automatisch eingesetzt.', 'Sauve votre série si vous manquez un jour. Utilisé automatiquement.'),
        count: s => s.freezes, give: s => { s.freezes++; }
    }
];

/** Puts everything a player wears on an element. Unknown or missing items fall back to the free ones. */
function dress(root, p) {
    Object.entries(COSMETIC_SLOTS).forEach(([slot, def]) => {
        const item = COSMETICS_BY_ID.get(p.equipped?.[slot]);
        def.apply(root, item?.slot === slot ? item : COSMETICS_BY_ID.get(def.base), p);
    });
}
