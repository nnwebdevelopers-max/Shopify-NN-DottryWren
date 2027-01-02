/* Patchwork theme script. Needs dw-core.js. */
(() => {
  const core = window.DWCore;
  const data = JSON.parse(document.getElementById('dw-data').textContent);
  const text = data.text;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
  const money = (cents) => core.money(cents, data.money.replace(/<[^>]*>/g, ''));
  const fill = (t, v) => t.replace(/\[(\w+)\]/g, (m, k) => (k in v ? v[k] : m));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (n) => ($(`[data-i="${n}"]`, $('#dw-icons').content) || { innerHTML: '' }).innerHTML;

  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem('dw-' + key)) || []; } catch (e) { return []; } },
    set(key, value) { try { localStorage.setItem('dw-' + key, JSON.stringify(value)); } catch (e) { /* private browsing */ } },
  };

  /* ---------- Messages ---------- */
  let toastTimer;
  function toast(message, { undo, link } = {}) {
    $$('.toast').forEach((t) => t.remove());
    const open = $('dialog[open] [data-toast-at]');
    const box = document.createElement('div');
    box.className = 'toast';
    box.setAttribute('role', 'status');
    box.innerHTML = `<span>${esc(message)}</span>${link ? `<a href="${data.cartUrl}">${esc(text.viewCart)}</a>` : ''}${undo ? `<button type="button" class="un">${esc(text.undo)}</button>` : ''}<button type="button" data-x aria-label="${esc(text.close)}">${icon('close')}</button>`;
    (open || $('body > [data-toast-at]')).append(box);
    $('[data-x]', box).onclick = () => box.remove();
    if (undo) $('.un', box).onclick = () => { box.remove(); undo(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.remove(), undo ? 10000 : 6000);
  }

  /* ---------- Dialogs ---------- */
  function open(dialog) { if (dialog && !dialog.open) dialog.showModal(); }
  document.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-open]');
    if (opener) { open(document.getElementById(opener.dataset.open)); return; }
    if (e.target.closest('[data-close]')) { e.target.closest('dialog').close(); return; }
    if (e.target.nodeName === 'DIALOG' && e.target.open) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    }
  });

  /* ---------- Cart ---------- */
  let cart = data.cart;
  const picked = new Set();
  const cartRoots = () => $$('[data-cart-section]');
  const isWrap = (item) => item.variant_id === data.wrap;
  const wrapped = (item) => !!(item.properties && item.properties['Gift wrap']);

  async function send(url, body) {
    const r = await fetch(url + '.js', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body || {}) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.description || out.message || text.error);
    return out;
  }

  /* Keeps the gift wrap product in step with the wrapped items, then redraws. */
  async function refresh() {
    cart = await (await fetch(data.cartUrl + '.js', { headers: { Accept: 'application/json' } })).json();
    if (data.wrap) {
      const { need, have } = core.wrapsNeeded(cart.items, data.wrap);
      if (need !== have) {
        if (have === 0) await send(data.add, { items: [{ id: data.wrap, quantity: need }] });
        else await send(data.update, { updates: { [data.wrap]: need } });
        cart = await (await fetch(data.cartUrl + '.js')).json();
      }
    }
    await Promise.all(cartRoots().map(async (root) => {
      const html = await (await fetch(`${location.pathname}?section_id=${root.dataset.cartSection}`)).text();
      const fresh = $('[data-cart-body]', parse(html));
      if (!fresh) return;
      const old = $('[data-cart-body]', root), scroller = $('.sc', old), top = scroller ? scroller.scrollTop : 0;
      const where = focusPath(old);
      const message = $('.toast', old);
      old.replaceWith(fresh);
      if (message) $('[data-toast-at]', fresh)?.append(message);
      if (scroller) $('.sc', fresh).scrollTop = top;
      if (where) $(where, fresh)?.focus({ preventScroll: true });
    }));
    paintCart();
  }

  /* Remembers which cart button had the focus so it can be given back after a redraw. */
  function focusPath(root) {
    const el = document.activeElement;
    if (!el || !root.contains(el)) return null;
    for (const a of ['data-cart-do', 'data-select-all', 'data-wrap-all']) if (el.hasAttribute(a)) return `[${a}="${el.getAttribute(a)}"]`;
    const line = el.closest('[data-line]');
    if (line && el.dataset.lineDo) return `[data-line="${CSS.escape(line.dataset.line)}"] [data-line-do="${el.dataset.lineDo}"]`;
    return null;
  }

  function paintCart() {
    const count = cart.items.reduce((n, i) => n + (isWrap(i) ? 0 : i.quantity), 0);
    $$('[data-count="cart"]').forEach((b) => { b.textContent = count || ''; });
    const keys = new Set(cart.items.map((i) => i.key));
    [...picked].forEach((k) => { if (!keys.has(k)) picked.delete(k); });
    paintTools();
    paintPicked();
    paintSaved();
    paintSteppers();
    loadCartRelated();
  }

  /* Side cart: which small tool is open, and whether items are being selected. Both survive a redraw. */
  function paintTools() {
    const root = $('#cart-drawer');
    if (!root) return;
    const pick = $('[data-picking]', root);
    if (!pick) root.classList.remove('picking');
    const on = root.classList.contains('picking');
    if (pick) { pick.textContent = on ? pick.dataset.on : pick.dataset.off; pick.setAttribute('aria-pressed', on); }
    $$('[data-tool]', root).forEach((b) => { const shown = root.dataset.shownTool === b.dataset.tool; b.setAttribute('aria-expanded', shown); document.getElementById('tool-' + b.dataset.tool).hidden = !shown; });
  }

  function paintPicked() {
    cartRoots().forEach((root) => {
      const lines = $$('[data-line]', root);
      if (!lines.length) return;
      lines.forEach((l) => { const on = picked.has(l.dataset.line); l.classList.toggle('sel', on); $('[data-select]', l).checked = on; });
      const chosen = lines.filter((l) => picked.has(l.dataset.line)), all = $('[data-select-all]', root);
      all.checked = chosen.length === lines.length;
      all.indeterminate = chosen.length > 0 && chosen.length < lines.length;
      $('[data-select-label]', root).textContent = chosen.length ? fill(text.selected, { n: chosen.length, total: lines.length }) : text.selectAll;
      $('[data-select-sum]', root).textContent = chosen.length ? money(chosen.reduce((n, l) => n + Number(l.dataset.sum), 0)) : '';
      $$('.cb2 button', root).forEach((b) => { b.disabled = !chosen.length || (b.dataset.cartDo === 'only' && chosen.length === lines.length); });
      const label = $('[data-wrap-label]', root);
      if (label) label.textContent = chosen.length && chosen.every((l) => 'wrapped' in l.dataset) ? text.unwrap : text.wrap;
    });
  }

  async function work(fn) {
    cartRoots().forEach((r) => $$('[data-line], .cbar, .df, .sum', r).forEach((x) => x.classList.add('busy')));
    try { await fn(); } catch (e) { toast(e.message || text.error); }
    try { await refresh(); } catch (e) { toast(text.error); }
    $$('.busy').forEach((x) => x.classList.remove('busy'));
  }

  const asAdd = (i) => ({ id: i.variant_id, quantity: i.quantity, properties: i.properties || {} });
  const asSaved = (i) => ({ id: i.variant_id, quantity: i.quantity, properties: i.properties || {}, title: i.product_title, option: i.product_has_only_default_variant ? '' : i.variant_title, price: i.final_price, url: i.url, image: i.featured_image && i.featured_image.url });
  const byKey = (keys) => cart.items.filter((i) => keys.includes(i.key));
  const zero = (items) => Object.fromEntries(items.map((i) => [i.key, 0]));

  function removeItems(items, message) {
    return work(async () => {
      await send(data.update, { updates: zero(items) });
      toast(message, { undo: () => work(() => send(data.add, { items: items.map(asAdd).reverse() })) });
    });
  }
  function saveItems(items) {
    return work(async () => {
      const before = store.get('saved');
      await send(data.update, { updates: zero(items) });
      store.set('saved', items.map(asSaved).concat(before));
      toast(text.saved, { undo: () => work(async () => { await send(data.add, { items: items.map(asAdd).reverse() }); store.set('saved', before); }) });
    });
  }
  async function wrapItems(items, on) {
    for (const i of items) {
      if (wrapped(i) === on) continue;
      const properties = Object.assign({}, i.properties), before = new Set(cart.items.map((x) => x.key));
      if (on) {
        properties['Gift wrap'] = 'Yes';
        cart = await send(data.change, { id: i.key, quantity: i.quantity, properties });
      } else {
        /* Shopify ignores an emptied property list, so the item is taken out and put back without the mark. */
        delete properties['Gift wrap'];
        await send(data.update, { updates: { [i.key]: 0 } });
        try { await send(data.add, { items: [{ id: i.variant_id, quantity: i.quantity, properties }] }); } catch (e) { await send(data.add, { items: [asAdd(i)] }); throw e; }
        cart = await (await fetch(data.cartUrl + '.js')).json();
      }
      if (picked.delete(i.key)) cart.items.filter((x) => !before.has(x.key) && x.variant_id === i.variant_id).forEach((x) => picked.add(x.key));
    }
  }
  const changeBy = (items, d) => work(() => send(data.update, { updates: Object.fromEntries(items.map((i) => [i.key, Math.max(1, i.quantity + d)])) }));

  document.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-picking]'), tool = e.target.closest('[data-tool]');
    if (!pick && !tool) return;
    const root = $('#cart-drawer');
    if (pick) { root.classList.toggle('picking'); picked.clear(); paintPicked(); }
    if (tool) root.dataset.shownTool = root.dataset.shownTool === tool.dataset.tool ? '' : tool.dataset.tool;
    paintTools();
    if (tool && root.dataset.shownTool) $('input, textarea', document.getElementById('tool-' + root.dataset.shownTool)).focus();
  });

  document.addEventListener('click', (e) => {
    const bulk = e.target.closest('[data-cart-do]');
    if (bulk) {
      const real = cart.items.filter((i) => !isWrap(i)), chosen = byKey([...picked]);
      const actions = {
        delete: () => removeItems(chosen, text.deleted),
        save: () => saveItems(chosen),
        only: () => saveItems(real.filter((i) => !picked.has(i.key))),
        more: () => changeBy(chosen, 1),
        less: () => changeBy(chosen, -1),
        wrap: () => { const on = !chosen.every(wrapped); return work(() => wrapItems(chosen, on)); },
        clear: () => removeItems(real, text.emptied),
      };
      if (['delete', 'save'].includes(bulk.dataset.cartDo)) $('#cart-drawer')?.classList.remove('picking');
      actions[bulk.dataset.cartDo]();
      return;
    }
    const one = e.target.closest('[data-line-do]');
    if (one) {
      const item = byKey([one.closest('[data-line]').dataset.line])[0];
      if (!item) return;
      const what = one.dataset.lineDo;
      if (what === 'save') saveItems([item]);
      else if (what === 'delete' || (what === 'less' && item.quantity === 1)) removeItems([item], text.deleted);
      else work(() => send(data.change, { id: item.key, quantity: item.quantity + (what === 'more' ? 1 : -1) }));
      return;
    }
    const back = e.target.closest('[data-saved-back]'), drop = e.target.closest('[data-saved-drop]'), all = e.target.closest('[data-saved-all]');
    if (back || drop || all) {
      const list = store.get('saved'), i = Number((back || drop || { dataset: {} }).dataset[back ? 'savedBack' : 'savedDrop']);
      if (drop) { store.set('saved', list.filter((_, j) => j !== i)); paintSaved(); toast(text.deleted, { undo: () => { store.set('saved', list); paintSaved(); } }); return; }
      const moving = all ? list : [list[i]];
      work(async () => { await send(data.add, { items: moving.map(({ id, quantity, properties }) => ({ id, quantity, properties })).reverse() }); store.set('saved', all ? [] : list.filter((_, j) => j !== i)); toast(text.moved); });
      return;
    }
    if (e.target.closest('[data-discount-go]')) { const box = e.target.closest('details, [data-discount-box]'); applyDiscount($('[data-discount]', box).value.trim(), true); return; }
    if (e.target.closest('[data-discount-clear]')) { applyDiscount('', false); return; }
    const link = e.target.closest('[data-cart-link]');
    if (link && data.cartType === 'drawer' && $('#cart-drawer') && !e.metaKey && !e.ctrlKey) { e.preventDefault(); open($('#cart-drawer')); }
  });

  function applyDiscount(code, check) {
    return work(async () => { await send(data.update, { discount: code }); }).then(() => {
      if (check && code && !(cart.discount_codes || []).some((d) => d.applicable)) $$('[data-discount-error]').forEach((p) => { p.hidden = false; const d = p.closest('details'); if (d) d.open = true; });
    });
  }

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-select]')) { const k = t.closest('[data-line]').dataset.line; if (t.checked) picked.add(k); else picked.delete(k); paintPicked(); }
    if (t.matches('[data-select-all]')) { const keys = $$('[data-line]', t.closest('[data-cart-section]')).map((l) => l.dataset.line); picked.clear(); if (t.checked) keys.forEach((k) => picked.add(k)); paintPicked(); }
    if (t.matches('[data-wrap-all]')) { const on = t.checked; work(() => wrapItems(cart.items.filter((i) => !isWrap(i)), on)); }
    if (t.matches('[data-note]')) send(data.update, { note: t.value }).catch(() => toast(text.error));
    if (t.closest('[data-localize]')) t.form.submit();
  });

  function paintSaved() {
    const list = store.get('saved');
    $$('[data-saved]').forEach((box) => {
      box.hidden = !list.length;
      const n = $('[data-saved-n]', box);
      if (n) n.textContent = list.length;
      const rail = $('[data-saved-list]', box), small = rail.classList.contains('rail');
      rail.innerHTML = list.map((i, n) => `<article class="${small ? 'card' : ''}"><span class="pic g${(n % 4) + 1}">${i.image ? `<img src="${esc(i.image)}&width=400" alt="" loading="lazy">` : ''}</span><a class="cname" style="text-decoration:none" href="${esc(i.url)}">${esc(i.title)}</a><p>${esc([i.option, (i.properties || {}).Name].filter(Boolean).join(', '))}</p><p><strong>${money(i.price)}</strong></p><button type="button" class="btn ac" style="min-height:44px;padding:0 10px" data-saved-back="${n}">${esc(text.moveToCart)}</button><button type="button" class="lk" data-saved-drop="${n}">${esc(text.delete)}</button></article>`).join('');
    });
  }

  async function loadCartRelated() {
    for (const box of $$('[data-cart-related]')) {
      const id = box.dataset.cartRelated;
      if (!id || box.dataset.done) continue;
      box.dataset.done = '1';
      try {
        const html = await (await fetch(`${data.root.replace(/\/$/, '')}/recommendations/products?section_id=cart-related&product_id=${id}&limit=6`)).text();
        const cards = $$('.card', parse(html));
        if (cards.length && box.isConnected) { $('[data-related-list]', box).replaceChildren(...cards); box.hidden = false; }
      } catch (e) { /* related products are optional */ }
    }
  }

  /* ---------- Adding to the cart ---------- */
  async function add(buttons, body) {
    buttons.forEach((b) => { b.classList.add('is-busy'); b.setAttribute('aria-busy', 'true'); });
    try {
      await Promise.all([send(data.add, body), new Promise((ok) => setTimeout(ok, 450))]);
      if (data.cartType === 'page') { location.href = data.cartUrl; return true; }
      await refresh();
      buttons.forEach((b) => { b.classList.add('is-done'); setTimeout(() => b.classList.remove('is-done'), 1600); });
      const quick = $('#quick-view'), drawer = $('#cart-drawer');
      if (quick.open) quick.close();
      if (data.cartType === 'drawer' && drawer) { drawer.classList.remove('picking'); paintTools(); $('.sc', drawer).scrollTop = 0; open(drawer); } else toast(text.added, { link: true });
      return true;
    } finally {
      buttons.forEach((b) => { b.classList.remove('is-busy'); b.removeAttribute('aria-busy'); });
    }
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-add]');
    if (b && b.dataset.add) { if (!b.classList.contains('is-busy')) add([b], { items: [{ id: Number(b.dataset.add), quantity: 1 }] }).catch((err) => toast(err.message)); return; }
    const step = e.target.closest('[data-step]'), gone = e.target.closest('[data-step-remove]');
    if (step || gone) {
      const id = Number(gone ? gone.dataset.stepRemove : step.closest('[data-stepper]').dataset.stepper);
      const line = cart.items.find((i) => i.variant_id === id && !Object.keys(i.properties || {}).length);
      if (line) work(() => send(data.change, { id: line.key, quantity: gone ? 0 : line.quantity + Number(step.dataset.step) }));
    }
  });

  function paintSteppers() {
    $$('[data-stepper]').forEach((s) => {
      const line = cart.items.find((i) => i.variant_id === Number(s.dataset.stepper) && !Object.keys(i.properties || {}).length), box = s.parentElement;
      s.hidden = !line;
      $('[data-step-remove]', box).hidden = !line;
      $('[data-add]', box).hidden = !!line;
      if (line) $('span', s).textContent = line.quantity;
    });
  }

  /* ---------- Product choices ---------- */
  const buyButtons = (root) => $$('button[type=submit][data-add]', root);

  function setUpProduct(root) {
    const form = $('[data-product-form]', root), source = $('[data-variants]', root);
    if (!form || !source) return;
    const variants = JSON.parse(source.textContent), groups = $$('[data-option]', root);
    const chosen = () => groups.map((g) => {
      const i = $('[data-option-input]', g);
      if (i.type === 'checkbox') return i.checked ? i.dataset.on : i.dataset.off;
      return i.type === 'radio' ? $('input:checked', g).value : i.value;
    });

    function paint(userChange) {
      const options = groups.length ? chosen() : variants[0].options;
      const v = core.findVariant(variants, options);
      groups.forEach((g, n) => {
        const now = $('[data-option-now]', g);
        if (now) now.textContent = options[n];
        $$('input[type=radio]', g).forEach((i) => i.closest('label').classList.toggle('gone', !core.canBuy(variants, options, n, i.value)));
        $$('option', g).forEach((o) => { const ok = core.canBuy(variants, options, n, o.value); o.textContent = ok ? o.value : `${o.value} – ${text.soldOut}`; });
      });
      const ok = !!(v && v.available);
      buyButtons(root).forEach((b) => { b.disabled = !ok; $('.lbl', b).textContent = !v ? text.unavailable : ok ? text.addToCart : text.soldOut; });
      const stock = $('[data-stock]', root);
      if (stock) { const low = Number(stock.dataset.low || 0); stock.classList.toggle('no', !ok); stock.textContent = !v ? text.unavailable : !ok ? text.soldOut : v.left > 0 && v.left <= low ? fill(text.few, { n: v.left }) : text.inStock; }
      const pay = $('.shopify-payment-button', root);
      if (pay) pay.hidden = !ok;
      if (!v) return;
      form.elements.id.value = v.id;
      const price = money(v.price) + (v.was > v.price ? ` <s>${money(v.was)}</s>` : '');
      $('[data-price]', root).innerHTML = price;
      const sku = $('[data-sku]', root);
      if (sku) sku.textContent = v.sku || '';
      const bar = $('[data-bar]', root);
      if (bar) { $('[data-bar-price]', bar).textContent = money(v.price); $('[data-bar-options]', bar).textContent = groups.length ? options.join(', ') : ''; const im = $('[data-bar-img]', bar); if (im && v.img) { im.removeAttribute('srcset'); im.src = v.img; } }
      const quick = $('[data-quick-pic] img', root);
      if (quick && v.img && userChange) { quick.removeAttribute('srcset'); quick.src = v.img; }
      if (userChange && root.gallery) root.gallery.toMedia(v.media);
      if (userChange && root.dataset.section) { const u = new URL(location.href); u.searchParams.set('variant', v.id); history.replaceState(history.state, '', u); loadPickup(root, v.id); }
      paintName(root, options);
      form.elements.id.dispatchEvent(new Event('change', { bubbles: true }));
    }

    /* Called by the gallery when a color's picture is slid into view. */
    root.chooseMedia = (media) => {
      const options = groups.length ? chosen() : [];
      const now = core.findVariant(variants, options);
      if (now && now.media === media) return;
      const same = variants.filter((v) => v.media === media);
      if (!same.length) return;
      const best = same.sort((a, b) => b.options.filter((o, i) => o === options[i]).length - a.options.filter((o, i) => o === options[i]).length)[0];
      groups.forEach((g, n) => $$('[data-option-input]', g).forEach((i) => { if (i.type === 'radio') i.checked = i.value === best.options[n]; else if (i.type === 'checkbox') i.checked = i.dataset.on === best.options[n]; else i.value = best.options[n]; }));
      paint(false);
      if (root.dataset.section) loadPickup(root, best.id);
    };

    root.addEventListener('change', (e) => { if (e.target.matches('[data-option-input]')) paint(true); if (e.target.matches('[data-font]')) paintName(root); });
    root.addEventListener('input', (e) => { if (e.target.matches('[data-name]')) paintName(root); });
    root.addEventListener('click', (e) => {
      const q = e.target.closest('[data-qty]');
      if (q) { const i = form.elements.quantity; i.value = Math.max(1, (parseInt(i.value, 10) || 1) + Number(q.dataset.qty)); }
    });
    form.addEventListener('submit', (e) => {
      if (e.submitter && e.submitter.name === 'checkout') return;
      e.preventDefault();
      const buttons = buyButtons(root), error = $('[data-form-error]', root);
      if (buttons.some((b) => b.classList.contains('is-busy'))) return;
      const properties = {}, name = $('[data-name]', root), font = $('[data-font]:checked', root);
      if (name && name.value.trim()) { properties.Name = name.value.trim(); if (font) properties.Lettering = font.value; }
      if (error) error.hidden = true;
      add(buttons, { items: [{ id: Number(form.elements.id.value), quantity: Math.max(1, parseInt(form.elements.quantity.value, 10) || 1), properties }] }).catch((err) => { if (error) { error.textContent = err.message; error.hidden = false; } else toast(err.message); });
    });
    /* Lettering only matters when there is a name, so it is not sent by fast checkout without one. */
    const sync = () => { const name = $('[data-name]', root); if (name) { name.disabled = false; $$('[data-font]', root).forEach((f) => { f.name = name.value.trim() ? 'properties[Lettering]' : 'lettering'; }); } };
    root.addEventListener('input', sync);
    sync();
    paint(false);
  }

  function paintName(root, options) {
    const input = $('[data-name]', root), font = $('[data-font]:checked', root), f = font ? font.dataset.font : 'f1';
    $$('[data-name-art]', root).forEach((art) => {
      const spot = art.dataset.spot.split(','), t = $('text', art);
      let word = (input && input.value.trim()) || art.dataset.sample;
      if (spot[4] === 'initial') word = word.slice(0, 1).toUpperCase();
      if (f === 'f2') word = word.toUpperCase();
      t.textContent = word;
      t.setAttribute('class', f);
      t.setAttribute('font-size', core.nameSize(word, Number(spot[2]), Number(spot[3])));
      if (art.closest('[data-quick-pic]') && options && !['accent', 'wood'].includes(spot[4])) {
        const dot = $('.opt input:checked + .dot', root);
        if (dot) { const c = getComputedStyle(dot).backgroundColor.match(/\d+/g).map(Number); t.setAttribute('fill', (c[0] * 299 + c[1] * 587 + c[2] * 114) / 1000 > 155 ? '#0B3437' : '#fff'); }
      }
    });
  }

  async function loadPickup(root, variant) {
    const box = $('[data-pickup]', root);
    if (!box) return;
    try { box.innerHTML = ($('.pick', parse(await (await fetch(`${data.root.replace(/\/$/, '')}/variants/${variant}/?section_id=pickup`)).text())) || { outerHTML: '' }).outerHTML; } catch (e) { box.innerHTML = ''; }
  }

  /* ---------- Clothesline gallery ---------- */
  function setUpGallery(root) {
    const g = $('[data-gallery]', root);
    if (!g) return;
    const slides = $$('[data-slide]', g), stage = $('[data-stage]', g), thumbs = $$('[data-thumb]', g), count = slides.length, box = $('[data-lightbox]', root);
    const shades = ['wpink', 'waqua', 'wgold'];
    let at = 0, startX = null, moved = false;
    $('[data-track]', g).classList.add('ready');

    function show(i, tell) {
      at = (i + count) % count;
      slides.forEach((s, n) => { ['on', 'lf', 'rt', 'fl', 'fr'].forEach((c) => s.classList.remove(c)); s.classList.add(core.slidePlace(n, at, count)); s.inert = n !== at && core.slidePlace(n, at, count).startsWith('f'); });
      thumbs.forEach((t, n) => { t.classList.toggle('on', n === at); t.setAttribute('aria-pressed', n === at); });
      const strip = thumbs[at] && thumbs[at].parentElement;
      if (strip && strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: thumbs[at].offsetLeft - strip.clientWidth / 2, behavior: 'smooth' });
      stage.classList.remove(...shades);
      stage.classList.add(shades[at % 3]);
      $('[data-position]', g).textContent = `${at + 1} / ${count}`;
      $$('video', g).forEach((v) => { if (!slides[at].contains(v)) v.pause(); });
      if (tell) { $('[data-say]', g).textContent = slides[at].dataset.label; if (root.chooseMedia) root.chooseMedia(Number(slides[at].dataset.media)); }
      if (box.open) fillBox();
    }
    function fillBox() {
      const pic = $('.pic', slides[at]).cloneNode(true);
      $$('img', pic).forEach((i) => { i.sizes = '90vw'; });
      box.innerHTML = `<button type="button" class="rx qvx" data-close aria-label="${esc(text.close)}">${icon('close')}</button><div class="lbp"></div>`;
      const inner = $('.lbp', box);
      inner.append(pic);
      inner.insertAdjacentHTML('beforeend', `<p>${esc(slides[at].dataset.label)} <span>${at + 1} / ${count}</span></p>`);
      if (count > 1) { const [a, b] = $$('.ctl .arrow', g).map((x) => x.cloneNode(true)); inner.before(a); inner.after(b); }
    }
    const zoom = () => { if (root.hasAttribute('data-no-zoom')) return; fillBox(); open(box); };
    const arrows = (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(at + (e.key === 'ArrowLeft' ? -1 : 1), true); } };

    g.addEventListener('click', (e) => {
      const arrow = e.target.closest('[data-pic]'), thumb = e.target.closest('[data-thumb]'), slide = e.target.closest('[data-slide]');
      if (arrow) show(at + Number(arrow.dataset.pic), true);
      else if (thumb) show(Number(thumb.dataset.thumb), true);
      else if (e.target.closest('[data-zoom]')) zoom();
      else if (slide && !moved && !e.target.closest('video,iframe,model-viewer')) { const n = slides.indexOf(slide); if (n === at) zoom(); else show(n, true); }
    });
    box.addEventListener('click', (e) => { const arrow = e.target.closest('[data-pic]'); if (arrow) { const d = arrow.dataset.pic; show(at + Number(d), true); $(`[data-pic="${d}"]`, box).focus(); } });
    g.addEventListener('keydown', arrows);
    box.addEventListener('keydown', arrows);
    stage.addEventListener('pointerdown', (e) => { startX = e.clientX; moved = false; });
    window.addEventListener('pointerup', (e) => {
      if (startX === null) return;
      const d = e.clientX - startX;
      startX = null;
      if (Math.abs(d) > 40 && count > 1) { moved = true; show(at + (d < 0 ? 1 : -1), true); setTimeout(() => { moved = false; }, 50); }
    });
    root.gallery = { toMedia(id) { const n = slides.findIndex((s) => Number(s.dataset.media) === id); if (n >= 0 && n !== at) show(n, false); } };

    const first = JSON.parse($('[data-variants]', root)?.textContent || '[]').find((v) => v.id === Number($('[name=id]', root)?.value));
    const begin = first ? slides.findIndex((s) => Number(s.dataset.media) === first.media) : 0;
    show(Math.max(0, begin), false);
  }

  function setUpPage(root) {
    setUpGallery(root);
    const main = $('[data-mainbuy]', root), bar = $('[data-bar]', root);
    if (main && bar && 'IntersectionObserver' in window) new IntersectionObserver((es) => { const e = es[es.length - 1]; bar.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0); }).observe(main);
    const more = $('[data-more]', root), flip = $('[data-more-flip]', root);
    if (more) {
      if (more.scrollHeight <= 160) { more.classList.add('all'); flip.hidden = true; }
      flip.addEventListener('click', () => { const on = more.classList.toggle('all'); flip.setAttribute('aria-expanded', on); flip.textContent = on ? flip.dataset.less : flip.dataset.moreText; });
    }
    root.addEventListener('click', async (e) => {
      if (e.target.closest('[data-to-options]')) $('[data-info]', root).scrollIntoView({ behavior: 'smooth' });
      const copy = e.target.closest('[data-copy]');
      if (copy) { const field = $('input', copy.parentElement); try { await navigator.clipboard.writeText(field.value); } catch (err) { field.select(); document.execCommand('copy'); } copy.classList.add('ok'); $('[data-copied]', root).textContent = text.copied; setTimeout(() => { copy.classList.remove('ok'); $('[data-copied]', root).textContent = ''; }, 2000); }
    });
    const id = $('[name=id]', root);
    if (id) loadPickup(root, id.value);
    const seen = store.get('seen'), handle = root.dataset.url.split('/').pop();
    store.set('seen', [handle].concat(seen.filter((h) => h !== handle)).slice(0, 12));
  }

  /* ---------- Quick view ---------- */
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-quick-view]');
    if (!b) return;
    const box = $('#quick-view');
    b.setAttribute('aria-busy', 'true');
    try {
      const html = await (await fetch(`${b.dataset.quickView.split('?')[0]}?section_id=quick-view${(b.dataset.quickView.match(/variant=\d+/) || []).map((v) => '&' + v).join('')}`)).text();
      const view = $('.qvd', parse(html));
      if (!view) throw new Error(text.error);
      $('[data-quick]', box).replaceChildren(view);
      setUpProduct(view);
      const drawer = $('#cart-drawer');
      if (drawer && drawer.open) drawer.close();
      open(box);
    } catch (err) { location.href = b.dataset.quickView; }
    b.removeAttribute('aria-busy');
  });

  /* ---------- Wishlist and compare ---------- */
  const fragments = {};
  const fragment = (handle, variant) => (fragments[handle + (variant || '')] = fragments[handle + (variant || '')] || fetch(`${data.root.replace(/\/$/, '')}/products/${handle}?section_id=product-fragment${variant ? '&variant=' + variant : ''}`).then((r) => (r.ok ? r.text() : '')).then(parse));
  const piece = async (handle, kind, variant) => { const el = $(`[data-fragment="${kind}"]`, await fragment(handle, variant)); return el ? el.firstElementChild.cloneNode(true) : null; };

  function paintLists() {
    const wish = store.get('wish'), comp = store.get('compare');
    $$('[data-wish]').forEach((b) => { const on = wish.includes(b.dataset.wish); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $$('[data-compare]').forEach((b) => { const on = comp.some((c) => c.h === b.dataset.compare); b.classList.toggle('on', on && !b.closest('.cmpc')); b.setAttribute('aria-pressed', on); });
    $$('[data-count="wish"]').forEach((n) => { n.textContent = wish.length || ''; });
    $$('[data-count="compare"]').forEach((n) => { n.textContent = comp.length; });
    const list = $('[data-compare-list]');
    if (list) {
      list.innerHTML = comp.map((c, n) => `<li><span class="pic g${(n % 4) + 1}">${c.i ? `<img src="${esc(c.i)}" alt="">` : ''}</span><a href="${esc(c.u)}">${esc(c.t)}</a><button type="button" class="ib" data-compare="${esc(c.h)}" aria-label="${esc(text.remove)} ${esc(c.t)}">${icon('close')}</button></li>`).join('');
      $('[data-compare-none]').hidden = comp.length > 0;
      $$('#compare .df').forEach((d) => { d.hidden = !comp.length; });
    }
  }
  async function drawWishlist() {
    const list = $('[data-wish-list]');
    if (!list) return;
    const handles = store.get('wish'), cards = (await Promise.all(handles.map((h) => piece(h, 'card')))).filter(Boolean);
    cards.forEach((c, n) => { const p = $('.pic', c); p.classList.replace('g1', 'g' + ((n % 4) + 1)); });
    list.replaceChildren(...cards);
    $('[data-wish-none]').hidden = cards.length > 0;
    const bar = $('[data-wish-bar]'), n = $('[data-wish-n]');
    bar.hidden = !cards.length;
    n.textContent = cards.length === 1 ? n.dataset.one : fill(n.dataset.many, { n: cards.length });
    paintLists(); paintSteppers();
  }
  async function drawCompare() {
    const table = $('[data-compare-table]');
    if (!table) return;
    const cols = (await Promise.all(store.get('compare').map((c) => piece(c.h, 'compare')))).filter(Boolean);
    cols.forEach((c, n) => $('.pic', c).classList.replace('g1', 'g' + ((n % 4) + 1)));
    table.replaceChildren(...cols);
    $('[data-compare-empty]').hidden = cols.length > 0;
    $('[data-compare-bar]').hidden = !cols.length;
    paintLists();
  }
  async function drawRecent() {
    for (const box of $$('[data-recent]')) {
      const handles = store.get('seen').filter((h) => h !== box.dataset.recent).slice(0, Number(box.dataset.limit));
      const cards = (await Promise.all(handles.map((h) => piece(h, 'card')))).filter(Boolean);
      if (!cards.length) continue;
      cards.forEach((c, n) => $('.pic', c).classList.replace('g1', 'g' + ((n % 4) + 1)));
      $('[data-recent-list]', box).replaceChildren(...cards);
      $('[data-recent-box]', box).hidden = false;
      paintLists(); paintSteppers();
    }
  }
  document.addEventListener('click', (e) => {
    const w = e.target.closest('[data-wish]'), c = e.target.closest('[data-compare]');
    if (w) { store.set('wish', core.toggle(store.get('wish'), w.dataset.wish)); paintLists(); drawWishlist(); }
    if (c) {
      const list = store.get('compare'), had = list.some((x) => x.h === c.dataset.compare);
      if (!had && list.length >= 4) { toast(text.compareFull); return; }
      store.set('compare', had ? list.filter((x) => x.h !== c.dataset.compare) : list.concat({ h: c.dataset.compare, t: c.dataset.title, i: c.dataset.img, u: c.dataset.url }));
      paintLists(); drawCompare();
    }
    if (e.target.closest('[data-compare-clear]')) { store.set('compare', []); paintLists(); drawCompare(); }
    if (e.target.closest('[data-wish-clear]')) { store.set('wish', []); paintLists(); drawWishlist(); }
  });

  /* ---------- Product lists: filters, sorting, pages, view ---------- */
  const listing = $('[data-listing]');
  let listTurn = 0;

  /* Variant filters for stores without the Search & Discovery app. Shopify ignores these, so the script reads a
     short index of the collection and filters it here. The addresses match Shopify's, so links keep working later. */
  const OPTION = 'filter.v.option.', TYPE = 'filter.p.product_type';
  const indexes = {};
  function readIndex(url) {
    const u = new URL(url, location.href);
    [...u.searchParams.keys()].forEach((k) => { if (k === 'page' || k === TYPE || k.startsWith(OPTION) || k.startsWith('filter.v.availability') || k.startsWith('filter.v.price')) u.searchParams.delete(k); });
    u.searchParams.set('section_id', 'collection-index');
    const get = async (n) => { u.searchParams.set('page', n); const el = $('[data-index-json]', parse(await (await fetch(u)).text())); return JSON.parse(el.textContent); };
    const key = u.toString();
    return (indexes[key] = indexes[key] || (async () => {
      const one = await get(1), more = [];
      for (let n = 2; n <= one.pages; n++) more.push(get(n));
      return one.items.concat(...(await Promise.all(more)).map((x) => x.items));
    })().catch((e) => { delete indexes[key]; throw e; }));
  }

  async function addVariantFilters(body, url) {
    const own = (body.dataset.own || '').split(' '), form = $('[data-filters] .det', body);
    if (!own[0] || !form) return;
    const here = new URL(url, location.href), q = here.searchParams, chosen = {};
    q.forEach((value, k) => {
      const key = k === TYPE && own.includes('type') ? 'type' : k.startsWith(OPTION) && own.includes('option') ? 'option:' + k.slice(OPTION.length).toLowerCase() : null;
      if (key) (chosen[key] = chosen[key] || []).push(value);
    });
    const cents = (k) => (q.get(k) ? Math.round(Number(q.get(k)) * 100) : null);
    const limits = { stock: q.getAll('filter.v.availability'), min: cents('filter.v.price.gte'), max: cents('filter.v.price.lte') };
    const items = await readIndex(here), leave = body.dataset.leaveOut.split(',').map((x) => 'option:' + x.trim());
    const groups = core.filterGroups(items, chosen, limits).filter((g) => own.includes(g.key === 'type' ? 'type' : 'option') && !leave.includes(g.key));
    const param = (key) => (key === 'type' ? TYPE : OPTION + key.slice(7));
    const paint = Object.assign({}, ...items.map((i) => i.s));
    const isSwatch = (g) => g.key !== 'type' && items.some((i) => i.o.some((o) => 'option:' + o.toLowerCase() === g.key) && g.values.every((v) => v.value in paint));
    const row = (g, v, label, dot) => `<label class="ckr${!v.count && !v.on ? ' off' : ''}"><input type="checkbox" name="${esc(param(g.key))}" value="${esc(v.value)}"${v.on ? ' checked' : ''}${!v.count && !v.on ? ' disabled' : ''}>${dot ? `<i class="dot" style="--a: ${esc(paint[v.value] || '#ddd')}"></i>` : ''}<span>${esc(label)}</span><span class="n">${v.count}</span></label>`;
    const box = (id, name, rows, shown) => { const d = document.createElement('details'); d.dataset.group = id; d.dataset.added = ''; d.open = shown; d.innerHTML = `<summary>${esc(name)}</summary><div class="fl">${rows}</div>`; return d; };
    const plain = groups.filter((g) => !g.yesNo), yes = groups.filter((g) => g.yesNo);
    const first = [], last = [];
    plain.forEach((g) => {
      const swatch = isSwatch(g), main = swatch || g.key === 'option:size' || g.key === 'type', on = g.values.some((v) => v.on);
      (main ? first : last).push([swatch ? 0 : g.key === 'type' ? 2 : 1, box(param(g.key), g.key === 'type' ? text.productType : g.name, g.values.map((v) => row(g, v, v.value, swatch)).join(''), swatch || g.key === 'option:size' || on)]);
    });
    form.prepend(...first.sort((a, b) => a[0] - b[0]).map((x) => x[1]));
    form.append(...last.map((x) => x[1]));
    const extras = yes.map((g) => [g, g.values.find((v) => /^yes$/i.test(v.value))]).filter((x) => x[1]);
    if (extras.length) form.append(box('extras', text.extras, extras.map(([g, v]) => row(g, v, g.name)).join(''), extras.some((x) => x[1].on)));

    const picks = Object.entries(chosen).flatMap(([key, values]) => values.map((value) => ({ key, value })));
    if (!picks.length) return;
    $$('input[name="filter.v.availability"]', form).forEach((i) => { const n = core.filterItems(items, chosen, { ...limits, stock: [i.value] }).length; $('.n', i.closest('label')).textContent = n; i.disabled = !n && !i.checked; i.closest('label').classList.toggle('off', i.disabled); });

    /* Redraw the products, counts, chosen filters and page numbers. */
    const found = core.filterItems(items, chosen, limits), total = found.length, size = Number(body.dataset.perPage), pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(pages, Math.max(1, parseInt(q.get('page'), 10) || 1)), from = (page - 1) * size, show = found.slice(from, from + size);
    const link = (change) => { const u = new URL(here); u.searchParams.delete('section_id'); u.searchParams.delete('page'); change(u.searchParams); return u.pathname + u.search; };
    const without = (k, value) => link((p) => { const keep = p.getAll(k).filter((x) => x !== value); p.delete(k); keep.forEach((x) => p.append(k, x)); });
    const clear = link((p) => [...p.keys()].forEach((k) => { if (k.startsWith('filter.')) p.delete(k); }));
    const styles = total === 1 ? text.stylesOne : fill(text.stylesMany, { n: total });
    $('.tbar .cnt', body).textContent = styles;
    $('.sf .btn', body).textContent = total === 1 ? text.showOne : fill(text.showMany, { n: total });
    if (!$('.sf .lk', body)) $('.sf', body).insertAdjacentHTML('beforeend', `<a class="lk" href="${esc(clear)}" data-list-link>${esc(text.clearAll)}</a>`);
    const main = $('.main1', body);
    $$('[data-tiles], .pgs, .vw, .none', main).forEach((x) => x.remove());
    let acts = $('.acts', main);
    if (!acts) { $('.tbar', main).insertAdjacentHTML('afterend', `<div class="acts"><a class="lk" href="${esc(clear)}" data-list-link>${esc(text.clearAll)}</a></div>`); acts = $('.acts', main); }
    const mine = link(() => {}).split('?')[1] || '';
    $$('.act', acts).forEach((a) => { const u = new URL(a.getAttribute('href'), location.href); new URLSearchParams(mine).forEach((v, k) => { if ((k === TYPE || k.startsWith(OPTION)) && !u.searchParams.getAll(k).includes(v)) u.searchParams.append(k, v); }); a.setAttribute('href', u.pathname + u.search); });
    const nameOf = ({ key, value }) => { const g = groups.find((x) => x.key === key); return g && g.yesNo ? g.name : value; };
    acts.insertAdjacentHTML('afterbegin', picks.map((x) => `<a class="act" href="${esc(without(param(x.key), x.value))}" data-list-link aria-label="${esc(fill(text.removeFilter, { name: nameOf(x) }))}">${esc(nameOf(x))} ${icon('close')}</a>`).join(''));
    const opener = $('[data-filters-open]', body);
    if (opener) opener.textContent = `${text.filters} (${$$('.act', acts).length})`;
    if (!total) { main.insertAdjacentHTML('beforeend', `<p class="none">${esc(text.noneFound)} <a class="lk" href="${esc(clear)}" data-list-link>${esc(text.clearFilters)}</a></p>`); return; }
    const cards = (await Promise.all(show.map((x) => piece(x.item.h, 'card', x.item.o.length ? x.variant.i : null).then((c) => c && [c, x])))).filter(Boolean);
    const tiles = document.createElement('div');
    tiles.className = 'tiles';
    tiles.dataset.tiles = '';
    tiles.append(...cards.map(([c, x], n) => {
      $('.pic', c).classList.replace('g1', 'g' + ((n % 4) + 1));
      if (x.item.o.length) { const add = (v) => v.split('?')[0] + '?variant=' + x.variant.i; $$('a[href]', c).forEach((a) => a.setAttribute('href', add(a.getAttribute('href')))); $$('[data-quick-view]', c).forEach((b) => { b.dataset.quickView = add(b.dataset.quickView); }); }
      return c;
    }));
    main.append(tiles);
    if (pages > 1) {
      const to = (n) => esc(link((p) => p.set('page', n)));
      main.insertAdjacentHTML('beforeend', `<nav class="pgs" aria-label="${esc(text.pages)}">${page > 1 ? `<a class="pgb" href="${to(page - 1)}" data-page-link aria-label="${esc(text.previous)}">${icon('left')}</a>` : ''}${Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) < 2).map((n) => (n === page ? `<span class="pgb on" aria-current="page">${n}</span>` : `<a class="pgb" href="${to(n)}" data-page-link>${n}</a>`)).join('')}${page < pages ? `<a class="pgb" href="${to(page + 1)}" data-page-link aria-label="${esc(text.next)}">${icon('right')}</a>` : ''}</nav>`);
    }
    main.insertAdjacentHTML('beforeend', `<p class="vw">${esc(fill(text.viewing, { from: from + 1, to: from + show.length, total }))}</p>`);
  }

  async function loadList(url, push) {
    const body = $('[data-list-body]', listing), turn = ++listTurn;
    const draw = body.classList.contains('draw'), side = $('.side', body), top = side ? side.scrollTop : 0;
    const folds = Object.fromEntries($$('details[data-group]', body).map((d) => [d.dataset.group, d.open]));
    const active = document.activeElement, focus = active && body.contains(active) && active.name ? [active.name, active.value, active.type] : null;
    body.classList.add('loading');
    const u = new URL(url, location.href);
    u.searchParams.set('section_id', listing.dataset.listing);
    if (body.dataset.own) readIndex(url).catch(() => {});
    try {
      const fresh = $('[data-list-body]', parse(await (await fetch(u)).text()));
      if (turn !== listTurn) return;
      if (!fresh) throw new Error('no list');
      await addVariantFilters(fresh, new URL(url, location.href)).catch(() => {});
      if (turn !== listTurn) return;
      fresh.classList.toggle('draw', draw);
      $$('details[data-group]', fresh).forEach((d) => { if (d.dataset.group in folds) d.open = folds[d.dataset.group]; });
      body.replaceWith(fresh);
      if (side) $('.side', fresh).scrollTop = top;
      if (focus) { const same = $$(`[name="${CSS.escape(focus[0])}"]`, fresh); (same.find((x) => focus[2] !== 'checkbox' || x.value === focus[1]) || { focus() {} }).focus({ preventScroll: true }); }
      if (push) history.pushState({ list: true }, '', url);
      paintView(); paintLists(); paintSteppers();
    } catch (e) { location.href = url; }
  }
  function paintView() {
    const body = $('[data-list-body]');
    if (!body) return;
    const was = store.get('side'), look = store.get('view'), list = (look.length ? look : listing && listing.dataset.start) === 'list', off = (was.length ? was : listing && listing.dataset.side) === 'off', hide = $('[data-filters-hide]', body);
    $$('[data-tiles]', body).forEach((t) => t.classList.toggle('lst', list));
    $$('[data-view]', body).forEach((b) => { const on = (b.dataset.view === 'list') === list; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    if (hide) { body.classList.toggle('off', off); hide.textContent = off ? hide.dataset.show : hide.dataset.hide; hide.setAttribute('aria-expanded', !off); }
  }
  if (listing) {
    const submit = () => {
      const form = $('[data-filters]', listing), q = new URLSearchParams(form ? new FormData(form) : location.search), sort = $('[data-sort]', listing);
      if (sort) q.set('sort_by', sort.value);
      q.delete('page');
      [...q.keys()].forEach((k) => { if (q.get(k) === '') q.delete(k); });
      loadList(`${location.pathname}?${q}`, true);
    };
    listing.addEventListener('change', (e) => { if (e.target.closest('[data-filters]') || e.target.matches('[data-sort]')) submit(); });
    listing.addEventListener('submit', (e) => { if (e.target.matches('[data-filters]')) { e.preventDefault(); submit(); } });
    listing.addEventListener('click', (e) => {
      const link = e.target.closest('[data-list-link], [data-page-link]'), view = e.target.closest('[data-view]'), body = $('[data-list-body]', listing);
      if (link) { e.preventDefault(); loadList(link.getAttribute('href'), true).then(() => { if (link.matches('[data-page-link]')) $('[data-list-body]', listing).scrollIntoView({ behavior: 'smooth' }); }); }
      if (view) { store.set('view', view.dataset.view); paintView(); }
      if (e.target.closest('[data-filters-hide]')) { store.set('side', body.classList.contains('off') ? 'on' : 'off'); paintView(); }
      const shut = (on) => { body.classList.toggle('draw', on); document.body.style.overflow = on ? 'hidden' : ''; $(on ? '[data-filters-close]' : '[data-filters-open]', body).focus(); };
      if (e.target.closest('[data-filters-open]')) shut(true);
      if (e.target.closest('[data-filters-close]')) shut(false);
    });
    listing.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.draw', listing)) $('[data-filters-close]', listing).click(); });
    window.addEventListener('popstate', () => loadList(location.href, false));
    paintView();
    const body = $('[data-list-body]', listing), chosen = body && body.dataset.own && /[?&]filter\.(v\.option|p\.product_type)/.test(location.search);
    if (chosen) body.classList.add('loading');
    if (body) addVariantFilters(body, location.href).catch(() => {}).then(() => { body.classList.remove('loading'); paintView(); paintLists(); paintSteppers(); });
  }

  /* ---------- All collections ---------- */
  const quilt = $('[data-quilt]');
  if (quilt) {
    const wrap = $('[data-patches]', quilt), patches = $$('[data-patch]', wrap), index = $('[data-index]', quilt), whole = $('[data-whole]', wrap), find = $('[data-find]', quilt), sort = $('[data-csort]', quilt), found = $('[data-found]', quilt);
    let group = 'all', view = 'quilt';
    const draw = () => {
      const q = find.value.trim().toLowerCase(), name = (p) => p.dataset.name;
      const on = patches.filter((p) => (group === 'all' || p.dataset.groups.split(' ').includes(group)) && (!q || `${name(p)} ${p.dataset.text}`.toLowerCase().includes(q)));
      const by = { az: (a, b) => name(a).localeCompare(name(b)), za: (a, b) => name(b).localeCompare(name(a)), most: (a, b) => b.dataset.n - a.dataset.n }[sort.value];
      const order = by ? on.slice().sort(by) : on;
      patches.forEach((p) => { p.hidden = !on.includes(p); });
      order.forEach((p) => wrap.append(p));
      whole.hidden = group !== 'all' || !!q;
      found.textContent = on.length === 1 ? found.dataset.one : fill(found.dataset.many, { n: on.length });
      $('[data-none]', quilt).hidden = on.length > 0;
      wrap.hidden = view !== 'quilt' || !on.length;
      index.hidden = view !== 'index' || !on.length;
      sort.closest('label').hidden = view === 'index';
      if (view === 'index') {
        const letters = {};
        on.slice().sort((a, b) => name(a).localeCompare(name(b))).forEach((p) => { const l = name(p)[0].toUpperCase(); (letters[l] = letters[l] || []).push(p); });
        index.innerHTML = Object.entries(letters).map(([l, ps]) => `<div class="abg"><h2>${esc(l)}</h2>${ps.map((p) => `<a href="${esc(p.getAttribute('href'))}">${$('.pic', p).outerHTML}<span><strong>${esc(name(p))}</strong><span>${esc(p.dataset.text)}</span></span><span class="n">${esc(p.dataset.n)}</span></a>`).join('')}</div>`).join('');
      }
    };
    quilt.addEventListener('input', draw);
    quilt.addEventListener('submit', (e) => e.preventDefault());
    quilt.addEventListener('click', (e) => {
      const g = e.target.closest('[data-group-pick]'), v = e.target.closest('[data-cview]'), press = (sel, on) => $$(sel, quilt).forEach((b) => { b.classList.toggle('on', b === on); b.setAttribute('aria-pressed', b === on); });
      if (g) { group = g.dataset.groupPick; press('[data-group-pick]', g); draw(); }
      if (v) { view = v.dataset.cview; press('[data-cview]', v); draw(); }
      if (e.target.closest('[data-find-reset]')) { find.value = ''; group = 'all'; press('[data-group-pick]', $('[data-group-pick="all"]', quilt)); draw(); }
    });
    draw();
  }

  /* ---------- Header ---------- */
  const menus = $$('[data-menu]');
  const shutMenus = (except) => menus.forEach((m) => { if (m !== except) { m.classList.remove('open'); const b = $('button', m); b.classList.remove('sel'); b.setAttribute('aria-expanded', 'false'); } });
  const openMenu = (m) => { shutMenus(m); const b = $('button', m); m.classList.add('open'); b.classList.add('sel'); b.setAttribute('aria-expanded', 'true'); };
  /* A mouse opens menus by pointing, and a click goes to that page. Touch and keyboard open them with a press. */
  const hovers = !!$('.nav[data-hover]');
  let menuTimer, pointer = '';
  document.addEventListener('pointerdown', (e) => { pointer = e.pointerType; }, true);
  if (hovers) menus.forEach((m) => {
    m.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(menuTimer); menuTimer = setTimeout(() => openMenu(m), $('[data-menu].open') ? 60 : 120); });
    m.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(menuTimer); menuTimer = setTimeout(() => shutMenus(), 220); });
  });
  const hdr = $('[data-header]');
  if (hdr) { const measure = () => document.documentElement.style.setProperty('--hh', hdr.classList.contains('stay') ? hdr.offsetHeight + 'px' : '0px'); measure(); new ResizeObserver(measure).observe(hdr); }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-menu] > button');
    if (b && hovers && e.detail && pointer === 'mouse') { clearTimeout(menuTimer); if (b.dataset.url) location.href = b.dataset.url; else openMenu(b.parentElement); return; }
    if (b) { const m = b.parentElement, on = !m.classList.contains('open'); shutMenus(); m.classList.toggle('open', on); b.classList.toggle('sel', on); b.setAttribute('aria-expanded', on); } else if (!e.target.closest('[data-menu]')) shutMenus();
  });
  document.addEventListener('keydown', (e) => {
    const m = e.key === 'Escape' && $('[data-menu].open');
    if (m) { shutMenus(); $('button', m).focus(); }
    const tab = e.target.closest('[role=tab]');
    if (tab && ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); const all = $$('[role=tab]', tab.parentElement), next = all[(all.indexOf(tab) + (['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : -1) + all.length) % all.length]; next.focus(); pickTab(next); }
  });
  function pickTab(tab) {
    const box = tab.closest('[data-tabs]');
    $$('[role=tab]', box).forEach((t) => { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; document.getElementById(t.getAttribute('aria-controls')).hidden = !on; });
    paintRails();
  }
  ['click', 'mouseover'].forEach((type) => document.addEventListener(type, (e) => { const t = e.target.closest('[role=tab]'); if (t && !(type === 'mouseover' && t.closest('[data-tabs="click"]'))) pickTab(t); }));

  /* Arrows of sliding products: hidden when everything fits, faded at either end. */
  const railOf = (box) => $$('.rail', box).find((r) => !r.closest('[hidden]'));
  function paintRails() {
    $$('[data-rails]').forEach((s) => {
      const r = railOf(s), box = $('[data-rail-arrows]', s), more = r.scrollWidth - r.clientWidth;
      box.classList.toggle('none', more < 4);
      $('[data-rail="-1"]', box).disabled = r.scrollLeft < 4;
      $('[data-rail="1"]', box).disabled = r.scrollLeft > more - 4;
    });
  }
  $$('[data-rails] .rail').forEach((r) => r.addEventListener('scroll', paintRails, { passive: true }));
  window.addEventListener('resize', paintRails);
  paintRails();
  document.addEventListener('shopify:block:select', (e) => { if (e.target.matches('[role=tab]')) pickTab(e.target); });

  $$('[data-rotate]').forEach((r) => {
    const items = [...r.children];
    if (items.length < 2) return;
    let i = 0;
    setInterval(() => { if (r.matches(':hover, :focus-within')) return; items[i].classList.remove('now'); i = (i + 1) % items.length; items[i].classList.add('now'); }, Number(r.dataset.rotate) * 1000);
  });

  /* ---------- Search as you type ---------- */
  $$('form[data-search]').forEach((form) => {
    const input = $('[name=q]', form), box = $('[data-search-results]', form);
    if (!box) return;
    let timer, turn = 0, mark = -1;
    const shut = () => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); mark = -1; };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim(), mine = ++turn;
      if (q.length < 2) { shut(); return; }
      timer = setTimeout(async () => {
        try {
          const html = await (await fetch(`${data.suggest}?q=${encodeURIComponent(q)}&resources[type]=product,collection,page,article&resources[limit]=5&section_id=predictive-search`)).text();
          if (mine !== turn) return;
          box.innerHTML = $('.shopify-section', parse(html)).innerHTML;
          box.hidden = !box.innerHTML.trim();
          input.setAttribute('aria-expanded', !box.hidden);
          mark = -1;
        } catch (e) { shut(); }
      }, 220);
    });
    form.addEventListener('keydown', (e) => {
      const options = $$('a', box);
      if (e.key === 'Escape') { shut(); input.focus(); }
      if (box.hidden || !options.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        mark = (mark + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        options.forEach((o, n) => o.setAttribute('aria-selected', n === mark));
        options[mark].scrollIntoView({ block: 'nearest' });
        if (options[mark].id) input.setAttribute('aria-activedescendant', options[mark].id);
      }
      if (e.key === 'Enter' && mark >= 0) { e.preventDefault(); location.href = options[mark].href; }
    });
    document.addEventListener('click', (e) => { if (!form.contains(e.target)) shut(); });
  });

  /* ---------- Small things ---------- */
  document.addEventListener('click', (e) => $$('[data-share][open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
  document.addEventListener('keydown', (e) => { const d = e.key === 'Escape' && $('[data-share][open]'); if (d) { d.open = false; $('summary', d).focus(); } });
  document.addEventListener('click', (e) => {
    const r = e.target.closest('[data-rail]');
    if (r) { const rail = railOf(r.closest('section')); rail.scrollBy({ left: Number(r.dataset.rail) * rail.clientWidth * 0.8 }); }
    const big = e.target.closest('[data-big]');
    if (big) { const on = document.documentElement.classList.toggle('big-text'); big.setAttribute('aria-pressed', on); store.set('big', on); }
  });
  if (store.get('big') === true) { document.documentElement.classList.add('big-text'); $('[data-big]')?.setAttribute('aria-pressed', 'true'); }

  const palette = $('[data-palette]');
  if (palette) {
    const swatches = $$('[data-scheme-pick]', palette), body = document.body;
    const use = (scheme, save) => {
      if (!swatches.some((s) => s.dataset.schemePick === scheme)) return;
      swatches.forEach((s) => { body.classList.remove(s.dataset.schemePick); const on = s.dataset.schemePick === scheme; s.classList.toggle('on', on); s.setAttribute('aria-pressed', on); if (on) $('[data-palette-name]', palette).textContent = s.title; });
      body.classList.add(scheme);
      if (save) store.set('scheme', scheme);
    };
    const flip = (on) => { $('.pks', palette).hidden = !on; palette.classList.toggle('shut', !on); $('[data-palette-flip]', palette).setAttribute('aria-expanded', on); };
    const saved = store.get('scheme');
    use(typeof saved === 'string' ? saved : body.dataset.scheme, false);
    flip(innerWidth > 760 && store.get('palette') !== 'shut');
    palette.addEventListener('click', (e) => {
      const s = e.target.closest('[data-scheme-pick]');
      if (s) use(s.dataset.schemePick, true);
      if (e.target.closest('[data-palette-flip]')) { const on = $('.pks', palette).hidden; flip(on); store.set('palette', on ? 'open' : 'shut'); }
    });
  }

  async function loadRelated() {
    for (const box of $$('[data-related]')) {
      if (box.children.length) continue;
      try { const fresh = $('[data-related]', parse(await (await fetch(box.dataset.related)).text())); if (fresh) { box.replaceChildren(...fresh.children); paintLists(); paintSteppers(); } } catch (e) { /* optional */ }
    }
  }

  function start(root = document) {
    $$('[data-product][data-section]', root).forEach((p) => { setUpProduct(p); setUpPage(p); });
  }
  start();
  paintCart(); paintLists(); drawWishlist(); drawCompare(); drawRecent(); loadRelated();
  document.addEventListener('shopify:section:load', (e) => { start(e.target); paintCart(); paintLists(); loadRelated(); drawRecent(); });
  document.addEventListener('shopify:section:select', (e) => { const d = $('#cart-drawer', e.target); if (d) open(d); });
  document.addEventListener('shopify:section:deselect', (e) => { const d = $('#cart-drawer', e.target); if (d && d.open) d.close(); });
})();
