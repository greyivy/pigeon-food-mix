import { assessNutrient, targetOutsideRange } from './thresholds';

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
