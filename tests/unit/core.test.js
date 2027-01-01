const test = require('node:test');
const assert = require('node:assert');
const core = require('../../assets/dw-core.js');

const variants = [
  { id: 1, options: ['Pink', 'Small'], available: true },
  { id: 2, options: ['Pink', 'Large'], available: false },
  { id: 3, options: ['Aqua', 'Small'], available: true },
];

test('finds the variant that matches every chosen option', () => {
  assert.equal(core.findVariant(variants, ['Aqua', 'Small']).id, 3);
  assert.equal(core.findVariant(variants, ['Aqua', 'Large']), null);
});

test('says whether a value can be bought with the other choices', () => {
  assert.equal(core.canBuy(variants, ['Pink', 'Small'], 1, 'Large'), false);
  assert.equal(core.canBuy(variants, ['Pink', 'Small'], 0, 'Aqua'), true);
  assert.equal(core.canBuy(variants, ['Pink', 'Large'], 0, 'Aqua'), false);
});

test('formats money the way Shopify does', () => {
  assert.equal(core.money(123456, '${{amount}}'), '$1,234.56');
  assert.equal(core.money(123456, 'Rs. {{amount_no_decimals}}'), 'Rs. 1,235');
  assert.equal(core.money(123456, '{{amount_with_comma_separator}} €'), '1.234,56 €');
  assert.equal(core.money(500, '<span>{{ amount }}</span>'), '<span>5.00</span>');
});

test('adds and removes handles in a list, with a limit', () => {
  assert.deepEqual(core.toggle([], 'a'), ['a']);
  assert.deepEqual(core.toggle(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(core.toggle(['a', 'b'], 'c', 2), ['a', 'b']);
});

test('places slides around the chosen one and wraps', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => core.slidePlace(i, 0, 5)), ['on', 'rt', 'fr', 'fl', 'lf']);
  assert.deepEqual([0, 1].map((i) => core.slidePlace(i, 0, 2)), ['on', 'lf']);
  assert.equal(core.slidePlace(0, 0, 1), 'on');
});

test('shrinks long names to fit the space on the product', () => {
  assert.equal(core.nameSize('Jo', 130, 48), 48);
  assert.ok(core.nameSize('Alexandria', 130, 48) < 24);
});

test('works out how many gift wraps the cart needs', () => {
  const items = [
    { variant_id: 1, quantity: 2, properties: { 'Gift wrap': 'Yes' } },
    { variant_id: 2, quantity: 1, properties: null },
    { variant_id: 9, quantity: 5, properties: {} },
  ];
  assert.deepEqual(core.wrapsNeeded(items, 9), { need: 2, have: 5 });
});

const shelf = [
  { h: 'tee', t: 'Tees', o: ['Color', 'Size'], v: [{ i: 1, a: true, p: 2600, o: ['Pink', 'Small'] }, { i: 2, a: false, p: 2600, o: ['Pink', 'XL'] }, { i: 3, a: true, p: 2800, o: ['Aqua', 'Large'] }] },
  { h: 'mug', t: 'Mugs', o: ['Color', 'Gift box'], v: [{ i: 4, a: true, p: 1800, o: ['Pink', 'No'] }, { i: 5, a: true, p: 2100, o: ['Pink', 'Yes'] }] },
  { h: 'card', t: 'Cards', o: [], v: [{ i: 6, a: true, p: 1400, o: [] }] },
];
const handles = (chosen, limits) => core.filterItems(shelf, chosen, limits).map((x) => x.item.h + x.variant.i);

test('filters products by variant choices that exist together', () => {
  assert.deepEqual(handles({ 'option:color': ['Pink'] }), ['tee1', 'mug4']);
  assert.deepEqual(handles({ 'option:color': ['Aqua'], 'option:size': ['Small'] }), []);
  assert.deepEqual(handles({ 'option:color': ['Aqua', 'Pink'], 'option:size': ['Large'] }), ['tee3']);
  assert.deepEqual(handles({ type: ['Mugs', 'Cards'] }), ['mug4', 'card6']);
});

test('applies stock and price to the same variant as the other filters', () => {
  assert.deepEqual(handles({ 'option:size': ['XL'] }, { stock: ['1'] }), []);
  assert.deepEqual(handles({ 'option:size': ['XL'] }, { stock: ['0'] }), ['tee2']);
  assert.deepEqual(handles({ 'option:color': ['Pink'] }, { max: 2000 }), ['mug4']);
});

test('lists filter groups with counts, sizes in order, and yes/no marked', () => {
  const groups = core.filterGroups(shelf, { 'option:color': ['Pink'] });
  const get = (k) => groups.find((g) => g.key === k);
  assert.deepEqual(get('option:size').values.map((v) => v.value), ['Small', 'Large', 'XL']);
  assert.deepEqual(get('option:color').values.map((v) => [v.value, v.count, v.on]), [['Aqua', 1, false], ['Pink', 2, true]]);
  assert.equal(get('option:size').values.find((v) => v.value === 'Large').count, 0);
  assert.equal(get('option:gift box').yesNo, true);
  assert.equal(get('option:color').yesNo, false);
});
