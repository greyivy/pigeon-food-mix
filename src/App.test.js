import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import foods from './foods';
import { calculateIdealMix, mixNutrition, mixScore } from './calculate';
import { assessNutrient } from './thresholds';
import { decodeShare, encodeShare } from './share';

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

test('suggests whole parts within the limits and reports the rounded mix', async () => {
  const selected = byName('Wheat', 'Corn', 'Austrian Peas', 'Milo', 'Safflower');
  const result = await calculateIdealMix({ protein: 14, fat: 3.75, fiber: 4.25 }, selected, 8);
  const parts = selected.map(f => result.foods[f.name]);
  parts.forEach(p => {
    expect(Number.isInteger(p)).toBe(true);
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

const FIVE = ['Wheat', 'Corn', 'Lentils', 'Barley', 'Milo'];
const fiveFoodState = amounts => {
  // Targets set to the mix's own nutrition, so only variety can be flagged.
  const n = mixNutrition(byName(...FIVE), FIVE.map(f => amounts[f]));
  return {
    protein: n.protein, fat: n.fat, fiber: n.fiber,
    enabledFoods: Object.fromEntries(FIVE.map(f => [f, true])),
    manualAmounts: amounts,
  };
};

test('status bar reports an ideal mix when on target with good variety', async () => {
  saveState(fiveFoodState({ Wheat: 2, Corn: 2, Lentils: 1, Barley: 1, Milo: 1 }));
  render(<App />);
  const status = await screen.findByRole('status');
  expect(within(status).getByText('Ideal mix')).toBeInTheDocument();
  expect(within(status).getByText('5')).toBeInTheDocument();
});

test('status bar warns about a mix dominated by one ingredient', async () => {
  saveState(fiveFoodState({ Wheat: 8, Corn: 1, Lentils: 1, Barley: 1, Milo: 1 }));
  render(<App />);
  const status = await screen.findByRole('status');
  expect(await within(status).findByText(/Wheat is more than half of the mix \(67%\)/)).toBeInTheDocument();
  expect(within(status).queryByText('Ideal mix')).not.toBeInTheDocument();
});

test('status bar warns about a mix with few ingredients', async () => {
  const [wheat] = byName('Wheat');
  saveState({ protein: wheat.protein, fat: wheat.fat, fiber: wheat.fiber, enabledFoods: { Wheat: true } });
  render(<App />);
  const status = await screen.findByRole('status');
  expect(await within(status).findByText('Your mix has only 1 ingredient.')).toBeInTheDocument();
});

test('the + and − buttons change a food amount', async () => {
  saveState({ enabledFoods: { Wheat: true, Corn: true } });
  render(<App />);
  const input = await screen.findByLabelText('Amount for Wheat');
  const start = Number(input.value);
  fireEvent.click(screen.getByRole('button', { name: 'More Wheat' }));
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(start + 1);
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

test('amounts are whole parts, at least one', async () => {
  saveState({ enabledFoods: { Wheat: true, Corn: true }, manualAmounts: { Wheat: 2, Corn: 1 } });
  render(<App />);
  const input = await screen.findByLabelText('Amount for Wheat');
  fireEvent.click(screen.getByRole('button', { name: 'Less Wheat' }));
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(1);
  expect(screen.getByRole('button', { name: 'Less Wheat' })).toBeDisabled();
  fireEvent.change(input, { target: { value: '0' } });
  fireEvent.blur(input);
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(1);
  fireEvent.change(input, { target: { value: '2.6' } });
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(3);
});

test('rounds fractional amounts saved by older versions to whole parts', async () => {
  saveState({ enabledFoods: { Wheat: true, Corn: true }, manualAmounts: { Wheat: 2.5, Corn: 0.5 } });
  render(<App />);
  expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(3);
  expect(screen.getByLabelText('Amount for Corn')).toHaveValue(1);
});

test('maximum parts limits the suggestion and resets adjusted amounts', async () => {
  saveState({ enabledFoods: { Wheat: true, 'Peanuts (unsalted)': true }, manualAmounts: { Wheat: 5 } });
  render(<App />);
  const select = await screen.findByLabelText('Maximum parts per ingredient');
  expect(select).toHaveValue('8');
  fireEvent.change(select, { target: { value: '4' } });
  // Adjusted amounts are cleared and the suggestion is recalculated within 4 parts.
  await waitFor(() => {
    ['Wheat', 'Peanuts (unsalted)'].forEach(n => {
      expect(Number(screen.getByLabelText(`Amount for ${n}`).value)).toBeLessThanOrEqual(4);
    });
  });
  expect(screen.queryByText(/you've adjusted the amounts/i)).not.toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('pigeon-food-app-state-v1')).maxParts).toBe(4);
});

test('a higher maximum allows a more precise mix', async () => {
  const selected = byName('Proso Millet (common, broomcorn millet)', 'Lentils', 'Quinoa', 'Safflower', 'Wheat');
  const target = { protein: 14, fat: 3.75, fiber: 4.25 };
  const low = await calculateIdealMix(target, selected, 4);
  const high = await calculateIdealMix(target, selected, 16);
  Object.values(low.foods).forEach(p => expect(p).toBeLessThanOrEqual(4));
  expect(mixScore(high.nutrition, target)).toBeLessThanOrEqual(mixScore(low.nutrition, target));
});

test('prefers a mix with no warnings over one that is closer in total but misses fat', async () => {
  // The old solver suggested 1:4:7:1:8 here, which is 0.85 points over on fat (a warning).
  const selected = byName('Proso Millet (common, broomcorn millet)', 'Lentils', 'Quinoa', 'Safflower', 'Wheat');
  const target = { protein: 14, fat: 3.75, fiber: 4.25 };
  const result = await calculateIdealMix(target, selected, 8);
  ['protein', 'fat', 'fiber'].forEach(key => {
    expect(assessNutrient(key, result.nutrition[key], target[key]).level).toBe('ok');
  });
  expect(mixScore(result.nutrition, target))
    .toBeLessThan(mixScore(mixNutrition(selected, [1, 4, 7, 1, 8]), target));
});

test('merges the old proso millet entries into one', async () => {
  saveState({
    enabledFoods: { 'Golden Proso Millet': true, 'White Proso Millet': false, Wheat: true },
    manualAmounts: { 'Golden Proso Millet': 1, 'White Proso Millet': 2, Wheat: 3 },
  });
  render(<App />);
  expect(await screen.findByLabelText('Amount for Proso Millet (common, broomcorn millet)')).toHaveValue(3);
  const saved = JSON.parse(localStorage.getItem('pigeon-food-app-state-v1'));
  expect(saved.enabledFoods).toEqual({ 'Proso Millet (common, broomcorn millet)': true, Wheat: true });
});

describe('shared links', () => {
  const openLink = recipe => {
    window.history.replaceState(null, '', `/?mix=${encodeShare(recipe)}`);
  };
  afterEach(() => window.history.replaceState(null, '', '/'));

  const sharedRecipe = {
    targets: { protein: 15, fat: 4, fiber: 5 },
    builtInNames: ['Wheat', 'Golden Proso Millet'], // old name, should be migrated
    customFoods: [{ name: 'Friend seed', protein: 12, fat: 4, fiber: 5 }],
    amounts: { Wheat: 2 },
    maxParts: 12,
    batchSize: 500,
    batchUnit: 'g',
  };

  test('opens a shared mix read-only, without touching the saved mix', async () => {
    saveState({ customFoods: [{ name: 'My seed', protein: 10, fat: 3, fiber: 4 }], enabledFoods: { Corn: true } });
    const before = localStorage.getItem('pigeon-food-app-state-v1');
    openLink(sharedRecipe);
    render(<App />);
    expect(await screen.findByText(/you're viewing a shared mix/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Target Protein (%)')).toHaveValue(15);
    expect(screen.getByLabelText('Target Protein (%)')).toBeDisabled();
    expect(await screen.findByLabelText('Amount for Wheat')).toHaveValue(2);
    expect(screen.getByLabelText('Maximum parts per ingredient')).toHaveValue('12');
    expect(screen.getByLabelText('Maximum parts per ingredient')).toBeDisabled();
    expect(screen.getByLabelText('Amount for Wheat')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'More Wheat' })).toBeDisabled();
    expect(screen.getByLabelText('Amount for Proso Millet (common, broomcorn millet)')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount for Friend seed')).toBeInTheDocument();
    expect(screen.queryByLabelText('Amount for Corn')).not.toBeInTheDocument();
    expect(screen.getByLabelText('I want to make')).toHaveValue(500);
    expect(screen.getByLabelText('I want to make')).toBeDisabled();
    expect(screen.queryByLabelText('New food name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start over/i })).not.toBeInTheDocument();
    // Nothing saved, and the link stays in the address bar while viewing.
    expect(localStorage.getItem('pigeon-food-app-state-v1')).toBe(before);
    expect(window.location.search).toMatch(/mix=/);
    expect(screen.getByRole('button', { name: /back to my saved mix/i })).toBeInTheDocument();
  });

  test('customizing makes the shared mix editable and saves it, keeping own custom foods', async () => {
    saveState({ customFoods: [{ name: 'My seed', protein: 10, fat: 3, fiber: 4 }], enabledFoods: { Corn: true } });
    openLink(sharedRecipe);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /customize this mix/i }));
    expect(screen.queryByText(/you're viewing a shared mix/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Target Protein (%)')).toBeEnabled();
    expect(screen.getByText('My seed')).toBeInTheDocument();
    expect(window.location.search).toBe('');
    const saved = JSON.parse(localStorage.getItem('pigeon-food-app-state-v1'));
    expect(saved.protein).toBe(15);
    expect(saved.enabledFoods).toMatchObject({ Wheat: true, 'Friend seed': true, 'My seed': false, Corn: false });
  });

  test('with no saved mix there is only the customize option', async () => {
    openLink(sharedRecipe);
    render(<App />);
    expect(await screen.findByRole('button', { name: /customize this mix/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /back to my saved mix/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/replaces your saved mix/i)).not.toBeInTheDocument();
  });

  test('shows a notice and keeps the saved mix when the link is broken', async () => {
    saveState({ enabledFoods: { Wheat: true } });
    window.history.replaceState(null, '', '/?mix=garbage');
    render(<App />);
    expect(await screen.findByText(/couldn't be read/i)).toBeInTheDocument();
    expect(await screen.findByLabelText('Amount for Wheat')).toBeInTheDocument();
  });

  test('the share button copies a link that reproduces the mix', async () => {
    saveState({
      enabledFoods: { Wheat: true, Corn: true, 'Secret seed': false },
      manualAmounts: { Wheat: 3 },
      customFoods: [{ name: 'Secret seed', protein: 10, fat: 3, fiber: 4 }],
    });
    const writeText = jest.fn().mockResolvedValue();
    Object.assign(navigator, { clipboard: { writeText } });
    render(<App />);
    await screen.findByLabelText('Amount for Wheat');
    fireEvent.click(screen.getByRole('button', { name: /share this mix/i }));
    expect(await screen.findByRole('button', { name: /link copied/i })).toBeInTheDocument();
    const url = new URL(writeText.mock.calls[0][0]);
    const decoded = decodeShare(url.searchParams.get('mix'));
    expect(decoded.builtInNames.sort()).toEqual(['Corn', 'Wheat']);
    expect(decoded.amounts).toEqual({ Wheat: 3 });
    expect(decoded.customFoods).toEqual([]); // unticked custom foods stay private
  });
});
