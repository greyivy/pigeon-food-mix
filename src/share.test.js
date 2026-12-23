import { decodeShare, encodeShare, shareUrl, urlWithoutShare } from './share';

const recipe = {
  targets: { protein: 14, fat: 3.75, fiber: 4.25 },
  builtInNames: ['Wheat', 'Peanuts (unsalted)'],
  customFoods: [{ name: 'Bébé seeds', protein: 12, fat: 4, fiber: 5 }],
  amounts: { Wheat: 3.5 },
  batchSize: 2,
  batchUnit: 'kg',
  maxParts: 10,
};

test('round-trips a recipe, including non-ASCII names', () => {
  const code = encodeShare(recipe);
  expect(code).toMatch(/^[A-Za-z0-9_-]+$/); // safe in a URL without escaping
  expect(decodeShare(code)).toEqual({
    targets: recipe.targets,
    builtInNames: recipe.builtInNames,
    customFoods: recipe.customFoods,
    amounts: recipe.amounts,
    batch: { size: 2, unit: 'kg' },
    maxParts: 10,
  });
});

test('rejects damaged or unknown links', () => {
  expect(decodeShare('')).toBeNull();
  expect(decodeShare('not-a-real-code')).toBeNull();
  const wrongVersion = btoa(JSON.stringify({ v: 99, t: [14, 4, 4] }));
  expect(decodeShare(wrongVersion)).toBeNull();
});

test('drops invalid parts but keeps the rest', () => {
  const code = btoa(JSON.stringify({
    v: 1, t: [14, 4, 4], f: ['Wheat', 42],
    c: [['Ok', 10, 5, 5], ['Too much', 60, 30, 30], ['Bad', -1, 2, 3]],
    a: { Wheat: 2, Corn: -5 }, b: ['x', 'kg'],
  })).replace(/=+$/, '');
  const decoded = decodeShare(code);
  expect(decoded.builtInNames).toEqual(['Wheat']);
  expect(decoded.customFoods.map(f => f.name)).toEqual(['Ok']);
  expect(decoded.amounts).toEqual({ Wheat: 2 });
  expect(decoded.batch).toBeNull();
});

test('builds links from wherever the app is hosted', () => {
  expect(shareUrl('abc', 'https://example.org/pigeon-food-mix/')).toBe('https://example.org/pigeon-food-mix/?mix=abc');
  expect(shareUrl('abc', 'http://localhost:3000/')).toBe('http://localhost:3000/?mix=abc');
  expect(shareUrl('abc', 'https://x.net/a/b/index.html?lang=en#step-3'))
    .toBe('https://x.net/a/b/index.html?lang=en&mix=abc');
  expect(shareUrl('new', 'https://x.net/?mix=old')).toBe('https://x.net/?mix=new');
});

test('removes only the share parameter', () => {
  expect(urlWithoutShare('https://x.net/a/?lang=en&mix=abc#step-3')).toBe('https://x.net/a/?lang=en#step-3');
  expect(urlWithoutShare('https://x.net/pigeon/?mix=abc')).toBe('https://x.net/pigeon/');
});
