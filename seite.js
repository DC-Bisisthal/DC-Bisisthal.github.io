// Zeigt die Website an: Passwort-Sperre, Aufbau der Seite aus _data/seite.json, Lightbox.
// Der Bearbeiten-Modus (bearbeiten.js) nutzt dieselben Funktionen und wird erst bei Bedarf geladen.
(() => {
  const D = window.DCB = {};

  // ---------- Hilfen ----------
  const h = D.h = (tag, props = {}, ...kinder) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kinder.flat(Infinity)) if (k != null && k !== false) el.append(k);
    return el;
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  D.slug = t => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'abschnitt';
  const sichereUrl = u => /^(https?:|mailto:|tel:|#|\/)/i.test(String(u || '').trim()) ? String(u).trim() : '';
  D.sichereUrl = sichereUrl;
  const bildUrl = u => /^(\/media\/|\/assets\/|https:\/\/|blob:)/.test(u || '') ? u : '';
  D.bildUrl = bildUrl;

  // Einfaches Markdown (für ältere Texte) in HTML umwandeln
  function md(src) {
    const inline = t => esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => '<a href="' + esc(sichereUrl(u.replace(/&amp;/g, '&'))) + '">' + t + '</a>');
    return String(src).replace(/\r/g, '').split(/\n{2,}/).map(block => {
      const zeilen = block.split('\n');
      if (/^#{1,3} /.test(block)) return '<h3>' + inline(block.replace(/^#+ /, '')) + '</h3>';
      if (zeilen.every(z => /^[-*] /.test(z))) return '<ul>' + zeilen.map(z => '<li>' + inline(z.slice(2)) + '</li>').join('') + '</ul>';
      if (zeilen.every(z => /^\d+\. /.test(z))) return '<ol>' + zeilen.map(z => '<li>' + inline(z.replace(/^\d+\. /, '')) + '</li>').join('') + '</ol>';
      return '<p>' + zeilen.map(z => inline(z.replace(/ {2}$/, ''))).join('<br>') + '</p>';
    }).join('');
  }
  // Nur harmlose Formatierungen zulassen
  const ERLAUBT = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'A', 'UL', 'OL', 'LI', 'H3', 'H4', 'BLOCKQUOTE', 'DIV', 'SPAN']);
  function sauber(html) {
    const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
    const gehe = knoten => {
      for (const k of [...knoten.childNodes]) {
        if (k.nodeType === 3) continue;
        if (k.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE)$/.test(k.tagName)) { k.remove(); continue; }
        gehe(k);
        if (!ERLAUBT.has(k.tagName)) { k.replaceWith(...k.childNodes); continue; }
        const href = k.tagName === 'A' ? sichereUrl(k.getAttribute('href')) : '';
        for (const a of [...k.attributes]) k.removeAttribute(a.name);
        if (k.tagName === 'DIV') { const p = doc.createElement('p'); p.append(...k.childNodes); k.replaceWith(p); }
        if (k.tagName === 'SPAN') { k.replaceWith(...k.childNodes); }
        if (href) { k.setAttribute('href', href); if (/^https?:/.test(href)) { k.setAttribute('target', '_blank'); k.setAttribute('rel', 'noopener'); } }
      }
    };
    const wurzel = doc.body.firstChild; gehe(wurzel);
    return wurzel.innerHTML;
  }
  D.sauber = sauber;
  D.rich = s => !s ? '' : /<[a-z][\s\S]*>/i.test(s) ? sauber(s) : sauber(md(s));

  const vorschau = u => {
    const m = /^\/media\/([^/]+?)(\.[^/]*)?$/.exec(u || '');
    return m ? '/media/klein/' + m[1].split('.')[0] + '.webp' : u;
  };
  D.bildVorschau = vorschau;
  // Neu hochgeladene Bilder sind auf GitHub Pages erst nach ca. 1 Minute da: solange direkt aus dem Repository laden
  const RAW = 'https://raw.githubusercontent.com/DC-Bisisthal/DC-Bisisthal.github.io/main';
  const bild = (src, alt, opts = {}) => {
    const s = bildUrl(src); if (!s) return null;
    const quellen = [opts.klein && !s.startsWith('blob:') ? vorschau(s) : null, s, s.startsWith('/media/') ? RAW + s : null].filter((q, i, a) => q && a.indexOf(q) === i);
    return h('img', { src: quellen.shift(), alt: alt || '', loading: opts.eager ? null : 'lazy', decoding: 'async', 'data-gross': s,
      onerror: e => { if (quellen.length) e.target.src = quellen.shift(); } });
  };
  D.RAW = RAW;
  D.bild = bild;

  // ---------- Abschnitt-Arten ----------
  const T = D.TYPEN = {
    text:     { label: 'Text', icon: '¶', neu: () => ({ titel: 'Neuer Abschnitt', text: '<p>Hier steht dein Text.</p>' }) },
    bildtext: { label: 'Bild + Text', icon: '▧', neu: () => ({ titel: 'Bild und Text', text: '<p>Erzähle etwas zum Bild.</p>', bild: '', bildseite: 'links' }) },
    galerie:  { label: 'Galerie', icon: '▦', neu: () => ({ titel: 'Galerie', bilder: [] }) },
    anlaesse: { label: 'Anlässe', icon: '📅', neu: () => ({ titel: 'Anlässe', anlaesse: [{ datum: 'Datum', beschreibung: 'Was passiert?', ort: '' }] }) },
    personen: { label: 'Personen', icon: '👥', neu: () => ({ titel: 'Vorstand', personen: [{ name: 'Name', rolle: 'Funktion', bild: '' }] }) },
    video:    { label: 'Video', icon: '▶', neu: () => ({ titel: 'Video', url: '' }) },
    button:   { label: 'Button', icon: '⬚', neu: () => ({ titel: '', knopf: 'Mehr erfahren', link: '#', text: '' }) },
    zitat:    { label: 'Zitat', icon: '❝', neu: () => ({ titel: '', zitat: 'Ein schöner Spruch.', autor: '' }) },
    karte:    { label: 'Karte', icon: '📍', neu: () => ({ titel: 'So findest du uns', adresse: 'Bisisthal, Muotathal' }) },
    trenner:  { label: 'Trennlinie', icon: '―', neu: () => ({ titel: '' }) },
  };

  // ed: Bearbeiten-Hilfen aus bearbeiten.js (null beim normalen Anzeigen)
  const text = (tag, obj, key, ed, opts = {}) => {
    const wert = obj[key] || '';
    if (!ed && !wert) return null;
    const el = h(tag, { class: opts.class });
    if (opts.rich) el.innerHTML = D.rich(wert); else el.textContent = wert;
    if (ed) ed.text(el, obj, key, opts);
    return el;
  };
  const bildFeld = (obj, key, ed, opts = {}) => {
    const img = bild(obj[key], opts.alt, opts);
    if (!ed) return img;
    return ed.bild(img, obj, key, opts);
  };
  const liste = (obj, key, ed, render, neu, label, cls) => {
    obj[key] ||= [];
    const kinder = obj[key].map((e, i) => { const el = render(e, i); if (ed) ed.eintrag(el, obj[key], i); return el; });
    const box = h(cls.tag || 'div', { class: cls.class }, kinder);
    return ed ? [box, ed.hinzu(label, () => obj[key].push(neu()))] : box;
  };

  const R = {
    text: (a, ed) => text('div', a, 'text', ed, { class: 'text', rich: true, ph: 'Text eingeben …' }),
    bildtext: (a, ed) => h('div', { class: 'bildtext' + (a.bildseite === 'rechts' ? ' rechts' : '') },
      h('figure', { class: 'bt-bild' }, bildFeld(a, 'bild', ed, { leer: '＋ Bild wählen' })),
      text('div', a, 'text', ed, { class: 'text', rich: true, ph: 'Text eingeben …' })),
    galerie: (a, ed) => [
      text('div', a, 'text', ed, { class: 'text', rich: true, ph: 'Text (optional)' }),
      (a.grosses_bild || a.video) && h('div', { class: 'features' },
        a.grosses_bild && h('figure', { class: 'feature' }, bildFeld(a, 'grosses_bild', ed, { alt: a.grosses_bild_beschreibung })),
        a.video && h('figure', { class: 'feature' }, h('video', { controls: true, preload: 'none', playsinline: true, poster: bildUrl(a.video_vorschaubild) || null }, h('source', { src: bildUrl(a.video) })))),
      liste(a, 'bilder', ed, b => h('a', { href: bildUrl(b.bild), class: 'g-item' + (b.ausschnitt && b.ausschnitt !== 'oben' ? ' pos-' + b.ausschnitt : '') }, bild(b.bild, b.beschreibung || 'Foto', { klein: true })),
        null, null, { class: 'gallery' }),
      ed && ed.bilderHinzu(a, 'bilder'),
    ],
    anlaesse: (a, ed) => [
      text('div', a, 'text', ed, { class: 'text', rich: true, ph: 'Text (optional)' }),
      liste(a, 'anlaesse', ed, e => h('li', {},
        text('span', e, 'datum', ed, { class: 'date', ph: 'Datum' }),
        h('span', { class: 'ev-text' }, text('span', e, 'beschreibung', ed, { ph: 'Was?' }), (e.ort || ed) && text('small', e, 'ort', ed, { class: 'ort', ph: 'Ort (optional)' }))),
        T.anlaesse.neu().anlaesse[0] && (() => ({ datum: 'Datum', beschreibung: 'Was passiert?', ort: '' })), '＋ Anlass', { tag: 'ul', class: 'events' }),
    ],
    personen: (a, ed) => [
      text('div', a, 'text', ed, { class: 'text', rich: true, ph: 'Text (optional)' }),
      liste(a, 'personen', ed, p => h('div', { class: 'person' },
        h('div', { class: 'p-bild' }, bildFeld(p, 'bild', ed, { klein: true, leer: '＋ Foto' }) || h('span', { class: 'p-leer' }, (p.name || '?').slice(0, 1))),
        text('strong', p, 'name', ed, { ph: 'Name' }),
        text('span', p, 'rolle', ed, { class: 'rolle', ph: 'Funktion' }),
        text('p', p, 'info', ed, { class: 'p-info', ph: 'Info (optional)' })),
        () => ({ name: 'Name', rolle: 'Funktion', bild: '' }), '＋ Person', { class: 'personen' }),
    ],
    video: (a, ed) => {
      const u = a.url || '';
      let yt = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{6,})/.exec(u);
      let vm = /vimeo\.com\/(\d+)/.exec(u);
      const player = yt ? h('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + yt[1], allow: 'fullscreen; picture-in-picture', allowfullscreen: true, loading: 'lazy', title: 'Video' })
        : vm ? h('iframe', { src: 'https://player.vimeo.com/video/' + vm[1], allow: 'fullscreen; picture-in-picture', allowfullscreen: true, loading: 'lazy', title: 'Video' })
        : bildUrl(u) ? h('video', { controls: true, preload: 'metadata', playsinline: true, src: bildUrl(u) }) : null;
      return [text('div', a, 'text', ed, { class: 'text', rich: true, ph: 'Text (optional)' }),
        player ? h('div', { class: 'video-box' }, player) : ed ? h('div', { class: 'video-box leer' }, 'Noch kein Video') : null,
        ed && ed.videoFeld(a)];
    },
    button: (a, ed) => [
      text('div', a, 'text', ed, { class: 'text', rich: true, ph: 'Text (optional)' }),
      h('p', { class: 'knopf-zeile' }, ed ? h('span', { class: 'knopf-gross' }, text('span', a, 'knopf', ed, { ph: 'Beschriftung' })) :
        h('a', { class: 'knopf-gross', href: sichereUrl(a.link) || '#', target: /^https?:/.test(a.link || '') ? '_blank' : null, rel: 'noopener' }, a.knopf || 'Mehr')),
      ed && ed.linkFeld(a, 'link', 'Ziel des Buttons (z.B. https://… oder #anlaesse)'),
    ],
    zitat: (a, ed) => h('blockquote', { class: 'zitat' }, text('p', a, 'zitat', ed, { ph: 'Zitat' }), (a.autor || ed) && text('cite', a, 'autor', ed, { ph: '– Autor (optional)' })),
    karte: (a, ed) => [
      text('div', a, 'text', ed, { class: 'text', rich: true, ph: 'Text (optional)' }),
      a.adresse ? h('div', { class: 'karte' }, h('iframe', { src: 'https://maps.google.com/maps?q=' + encodeURIComponent(a.adresse) + '&z=14&output=embed', loading: 'lazy', title: 'Karte', referrerpolicy: 'no-referrer-when-downgrade' })) : null,
      ed && ed.feld(a, 'adresse', 'Adresse oder Ort für die Karte'),
    ],
    trenner: () => h('hr', { class: 'trenner' }),
  };

  // ---------- Ganze Seite ----------
  const dunkler = (hex, f) => {
    const m = /^#?([\da-f]{6})$/i.exec(hex || ''); if (!m) return null;
    const n = parseInt(m[1], 16);
    return '#' + [16, 8, 0].map(s => Math.round(((n >> s) & 255) * f).toString(16).padStart(2, '0')).join('');
  };

  // ---------- Seiten ----------
  // Ältere Inhalte (alles auf einer Seite) in mehrere Seiten aufteilen
  D.migrieren = d => {
    if (!Array.isArray(d.seiten)) {
      const alt = d.abschnitte || [];
      d.seiten = [{ titel: 'Start', abschnitte: alt.slice(0, 1) }, ...alt.slice(1).map(a => ({ titel: a.titel || 'Seite', abschnitte: [a] }))];
    }
    delete d.abschnitte;
    d.seiten.forEach(s => { s.abschnitte ||= []; s.id ||= Math.random().toString(36).slice(2, 8); });
    if (!d.seiten.length) d.seiten.push({ titel: 'Start', abschnitte: [] });
    return d;
  };
  D.seitenIds = d => {
    const ids = new Map(), belegt = new Set();
    d.seiten.forEach((s, i) => { let id = i === 0 ? '' : D.slug(s.titel), b = id, n = 2; while (belegt.has(id)) id = b + '-' + n++; belegt.add(id); ids.set(s, id); });
    return ids;
  };
  D.seite = d => {
    if (D.festeSeite != null && d.seiten[D.festeSeite]) return d.seiten[D.festeSeite];
    const ids = D.seitenIds(d), ziel = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    return d.seiten.find(s => ids.get(s) === ziel) || d.seiten[0];
  };
  D.zuSeite = s => { const id = D.seitenIds(D.aktuell || D.daten).get(s); location.hash = id ? '#/' + id : '#/'; };

  D.render = (d, ed = null) => {
    D.aktuell = d;
    const ds = d.design || {};
    const root = document.documentElement.style;
    if (ds.hauptfarbe) { root.setProperty('--red', ds.hauptfarbe); root.setProperty('--red-dark', dunkler(ds.hauptfarbe, .72)); }
    else { root.removeProperty('--red'); root.removeProperty('--red-dark'); }
    if (ds.akzent) root.setProperty('--gold', ds.akzent); else root.removeProperty('--gold');
    document.body.classList.toggle('schrift-modern', ds.schrift === 'modern');
    document.body.classList.toggle('schrift-rund', ds.schrift === 'rund');
    document.title = d.titel || 'DC Bisisthal';

    // Menü mit Unterseiten
    const ids = D.seitenIds(d), seite = D.seite(d);
    const brand = document.querySelector('.brand span'); if (brand) brand.textContent = d.titel || '';
    const brandLink = document.querySelector('.brand'); if (brandLink) brandLink.setAttribute('href', '#/');
    const sichtbar = x => ed || !x.versteckt;
    const link = x => h('a', { href: '#/' + ids.get(x), class: x === seite ? 'aktiv' : null, onclick: () => document.body.classList.remove('nav-offen') }, x.titel || 'Seite');
    const oben = d.seiten.filter((x, i) => (i === 0 || !x.eltern) && sichtbar(x) && x.menue !== false);
    const nav = document.querySelector('.topbar nav');
    if (nav) nav.replaceChildren(...oben.map(x => {
      const kinder = d.seiten.filter(k => k.eltern && k.eltern === x.id && sichtbar(k) && k.menue !== false);
      if (!kinder.length) return link(x);
      const offen = kinder.includes(seite) || x === seite;
      return h('div', { class: 'nav-gruppe' + (offen ? ' aktiv' : '') }, link(x),
        h('button', { type: 'button', class: 'nav-pfeil', 'aria-label': 'Unterseiten', onclick: e => e.currentTarget.parentNode.classList.toggle('offen') }, '▾'),
        h('div', { class: 'nav-unter' }, kinder.map(link)));
    }));
    if (!document.querySelector('.nav-knopf')) nav?.before(h('button', { type: 'button', class: 'nav-knopf', 'aria-label': 'Menü', onclick: () => document.body.classList.toggle('nav-offen') }, '☰'));

    const istStart = seite === d.seiten[0];
    const hero = istStart ? h('section', { class: 'hero' + (ds.titelbild ? ' mit-bild' : ''), style: ds.titelbild && bildUrl(ds.titelbild) ? { backgroundImage: 'linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.45)),url("' + bildUrl(ds.titelbild) + '")' } : null },
      !ds.titelbild && h('div', { class: 'rays', 'aria-hidden': 'true' }),
      ds.logo !== false && h('img', { class: 'crest', src: 'assets/logo.webp', alt: 'Wappen des DC Bisisthal', width: 643, height: 900, fetchpriority: 'high' }),
      text('h1', d, 'titel', ed, { ph: 'Titel' }),
      text('p', d, 'untertitel', ed, { class: 'lead', ph: 'Untertitel' }))
      : h('section', { class: 'seitenkopf' }, h('div', { class: 'wrap wide' },
          (() => { const e = seite.eltern && d.seiten.find(x => x.id === seite.eltern); return e && h('p', { class: 'brotkrumen' }, h('a', { href: '#/' + ids.get(e) }, e.titel), ' ›'); })(),
          text('h1', seite, 'titel', ed, { ph: 'Seitentitel' })));
    if (!istStart) document.title = (seite.titel ? seite.titel + ' · ' : '') + (d.titel || '');
    const sIds = new Map(), sBelegt = new Set();
    seite.abschnitte.forEach(a => { let id = D.slug(a.titel || a.typ), b0 = id, k = 2; while (sBelegt.has(id)) id = b0 + '-' + k++; sBelegt.add(id); sIds.set(a, id); });

    let n = 0;
    const abschnitte = seite.abschnitte.map((a, i) => {
      if (a.versteckt && !ed) return null;
      const r = R[a.typ]; if (!r) return null;
      const bg = a.hintergrund && a.hintergrund !== 'auto' ? a.hintergrund : (n++ % 2 ? 'weiss' : 'hell');
      const breit = a.breite === 'breit' || (!a.breite && a.typ === 'galerie');
      const sec = h('section', { id: sIds.get(a), class: ['band', 'bg-' + bg, a.ausrichtung === 'mitte' && 'mitte', a.typ === 'trenner' && 'klein', a.versteckt && 'versteckt'].filter(Boolean).join(' '),
        style: bg === 'bild' && bildUrl(a.hintergrundbild) ? { backgroundImage: 'linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,.55)),url("' + bildUrl(a.hintergrundbild) + '")' } : null },
        h('div', { class: 'wrap' + (breit ? ' wide' : '') },
          a.typ !== 'trenner' && (a.titel || ed) && !(seite.abschnitte.length === 1 && !istStart && a.titel === seite.titel && !ed) && text('h2', a, 'titel', ed, { ph: 'Titel (optional)' }),
          r(a, ed)));
      if (ed) ed.abschnitt(sec, a, i);
      return sec;
    });

    const fuss = document.querySelector('footer p');
    if (fuss) { fuss.replaceChildren('© ' + new Date().getFullYear() + ' '); fuss.append(text('span', d, 'fusszeile', ed, { ph: 'Fusszeile' }) || d.titel || ''); }

    const main = h('main', { id: 'top', class: ed ? 'be-editor' : null }, hero, ed && ed.einfuegen(0), abschnitte.map((s, i) => s && [s, ed && ed.einfuegen(i + 1)]),
      !ed && !seite.abschnitte.length && h('section', { class: 'band bg-hell' }, h('div', { class: 'wrap' }, h('p', {}, 'Diese Seite ist noch leer.'))));
    document.querySelector('main').replaceWith(main);
    return main;
  };

  // ---------- Lightbox ----------
  document.addEventListener('click', e => {
    if (document.body.classList.contains('be-aktiv')) return;
    const ziel = e.target.closest('.g-item, .feature > img, .bt-bild img');
    if (!ziel) return;
    e.preventDefault();
    const lb = document.getElementById('lightbox');
    lb.querySelector('img').src = ziel.getAttribute('href') || ziel.dataset.gross || ziel.src;
    lb.showModal();
  });
  document.getElementById('lightbox')?.addEventListener('click', e => e.currentTarget.close());

  // ---------- Verschlüsselung (Zugang) ----------
  const b64 = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  D.b64 = b64;
  async function schluessel(passwort, salt) {
    const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(passwort), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, basis, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  D.verschluesseln = async (text, passwort) => {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await schluessel(passwort, salt), new TextEncoder().encode(text));
    return { salt: b64(salt), iv: b64(iv), daten: b64(ct) };
  };
  D.entschluesseln = async (z, passwort) => new TextDecoder().decode(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(z.iv) }, await schluessel(passwort, unb64(z.salt)), unb64(z.daten)));
  D.zugangsdaten = (benutzer, passwort) => benutzer.trim().toLowerCase() + ':' + passwort;

  // ---------- Bearbeiten laden ----------
  D.bearbeiten = async () => {
    if (!D.starteEditor) await new Promise((ok, fehler) => document.head.append(h('script', { src: 'bearbeiten.js?v=' + (document.documentElement.dataset.version || ''), onload: ok, onerror: fehler })));
    D.starteEditor();
  };

  // ---------- Passwort-Sperre ----------
  let daten;
  try { daten = JSON.parse(document.getElementById('seite-daten').textContent); } catch { daten = { titel: 'DC Bisisthal', abschnitte: [] }; }
  D.daten = D.migrieren(daten);

  // Aktuellsten Inhalt direkt von GitHub holen, damit Änderungen sofort sichtbar sind
  async function aktualisieren() {
    const token = localStorage.getItem('be-token');
    if (!token || document.body.classList.contains('be-aktiv')) return;
    try {
      const r = await fetch('https://api.github.com/repos/DC-Bisisthal/DC-Bisisthal.github.io/contents/_data/seite.json?ref=main',
        { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' });
      if (!r.ok) return;
      const neu = D.migrieren(await r.json());
      if (JSON.stringify(neu) === JSON.stringify(D.daten) || document.body.classList.contains('be-aktiv')) return;
      D.daten = neu;
      const y = scrollY; D.render(neu); scrollTo(0, y);
    } catch {}
  }
  D.aktualisieren = aktualisieren;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) aktualisieren(); });

  function freigeben() {
    document.querySelector('.be-tor')?.remove();
    D.render(D.daten);
    aktualisieren();
    document.documentElement.classList.remove('gesperrt');
    addEventListener('hashchange', () => { if (!/^#\//.test(location.hash) && location.hash.length > 1) return; if (!document.body.classList.contains('be-aktiv')) { D.render(D.daten); scrollTo(0, 0); } });
    if (!document.querySelector('.be-start')) document.body.append(
      h('button', { type: 'button', class: 'be-btn be-primaer be-start', onclick: () => D.bearbeiten() }, '✎ Bearbeiten'));
  }
  D.freigeben = freigeben;

  async function tor(geheimAusLink) {
    if (localStorage.getItem('be-token')) return freigeben();
    let zugang = null;
    try { const r = await fetch('/zugang.json', { cache: 'no-store' }); if (r.ok) zugang = await r.json(); } catch {}
    const pruefen = async geheim => {
      try { const token = await D.entschluesseln(zugang, geheim); localStorage.setItem('be-token', token); localStorage.setItem('be-pw', geheim); return true; }
      catch { return false; }
    };
    if (zugang && geheimAusLink && await pruefen(geheimAusLink)) return freigeben();

    const name = h('input', { class: 'be-feld', autocomplete: 'username', autocapitalize: 'off', required: true, placeholder: 'Benutzername' });
    const feld = h('input', { type: 'password', class: 'be-feld', autocomplete: 'current-password', required: true, placeholder: 'Passwort' });
    const fehler = h('p', { class: 'be-fehler', hidden: true }, 'Benutzername oder Passwort falsch.');
    const knopf = h('button', { type: 'submit', class: 'be-btn be-primaer' }, zugang ? 'Anmelden' : 'Einrichten');
    const form = h('form', { class: 'be-tor-box', onsubmit: async e => {
      e.preventDefault();
      if (!zugang) { await D.bearbeiten(); return; }
      knopf.disabled = true; fehler.hidden = true;
      const ok = await pruefen(D.zugangsdaten(name.value, feld.value));
      knopf.disabled = false;
      if (ok) freigeben(); else { fehler.hidden = false; feld.select(); }
    } },
      h('img', { src: 'assets/logo.webp', alt: '', width: 112, height: 157 }),
      h('h1', {}, daten.titel || 'DC Bisisthal'),
      zugang ? [h('p', {}, 'Bitte anmelden.'), name, feld, fehler]
             : h('p', {}, 'Die Seite ist noch nicht eingerichtet. Beim ersten Mal braucht es einen GitHub-Token, einen Benutzernamen und ein Passwort.'),
      knopf);
    document.body.append(h('div', { class: 'be-tor' }, form));
    if (zugang) name.focus();
  }

  const m = location.hash.match(/^#bearbeiten(?:=(.*))?$/);
  if (m) history.replaceState(null, '', location.pathname);
  tor(m && m[1] ? decodeURIComponent(m[1]) : null);
})();
