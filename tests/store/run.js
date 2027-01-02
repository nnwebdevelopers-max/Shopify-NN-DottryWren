/* Checks the running local site: every page at four widths, then the shopping features.
   Start "shopify theme dev" first. Needs puppeteer-core and Chrome (set PUPPETEER and CHROME to change where they are). */
const os = require('os'), path = require('path'), fs = require('fs');
const puppeteer = require(process.env.PUPPETEER || 'G:/claude/dotty-wren-tools/node_modules/puppeteer-core');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.SITE || 'http://127.0.0.1:9292';
const SHOTS = process.env.SHOTS;
const only = process.argv[2] && process.argv[2].split(',');
const PAGES = {
  home: '/', category: '/collections/all', product: '/products/harbor-tote', cart: '/cart', collections: '/collections', search: '/search?q=mug&type=product',
  journal: '/blogs/journal', about: '/pages/our-story', contact: '/pages/contact-us', faq: '/pages/questions', personalizing: '/pages/personalizing',
  wishlist: '/pages/wishlist', compare: '/pages/compare', shipping: '/pages/shipping-returns', missing: '/no-such-page',
};
const WIDTHS = [360, 768, 1024, 1440];
const results = [];
const note = (name, ok, more = '') => results.push({ name, ok: !!ok, more });

async function browser(n) {
  const dir = path.join(process.env.PROFILES || os.tmpdir(), `dw-test-${process.pid}-${n}`);
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir: dir });
  return { b, end: async () => { await b.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

async function layout(names, n) {
  const { b, end } = await browser(n);
  const p = await b.newPage();
  let errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  for (const name of names) {
    errors = [];
    await p.setViewport({ width: WIDTHS[0], height: 800 });
    try { await p.goto(BASE + PAGES[name], { waitUntil: 'load', timeout: 40000 }); } catch (e) { note(`${name} loads`, false, e.message); continue; }
    await new Promise((r) => setTimeout(r, 900));
    for (const w of WIDTHS) {
      await p.setViewport({ width: w, height: 900 });
      await new Promise((r) => setTimeout(r, 200));
      const bad = await p.evaluate(async () => {
        document.querySelectorAll('img[loading=lazy]').forEach((i) => { i.loading = 'eager'; });
        await Promise.race([Promise.all([...document.images].map((i) => i.complete || new Promise((r) => { i.onload = i.onerror = r; }))), new Promise((r) => setTimeout(r, 4000))]);
        const out = [], W = document.documentElement.clientWidth;
        document.querySelectorAll('dialog:not([open])').forEach((d) => { if (d.getBoundingClientRect().height) out.push(`closed pop-up is showing: ${d.className}`); });
        if (document.documentElement.scrollWidth > W + 1) {
          const el = [...document.querySelectorAll('main *, header *, footer *')].filter((e) => e.getBoundingClientRect().right > W + 1 && !e.closest('.rail, .quilt, .stg, .cmpw, .cgr, .heads, .thx, dialog, .pills')).slice(0, 3).map((e) => e.nodeName + '.' + e.className);
          out.push(`wider than the screen: ${document.documentElement.scrollWidth} ${el}`);
        }
        const soc = document.querySelector('.top .soc'); if (soc && !soc.getBoundingClientRect().height) out.push('social icons are hidden');
        const text = document.body.innerText;
        const m = text.match(/Liquid (error|syntax)[^\n]*|translation missing[^\n]*/i);
        if (m) out.push(m[0]);
        document.querySelectorAll('main img').forEach((i) => { if (i.complete && !i.naturalWidth && i.currentSrc) out.push('broken picture ' + i.currentSrc.slice(0, 80)); });
        if (document.querySelectorAll('h1').length !== 1) out.push('h1 count ' + document.querySelectorAll('h1').length);
        const icons = [...document.querySelectorAll('.head .util, .head .logo, .head .mbtn')].filter((e) => e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; });
        if (Math.max(...icons) - Math.min(...icons) > 8) out.push('header icons are on two rows');
        return out;
      });
      note(`${name} at ${w}`, !bad.length, bad.join('; '));
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}-${w}.jpg`, type: 'jpeg', quality: 60, fullPage: true });
    }
    note(`${name} has no script errors`, !errors.length, errors.join('; '));
  }
  await end();
}

async function shopping(n, part) {
  const { b, end } = await browser(n);
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 900 });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = (fn, ...a) => p.waitForFunction(fn, { timeout: 8000 }, ...a).then(() => true, () => false);
  const go = (u) => p.goto(BASE + u, { waitUntil: 'load', timeout: 40000 });
  const click = (s) => p.evaluate((q) => { const e = document.querySelector(q); if (!e) throw new Error('not found: ' + q); e.click(); }, s);
  const count = () => p.evaluate(() => fetch('/cart.js').then((r) => r.json()).then((c) => c.items.reduce((t, i) => t + (i.handle === 'gift-wrap' ? 0 : i.quantity), 0)));
  const step = async (name, fn) => { const from = Date.now(); try { const r = await fn(); note(name, r !== false, r === false ? 'did not happen' : ''); } catch (e) { note(name, false, e.message.split('\n')[0]); } if (process.env.VERBOSE) console.log(results[results.length - 1].ok ? 'ok  ' : 'FAIL', ((Date.now() - from) / 1000).toFixed(1) + 's', name, results[results.length - 1].more); };

  if (part === 'cart') {
  await go('/products/harbor-tote');
  await step('typing a name shows it on the picture', async () => { await p.type('[data-name]', 'Maya'); return p.$eval('.sl.on [data-name-art] text', (t) => t.textContent === 'Maya'); });
  await step('sliding the gallery picks that color', async () => { const now = () => p.$eval('[data-option-now]', (x) => x.textContent); const a = await now(); await click('.ctl [data-pic="1"]'); await wait(200); return (await now()) !== a; });
  await step('view larger fills the screen, then hides again', async () => { await click('[data-zoom]'); await wait(400); const big = await p.evaluate(() => { const d = document.querySelector('[data-lightbox]'), r = d.getBoundingClientRect(), i = d.querySelector('.lbp').getBoundingClientRect(); return r.height >= innerHeight - 1 && i.width > Math.min(innerWidth, innerHeight) * 0.5; }); await p.keyboard.press('Escape'); await wait(300); return big && p.evaluate(() => document.querySelector('[data-lightbox]').getBoundingClientRect().height === 0); });
  await step('add to cart opens the side cart', async () => { await click('.mainbuy [data-add]'); return until(() => document.querySelector('#cart-drawer').open && document.querySelector('#cart-drawer [data-line]')); });
  await step('the name is saved with the item', () => p.$eval('#cart-drawer [data-line]', (l) => l.innerText.includes('Maya')));
  await step('side cart gives most of its height to the items', () => p.evaluate(() => { const d = document.querySelector('#cart-drawer'); return d.querySelector('.sc').clientHeight / d.clientHeight > 0.6; }));
  await step('an open side cart tool stays open when the cart is clicked', () => p.evaluate(() => { const d = document.querySelector('#cart-drawer'), t = d.querySelector('button[data-tool="discount"]'), box = d.querySelector('#tool-discount'); t.click(); const shown = !box.hidden; d.querySelector('.di').click(); const kept = !box.hidden && d.open; t.click(); return shown && kept && box.hidden; }));
  await step('selecting in the side cart can delete several items', async () => {
    const D = '#cart-drawer ';
    await p.evaluate(async () => { const h = await (await fetch('/products/note-card-set.js')).json(), t = await (await fetch('/products/stripe-tea-towel.js')).json(); await fetch('/cart/add.js', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ id: h.variants[0].id, quantity: 1 }, { id: t.variants[0].id, quantity: 1 }] }) }); });
    await go('/products/harbor-tote');
    const before = await count();
    await click('[data-cart-link]'); await click(D + '[data-picking]');
    await p.evaluate(() => [...document.querySelectorAll('#cart-drawer [data-select]')].slice(0, 2).forEach((x) => x.click()));
    const ready = await p.$eval(D + '[data-cart-do="delete"]', (b) => b.offsetHeight > 0 && !b.disabled);
    await click(D + '[data-cart-do="delete"]');
    await until(() => !document.querySelector('.busy') && document.querySelectorAll('#cart-drawer [data-line]').length === 1);
    const tidy = await p.evaluate(() => { const d = document.querySelector('#cart-drawer'); return d.open && !d.classList.contains('picking'); });
    return ready && tidy && (await count()) === before - 2;
  });
  await go('/cart');
  const P = '[data-cart-page] ';
  await step('select all and raise quantity', async () => { const a = await count(); await click(P + '[data-select-all]'); await click(P + '[data-cart-do="more"]'); await wait(300); await until(() => !document.querySelector('.busy')); return (await count()) > a; });
  await step('gift wrap adds its price', async () => { await click(P + '[data-cart-do="wrap"]'); return until(() => !document.querySelector('.busy') && document.querySelector('[data-cart-page] .wr')); });
  await step('unwrap removes its price', async () => { await click(P + '[data-wrap-all]'); return until(() => !document.querySelector('.busy') && !document.querySelector('[data-cart-page] .wr')); });
  await step('save for later and move back', async () => { const a = await count(); await click(P + '[data-line-do="save"]'); if (!(await until(() => !document.querySelector('.busy') && document.querySelector('[data-cart-page] [data-saved-back]')))) return false; const less = (await count()) < a; await click(P + '[data-saved-back]'); await until(() => !document.querySelector('.busy') && !document.querySelector('[data-cart-page] [data-saved-back]') && document.querySelector('[data-cart-page] [data-line]')); return less && (await count()) === a; });
  await step('delete all, then undo', async () => { const a = await count(); await click(P + '[data-cart-do="clear"]'); await until(() => !document.querySelector('.busy') && document.querySelector('[data-cart-page] .cart-empty')); const none = (await count()) === 0; await click('.toast .un'); await wait(300); await until(() => !document.querySelector('.busy') && document.querySelector('[data-cart-page] [data-line]')); return none && (await count()) === a; });
  } else {
  await go('/collections/all');
  await step('quick view adds a product with options', async () => { await click('[data-quick-view]'); if (!(await until(() => document.querySelector('#quick-view').open && document.querySelector('#quick-view form')))) return false; const before = await count(); await click('#quick-view [data-add]'); await until(() => document.querySelector('#cart-drawer').open); return (await count()) > before; });
  await step('category list view', async () => { await p.evaluate(() => document.querySelector('#cart-drawer').close()); await click('[data-view="list"]'); const ok = await p.$eval('[data-tiles]', (t) => t.classList.contains('lst')); await click('[data-view="grid"]'); return ok; });
  await step('sorting changes the order', async () => { await p.select('[data-sort]', 'price-ascending'); return until(() => location.search.includes('price-ascending') && !document.querySelector('.loading')); });
  await step('a filter narrows the list', async () => { const a = await p.$eval('.tbar .cnt', (x) => x.textContent); await click('[data-filters] input[type=checkbox]:not(:disabled)'); return until((t) => !document.querySelector('.loading') && document.querySelector('.acts') && document.querySelector('.tbar .cnt').textContent !== t, a); });
  await step('color and size filters are offered', async () => { await go('/collections/all'); return until(() => document.querySelector('input[name="filter.v.option.color"]') && document.querySelector('input[name="filter.v.option.size"]')); });
  await step('choosing a color shows only products in that color', async () => {
    await click('input[name="filter.v.option.color"][value="Coral"]');
    if (!(await until(() => location.search.includes('color=Coral') && !document.querySelector('.loading') && document.querySelector('.act')))) return false;
    return p.evaluate(async () => { const hs = [...document.querySelectorAll('.tiles [data-card]')].map((c) => c.dataset.card), all = await Promise.all(hs.map((h) => fetch('/products/' + h + '.js').then((r) => r.json()))); const n = document.querySelector('input[value="Coral"]').closest('label').querySelector('.n').textContent; return hs.length > 0 && all.every((x) => x.variants.some((v) => v.options.includes('Coral'))) && document.querySelector('.tbar .cnt').textContent.startsWith(n); });
  });
  await step('filtered products show and open the chosen color', () => p.evaluate(async () => { const c = document.querySelector('.tiles [data-card]'), id = new URL(c.querySelector('a[href]').href).searchParams.get('variant'); const x = await (await fetch('/products/' + c.dataset.card + '.js')).json(); return x.variants.find((v) => String(v.id) === id).options.includes('Coral'); }));
  await step('color and size work together, and a shared link keeps them', async () => { await click('input[name="filter.v.option.size"][value="Large"]'); await until(() => location.search.includes('size=Large') && !document.querySelector('.loading')); const a = await p.$eval('.tbar .cnt', (x) => x.textContent); await p.reload({ waitUntil: 'load' }); await until(() => document.querySelectorAll('.act').length === 2); return (await p.$eval('.tbar .cnt', (x) => x.textContent)) === a; });
  await step('clear all brings every product back', async () => { await click('.acts .lk'); return until(() => !document.querySelector('.loading') && !document.querySelector('.act') && !location.search.includes('color') && document.querySelectorAll('.tiles [data-card]').length === 12); });
  await step('compare panel stays closed until opened, then lists products', async () => { const shut = await p.evaluate(() => !document.querySelector('#compare').open); await p.evaluate(() => [...document.querySelectorAll('.tiles [data-compare]')].slice(0, 2).forEach((x) => x.click())); return shut && (await p.$$eval('[data-compare-list] li', (l) => l.length)) === 2; });
  await step('wishlist saves a product', async () => { await click('.tiles [data-wish]'); await go('/pages/wishlist'); return until(() => document.querySelectorAll('[data-wish-list] > *').length === 1); });
  await step('compare page shows both', async () => { await go('/pages/compare'); return until(() => document.querySelectorAll('.cmpc').length === 2); });
  await go('/cart');
  const openAt = () => p.evaluate(() => [...document.querySelectorAll('[data-menu]')].findIndex((m) => m.classList.contains('open')));
  await step('header stays in view and menus open on hover', async () => {
    await go('/'); await p.setViewport({ width: 1280, height: 860 }); await p.evaluate(() => scrollTo(0, 700)); await wait(400);
    if (await p.$eval('[data-header]', (h) => Math.round(h.getBoundingClientRect().top)) !== 0) return false;
    const tops = await p.$$('[data-menu] > button'); await tops[1].hover(); await wait(400); const one = await openAt(); await tops[0].hover(); await wait(400); const two = await openAt();
    await p.mouse.move(640, 820); await wait(500); return one === 1 && two === 0 && (await openAt()) === -1;
  });
  await step('search box has no outline when clicked', async () => { await p.click('.search input[type=search]'); return p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle === 'none'); });
  await step('home product tabs switch and slide', async () => {
    await p.evaluate(() => document.querySelectorAll('.ptl [role=tab]')[1].click()); const s = () => p.evaluate(() => { const panes = [...document.querySelectorAll('.ptabs [role=tabpanel]')], at = panes.findIndex((x) => !x.hidden), r = panes[at].querySelector('.rail'); return { at, n: r.children.length, left: r.scrollLeft }; });
    const a = await s(); await click('.pta [data-rail="1"]'); await wait(900); const b = await s(); return a.at === 1 && a.n === 10 && a.left === 0 && b.left > 100;
  });
  await step('a product with few pictures has small thumbnails', async () => { await go('/products/ribbon-ornament'); return p.$$eval('.qp', (l) => l.every((x) => x.getBoundingClientRect().width <= 113)); });
  for (const [h, w] of [['ribbon-ornament', 1900], ['harbor-tote', 1440], ['weekend-duffel', 1280], ['team-tee', 800], ['harbor-tote', 375]]) await step(`nothing overlaps while scrolling ${h} at ${w}`, async () => {
    await p.setViewport({ width: w, height: 900 }); await go('/products/' + h); await wait(500);
    const bad = await p.evaluate(async () => { const box = (s) => document.querySelector(s).getBoundingClientRect(); for (let y = 0; y < 2400; y += 120) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const d = box('.p1d').top; if (box('.p1gw').bottom > d + 1 || box('.p1i > form').bottom > d + 1 && box('.p1i > form').top < d) return y; } return -1; });
    await p.setViewport({ width: 1280, height: 860 }); if (bad >= 0) throw new Error('overlap when scrolled ' + bad); return true;
  });
  await step('product details tabs always show one filled panel', async () => { await go('/products/ribbon-ornament'); return p.evaluate(() => { const box = document.querySelector('.p1d'); return [...box.querySelectorAll('[role=tab]')].length === 4 && [...box.querySelectorAll('[role=tab]')].every((x) => { x.click(); const on = [...box.querySelectorAll('[role=tabpanel]')].filter((q) => !q.hidden); return on.length === 1 && on[0].id === x.getAttribute('aria-controls') && on[0].innerText.trim().length > 10; }); }); });
  await step('share box opens, copies, links out and closes', async () => {
    await go('/products/ribbon-ornament'); await p.evaluate(() => document.querySelector('[data-share]').scrollIntoView({ block: 'center', behavior: 'instant' })); await p.click('[data-share] summary'); await wait(200);
    const a = await p.evaluate(() => { const d = document.querySelector('[data-share]'), r = d.querySelector('.shx').getBoundingClientRect(), l = [...d.querySelectorAll('.shs a')], at = document.elementFromPoint(r.left + r.width / 2, r.bottom - 30); return d.open && d.contains(at) && r.right <= innerWidth && l.length === 3 && l.every((x) => decodeURIComponent(x.href).includes('/products/ribbon-ornament')) && d.querySelector('input').value.endsWith('/products/ribbon-ornament'); });
    await p.click('[data-share] [data-copy]'); await wait(200); const b = await p.$eval('[data-share] [data-copy]', (x) => x.classList.contains('ok')); await p.keyboard.press('Escape'); return a && b && p.$eval('[data-share]', (d) => !d.open);
  });
  await step('no input box shows an outline on any page', async () => {
    const bad = []; let seen = 0;
    for (const u of ['/', '/products/weekend-duffel', '/collections/all', '/collections', '/search?q=tote', '/cart', '/pages/contact-us', '/pages/wishlist', '/blogs/journal']) {
      await go(u); const r = await p.evaluate(() => { const out = []; let n = 0; for (const x of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea')) { x.focus(); if (document.activeElement !== x) continue; n++; if (getComputedStyle(x).outlineStyle !== 'none') out.push(x.name || x.className); } return { n, out }; });
      seen += r.n; r.out.forEach((x) => bad.push(u + ' ' + x));
    }
    if (bad.length || seen < 15) throw new Error(seen + ' boxes, outlined: ' + bad.join(', ')); return true;
  });
  await step('search suggests products', async () => { await p.type('header [name=q]', 'mug'); return until(() => document.querySelector('header [data-search-results] a .pic')); });
  await step('find a collection', async () => { await go('/collections'); await p.type('[data-find]', 'cap'); return p.evaluate(() => { const n = [...document.querySelectorAll('[data-patch]')].filter((x) => !x.hidden).length; return n > 0 && n < 6; }); });
  await step('color scheme changes and is kept', async () => { await click('[data-scheme-pick="s-scheme-3"]'); await go('/'); return p.evaluate(() => document.body.classList.contains('s-scheme-3')); });
  }
  await p.evaluate(() => fetch('/cart/clear.js', { method: 'POST' }));
  await end();
}

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const names = Object.keys(PAGES).filter((x) => !only || only.includes(x));
  const jobs = [0, 1, 2].map((i) => layout(names.filter((_, k) => k % 3 === i), i));
  if (!only || only.includes('shopping')) jobs.push(shopping(3, 'cart'), shopping(4, 'lists'));
  await Promise.all(jobs.map((j) => j.catch((e) => note('run', false, e.message))));
  const bad = results.filter((r) => !r.ok);
  bad.forEach((r) => console.log('FAIL', r.name, '-', r.more));
  console.log(`${results.length - bad.length} passed, ${bad.length} failed`);
  process.exitCode = bad.length ? 1 : 0;
})();
