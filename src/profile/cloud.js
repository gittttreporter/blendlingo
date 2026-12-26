/* ==================== FIREBASE ====================
   Sign-in, syncing and the leaderboard. The app always works from its local save; the cloud only follows.
   Firebase is loaded when it is needed: at the start for signed-in players, otherwise when the profile page opens. */
const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const CLOUD_KEY = 'blendlingo_cloud_v1';
const TICKET_KEY = 'blendlingo_signin_v1';
const BOARD_SIZE = 50;

const Cloud = (() => {
    const SAVE_DELAY = 4000, PUBLISH_GAP = 12_000, BOARD_AGE = 60_000, MINUTE = 60_000;
    let link = { uid: null, base: null, active: false }; // whose progress this device holds, and what the cloud knew last
    try { link = { ...link, ...JSON.parse(store.get(CLOUD_KEY)) }; } catch (_) { /* start unlinked */ }

    let sdk = null, loading = null, user = null, status = 'guest';
    let timer = 0, running = null, again = false, lastPublish = 0, paused = false;
    let answer = readAnswer(), provenAt = 0; // Google's answer when this page was just opened by it, and when the player last signed in there
    const boards = {}, seen = new Map();

    const available = () => !!FIREBASE_CONFIG;
    const saveLink = changes => { link = { ...link, ...changes }; store.set(CLOUD_KEY, JSON.stringify(link)); };
    const setStatus = s => { if (s !== status) { status = s; onCloudChange(); } };
    const saveRef = uid => sdk.db.doc(sdk.store, 'saves', uid);
    const profileRef = uid => sdk.db.doc(sdk.store, 'profiles', uid);

    /** Loads Firebase once. Rejects without a connection, and can be tried again. */
    function load() {
        if (!available()) return Promise.reject(new Error('no-config'));
        loading ??= (async () => {
            const [app, auth, db] = await Promise.all(['app', 'auth', 'firestore-lite'].map(name => import(`${FIREBASE_SDK}firebase-${name}.js`)));
            const { emulators, clientId, ...config } = FIREBASE_CONFIG;
            const instance = app.initializeApp(config);
            sdk = { auth, db, session: auth.getAuth(instance), store: db.getFirestore(instance) };
            if (emulators) {
                auth.connectAuthEmulator(sdk.session, emulators.auth, { disableWarnings: true });
                db.connectFirestoreEmulator(sdk.store, ...emulators.firestore);
            }
            await sdk.session.authStateReady();
            user = sdk.session.currentUser;
            auth.onAuthStateChanged(sdk.session, next => {
                user = next;
                if (!next) { clearTimeout(timer); saveLink({ active: false }); setStatus('guest'); }
                onCloudChange();
            });
        })().catch(e => { loading = null; throw e; });
        return loading;
    }

    /** At the start of the app: catches up with other devices. Never throws. */
    async function start() {
        if (!available() || !link.active) return;
        setStatus('syncing');
        try { await load(); } catch (_) { setStatus('offline'); return; }
        if (user) await sync();
    }

    function schedule(delay) {
        clearTimeout(timer);
        timer = setTimeout(() => { timer = 0; sync(); }, delay);
    }

    /** The app calls this after every save. */
    function changed() {
        if (user && !paused) schedule(SAVE_DELAY);
        else if (link.active && !sdk && !loading) schedule(SAVE_DELAY); // was offline at the start
    }

    function sync() {
        if (paused) return Promise.resolve();
        if (running) { again = true; return running; }
        running = (async () => {
            try {
                if (!sdk && link.active) await load();
                if (!user) return;
                setStatus('syncing');
                await syncSave();
                setStatus('saved');
                await publish();
            } catch (e) {
                setStatus('offline');
                if (navigator.onLine !== false) schedule(60_000);
            }
        })().finally(() => {
            running = null;
            if (again) { again = false; schedule(SAVE_DELAY); }
        });
        return running;
    }

    async function syncSave() {
        const { uid } = user, known = link.uid === uid;
        // Progress of somebody else who used this device before is never mixed in
        const stranger = !!link.uid && !known, mine = stranger ? createDefaultState() : state;
        mine.name ||= (known && link.base?.name) || `Cube${1000 + Math.floor(Math.random() * 9000)}`; // a name in the cloud wins over this one
        const local = Progress.pick(mine);
        const merged = await sdk.db.runTransaction(sdk.store, async tx => {
            const doc = await tx.get(saveRef(uid));
            let cloud = null;
            try { cloud = doc.exists() ? JSON.parse(doc.data().data) : null; } catch (_) { /* damaged: replace it */ }
            const result = cloud ? Progress.merge(known ? link.base : null, local, cloud) : local;
            const data = JSON.stringify(result);
            if (!cloud || data !== doc.data().data) tx.set(saveRef(uid), { data, updated: sdk.db.serverTimestamp() });
            return result;
        });
        if (user?.uid !== uid || paused) return;
        const base = Progress.pick(sanitizeState(merged));
        // Something may have been earned while this was on its way
        const now = stranger ? local : Progress.pick(state);
        saveLink({ uid, base, active: true });
        adoptState(Progress.merge(local, now, base));
    }

    /** Updates the public profile. A refusal is not an error: the progress itself is already saved. */
    async function publish() {
        const { uid } = user, wait = lastPublish + PUBLISH_GAP - Date.now();
        if (wait > 0) { schedule(wait); return; }
        const doc = await sdk.db.getDoc(profileRef(uid));
        const before = doc.exists() ? doc.data() : null, wanted = Progress.publicProfile(state), next = Progress.limitUpload(wanted, before);
        const plain = p => JSON.stringify(Object.keys(next).sort().map(k => (k === 'equipped' ? Object.entries(p[k] || {}).sort() : p[k])));
        if (before && plain(before) === plain(next)) return;
        lastPublish = Date.now();
        try {
            await sdk.db.setDoc(profileRef(uid), { ...next, updated: sdk.db.serverTimestamp() });
        } catch (e) {
            if (e.code !== 'permission-denied') throw e;
        }
        if (next.xp < wanted.xp) schedule(PUBLISH_GAP);
    }

    /** Opens Google's sign-in page in this tab. A pop-up would stay blank in browsers inside other apps. */
    async function goToGoogle(purpose) {
        await load(); // without a connection it fails here and not on an error page
        const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
        const ticket = { purpose, state: random(), nonce: random(), at: Date.now() };
        store.set(TICKET_KEY, JSON.stringify(ticket));
        location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
            client_id: FIREBASE_CONFIG.clientId, redirect_uri: new URL('.', location.href).href, response_type: 'id_token',
            scope: 'openid email profile', state: ticket.state, nonce: ticket.nonce, hl: currentLang,
            ...(user?.email ? { login_hint: user.email } : { prompt: 'select_account' })
        })}`);
    }

    /** What Google put behind the # of the address: { purpose, token } or { purpose, error }. Anything this device did not ask for is refused. */
    function readAnswer() {
        const found = new URLSearchParams(location.hash.slice(1)), token = found.get('id_token'), error = found.get('error');
        if (!found.get('state') || !(token || error)) return null;
        history.replaceState(null, '', location.pathname + location.search); // the token does not stay in the address
        let ticket = null, nonce = null;
        try { ticket = JSON.parse(store.get(TICKET_KEY)); } catch (_) { /* no ticket */ }
        store.set(TICKET_KEY, '');
        if (ticket?.state !== found.get('state') || Date.now() - ticket.at > 30 * MINUTE) return { error: 'expired' };
        if (error) return { purpose: ticket.purpose, error };
        try { nonce = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).nonce; } catch (_) { /* damaged */ }
        return nonce === ticket.nonce ? { purpose: ticket.purpose, token } : { error: 'expired' };
    }

    const signIn = () => goToGoogle('signin');

    /** Uses Google's answer. Returns what the player wanted: 'signin' or 'delete'. */
    async function finishSignIn() {
        try {
            const { purpose, token, error } = answer;
            if (error) throw Object.assign(new Error(error), { code: error });
            await load();
            const proof = sdk.auth.GoogleAuthProvider.credential(token);
            if (purpose === 'delete' && user) await sdk.auth.reauthenticateWithCredential(user, proof);
            else await signedIn(await sdk.auth.signInWithCredential(sdk.session, proof));
            provenAt = Date.now();
            return purpose;
        } finally {
            answer = null;
        }
    }

    async function signedIn(result) {
        user = result.user;
        lastPublish = 0;
        await sync();
    }

    async function signOut() {
        clearTimeout(timer);
        await sync();
        await sdk.auth.signOut(sdk.session);
    }

    /** Deletes the online data first, because nobody may do that once the account is gone. Returns false when Google has to be asked first. */
    async function deleteAccount() {
        const account = user;
        if (Date.now() - Math.max(provenAt, Date.parse(account.metadata.lastSignInTime)) > 4 * MINUTE) { // Firebase wants a fresh sign-in
            await goToGoogle('delete');
            return false;
        }
        paused = true;
        clearTimeout(timer);
        try {
            await running;
            await sdk.db.writeBatch(sdk.store).delete(profileRef(account.uid)).delete(saveRef(account.uid)).commit();
            await sdk.auth.deleteUser(account);
            saveLink({ uid: null, base: null, active: false });
            Object.keys(boards).forEach(k => delete boards[k]);
            return true;
        } finally {
            paused = false;
        }
    }

    /** The best players: [{ uid, ...profile }]. kind: 'week' or 'all'. */
    async function top(kind) {
        const cached = boards[kind];
        if (cached && Date.now() - cached.at < BOARD_AGE) return cached.rows;
        await load();
        const { collection, getDocs, limit, orderBy, query, where } = sdk.db, all = collection(sdk.store, 'profiles');
        const found = await getDocs(kind === 'week'
            ? query(all, where('weekScore', '>', Progress.weekOf() * WEEK_SCORE), orderBy('weekScore', 'desc'), limit(BOARD_SIZE))
            : query(all, where('xp', '>', 0), orderBy('xp', 'desc'), limit(BOARD_SIZE)));
        const rows = found.docs.map(d => ({ ...cleanProfile(d.data()), uid: d.id }));
        rows.forEach(r => seen.set(r.uid, r));
        boards[kind] = { at: Date.now(), rows };
        return rows;
    }

    document.addEventListener('visibilitychange', () => { if (document.hidden && timer) sync(); });
    window.addEventListener('online', () => { if (link.active) sync(); });

    return {
        available, load, start, changed, sync, signIn, finishSignIn, signedIn, signOut, deleteAccount, top,
        profile: uid => seen.get(uid),
        get status() { return status; }, get user() { return user; }, get linked() { return link.active; }, get returning() { return !!answer; }, get sdk() { return sdk; }
    };
})();
