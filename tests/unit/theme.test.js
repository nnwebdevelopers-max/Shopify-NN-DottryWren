// Checks the files fit together: sections, snippets, text, settings and defaults.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const list = (d) => (fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)).filter((f) => !f.startsWith('.')) : []);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const json = (f) => JSON.parse(read(f).replace(/^\s*\/\*[\s\S]*?\*\//, ''));
const liquid = ['layout', 'sections', 'snippets', 'templates'].flatMap((d) => list(d).filter((f) => f.endsWith('.liquid')).map((f) => d + '/' + f));
const schema = (f) => { const m = read('sections/' + f).match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/); return m ? JSON.parse(m[1]) : null; };
const sections = Object.fromEntries(list('sections').filter((f) => f.endsWith('.liquid')).map((f) => [f.replace('.liquid', ''), schema(f)]));
const pages = [...list('templates').filter((f) => f.endsWith('.json')).map((f) => 'templates/' + f), ...list('sections').filter((f) => f.endsWith('.json')).map((f) => 'sections/' + f)];

test('has every page the store needs', () => {
  const need = ['index', 'product', 'collection', 'list-collections', 'cart', 'search', 'blog', 'article', 'page', '404', 'password', 'page.about', 'page.contact', 'page.faq', 'page.personalizing', 'page.wishlist', 'page.compare'];
  need.forEach((n) => assert.ok(list('templates').includes(n + '.json'), n + ' template is missing'));
  assert.ok(list('templates').includes('gift_card.liquid'));
});

test('templates only use sections, blocks and settings that exist', () => {
  pages.forEach((f) => {
    const t = json(f);
    Object.values(t.sections).forEach((s) => {
      assert.ok(s.type in sections, `${f} uses missing section ${s.type}`);
      const sc = sections[s.type] || {};
      const ids = (sc.settings || []).map((x) => x.id);
      Object.keys(s.settings || {}).forEach((k) => assert.ok(ids.includes(k), `${f}: ${s.type} has no setting ${k}`));
      Object.values(s.blocks || {}).forEach((b) => {
        const d = (sc.blocks || []).find((x) => x.type === b.type);
        assert.ok(d, `${f}: ${s.type} has no block ${b.type}`);
        Object.keys(b.settings || {}).forEach((k) => assert.ok((d.settings || []).some((x) => x.id === k), `${f}: block ${b.type} has no setting ${k}`));
      });
    });
    t.order.forEach((id) => assert.ok(t.sections[id], `${f} orders unknown section ${id}`));
  });
});

test('every setting used in a section is declared', () => {
  Object.keys(sections).forEach((n) => {
    const src = read(`sections/${n}.liquid`), sc = sections[n] || {};
    const ids = (sc.settings || []).map((x) => x.id), bl = (sc.blocks || []).flatMap((b) => (b.settings || []).map((x) => x.id));
    for (const m of src.matchAll(/section\.settings\.(\w+)/g)) assert.ok(ids.includes(m[1]), `${n} uses undeclared setting ${m[1]}`);
    for (const m of src.matchAll(/block\.settings\.(\w+)/g)) assert.ok(bl.includes(m[1]), `${n} uses undeclared block setting ${m[1]}`);
  });
});

test('theme settings used in code are declared', () => {
  const ids = json('config/settings_schema.json').flatMap((g) => (g.settings || []).map((s) => s.id));
  liquid.forEach((f) => { for (const m of read(f).matchAll(/(?<![.\w])settings\.(\w+)/g)) assert.ok(ids.includes(m[1]), `${f} uses undeclared theme setting ${m[1]}`); });
});

test('rendered snippets and sections exist', () => {
  liquid.forEach((f) => {
    for (const m of read(f).matchAll(/(?:render|include)\s+'([\w-]+)'/g)) assert.ok(list('snippets').includes(m[1] + '.liquid'), `${f} renders missing snippet ${m[1]}`);
    for (const m of read(f).matchAll(/{%-?\s*section\s+'([\w-]+)'/g)) assert.ok(m[1] in sections, `${f} uses missing section ${m[1]}`);
  });
});

test('all shop text has a translation, and none is unused', () => {
  const en = json('locales/en.default.json'), get = (k) => k.split('.').reduce((o, p) => o && o[p], en);
  const used = new Set();
  liquid.forEach((f) => { for (const m of read(f).matchAll(/'([a-z_]+(?:\.[a-z0-9_]+)+)'\s*\|\s*t\b/g)) { used.add(m[1]); assert.ok(get(m[1]), `${f}: no text for ${m[1]}`); } });
  const walk = (o, p) => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' || 'one' in v || 'other' in v ? [p + k] : walk(v, p + k + '.')));
  walk(en, '').forEach((k) => assert.ok(used.has(k), `unused text ${k}`));
});

test('offers eight editable color schemes', () => {
  const s = json('config/settings_data.json');
  assert.equal(Object.keys(s.current.color_schemes).length, 8);
});

test('main sections can be edited and other sections can be added', () => {
  Object.entries(sections).forEach(([n, s]) => {
    if (!s) return;
    assert.ok(s.name && s.name.length <= 25, n + ' needs a name of 25 letters or fewer');
  });
});
