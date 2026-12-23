import { assessNutrient, assessVariety, targetOutsideRange } from './thresholds';

test('a result close to the target is ok', () => {
  expect(assessNutrient('protein', 14.5, 14).level).toBe('ok');
  expect(assessNutrient('fiber', 5.5, 4.25).level).toBe('ok');
});

test('fiber is more flexible than fat', () => {
  // A 1.25-point miss is fine for fiber but not for fat.
  expect(assessNutrient('fiber', 5.5, 4.25).level).toBe('ok');
  expect(assessNutrient('fat', 5, 3.75).level).toBe('warning');
});

test('large misses are errors', () => {
  expect(assessNutrient('protein', 18, 14).level).toBe('error');
  expect(assessNutrient('fat', 6, 3.75).level).toBe('error');
  expect(assessNutrient('fiber', 10, 4.25).level).toBe('error');
});

test('rounding noise does not trigger warnings', () => {
  expect(assessNutrient('protein', 15.03, 14).level).toBe('ok');
});

test('warns when a typical target produces a result outside the typical range', () => {
  const { level, message } = assessNutrient('fat', 2.0, 2.5);
  expect(level).toBe('warning');
  expect(message).toMatch(/below the typical 2.5–5% range/);
});

test('does not nag about the typical range when the target is deliberately outside it', () => {
  // e.g. 18% protein for hens rearing squabs
  expect(assessNutrient('protein', 17.5, 18).level).toBe('ok');
  expect(targetOutsideRange('protein', 18)).toBe('above');
  expect(targetOutsideRange('protein', 14)).toBeNull();
  expect(targetOutsideRange('fat', 2)).toBe('below');
});

test('each warning explains why it matters for that nutrient and direction', () => {
  expect(assessNutrient('protein', 18, 14).detail).toMatch(/kidneys/);
  expect(assessNutrient('protein', 10, 14).detail).toMatch(/poor growth/);
  expect(assessNutrient('fat', 6, 3.75).detail).toMatch(/obesity/);
  expect(assessNutrient('fat', 1.5, 3.75).detail).toMatch(/energy/);
  expect(assessNutrient('fiber', 10, 4.25).detail).toMatch(/very high fiber/);
  expect(assessNutrient('fiber', 0.5, 4.25).detail).toMatch(/very low fiber/);
  expect(assessNutrient('protein', 18, 14).message).toMatch(/above your target/);
  expect(assessNutrient('protein', 14, 14).detail).toBeUndefined();
});

test('a varied mix has no variety warnings', () => {
  expect(assessVariety({ A: 2, B: 2, C: 1, D: 1, E: 1 })).toEqual([]);
  expect(assessVariety({ A: 5, B: 2, C: 1, D: 1, E: 1 })).toEqual([]); // exactly half is fine
});

test('warns when there are 4 or fewer ingredients', () => {
  const [issue] = assessVariety({ A: 1, B: 1, C: 1, D: 1 });
  expect(issue.message).toBe('Your mix has only 4 ingredients.');
  expect(issue.detail).toMatch(/adding more ingredients/);
  expect(assessVariety({ A: 1 })[0].message).toBe('Your mix has only 1 ingredient.');
});

test('warns when one ingredient is more than half the mix', () => {
  const issues = assessVariety({ Wheat: 8, B: 1, C: 1, D: 1, E: 1 });
  expect(issues).toHaveLength(1);
  expect(issues[0].message).toBe('Wheat is more than half of the mix (67%).');
});

test('ignores empty mixes', () => {
  expect(assessVariety({})).toEqual([]);
});
