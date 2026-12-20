// Bearbeiten-Modus: Die Seite wird direkt bearbeitet (Texte antippen, Bilder ersetzen, Abschnitte
// hinzufügen und gestalten). Gespeichert wird per GitHub-API direkt in das Repository.
// Wird von seite.js erst geladen, wenn jemand auf «Bearbeiten» tippt.
(() => {
  const D = window.DCB, h = D.h;
  const REPO = 'DC-Bisisthal/DC-Bisisthal.github.io';
  const BRANCH = 'main';
  const DATEI = '_data/seite.json';
  const API = 'https://api.github.com/repos/' + REPO;
  const MAX_PX = 2000;

  let token = null, daten = null, uploads = [], geaendert = false, aktiv = false;
  let verlauf = [], zukunft = [], letzterStand = null;
  const vorschau = new Map(); // Pfad -> blob-URL für noch nicht gespeicherte Bilder

  const utf8b64 = s => D.b64(new TextEncoder().encode(s));
  async function gh(pfad, opts = {}) {
    const r = await fetch(API + pfad, { ...opts, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', ...(opts.headers || {}) } });
    if (!r.ok) throw new Error('GitHub antwortet ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r.status === 204 ? null : r.json();
  }

  // ---------- Dialoge und Meldungen ----------
  function dialog(titel, inhalt, knopf = 'OK', opts = {}) {
    return new Promise(resolve => {
      let erledigt = false;
      const fertig = v => { if (!erledigt) { erledigt = true; resolve(v); } };
      const d = h('dialog', { class: 'be-dialog' + (opts.breit ? ' breit' : '') },
        h('form', { method: 'dialog', onsubmit: e => { e.preventDefault(); fertig(true); d.close(); } },
          h('h3', {}, titel), inhalt,
          h('div', { class: 'be-knoepfe' },
            !opts.ohneAbbrechen && h('button', { type: 'button', class: 'be-btn', onclick: () => { fertig(false); d.close(); } }, 'Abbrechen'),
            knopf && h('button', { type: 'submit', class: 'be-btn be-primaer' }, knopf))));
      d.addEventListener('close', () => { fertig(false); setTimeout(() => d.remove(), 0); });
      document.body.append(d); d.showModal();
      opts.offen?.(d);
    });
  }
  let meldungTimer;
  function meldung(text, art = '', dauer = 0) {
    let m = document.querySelector('.be-meldung');
    if (!m) { m = h('div', { class: 'be-meldung', role: 'status' }); document.body.append(m); }
    m.className = 'be-meldung ' + art; m.textContent = text; m.hidden = !text;
    clearTimeout(meldungTimer); if (dauer) meldungTimer = setTimeout(() => { m.hidden = true; }, dauer);
  }

  // ---------- Verlauf (Rückgängig) ----------
  const stand = () => JSON.stringify(daten);
  function merken() { // Stand vor einer Änderung festhalten
    const s = stand();
    if (letzterStand !== null && s !== letzterStand) { verlauf.push(letzterStand); zukunft = []; }
    letzterStand = s;
  }
  function nachAenderung() {
    const s = stand();
    if (s !== letzterStand) { verlauf.push(letzterStand); if (verlauf.length > 60) verlauf.shift(); zukunft = []; letzterStand = s; geaendert = true; }
    knoepfeAktualisieren();
  }
  function rueckgaengig() { if (!verlauf.length) return; zukunft.push(stand()); letzterStand = verlauf.pop(); daten = JSON.parse(letzterStand); geaendert = true; zeichnen(); }
  function wiederholen() { if (!zukunft.length) return; verlauf.push(stand()); letzterStand = zukunft.pop(); daten = JSON.parse(letzterStand); geaendert = true; zeichnen(); }
  function knoepfeAktualisieren() {
    const u = document.querySelector('.be-undo'), r = document.querySelector('.be-redo'), s = document.querySelector('.be-speichern');
    if (u) u.disabled = !verlauf.length; if (r) r.disabled = !zukunft.length;
    if (s) s.classList.toggle('be-puls', geaendert);
  }
  const aendern = fn => { fn(); nachAenderung(); zeichnen(); };

  // ---------- Bilder ----------
  function skalieren(bmp, max, typ, q) {
    const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = h('canvas'); c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((ok, nein) => c.toBlob(b => b ? ok(b) : nein(new Error('Bild')), typ, q));
  }
  async function bildVorbereiten(datei) {
    const bmp = await createImageBitmap(datei, { imageOrientation: 'from-image' });
    const gross = await skalieren(bmp, MAX_PX, 'image/jpeg', 0.85);
    let klein = await skalieren(bmp, 500, 'image/webp', 0.75);
    if (klein.type !== 'image/webp') klein = null;
    const name = new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
    const pfad = '/media/' + name + '.jpg';
    uploads.push({ pfad, blob: gross, klein: klein && { pfad: '/media/klein/' + name + '.webp', blob: klein } });
    vorschau.set(pfad, URL.createObjectURL(gross));
    return pfad;
  }
  function dateiWaehlen({ mehrere = false, art = 'image/*' } = {}) {
    return new Promise(resolve => {
      const i = h('input', { type: 'file', accept: art, multiple: mehrere, hidden: true });
      i.addEventListener('change', () => { resolve([...i.files]); i.remove(); });
      i.addEventListener('cancel', () => { resolve([]); i.remove(); });
      document.body.append(i); i.click();
    });
  }
  async function bilderWaehlen(mehrere) {
    const dateien = await dateiWaehlen({ mehrere });
    const pfade = [];
    for (const [n, d] of dateien.entries()) {
      meldung('Bild ' + (n + 1) + ' von ' + dateien.length + ' wird vorbereitet …');
      try { pfade.push(await bildVorbereiten(d)); }
      catch { meldung('«' + d.name + '» konnte nicht gelesen werden. Bitte als JPG oder PNG versuchen.', 'fehler', 6000); }
    }
    if (pfade.length) meldung('');
    return pfade;
  }
  // Noch nicht gespeicherte Bilder als blob-URL anzeigen
  const mitVorschau = img => { if (img && vorschau.has(img.dataset.gross)) { img.onerror = null; img.src = vorschau.get(img.dataset.gross); } return img; };
  const hintergrund = url => 'linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,.55)),url("' + (vorschau.get(url) || url) + '")';

  // ---------- Text-Werkzeugleiste ----------
  let werkzeug = null, aktivesFeld = null;
  function werkzeugZeigen(el) {
    if (!werkzeug) {
      const k = (label, titel, fn) => h('button', { type: 'button', title: titel, onmousedown: e => e.preventDefault(), onclick: fn }, label);
      const cmd = (c, v) => () => { document.execCommand(c, false, v); aktivesFeld?.dispatchEvent(new Event('input')); };
      werkzeug = h('div', { class: 'be-werkzeug' },
        k(h('b', {}, 'F'), 'Fett', cmd('bold')), k(h('i', {}, 'K'), 'Kursiv', cmd('italic')), k(h('u', {}, 'U'), 'Unterstrichen', cmd('underline')),
        k('H', 'Zwischentitel', () => cmd('formatBlock', /h3/i.test(document.queryCommandValue('formatBlock')) ? 'p' : 'h3')()),
        k('•', 'Aufzählung', cmd('insertUnorderedList')), k('1.', 'Nummerierte Liste', cmd('insertOrderedList')),
        k('🔗', 'Link', async () => {
          const feld = aktivesFeld, sel = getSelection(), bereich = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
          const f = h('input', { class: 'be-feld', placeholder: 'https://… oder E-Mail-Adresse', value: 'https://' });
          if (!(await dialog('Link einfügen', [h('p', {}, 'Markiere vorher den Text, der verlinkt werden soll.'), f], 'Einfügen', { offen: () => f.select() }))) return;
          let url = f.value.trim(); if (/^[^@\s/]+@[^@\s]+$/.test(url)) url = 'mailto:' + url;
          if (!D.sichereUrl(url) || !feld) return;
          feld.focus(); if (bereich) { sel.removeAllRanges(); sel.addRange(bereich); }
          document.execCommand('createLink', false, url); feld.dispatchEvent(new Event('input'));
        }),
        k('⌫', 'Formatierung entfernen', () => { cmd('removeFormat')(); cmd('unlink')(); }));
      document.body.append(werkzeug);
    }
    werkzeug.hidden = false;
    const r = el.getBoundingClientRect();
    werkzeug.style.top = Math.max(70, r.top - 50) + 'px';
    werkzeug.style.left = Math.max(8, Math.min(innerWidth - werkzeug.offsetWidth - 8, r.left)) + 'px';
  }
  addEventListener('scroll', () => { if (aktivesFeld && werkzeug && !werkzeug.hidden) werkzeugZeigen(aktivesFeld); }, { passive: true });

  // ---------- Hilfen, die seite.js beim Zeichnen aufruft ----------
  const ed = {
    text(el, obj, key, opts) {
      el.contentEditable = 'true';
      el.classList.add('be-editierbar');
      el.dataset.ph = opts.ph || '';
      el.addEventListener('focus', () => { merken(); aktivesFeld = el; if (opts.rich) werkzeugZeigen(el); else if (werkzeug) werkzeug.hidden = true; });
      el.addEventListener('blur', () => {
        setTimeout(() => { if (aktivesFeld === el && document.activeElement !== el) { aktivesFeld = null; if (werkzeug && !werkzeug.matches(':hover')) werkzeug.hidden = true; } }, 200);
        nachAenderung();
      });
      el.addEventListener('input', () => {
        obj[key] = opts.rich ? (el.textContent.trim() ? D.sauber(el.innerHTML) : '') : el.innerText.replace(/\s+$/, '');
        geaendert = true; knoepfeAktualisieren();
      });
      el.addEventListener('keydown', e => { if (e.key === 'Enter' && !opts.rich && !e.shiftKey) { e.preventDefault(); el.blur(); } });
      el.addEventListener('paste', e => {
        e.preventDefault();
        const html = e.clipboardData.getData('text/html');
        if (opts.rich && html) document.execCommand('insertHTML', false, D.sauber(html));
        else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      });
      el.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault(); });
      return el;
    },

    bild(img, obj, key, opts) {
      mitVorschau(img);
      const ersetzen = async () => { const [p] = await bilderWaehlen(false); if (p) aendern(() => { obj[key] = p; }); };
      return h('div', { class: 'be-bildfeld' + (img ? '' : ' leer') },
        img || h('button', { type: 'button', class: 'be-leer', onclick: ersetzen }, opts.leer || '＋ Bild'),
        img && h('div', { class: 'be-bild-tools' },
          h('button', { type: 'button', title: 'Bild ersetzen', onclick: ersetzen }, '⟳'),
          h('button', { type: 'button', title: 'Bild entfernen', class: 'be-weg', onclick: () => aendern(() => { obj[key] = ''; }) }, '✕')));
    },

    eintrag(el, liste, i) {
      el.classList.add('be-eintrag');
      el.querySelectorAll('img').forEach(mitVorschau);
      const istBild = el.classList.contains('g-item');
      if (istBild) el.addEventListener('click', e => e.preventDefault());
      el.append(h('div', { class: 'be-eintrag-tools' },
        h('button', { type: 'button', title: 'Nach vorne', onclick: e => { e.preventDefault(); if (i > 0) aendern(() => liste.splice(i - 1, 0, liste.splice(i, 1)[0])); } }, istBild ? '◀' : '↑'),
        h('button', { type: 'button', title: 'Nach hinten', onclick: e => { e.preventDefault(); if (i < liste.length - 1) aendern(() => liste.splice(i + 1, 0, liste.splice(i, 1)[0])); } }, istBild ? '▶' : '↓'),
        h('button', { type: 'button', title: 'Entfernen', class: 'be-weg', onclick: e => { e.preventDefault(); aendern(() => liste.splice(i, 1)); } }, '✕')));
      if (istBild) {
        const b = liste[i];
        el.append(h('input', { class: 'be-bild-text', value: b.beschreibung || '', placeholder: 'Beschreibung',
          onclick: e => e.stopPropagation(), onfocus: merken, oninput: e => { b.beschreibung = e.target.value; geaendert = true; }, onchange: nachAenderung }));
      }
    },

    hinzu: (label, fn) => h('button', { type: 'button', class: 'be-btn be-plus', onclick: () => aendern(fn) }, label),

    bilderHinzu(a, key) {
      return h('div', { class: 'be-knoepfe links' },
        h('button', { type: 'button', class: 'be-btn be-plus', onclick: async () => {
          const p = await bilderWaehlen(true); if (p.length) aendern(() => { a[key] ||= []; a[key].push(...p.map(bild => ({ bild, beschreibung: '', ausschnitt: 'mitte' }))); });
        } }, '＋ Bilder hochladen'),
        !a.grosses_bild && h('button', { type: 'button', class: 'be-btn be-plus', onclick: async () => { const [p] = await bilderWaehlen(false); if (p) aendern(() => { a.grosses_bild = p; }); } }, '＋ Grosses Bild'),
        a.video && h('button', { type: 'button', class: 'be-btn be-weg', onclick: () => aendern(() => { delete a.video; delete a.video_vorschaubild; }) }, 'Video entfernen'));
    },

    feld(obj, key, ph) {
      return h('label', { class: 'be-zusatz' }, h('span', {}, ph),
        h('input', { class: 'be-feld', value: obj[key] || '', placeholder: ph, onfocus: merken, oninput: e => { obj[key] = e.target.value; geaendert = true; }, onchange: () => { nachAenderung(); zeichnen(); } }));
    },
    linkFeld(obj, key, ph) { return ed.feld(obj, key, ph); },
    videoFeld(a) {
      return h('div', { class: 'be-zusatz' },
        ed.feld(a, 'url', 'YouTube- oder Vimeo-Link'),
        h('button', { type: 'button', class: 'be-btn', onclick: async () => {
          const [d] = await dateiWaehlen({ art: 'video/mp4,video/webm,video/quicktime' });
          if (!d) return;
          if (d.size > 45e6) { meldung('Das Video ist zu gross (max. 45 MB). Lade es besser auf YouTube hoch und füge den Link ein.', 'fehler', 8000); return; }
          const pfad = '/media/' + Date.now() + '-' + d.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-');
          uploads.push({ pfad, blob: d }); vorschau.set(pfad, URL.createObjectURL(d));
          aendern(() => { a.url = pfad; });
        } }, 'oder Videodatei hochladen'));
    },

    abschnitt(sec, a, i) {
      sec.classList.add('be-abschnitt');
      if (a.hintergrund === 'bild' && a.hintergrundbild) sec.style.backgroundImage = hintergrund(a.hintergrundbild);
      sec.querySelectorAll('video[src]').forEach(v => { const p = v.getAttribute('src'); if (vorschau.has(p)) v.src = vorschau.get(p); });
      const L = D.seite(daten).abschnitte, t = D.TYPEN[a.typ] || {};
      sec.prepend(h('div', { class: 'be-leiste' },
        h('span', { class: 'be-typ' }, (t.icon || '') + ' ' + (t.label || a.typ) + (a.versteckt ? ' · ausgeblendet' : '')),
        h('button', { type: 'button', title: 'Nach oben', disabled: i === 0, onclick: () => aendern(() => L.splice(i - 1, 0, L.splice(i, 1)[0])) }, '↑'),
        h('button', { type: 'button', title: 'Nach unten', disabled: i === L.length - 1, onclick: () => aendern(() => L.splice(i + 1, 0, L.splice(i, 1)[0])) }, '↓'),
        h('button', { type: 'button', title: 'Gestalten', onclick: () => abschnittGestalten(a) }, '🎨'),
        h('button', { type: 'button', title: 'Duplizieren', onclick: () => aendern(() => L.splice(i + 1, 0, JSON.parse(JSON.stringify(a)))) }, '⧉'),
        h('button', { type: 'button', title: 'Löschen', class: 'be-weg', onclick: async () => {
          if (await dialog('Abschnitt löschen?', h('p', {}, '«' + (a.titel || t.label) + '» wird entfernt. Mit «Rückgängig» kannst du es wiederherstellen.'), 'Löschen')) aendern(() => L.splice(i, 1));
        } }, '🗑')));
    },

    einfuegen(pos) {
      return h('div', { class: 'be-einfuegen' }, h('button', { type: 'button', onclick: () => abschnittWaehlen(pos) }, '＋ Abschnitt einfügen'));
    },
  };

  // ---------- Abschnitt wählen / gestalten ----------
  async function abschnittWaehlen(pos) {
    let gewaehlt = null;
    const raster = h('div', { class: 'be-typen' }, Object.entries(D.TYPEN).map(([typ, t]) =>
      h('button', { type: 'button', class: 'be-typ-wahl', onclick: e => { gewaehlt = typ; e.currentTarget.closest('dialog').close(); } },
        h('span', { class: 'be-typ-icon' }, t.icon), t.label)));
    await dialog('Was für ein Abschnitt?', raster, null, { breit: true });
    if (!gewaehlt) return;
    aendern(() => D.seite(daten).abschnitte.splice(pos, 0, { typ: gewaehlt, ...D.TYPEN[gewaehlt].neu() }));
    requestAnimationFrame(() => document.querySelectorAll('.be-abschnitt')[pos]?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  const auswahl = (wert, optionen, onchange) => h('select', { class: 'be-feld', onchange: e => onchange(e.target.value) },
    optionen.map(([v, l]) => h('option', { value: v, selected: (wert || optionen[0][0]) === v }, l)));
  const zeile = (label, ...kinder) => h('label', { class: 'be-zeile' }, h('span', {}, label), ...kinder);

  async function abschnittGestalten(a) {
    const vorher = JSON.stringify(a);
    const live = fn => v => { fn(v); zeichnen(); };
    const bgBild = h('div', { class: 'be-zeile-bild' });
    const bgBildZeichnen = () => bgBild.replaceChildren(a.hintergrund === 'bild' ? h('button', { type: 'button', class: 'be-btn', onclick: async () => {
      const [p] = await bilderWaehlen(false); if (p) { a.hintergrundbild = p; zeichnen(); bgBildZeichnen(); } } }, a.hintergrundbild ? 'Hintergrundbild ersetzen' : '＋ Hintergrundbild wählen') : '');
    bgBildZeichnen();
    const ok = await dialog('Abschnitt gestalten', [
      zeile('Hintergrund', auswahl(a.hintergrund, [['auto', 'Automatisch (abwechselnd)'], ['hell', 'Hell'], ['weiss', 'Weiss'], ['farbe', 'Hauptfarbe'], ['akzent', 'Akzentfarbe'], ['dunkel', 'Dunkel'], ['bild', 'Bild']],
        live(v => { a.hintergrund = v; bgBildZeichnen(); }))),
      bgBild,
      zeile('Ausrichtung', auswahl(a.ausrichtung, [['links', 'Links'], ['mitte', 'Zentriert']], live(v => { a.ausrichtung = v; }))),
      zeile('Breite', auswahl(a.breite || (a.typ === 'galerie' ? 'breit' : 'normal'), [['normal', 'Normal'], ['breit', 'Breit']], live(v => { a.breite = v; }))),
      a.typ === 'bildtext' && zeile('Bild', auswahl(a.bildseite, [['links', 'Links vom Text'], ['rechts', 'Rechts vom Text']], live(v => { a.bildseite = v; }))),
      h('label', { class: 'be-check' }, h('input', { type: 'checkbox', checked: a.menue !== false, onchange: e => { a.menue = e.target.checked; zeichnen(); } }), 'Im Menü oben anzeigen'),
      h('label', { class: 'be-check' }, h('input', { type: 'checkbox', checked: !!a.versteckt, onchange: e => { a.versteckt = e.target.checked; zeichnen(); } }), 'Ausblenden (nur beim Bearbeiten sichtbar)'),
    ], 'Fertig');
    if (!ok) { Object.keys(a).forEach(k => delete a[k]); Object.assign(a, JSON.parse(vorher)); }
    nachAenderung(); zeichnen();
  }

  async function designBearbeiten() {
    daten.design ||= {};
    const ds = daten.design, vorher = JSON.stringify(ds);
    const farbe = (key, standard) => h('input', { type: 'color', class: 'be-farbe', value: ds[key] || standard, oninput: e => { ds[key] = e.target.value; zeichnen(); } });
    const titelbild = h('div', { class: 'be-zeile-bild' });
    const tbZeichnen = () => titelbild.replaceChildren(
      h('button', { type: 'button', class: 'be-btn', onclick: async () => { const [p] = await bilderWaehlen(false); if (p) { ds.titelbild = p; zeichnen(); tbZeichnen(); } } }, ds.titelbild ? 'Titelbild ersetzen' : '＋ Titelbild (Hintergrund oben)'),
      ds.titelbild && h('button', { type: 'button', class: 'be-btn be-weg', onclick: () => { delete ds.titelbild; zeichnen(); tbZeichnen(); } }, 'Entfernen'));
    tbZeichnen();
    const ok = await dialog('Design der ganzen Seite', [
      zeile('Hauptfarbe', farbe('hauptfarbe', '#d7261e'), h('button', { type: 'button', class: 'be-btn klein', onclick: () => { delete ds.hauptfarbe; zeichnen(); } }, 'Standard')),
      zeile('Akzentfarbe', farbe('akzent', '#f5c02b'), h('button', { type: 'button', class: 'be-btn klein', onclick: () => { delete ds.akzent; zeichnen(); } }, 'Standard')),
      zeile('Schrift', auswahl(ds.schrift, [['klassisch', 'Klassisch'], ['modern', 'Modern'], ['rund', 'Rund und freundlich']], v => { ds.schrift = v; zeichnen(); })),
      titelbild,
      h('label', { class: 'be-check' }, h('input', { type: 'checkbox', checked: ds.logo !== false, onchange: e => { ds.logo = e.target.checked; zeichnen(); } }), 'Wappen oben anzeigen'),
    ], 'Fertig');
    if (!ok) daten.design = JSON.parse(vorher);
    nachAenderung(); zeichnen();
  }

  // ---------- Seiten verwalten ----------
  function seitenVerwalten() {
    const box = h('div', { class: 'be-seiten' });
    const neuZeichnen = () => {
      const S = daten.seiten;
      box.replaceChildren(...S.map((s, i) => h('div', { class: 'be-seite-zeile' + (s.eltern ? ' unter' : '') },
        h('input', { class: 'be-feld', value: s.titel || '', placeholder: 'Seitentitel', onfocus: merken, oninput: e => { s.titel = e.target.value; }, onchange: () => { nachAenderung(); zeichnen(); } }),
        i === 0 ? h('span', { class: 'be-hinweis-klein' }, 'Startseite') :
          h('select', { class: 'be-feld', title: 'Hauptmenü oder Unterseite', onchange: e => { s.eltern = e.target.value || undefined; nachAenderung(); zeichnen(); neuZeichnen(); } },
            h('option', { value: '', selected: !s.eltern }, 'Im Hauptmenü'),
            S.filter((x, j) => j > 0 && x !== s && !x.eltern).map(x => h('option', { value: x.id, selected: s.eltern === x.id }, 'Unter «' + (x.titel || 'Seite') + '»'))),
        h('button', { type: 'button', class: 'be-btn klein', title: 'Öffnen', onclick: () => { D.festeSeite = i; zeichnen(); scrollTo(0, 0); document.querySelector('dialog[open]')?.close(); } }, 'Öffnen'),
        i > 0 && h('button', { type: 'button', class: 'be-btn klein', title: 'Nach oben', disabled: i === 1, onclick: () => { S.splice(i - 1, 0, S.splice(i, 1)[0]); D.festeSeite = null; nachAenderung(); zeichnen(); neuZeichnen(); } }, '↑'),
        i > 0 && h('button', { type: 'button', class: 'be-btn klein', title: 'Nach unten', disabled: i === S.length - 1, onclick: () => { S.splice(i + 1, 0, S.splice(i, 1)[0]); D.festeSeite = null; nachAenderung(); zeichnen(); neuZeichnen(); } }, '↓'),
        i > 0 && h('label', { class: 'be-check klein', title: 'Seite ausblenden' }, h('input', { type: 'checkbox', checked: !!s.versteckt, onchange: e => { s.versteckt = e.target.checked; nachAenderung(); zeichnen(); } }), 'aus'),
        i > 0 && h('button', { type: 'button', class: 'be-btn klein be-weg', title: 'Seite löschen', onclick: () => {
          S.forEach(x => { if (x.eltern === s.id) delete x.eltern; }); S.splice(i, 1); D.festeSeite = 0; nachAenderung(); zeichnen(); neuZeichnen();
        } }, '🗑'))),
        h('button', { type: 'button', class: 'be-btn be-plus', onclick: () => {
          const neu = { id: Math.random().toString(36).slice(2, 8), titel: 'Neue Seite', abschnitte: [{ typ: 'text', ...D.TYPEN.text.neu(), titel: '' }] };
          S.push(neu); D.festeSeite = S.length - 1; nachAenderung(); zeichnen(); neuZeichnen();
          box.querySelectorAll('.be-seite-zeile input')[S.length - 1]?.select();
        } }, '＋ Neue Seite'));
    };
    merken(); neuZeichnen();
    dialog('Seiten und Menü', [h('p', { class: 'be-hinweis-klein' }, 'Jede Seite erscheint im Menü. Unterseiten erscheinen als Aufklapp-Menü unter ihrer Hauptseite.'), box], 'Fertig', { ohneAbbrechen: true, breit: true });
  }

  // ---------- Zeichnen ----------
  function zeichnen() {
    if (!aktiv || document.body.classList.contains('be-vorschau')) return;
    const y = scrollY;
    aktivesFeld = null; if (werkzeug) werkzeug.hidden = true;
    D.render(daten, ed);
    const ds = daten.design || {};
    if (ds.titelbild) document.querySelector('.hero').style.backgroundImage = 'linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.45)),url("' + (vorschau.get(ds.titelbild) || ds.titelbild) + '")';
    scrollTo(0, y);
    knoepfeAktualisieren();
  }

  // ---------- Speichern ----------
  function dateienImInhalt() {
    const s = new Set();
    JSON.stringify(daten, (k, v) => { if (typeof v === 'string' && v.startsWith('/media/')) s.add(v); return v; });
    return s;
  }
  async function speichern() {
    const knopf = document.querySelector('.be-speichern');
    knopf.disabled = true;
    if (document.activeElement?.isContentEditable || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) document.activeElement.blur();
    nachAenderung();
    try {
      const benutzt = dateienImInhalt();
      const neu = uploads.filter(u => benutzt.has(u.pfad)).flatMap(u => u.klein ? [u, u.klein] : [u]);
      const eintraege = [];
      for (let n = 0; n < neu.length; n++) {
        meldung('Lade Dateien hoch … ' + Math.round(100 * n / neu.length) + ' %');
        const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: D.b64(await neu[n].blob.arrayBuffer()), encoding: 'base64' }) });
        eintraege.push({ path: neu[n].pfad.slice(1), mode: '100644', type: 'blob', sha: blob.sha });
      }
      meldung('Speichern …');
      eintraege.push({ path: DATEI, mode: '100644', type: 'blob', content: JSON.stringify(daten, null, 2) + '\n' });
      for (let versuch = 0; ; versuch++) {
        const ref = await gh('/git/ref/heads/' + BRANCH);
        const basis = await gh('/git/commits/' + ref.object.sha);
        const baum = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: basis.tree.sha, tree: eintraege }) });
        const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Website im Browser bearbeitet' + (neu.length ? ' (neue Dateien)' : ''), tree: baum.sha, parents: [ref.object.sha] }) });
        try { await gh('/git/refs/heads/' + BRANCH, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) }); break; }
        catch (e) { if (versuch >= 2) throw e; }
      }
      uploads = uploads.filter(u => !benutzt.has(u.pfad));
      geaendert = false;
      D.daten = JSON.parse(stand());
      meldung('Gespeichert! Alle sehen die Änderungen ab sofort.', 'ok', 5000);
    } catch (e) {
      meldung('Speichern fehlgeschlagen: ' + e.message, 'fehler');
    } finally { knopf.disabled = false; knoepfeAktualisieren(); }
  }

  // ---------- Zugang einrichten ----------
  async function einrichten(grund) {
    const t = h('input', { class: 'be-feld', required: true, autocomplete: 'off', placeholder: 'github_pat_…' });
    const u = h('input', { class: 'be-feld', required: true, autocomplete: 'username', autocapitalize: 'off' });
    const p = h('input', { type: 'password', class: 'be-feld', required: true, minlength: 6, autocomplete: 'new-password' });
    const ok = await dialog('Zugang einrichten', [
      grund && h('p', { class: 'be-fehler' }, grund),
      h('p', {}, 'Füge den GitHub-Token (Fine-grained, «Contents: Read and write» nur für dieses Repository) ein und lege Benutzername und Passwort für die Mitglieder fest.'),
      h('label', { class: 'be-zeile senkrecht' }, h('span', {}, 'GitHub-Token'), t),
      h('label', { class: 'be-zeile senkrecht' }, h('span', {}, 'Benutzername'), u),
      h('label', { class: 'be-zeile senkrecht' }, h('span', {}, 'Passwort'), p)], 'Einrichten');
    if (!ok) return false;
    token = t.value.trim();
    meldung('Einrichten …');
    try {
      await gh('');
      const geheim = D.zugangsdaten(u.value, p.value);
      const z = await D.verschluesseln(token, geheim);
      let sha; try { sha = (await gh('/contents/zugang.json?ref=' + BRANCH)).sha; } catch {}
      await gh('/contents/zugang.json', { method: 'PUT', body: JSON.stringify({ message: 'Bearbeiten-Zugang eingerichtet', content: utf8b64(JSON.stringify(z, null, 2) + '\n'), branch: BRANCH, sha }) });
      localStorage.setItem('be-token', token); localStorage.setItem('be-pw', geheim);
      meldung('');
      return true;
    } catch (e) { token = null; meldung('Einrichten fehlgeschlagen: ' + e.message, 'fehler'); return false; }
  }

  async function laden() {
    const r = await fetch(API + '/contents/' + DATEI + '?ref=' + BRANCH, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' });
    if (r.status === 401) { const e = new Error('Der GitHub-Zugang ist abgelaufen oder ungültig.'); e.abgelaufen = true; throw e; }
    if (!r.ok) throw new Error('Inhalt konnte nicht geladen werden (' + r.status + ').');
    daten = D.migrieren(await r.json());
  }

  async function linkTeilen() {
    const link = location.origin + '/#bearbeiten=' + encodeURIComponent(localStorage.getItem('be-pw') || '');
    const f = h('input', { class: 'be-feld', value: link, readonly: true, onfocus: e => e.target.select() });
    await dialog('Link für Mitglieder', [h('p', {}, 'Mit diesem Link kommt man ohne Anmeldung auf die Seite und kann bearbeiten. Nur an Vereinsmitglieder weitergeben.'), f,
      navigator.clipboard && h('p', {}, h('button', { type: 'button', class: 'be-btn', onclick: async e => { await navigator.clipboard.writeText(link); e.target.textContent = 'Kopiert ✓'; } }, 'Kopieren'))], 'Fertig', { ohneAbbrechen: true });
  }

  async function beenden() {
    if (geaendert && !(await dialog('Ungespeicherte Änderungen', h('p', {}, 'Du hast Änderungen, die noch nicht gespeichert sind. Wirklich verwerfen?'), 'Verwerfen'))) return;
    aktiv = false; geaendert = false;
    const s = D.seite(daten); D.festeSeite = null;
    const id = D.seitenIds(daten).get(s); history.replaceState(null, '', id ? '#/' + id : location.pathname);
    document.body.classList.remove('be-aktiv', 'be-vorschau');
    document.querySelector('.be-werkzeuge')?.remove(); werkzeug?.remove(); werkzeug = null;
    D.render(D.daten);
  }

  function vorschauUmschalten() {
    const an = document.body.classList.toggle('be-vorschau');
    document.querySelector('.be-vorschau-knopf').textContent = an ? '✎ Weiter bearbeiten' : '👁 Vorschau';
    if (an) vorschauZeichnen(); else zeichnen();
  }
  function vorschauZeichnen() {
    {
      D.render(daten);
      document.querySelectorAll('main img').forEach(mitVorschau);
      const ds = daten.design || {}; if (ds.titelbild) document.querySelector('.hero').style.backgroundImage = 'linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.45)),url("' + (vorschau.get(ds.titelbild) || ds.titelbild) + '")';
    }
  }

  addEventListener('keydown', e => {
    if (!aktiv || !(e.metaKey || e.ctrlKey)) return;
    if (e.key === 's') { e.preventDefault(); speichern(); }
    if (e.key === 'z' && !e.target.isContentEditable && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); e.shiftKey ? wiederholen() : rueckgaengig(); }
  });
  addEventListener('hashchange', () => {
    if (!aktiv || !/^#\//.test(location.hash) && location.hash !== '') return;
    D.festeSeite = null; const s = D.seite(daten); D.festeSeite = daten.seiten.indexOf(s);
    document.body.classList.contains('be-vorschau') ? vorschauZeichnen() : zeichnen(); scrollTo(0, 0);
  });
  addEventListener('beforeunload', e => { if (aktiv && geaendert) e.preventDefault(); });

  // ---------- Start ----------
  D.starteEditor = async () => {
    if (aktiv) return;
    token = localStorage.getItem('be-token');
    try {
      if (!token) { if (!(await einrichten())) return; token = localStorage.getItem('be-token'); D.freigeben(); }
      meldung('Inhalt wird geladen …');
      try { await laden(); }
      catch (e) {
        if (!e.abgelaufen) throw e;
        meldung('');
        if (!(await einrichten('Der GitHub-Token ist abgelaufen. Bitte einen neuen einfügen und Benutzername und Passwort neu festlegen.'))) return;
        await laden();
      }
      meldung('');
    } catch (e) { meldung(e.message, 'fehler'); return; }
    D.daten = JSON.parse(JSON.stringify(daten));
    verlauf = []; zukunft = []; letzterStand = stand(); geaendert = false;
    D.festeSeite = null; D.festeSeite = daten.seiten.indexOf(D.seite(daten));
    aktiv = true;
    document.body.classList.add('be-aktiv');
    document.querySelector('.be-werkzeuge')?.remove();
    document.body.append(h('div', { class: 'be-werkzeuge' },
      h('button', { type: 'button', class: 'be-btn be-undo', title: 'Rückgängig', onclick: rueckgaengig, disabled: true }, '↶'),
      h('button', { type: 'button', class: 'be-btn be-redo', title: 'Wiederholen', onclick: wiederholen, disabled: true }, '↷'),
      h('button', { type: 'button', class: 'be-btn', onclick: seitenVerwalten }, '📄 Seiten'),
      h('button', { type: 'button', class: 'be-btn', onclick: designBearbeiten }, '🎨 Design'),
      h('button', { type: 'button', class: 'be-btn be-vorschau-knopf', onclick: vorschauUmschalten }, '👁 Vorschau'),
      h('button', { type: 'button', class: 'be-btn', title: 'Link für Mitglieder', onclick: linkTeilen }, '🔗'),
      h('button', { type: 'button', class: 'be-btn', onclick: beenden }, 'Beenden'),
      h('button', { type: 'button', class: 'be-btn be-primaer be-speichern', onclick: speichern }, 'Speichern')));
    zeichnen();
    meldung('Tippe auf einen Text, um ihn zu ändern.', '', 4000);
  };
})();
