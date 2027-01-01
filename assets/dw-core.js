/* Small pure helpers shared by the theme script and the unit tests. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.DWCore = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const matches = (v, options) => v.options.every((o, i) => o === options[i]);

  const SIZES = ['xxs', 'xs', 'extra small', 's', 'small', 'm', 'medium', 'l', 'large', 'xl', 'extra large', 'xxl', '2xl', 'xxxl', '3xl'];
  const sizeRank = (v) => { const i = SIZES.indexOf(v.toLowerCase()); return i < 0 ? SIZES.length : i; };
  const byValue = (a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b, undefined, { numeric: true });

  /* The first variant of an item that fits every chosen filter, in stock if possible.
     chosen: { color: ['Pink'], type: ['Mugs'] }, limits: { stock: ['1'], min, max } in cents */
  function fit(item, chosen, limits) {
    const wants = Object.keys(chosen).filter((k) => chosen[k].length);
    if (wants.includes('type') && !chosen.type.includes(item.t)) return null;
    const spots = wants.filter((k) => k !== 'type').map((k) => [item.o.findIndex((o) => 'option:' + o.toLowerCase() === k), chosen[k]]);
    if (spots.some(([at]) => at < 0)) return null;
    const ok = item.v.filter((v) => spots.every(([at, values]) => values.includes(v.o[at]))
      && (!limits.stock || !limits.stock.length || limits.stock.includes(v.a ? '1' : '0'))
      && (limits.min == null || v.p >= limits.min) && (limits.max == null || v.p <= limits.max));
    return ok.find((v) => v.a) || ok[0] || null;
  }

  return {
    filterItems: (items, chosen, limits = {}) => items.map((item) => ({ item, variant: fit(item, chosen, limits) })).filter((x) => x.variant),

    /* Every filter group with the number of products each value would show. */
    filterGroups(items, chosen, limits = {}) {
      const found = new Map();
      const see = (key, name, value) => {
        if (!found.has(key)) found.set(key, { key, name, values: new Set(), uses: 0 });
        found.get(key).values.add(value);
      };
      items.forEach((item) => {
        if (item.t) see('type', '', item.t);
        item.o.forEach((name, at) => { const key = 'option:' + name.toLowerCase(); item.v.forEach((v) => see(key, name, v.o[at])); found.get(key).uses++; });
      });
      return [...found.values()].map((g) => ({
        key: g.key, name: g.name, uses: g.uses,
        yesNo: [...g.values].every((v) => /^(yes|no)$/i.test(v)),
        values: [...g.values].sort(byValue).map((value) => ({ value, on: (chosen[g.key] || []).includes(value), count: items.filter((i) => fit(i, { ...chosen, [g.key]: [value] }, limits)).length })),
      })).filter((g) => g.values.length > 1 || g.values.some((v) => v.on)).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
    },

    findVariant: (variants, options) => variants.find((v) => matches(v, options)) || null,

    canBuy(variants, chosen, index, value) {
      const options = chosen.slice();
      options[index] = value;
      return variants.some((v) => v.available && matches(v, options));
    },

    money(cents, format) {
      const n = (digits, group, point) => {
        const parts = (cents / 100).toFixed(digits).split('.');
        return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, group) + (parts[1] ? point + parts[1] : '');
      };
      const styles = {
        amount: () => n(2, ',', '.'),
        amount_no_decimals: () => n(0, ',', '.'),
        amount_with_comma_separator: () => n(2, '.', ','),
        amount_no_decimals_with_comma_separator: () => n(0, '.', ','),
        amount_with_apostrophe_separator: () => n(2, "'", '.'),
        amount_no_decimals_with_space_separator: () => n(0, ' ', ','),
        amount_with_space_separator: () => n(2, ' ', ','),
        amount_with_period_and_space_separator: () => n(2, ' ', '.'),
      };
      return format.replace(/\{\{\s*(\w+)\s*\}\}/, (m, key) => (styles[key] || styles.amount)());
    },

    toggle(list, item, limit) {
      if (list.includes(item)) return list.filter((x) => x !== item);
      if (limit && list.length >= limit) return list;
      return list.concat(item);
    },

    slidePlace(i, current, count) {
      const half = Math.floor(count / 2);
      const k = ((((i - current + half) % count) + count) % count) - half;
      if (k === 0) return 'on';
      if (k === -1) return 'lf';
      if (k === 1) return 'rt';
      return k < 0 ? 'fl' : 'fr';
    },

    nameSize: (text, width, max) => Math.min(max, Math.round(width / (Math.max(text.length, 1) * 0.62))),

    wrapsNeeded: (items, wrapVariant) => ({
      need: items.reduce((n, i) => n + (i.variant_id !== wrapVariant && i.properties && i.properties['Gift wrap'] ? i.quantity : 0), 0),
      have: items.reduce((n, i) => n + (i.variant_id === wrapVariant ? i.quantity : 0), 0),
    }),
  };
});
