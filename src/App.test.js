import { fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';
import foods from './foods';
import { calculateIdealMix, mixNutrition, mixScore } from './calculate';
import { assessNutrient } from './thresholds';

const byName = (...names) => names.map(n => foods.find(f => f.name === n));

beforeEach(() => localStorage.clear());

test('renders the calculator with the seed-only diet note', async () => {
  render(<App />);
  await screen.findByText(/no mix to show yet/i);
  expect(screen.getByRole('heading', { name: /pigeon food mix calculator/i })).toBeInTheDocument();
  expect(screen.getByText(/seeds don't provide enough calcium or vitamin d3/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /grit, calcium and supplements/i }))
    .toHaveAttribute('href', 'https://www.pigeon.guide/grit');
  expect(screen.getByRole('link', { name: /bird uvb lamp/i }))
    .toHaveAttribute('href', 'https://www.pigeon.guide/uv-lighting');
});

test('keeps manual amounts saved in localStorage after a reload', async () => {
  localStorage.setItem('pigeon-food-app-state-v1', JSON.stringify({
    protein: 14, fat: 3.75, fiber: 4.25, customFoods: [],
    enabledFoods: { Wheat: true }, manualAmounts: { Wheat: 3 }
  }));
  render(<App />);
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(3);
  const saved = JSON.parse(localStorage.getItem('pigeon-food-app-state-v1'));
  expect(saved.manualAmounts).toEqual({ Wheat: 3 });
});

test('returns an empty mix when no foods are selected', async () => {
  const result = await calculateIdealMix({ protein: 14, fat: 3.75, fiber: 4.25 }, [], 8);
  expect(result.foods).toEqual({});
});

test('includes every selected food, even ones the target alone would not need', async () => {
  const [wheat, peanuts] = byName('Wheat', 'Peanuts (unsalted)');
  // Target exactly matches wheat, but peanuts were checked so they must be in the mix.
  const result = await calculateIdealMix(
    { protein: wheat.protein, fat: wheat.fat, fiber: wheat.fiber }, [wheat, peanuts], 8
  );
  expect(result.foods).toEqual({ Wheat: 8, 'Peanuts (unsalted)': 1 });
});

test('includes every food in a large selection', async () => {
  const result = await calculateIdealMix({ protein: 14, fat: 3.75, fiber: 4.25 }, foods, 8);
  Object.values(result.foods).forEach(p => expect(p).toBeGreaterThanOrEqual(1));
  expect(Object.keys(result.foods)).toHaveLength(foods.length);
});

test('suggests whole or half parts within the limits and reports the rounded mix', async () => {
  const selected = byName('Wheat', 'Corn', 'Austrian Peas', 'Milo', 'Safflower');
  const result = await calculateIdealMix({ protein: 14, fat: 3.75, fiber: 4.25 }, selected, 8);
  const parts = selected.map(f => result.foods[f.name]);
  parts.forEach(p => {
    expect(Number.isInteger(p * 2)).toBe(true); // whole or half parts
    expect(p).toBeGreaterThanOrEqual(1);
    expect(p).toBeLessThanOrEqual(8);
  });
  expect(result.nutrition).toEqual(mixNutrition(selected, parts));
});

test('links each food to its source, and marks unsourced foods as not verified', async () => {
  render(<App />);
  await screen.findByText(/no mix to show yet/i);
  const rows = within(screen.getByRole('list', { name: 'Foods' })).getAllByRole('listitem');
  const wheatRow = rows.find(r => within(r).queryByText('Wheat', { exact: true }));
  expect(within(wheatRow).getByRole('link', { name: 'Feedipedia' }))
    .toHaveAttribute('href', 'https://www.feedipedia.org/node/223');
  const canaryRow = rows.find(r => within(r).queryByText('Canary seed', { exact: true }));
  expect(within(canaryRow).getByText('Not verified')).toBeInTheDocument();
});

test('every built-in food without a source is shown as not verified', () => {
  foods.filter(f => !f.source).forEach(f => expect(f.name).toBe('Canary seed'));
  foods.filter(f => f.source).forEach(f => expect(f.source.url).toMatch(/^https:\/\/www\.feedipedia\.org\/node\/\d+$/));
});

test('reveals the contact email only after a click', async () => {
  render(<App />);
  await screen.findByText(/no mix to show yet/i);
  expect(screen.queryByText(/posteo/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /show email address/i }));
  expect(await screen.findByRole('link', { name: 'ivymisc@posteo.net' }))
    .toHaveAttribute('href', 'mailto:ivymisc@posteo.net');
});

const saveState = state => localStorage.setItem('pigeon-food-app-state-v1', JSON.stringify({
  protein: 14, fat: 3.75, fiber: 4.25, customFoods: [], manualAmounts: {}, ...state
}));

test('shows a sticky status bar with errors when the mix is far from the target', async () => {
  saveState({ enabledFoods: { Peanuts: true } });
  render(<App />);
  const status = await screen.findByRole('status');
  expect(within(status).getByText(/Fat is more than 2 percentage points above your target/)).toBeInTheDocument();
  expect(within(status).getByText(/Too much fat can lead to obesity/)).toBeInTheDocument();
  expect(within(status).getByRole('link', { name: /view mix/i })).toHaveAttribute('href', '#step-3');
});

test('status bar reports an ideal mix when everything is on target', async () => {
  const [wheat] = byName('Wheat');
  saveState({ protein: wheat.protein, fat: wheat.fat, fiber: wheat.fiber, enabledFoods: { Wheat: true } });
  render(<App />);
  const status = await screen.findByRole('status');
  expect(within(status).getByText('Ideal mix')).toBeInTheDocument();
});

test('the + and − buttons change a food amount', async () => {
  saveState({ enabledFoods: { Wheat: true, Corn: true } });
  render(<App />);
  const input = await screen.findByLabelText('Amount for Wheat');
  const start = Number(input.value);
  fireEvent.click(screen.getByRole('button', { name: 'More Wheat' }));
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(start + 0.5);
  fireEvent.click(screen.getByRole('button', { name: 'Less Wheat' }));
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(start);
  expect(screen.getByRole('button', { name: /reset to suggested mix/i })).toBeInTheDocument();
});

test('makes a shopping list for the chosen batch size and unit', async () => {
  saveState({ enabledFoods: { Wheat: true, Corn: true }, manualAmounts: { Wheat: 3, Corn: 1 } });
  render(<App />);
  const list = await screen.findByRole('list', { name: 'Shopping list' });
  expect(within(list).getByText('0.75 kg')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'g' } });
  fireEvent.change(screen.getByLabelText('I want to make'), { target: { value: '2000' } });
  expect(await within(list).findByText('1500 g')).toBeInTheDocument();
  expect(within(list).getByText('500 g')).toBeInTheDocument();
});

test('carries over selections saved under an old food name', async () => {
  saveState({ enabledFoods: { Peanuts: true } });
  render(<App />);
  const status = await screen.findByRole('status');
  expect(status).toBeInTheDocument();
  expect(screen.getByLabelText('Amount for Peanuts (unsalted)')).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('pigeon-food-app-state-v1')).enabledFoods)
    .toEqual({ 'Peanuts (unsalted)': true });
});

test('amounts cannot go below half a part', async () => {
  saveState({ enabledFoods: { Wheat: true, Corn: true }, manualAmounts: { Wheat: 1, Corn: 1 } });
  render(<App />);
  const input = await screen.findByLabelText('Amount for Wheat');
  fireEvent.click(screen.getByRole('button', { name: 'Less Wheat' }));
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(0.5);
  expect(screen.getByRole('button', { name: 'Less Wheat' })).toBeDisabled();
  fireEvent.change(input, { target: { value: '0.2' } });
  fireEvent.blur(input);
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(0.5);
});

test('amounts are kept to one decimal place', async () => {
  saveState({ enabledFoods: { Wheat: true, Corn: true }, manualAmounts: { Wheat: 1, Corn: 1 } });
  render(<App />);
  const input = await screen.findByLabelText('Amount for Wheat');
  fireEvent.change(input, { target: { value: '1.26' } });
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(1.3);
});

test('prefers a mix with no warnings over one that is closer in total but misses fat', async () => {
  // The old solver suggested 1:4:7:1:8 here, which is 0.85 points over on fat (a warning).
  const selected = byName('Golden Proso Millet', 'Lentils', 'Quinoa', 'Safflower', 'Wheat');
  const target = { protein: 14, fat: 3.75, fiber: 4.25 };
  const result = await calculateIdealMix(target, selected, 8);
  ['protein', 'fat', 'fiber'].forEach(key => {
    expect(assessNutrient(key, result.nutrition[key], target[key]).level).toBe('ok');
  });
  expect(mixScore(result.nutrition, target))
    .toBeLessThan(mixScore(mixNutrition(selected, [1, 4, 7, 1, 8]), target));
});
