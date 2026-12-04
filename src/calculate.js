import GLPK from 'glpk.js';
import { NUTRIENT_RULES } from './thresholds';

export const PROTEIN = 'protein';
export const FAT = 'fat';
export const FIBER = 'fiber';
const NUTRIENTS = [PROTEIN, FAT, FIBER];

// How good a mix is, judged the same way as the warnings: each nutrient's miss
// is measured against its own tolerance (NUTRIENT_RULES[n].close), so 1 point
// of fat counts for more than 1 point of fiber. The worst nutrient matters most,
// since one nutrient far off is what makes a mix unsuitable; the total miss
// breaks ties between mixes with the same worst nutrient.
const TIE_BREAK_WEIGHT = 0.1;

// Suggested amounts are in half parts, every food gets at least MIN_PARTS
// (variety), and no food gets more than maxParts.
const PART_STEP = 0.5;
const MIN_PARTS = 1;

// Accept a simpler recipe (whole parts, fewer parts in total) if its score is
// at most this much worse than the best one found.
const SIMPLICITY_TOLERANCE = 0.02;

// Load the solver once and reuse it.
let glpkPromise;
function getGlpk() {
  if (!glpkPromise) glpkPromise = Promise.resolve(GLPK());
  return glpkPromise;
}

export function mixNutrition(foods, amounts) {
  const total = foods.reduce((sum, _, i) => sum + amounts[i], 0);
  const nutrition = { protein: 0, fat: 0, fiber: 0 };
  if (total <= 0) return nutrition;
  foods.forEach((food, i) => {
    NUTRIENTS.forEach(n => { nutrition[n] += food[n] * amounts[i]; });
  });
  NUTRIENTS.forEach(n => { nutrition[n] /= total; });
  return nutrition;
}

export function mixScore(nutrition, ideal) {
  const misses = NUTRIENTS.map(n => Math.abs(nutrition[n] - ideal[n]) / NUTRIENT_RULES[n].close);
  return Math.max(...misses) + TIE_BREAK_WEIGHT * misses.reduce((a, b) => a + b, 0);
}

function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

const roundToStep = n => Math.round(n / PART_STEP) * PART_STEP;
const clampParts = (n, maxParts) => Math.min(maxParts, Math.max(MIN_PARTS, n));

// Improve a recipe by nudging one food at a time by half a part, keeping any
// change that makes the mix better, until no single nudge helps.
function refine(parts, foods, ideal, maxParts) {
  let current = parts.slice();
  let currentScore = mixScore(mixNutrition(foods, current), ideal);
  let improved = true;
  while (improved) {
    improved = false;
    let best = null;
    for (let i = 0; i < current.length; i++) {
      for (const delta of [-PART_STEP, PART_STEP]) {
        const next = clampParts(current[i] + delta, maxParts);
        if (next === current[i]) continue;
        const candidate = current.slice();
        candidate[i] = next;
        const score = mixScore(mixNutrition(foods, candidate), ideal);
        if (score < currentScore - 1e-9 && (!best || score < best.score)) best = { parts: candidate, score };
      }
    }
    if (best) {
      current = best.parts;
      currentScore = best.score;
      improved = true;
    }
  }
  return { parts: current, score: currentScore };
}

// Simpler recipes first: whole parts before half parts, then fewer parts in total.
function simplicity(parts) {
  const halves = parts.filter(p => !Number.isInteger(p)).length;
  return halves * 1000 + parts.reduce((a, b) => a + b, 0);
}

// Turn exact proportions into a recipe in half parts. Tries every scale (the
// largest food at 1 to maxParts parts), rounds, refines each, and keeps the
// simplest recipe that is within SIMPLICITY_TOLERANCE of the best.
function toParts(proportions, foods, ideal, maxParts) {
  const largest = Math.max(...proportions);
  const candidates = [];
  for (let k = MIN_PARTS; k <= maxParts; k += PART_STEP) {
    const start = proportions.map(p => clampParts(roundToStep((p / largest) * k), maxParts));
    candidates.push(refine(start, foods, ideal, maxParts));
  }
  const best = Math.min(...candidates.map(c => c.score));
  const { parts } = candidates
    .filter(c => c.score <= best + SIMPLICITY_TOLERANCE)
    .sort((a, b) => simplicity(a.parts) - simplicity(b.parts))[0];
  if (parts.every(Number.isInteger)) {
    const divisor = parts.reduce((a, b) => gcd(a, b), 0) || 1;
    return parts.map(p => p / divisor);
  }
  return parts;
}

export async function calculateIdealMix(ideal, foods, maxParts) {
  if (foods.length === 0) {
    return { foods: {}, nutrition: { protein: 0, fat: 0, fiber: 0 } };
  }

  const glpk = await getGlpk();

  // Minimize the worst nutrient's miss (relative to its tolerance), plus a small
  // weight on the total miss. `worst` is >= every nutrient's relative miss.
  const problem = {
    name: 'Ideal Food Mix',
    objective: { direction: glpk.GLP_MIN, name: 'mixScore', vars: [{ name: 'worst', coef: 1 }] },
    subjectTo: [],
    bounds: [{ name: 'worst', type: glpk.GLP_LO, lb: 0 }],
  };

  foods.forEach((_, i) => problem.bounds.push({ name: `x${i}`, type: glpk.GLP_LO, lb: 0 }));

  NUTRIENTS.forEach(nutrient => {
    const weight = 1 / NUTRIENT_RULES[nutrient].close;
    problem.bounds.push({ name: `${nutrient}_pos_dev`, type: glpk.GLP_LO, lb: 0 });
    problem.bounds.push({ name: `${nutrient}_neg_dev`, type: glpk.GLP_LO, lb: 0 });
    problem.objective.vars.push({ name: `${nutrient}_pos_dev`, coef: TIE_BREAK_WEIGHT * weight });
    problem.objective.vars.push({ name: `${nutrient}_neg_dev`, coef: TIE_BREAK_WEIGHT * weight });
    problem.subjectTo.push({
      name: `${nutrient}_worst`,
      vars: [
        { name: `${nutrient}_pos_dev`, coef: weight },
        { name: `${nutrient}_neg_dev`, coef: weight },
        { name: 'worst', coef: -1 }
      ],
      bnds: { type: glpk.GLP_UP, lb: 0, ub: 0 }
    });
  });

  problem.subjectTo.push({
    name: 'sumProportions',
    vars: foods.map((_, i) => ({ name: `x${i}`, coef: 1 })),
    bnds: { type: glpk.GLP_FX, lb: 1, ub: 1 }
  });

  // Variety: every selected food must be used. Each food must be at least
  // MIN_PARTS/maxParts of the largest food, so the recipe can always be written
  // with every food at MIN_PARTS or more. `largest` is >= every x_i.
  problem.bounds.push({ name: 'largest', type: glpk.GLP_LO, lb: 0 });
  foods.forEach((_, i) => {
    problem.subjectTo.push({
      name: `largest_ge_x${i}`,
      vars: [{ name: 'largest', coef: 1 }, { name: `x${i}`, coef: -1 }],
      bnds: { type: glpk.GLP_LO, lb: 0 }
    });
    problem.subjectTo.push({
      name: `min_share_x${i}`,
      vars: [{ name: `x${i}`, coef: maxParts / MIN_PARTS }, { name: 'largest', coef: -1 }],
      bnds: { type: glpk.GLP_LO, lb: 0 }
    });
  });

  NUTRIENTS.forEach(nutrient => {
    problem.subjectTo.push({
      name: `${nutrient}_constraint`,
      vars: [
        ...foods.map((food, i) => ({ name: `x${i}`, coef: food[nutrient] })),
        { name: `${nutrient}_pos_dev`, coef: -1 },
        { name: `${nutrient}_neg_dev`, coef: 1 }
      ],
      bnds: { type: glpk.GLP_FX, lb: ideal[nutrient], ub: ideal[nutrient] }
    });
  });

  const result = await glpk.solve(problem, glpk.GLP_MSG_OFF);
  const proportions = foods.map((_, i) => result.result.vars[`x${i}`]);

  const parts = toParts(proportions, foods, ideal, maxParts);

  return {
    foods: foods.reduce((obj, food, i) => {
      obj[food.name] = parts[i];
      return obj;
    }, {}),
    nutrition: mixNutrition(foods, parts)
  };
}
