/* ===== account.js ===== */
/* Signing in: the session, its renewal, and the screens around it. Talks to GoTrue through Station's own address. */
'use strict';

const Account = (() => {
  const KEY = 'station.session', LAST = 'station.last', PENDING = 'station.pending', PKCE = 'station.pkce';
  const MIN = 10;
  const RENEW_EARLY = 60000;
  const load = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const save = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const fail = (message, more) => Object.assign(new Error(message), more);
  let config = null; // from /config.json: is the bot check on, is Google set up
  /* Needed only by the forms, so someone already signed in never waits for it. Offline it stays null and is retried. */
  async function loadConfig() {
    if (!config) try { const r = await fetch('/config.json', { cache: 'no-store' }); if (r.ok) config = await r.json(); } catch (e) {}
    return config;
  }
  let typed = ''; // the password from the sign-up form, kept in memory only until the email is confirmed

  /* ---------- requests ---------- */
  async function call(path, { method = 'POST', body, token } = {}) {
    let r;
    try { r = await fetch('/auth/v1/' + path, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }); }
    catch (e) { throw fail('Can’t reach Station. Check your connection and try again.', { offline: true }); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const code = j.error_code || j.code || j.error || ''; const msg = j.msg || j.message || j.error_description || '';
    const text = r.status >= 500 || !code && r.status !== 429 ? 'Sign-in isn’t working right now. Try again in a moment.'
      : r.status === 429 || /rate_limit/.test(code) ? 'Too many tries. Wait a minute and try again.'
      : code === 'captcha_failed' ? 'The check that you’re a person didn’t pass. Try again.'
      : code === 'otp_expired' ? 'That code isn’t right, or it has expired. Check it, or send a new one.'
      : code === 'invalid_credentials' || code === 'invalid_grant' ? 'Wrong email or password.'
      : code === 'weak_password' ? `That password is too easy to guess. Use at least ${MIN} characters.`
      : code === 'same_password' ? 'That’s already your password. Choose a different one.'
      : code === 'signup_disabled' ? 'New accounts are closed right now.'
      : code === 'validation_failed' || code === 'email_address_invalid' ? 'Enter a valid email address.'
      : msg || 'Something went wrong. Try again.';
    throw fail(text, { status: r.status, code });
  }
  function keep(s) {
    if (!s.access_token || !s.refresh_token || !s.user) throw fail('Something went wrong. Try again.');
    const out = { userId: s.user.id, email: s.user.email || '', access: s.access_token, refresh: s.refresh_token, exp: Date.now() + (s.expires_in || 3600) * 1000 };
    save(KEY, out); save(LAST, { userId: out.userId, email: out.email }); return out;
  }
  const session = () => { const s = load(KEY); return s && s.userId && s.refresh ? s : null; };

  /* A token that works now. Only a clear refusal from the sign-in service ends the sign-in (it always gives a reason
     code). Being offline, or an error page from something in front of the server, never does. */
  async function token(force, userId) {
    const mine = s => { if (userId && s.userId !== userId) throw fail('Someone else has signed in on this browser.', { signedOut: true, other: true }); return s; };
    const usable = s => s && !force && s.exp - RENEW_EARLY > Date.now();
    const first = session(); if (!first) throw fail('You’re signed out.', { signedOut: true });
    if (usable(mine(first))) return first.access;
    const renew = async () => {
      const s = session(); if (!s) throw fail('You’re signed out.', { signedOut: true });
      mine(s); if (usable(s) || s.refresh !== first.refresh) return s.access; // another tab already renewed it
      try {
        const got = await call('token?grant_type=refresh_token', { body: { refresh_token: s.refresh } });
        const now = session(); // someone may have signed out, or in, while this was on its way
        if (!now) throw fail('You’re signed out.', { signedOut: true, status: 0 });
        if (now.refresh !== s.refresh) { mine(now); throw fail('The sign-in changed. Try again.', { status: 0 }); }
        return keep(got).access;
      }
      catch (e) {
        if (![400, 401, 403].includes(e.status) || !e.code) throw e;
        const now = session(); if (now && now.refresh !== s.refresh) return mine(now).access;
        save(KEY, null); await loadConfig(); show('expired');
        throw fail('Your sign-in has expired. Sign in again.', { signedOut: true });
      }
    };
    return navigator.locks ? navigator.locks.request('station-token', renew) : renew();
  }

  /* ---------- bot check (Cloudflare Turnstile), loaded only when a form needs it ---------- */
  let turnstile = null;
  async function person() {
    if (!await loadConfig()) throw fail('Can’t reach Station. Check your connection and try again.', { offline: true });
    if (!config.turnstileSiteKey) return {};
    const bad = () => fail('The check that you’re a person didn’t pass. Try again.');
    if (!turnstile) turnstile = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload = () => ok(window.turnstile); s.onerror = () => { turnstile = null; no(fail('Couldn’t load the check that you’re a person. Check your connection and try again.')); }; document.head.appendChild(s); });
    const ts = await turnstile; const box = $('#acHuman'); box.innerHTML = '<div></div>';
    const captcha_token = await new Promise((ok, no) => {
      const id = ts.render(box.firstElementChild, { sitekey: config.turnstileSiteKey, execution: 'execute', appearance: 'interaction-only', size: 'flexible', callback: ok, 'error-callback': () => { no(bad()); return true; }, 'timeout-callback': () => no(bad()) });
      ts.execute(id);
    });
    return { gotrue_meta_security: { captcha_token } };
  }

  /* ---------- Google (PKCE: the code that comes back is useless without the secret kept here) ---------- */
  const b64url = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  async function google() {
    const v = b64url(crypto.getRandomValues(new Uint8Array(32))); save(PKCE, { v, at: Date.now() });
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
    location.assign('/auth/v1/authorize?' + new URLSearchParams({ provider: 'google', redirect_to: location.origin + '/', code_challenge: challenge, code_challenge_method: 's256' }));
  }
  /* Coming back from Google: returns a message if it didn't work. */
  async function comeBack() {
    const q = new URLSearchParams(location.search); const code = q.get('code'), error = q.get('error'); if (!code && !error) return '';
    history.replaceState(null, '', location.pathname + (/^#[a-z0-9]+$/.test(location.hash) ? location.hash : ''));
    const p = load(PKCE); save(PKCE, null);
    if (error) return error === 'access_denied' && !/full right now|paused/i.test(q.get('error_description') || '') ? 'Google sign-in was cancelled.' : String(q.get('error_description') || 'Google sign-in didn’t work. Try again.').slice(0, 200);
    if (!p || Date.now() - p.at > 600000) return 'That Google sign-in took too long or started in another browser. Try again.';
    try { await enter(await call('token?grant_type=pkce', { body: { auth_code: code, code_verifier: p.v } })); return ''; }
    catch (e) { return e.offline ? e.message : 'Google sign-in didn’t work. Try again.'; }
  }

  /* ---------- screens ---------- */
  const email = () => $('#acEmail').value.trim().toLowerCase();
  const goodEmail = () => { const e = email(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw fail('Enter a valid email address.'); return e; };
  const goodPass = v => { if (v.length < MIN) throw fail(`Use at least ${MIN} characters for your password.`); if (new TextEncoder().encode(v).length > 72) throw fail('That password is too long. Use 72 characters or fewer.'); return v; };
  const enter = async raw => { const s = keep(raw); save(PENDING, null); typed = ''; await api.onSignedIn(s); };
  const emailField = v => `<div class="field"><label for="acEmail">Email</label><input class="input" id="acEmail" type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required value="${esc(v || '')}"></div>`;
  const passField = (id, label, auto) => `<div class="field"><label for="${id}">${label}</label><input class="input" id="${id}" type="password" autocomplete="${auto}" required></div>`;
  const link = (to, label) => `<button type="button" data-ac="${to}">${label}</button>`;
  const googleBtn = () => config && config.googleEnabled ? `<div class="ac-or">or</div><button type="button" class="btn" data-ac="google">Continue with Google</button>` : '';
  const pending = () => { const p = load(PENDING); return p && Date.now() - p.at < 3600000 ? p : null; };

  const legal = lead => `<p class="small muted">${lead}<a href="/terms.html" target="_blank" rel="noopener">Terms</a> and <a href="/privacy.html" target="_blank" rel="noopener">Privacy policy</a>.</p>`;
  const SCREENS = {
    signin: {
      title: 'Sign in', go: 'Sign in',
      html: o => emailField(o.email) + passField('acPass', 'Password', 'current-password'), after: () => googleBtn() + legal(config && config.googleEnabled ? 'Continuing with Google creates an account if you don’t have one. That means you agree to the ' : 'Station’s '),
      links: () => link('signup', 'Create an account') + link('forgot', 'Forgot your password?'),
      async submit() {
        const e = goodEmail(), password = $('#acPass').value;
        try { await enter(await call('token?grant_type=password', { body: Object.assign({ email: e, password }, await person()) })); }
        catch (err) {
          if (err.code !== 'email_not_confirmed') throw err;
          typed = password.length >= MIN ? password : ''; await call('resend', { body: Object.assign({ type: 'signup', email: e }, await person()) }).catch(() => {});
          save(PENDING, { email: e, type: 'signup', at: Date.now() }); show('code');
        }
      },
    },
    signup: {
      title: 'Create an account', go: 'Create account',
      html: o => emailField(o.email) + passField('acPass', `Password (at least ${MIN} characters)`, 'new-password') + `<p class="small muted">Your data is encrypted in storage. Station's server holds the key, so the person who runs it, Neeor, could technically read it. Other users can't.</p>` + legal('By creating an account you agree to the '), after: googleBtn,
      links: () => link('signin', 'I already have an account'),
      async submit() {
        const e = goodEmail(), password = goodPass($('#acPass').value);
        try { await call('signup', { body: Object.assign({ email: e, password }, await person()) }); }
        catch (err) { if (!/already_exists|email_exists/.test(err.code || '')) throw err; } // same next screen either way
        typed = password; save(PENDING, { email: e, type: 'signup', at: Date.now() }); show('code');
      },
    },
    code: {
      title: 'Check your email', go: 'Continue',
      html() { const p = pending(); return `<p>If that address can be used, we’ve sent a 6-digit code to <b>${esc(p.email)}</b>.</p><div class="field"><label for="acCode">Code</label><input class="input ac-code" id="acCode" inputmode="numeric" autocomplete="one-time-code" maxlength="9" required></div>${p.type === 'signup' ? '<p class="small muted">Nothing there? Check spam. If you already have an account, no code is sent: sign in or reset your password instead.</p>' : '<p class="small muted">Nothing there? Check spam, or send a new code.</p>'}`; },
      links: () => link('resend', 'Send a new code') + link('signin', 'Back to sign in'),
      async submit() {
        const p = pending(); const code = $('#acCode').value.replace(/\D/g, ''); if (code.length !== 6) throw fail('Enter the 6-digit code from the email.');
        const s = await call('verify', { body: { type: p.type, email: p.email, token: code } });
        // The proven address always sets its password next, so one typed by someone else earlier can't work.
        proven = s;
        if (p.type === 'signup' && typed) { try { await setPassword(typed); return; } catch (err) { if (err.status && err.status < 500) typed = ''; } }
        show('newpass');
      },
    },
    newpass: {
      title: 'Choose a password', go: 'Save and continue',
      html: () => passField('acNew', `New password (at least ${MIN} characters)`, 'new-password'), links: () => '',
      async submit() { await setPassword(goodPass($('#acNew').value)); },
    },
    forgot: {
      title: 'Reset your password', go: 'Email me a code',
      html: o => `<p class="small muted">We’ll email you a code. Your data stays as it is.</p>` + emailField(o.email), links: () => link('signin', 'Back to sign in'),
      async submit() { const e = goodEmail(); await call('recover', { body: Object.assign({ email: e }, await person()) }); save(PENDING, { email: e, type: 'recovery', at: Date.now() }); show('code'); },
    },
  };
  SCREENS.wait = { title: 'Getting your data…', html: () => '<p class="small muted">This happens the first time you sign in on a device.</p>', links: () => '', async submit() {} };
  SCREENS.retry = { title: 'Couldn’t get your data', go: 'Try again', html: () => '<p class="small muted">Nothing is lost. Station needs a connection the first time it opens on a device.</p>', links: () => '', async submit() { location.reload(); await new Promise(() => {}); } };
  /* A new account's two questions. Nothing is saved until both are answered. */
  let answers = null, answered = null;
  SCREENS.name = { title: 'What should Station call you?', go: 'Continue', html: () => `<div class="field"><label for="acName">Name</label><input class="input" id="acName" autocomplete="given-name" maxlength="60"></div>`, links: () => '', async submit() { answers = { name: $('#acName').value.trim() }; show('addons'); } };
  SCREENS.addons = { title: 'Add-ons', go: 'Open Station', html: () => `<p class="small muted">Optional parts that start off. You can change this any time in Settings.</p><div class="stack-s">${Addons.list.map(a => `<label class="check tall"><input type="checkbox" name="addon" value="${a.id}"><span>${esc(a.label)}<br><span class="small muted">${esc(a.desc)}</span></span></label>`).join('')}</div>`, links: () => link('name', 'Back'), async submit() { answers.addons = $$('#account [name="addon"]:checked').map(i => i.value); answered(answers); } };
  SCREENS.expired = Object.assign({}, SCREENS.signin, { title: 'Sign in again', intro: 'Your sign-in has expired. Anything you added on this device is still here.' });
  let proven = null; // the session from a correct code, not saved until a password is set
  async function setPassword(password) {
    try { await call('user', { method: 'PUT', token: proven.access_token, body: { password } }); } catch (e) { if (e.code !== 'same_password') throw e; }
    await enter(proven);
  }

  function show(name, { message = '' } = {}) {
    if (name === 'code' && !pending()) name = 'signin';
    const root = $('#account'); const sc = SCREENS[name]; const prev = $('#acEmail'); const last = load(LAST);
    const known = (prev && prev.value.trim()) || (pending() || {}).email || (last && last.email) || '';
    saveOpenEditors();
    root.hidden = false; root.dataset.screen = name; document.body.classList.add('signed-out');
    root.innerHTML = `<main class="ac"><p class="ac-brand">Station</p><h1>${sc.title}</h1>${sc.intro ? `<p>${sc.intro}</p>` : ''}
      <form novalidate>${sc.html({ email: known })}<div id="acHuman"></div><div class="notice warn" id="acMsg" role="alert" ${message ? '' : 'hidden'}>${esc(message)}</div>${sc.go ? `<button class="btn primary" id="acGo" type="submit">${sc.go}</button>` : ''}${sc.after ? sc.after() : ''}</form>
      <div class="ac-links">${sc.links()}</div></main>`;
    const f = $$('input', root).find(i => !i.value) || $('input', root); if (f) f.focus();
  }
  const say = (text, ok) => { const m = $('#acMsg'); if (!m) return; m.textContent = text; m.className = 'notice ' + (ok ? 'ok' : 'warn'); m.hidden = !text; };
  async function busy(fn) {
    const btns = $$('#account button'); btns.forEach(b => { b.disabled = true; }); say('');
    try { await fn(); } catch (e) { if (!e.message || e instanceof TypeError) console.error(e); say(e.message || 'Something went wrong. Try again.'); }
    btns.forEach(b => { b.disabled = false; });
  }
  function wire() {
    const root = $('#account');
    root.addEventListener('submit', e => { e.preventDefault(); busy(() => SCREENS[root.dataset.screen].submit()); });
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-ac]'); if (!b) return; const to = b.dataset.ac;
      if (to === 'google') return busy(google);
      if (to === 'resend') return busy(async () => { const p = pending(); if (!p) return show('signin'); await call(p.type === 'signup' ? 'resend' : 'recover', { body: Object.assign(p.type === 'signup' ? { type: 'signup' } : {}, { email: p.email }, await person()) }); say('Sent. It can take a minute to arrive.', true); });
      if (to === 'signin') { save(PENDING, null); typed = ''; }
      show(to);
    });
  }

  const api = {
    session, token, show,
    setUp: () => new Promise(ok => { answered = ok; show('name'); }),
    hide() { const root = $('#account'); root.hidden = true; root.innerHTML = ''; document.body.classList.remove('signed-out'); },
    /* Forget who was signed in here, and tell the server if it can be reached. */
    async signOut() {
      const s = session(); save(KEY, null); save(LAST, null); save(PENDING, null); save(PKCE, null);
      if (s) await Promise.race([call('logout?scope=local', { token: s.access }).catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
    },
    /* What happens once someone is in. Starting the page again gives every account a clean slate. */
    onSignedIn: async () => { location.reload(); await new Promise(() => {}); },
    /* True when someone is signed in and the app can open; otherwise the sign-in screen is up. */
    async start() {
      wire();
      const back = /[?&](code|error)=/.test(location.search);
      if (session() && !back) return true;
      await loadConfig();
      const message = back ? await comeBack() : '';
      if (session()) return true;
      show(pending() && !message ? 'code' : load(LAST) ? 'expired' : 'signin', { message });
      return false;
    },
  };
  return api;
})();
