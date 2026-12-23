// Encode a recipe into a compact URL parameter and read it back.
//
// The link carries only the recipe: targets, the ticked foods, the ticked
// custom foods (with their values), any adjusted amounts, and the batch size.
// Unticked custom foods stay private to the person sharing.
//
// Format (version 1), as JSON then base64url:
//   { v: 1, t: [protein, fat, fiber], f: [built-in food names],
//     c: [[name, protein, fat, fiber], ...], a: { name: parts }, b: [size, unit],
//     m: maximum parts per ingredient }

export const SHARE_PARAM = 'mix';
const VERSION = 1;
const MAX_NAME_LENGTH = 64;
const MAX_FOODS = 200;

const toBase64Url = text =>
  btoa(unescape(encodeURIComponent(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromBase64Url = code => {
  const base64 = code.replace(/-/g, '+').replace(/_/g, '/');
  return decodeURIComponent(escape(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))));
};

const isPercent = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
const isName = s => typeof s === 'string' && s.trim().length > 0 && s.length <= MAX_NAME_LENGTH;

export function encodeShare({ targets, builtInNames, customFoods, amounts, batchSize, batchUnit, maxParts }) {
  const payload = {
    v: VERSION,
    t: [targets.protein, targets.fat, targets.fiber],
    f: builtInNames,
    c: customFoods.map(f => [f.name, f.protein, f.fat, f.fiber]),
  };
  if (Object.keys(amounts).length > 0) payload.a = amounts;
  const size = parseFloat(batchSize);
  if (Number.isFinite(size) && size > 0) payload.b = [size, batchUnit];
  if (Number.isInteger(maxParts)) payload.m = maxParts;
  return toBase64Url(JSON.stringify(payload));
}

// Returns the recipe, or null if the link is missing, damaged or from an
// unknown version. Anything that doesn't look valid is dropped.
export function decodeShare(code) {
  if (typeof code !== 'string' || code.length === 0) return null;
  let data;
  try {
    data = JSON.parse(fromBase64Url(code));
  } catch {
    return null;
  }
  if (!data || data.v !== VERSION || !Array.isArray(data.t) || data.t.length !== 3 || !data.t.every(isPercent)) {
    return null;
  }

  const builtInNames = (Array.isArray(data.f) ? data.f : []).filter(isName).slice(0, MAX_FOODS);

  const customFoods = (Array.isArray(data.c) ? data.c : [])
    .filter(c => Array.isArray(c) && c.length === 4 && isName(c[0]) && c.slice(1).every(isPercent)
      && c[1] + c[2] + c[3] <= 100)
    .slice(0, MAX_FOODS)
    .map(([name, protein, fat, fiber]) => ({ name: name.trim(), protein, fat, fiber }));

  const amounts = {};
  if (data.a && typeof data.a === 'object' && !Array.isArray(data.a)) {
    Object.entries(data.a).slice(0, MAX_FOODS).forEach(([name, value]) => {
      if (isName(name) && typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1000) {
        amounts[name] = value;
      }
    });
  }

  let batch = null;
  if (Array.isArray(data.b) && typeof data.b[0] === 'number' && Number.isFinite(data.b[0]) && data.b[0] > 0
    && typeof data.b[1] === 'string') {
    batch = { size: data.b[0], unit: data.b[1] };
  }

  return {
    targets: { protein: data.t[0], fat: data.t[1], fiber: data.t[2] },
    builtInNames,
    customFoods,
    amounts,
    batch,
    maxParts: Number.isInteger(data.m) && data.m > 0 && data.m <= 100 ? data.m : null,
  };
}

// Links are built from whatever address the app is running at, so they work
// wherever it's hosted (any domain, folder or other query parameters).
export function shareUrl(code, href = window.location.href) {
  const url = new URL(href);
  url.hash = '';
  url.searchParams.set(SHARE_PARAM, code);
  return url.toString();
}

// The current address without the share parameter (other parameters and the
// path are kept).
export function urlWithoutShare(href = window.location.href) {
  const url = new URL(href);
  url.searchParams.delete(SHARE_PARAM);
  return url.toString();
}
