// Changes admin settings on a local `shopify theme dev` site, measures the page, then puts every file back.
// SITE=http://127.0.0.1:9292 node tests/store/settings.js
const fs = require('fs'), path = require('path'), os = require('os');
const puppeteer = require(process.env.PUPPETEER || 'G:/claude/dotty-wren-tools/node_modules/puppeteer-core');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.SITE || 'http://127.0.0.1:9292', SHOTS = process.env.SHOTS;
const ROOT = path.join(__dirname, '..', '..');
const at = (f) => path.join(ROOT, f), read = (f) => fs.readFileSync(at(f), 'utf8');
const json = (s) => JSON.parse(s.replace(/^\s*\/\*[\s\S]*?\*\//, ''));
const kept = ['sections/header-group.json', 'sections/footer-group.json', 'config/settings_data.json'].map((f) => [f, read(f)]);
const made = [];
const restore = () => { kept.forEach(([f, s]) => { if (read(f) !== s) fs.writeFileSync(at(f), s); }); made.splice(0).forEach((f) => fs.rmSync(at(f), { force: true })); };
['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => { restore(); process.exit(1); }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const schema = (type) => JSON.parse(read(`sections/${type}.liquid`).match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema/)[1]);
const PAGES = { index: '/', product: '/products/weekend-duffel', collection: '/collections/all', 'list-collections': '/collections', search: '/search?q=tote', cart: '/cart', blog: '/blogs/journal', 'page.faq': '/pages/questions', 'page.about': '/pages/our-story', 'page.contact': '/pages/contact-us', 'page.wishlist': '/pages/wishlist', page: '/pages/shipping-returns' };
const results = [];
const note = (name, ok, more = '') => { results.push(ok); if (!ok) console.log('FAIL', name, more); };
// Every section gets these, where it has the setting.
const WANT = { width: '900', align: 'center', columns: 3, banner: 'cream', show_crumbs: false, show_sort: false, show_view: false, filter_side: 'right', gallery_side: 'right', show_thumbs: false, show_zoom: false, show_rope: false, show_banner_pictures: false, show_search: false, text_align: 'center', box_place: 'right' };
const GLOBALS = {
  header: [{ menu_align: 'left', width: '1200' }, { menu_align: 'right', logo_place: 'center', show_labels: false }, { menu_align: 'spread', menu_caps: true, show_search: false }],
  theme: [{ page_width: 'boxed', page_max: 1300, heading_align: 'center' }, { button_shape: 'square', section_space: 'small', card_align: 'center' }, { cart_select: false, cart_save: false, show_dots: false, show_card_button: false }],
  footer: [{ align: 'center' }, { align: 'right', bar_color: 'deep' }, { show_copyright: false }],
};
(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir: path.join(process.env.PROFILES || os.tmpdir(), 'dw-settings') });
  try {
    for (const t of Object.keys(PAGES)) {
      const j = json(read(`templates/${t}.json`)), f = `templates/${t.split('.')[0]}.dwtest${t.includes('.') ? '-' + t.split('.')[1] : ''}.json`;
      for (const s of Object.values(j.sections)) { const has = new Set((schema(s.type).settings || []).map((x) => x.id)); s.settings = s.settings || {}; for (const k in WANT) if (has.has(k)) s.settings[k] = WANT[k]; }
      made.push(f); fs.writeFileSync(at(f), JSON.stringify(j, null, 2));
    }
    await wait(7000);
    const visit = async (t, w) => { const p = await browser.newPage(); await p.setViewport({ width: w, height: 1000 }); const u = PAGES[t], v = 'dwtest' + (t.includes('.') ? '-' + t.split('.')[1] : ''); await p.goto(BASE + u + (u.includes('?') ? '&' : '?') + 'view=' + v, { waitUntil: 'load' }); await wait(700); return p; };
    const one = async (t) => {
      const p = await visit(t, 1600);
      const r = await p.evaluate(() => {
        const seen = (e) => e && e.getClientRects().length > 0, main = document.querySelector('main'), bad = [];
        for (const e of main.querySelectorAll('.pad')) { const s = getComputedStyle(e), b = e.getBoundingClientRect(); if (!seen(e)) continue; const left = b.left + parseFloat(s.paddingLeft); if (Math.abs(left - 350) > 12) bad.push(e.className + ' starts at ' + Math.round(left)); }
        for (const h of main.querySelectorAll('.tb h1,.hd h2,.pth h2,.ctop h1')) if (seen(h) && getComputedStyle(h).textAlign !== 'center') bad.push(h.textContent.trim().slice(0, 20) + ' not centered');
        for (const q of ['.crumb', '.tbar .sort', '.vbs', '.heads', '.p1 .quilt', '.zoomb', '.rope', '.cfind']) if (seen(main.querySelector(q))) bad.push(q + ' still shown');
        const side = main.querySelector('.side'), list = main.querySelector('.main1'), g = main.querySelector('.p1g'), i = main.querySelector('.p1i');
        if (seen(side) && side.getBoundingClientRect().left < list.getBoundingClientRect().left) bad.push('filters not on the right');
        if (g && g.getBoundingClientRect().left < i.getBoundingClientRect().left) bad.push('pictures not on the right');
        if (document.documentElement.scrollWidth > innerWidth) bad.push('wider than the screen: ' + document.documentElement.scrollWidth);
        return { bad, ok: !!main.querySelector('.pad') };
      });
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `set-${t}.jpg`), type: 'jpeg', quality: 60, fullPage: true });
      await p.setViewport({ width: 360, height: 800 }); await wait(400);
      const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 360) r.bad.push('phone page is ' + w + ' wide');
      note('sections on ' + t, r.ok && !r.bad.length, r.bad.join('; ')); await p.close();
    };
    const names = Object.keys(PAGES); await Promise.all([0, 1, 2, 3].map(async (k) => { for (let n = k; n < names.length; n += 4) await one(names[n]).catch((e) => note(names[n], false, e.message)); }));
    for (let n = 0; n < 3; n++) {
      const [h, f, d] = kept.map(([, s]) => json(s));
      for (const s of Object.values(h.sections)) if (s.type === 'header') Object.assign(s.settings, GLOBALS.header[n]);
      for (const s of Object.values(f.sections)) if (s.type === 'footer') Object.assign(s.settings, GLOBALS.footer[n]);
      Object.assign(d.current, GLOBALS.theme[n]);
      [h, f, d].forEach((x, i) => fs.writeFileSync(at(kept[i][0]), JSON.stringify(x, null, 2)));
      await wait(6000);
      const p = await browser.newPage(); await p.setViewport({ width: 1600, height: 1000 }); await p.goto(BASE + '/collections/all', { waitUntil: 'load' }); await wait(600);
      const m = await p.evaluate(() => {
        const box = (q) => { const e = document.querySelector(q); return e && e.getClientRects().length ? e.getBoundingClientRect() : null; }, items = [...document.querySelectorAll('.nav > div')].map((e) => e.getBoundingClientRect());
        return { first: items[0].left + 16, last: items[items.length - 1].right - 16, logo: box('.logo').left + box('.logo').width / 2, search: !!box('.head .search'), words: !!box('.ul'), caps: getComputedStyle(document.querySelector('.nav button')).textTransform, h1: getComputedStyle(document.querySelector('main h1')).textAlign, list: document.querySelector('[data-listing]').getBoundingClientRect().left + parseFloat(getComputedStyle(document.querySelector('[data-listing]')).paddingLeft), btn: getComputedStyle(document.querySelector('.tc .btn') || document.querySelector('.btn')).borderRadius, card: getComputedStyle(document.querySelector('.tc .ti')).textAlign, dots: !!box('.tc .dots'), buy: !!box('.tc .ta'), foot: getComputedStyle(document.querySelector('.foot > div')).textAlign, copy: /©/.test(document.querySelector('.ftb').innerText), wide: document.documentElement.scrollWidth };
      });
      const near = (a, b) => Math.abs(a - b) < 12;
      const t = [() => ({ 'menu left in a 1200 header': near(m.first, 200), 'page 1300 wide': near(m.list, 150), 'heading centered': m.h1 === 'center', 'footer centered': m.foot === 'center' }),
        () => ({ 'menu right': near(m.last, 1552), 'logo centered': near(m.logo, 800), 'words hidden': !m.words, 'square buttons': m.btn === '0px', 'cards centered': m.card === 'center', 'footer right': m.foot === 'right' }),
        () => ({ 'menu spread': near(m.first, 48) && near(m.last, 1552), 'search hidden': !m.search, 'capital letters': m.caps === 'uppercase', 'dots hidden': !m.dots, 'card button hidden': !m.buy, 'copyright hidden': !m.copy })][n]();
      for (const k in t) note(k, t[k], JSON.stringify(m)); note('no sideways scroll ' + n, m.wide <= 1600, m.wide);
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `set-global-${n}.jpg`), type: 'jpeg', quality: 60 });
      await p.close();
    }
  } finally { restore(); await browser.close(); }
  console.log(results.filter(Boolean).length + ' passed, ' + results.filter((x) => !x).length + ' failed'); process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { restore(); console.log(e.message); process.exit(1); });
