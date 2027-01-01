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
