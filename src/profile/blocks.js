/* ==================== PROFILE BLOCKS ====================
   A profile page is a list of these. Players can move and hide them. To add one, add an object:
     id      never change it after release
     icon    a Lucide icon
     title   in all four languages
     wide    true = full width on large screens
     price   optional, in XP: the block is sold in the shop
     render  (p, own) => HTML. p is a public profile, see Progress.publicProfile(). own = the player looks at their own page.
   Everything in p can come from another player: numbers and known ids are safe, texts need esc(). */
const PROFILE_BLOCKS = [
    {
        id: 'stats', icon: 'bar-chart-3', title: L('Statistici', 'Stats', 'Statistik', 'Statistiques'),
        render: p => `<dl class="grid grid-cols-2 gap-2">${[
            ['pf_total_xp', p.xp], ['pf_week_xp', weekXpOf(p)],
            ['progress_label', `${MAIN_LESSONS.filter(l => p.lessons.includes(l.id)).length} / ${MAIN_LESSONS.length}`], ['pf_blitz', p.blitz]
        ].map(([label, value]) => `<div class="flex flex-col-reverse bg-[#18181c] border border-[#34343b] rounded-2xl p-3"><dt class="text-[11px] font-bold text-gray-300">${t(label)}</dt><dd class="text-lg font-black text-white font-mono">${value}</dd></div>`).join('')}</dl>`
    },
    {
        id: 'streak', icon: 'flame', title: L('Serie', 'Streak', 'Serie', 'Série'),
        render: (p, own) => `
            <p class="flex items-baseline gap-2"><span class="text-4xl font-black font-mono text-[#ff8800]">${streakOf(p)}</span><span class="text-sm font-bold text-gray-200">${t('streak_lbl')}</span></p>
            ${own ? `<p class="mt-2 flex items-center gap-2 text-sm font-bold text-gray-200">${iconHtml('snowflake', 'w-4 h-4 text-[#7dd3fc]')}${t('pf_freezes', { n: state.freezes, max: MAX_FREEZES })}</p>` : ''}`
    },
    {
        id: 'badges', icon: 'award', title: L('Insigne', 'Badges', 'Abzeichen', 'Badges'),
        render: p => `<div class="flex flex-wrap gap-1.5">${badgesHtml(p)}</div>`
    },
    {
        id: 'mastery', icon: 'bar-chart-2', wide: true, title: L('Progres pe Categorii', 'Category Mastery', 'Kategorie-Fortschritt', 'Progression par catégorie'),
        render: p => `<div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${masteryHtml(p.lessons)}</div>`
    },
    {
        id: 'trophies', icon: 'trophy', price: 150, title: L('Trofee Boss', 'Boss trophies', 'Boss-Trophäen', 'Trophées de boss'),
        render: p => `<ul class="flex flex-wrap gap-2">${MODULES.map((m, i) => {
            const won = p.bosses.includes(m.id);
            return `<li class="flex flex-col items-center gap-1 text-[11px] font-bold ${won ? 'text-[#ffc800]' : 'text-gray-400'}">${iconHtml('trophy', `w-7 h-7 ${won ? '' : 'opacity-40'}`)}M${i + 1}<span class="sr-only">${won ? '✓' : '✗'}</span></li>`;
        }).join('')}</ul>`
    }
];
const BLOCKS_BY_ID = new Map(PROFILE_BLOCKS.map(b => [b.id, b]));

/** The blocks a profile shows, in the player's order. New free blocks appear at the end by themselves. */
function visibleBlocks(p) {
    const chosen = p.layout.filter(id => BLOCKS_BY_ID.has(id));
    const added = PROFILE_BLOCKS.filter(b => !b.price && !chosen.includes(b.id)).map(b => b.id);
    return [...chosen, ...added].filter(id => !p.hidden.includes(id)).map(id => BLOCKS_BY_ID.get(id));
}
