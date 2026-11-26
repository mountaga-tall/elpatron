const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const htmlFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(absolute);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) htmlFiles.push(absolute);
  }
}
walk(root);

function localTarget(fromFile, rawUrl) {
  let value = rawUrl.trim().replace(/&amp;/g, '&');
  if (!value || value.startsWith('#') || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)) return null;
  value = value.split('#', 1)[0].split('?', 1)[0];
  if (!value) return null;
  try { value = decodeURIComponent(value); } catch {}
  const target = value.startsWith('/')
    ? path.join(root, value.replace(/^\/+/, ''))
    : path.resolve(path.dirname(fromFile), value);
  return path.normalize(target);
}
function existsAsPublishedPath(target) {
  if (!target.startsWith(root + path.sep) && target !== root) return false;
  if (fs.existsSync(target) && fs.statSync(target).isFile()) return true;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    return fs.existsSync(path.join(target, 'index.html'));
  }
  return false;
}

test('all static HTML pages resolve their local scripts, stylesheets, images and links', () => {
  const broken = [];
  const attr = /\b(href|src|action)\s*=\s*(["'])(.*?)\2/gi;
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    for (const match of html.matchAll(attr)) {
      const target = localTarget(file, match[3]);
      if (target && !existsAsPublishedPath(target)) {
        broken.push({
          page: path.relative(root, file).replace(/\\/g, '/'),
          attribute: match[1],
          url: match[3],
          target: path.relative(root, target).replace(/\\/g, '/')
        });
      }
    }
  }
  assert.deepEqual(broken, [], 'Broken local HTML references:\n' + JSON.stringify(broken, null, 2));
});

test('all localized category pages exist in both languages', () => {
  const source = fs.readFileSync(path.join(root, 'menu-data.js'), 'utf8');
  const match = source.match(/window\.EL_PATRON_CATEGORIES=(\[[\s\S]*?\n\]);/);
  assert.ok(match, 'Could not extract the category catalogue');
  const categories = JSON.parse(match[1]);
  for (const locale of ['fr', 'en']) {
    for (const category of categories) {
      const file = path.join(root, locale, 'pages', category.slug + '.html');
      assert.ok(fs.existsSync(file), 'Missing category page: ' + path.relative(root, file));
    }
  }
});

test('every service-worker precache entry resolves to a real local asset', () => {
  const source = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const match = source.match(/const CORE=\[([\s\S]*?)\];/);
  assert.ok(match, 'Service-worker CORE asset list is missing');
  const assets = Array.from(match[1].matchAll(/['"]([^'"]+)['"]/g), m => m[1]);
  for (const asset of assets) {
    const target = path.resolve(root, asset.replace(/^\.\//, ''));
    assert.ok(existsAsPublishedPath(target), 'Missing service-worker precache asset: ' + asset);
  }
});


test('every localized app page loads the shared enhancements script', () => {
  for (const locale of ['fr', 'en']) {
    const pages = htmlFiles.filter(file => {
      const relative = path.relative(root, file).split(path.sep).join('/');
      if (!(relative.startsWith(locale + '/') && relative.endsWith('.html'))) return false;
      const html = fs.readFileSync(file, 'utf8');
      return html.includes('data-shell');
    });
    assert.ok(pages.length > 0, 'No localized app pages found for ' + locale);
    for (const file of pages) {
      const html = fs.readFileSync(file, 'utf8');
      assert.ok(html.includes('enhancements.js'),
        path.relative(root, file) + ' does not load enhancements.js');
    }
  }
});

test('new menu products have English names and descriptions', () => {
  const source = fs.readFileSync(path.join(root, 'i18n.js'), 'utf8');
  for (const [french, english] of [
    ['PEPPERONI FROMAGE', 'PEPPERONI & CHEESE MANAKISH'],
    ['ZINGER BURGER', 'ZINGER BURGER'],
    ['TAGLIATELLES PARISIENNE', 'PARISIAN TAGLIATELLE'],
    ['Pepperoni et fromage.', 'Pepperoni and cheese.'],
    ['Tagliatelles à la sauce parisienne.', 'Tagliatelle in Parisian sauce.']
  ]) {
    assert.ok(source.includes('"' + french + '":"' + english + '"'),
      'Missing English translation for ' + french);
  }
});


test('menu catalogue IDs, prices and product images are valid', () => {
  const source = fs.readFileSync(path.join(root, 'menu-data.js'), 'utf8');
  const match = source.match(/window\.EL_PATRON_MENU=(\{[\s\S]*?\n\});/);
  assert.ok(match, 'Could not extract the menu catalogue');
  const menu = JSON.parse(match[1]);
  const ids = new Set();
  for (const [category, products] of Object.entries(menu)) {
    assert.ok(Array.isArray(products), category + ' must contain a product list');
    for (const product of products) {
      assert.ok(product.id, category + ' contains a product without an ID');
      assert.ok(!ids.has(product.id), 'Duplicate product ID: ' + product.id);
      ids.add(product.id);
      if (!product.noteOnly) {
        assert.ok(Array.isArray(product.price) && product.price.length > 0,
          product.id + ' must have a price');
        for (const option of product.price) {
          assert.ok(Number.isFinite(Number(option.amount)) && Number(option.amount) > 0,
            product.id + ' has an invalid price');
        }
      }
      for (const image of product.images || []) {
        const target = path.resolve(root, image);
        assert.ok(existsAsPublishedPath(target), product.id + ' has a missing image: ' + image);
      }
    }
  }
});
