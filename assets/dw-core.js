/* Small pure helpers shared by the theme script and the unit tests. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.DWCore = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const matches = (v, options) => v.options.every((o, i) => o === options[i]);

  return {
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
