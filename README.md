# Dotty Wren (Patchwork) Shopify theme

Store: `nn-dotty-wren.myshopify.com`. All work goes to the `development-code` branch.

## Run it locally

```
shopify theme dev --store nn-dotty-wren.myshopify.com
```

Then open http://127.0.0.1:9292. Shopify asks once for the store's visitor password.

## Tests

```
npm test              # unit tests: logic, templates, settings, translations
npm run check         # Shopify theme check
npm run test:store    # browser tests against the running local site
```

Run some pages only with `node tests/store/run.js home,cart,shopping`. Set `SITE` if the local site uses another port.

`node tests/store/settings.js` switches the layout, menu and display settings, measures the pages, and puts the files back. Run it on its own, because it changes the local site while it works.

## Things a shop owner sets up

- **Color schemes:** Theme settings > Colors. Eight schemes, all editable. The Colors bar for shoppers can be turned off.
- **Menu styles:** Header > Menu style blocks. Type the menu item's name and pick dropdown, columns, pictures, tabs or promotion.
- **Filters:** price and availability work straight away. Add color, type and others in the free Search & Discovery app.
- **Gift wrap:** choose a product in Theme settings. Its price is added once for each wrapped item.
- **Wishlist, compare, contact pages:** choose the pages in Theme settings.

## Names on product pictures

Two product metafields draw a name on the picture, and make the name box appear:

- `custom.name_spot`: `x,y,width,size,style` on a 400 x 400 grid. Style is `plain`, `accent`, `wood` or `initial`.
- `custom.sample_name`: the sample name shown until the shopper types.

Products without `name_spot` show no name box. Wishlist, saved items and the chosen color scheme are kept in the shopper's browser.
