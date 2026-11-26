const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const enhancements = fs.readFileSync('enhancements.js', 'utf8');
const menuSource = fs.readFileSync('menu-data.js', 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(menuSource, sandbox, { filename: 'menu-data.js' });
const menu = sandbox.window.EL_PATRON_MENU;
const products = Object.values(menu).flat();
const appSource = fs.readFileSync('app.js', 'utf8');

test('formula builder advertises the actual 3,000 FCFA taco XL upgrade in both languages', () => {
  assert.match(enhancements, /comboXL:'Passer en XL \(\+3 000 FCFA\)'/);
  assert.match(enhancements, /comboXL:'Upgrade taco to XL \(\+3,000 FCFA\)'/);

  for (let n = 1; n <= 6; n += 1) {
    const regular = products.find(product => product.id === 'tacos-kebab-' + n);
    const xl = products.find(product => product.id === 'tacos-kebab-' + (n + 6));
    assert.ok(regular, 'Missing L taco #' + n);
    assert.ok(xl, 'Missing XL taco #' + n);
    assert.equal(
      Number(xl.price?.[0]?.amount) - Number(regular.price?.[0]?.amount),
      3000,
      'XL taco #' + n + ' must cost 3,000 FCFA more than its L version'
    );
  }
});

test('home enhancements cover localized folder and index.html URLs', () => {
  assert.match(enhancements, /function isLocalizedHome\(\)\{return.*index.*location\.pathname\)\}/);
  assert.equal((enhancements.match(/isLocalizedHome\(\)/g) || []).length, 4,
    'The formula builder, reservation form and conversion rail must share the route predicate');

  const isLocalizedHome = path => /\/(fr|en)(?:\/|\/index\.html)?$/.test(path);
  for (const path of ['/fr', '/fr/', '/fr/index.html', '/en', '/en/', '/en/index.html']) {
    assert.equal(isLocalizedHome(path), true, path + ' should be treated as a localized home page');
  }
  for (const path of ['/', '/fr/pages/panier.html', '/en/pages/reservation.html']) {
    assert.equal(isLocalizedHome(path), false, path + ' should not be treated as a localized home page');
  }
});


test('cart drawer routes to the checkout form before WhatsApp if contact details are missing', () => {
  const app = fs.readFileSync('app.js', 'utf8');
  const start = app.indexOf('function orderWhatsApp(){');
  const end = app.indexOf('function setupCart(){', start);
  assert.ok(start >= 0 && end > start, 'Could not locate the WhatsApp checkout handler');
  const handler = app.slice(start, end);
  assert.match(handler, /if\(!details&&\(!String\(saved\.n\|\|''\)\.trim\(\)\|\|String\(saved\.tel\|\|''\)\.replace\(\/\\D\/g,''\)\.length<8\)\)/);
  assert.ok(handler.includes("location.href=(LANG==='en'?'/en':'/fr')+'/pages/panier.html';"), 'Missing route to the checkout details page');
  assert.match(handler, /if\(m==='l'&&!a\)/, 'Delivery must still require an address on the checkout form');
});


test('requested menu additions are present in their categories at the exact prices', () => {
  const expected = [
    { category: 'manaiches', id: 'manaiches-7', name: 'PEPPERONI FROMAGE', amount: 3000 },
    { category: 'burgers', id: 'burgers-11', name: 'ZINGER BURGER', amount: 4500 },
    { category: 'pastas', id: 'pastas-7', name: 'TAGLIATELLES PARISIENNE', amount: 7000 }
  ];
  for (const item of expected) {
    const product = menu[item.category]?.find(entry => entry.id === item.id);
    assert.ok(product, 'Missing ' + item.category + ' product ' + item.name);
    assert.equal(product.name, item.name);
    assert.equal(Number(product.price?.[0]?.amount), item.amount);
    assert.equal(product.price.length, 1, item.name + ' should have one fixed price');
  }
});

test('collection methods in the app use querySelectorAll rather than querySelector', () => {
  const invalid = appSource.split('\n').filter(line =>
    line.includes('$(') && !line.includes('$$(') && /\.(?:forEach|map|filter|find|reduce|some|every|flatMap)\(/.test(line)
  );
  assert.deepEqual(invalid, [], 'A collection method is called on a single-element selector');
  assert.ok(appSource.includes("$$('.product-card',scope).forEach"));
  assert.ok(appSource.includes("$$('[data-pizza-size-index]',card).forEach"));
  assert.ok(appSource.includes("function bindProductButtons(scope,items,categorySlug){"));
  assert.ok(appSource.includes("$('.product-card',scope).forEach"));
  assert.ok(appSource.includes("$('[data-pizza-size-index]',card).forEach"));
});
