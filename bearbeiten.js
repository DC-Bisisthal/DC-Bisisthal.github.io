// Bearbeiten-Modus der Website: Texte ändern, Abschnitte hinzufügen, Bilder hochladen.
// Speichert direkt ins GitHub-Repository. Der GitHub-Zugang liegt verschlüsselt in zugang.json
// und wird nur mit dem Bearbeiten-Passwort entschlüsselt.
(() => {
  const REPO = 'DC-Bisisthal/DC-Bisisthal.github.io';
  const BRANCH = 'main';
  const DATEI = '_data/seite.json';
  const API = 'https://api.github.com/repos/' + REPO;
  const MAX_PX = 2000;

  let token = null, daten = null, uploads = [], editor = null, geaendert = false;

  // ---------- Hilfsfunktionen ----------
  const h = (tag, props = {}, ...kinder) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v ?? '';
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kinder.flat()) if (k != null && k !== false) el.append(k);
    return el;
  };
  const b64 = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const utf8b64 = s => b64(new TextEncoder().encode(s));

  async function schluessel(passwort, salt) {
    const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(passwort), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, basis, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function verschluesseln(text, passwort) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await schluessel(passwort, salt), new TextEncoder().encode(text));
    return { salt: b64(salt), iv: b64(iv), daten: b64(ct) };
  }
  async function entschluesseln(z, passwort) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(z.iv) }, await schluessel(passwort, unb64(z.salt)), unb64(z.daten));
    return new TextDecoder().decode(pt);
  }

  async function gh(pfad, opts = {}) {
    const r = await fetch(API + pfad, { ...opts, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', ...(opts.headers || {}) } });
    if (!r.ok) throw new Error('GitHub antwortet ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r.status === 204 ? null : r.json();
  }

  // ---------- Dialog ----------
  function dialog(titel, inhalt, knoepfe) {
    return new Promise(resolve => {
      const d = h('dialog', { class: 'be-dialog' },
        h('form', { method: 'dialog', onsubmit: e => { e.preventDefault(); d.close(); resolve(true); } },
          h('h3', {}, titel), inhalt,
          h('div', { class: 'be-knoepfe' },
            h('button', { type: 'button', class: 'be-btn', onclick: () => { d.close(); resolve(false); } }, 'Abbrechen'),
            h('button', { type: 'submit', class: 'be-btn be-primaer' }, knoepfe || 'OK'))));
      d.addEventListener('close', () => setTimeout(() => d.remove(), 0));
      document.body.append(d); d.showModal();
    });
  }
  function meldung(text, art = '') {
    let m = document.querySelector('.be-meldung');
    if (!m) { m = h('div', { class: 'be-meldung', role: 'status' }); document.body.append(m); }
    m.className = 'be-meldung ' + art; m.textContent = text; m.hidden = !text;
  }

  // ---------- Anmelden ----------
  async function anmelden(passwortAusLink) {
    const gemerkt = localStorage.getItem('be-token');
    if (gemerkt) { token = gemerkt; return true; }
    const r = await fetch('/zugang.json', { cache: 'no-store' });
    if (r.status === 404) return einrichten();
    const zugang = await r.json();
    let pw = passwortAusLink;
    for (let versuch = 0; versuch < 5; versuch++) {
      if (!pw) {
        const feld = h('input', { type: 'password', class: 'be-feld', autocomplete: 'current-password', required: true });
        const fehler = versuch ? h('p', { class: 'be-fehler' }, 'Passwort falsch. Bitte nochmals versuchen.') : null;
        const ok = await dialog('Website bearbeiten', [fehler, h('label', {}, 'Passwort', feld)], 'Anmelden');
        if (!ok) return false;
        pw = feld.value;
      }
      meldung('Anmelden …');
      try { token = await entschluesseln(zugang, pw); break; } catch { pw = null; }
    }
    meldung('');
    if (!token) return false;
    localStorage.setItem('be-token', token);
    localStorage.setItem('be-pw', pw);
    return true;
  }

  async function einrichten(grund) {
    const t = h('input', { class: 'be-feld', required: true, autocomplete: 'off', placeholder: 'github_pat_…' });
    const p1 = h('input', { type: 'password', class: 'be-feld', required: true, minlength: 10, autocomplete: 'new-password' });
    const ok = await dialog('Bearbeiten einrichten', [
      grund && h('p', { class: 'be-fehler' }, grund),
      h('p', {}, 'Einmalig: Füge einen GitHub-Zugangsschlüssel (Fine-grained Token mit «Contents: Read and write» nur für dieses Repository) ein und wähle ein Bearbeiten-Passwort mit mindestens 10 Zeichen.'),
      h('label', {}, 'GitHub-Token', t), h('label', {}, 'Neues Bearbeiten-Passwort', p1)], 'Einrichten');
    if (!ok) return false;
    token = t.value.trim();
    meldung('Einrichten …');
    try {
      await gh('');
      const z = await verschluesseln(token, p1.value);
      let sha;
      try { sha = (await gh('/contents/zugang.json?ref=' + BRANCH)).sha; } catch { /* noch nicht vorhanden */ }
      await gh('/contents/zugang.json', { method: 'PUT', body: JSON.stringify({ message: 'Bearbeiten-Zugang eingerichtet', content: utf8b64(JSON.stringify(z, null, 2) + '\n'), branch: BRANCH, sha }) });
      localStorage.setItem('be-token', token); localStorage.setItem('be-pw', p1.value);
      meldung('');
      return true;
    } catch (e) { token = null; meldung('Einrichten fehlgeschlagen: ' + e.message, 'fehler'); return false; }
  }

  // ---------- Daten laden ----------
  async function laden() {
    const r = await fetch(API + '/contents/' + DATEI + '?ref=' + BRANCH, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' });
    if (r.status === 401) { localStorage.removeItem('be-token'); const e = new Error('Der GitHub-Zugang ist abgelaufen oder ungültig.'); e.abgelaufen = true; throw e; }
    if (!r.ok) throw new Error('Inhalt konnte nicht geladen werden (' + r.status + ').');
    daten = await r.json();
    daten.abschnitte ||= [];
  }

  // ---------- Bilder ----------
  function skalieren(bmp, max, typ, qualitaet) {
    const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Bild')), typ, qualitaet));
  }
  async function bildVerkleinern(datei) {
    const bmp = await createImageBitmap(datei, { imageOrientation: 'from-image' });
    const gross = await skalieren(bmp, MAX_PX, 'image/jpeg', 0.85);
    let klein = await skalieren(bmp, 500, 'image/webp', 0.75);
    if (klein.type !== 'image/webp') klein = null; // Browser ohne WebP: Vorschau erzeugt die GitHub Action
    return { gross, klein };
  }
  async function bilderHochladen(dateien) {
    const neu = [];
    for (const datei of dateien) {
      meldung('Bild wird vorbereitet …');
      try {
        const { gross, klein } = await bildVerkleinern(datei);
        const name = new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
        const pfad = '/media/' + name + '.jpg';
        uploads.push({ pfad, blob: gross, klein: klein && { pfad: '/media/klein/' + name + '.webp', blob: klein } });
        vorschau.set(pfad, URL.createObjectURL(gross));
        neu.push(pfad);
      } catch { meldung('Ein Bild konnte nicht gelesen werden (' + datei.name + '). Bitte als JPG oder PNG versuchen.', 'fehler'); return neu; }
    }
    meldung('');
    return neu;
  }
  const vorschau = new Map();
  const bildSrc = p => vorschau.get(p) || p;
  const bildWaehlen = (mehrere, fertig) => {
    const i = h('input', { type: 'file', accept: 'image/*', multiple: mehrere, hidden: true });
    i.addEventListener('change', async () => { const pfade = await bilderHochladen([...i.files]); i.remove(); if (pfade.length) { fertig(pfade); aendern(); } });
    document.body.append(i); i.click();
  };

  // ---------- Editor ----------
  const aendern = () => { geaendert = true; zeichnen(); };
  const merken = () => { geaendert = true; };
  const textfeld = (obj, key, ph, gross) => {
    const el = h(gross ? 'textarea' : 'input', { class: 'be-feld' + (gross ? ' be-text' : ''), value: obj[key], placeholder: ph, rows: gross ? 4 : null,
      oninput: e => { obj[key] = e.target.value; merken(); if (gross) groesse(e.target); } });
    if (gross) requestAnimationFrame(() => groesse(el));
    return el;
  };
  const groesse = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; };
  const verschieben = (liste, i, d) => { const j = i + d; if (j < 0 || j >= liste.length) return; [liste[i], liste[j]] = [liste[j], liste[i]]; aendern(); };

  function bilderRaster(a) {
    a.bilder ||= [];
    return h('div', {},
      h('div', { class: 'gallery be-gallery' }, a.bilder.map((b, i) =>
        h('div', { class: 'g-item be-bild' },
          h('img', { src: bildSrc(b.bild), alt: '' }),
          h('div', { class: 'be-bild-tools' },
            h('button', { type: 'button', title: 'Nach vorne', onclick: () => verschieben(a.bilder, i, -1) }, '◀'),
            h('button', { type: 'button', title: 'Nach hinten', onclick: () => verschieben(a.bilder, i, 1) }, '▶'),
            h('button', { type: 'button', title: 'Bild entfernen', class: 'be-weg', onclick: () => { a.bilder.splice(i, 1); aendern(); } }, '✕')),
          h('input', { class: 'be-bild-text', value: b.beschreibung, placeholder: 'Beschreibung', oninput: e => { b.beschreibung = e.target.value; merken(); } })))),
      h('button', { type: 'button', class: 'be-btn be-plus', onclick: () => bildWaehlen(true, p => a.bilder.push(...p.map(bild => ({ bild, beschreibung: '', ausschnitt: 'oben' })))) }, '＋ Bilder hochladen'));
  }

  function abschnitt(a, i) {
    const liste = daten.abschnitte;
    const teile = [
      h('div', { class: 'be-leiste' },
        h('span', { class: 'be-typ' }, { text: 'Text mit Bildern', anlaesse: 'Anlässe', galerie: 'Galerie' }[a.typ] || a.typ),
        h('button', { type: 'button', class: 'be-btn', title: 'Nach oben', onclick: () => verschieben(liste, i, -1) }, '↑'),
        h('button', { type: 'button', class: 'be-btn', title: 'Nach unten', onclick: () => verschieben(liste, i, 1) }, '↓'),
        h('button', { type: 'button', class: 'be-btn be-weg', onclick: async () => {
          if (await dialog('Abschnitt löschen?', h('p', {}, '«' + (a.titel || 'Ohne Titel') + '» wird entfernt.'), 'Löschen')) { liste.splice(i, 1); aendern(); }
        } }, 'Löschen')),
      h('label', { class: 'be-titel' }, textfeld(a, 'titel', 'Titel des Abschnitts')),
      textfeld(a, 'text', a.typ === 'text' ? 'Text … (Leerzeile = neuer Absatz)' : 'Text (optional)', true)];

    if (a.typ === 'anlaesse') {
      a.anlaesse ||= [];
      teile.push(h('ul', { class: 'events' }, a.anlaesse.map((e, j) => h('li', { class: 'be-anlass' },
        textfeld(e, 'datum', 'Datum'), textfeld(e, 'beschreibung', 'Was?'),
        h('button', { type: 'button', class: 'be-btn be-weg', title: 'Entfernen', onclick: () => { a.anlaesse.splice(j, 1); aendern(); } }, '✕')))),
        h('button', { type: 'button', class: 'be-btn be-plus', onclick: () => { a.anlaesse.push({ datum: '', beschreibung: '' }); aendern(); } }, '＋ Anlass hinzufügen'));
    }
    if (a.typ === 'galerie') {
      teile.push(h('div', { class: 'be-gross' },
        a.grosses_bild ? h('img', { src: bildSrc(a.grosses_bild), alt: '' }) : h('span', {}, 'Kein grosses Bild'),
        h('button', { type: 'button', class: 'be-btn', onclick: () => bildWaehlen(false, p => { a.grosses_bild = p[0]; }) }, a.grosses_bild ? 'Grosses Bild ersetzen' : '＋ Grosses Bild'),
        a.grosses_bild && h('button', { type: 'button', class: 'be-btn be-weg', onclick: () => { delete a.grosses_bild; aendern(); } }, 'Entfernen'),
        a.video && h('button', { type: 'button', class: 'be-btn be-weg', onclick: () => { delete a.video; delete a.video_vorschaubild; aendern(); } }, 'Video entfernen')));
    }
    teile.push(bilderRaster(a));
    return h('section', { class: 'band be-abschnitt' + (i % 2 ? ' alt' : '') }, h('div', { class: 'wrap' + (a.typ === 'galerie' ? ' wide' : '') }, teile));
  }

  function neuerAbschnitt(typ) {
    const vorlagen = { text: { typ, titel: 'Neuer Abschnitt', text: '' }, anlaesse: { typ, titel: 'Anlässe', anlaesse: [{ datum: '', beschreibung: '' }] }, galerie: { typ, titel: 'Galerie', bilder: [] } };
    daten.abschnitte.push(vorlagen[typ]); aendern();
    requestAnimationFrame(() => { const s = editor.querySelectorAll('.be-abschnitt'); s[s.length - 1]?.scrollIntoView({ behavior: 'smooth' }); s[s.length - 1]?.querySelector('.be-titel input')?.select(); });
  }

  function zeichnen() {
    const y = scrollY;
    editor.replaceChildren(
      h('section', { class: 'hero' }, h('div', { class: 'rays', 'aria-hidden': 'true' }),
        h('img', { class: 'crest', src: 'assets/logo.png', alt: '' }),
        h('div', { class: 'be-hero' }, textfeld(daten, 'titel', 'Titel'), textfeld(daten, 'untertitel', 'Untertitel'))),
      ...daten.abschnitte.map(abschnitt),
      h('section', { class: 'band be-neu' }, h('div', { class: 'wrap' },
        h('h2', {}, 'Neuen Abschnitt hinzufügen'),
        h('div', { class: 'be-knoepfe links' },
          h('button', { type: 'button', class: 'be-btn be-plus', onclick: () => neuerAbschnitt('text') }, '＋ Text mit Bildern'),
          h('button', { type: 'button', class: 'be-btn be-plus', onclick: () => neuerAbschnitt('anlaesse') }, '＋ Anlässe'),
          h('button', { type: 'button', class: 'be-btn be-plus', onclick: () => neuerAbschnitt('galerie') }, '＋ Galerie')))));
    scrollTo(0, y);
  }

  // ---------- Speichern ----------
  async function blobB64(blob) { return b64(await blob.arrayBuffer()); }
  async function speichern() {
    const knopf = document.querySelector('.be-speichern');
    knopf.disabled = true;
    try {
      const bilder = new Set();
      for (const a of daten.abschnitte) { (a.bilder || []).forEach(b => bilder.add(b.bild)); if (a.grosses_bild) bilder.add(a.grosses_bild); }
      const neu = uploads.filter(u => bilder.has(u.pfad)).flatMap(u => u.klein ? [u, u.klein] : [u]);
      const eintraege = [];
      for (let n = 0; n < neu.length; n++) {
        meldung('Lade Bilder hoch … ' + Math.round(100 * n / neu.length) + ' %');
        const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: await blobB64(neu[n].blob), encoding: 'base64' }) });
        eintraege.push({ path: neu[n].pfad.slice(1), mode: '100644', type: 'blob', sha: blob.sha });
      }
      meldung('Speichern …');
      eintraege.push({ path: DATEI, mode: '100644', type: 'blob', content: JSON.stringify(daten, null, 2) + '\n' });
      for (let versuch = 0; ; versuch++) {
        const ref = await gh('/git/ref/heads/' + BRANCH);
        const basis = await gh('/git/commits/' + ref.object.sha);
        const baum = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: basis.tree.sha, tree: eintraege }) });
        const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Website im Browser bearbeitet' + (neu.length ? ' (neue Bilder)' : ''), tree: baum.sha, parents: [ref.object.sha] }) });
        try { await gh('/git/refs/heads/' + BRANCH, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) }); break; }
        catch (e) { if (versuch >= 2) throw e; }
      }
      uploads = uploads.filter(u => !bilder.has(u.pfad));
      geaendert = false;
      meldung('Gespeichert! Die Website ist in etwa 1 Minute aktualisiert.', 'ok');
    } catch (e) {
      meldung('Speichern fehlgeschlagen: ' + e.message, 'fehler');
    } finally { knopf.disabled = false; }
  }

  async function linkTeilen() {
    const link = location.origin + '/#bearbeiten=' + encodeURIComponent(localStorage.getItem('be-pw') || '');
    const feld = h('input', { class: 'be-feld', value: link, readonly: true, onfocus: e => e.target.select() });
    await dialog('Link für Mitglieder', [h('p', {}, 'Mit diesem Link kommt man ohne Passwort-Eingabe auf die Seite und kann bearbeiten. Nur an Vereinsmitglieder weitergeben.'), feld], 'Fertig');
  }

  function beenden() {
    if (geaendert && !confirmLeave()) return;
    location.hash = ''; location.reload();
  }
  const confirmLeave = () => !geaendert || window.confirm('Ungespeicherte Änderungen verwerfen?');

  // ---------- Start ----------
  async function starten(passwortAusLink) {
    try {
      if (!(await anmelden(passwortAusLink))) return;
      meldung('Inhalt wird geladen …');
      try { await laden(); }
      catch (e) {
        if (!e.abgelaufen) throw e;
        meldung('');
        token = null;
        if (!(await einrichten('Der GitHub-Token ist abgelaufen. Bitte einen neuen Token einfügen und das Passwort neu festlegen.'))) return;
        await laden();
      }
      meldung('');
    } catch (e) { meldung(e.message, 'fehler'); return; }
    document.body.classList.add('be-aktiv');
    const main = document.querySelector('main');
    editor = h('main', { id: 'top', class: 'be-editor' });
    main.replaceWith(editor);
    document.querySelector('.topbar nav').replaceChildren(h('span', { class: 'be-hinweis' }, 'Bearbeiten-Modus'));
    document.body.append(h('div', { class: 'be-werkzeuge' },
      h('button', { type: 'button', class: 'be-btn', onclick: beenden }, 'Beenden'),
      h('button', { type: 'button', class: 'be-btn', onclick: linkTeilen }, 'Link teilen'),
      h('button', { type: 'button', class: 'be-btn be-primaer be-speichern', onclick: speichern }, 'Speichern')));
    addEventListener('beforeunload', e => { if (geaendert) e.preventDefault(); });
    zeichnen();
  }

  // ---------- Passwort-Sperre für die ganze Seite ----------
  function freigeben() {
    document.querySelector('.be-tor')?.remove();
    document.documentElement.classList.remove('gesperrt');
    if (!document.querySelector('.be-start')) document.body.append(
      h('button', { type: 'button', class: 'be-btn be-primaer be-start', onclick: () => starten(null) }, '✎ Bearbeiten'));
  }

  async function tor(passwortAusLink) {
    if (localStorage.getItem('be-token')) return freigeben();
    let zugang = null;
    try { const r = await fetch('/zugang.json', { cache: 'no-store' }); if (r.ok) zugang = await r.json(); } catch {}
    const pruefen = async pw => {
      try { token = await entschluesseln(zugang, pw); } catch { return false; }
      localStorage.setItem('be-token', token); localStorage.setItem('be-pw', pw);
      return true;
    };
    if (zugang && passwortAusLink && await pruefen(passwortAusLink)) return freigeben();

    const feld = h('input', { type: 'password', class: 'be-feld', autocomplete: 'current-password', required: true, placeholder: 'Passwort' });
    const fehler = h('p', { class: 'be-fehler', hidden: true }, 'Passwort falsch.');
    const knopf = h('button', { type: 'submit', class: 'be-btn be-primaer' }, zugang ? 'Eintreten' : 'Einrichten');
    const form = h('form', { class: 'be-tor-box', onsubmit: async e => {
      e.preventDefault();
      if (!zugang) { if (await einrichten()) freigeben(); return; }
      knopf.disabled = true; fehler.hidden = true;
      const ok = await pruefen(feld.value);
      knopf.disabled = false;
      if (ok) freigeben(); else { fehler.hidden = false; feld.select(); }
    } },
      h('img', { src: 'assets/logo.webp', alt: '', width: 112, height: 157 }),
      h('h1', {}, document.title),
      zugang ? [h('p', {}, 'Bitte Passwort eingeben.'), feld, fehler]
             : h('p', {}, 'Die Seite ist noch nicht eingerichtet. Beim ersten Mal braucht es einen GitHub-Token und ein neues Passwort.'),
      knopf);
    document.body.append(h('div', { class: 'be-tor' }, form));
    if (zugang) feld.focus();
  }

  const m = location.hash.match(/^#bearbeiten(?:=(.*))?$/);
  if (m) history.replaceState(null, '', location.pathname);
  tor(m && m[1] ? decodeURIComponent(m[1]) : null);
})();
