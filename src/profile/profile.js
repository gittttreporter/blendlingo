/* ==================== PROFILE, LEADERBOARD, SHOP ==================== */
const tr = texts => texts[currentLang || 'ro'] || texts.ro;
const NAME_RULE = /^[\p{L}\p{N} _.-]{3,20}$/u;
const levelOf = xp => 1 + Math.floor(xp / 100);
const rankOf = xp => ['Default Cube', 'Mesh Apprentice', 'Topology Artist', 'Shader Wizard', 'Blender Master'][Math.min(4, levelOf(xp) - 1)];
const weekXpOf = p => (Math.floor(p.weekScore / WEEK_SCORE) === Progress.weekOf() ? p.weekScore % WEEK_SCORE : 0);
/** Other players may live in another time zone, so their streak gets a day more. */
const streakOf = p => {
    const age = p.lastDailyDate ? Progress.dayNumber(localDay()) - Progress.dayNumber(p.lastDailyDate) : Infinity;
    return age <= (p.uid ? 2 : 1) ? p.streak : 0;
};

function badgesHtml(p) {
    const done = MAIN_LESSONS.filter(l => p.lessons.includes(l.id)).length;
    return [['Cube Slayer', done >= 1], ['Topo Wizard', done >= 6], ['Blitz Master', p.blitz >= 100], ['Sculpt Pro', p.lessons.includes('m6_l2')]]
        .map(([label, ok]) => `<span class="px-2 py-0.5 rounded-lg font-mono text-[10px] font-bold border ${ok ? 'bg-[#58cc02]/15 border-[#58cc02]/50 text-[#58cc02]' : 'bg-[#18181c] border-[#34343b] text-gray-400'}">${label}</span>`).join('');
}

const MASTERY = [
    { name: 'Introducing', color: '#ff8800', ids: ['m1_l1', 'm1_l2', 'm1_l3', 'm1_p', 'm4_l1', 'm4_l3', 'm4_p'] },
    { name: 'Modeling', color: '#60a5fa', ids: ['m2_l1', 'm2_l2', 'm2_l3', 'm2_p', 'm3_l1', 'm3_l2', 'm3_l3', 'm3_l4', 'm3_p', 'm4_l2', 'm6_l1', 'm6_p'] },
    { name: 'Sculpting', color: '#ce82ff', ids: ['m6_l2'] },
    { name: 'Painting', color: '#f472b6', ids: ['m5_l1', 'm6_l2'] },
    { name: 'Shading', color: '#ffc800', ids: ['m5_l1', 'm5_l2', 'm5_p'] },
    { name: 'Animation', color: '#58cc02', ids: ['m6_l3'] }
];
const masteryPercent = (cat, lessons) => Math.round(cat.ids.filter(id => lessons.includes(id)).length / cat.ids.length * 100);
const masteryHtml = lessons => MASTERY.map(cat => {
    const pct = masteryPercent(cat, lessons);
    return `
        <div class="bg-[#18181c] border border-[#34343b] rounded-2xl p-3 space-y-1.5">
            <div class="flex items-center justify-between text-[11px] font-bold">
                <span class="text-gray-200 truncate">${t(`cat_${cat.name}`)}</span>
                <span class="font-mono" style="color:${cat.color}">${pct}%</span>
            </div>
            <div class="w-full h-2 bg-[#2a2a30] rounded-full overflow-hidden">
                <div class="h-full rounded-full transition-all duration-300" style="width:${pct}%;background:${cat.color};"></div>
            </div>
        </div>`;
}).join('');

/** Turns whatever another player stored into a profile that is safe to show. */
function cleanProfile(raw) {
    const count = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    const ids = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && /^\w{1,40}$/.test(x)).slice(0, 200) : []);
    return {
        name: typeof raw.name === 'string' && NAME_RULE.test(raw.name) ? raw.name : '?', xp: count(raw.xp), weekScore: count(raw.weekScore), streak: count(raw.streak),
        lastDailyDate: /^\d{4}-\d\d-\d\d$/.test(raw.lastDailyDate) ? raw.lastDailyDate : '', lessons: ids(raw.lessons), bosses: ids(raw.bosses), blitz: count(raw.blitz),
        equipped: cleanEquipped(raw.equipped), layout: ids(raw.layout), hidden: ids(raw.hidden)
    };
}
const cleanEquipped = raw => Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})
    .filter(([slot, id]) => /^\w{1,40}$/.test(slot) && typeof id === 'string' && /^\w{1,40}$/.test(id)).slice(0, 20));

const myProfile = () => Progress.publicProfile(state);
const displayName = p => p.name || t('pf_guest');

/* ---------- State ---------- */
let profileView = 'me', boardKind = 'week', profileEditing = false, tryingOn = null, otherProfile = null, boardState = { rows: null, failed: false };

const owns = id => state.owned.includes(id) || COSMETICS_BY_ID.get(id)?.price === 0;
const priceText = (price, currency = 'xp') => `${price} ${currency === 'gems' ? 'Gems' : 'XP'}`;
const missing = item => item.price - (item.currency === 'gems' ? state.gems : Progress.xpBalance(state));

/** Saves and redraws after a change made on these pages. */
function profileChanged(focus) {
    saveState();
    updateStatsHUD();
    renderProfileTab(focus);
}

/** Uses freezes for missed days and tells the player about it. */
function useFreezes() {
    const used = Progress.applyFreezes(state, localDay());
    if (!used) return;
    saveState();
    renderAll();
    openMsgModal(t('fr_title'), t('fr_body', { n: used, streak: state.streak }));
}

/** Newer progress from another device. */
function adoptState(progress) {
    const next = sanitizeState({ ...state, ...progress }), same = JSON.stringify(next) === JSON.stringify(state);
    state = next;
    store.set('blendlingo_state_v1', JSON.stringify(state)); // also when it is the same: the first sync gives a nickname
    if (same) return;
    renderAll();
}

function onCloudChange() {
    if (!document.getElementById('tab-profile').classList.contains('hidden') && !document.getElementById('tab-profile').contains(document.activeElement?.closest('input'))) renderProfileTab();
}

/* ---------- Page frame ---------- */
function openProfileView(view) {
    playSfx('click');
    profileView = view;
    profileEditing = false;
    tryingOn = null;
    renderProfileTab();
    window.scrollTo({ top: 0 });
}

function renderProfileTab(focus) {
    const root = document.getElementById('tab-profile');
    if (root.classList.contains('hidden')) return;
    if (Cloud.available() && !Cloud.sdk) Cloud.load().then(onCloudChange, () => {}); // ready before the button is pressed, or browsers block the Google window
    const swiped = Object.fromEntries([...root.querySelectorAll('[data-row]')].map(el => [el.dataset.row, el.scrollLeft])); // rows stay where they were
    const views = { me: profilePageHtml, top: boardHtml, shop: shopHtml, player: playerHtml };
    root.innerHTML = `
        <div class="max-w-3xl mx-auto space-y-4">
            <nav class="grid grid-cols-3 gap-1.5 bg-[#161618]/80 p-1.5 rounded-2xl border border-[#323238]" aria-label="${t('nav_profile')}">
                ${[['me', 'user', 'pf_me'], ['top', 'trophy', 'pf_top'], ['shop', 'shopping-bag', 'pf_shop']].map(([view, icon, label]) => {
                    const active = view === profileView || (view === 'top' && profileView === 'player');
                    return `<button id="pf-nav-${view}" onclick="openProfileView('${view}')" ${active ? 'aria-current="page"' : ''} class="min-h-[44px] px-1 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 border ${active ? 'bg-[#ea7600]/15 text-[#ff8800] border-[#ea7600]/40' : 'text-gray-300 border-transparent hover:bg-[#333333]'}">${iconHtml(icon, 'w-4 h-4 shrink-0 max-[359px]:hidden')}${t(label)}</button>`;
                }).join('')}
            </nav>
            ${views[profileView]()}
        </div>`;
    root.querySelectorAll('[data-row]').forEach(el => { el.scrollLeft = swiped[el.dataset.row] || 0; });
    root.querySelectorAll('[data-dress]').forEach(el => dress(el, dressData(el.dataset.dress)));
    if (profileView === 'top' && !boardState.rows && !boardState.failed) loadBoard();
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
}

/** Which profile an element shows: "me", "try", or the place of a leaderboard row. */
function dressData(key) {
    const me = myProfile();
    if (key === 'me') return me;
    if (key === 'try') return tryingOn ? { ...me, equipped: { ...me.equipped, [tryingOn.slot]: tryingOn.id } } : me;
    if (key === 'other') return otherProfile;
    if (key.startsWith('item:')) { const item = COSMETICS_BY_ID.get(key.slice(5)); return { ...me, equipped: { ...me.equipped, [item.slot]: item.id } }; }
    return boardRows()[Number(key)];
}

const CARD = 'bg-[#232327]/90 border border-[#3b3b42] rounded-3xl shadow-xl';
const BTN = 'btn-3d min-h-[44px] px-4 rounded-xl text-sm font-extrabold';
const BTN_GREY = `${BTN} bg-[#2f2f36] hover:bg-[#3c3c46] border border-[#42424b] text-white`;
const BTN_MAIN = `${BTN} bg-[#ea7600] hover:bg-[#ff8800] text-[#1f0f00] font-black shadow-[0_4px_0_#a65300]`;

/* ---------- A profile ---------- */
const avatarHtml = size => `<div data-part="frame" class="${size} relative shrink-0 rounded-2xl"><div data-part="avatar" class="absolute inset-[6%] rounded-xl overflow-hidden"></div></div>`;

/** compact: the small preview in the shop. */
function heroHtml(p, dressAs, compact = false) {
    const level = levelOf(p.xp), inLevel = p.xp % 100;
    return `
        <div data-dress="${dressAs}" class="${CARD} overflow-hidden" style="border-color:var(--pf-accent)">
            <div data-part="banner" class="${compact ? 'h-12' : 'h-20 sm:h-28'}"></div>
            <div class="${compact ? 'px-3 pb-3' : 'px-4 sm:px-5 pb-4'}">
                <div class="flex gap-3">
                    <div class="${compact ? '-mt-7' : '-mt-9'}">${avatarHtml(compact ? 'w-[72px] h-[72px]' : 'w-24 h-24')}</div>
                    <div class="min-w-0 flex-1 pt-2">
                        <${compact ? 'p' : 'h1'} class="${compact ? 'text-base' : 'text-lg sm:text-xl'} font-black leading-tight break-words"><span data-part="name">${esc(displayName(p))}</span></${compact ? 'p' : 'h1'}>
                        <p data-part="title" class="text-xs sm:text-sm font-bold text-gray-300"></p>
                    </div>
                </div>
                ${compact ? '' : `<div class="mt-3 flex items-center gap-3">
                    <span class="text-xs font-black text-white whitespace-nowrap">${t('level_lbl', { n: level })}</span>
                    <div class="flex-1 h-2.5 bg-[#18181c] rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${inLevel}%;background:var(--pf-accent)"></div></div>
                </div>
                <p class="mt-1 text-[11px] font-bold text-gray-300">${t('pf_to_next', { n: 100 - inLevel, level: level + 1 })}</p>`}
            </div>
        </div>`;
}

function blocksHtml(p, own) {
    const shown = visibleBlocks(p);
    return `<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">${shown.map((b, i) => {
        const name = tr(b.title);
        const tool = (act, icon, label, off) => `<button id="pf-${act}-${b.id}" onclick="moveBlock('${b.id}','${act}')" ${off ? 'disabled' : ''} title="${esc(t(label, { name }))}" aria-label="${esc(t(label, { name }))}" class="w-11 h-11 flex items-center justify-center rounded-xl bg-[#2f2f36] border border-[#42424b] text-gray-100 disabled:opacity-40">${iconHtml(icon, 'w-4 h-4')}</button>`;
        return `
            <section data-block="${b.id}" class="${CARD} p-4 ${b.wide ? 'sm:col-span-2' : ''}">
                <div class="flex items-center justify-between gap-2 mb-3">
                    <h2 class="flex items-center gap-2 text-sm font-black text-white">${iconHtml(b.icon, 'w-4 h-4 text-[color:var(--pf-accent)]')}${name}</h2>
                    ${own && profileEditing ? `<div class="flex gap-1">${tool('up', 'arrow-up', 'pf_up', i === 0)}${tool('down', 'arrow-down', 'pf_down', i === shown.length - 1)}${tool('hide', 'eye-off', 'pf_hide')}</div>` : ''}
                </div>
                ${b.render(p, own)}
            </section>`;
    }).join('')}</div>`;
}

function profilePageHtml() {
    const p = myProfile();
    return `
        ${heroHtml(p, 'me')}
        <button id="pf-edit" onclick="toggleProfileEditing()" class="${profileEditing ? BTN_MAIN : BTN_GREY} w-full flex items-center justify-center gap-2">${iconHtml(profileEditing ? 'check' : 'pencil', 'w-4 h-4')}${t(profileEditing ? 'pf_done' : 'pf_edit')}</button>
        ${profileEditing ? editorHtml(p) : ''}
        <div data-dress="me">${blocksHtml(p, true)}</div>
        ${accountHtml()}`;
}

function editorHtml(p) {
    const hidden = p.hidden.map(id => BLOCKS_BY_ID.get(id)).filter(b => b && (!b.price || p.layout.includes(b.id)));
    return `
        <div class="${CARD} p-4 space-y-4">
            <form onsubmit="saveName(event)" class="space-y-2">
                <label for="pf-name-input" class="block text-sm font-black text-white">${t('pf_name')}</label>
                <div class="flex gap-2">
                    <input id="pf-name-input" value="${esc(p.name)}" maxlength="20" autocomplete="off" aria-describedby="pf-name-rule" class="flex-1 min-w-0 h-11 bg-[#161618] border border-[#55555e] focus:border-[#ff8800] rounded-xl px-3 text-base text-white">
                    <button class="${BTN_GREY}">${t('pf_save')}</button>
                </div>
                <p id="pf-name-rule" class="text-xs text-gray-300">${t('pf_name_rule')}</p>
            </form>
            <div class="space-y-2">
                <h2 class="text-sm font-black text-white">${t('pf_look')}</h2>
                ${Object.entries(COSMETIC_SLOTS).map(([slot, def]) => `
                    <label class="flex items-center justify-between gap-3 text-sm font-bold text-gray-200">${tr(def.label)}
                        <select id="pf-slot-${slot}" onchange="equipFrom(this,'${slot}')" class="h-11 w-3/5 bg-[#161618] border border-[#55555e] rounded-xl px-2 text-white">
                            ${COSMETICS.filter(c => c.slot === slot && owns(c.id)).map(c => `<option value="${c.id}" ${(p.equipped[slot] || def.base) === c.id ? 'selected' : ''}>${esc(tr(c.name))}</option>`).join('')}
                        </select>
                    </label>`).join('')}
            </div>
            ${hidden.length ? `<div class="space-y-2"><h2 class="text-sm font-black text-white">${t('pf_blocks')}</h2><div class="flex flex-wrap gap-2">${hidden.map(b => `<button id="pf-show-${b.id}" onclick="moveBlock('${b.id}','show')" aria-label="${esc(t('pf_show', { name: tr(b.title) }))}" class="${BTN_GREY} flex items-center gap-2">${iconHtml('eye', 'w-4 h-4')}${tr(b.title)}</button>`).join('')}</div></div>` : ''}
        </div>`;
}

function toggleProfileEditing() {
    playSfx('click');
    profileEditing = !profileEditing;
    renderProfileTab('pf-edit');
}

function saveName(event) {
    event.preventDefault();
    const name = document.getElementById('pf-name-input').value.trim().replace(/ +/g, ' ');
    if (!NAME_RULE.test(name)) {
        playSfx('wrong');
        openMsgModal(t('cl_err_title'), t('pf_name_rule'));
        return;
    }
    playSfx('correct');
    state.name = name;
    profileChanged('pf-name-input');
    announce(t('pf_name_saved'));
}

function equipFrom(select, slot) { equip(slot, select.value, select.id); }

function equip(slot, id, focus) {
    if (!owns(id)) return;
    state.equipped = { ...state.equipped, [slot]: id };
    profileChanged(focus);
}

function moveBlock(id, action) {
    playSfx('click');
    const order = visibleBlocks(myProfile()).map(b => b.id), at = order.indexOf(id);
    let focus = `pf-${action}-${id}`;
    if (action === 'hide' || action === 'show') {
        state.hiddenBlocks = action === 'hide' ? [...state.hiddenBlocks, id] : state.hiddenBlocks.filter(b => b !== id);
        focus = `pf-${action === 'hide' ? 'show' : 'hide'}-${id}`;
        if (action === 'show' && !state.layout.includes(id)) state.layout = [...order, id];
    } else {
        const to = at + (action === 'up' ? -1 : 1);
        if (to < 0 || to >= order.length) return;
        [order[at], order[to]] = [order[to], order[at]];
        // Hidden blocks keep a place, so a bought block is never lost
        state.layout = [...order, ...state.layout.filter(b => !order.includes(b))];
        if (to === 0) focus = `pf-down-${id}`;
        if (to === order.length - 1) focus = `pf-up-${id}`;
    }
    profileChanged(focus);
}

/* ---------- Account ---------- */
function accountHtml() {
    const box = inner => `<section id="pf-account" class="${CARD} p-4 space-y-3"><h2 class="text-sm font-black text-white flex items-center gap-2">${iconHtml('cloud', 'w-4 h-4 text-[#60a5fa]')}${t('cl_title')}</h2>${inner}</section>`;
    const text = (key, vars) => `<p class="text-sm text-gray-200">${esc(t(key, vars))}</p>`;
    if (!Cloud.available()) return box(text('cl_soon'));
    if (Cloud.returning) return box(text('cl_loading'));
    if (!Cloud.user) {
        if (Cloud.linked) return box(text(Cloud.status === 'offline' ? 'cl_offline' : 'cl_loading'));
        return box(`${text('cl_why')}<button id="cl-signin" onclick="cloudSignIn()" class="${BTN_MAIN} w-full">${t('cl_signin')}</button><p class="text-xs text-gray-300">${t('cl_privacy')}</p>`);
    }
    return box(`
        <p class="text-sm font-bold text-white break-words">${esc(t('cl_as', { email: Cloud.user.email || '' }))}</p>
        <p id="cl-status" class="text-sm text-gray-200">${t({ syncing: 'cl_syncing', offline: 'cl_offline' }[Cloud.status] || 'cl_saved')}</p>
        <div class="flex flex-wrap gap-2">
            <button id="cl-signout" onclick="cloudSignOut()" class="${BTN_GREY}">${t('cl_signout')}</button>
            <button id="cl-delete" onclick="cloudDelete()" class="${BTN_GREY} !text-red-300">${t('cl_delete')}</button>
        </div>`);
}

function cloudError(e) {
    const code = String(e?.code || e?.message || 'unknown').replace(/^\w+\//, '');
    if (code === 'access_denied') return; // changed their mind on Google's page
    playSfx('wrong');
    const offline = code === 'network-request-failed' || code === 'unavailable' || (!Cloud.sdk && code !== 'expired');
    openMsgModal(t('cl_err_title'), offline ? t('cl_err_net') : t('cl_err_other', { code: code.slice(0, 60) }));
}

async function cloudSignIn() {
    playSfx('click');
    try { await Cloud.signIn(); } catch (e) { cloudError(e); }
}

/** At the start of the app: catches up with other devices, or finishes what the player went to Google for. */
async function startCloud() {
    if (Cloud.returning) {
        switchTab('profile');
        try { if (await Cloud.finishSignIn() === 'delete') cloudDelete(); } catch (e) { cloudError(e); }
        boardState = { rows: null, failed: false };
        renderProfileTab();
    } else await Cloud.start();
    useFreezes();
}

async function cloudSignOut() {
    playSfx('click');
    try { await Cloud.signOut(); } catch (e) { cloudError(e); }
}

function cloudDelete() {
    playSfx('click');
    openConfirmModal(t('cl_delete'), t('cl_delete_body'), async () => {
        try {
            if (!await Cloud.deleteAccount()) return; // comes back from Google and asks again
            boardState = { rows: null, failed: false };
            openMsgModal(t('cl_delete'), t('cl_deleted'));
        } catch (e) { cloudError(e); }
    });
}

/* ---------- Leaderboard ---------- */
async function loadBoard() {
    if (!Cloud.available()) return;
    const kind = boardKind, asked = boardState = { rows: null, failed: false };
    try { asked.rows = await Cloud.top(kind); } catch (_) { asked.failed = true; }
    if (asked === boardState && profileView === 'top') renderProfileTab();
}

/** The loaded players, with this player's own row up to date. */
function boardRows() {
    const score = r => (boardKind === 'week' ? weekXpOf(r) : r.xp), uid = Cloud.user?.uid;
    const rows = (boardState.rows || []).filter(r => r.uid !== uid);
    const full = rows.length >= BOARD_SIZE - 1, me = uid && { ...myProfile(), uid, me: true };
    if (me && score(me) > 0) {
        me.place = rows.filter(r => score(r) > score(me)).length + 1;
        if (full && me.place > rows.length) me.place = `${BOARD_SIZE}+`;
        rows.push(me);
    }
    rows.sort((a, b) => score(b) - score(a));
    rows.forEach((r, i) => { r.place = r.me ? r.place : rows.filter(o => score(o) > score(r)).length + 1; r.score = score(r); });
    return rows;
}

function boardHtml() {
    const note = (key, button = '') => `<div class="${CARD} p-6 text-center space-y-3"><p class="text-sm font-bold text-gray-200">${t(key)}</p>${button}</div>`;
    if (!Cloud.available()) return `<h1 class="sr-only">${t('pf_top')}</h1>${note('cl_soon')}`;
    const rows = boardRows();
    const body = boardState.failed ? note('lb_error', `<button onclick="boardState={rows:null,failed:false};renderProfileTab()" class="${BTN_GREY}">${t('lb_retry')}</button>`)
        : !boardState.rows ? note('lb_loading') : !rows.length ? note('lb_empty')
        : `<ol class="${CARD} p-2 space-y-1">${rows.map((r, i) => `
            <li>
                <button data-dress="${i}" onclick="openPlayer(${i})" class="w-full min-h-[60px] flex items-center gap-3 px-2 py-1.5 rounded-2xl text-left border ${r.me ? 'bg-[#ea7600]/15 border-[#ea7600]/50' : 'border-transparent hover:bg-[#2f2f36]'}">
                    <span class="w-8 shrink-0 text-center font-mono font-black text-sm ${{ 1: 'text-[#ffc800]', 2: 'text-gray-200', 3: 'text-[#f59e6b]' }[r.place] || 'text-gray-300'}">${r.place}</span>
                    ${avatarHtml('w-11 h-11')}
                    <span class="min-w-0 flex-1">
                        <span class="block truncate font-extrabold text-sm"><span data-part="name">${esc(displayName(r))}</span></span>
                        <span class="block truncate text-[11px] font-bold text-gray-300">${r.me ? `${t('lb_you')} • ` : ''}${t('level_lbl', { n: levelOf(r.xp) })}${streakOf(r) ? ` • ${iconHtml('flame', 'inline w-3 h-3 text-[#ff8800]')} ${streakOf(r)}` : ''}</span>
                    </span>
                    <span class="shrink-0 font-mono font-black text-sm text-[#ffc800]">${r.score} XP</span>
                </button>
            </li>`).join('')}</ol>`;
    return `
        <h1 class="sr-only">${t('pf_top')}</h1>
        <div class="grid grid-cols-2 gap-2">${[['week', 'lb_week'], ['all', 'lb_all']].map(([kind, label]) => `<button id="lb-${kind}" onclick="showBoard('${kind}')" aria-pressed="${kind === boardKind}" class="${BTN} border ${kind === boardKind ? 'bg-[#ffc800]/15 border-[#ffc800]/50 text-[#ffc800]' : 'bg-[#232327] border-[#3b3b42] text-gray-200'}">${t(label)}</button>`).join('')}</div>
        ${body}
        ${boardKind === 'week' ? `<p class="text-xs text-gray-300 text-center">${t('lb_reset')}</p>` : ''}
        ${Cloud.user ? '' : accountHtml()}`;
}

function showBoard(kind) {
    playSfx('click');
    boardKind = kind;
    boardState = { rows: null, failed: false };
    renderProfileTab(`lb-${kind}`);
}

function openPlayer(i) {
    const player = boardRows()[i];
    if (player.me) { openProfileView('me'); return; }
    otherProfile = player;
    openProfileView('player');
}

function playerHtml() {
    return `
        <button onclick="openProfileView('top')" class="${BTN_GREY} flex items-center gap-2">${iconHtml('arrow-left', 'w-4 h-4')}${t('pf_back')}</button>
        ${heroHtml(otherProfile, 'other')}
        <div data-dress="other">${blocksHtml(otherProfile, false)}</div>`;
}

/* ---------- Shop ---------- */
const buyButton = (item, call) => (missing(item) > 0
    ? `<button disabled class="${BTN} w-full bg-[#2f2f36] border border-[#42424b] text-gray-300">${t('sh_missing', { price: priceText(missing(item), item.currency) })}</button>`
    : `<button id="sh-buy-${item.id}" onclick="${call}" class="${BTN_MAIN} w-full">${t('sh_buy', { price: priceText(item.price, item.currency) })}</button>`);

function shopHtml() {
    const me = myProfile(), blocks = PROFILE_BLOCKS.filter(b => b.price);
    const heading = text => `<h2 class="text-sm font-black text-white pt-2">${text}</h2>`;
    return `
        <h1 class="sr-only">${t('pf_shop')}</h1>
        <div class="${CARD} p-4 flex items-center justify-between gap-3">
            <div><p class="text-xs font-bold text-gray-300">${t('sh_balance')}</p><p id="sh-balance" class="text-2xl font-black font-mono text-[#ffc800]">${Progress.xpBalance(state)}</p></div>
            <div class="text-right"><p class="text-xs font-bold text-gray-300">Gems</p><p id="sh-gems" class="text-2xl font-black font-mono text-[#6fe01a]">${state.gems}</p></div>
        </div>
        <p class="text-xs text-gray-300">${t('sh_note')}</p>

        ${heading(t('sh_supplies'))}
        ${SUPPLIES.map(item => `
            <div class="${CARD} p-4 space-y-3">
                <div class="flex items-center gap-3">
                    <span class="w-12 h-12 shrink-0 rounded-2xl bg-[#0ea5e9]/15 border border-[#0ea5e9]/40 flex items-center justify-center">${iconHtml(item.icon, 'w-6 h-6 text-[#7dd3fc]')}</span>
                    <div class="min-w-0"><h3 class="text-sm font-black text-white">${tr(item.name)}</h3><p class="text-xs text-gray-200">${tr(item.desc)}</p><p class="text-xs font-bold text-[#7dd3fc]">${t('sh_have', { n: item.count(state), max: item.max })}</p></div>
                </div>
                ${item.count(state) >= item.max ? `<button disabled class="${BTN} w-full bg-[#2f2f36] border border-[#42424b] text-gray-300">${t('sh_full', { n: item.max })}</button>` : buyButton(item, `buySupply('${item.id}')`)}
            </div>`).join('')}

        <div id="sh-preview" class="sticky top-[68px] z-10 space-y-2 bg-[#1b1b1e] rounded-3xl p-1.5 shadow-xl shadow-black/50">
            ${heroHtml(me, 'try', true)}
            ${tryingOn ? tryButton(tryingOn) : `<p class="text-xs font-bold text-gray-200 text-center">${t('sh_try')}</p>`}
        </div>
        ${Object.entries(COSMETIC_SLOTS).map(([slot, def]) => `
            ${heading(tr(def.label))}
            <div data-row="${slot}" class="scroll-row grid grid-flow-col auto-cols-[8.5rem] sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-4 gap-2 overflow-x-auto pb-2 -mx-1 px-1">${COSMETICS.filter(c => c.slot === slot).map(c => {
                const used = (me.equipped[slot] || def.base) === c.id, name = tr(c.name);
                return `<button id="sh-${c.id}" onclick="tryOn('${c.id}')" aria-pressed="${tryingOn?.id === c.id}" data-dress="item:${c.id}" class="${CARD} !rounded-2xl p-2 flex flex-col gap-2 text-left ${tryingOn?.id === c.id ? '!border-[#ff8800]' : ''}">
                    ${swatchHtml(slot)}
                    <span class="text-xs font-extrabold text-white leading-tight">${esc(name)}</span>
                    <span class="mt-auto text-[11px] font-bold ${used ? 'text-[#6fe01a]' : owns(c.id) ? 'text-gray-300' : 'text-[#ffc800]'}">${used ? t('sh_equipped') : c.price === 0 ? t('sh_free') : owns(c.id) ? t('sh_owned') : priceText(c.price, c.currency)}</span>
                </button>`;
            }).join('')}</div>`).join('')}

        ${blocks.length ? heading(t('sh_block_section')) : ''}
        ${blocks.map(b => `
            <div data-dress="me" class="${CARD} p-4 space-y-3">
                <h3 class="flex items-center gap-2 text-sm font-black text-white">${iconHtml(b.icon, 'w-4 h-4 text-[#ffc800]')}${tr(b.title)}</h3>
                ${b.render(me, true)}
                ${owns(b.id) ? `<p class="text-xs font-bold text-[#6fe01a]">${t('sh_owned')}</p>` : buyButton(b, `buyBlock('${b.id}')`)}
            </div>`).join('')}`;
}

/** What a shop tile shows: the part of a profile that the item changes. */
function swatchHtml(slot) {
    if (slot === 'avatar' || slot === 'frame') return `<span class="block mx-auto">${avatarHtml('w-16 h-16')}</span>`;
    if (slot === 'banner') return '<span data-part="banner" class="block h-16 rounded-xl"></span>';
    if (slot === 'theme') return '<span class="block h-10 rounded-xl" style="background:var(--pf-accent)"></span>';
    return `<span class="h-10 flex items-center justify-center text-center text-sm font-black text-white leading-tight"><span data-part="${slot === 'nameStyle' ? 'name' : 'title'}">${esc(displayName(myProfile()))}</span></span>`;
}

function tryButton(item) {
    const used = (state.equipped[item.slot] || COSMETIC_SLOTS[item.slot].base) === item.id;
    if (used) return `<button disabled class="${BTN} w-full bg-[#2f2f36] border border-[#42424b] text-gray-300">${t('sh_equipped')}</button>`;
    if (owns(item.id)) return `<button id="sh-equip" onclick="equip('${item.slot}','${item.id}','sh-${item.id}')" class="${BTN_MAIN} w-full">${t('sh_equip')}</button>`;
    return buyButton(item, `buyCosmetic('${item.id}')`);
}

function tryOn(id) {
    playSfx('click');
    tryingOn = COSMETICS_BY_ID.get(id);
    renderProfileTab(`sh-${id}`);
}

/** Pays, hands the thing over and says so. */
function purchase(item, name, give, focus) {
    if (!Progress.pay(state, item.price, item.currency)) { playSfx('wrong'); return; }
    give();
    playSfx('complete');
    profileChanged(focus);
    announce(t('sh_bought', { name }));
}

function buySupply(id) {
    const item = SUPPLIES.find(s => s.id === id);
    if (item.count(state) < item.max) purchase(item, tr(item.name), () => item.give(state), `sh-buy-${id}`);
}

function buyCosmetic(id) {
    const item = COSMETICS_BY_ID.get(id);
    if (!owns(id)) purchase(item, tr(item.name), () => { state.owned.push(id); state.equipped = { ...state.equipped, [item.slot]: id }; }, `sh-${id}`);
}

function buyBlock(id) {
    const block = BLOCKS_BY_ID.get(id);
    if (!owns(id)) purchase(block, tr(block.title), () => { state.owned.push(id); state.layout = [...visibleBlocks(myProfile()).map(b => b.id), ...state.layout.filter(b => state.hiddenBlocks.includes(b)), id]; }, 'pf-nav-shop');
}
