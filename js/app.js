/* QR-Code Generator – läuft vollständig im Browser. */
(function () {
  'use strict';

  const PREVIEW_SIZE = 600;   // interne Renderbreite der Vorschau (wird per CSS skaliert)
  const SCAN_SIZE = 480;      // Größe, in der der Lesbarkeitstest durchgeführt wird
  const STORAGE_KEY = 'qrgen.settings.v1';
  const MAX_LOGO_EDGE = 1024; // große Rasterbilder werden auf diese Kantenlänge verkleinert
  const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

  const DOT_STYLES = [
    ['square', 'Quadratisch'],
    ['dots', 'Punkte'],
    ['rounded', 'Abgerundet'],
    ['extra-rounded', 'Stark abgerundet'],
    ['classy', 'Elegant'],
    ['classy-rounded', 'Elegant rund'],
  ];
  const CORNER_SQUARE_STYLES = [
    ['square', 'Eckig'],
    ['extra-rounded', 'Abgerundet'],
    ['dot', 'Kreis'],
    ['rounded', 'Weich'],
    ['classy', 'Elegant'],
  ];
  const CORNER_DOT_STYLES = [
    ['square', 'Eckig'],
    ['dot', 'Kreis'],
    ['extra-rounded', 'Abgerundet'],
    ['classy', 'Elegant'],
  ];
  const PRESETS = [
    { name: 'Schwarz', fg: '#111111', bg: '#ffffff' },
    { name: 'Nachtblau', fg: '#1c1f2e', bg: '#ffffff' },
    { name: 'Indigo', fg: '#4338ca', bg: '#ffffff' },
    { name: 'Petrol', fg: '#0f5e66', bg: '#ffffff' },
    { name: 'Waldgrün', fg: '#166534', bg: '#f0fdf4' },
    { name: 'Bordeaux', fg: '#881337', bg: '#fff1f2' },
    { name: 'Orange', fg: '#c2410c', bg: '#fff7ed' },
    { name: 'Verlauf Violett', fg: '#4338ca', fg2: '#be185d', bg: '#ffffff', gradient: true },
    { name: 'Verlauf Ozean', fg: '#0e7490', fg2: '#1d4ed8', bg: '#ffffff', gradient: true },
    { name: 'Verlauf Sonne', fg: '#b91c1c', fg2: '#c2410c', bg: '#fffbeb', gradient: true },
  ];

  const DEFAULTS = {
    data: '',
    dots: 'rounded',
    cornerSquare: 'extra-rounded',
    cornerDot: 'dot',
    fg: '#1c1f2e',
    fg2: '#4338ca',
    bg: '#ffffff',
    gradient: false,
    gradientType: 'linear',
    cornerColorOn: false,
    cornerColor: '#4338ca',
    transparent: false,
    image: null,
    imageName: '',
    logoSize: 0.3,
    logoMargin: 6,
    hideDots: true,
    shape: 'square',
    ecl: 'auto',
    margin: 4,
    round: 0,
    exportSize: 1024,
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    data: $('data'), dataHint: $('data-hint'), dataCount: $('data-count'),
    dotsTiles: $('dots-tiles'), cornerSquareTiles: $('corner-square-tiles'), cornerDotTiles: $('corner-dot-tiles'),
    presets: $('presets'),
    fg: $('fg'), fgHex: $('fg-hex'), bg: $('bg'), bgHex: $('bg-hex'),
    gradient: $('gradient'), gradientOptions: $('gradient-options'), fg2: $('fg2'), fg2Hex: $('fg2-hex'), gradientType: $('gradient-type'),
    cornerColorOn: $('corner-color-on'), cornerColorOptions: $('corner-color-options'), cornerColor: $('corner-color'), cornerColorHex: $('corner-color-hex'),
    transparent: $('transparent'), contrastWarning: $('contrast-warning'),
    dropzone: $('dropzone'), logoInput: $('logo-input'), dropEmpty: $('dropzone-empty'), dropFilled: $('dropzone-filled'),
    logoThumb: $('logo-thumb'), logoName: $('logo-name'), logoRemove: $('logo-remove'), logoOptions: $('logo-options'),
    logoSize: $('logo-size'), logoSizeOut: $('logo-size-out'), logoMargin: $('logo-margin'), logoMarginOut: $('logo-margin-out'),
    hideDots: $('logo-hide-dots'),
    shape: $('shape'), ecl: $('ecl'), margin: $('margin'), marginOut: $('margin-out'), round: $('round'), roundOut: $('round-out'),
    reset: $('reset'),
    preview: $('preview'), previewEmpty: $('preview-empty'),
    scanStatus: $('scan-status'), scanText: $('scan-text'),
    exportSize: $('export-size'), copy: $('copy'), downloadButtons: document.querySelectorAll('[data-download]'),
    toast: $('toast'),
  };

  let state = loadState();

  /* ---------- Inhalt aufbereiten ---------- */

  // Wandelt die Eingabe in das um, was tatsächlich im Code landet,
  // damit Smartphones Links, E-Mails und Telefonnummern direkt erkennen.
  function encodeData(raw) {
    const text = raw.trim();
    if (!text) return { value: '', note: '' };
    if (/\s/.test(text) || /^[a-z][a-z0-9+.-]*:/i.test(text)) {
      return { value: text, note: '' };
    }
    if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(text)) {
      return { value: 'mailto:' + text, note: 'E-Mail-Adresse erkannt, wird als mailto:-Link kodiert.' };
    }
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(text)) {
      return { value: 'https://' + text, note: 'Webadresse erkannt, wird als https://' + text + ' kodiert.' };
    }
    return { value: text, note: '' };
  }

  // Telefonnummern enthalten oft Leerzeichen, deshalb gesondert vor dem Leerzeichen-Test prüfen.
  function encodeInput(raw) {
    const text = raw.trim();
    if (/^(\+|0)[\d\s/()-]{5,}\d$/.test(text) && (text.match(/\d/g) || []).length >= 6) {
      const tel = text.replace(/[^\d+]/g, '');
      return { value: 'tel:' + tel, note: 'Telefonnummer erkannt, wird als tel:' + tel + ' kodiert.' };
    }
    return encodeData(raw);
  }

  /* ---------- Optionen für qr-code-styling ---------- */

  function errorCorrection() {
    if (state.ecl !== 'auto') return state.ecl;
    return state.image ? 'H' : 'M';
  }

  function fill() {
    if (!state.gradient) return { color: state.fg };
    return {
      gradient: {
        type: state.gradientType,
        rotation: state.gradientType === 'linear' ? Math.PI / 4 : 0,
        colorStops: [{ offset: 0, color: state.fg }, { offset: 1, color: state.fg2 }],
      },
    };
  }

  function buildOptions(size, opts = {}) {
    const scale = size / PREVIEW_SIZE;
    const cornerFill = state.cornerColorOn ? { color: state.cornerColor } : fill();
    let bgColor = state.transparent ? 'transparent' : state.bg;
    if (opts.opaque && state.transparent) bgColor = '#ffffff';
    const options = {
      type: opts.type || 'svg',
      width: size,
      height: size,
      shape: state.shape,
      margin: Math.round(size * state.margin / 100),
      data: encodeInput(state.data).value,
      qrOptions: { errorCorrectionLevel: errorCorrection() },
      dotsOptions: Object.assign({ type: state.dots, roundSize: true }, fill()),
      cornersSquareOptions: Object.assign({ type: state.cornerSquare }, cornerFill),
      cornersDotOptions: Object.assign({ type: state.cornerDot }, cornerFill),
      backgroundOptions: { color: bgColor, round: state.shape === 'circle' ? 1 : state.round },
    };
    if (state.image) {
      options.image = state.image;
      options.imageOptions = {
        hideBackgroundDots: state.hideDots,
        imageSize: state.logoSize,
        margin: Math.round(state.logoMargin * scale),
        crossOrigin: 'anonymous',
        saveAsBlob: true,
      };
    }
    return options;
  }

  /* ---------- Vorschau ---------- */

  let renderTimer = null;
  let renderToken = 0;

  function scheduleRender(delay = 0) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, delay);
  }

  function render() {
    const token = ++renderToken;
    const data = encodeInput(state.data).value;
    const hasData = data.length > 0;

    el.previewEmpty.hidden = hasData;
    el.downloadButtons.forEach((b) => { b.disabled = !hasData; });
    el.copy.disabled = !hasData;

    if (!hasData) {
      el.preview.replaceChildren();
      setScan('idle', 'Noch kein Inhalt');
      return;
    }

    let qr;
    try {
      // Bei jeder Änderung eine neue Instanz: update() würde alte Teiloptionen
      // (z. B. Farbverlauf oder Logo) beim Zusammenführen behalten.
      qr = new QRCodeStyling(buildOptions(PREVIEW_SIZE, { type: 'canvas' }));
    } catch (err) {
      showRenderError(err);
      return;
    }
    const holder = document.createElement('div');
    holder.style.display = 'contents';
    try {
      qr.append(holder);
    } catch (err) {
      showRenderError(err);
      return;
    }
    if (!holder.firstChild) {
      showRenderError();
      return;
    }
    el.preview.replaceChildren(holder);
    scheduleScan(token);
  }

  function showRenderError(err) {
    el.preview.replaceChildren();
    el.previewEmpty.hidden = true;
    const tooLong = err && /overflow|too long|code length/i.test(String(err.message || err));
    setScan('bad', tooLong || !err
      ? 'Der Text ist zu lang für einen QR-Code. Bitte kürzen oder eine niedrigere Fehlerkorrektur wählen.'
      : 'Der QR-Code konnte nicht erstellt werden.');
    el.downloadButtons.forEach((b) => { b.disabled = true; });
    el.copy.disabled = true;
  }

  /* ---------- Lesbarkeitstest ---------- */

  let scanTimer = null;

  function setScan(kind, text) {
    el.scanStatus.dataset.state = kind;
    el.scanText.textContent = text;
  }

  function scheduleScan(token) {
    clearTimeout(scanTimer);
    setScan('busy', 'Lesbarkeit wird geprüft …');
    scanTimer = setTimeout(() => runScan(token), 250);
  }

  async function runScan(token) {
    if (typeof jsQR !== 'function') {
      setScan('idle', 'Lesbarkeitstest nicht verfügbar');
      return;
    }
    const expected = encodeInput(state.data).value;
    try {
      const qr = new QRCodeStyling(buildOptions(SCAN_SIZE, { type: 'canvas' }));
      const blob = await qr.getRawData('png');
      if (token !== renderToken) return;
      const bitmap = await createImageBitmap(blob);
      const pad = Math.round(SCAN_SIZE * 0.08); // Ruhezone ergänzen, falls kein Rand eingestellt ist
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SCAN_SIZE + 2 * pad;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      // Transparente Codes werden auf Weiß geprüft – so wie sie meist gedruckt werden.
      ctx.fillStyle = state.transparent ? '#ffffff' : state.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, pad, pad);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
      if (token !== renderToken) return;
      if (result && result.data === expected) {
        setScan('ok', 'Lesbar – der Code wurde erfolgreich getestet');
      } else {
        setScan('bad', 'Nicht sicher lesbar – Kontrast erhöhen, Logo verkleinern oder ein schlichteres Muster wählen');
      }
    } catch (err) {
      if (token === renderToken) setScan('idle', 'Lesbarkeit konnte nicht geprüft werden');
    }
  }

  /* ---------- Farben & Kontrast ---------- */

  function luminance(hex) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }

  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  function updateContrastWarning() {
    const bg = state.transparent ? '#ffffff' : state.bg;
    const fgs = [state.fg];
    if (state.gradient) fgs.push(state.fg2);
    if (state.cornerColorOn) fgs.push(state.cornerColor);
    const inverted = fgs.some((c) => luminance(c) > luminance(bg));
    const minRatio = Math.min.apply(null, fgs.map((c) => contrast(c, bg)));
    let msg = '';
    if (inverted) {
      msg = 'Der Code ist heller als der Hintergrund. Viele Scanner erwarten einen dunklen Code auf hellem Grund.';
    } else if (minRatio < 3) {
      msg = 'Geringer Kontrast zwischen Code und Hintergrund – der Code ist eventuell schwer lesbar.';
    }
    el.contrastWarning.textContent = msg;
    el.contrastWarning.hidden = !msg;
  }

  /* ---------- Auswahl-Kacheln ---------- */

  function buildTiles(container, name, styles, key) {
    container.replaceChildren();
    styles.forEach(([value, label]) => {
      const tile = document.createElement('label');
      tile.className = 'tile';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = name;
      input.value = value;
      input.checked = state[key] === value;
      input.addEventListener('change', () => {
        state[key] = value;
        commit();
      });
      const thumb = document.createElement('span');
      thumb.className = 'thumb';
      thumb.dataset.style = value;
      const text = document.createElement('span');
      text.textContent = label;
      tile.append(input, thumb, text);
      container.append(tile);
    });
  }

  // Kleine Vorschaubilder für die Kacheln. Version-1-Code mit 21 Modulen à 10 px,
  // danach wird per viewBox auf den interessanten Ausschnitt zugeschnitten.
  async function renderThumb(target, options, viewBox) {
    try {
      const qr = new QRCodeStyling(Object.assign({
        type: 'svg', width: 210, height: 210, margin: 0, data: 'QR-Code',
        qrOptions: { typeNumber: 1, errorCorrectionLevel: 'L' },
        backgroundOptions: { color: 'transparent' },
      }, options));
      const blob = await qr.getRawData('svg');
      const doc = new DOMParser().parseFromString(await blob.text(), 'image/svg+xml');
      const svg = doc.documentElement;
      svg.setAttribute('viewBox', viewBox);
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.setAttribute('aria-hidden', 'true');
      target.replaceChildren(document.importNode(svg, true));
    } catch (err) {
      /* Vorschaubild ist nur Dekoration */
    }
  }

  function renderThumbs() {
    const color = '#1c1f2e';
    const accent = '#4338ca';
    el.dotsTiles.querySelectorAll('.thumb').forEach((t) => {
      renderThumb(t, {
        dotsOptions: { type: t.dataset.style, color },
        cornersSquareOptions: { type: 'square', color },
        cornersDotOptions: { type: 'square', color },
      }, '0 0 130 130');
    });
    el.cornerSquareTiles.querySelectorAll('.thumb').forEach((t) => {
      renderThumb(t, {
        dotsOptions: { type: 'square', color: 'transparent' },
        cornersSquareOptions: { type: t.dataset.style, color: accent },
        cornersDotOptions: { type: 'square', color: '#c3c8d6' },
      }, '-8 -8 86 86');
    });
    el.cornerDotTiles.querySelectorAll('.thumb').forEach((t) => {
      renderThumb(t, {
        dotsOptions: { type: 'square', color: 'transparent' },
        cornersSquareOptions: { type: 'square', color: '#c3c8d6' },
        cornersDotOptions: { type: t.dataset.style, color: accent },
      }, '-8 -8 86 86');
    });
  }

  function buildPresets() {
    PRESETS.forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'preset';
      b.title = p.name;
      b.setAttribute('aria-label', 'Farbvorlage ' + p.name);
      b.style.background = p.gradient
        ? 'linear-gradient(135deg, ' + p.fg + ', ' + p.fg2 + ')'
        : 'radial-gradient(circle, ' + p.fg + ' 0 55%, ' + p.bg + ' 56%)';
      b.addEventListener('click', () => {
        state.fg = p.fg;
        state.bg = p.bg;
        state.gradient = !!p.gradient;
        if (p.fg2) state.fg2 = p.fg2;
        state.transparent = false;
        state.cornerColorOn = false;
        syncControls();
        commit();
      });
      el.presets.append(b);
    });
  }

  /* ---------- Logo ---------- */

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  async function handleLogo(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      toast('Bitte eine Bilddatei wählen (PNG, JPG, SVG, WebP).');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast('Das Bild ist zu groß (max. 15 MB).');
      return;
    }
    try {
      let dataUrl = await readFile(file);
      const img = await loadImage(dataUrl);
      // Große Rasterbilder verkleinern: spart Speicher und hält die Vorschau flüssig.
      if (file.type !== 'image/svg+xml' && Math.max(img.naturalWidth, img.naturalHeight) > MAX_LOGO_EDGE) {
        const s = MAX_LOGO_EDGE / Math.max(img.naturalWidth, img.naturalHeight);
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s);
        c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        dataUrl = c.toDataURL('image/png');
      }
      state.image = dataUrl;
      state.imageName = file.name;
      syncControls();
      commit();
    } catch (err) {
      toast('Das Bild konnte nicht gelesen werden.');
    }
  }

  function removeLogo() {
    state.image = null;
    state.imageName = '';
    el.logoInput.value = '';
    syncControls();
    commit();
  }

  /* ---------- Export ---------- */

  function fileBaseName() {
    const data = encodeInput(state.data).value;
    try {
      const url = new URL(data);
      if (url.hostname) return 'qr-' + url.hostname.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-');
    } catch (e) { /* kein Link */ }
    return 'qr-code';
  }

  async function download(ext) {
    const size = state.exportSize;
    const type = ext === 'svg' ? 'svg' : 'canvas';
    try {
      const qr = new QRCodeStyling(buildOptions(size, { type, opaque: ext === 'jpeg' }));
      await qr.download({ name: fileBaseName(), extension: ext });
    } catch (err) {
      toast('Download fehlgeschlagen.');
    }
  }

  async function copyToClipboard() {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      toast('Kopieren wird von diesem Browser nicht unterstützt – bitte PNG herunterladen.');
      return;
    }
    try {
      const qr = new QRCodeStyling(buildOptions(state.exportSize, { type: 'canvas' }));
      const blobPromise = qr.getRawData('png').then((b) => new Blob([b], { type: 'image/png' }));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
      toast('QR-Code in die Zwischenablage kopiert.');
    } catch (err) {
      toast('Kopieren nicht möglich – bitte PNG herunterladen.');
    }
  }

  let toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2800);
  }

  /* ---------- Zustand ---------- */

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const merged = Object.assign({}, DEFAULTS);
        Object.keys(DEFAULTS).forEach((k) => {
          if (k in saved && (saved[k] === null || typeof saved[k] === typeof DEFAULTS[k] || DEFAULTS[k] === null)) {
            merged[k] = saved[k];
          }
        });
        return merged;
      }
    } catch (e) { /* ignorieren */ }
    return Object.assign({}, DEFAULTS);
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Speicher voll (großes Logo): ohne Logo speichern.
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.assign({}, state, { image: null, imageName: '' })));
      } catch (e2) { /* ignorieren */ }
    }
  }

  function commit(delay) {
    updateDataHint();
    updateContrastWarning();
    scheduleRender(delay || 0);
    saveState();
  }

  function updateDataHint() {
    const enc = encodeInput(state.data);
    el.dataHint.textContent = enc.note || 'Links, Text, Telefonnummern, E-Mail-Adressen …';
    el.dataCount.textContent = state.data.trim() ? enc.value.length + ' Zeichen' : '';
  }

  function setColor(input, hexEl, value) {
    input.value = value;
    hexEl.textContent = value;
  }

  // Überträgt den Zustand in die Bedienelemente.
  function syncControls() {
    el.data.value = state.data;
    [['dots', el.dotsTiles], ['cornerSquare', el.cornerSquareTiles], ['cornerDot', el.cornerDotTiles]].forEach(([key, box]) => {
      box.querySelectorAll('input').forEach((i) => { i.checked = i.value === state[key]; });
    });
    setColor(el.fg, el.fgHex, state.fg);
    setColor(el.fg2, el.fg2Hex, state.fg2);
    setColor(el.bg, el.bgHex, state.bg);
    setColor(el.cornerColor, el.cornerColorHex, state.cornerColor);
    el.gradient.checked = state.gradient;
    el.gradientOptions.hidden = !state.gradient;
    el.gradientType.value = state.gradientType;
    el.cornerColorOn.checked = state.cornerColorOn;
    el.cornerColorOptions.hidden = !state.cornerColorOn;
    el.transparent.checked = state.transparent;
    el.bg.disabled = state.transparent;

    const hasLogo = !!state.image;
    el.dropEmpty.hidden = hasLogo;
    el.dropFilled.hidden = !hasLogo;
    el.logoOptions.hidden = !hasLogo;
    if (hasLogo) {
      el.logoThumb.src = state.image;
      el.logoName.textContent = state.imageName || 'Logo';
    } else {
      el.logoThumb.removeAttribute('src');
    }
    el.logoSize.value = state.logoSize;
    el.logoSizeOut.textContent = Math.round(state.logoSize * 100) + ' %';
    el.logoMargin.value = state.logoMargin;
    el.logoMarginOut.textContent = state.logoMargin;
    el.hideDots.checked = state.hideDots;

    el.shape.value = state.shape;
    el.ecl.value = state.ecl;
    el.margin.value = state.margin;
    el.marginOut.textContent = state.margin + ' %';
    el.round.value = state.round;
    el.round.disabled = state.shape === 'circle';
    el.roundOut.textContent = state.shape === 'circle' ? 'rund' : Math.round(state.round * 100) + ' %';
    el.exportSize.value = String(state.exportSize);
  }

  /* ---------- Ereignisse ---------- */

  function bind() {
    el.data.addEventListener('input', () => {
      state.data = el.data.value;
      commit(120);
    });

    const colorBinding = (input, hexEl, key) => {
      input.addEventListener('input', () => {
        state[key] = input.value;
        hexEl.textContent = input.value;
        commit(60);
      });
    };
    colorBinding(el.fg, el.fgHex, 'fg');
    colorBinding(el.fg2, el.fg2Hex, 'fg2');
    colorBinding(el.bg, el.bgHex, 'bg');
    colorBinding(el.cornerColor, el.cornerColorHex, 'cornerColor');

    const checkBinding = (input, key) => {
      input.addEventListener('change', () => {
        state[key] = input.checked;
        syncControls();
        commit();
      });
    };
    checkBinding(el.gradient, 'gradient');
    checkBinding(el.cornerColorOn, 'cornerColorOn');
    checkBinding(el.transparent, 'transparent');
    checkBinding(el.hideDots, 'hideDots');

    const selectBinding = (input, key, parse) => {
      input.addEventListener('change', () => {
        state[key] = parse ? parse(input.value) : input.value;
        syncControls();
        commit();
      });
    };
    selectBinding(el.gradientType, 'gradientType');
    selectBinding(el.shape, 'shape');
    selectBinding(el.ecl, 'ecl');
    selectBinding(el.exportSize, 'exportSize', Number);

    const rangeBinding = (input, key) => {
      input.addEventListener('input', () => {
        state[key] = Number(input.value);
        syncControls();
        commit(40);
      });
    };
    rangeBinding(el.logoSize, 'logoSize');
    rangeBinding(el.logoMargin, 'logoMargin');
    rangeBinding(el.margin, 'margin');
    rangeBinding(el.round, 'round');

    // Logo-Upload: Klick, Tastatur und Drag & Drop
    el.dropzone.addEventListener('click', (e) => {
      if (e.target.closest('#logo-remove')) return;
      el.logoInput.click();
    });
    el.dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.logoInput.click();
      }
    });
    el.logoInput.addEventListener('change', () => handleLogo(el.logoInput.files[0]));
    el.logoRemove.addEventListener('click', (e) => {
      e.stopPropagation();
      removeLogo();
    });
    ['dragenter', 'dragover'].forEach((t) => el.dropzone.addEventListener(t, (e) => {
      e.preventDefault();
      el.dropzone.classList.add('dragover');
    }));
    ['dragleave', 'drop'].forEach((t) => el.dropzone.addEventListener(t, (e) => {
      e.preventDefault();
      el.dropzone.classList.remove('dragover');
    }));
    el.dropzone.addEventListener('drop', (e) => handleLogo(e.dataTransfer.files[0]));
    // Bild aus der Zwischenablage einfügen (außerhalb des Textfelds)
    document.addEventListener('paste', (e) => {
      if (e.target === el.data) return;
      const item = Array.from(e.clipboardData ? e.clipboardData.items : []).find((i) => i.type.startsWith('image/'));
      if (item) handleLogo(item.getAsFile());
    });

    el.downloadButtons.forEach((b) => b.addEventListener('click', () => download(b.dataset.download)));
    el.copy.addEventListener('click', copyToClipboard);

    el.reset.addEventListener('click', () => {
      const data = state.data;
      state = Object.assign({}, DEFAULTS, { data });
      el.logoInput.value = '';
      syncControls();
      commit();
      toast('Einstellungen zurückgesetzt.');
    });
  }

  /* ---------- Start ---------- */

  function init() {
    if (typeof QRCodeStyling !== 'function') {
      setScan('bad', 'Die QR-Bibliothek konnte nicht geladen werden.');
      return;
    }
    buildTiles(el.dotsTiles, 'dots', DOT_STYLES, 'dots');
    buildTiles(el.cornerSquareTiles, 'corner-square', CORNER_SQUARE_STYLES, 'cornerSquare');
    buildTiles(el.cornerDotTiles, 'corner-dot', CORNER_DOT_STYLES, 'cornerDot');
    buildPresets();
    renderThumbs();
    syncControls();
    bind();
    commit();
    if (!state.data) el.data.focus();
  }

  init();
})();
