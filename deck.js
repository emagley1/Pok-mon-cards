// Deck list → printable PDF. Uses the catalog and helpers from app.js.

// Page layout in millimetres, from Eric's drawing: 3×3 cards of 88 × 63 mm (cards lie on
// their side), 3 mm gaps, R3 corners, on a 300 × 225 mm page with the grid centred.
const LAYOUT = { pageW: 300, pageH: 225, cardW: 88, cardH: 63, gap: 3, radius: 3, cols: 3, rows: 3 };

// Highest first. Mirrors the Lorcana rule (a promo beats everything except the top special-art
// printings): full-art / special-illustration printings, then promos, then the rest by rarity.
const RARITY_RANK = {
  'Mega Hyper Rare': 40, 'Hyper Rare': 39, 'Special Illustration Rare': 38, 'Rare Secret': 37, 'Rare Rainbow': 36,
  'Illustration Rare': 35, 'Trainer Gallery Rare Holo': 34, 'Shiny Ultra Rare': 33, 'Rare Shiny GX': 32,
  'Mega Attack Rare': 31, 'Ultra Rare': 30, 'Rare Ultra': 30, 'Shiny Rare': 29, 'Rare Shiny': 29, 'Rare Shining': 29,
  'Amazing Rare': 28, 'Radiant Rare': 28, 'Black White Rare': 27, 'Futuristic Rare': 27, 'Pikachu Rare': 27,
  Promo: 25,
  'ACE SPEC Rare': 20, 'Rare ACE': 20, 'Double Rare': 19, 'Rare Holo VSTAR': 18, 'Rare Holo VMAX': 18, 'Rare Holo V': 17,
  'Rare Holo GX': 17, 'Rare Holo EX': 17, 'Rare Holo LV.X': 17, 'Rare BREAK': 17, 'Rare Prism Star': 17, 'Rare Holo Star': 17,
  'Rare Prime': 17, LEGEND: 17, 'Classic Collection': 16, 'Rare Holo': 12, Rare: 10, Uncommon: 5, Common: 2,
};

const deck = { rows: [], picks: new Map(), byGroup: null, byName: null, byPrint: null };

const deckKey = (s) => normalize(s).replace(/[^a-z0-9]/g, '');
const numKey = (n) => String(n).toLowerCase().replace(/^0+(?=\d)/, '');

// Newer sets come first in the catalog, so a lower index means newer.
const order = (a, b) => (RARITY_RANK[b.fields.Rarity] || 0) - (RARITY_RANK[a.fields.Rarity] || 0) || a.idx - b.idx;

function indexCatalog() {
  deck.byGroup = new Map();
  deck.byName = new Map();
  deck.byPrint = new Map();
  state.catalog.cards.forEach((card, i) => {
    card.idx = i;
    const add = (map, k) => { if (!map.has(k)) map.set(k, []); map.get(k).push(card); };
    add(deck.byGroup, card.g);
    add(deck.byName, deckKey(cleanName(card.fields.Name)));
    deck.byPrint.set(`${card.fields.Set}|${numKey(card.fields.Number)}`, card);
  });
  for (const list of deck.byGroup.values()) list.sort(order);
  deck.codes = new Map(Object.entries(state.catalog.setCodes || {}));
}

// "{R}" style energy symbols, as some deck exports write basic energy.
const ENERGY = { G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal', Y: 'Fairy' };

function cleanName(name) {
  return name.replace(/\{([A-Z])\}/g, (m, c) => ENERGY[c] || m).replace(/^Basic\s+(\w+ Energy)$/i, '$1')
    .replace(/(\bEnergy)\s+Energy$/i, '$1').trim();
}

// Finds the printing a deck line names: "4 Charizard ex OBF 125", "4 Ultra Ball", "Iono PAL 185",
// "Meowth ex (62)" (card number only), "Boss's Orders [Ghetsis] (114)".
function lookup(text) {
  let num = null;
  text = text.replace(/\s*(?:\(#?([A-Za-z]*\d+[A-Za-z]*)\)|#([A-Za-z]*\d+[A-Za-z]*))\s*$/, (m, a, b) => { num = a || b; return ''; })
    .replace(/\s*\[[^\]]*\]/g, '').trim();
  if (num) {
    const name = cleanName(text);
    const named = deck.byName.get(deckKey(name)) || [];
    // Newest set first, so "(62)" means the most recent printing with that number.
    return { name, card: named.find((c) => numKey(c.fields.Number) === numKey(num)) || null };
  }
  const tokens = text.split(/\s+/);
  if (/^PH$/i.test(tokens[tokens.length - 1])) tokens.pop();
  if (tokens.length >= 3) {
    const [code, num] = tokens.slice(-2);
    const sets = deck.codes.get(code.toUpperCase());
    if (sets && /^[A-Za-z]*\d+[A-Za-z]*$/.test(num)) {
      const name = cleanName(tokens.slice(0, -2).join(' '));
      for (const set of sets) {
        const card = deck.byPrint.get(`${set}|${numKey(num)}`);
        if (card) return { name, card };
      }
      return { name, card: null };
    }
    // A set code we don't know (e.g. MEE for Mega Evolution energy): drop it and go by name.
    if (/^[A-Z][A-Z0-9-]{1,5}$/.test(code) && /^[A-Za-z]*\d+[A-Za-z]*$/.test(num)) {
      return { name: cleanName(tokens.slice(0, -2).join(' ')), card: null };
    }
  }
  return { name: cleanName(tokens.join(' ')), card: null };
}

function parseDeck(text) {
  const rows = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[*•-]\s*/, '');
    // Skip blanks, comments and section headers such as "Pokémon: 12" or "Total Cards: 60".
    if (!line || /^(#|\/\/)/.test(line) || /^[^\d].*:\s*\d*\s*$/.test(line)) continue;
    const m = line.match(/^(\d+)\s*x?\s+(.+)$/i);
    const qty = m ? Number(m[1]) : 1;
    const { name, card } = lookup((m ? m[2] : line).trim());
    const named = deck.byName.get(deckKey(name)) || [];
    // The exact card: its group is every reprint with the same game text, best printing first.
    let group = card ? deck.byGroup.get(card.g) : null;
    if (!group) {
      // Only a name: fine when every card with that name plays the same (Ultra Ball, Fire Energy...).
      const groups = new Set(named.map((c) => c.g));
      if (groups.size === 1) group = deck.byGroup.get(named[0].g);
    }
    const key = card ? `${card.fields.Set}|${card.fields.Number}` : deckKey(name);
    const options = group || [...named].sort((a, b) => a.idx - b.idx);
    const picked = deck.picks.get(key);
    const chosen = options.find((c) => c.id === picked) || (group ? group[0] : null);
    if (qty > 0) rows.push({ qty, name, key, options, chosen, exact: !!group });
  }
  return rows;
}

function printingLabel(card) {
  const f = card.fields;
  return `${f.Rarity || 'No rarity'} · ${f.Set || f['Set Code'] || ''} #${f.Number || ''}`;
}

function renderDeck() {
  const list = $('deckList');
  const rows = deck.rows;
  if (!rows.length) {
    list.replaceChildren(el('div', { className: 'deck-empty', textContent: 'Paste a deck list and press "Find cards".' }));
  } else {
    list.replaceChildren(...rows.map((row) => {
      const select = el('select');
      if (!row.chosen) select.append(el('option', { value: '', textContent: row.options.length ? 'Not found. Pick one…' : 'Not found' }));
      for (const c of row.options) {
        const label = row.exact ? printingLabel(c) : `${title(c)} (${printingLabel(c)})`;
        select.append(el('option', { value: c.id, textContent: label, selected: c === row.chosen }));
      }
      select.disabled = !row.options.length;
      select.onchange = () => {
        row.chosen = byId.get(select.value) || null;
        if (row.chosen) deck.picks.set(row.key, row.chosen.id);
        renderDeck();
      };
      const img = el('img', { alt: '', src: row.chosen ? thumbUrl(row.chosen) : 'icon.png' });
      if (row.chosen) img.onclick = () => openViewer(row.chosen);
      const card = row.chosen;
      return el('div', { className: 'deck-row' + (card ? '' : ' missing') },
        el('span', { className: 'qty', textContent: row.qty }), img,
        el('div', { className: 'info' },
          el('div', { textContent: card ? title(card) : row.name }),
          el('div', { className: 'sub', textContent: card ? `${card.fields.Set} · #${card.fields.Number}` : row.options.length ? 'Several different cards have this name' : 'No card with this name' })),
        select);
    }));
  }
  const total = rows.reduce((n, r) => n + (r.chosen ? r.qty : 0), 0);
  const missing = rows.filter((r) => !r.chosen);
  const perPage = LAYOUT.cols * LAYOUT.rows;
  const summary = $('deckSummary');
  summary.replaceChildren();
  if (rows.length) {
    summary.append(`${total} card${total === 1 ? '' : 's'} on ${Math.ceil(total / perPage)} page${Math.ceil(total / perPage) === 1 ? '' : 's'}`);
    if (missing.length) summary.append(' · ', el('span', { className: 'bad', textContent: `${missing.length} line${missing.length === 1 ? '' : 's'} not found (left out)` }));
  }
  $('deckPdf').disabled = total === 0;
}

// One card, turned on its side to fit the 88 × 63 slot, with R3 corners and white outside them.
// `fill` shows through where the image itself is transparent (the card back has see-through corners).
async function slotImage(bitmap, fill = '#fff') {
  const w = Math.max(bitmap.width, bitmap.height);
  const h = Math.round((w * LAYOUT.cardH) / LAYOUT.cardW);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, (LAYOUT.radius * w) / LAYOUT.cardW);
  ctx.clip();
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
  if (bitmap.height > bitmap.width) {
    ctx.translate(w, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(bitmap, 0, 0, h, w);
  } else {
    ctx.drawImage(bitmap, 0, 0, w, h);
  }
  bitmap.close?.();
  const data = canvas.toDataURL('image/jpeg', 0.92);
  // Free the canvas memory now: iPad and iPhone browsers cap total canvas memory and fail
  // once a big deck has made dozens of them.
  canvas.width = canvas.height = 0;
  return data;
}

const CARD_BACK = 'data/card-back.png';

// Lays the cards out in order, 9 to a page; used by both the deck list and the cart.
// With `backs`, every page of fronts is followed by a full page of card backs for double-sided
// printing. The page is always full so it lines up whichever way the printer flips the sheet.
async function makePdf(cards, btn, { outlines, backs }, fileLabel) {
  if (!cards.length) return;
  const label = btn.textContent;
  btn.disabled = true;
  try {
    const L = LAYOUT;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: [L.pageW, L.pageH], orientation: 'landscape', compress: true });
    const gridW = L.cols * L.cardW + (L.cols - 1) * L.gap;
    const gridH = L.rows * L.cardH + (L.rows - 1) * L.gap;
    const left = (L.pageW - gridW) / 2;
    const top = (L.pageH - gridH) / 2;
    const perPage = L.cols * L.rows;
    const images = new Map();
    const draw = (data, alias, slot) => {
      const x = left + (slot % L.cols) * (L.cardW + L.gap);
      const y = top + Math.floor(slot / L.cols) * (L.cardH + L.gap);
      doc.addImage(data, 'JPEG', x, y, L.cardW, L.cardH, alias, 'NONE');
      if (outlines) {
        doc.setDrawColor(150);
        doc.setLineWidth(0.15);
        doc.roundedRect(x, y, L.cardW, L.cardH, L.radius, L.radius, 'S');
      }
    };
    const back = backs
      ? await slotImage(await createImageBitmap(await (await fetch(CARD_BACK)).blob()), '#07140d')
      : null;
    const unique = new Set(cards.map((c) => c.id)).size;
    for (let start = 0; start < cards.length; start += perPage) {
      if (start) doc.addPage([L.pageW, L.pageH], 'landscape');
      const page = cards.slice(start, start + perPage);
      for (let slot = 0; slot < page.length; slot++) {
        const card = page[slot];
        if (!images.has(card.id)) {
          btn.textContent = `Preparing ${images.size + 1} of ${unique}...`;
          let bitmap;
          try {
            bitmap = await loadBitmap(card);
          } catch (err) {
            throw new Error(`Couldn't load the picture of ${title(card)} (${card.fields.Set} #${card.fields.Number}): ${err.message}`);
          }
          images.set(card.id, await slotImage(bitmap));
        }
        draw(images.get(card.id), 'card' + card.id, slot);
      }
      if (back) {
        doc.addPage([L.pageW, L.pageH], 'landscape');
        for (let slot = 0; slot < perPage; slot++) draw(back, 'cardback', slot);
      }
    }
    btn.textContent = 'Saving...';
    saveBlob(doc.output('blob'), `Pokemon ${fileLabel} ${stamp()}.pdf`);
    toast(`Saved a PDF with ${cards.length} cards`);
  } catch (err) {
    toast(`Something went wrong making the PDF. ${err?.message || err}`, 12000);
    console.error(err);
  }
  btn.textContent = label;
  btn.disabled = false;
}

function makeDeckPdf() {
  const cards = deck.rows.flatMap((r) => (r.chosen ? Array(r.qty).fill(r.chosen) : []));
  return makePdf(cards, $('deckPdf'), pdfOptions(), 'Deck');
}

function makeCartPdf() {
  const cards = [...state.cart].flatMap(([id, qty]) => (byId.has(id) ? Array(qty).fill(byId.get(id)) : []));
  return makePdf(cards, $('cartPdf'), pdfOptions(), 'Cards');
}

function pdfOptions() {
  return { outlines: $('deckOutlines').checked, backs: $('deckBacks').checked };
}

function findDeckCards() {
  deck.rows = parseDeck($('deckText').value);
  renderDeck();
}

function openDeck(open) {
  $('deck').classList.toggle('open', open);
  if (open) $('deckText').focus();
}

// Ready-made decks from data/decks.json. Each one has a link: #deck=<id> opens it straight in this window.
let presets = [];

function loadPreset(id) {
  const d = presets.find((x) => x.id === id);
  if (!d) return false;
  $('deckText').value = d.list;
  try { localStorage.setItem('pokemon-deck', d.list); } catch { /* not saved */ }
  findDeckCards();
  document.querySelectorAll('.deck-preset').forEach((b) => b.classList.toggle('active', b.dataset.id === id));
  const info = $('deckPresetInfo');
  info.replaceChildren(el('b', { textContent: d.name }), ` · ${d.tag} · ${d.source}`);
  if (d.url) info.append(' · ', el('a', { href: d.url, target: '_blank', rel: 'noopener', textContent: 'source' }));
  return true;
}

function openPresetFromHash() {
  const m = location.hash.match(/deck=([\w-]+)/);
  if (m && loadPreset(m[1])) openDeck(true);
}

async function initPresets() {
  try {
    presets = await (await fetch('data/decks.json?v=4')).json();
  } catch { return; }
  $('deckPresets').replaceChildren(...presets.map((d) => {
    const b = el('button', { className: 'deck-preset secondary', textContent: d.name, title: `${d.tag} · ${d.source}` });
    b.dataset.id = d.id;
    b.onclick = () => { history.replaceState(null, '', '#deck=' + d.id); loadPreset(d.id); };
    return b;
  }));
  openPresetFromHash();
  window.addEventListener('hashchange', openPresetFromHash);
}

function initDeck() {
  initPresets();
  indexCatalog();
  try { $('deckText').value = localStorage.getItem('pokemon-deck') || ''; } catch { /* no saved deck */ }
  $('deckText').oninput = debounce(() => {
    try { localStorage.setItem('pokemon-deck', $('deckText').value); } catch { /* not saved */ }
  }, 300);
  $('deckButton').onclick = () => openDeck(true);
  $('closeDeck').onclick = () => openDeck(false);
  $('deckFind').onclick = findDeckCards;
  $('deckPdf').onclick = makeDeckPdf;
  $('cartPdf').onclick = makeCartPdf;
  // The PDF options show in both the deck window and the cart; keep each pair in step.
  for (const [a, b] of [['deckOutlines', 'cartOutlines'], ['deckBacks', 'cartBacks']]) {
    $(a).onchange = () => { $(b).checked = $(a).checked; };
    $(b).onchange = () => { $(a).checked = $(b).checked; };
  }
  if ($('deckText').value.trim()) findDeckCards();
  else renderDeck();
}
