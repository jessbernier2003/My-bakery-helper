// Run with: node --test tests/core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../js/core.js');

const found = (list) => Object.keys(C.detectAllergens(list).found).sort();

test('common baking words map to the right allergens', () => {
  assert.deepEqual(found(['flour', 'butter', 'eggs', 'sugar']), ['egg', 'milk', 'wheat']);
  assert.deepEqual(found(['almond flour', 'coconut milk', 'maple syrup']), ['treenuts']);
  assert.deepEqual(found(['peanut butter', 'oats']), ['peanuts']);
  assert.deepEqual(found(['cocoa butter', 'cream of tartar', 'eggplant']), []);
  assert.deepEqual(found(['tahini', 'soy lecithin', 'buckwheat flour']), ['sesame', 'soy']);
  assert.deepEqual(found(['whole wheat flour', 'buttermilk']), ['milk', 'wheat']);
  assert.deepEqual(found(['rice flour', 'oat milk', 'sunflower butter']), []);
});

test('tree nut names are picked up for the Contains line', () => {
  const d = C.detectAllergens(['pecans', 'walnuts', 'marzipan']);
  assert.deepEqual(d.types.treenuts, ['Pecans', 'Walnuts', 'Almonds']);
});

test('hints ask to read packages, but not when package ingredients are already listed', () => {
  assert.ok(C.detectAllergens(['chocolate chips']).hints.length > 0);
  assert.equal(C.detectAllergens(['chocolate chips (sugar, cocoa butter, soy lecithin)']).hints.length, 0);
  assert.ok(C.detectAllergens(['shredded coconut']).hints.some(h => /coconut/i.test(h)));
});

test('Contains line follows FDA order and names the nut', () => {
  const label = { allergens: { wheat: true, milk: true, treenuts: true, egg: true }, types: { treenuts: 'pecans and walnuts' } };
  assert.equal(C.containsLine(label), 'Contains: Milk, Egg, Pecans, Walnuts, Wheat.');
  assert.equal(C.containsLine({ allergens: {} }), '');
});

test('net quantity shows both US and metric', () => {
  assert.equal(C.netLine({ netAmount: '8', netUnit: 'oz' }), 'Net Wt. 8 oz (227 g)');
  assert.equal(C.netLine({ netAmount: '1.5', netUnit: 'lb' }), 'Net Wt. 24 oz (1 lb 8 oz) 680 g');
  assert.equal(C.netLine({ netAmount: '340', netUnit: 'g' }), 'Net Wt. 340 g (12 oz)');
  assert.equal(C.netLine({ netAmount: '8', netUnit: 'floz' }), 'Net 8 fl oz (237 mL)');
  assert.equal(C.netLine({ netAmount: '', netUnit: 'oz' }), '');
});

test('best-by date adds days to the baking date', () => {
  assert.equal(C.bestByLine({ showBestBy: true, bestByDays: 7 }, '2026-12-28'), 'Best by: Jan 4, 2027');
  assert.equal(C.bestByLine({ showBestBy: false, bestByDays: 7 }, '2026-12-28'), '');
});

test('label check lists what is missing', () => {
  const p = C.checkLabel({ name: '', ingredients: ['flour'], allergens: {}, netAmount: '' }, {});
  assert.ok(p.some(x => /name of the baked good/.test(x)));
  assert.ok(p.some(x => /net weight/.test(x)));
  assert.ok(p.some(x => /bakery name/.test(x)));
  assert.ok(p.some(x => /wheat/.test(x)));
});

test('every built-in sheet fits on letter paper without overlaps', () => {
  for (const l of C.LAYOUTS) assert.deepEqual(C.checkLayout(l), [], l.id);
  assert.ok(C.checkLayout({ shape: 'rect', w: 4, h: 2, cols: 3, rows: 1, top: 0, left: 0, px: 4, py: 2 }).length > 0);
});

test('sheet planning skips used stickers and spills onto new sheets', () => {
  const lay = C.LAYOUTS[0]; // 10 per sheet
  const pages = C.planSheets(lay, [{ key: 'a', count: 9 }, { key: 'b', count: 4 }], 3);
  assert.equal(pages.length, 2);
  assert.equal(pages[0][0].slot, 3);
  assert.equal(pages[0].length, 7);
  assert.equal(pages[1].length, 6);
  assert.equal(pages[1][5].key, 'b');
});

test('PDF writer makes a valid-looking file with one shared image', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const im = { id: 'x', jpeg, pw: 1, ph: 1, x: 0, y: 0, iw: 10, ih: 10 };
  const pdf = Buffer.from(C.makePdf([{ w: 612, h: 792, images: [im, { ...im, x: 20 }] }]));
  const s = pdf.toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.equal((s.match(/\/Subtype \/Image/g) || []).length, 1);
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  const xref = +/startxref\n(\d+)/.exec(s)[1];
  assert.equal(s.slice(xref, xref + 4), 'xref');
});

test('pasted recipe text becomes label ingredients, merged and in recipe order', async () => {
  const { parseRecipe } = await import('../js/recipe/parse.js');
  const text = `Jump to Recipe
Lemon Blueberry Muffins
★★★★★ 5 from 10 votes
INGREDIENTS:
• 2 cups all-purpose flour
• 1/2 cup sugar
• 1/2 cup (1 stick) butter, melted
• 2 eggs
• 1 cup fresh blueberries
• 1 tbsp butter, for the pan
INSTRUCTIONS:
Mix and bake at 375F.`;
  const parsed = parseRecipe(text);
  const items = C.ingredientsFromRecipe(parsed);
  assert.deepEqual(items.map(i => i.name), ['All-purpose flour', 'Sugar', 'Butter', 'Eggs', 'Fresh blueberries']);
  assert.equal(items[2].lines.length, 2);
  assert.equal(C.pickTitle(text, parsed.title), 'Lemon Blueberry Muffins');
  assert.equal(C.pickTitle('Ingredients\n1 cup flour', 'Jump to Recipe'), '');
});

test('a label from a pasted recipe asks for heaviest-first order until checked', () => {
  const l = { name: 'X', ingredients: ['flour'], allergens: { wheat: true }, netAmount: '4', fromRecipe: true, orderChecked: false };
  const biz = { name: 'B', street: '1 A St', city: 'Canton' };
  assert.ok(C.checkLabel(l, biz).some(p => /heaviest first/.test(p)));
  l.orderChecked = true;
  assert.deepEqual(C.checkLabel(l, biz), []);
});
