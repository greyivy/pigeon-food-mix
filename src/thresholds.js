// Per-nutrient guidance. All values are percentage points of the mix by weight.
//
// typical: the range recommended for most pigeons (see the notes in Step 1).
// close:   how far the result may be from the user's target and still count as a match.
// far:     beyond this the mix is not recommended.
//
// high/low: why it matters when the mix comes out too high or too low
//           (from the "About these numbers" notes in Step 1).
//
// Tolerances scale with how forgiving each nutrient is: protein and fat have
// narrow ranges, so small misses matter; fiber is more flexible.
export const NUTRIENT_RULES = {
  protein: {
    label: 'Protein', typical: [13, 15], close: 1, far: 3,
    high: 'Too much protein can stress the kidneys and other organs. Up to 18% can suit hens rearing squabs, but is likely too high for other pigeons.',
    low: 'Too little protein can cause poor growth and condition.',
  },
  fat: {
    label: 'Fat', typical: [2.5, 5], close: 0.75, far: 2,
    high: 'Too much fat can lead to obesity. Extra fat can suit outdoor birds in harsh winters or underweight rescues.',
    low: 'Too little fat can leave birds short on energy.',
  },
  fiber: {
    label: 'Fiber', typical: [2.5, 6], close: 1.5, far: 3,
    high: 'Fiber is the most forgiving nutrient, but very high fiber can affect digestion.',
    low: 'Fiber is the most forgiving nutrient, but very low fiber can affect digestion.',
  },
};

// Small slack so rounding (e.g. 4.97 vs 5) doesn't trigger warnings.
const SLACK = 0.05;

const fmt = n => `${Number(n.toFixed(2))}%`;

export function isInTypicalRange(key, value) {
  const [low, high] = NUTRIENT_RULES[key].typical;
  return value >= low - SLACK && value <= high + SLACK;
}

// Where a target sits relative to the typical range: 'below', 'above' or null.
export function targetOutsideRange(key, target) {
  const [low, high] = NUTRIENT_RULES[key].typical;
  if (target < low - SLACK) return 'below';
  if (target > high + SLACK) return 'above';
  return null;
}

// Assess one nutrient of a mix against the user's target.
// Returns { level: 'ok' | 'warning' | 'error', message, detail? }, where detail
// explains why the miss matters for that nutrient and direction.
export function assessNutrient(key, value, target) {
  const rule = NUTRIENT_RULES[key];
  const [low, high] = rule.typical;
  const diff = Math.abs(value - target);
  const compare = `(${fmt(value)} vs your target of ${fmt(target)})`;

  const tooHigh = value > target;

  if (diff > rule.far + SLACK) {
    return {
      level: 'error',
      message: `${rule.label} is more than ${rule.far} percentage points ${tooHigh ? 'above' : 'below'} your target ${compare}. This mix is not recommended.`,
      detail: tooHigh ? rule.high : rule.low,
    };
  }
  if (diff > rule.close + SLACK) {
    return {
      level: 'warning',
      message: `${rule.label} is more than ${rule.close} percentage point${rule.close === 1 ? '' : 's'} ${tooHigh ? 'above' : 'below'} your target ${compare}.`,
      detail: tooHigh ? rule.high : rule.low,
    };
  }
  // Close to the target, but if the target was within the typical range and the
  // result slipped outside it, point that out.
  if (isInTypicalRange(key, target) && !isInTypicalRange(key, value)) {
    return {
      level: 'warning',
      message: `${rule.label} is close to your target but ${value > high ? 'above' : 'below'} the typical ${low}–${high}% range (${fmt(value)}).`,
      detail: value > high ? rule.high : rule.low,
    };
  }
  return { level: 'ok', message: '' };
}

// Variety checks. A seed mix should have a good spread of ingredients, so warn
// when one food is more than half the mix or there are only a few foods.
export const VARIETY_RULES = {
  maxShare: 0.5,       // warn when one food is more than this share of the mix
  minIngredients: 5,   // warn when the mix has fewer ingredients than this
};

const VARIETY_HINT = 'Different seeds provide different vitamins, minerals and amino acids, so a varied mix covers more of what pigeons need. Try adding more ingredients.';

// amounts: { food name: parts }. Returns a list of
// { key, level: 'warning', message, detail }; empty when the mix is varied enough.
export function assessVariety(amounts) {
  const entries = Object.entries(amounts).filter(([, parts]) => parts > 0);
  const total = entries.reduce((sum, [, parts]) => sum + parts, 0);
  if (total <= 0) return [];
  const issues = [];

  if (entries.length < VARIETY_RULES.minIngredients) {
    issues.push({
      key: 'variety-count',
      level: 'warning',
      message: `Your mix has only ${entries.length} ingredient${entries.length === 1 ? '' : 's'}.`,
      detail: VARIETY_HINT,
    });
  }

  entries.forEach(([name, parts]) => {
    const share = parts / total;
    if (share > VARIETY_RULES.maxShare + 1e-9) {
      issues.push({
        key: `variety-share-${name}`,
        level: 'warning',
        message: `${name} is more than half of the mix (${Math.round(share * 100)}%).`,
        detail: VARIETY_HINT,
      });
    }
  });

  return issues;
}
