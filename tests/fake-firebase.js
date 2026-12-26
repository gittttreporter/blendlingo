// A stand-in for Firebase: the same functions the app uses, with one shared "server" in the test.
// The real SDK and the real security rules are tested in tests-firebase/, with the Firebase emulators.
import { readFileSync } from 'node:fs';

const CONFIG = { apiKey: 'fake', authDomain: 'fake', projectId: 'fake', appId: 'fake' };
export const APP = 'https://blendlingo.test/';

export const appPage = config => readFileSync('dist/index.html', 'utf8').replace(/const FIREBASE_CONFIG = [\s\S]*?;\n/, () => `const FIREBASE_CONFIG = ${JSON.stringify(config)};\n`);

const MODULES = {
    'firebase-app.js': 'export const initializeApp = c => ({ c });',
    'firebase-auth.js': `
        const session = { currentUser: null, listeners: [], async authStateReady() { const u = localStorage.fakeUser; if (u) this.currentUser = make(JSON.parse(u)); } };
        const make = u => ({ ...u, metadata: { lastSignInTime: new Date(Date.now() - (window.oldSignIn ? 864e5 : 0)).toUTCString() } });
        const set = u => { if (u) localStorage.fakeUser = JSON.stringify(u); else localStorage.removeItem('fakeUser'); session.currentUser = u && make(u); session.listeners.forEach(f => f(session.currentUser)); return { user: session.currentUser }; };
        export class GoogleAuthProvider {}
        export const getAuth = () => session;
        export const onAuthStateChanged = (s, f) => { s.listeners.push(f); Promise.resolve().then(() => f(s.currentUser)); };
        export const signInWithPopup = async () => { const r = await window.fakeServer('signIn'); if (r.error) throw Object.assign(new Error(r.error), { code: r.error }); return set(r); };
        export const reauthenticateWithPopup = async () => { await window.fakeServer('reauth'); };
        export const signOut = async () => { set(null); };
        export const deleteUser = async u => { await window.fakeServer('deleteUser', u.uid); set(null); };`,
    'firebase-firestore-lite.js': `
        const call = async (...a) => { const r = await window.fakeServer(...a); if (r?.error) throw Object.assign(new Error(r.error), { code: r.error }); return r; };
        const snap = (id, data) => ({ id, exists: () => !!data, data: () => data });
        const me = () => JSON.parse(localStorage.fakeUser || 'null')?.uid;
        export const getFirestore = () => ({});
        export const serverTimestamp = () => '__now__';
        export const doc = (db, col, id) => ({ col, id });
        export const getDoc = async r => snap(r.id, await call('get', r.col, r.id));
        export const setDoc = (r, data) => call('set', r.col, r.id, data, me());
        export const runTransaction = async (db, f) => {
            for (;;) {
                const reads = [], writes = [];
                const result = await f({ get: async r => { const d = await call('get', r.col, r.id); reads.push([r.col, r.id, JSON.stringify(d)]); return snap(r.id, d); }, set: (r, d) => writes.push([r.col, r.id, d]) });
                if ((await call('commit', reads, writes, me())) === 'ok') return result;
            }
        };
        export const writeBatch = () => { const refs = []; const b = { delete: r => (refs.push([r.col, r.id]), b), commit: () => call('deleteAll', refs) }; return b; };
        export const collection = (db, name) => name;
        export const where = (field, op, value) => ({ where: field, value });
        export const orderBy = field => ({ orderBy: field });
        export const limit = n => ({ limit: n });
        export const query = (col, ...parts) => Object.assign({ col }, ...parts);
        export const getDocs = async q => ({ docs: (await call('query', q)).map(([id, d]) => snap(id, d)) });`
};

export class FakeServer {
    docs = new Map(); // "saves/uid" -> data
    user = { uid: 'ana', email: 'ana@example.com' }; // who signs in next
    offline = false; signInError = null; calls = []; refusePublish = false;

    get(path) { const d = this.docs.get(path); return d && JSON.parse(JSON.stringify(d)); }
    save(uid) { const d = this.get(`saves/${uid}`); return d && JSON.parse(d.data); }

    async handle(op, ...args) {
        this.calls.push(op);
        if (op === 'signIn') return this.signInError ? { error: this.signInError } : this.user;
        if (op === 'reauth') return null;
        if (this.offline) return { error: 'unavailable' };
        const now = data => ({ ...data, updated: Date.now() });
        switch (op) {
            case 'get': return this.get(`${args[0]}/${args[1]}`) || null;
            case 'set': {
                const [col, id, data, me] = args;
                if (me !== id || this.refusePublish) return { error: 'permission-denied' };
                this.docs.set(`${col}/${id}`, now(data));
                return null;
            }
            case 'commit': {
                const [reads, writes] = args;
                if (reads.some(([c, i, seen]) => JSON.stringify(this.get(`${c}/${i}`) || null) !== seen)) return 'again';
                writes.forEach(([c, i, d]) => this.docs.set(`${c}/${i}`, now(d)));
                return 'ok';
            }
            case 'deleteAll': args[0].forEach(([c, i]) => this.docs.delete(`${c}/${i}`)); return null;
            case 'deleteUser': return null;
            case 'query': {
                const [q] = args;
                return [...this.docs].filter(([k]) => k.startsWith(`${q.col}/`)).map(([k, d]) => [k.split('/')[1], d])
                    .filter(([, d]) => d[q.where] > q.value).sort((a, b) => b[1][q.orderBy] - a[1][q.orderBy]).slice(0, q.limit);
            }
        }
    }

    /** Opens the app on a new device. */
    async device(browser, { lang = 'en', state = null, problems = [], ...options } = {}) {
        const context = await browser.newContext({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce', ...options });
        const page = await context.newPage();
        page.on('pageerror', e => problems.push(e.message));
        page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GL Driver|Failed to load resource/.test(m.text())) problems.push(m.text()); });
        await page.exposeFunction('fakeServer', (...a) => this.handle(...a));
        await context.route(/^https?:/, route => {
            const url = route.request().url(), file = url.split('/').pop();
            const headers = { 'access-control-allow-origin': '*' };
            if (url === APP) return route.fulfill({ contentType: 'text/html', body: appPage(CONFIG) });
            if (MODULES[file]) return this.offline ? route.abort() : route.fulfill({ contentType: 'text/javascript', headers, body: MODULES[file] });
            return route.fulfill({ contentType: 'text/css', headers, body: '' });
        });
        await page.addInitScript(([l, s]) => {
            if (localStorage.seeded) return;
            localStorage.seeded = '1';
            localStorage.setItem('blendlingo_lang_v1', l);
            if (s) localStorage.setItem('blendlingo_state_v1', JSON.stringify(s));
        }, [lang, state]);
        await page.goto(APP);
        return page;
    }
}
