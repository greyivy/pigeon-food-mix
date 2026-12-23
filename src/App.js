import { useState, useEffect } from 'react';
import './App.css';
import foods from './foods.js';
import { calculateIdealMix, mixNutrition } from './calculate.js';
import { NUTRIENT_RULES, assessNutrient, assessVariety, targetOutsideRange } from './thresholds.js';
import { SHARE_PARAM, decodeShare, encodeShare, shareUrl, urlWithoutShare } from './share.js';

const PIGEON_GUIDE = 'https://www.pigeon.guide';
// The most parts any one food can have in a suggested mix. Higher is more
// precise but harder to measure out.
const DEFAULT_MAX_PARTS = 8;
const MAX_PARTS_OPTIONS = Array.from({ length: 19 }, (_, i) => i + 2); // 2–20
const validMaxParts = n => (MAX_PARTS_OPTIONS.includes(n) ? n : null);
// Amounts are whole parts. Every checked food stays in the mix with at least
// one part; uncheck a food to remove it.
const MIN_MANUAL_AMOUNT = 1;
const roundAmount = n => Math.max(MIN_MANUAL_AMOUNT, Math.round(n));

// Whole-part amounts, from saved data that may have older fractional amounts.
function wholeAmounts(amounts) {
  if (!amounts) return amounts;
  return Object.fromEntries(
    Object.entries(amounts)
      .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
      .map(([name, v]) => [name, roundAmount(v)])
  );
}

// Ideal nutritional percentages
const IDEAL = { protein: 14, fat: 3.75, fiber: 4.25 };
const STORAGE_KEY = 'pigeon-food-app-state-v1';

// Foods that were renamed, so selections saved under the old name carry over.
// Several old names can map to one food; their saved values are combined.
const PROSO = 'Proso Millet (common, broomcorn millet)';
const RENAMED_FOODS = {
  Peanuts: 'Peanuts (unsalted)',
  'Golden Foxtail Millet': 'Golden Foxtail Millet (Italian, German millet)',
  'Golden Millet': PROSO,
  'Golden Proso Millet': PROSO,
  'White Proso Millet': PROSO,
  'Golden Proso Millet (common, broomcorn millet)': PROSO,
  'White Proso Millet (common, broomcorn millet)': PROSO,
  'Red Millet (finger millet, ragi)': PROSO,
};

// combine(a, b) merges the values of two old names that became one food.
function migrateNames(record, combine) {
  if (!record) return record;
  const updated = { ...record };
  Object.entries(RENAMED_FOODS).forEach(([oldName, newName]) => {
    if (oldName in updated) {
      updated[newName] = newName in updated ? combine(updated[newName], updated[oldName]) : updated[oldName];
      delete updated[oldName];
    }
  });
  return updated;
}

const migrateName = name => RENAMED_FOODS[name] ?? name;

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const saved = JSON.parse(raw);
    if (!saved) return { raw: null, saved: null };
    return {
      raw,
      saved: {
        ...saved,
        // Ticked if any of the old foods was; amounts add up.
        enabledFoods: migrateNames(saved.enabledFoods, (a, b) => a || b),
        manualAmounts: wholeAmounts(migrateNames(saved.manualAmounts, (a, b) => a + b)),
      },
    };
  } catch {
    return { raw: null, saved: null };
  }
}

function readShareCode() {
  try {
    return new URLSearchParams(window.location.search).get(SHARE_PARAM);
  } catch {
    return null;
  }
}

// Work out the starting state: a shared link in the URL wins over the
// browser's saved mix. The viewer's own custom foods are kept (unticked), so
// opening someone's link never deletes them.
function loadInitialState() {
  const { raw, saved } = loadSaved();
  const code = readShareCode();
  if (!code) return { initial: saved };

  const recipe = decodeShare(code);
  if (!recipe) return { initial: saved, shareError: true };

  const builtInNames = new Set(foods.map(f => f.name));
  const lower = name => name.toLowerCase();
  const sharedCustoms = recipe.customFoods.filter(f => !builtInNames.has(f.name));
  const sharedCustomNames = new Set(sharedCustoms.map(f => lower(f.name)));
  const ownCustoms = (saved?.customFoods ?? []).filter(f => !sharedCustomNames.has(lower(f.name)));

  const enabledFoods = {};
  foods.forEach(f => { enabledFoods[f.name] = false; });
  ownCustoms.forEach(f => { enabledFoods[f.name] = false; });
  recipe.builtInNames.map(migrateName).forEach(name => {
    if (builtInNames.has(name)) enabledFoods[name] = true;
  });
  sharedCustoms.forEach(f => { enabledFoods[f.name] = true; });

  const manualAmounts = {};
  Object.entries(migrateNames(recipe.amounts, (a, b) => a + b)).forEach(([name, value]) => {
    if (enabledFoods[name]) manualAmounts[name] = roundAmount(value);
  });

  const batchOk = recipe.batch && UNITS[recipe.batch.unit];
  return {
    initial: {
      ...recipe.targets,
      customFoods: [...ownCustoms, ...sharedCustoms],
      enabledFoods,
      manualAmounts,
      batchSize: batchOk ? recipe.batch.size : saved?.batchSize,
      batchUnit: batchOk ? recipe.batch.unit : saved?.batchUnit,
      maxParts: validMaxParts(recipe.maxParts) ?? DEFAULT_MAX_PARTS,
    },
    sharedFrom: { previous: raw },
  };
}

const NUTRIENT_KEYS = ['protein', 'fat', 'fiber'];
const LEVEL_ICONS = { ok: '✓', warning: '!', error: '✕' };
const LEVEL_LABELS = { ok: 'on target', warning: 'warning', error: 'not recommended' };

const fmtPct = n => `${Number(n.toFixed(1))}%`;

function ExternalLink({ href, children }) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

// The address is stored reversed and in pieces, and only put together when
// someone clicks, so it never appears in the page or the code as plain text
// for spam bots to scrape.
const EMAIL_PARTS = ['csimyvi', 'oetsop', 'ten'];
const reveal = part => part.split('').reverse().join('');

function ContactEmail() {
  const [email, setEmail] = useState(null);
  if (!email) {
    return (
      <button
        type="button"
        className="link-button"
        onClick={() => setEmail(`${reveal(EMAIL_PARTS[0])}@${reveal(EMAIL_PARTS[1])}.${reveal(EMAIL_PARTS[2])}`)}
      >
        Show email address
      </button>
    );
  }
  return <>Email me at <a href={`mailto:${email}`}>{email}</a>.</>;
}

function FoodSource({ food }) {
  if (!food.source) return <span className="source-unverified">Not verified</span>;
  const detail = [food.source.table, food.note].filter(Boolean).join('. ');
  return (
    <>
      <a href={food.source.url} target="_blank" rel="noopener noreferrer" title={detail}>{food.source.label}</a>
      {food.note && <span className="source-note">{food.note}</span>}
    </>
  );
}

// Live summary that stays at the top of the screen while there is a mix.
function StatusBar({ result, targets, assessment, varietyIssues }) {
  // Messages start open on wide screens and folded away on phones.
  const [open, setOpen] = useState(() =>
    typeof window === 'undefined' || !window.matchMedia
      ? true
      : window.matchMedia('(min-width: 700px)').matches
  );
  // Nutrient problems first, then variety.
  const issues = [
    ...NUTRIENT_KEYS.filter(key => assessment[key].level !== 'ok').map(key => ({ key, ...assessment[key] })),
    ...varietyIssues,
  ];
  const worst = issues.some(i => i.level === 'error') ? 'error' : issues.length ? 'warning' : 'ok';
  const ingredientCount = Object.values(result.foods).filter(p => p > 0).length;
  const varietyLevel = varietyIssues.length ? 'warning' : 'ok';

  return (
    <div className={`status-bar status-${worst}`} role="status" aria-live="polite">
      <div className="status-row">
        <ul className="status-chips" aria-label="Mix nutrition">
          {NUTRIENT_KEYS.map(key => {
            const { level } = assessment[key];
            return (
              <li key={key} className={`chip chip-${level}`}>
                <span className="chip-icon" aria-hidden="true">{LEVEL_ICONS[level]}</span>
                <span className="chip-label">{NUTRIENT_RULES[key].label}</span>
                <span className="chip-value">{fmtPct(result.nutrition[key])}</span>
                <span className="chip-target">/ {fmtPct(targets[key])}</span>
                <span className="visually-hidden">, {LEVEL_LABELS[level]}</span>
              </li>
            );
          })}
          <li className={`chip chip-${varietyLevel}`}>
            <span className="chip-icon" aria-hidden="true">{LEVEL_ICONS[varietyLevel]}</span>
            <span className="chip-value">{ingredientCount}</span>
            <span className="chip-label">ingredient{ingredientCount === 1 ? '' : 's'}</span>
            <span className="visually-hidden">, {varietyLevel === 'ok' ? 'good variety' : 'low variety'}</span>
          </li>
        </ul>
        <div className="status-actions">
          {issues.length > 0 ? (
            <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen(o => !o)}>
              {open ? 'Hide details' : `${issues.length} issue${issues.length > 1 ? 's' : ''}`}
            </button>
          ) : (
            <span className="status-ok-text">Ideal mix</span>
          )}
          <a href="#step-3" className="status-jump">View mix ↓</a>
        </div>
      </div>
      {open && issues.length > 0 && (
        <ul className="status-messages">
          {issues.map(issue => (
            <li key={issue.key} className={`message message-${issue.level}`}>
              <span aria-hidden="true" className="message-icon">{LEVEL_ICONS[issue.level]}</span>
              <span>
                {issue.message}
                {issue.detail && <span className="message-detail">{issue.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Weight units for the batch calculator. The mix is by weight, so volume
// units (cups, scoops) are deliberately not offered.
const UNITS = {
  g: { label: 'grams (g)', round: n => (n >= 100 ? Math.round(n / 5) * 5 : Math.round(n)) },
  kg: { label: 'kilograms (kg)', round: n => Math.round(n * 1000) / 1000 },
  oz: { label: 'ounces (oz)', round: n => Math.round(n * 10) / 10 },
  lb: { label: 'pounds (lb)', round: n => Math.round(n * 100) / 100 },
};

function ShoppingList({ mix, totalParts, size, unit, onSizeChange, onUnitChange, disabled }) {
  const [copied, setCopied] = useState(false);
  const batch = parseFloat(size);
  const valid = Number.isFinite(batch) && batch > 0;
  const rows = mix.map(([food, parts]) => ({
    food,
    parts,
    amount: valid ? UNITS[unit].round((batch * parts) / totalParts) : null,
  }));

  const copy = async () => {
    const text = [
      `Pigeon seed mix (${batch} ${unit})`,
      ...rows.map(r => `- ${r.food}: ${r.amount} ${unit}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="shopping">
      <div className="batch-controls">
        <label htmlFor="batch-size">I want to make</label>
        <input
          id="batch-size"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={size}
          onChange={e => onSizeChange(e.target.value)}
          disabled={disabled}
        />
        <select aria-label="Unit" value={unit} onChange={e => onUnitChange(e.target.value)} disabled={disabled}>
          {Object.entries(UNITS).map(([key, u]) => <option key={key} value={key}>{u.label}</option>)}
        </select>
      </div>
      {valid ? (
        <>
          <ul className="shopping-list" aria-label="Shopping list">
            {rows.map(r => (
              <li key={r.food}>
                <span className="shopping-food">{r.food}</span>
                <span className="shopping-amount num">{r.amount} {unit}</span>
              </li>
            ))}
          </ul>
          <div className="shopping-actions">
            <span className="fine-print">Amounts are rounded, so they may not add up exactly.</span>
            {navigator.clipboard && (
              <button type="button" className="button-quiet" onClick={copy}>{copied ? 'Copied!' : 'Copy list'}</button>
            )}
          </div>
        </>
      ) : (
        <div className="fine-print">Enter how much mix you want to make.</div>
      )}
    </div>
  );
}

function TargetField({ nutrient, value, target, onChange, disabled }) {
  const rule = NUTRIENT_RULES[nutrient];
  const [low, high] = rule.typical;
  const outside = Number.isFinite(target) ? targetOutsideRange(nutrient, target) : null;
  const id = `target-${nutrient}`;
  return (
    <div className="target-card">
      <label htmlFor={id} className="target-label">{rule.label}</label>
      <div className="target-input-wrap">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={0.25}
          min={0}
          max={100}
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-label={`Target ${rule.label} (%)`}
        />
        <span className="target-suffix">%</span>
      </div>
      <div className="target-hint">Typical {low}–{high}%</div>
      {outside && (
        <div className="target-outside">
          Your target is {outside} the typical range.
          {nutrient === 'protein' && outside === 'above' && ' Up to 18% can suit hens rearing squabs.'}
        </div>
      )}
    </div>
  );
}

function App() {
  // Load from localStorage if available
  const [boot] = useState(loadInitialState);
  const { initial } = boot;
  const [shareError, setShareError] = useState(!!boot.shareError);
  // A shared link opens read-only. Nothing is saved until the viewer chooses
  // to customize it.
  const [viewingShared, setViewingShared] = useState(!!boot.sharedFrom);

  const [protein, setProtein] = useState(initial?.protein ?? IDEAL.protein);
  const [fat, setFat] = useState(initial?.fat ?? IDEAL.fat);
  const [fiber, setFiber] = useState(initial?.fiber ?? IDEAL.fiber);
  const [customFoods, setCustomFoods] = useState(initial?.customFoods ?? []);
  const [enabledFoods, setEnabledFoods] = useState(() => {
    if (initial?.enabledFoods) return initial.enabledFoods;
    const acc = {};
    foods.forEach(food => { acc[food.name] = false; });
    return acc;
  });
  const [search, setSearch] = useState('');
  const [selectedOnly, setSelectedOnly] = useState(!!boot.sharedFrom);
  const [addRow, setAddRow] = useState({ name: '', protein: '', fat: '', fiber: '' });
  const [addRowError, setAddRowError] = useState('');
  const [manualAmounts, setManualAmounts] = useState(initial?.manualAmounts ?? {});
  const [batchSize, setBatchSize] = useState(initial?.batchSize ?? 1);
  const [batchUnit, setBatchUnit] = useState(UNITS[initial?.batchUnit] ? initial.batchUnit : 'kg');
  const [maxParts, setMaxParts] = useState(validMaxParts(initial?.maxParts) ?? DEFAULT_MAX_PARTS);
  const allFoods = [...foods, ...customFoods];
  const isCustom = name => customFoods.some(f => f.name === name);

  // Targets are kept as typed so a field can be cleared while editing.
  const targets = { protein: parseFloat(protein), fat: parseFloat(fat), fiber: parseFloat(fiber) };
  const targetsValid = Object.values(targets).every(Number.isFinite);

  const selectedCount = allFoods.filter(f => enabledFoods[f.name]).length;

  // Filter foods by search and the "selected only" toggle
  const filteredFoods = allFoods.filter(f =>
    f.name.toLowerCase().includes(search.toLowerCase()) && (!selectedOnly || enabledFoods[f.name])
  );

  // Ideal mix result
  const [result, setResult] = useState({ foods: {}, nutrition: { protein: 0, fat: 0, fiber: 0 } });

  // Calculate ideal mix result, then apply any manual amounts on top of it
  useEffect(() => {
    if (!targetsValid) return;
    let cancelled = false;
    async function fetchResult() {
      const foodsList = allFoods.filter((food) => enabledFoods[food.name]);
      let calculated;
      try {
        calculated = await calculateIdealMix(targets, foodsList, maxParts);
      } catch (err) {
        // Keep showing the last mix rather than crashing.
        console.error('Could not calculate the mix', err);
        return;
      }
      if (cancelled) return;
      if (Object.keys(manualAmounts).length === 0) {
        setResult(calculated);
        return;
      }
      const amounts = foodsList.map(food => manualAmounts[food.name] ?? calculated.foods[food.name] ?? 0);
      setResult({
        foods: foodsList.reduce((obj, food, i) => {
          obj[food.name] = amounts[i];
          return obj;
        }, {}),
        nutrition: mixNutrition(foodsList, amounts)
      });
    }
    fetchResult();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [protein, fat, fiber, enabledFoods, customFoods, manualAmounts, maxParts]);

  // Make sure every custom food has an enabled/disabled entry
  useEffect(() => {
    setEnabledFoods((prev) => {
      const missing = customFoods.filter(f => !(f.name in prev));
      if (missing.length === 0) return prev;
      const updated = { ...prev };
      missing.forEach(f => { updated[f.name] = true; });
      return updated;
    });
  }, [customFoods]);

  // Manual amounts only make sense for the settings they were entered for,
  // so clear them whenever the user changes targets or ingredients.
  const clearManualAmounts = () => setManualAmounts({});

  const handleTargetChange = (setter) => (e) => {
    setter(e.target.value);
    clearManualAmounts();
  };

  const toggleFood = (name, checked) => {
    setEnabledFoods({ ...enabledFoods, [name]: checked });
    clearManualAmounts();
  };

  const setAmount = (name, value) => {
    let val = Number(value);
    if (!Number.isFinite(val)) val = MIN_MANUAL_AMOUNT;
    setManualAmounts(prev => ({ ...prev, [name]: roundAmount(val) }));
  };

  const hasMix = Object.values(result.foods).some(amount => amount > 0);
  const totalParts = Object.values(result.foods).reduce((a, b) => a + b, 0);
  const assessment = NUTRIENT_KEYS.reduce((acc, key) => {
    acc[key] = hasMix && targetsValid
      ? assessNutrient(key, result.nutrition[key], targets[key])
      : { level: 'ok', message: '' };
    return acc;
  }, {});
  const varietyIssues = hasMix ? assessVariety(result.foods) : [];

  // Persist to localStorage on any relevant state change (not while viewing
  // someone else's shared mix).
  useEffect(() => {
    if (viewingShared) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        protein,
        fat,
        fiber,
        customFoods,
        enabledFoods,
        manualAmounts,
        batchSize,
        batchUnit,
        maxParts
      })
    );
  }, [viewingShared, protein, fat, fiber, customFoods, enabledFoods, manualAmounts, batchSize, batchUnit, maxParts]);

  // Set document title
  useEffect(() => {
    document.title = 'Pigeon Food Mix Calculator';
  }, []);

  // A broken share link: drop it from the address bar so a reload shows the saved mix.
  useEffect(() => {
    if (!boot.shareError) return;
    try {
      window.history.replaceState(null, '', urlWithoutShare());
    } catch {
      // Not important if this fails.
    }
  }, [boot.shareError]);

  const hasSavedMix = !!boot.sharedFrom?.previous;

  // Make the shared mix the viewer's own. It is saved from now on (replacing
  // any saved mix), and the link is removed from the address bar.
  const customizeSharedMix = () => {
    setViewingShared(false);
    setSelectedOnly(false);
    try {
      window.history.replaceState(null, '', urlWithoutShare());
    } catch {
      // Not important if this fails.
    }
  };

  // Leave the shared mix untouched and reload the viewer's saved one.
  const backToSavedMix = () => {
    window.location.replace(urlWithoutShare());
  };

  const [shareState, setShareState] = useState({ status: 'idle', url: '' });

  const handleShare = async () => {
    const enabled = name => !!enabledFoods[name];
    const code = encodeShare({
      targets,
      builtInNames: foods.filter(f => enabled(f.name)).map(f => f.name),
      customFoods: customFoods.filter(f => enabled(f.name)),
      amounts: Object.fromEntries(Object.entries(manualAmounts).filter(([name]) => enabled(name))),
      batchSize,
      batchUnit,
      maxParts,
    });
    const url = shareUrl(code);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Pigeon food mix', url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareState({ status: 'copied', url });
      setTimeout(() => setShareState(s => (s.status === 'copied' ? { status: 'idle', url: '' } : s)), 2500);
    } catch {
      setShareState({ status: 'manual', url });
    }
  };

  // Add a custom food
  const handleAddRow = (e) => {
    e.preventDefault();
    const { name } = addRow;
    const values = [addRow.protein, addRow.fat, addRow.fiber].map(v => (v === '' ? NaN : Number(v)));
    if (!name.trim() || !values.every(Number.isFinite)) {
      setAddRowError('Please fill all fields with valid values.');
      return;
    }
    if (values.some(v => v < 0 || v > 100)) {
      setAddRowError('Protein, fat and fiber must each be between 0 and 100%.');
      return;
    }
    if (values.reduce((a, b) => a + b, 0) > 100) {
      setAddRowError('Protein, fat and fiber together cannot be more than 100%.');
      return;
    }
    if (allFoods.some(f => f.name.toLowerCase() === name.trim().toLowerCase())) {
      setAddRowError('A food with this name already exists.');
      return;
    }
    const newFood = {
      name: name.trim(),
      protein: values[0],
      fat: values[1],
      fiber: values[2]
    };
    setCustomFoods([...customFoods, newFood]);
    setEnabledFoods({ ...enabledFoods, [newFood.name]: true });
    setAddRow({ name: '', protein: '', fat: '', fiber: '' });
    setAddRowError('');
    clearManualAmounts();
  };

  // Remove a custom food
  const handleDeleteCustom = (name) => {
    setCustomFoods(customFoods.filter(f => f.name !== name));
    clearManualAmounts();
    setEnabledFoods(prev => {
      const updated = { ...prev };
      delete updated[name];
      return updated;
    });
  };

  // Reset all state to default
  const handleReset = () => {
    if (!window.confirm('Start over? This clears your targets, selected foods and custom foods.')) return;
    setProtein(IDEAL.protein);
    setFat(IDEAL.fat);
    setFiber(IDEAL.fiber);
    setCustomFoods([]);
    setAddRow({ name: '', protein: '', fat: '', fiber: '' });
    setAddRowError('');
    setSearch('');
    setSelectedOnly(false);
    setEnabledFoods(foods.reduce((acc, food) => {
      acc[food.name] = false;
      return acc;
    }, {}));
    setManualAmounts({});
    setMaxParts(DEFAULT_MAX_PARTS);
    localStorage.removeItem(STORAGE_KEY);
  };

  const addRowComplete = addRow.name && addRow.protein && addRow.fat && addRow.fiber;

  return (
    <div className="page">
      {/* Everything pinned to the top of the screen. */}
      {(viewingShared || (hasMix && targetsValid)) && (
        <div className="sticky-top">
          {viewingShared && (
            <div className="share-viewing" role="status">
              <span className="share-notice-icon" aria-hidden="true">🔗</span>
              <div className="share-notice-text">
                <b>You're viewing a shared mix.</b> It's read-only, so nothing here is saved.
              </div>
              <div className="share-notice-actions">
                <button type="button" className="button-small" onClick={customizeSharedMix}>
                  Customize this mix
                  {hasSavedMix && <span className="button-subtext">Replaces your saved mix</span>}
                </button>
                {hasSavedMix && (
                  <button type="button" className="button-quiet" onClick={backToSavedMix}>Back to my saved mix</button>
                )}
              </div>
            </div>
          )}
          {hasMix && targetsValid && <StatusBar result={result} targets={targets} assessment={assessment} varietyIssues={varietyIssues} />}
        </div>
      )}

      <main className="App">
        <header className="site-header">
          <h1><span aria-hidden="true">🕊️</span> Pigeon Food Mix Calculator</h1>
          <p className="tagline">Build a balanced seed mix from the grains and seeds you can get.</p>
          <p className="tagline-small">
            New to pigeon care? Start at <ExternalLink href={PIGEON_GUIDE}>pigeon.guide</ExternalLink>.
          </p>
        </header>

        {shareError && (
          <div className="share-notice share-notice-error" role="alert">
            <span className="share-notice-text">
              <b>This share link couldn't be read,</b> so your saved mix is shown instead.
            </span>
            <button type="button" className="link-button" onClick={() => setShareError(false)}>Dismiss</button>
          </div>
        )}

        {/* Step 1: Desired Nutrition */}
        <section className="card" aria-labelledby="step-1-heading" id="step-1">
          <h2 id="step-1-heading"><span className="step-number">1</span> Set your targets</h2>
          <p className="lead">
            Enter the protein, fat and fiber you want in the finished mix. All percentages are by weight, not by volume.
          </p>
          <div className="target-grid">
            <TargetField nutrient="protein" value={protein} target={targets.protein} onChange={handleTargetChange(setProtein)} disabled={viewingShared} />
            <TargetField nutrient="fat" value={fat} target={targets.fat} onChange={handleTargetChange(setFat)} disabled={viewingShared} />
            <TargetField nutrient="fiber" value={fiber} target={targets.fiber} onChange={handleTargetChange(setFiber)} disabled={viewingShared} />
          </div>
          <details className="notes">
            <summary>About these numbers</summary>
            <div className="notes-body">
              <p><b>Protein:</b> 13–15% is typical for most pigeons. Too low can cause poor growth; too high can stress kidneys.
                Some breeders use up to 18% for actively breeding hens, based on a{' '}
                <ExternalLink href="https://www.researchgate.net/publication/248626757_Nutrition_of_the_domestic_pigeon_Columba_livia_domestica">study from the Laboratory of Animal Nutrition in Belgium</ExternalLink>.
                That study found 18% optimal for parents rearing squabs, and other research suggests 12–18% is the general range.
                Unless your pigeon is a rearing hen, 18% is likely too high—excess protein can stress internal organs.</p>
              <p><b>Fat:</b> 2.5–5% is a good range. Too much can cause obesity; too little can reduce energy.
                There’s less research on optimal fat, but the same study notes that crop milk for squabs in their first week contains 9–13% fat,
                the highest fat intake of their lives. Most commercial pigeon feeds (“all rounders” like{' '}
                <ExternalLink href="https://www.chewy.com/versele-laga-classic-pigeon-food/dp/259128">VL Classic</ExternalLink>,{' '}
                <ExternalLink href="https://dmfnaturecenter.com/product/breeder-pigeon-mix-15/">Des Moines</ExternalLink>,{' '}
                <ExternalLink href="https://www.aejames.com/products/pigeon-feeds/all-round/countrywide-all-rounder/">Country Wide</ExternalLink>) have 2.5–5% crude fat.</p>
              <p><b>Fiber:</b> 2.5–6% is usually fine. There aren’t many studies focused on fiber, but commercial mixes usually fall in this range.
                Fiber is more forgiving, so a bit above or below is generally fine.</p>
              <p><b>Special cases:</b> You might want higher fat for outdoor birds in harsh winters or for rehabilitating emaciated rescues.
                For indoor or mild-climate birds with plenty of food, the ranges above are a good baseline.</p>
              <p><ExternalLink href={`${PIGEON_GUIDE}/diet`}>More on pigeon diet from pigeon.guide</ExternalLink></p>
            </div>
          </details>
        </section>

        {/* Step 2: Choose Ingredients */}
        <section className="card" aria-labelledby="step-2-heading" id="step-2">
          <h2 id="step-2-heading"><span className="step-number">2</span> Choose ingredients</h2>
          <p className="lead">
            Tick the foods you want in your mix. Every food you tick will be used, so choose a good variety.
            We recommend seeing what your pigeons will willingly eat, and over time removing ingredients they never touch.
          </p>
          <p className="fine-print">
            Values are by weight, with fiber as crude fiber (as on feed labels), from{' '}
            <ExternalLink href="https://www.feedipedia.org/">Feedipedia</ExternalLink> where available.
            Not sure what's safe to feed? See the <ExternalLink href={`${PIGEON_GUIDE}/diet`}>pigeon.guide diet page</ExternalLink>.
          </p>

          <div className="food-toolbar">
            <input
              className="search"
              type="search"
              placeholder="Search foods…"
              aria-label="Search foods"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <label className="toggle">
              <input type="checkbox" checked={selectedOnly} onChange={e => setSelectedOnly(e.target.checked)} />
              Selected only
            </label>
            <span className="selected-count">{selectedCount} selected</span>
          </div>

          <fieldset className="plain-fieldset" disabled={viewingShared}>
          <div className="food-list-wrap">
            <div className="food-row food-head" aria-hidden="true">
              <span />
              <span>Food</span>
              <span className="num">Protein</span>
              <span className="num">Fat</span>
              <span className="num">Fiber</span>
              <span>Source</span>
            </div>
            <ul className="food-list" aria-label="Foods">
              {filteredFoods.map(food => {
                const checked = !!enabledFoods[food.name];
                return (
                  <li key={food.name} className={`food-row${checked ? ' is-selected' : ''}`}>
                    <label className="food-pick">
                      <input type="checkbox" checked={checked} onChange={e => toggleFood(food.name, e.target.checked)} />
                      <span className="food-name">{food.name}</span>
                      <span className="food-nums">
                        <span className="num" data-label="Protein">{food.protein}%</span>
                        <span className="num" data-label="Fat">{food.fat}%</span>
                        <span className="num" data-label="Fiber">{food.fiber}%</span>
                      </span>
                    </label>
                    <span className="food-source">
                      {/* Custom foods are the user's own, so they get a Delete button instead of a source. */}
                      {isCustom(food.name) ? (
                        <button type="button" onClick={() => handleDeleteCustom(food.name)} className="button-small button-danger">Delete</button>
                      ) : (
                        <FoodSource food={food} />
                      )}
                    </span>
                  </li>
                );
              })}
              {filteredFoods.length === 0 && (
                <li className="food-empty">No foods match your search.</li>
              )}
            </ul>
            {!viewingShared && (
              <form className="food-row add-row" onSubmit={handleAddRow} aria-label="Add your own food">
              <span className="add-plus" aria-hidden="true">+</span>
              <input
                type="text"
                placeholder="Add your own food"
                aria-label="New food name"
                value={addRow.name}
                onChange={e => setAddRow({ ...addRow, name: e.target.value })}
                maxLength={32}
              />
              {['protein', 'fat', 'fiber'].map(key => (
                <input
                  key={key}
                  type="number"
                  className="num"
                  placeholder={`${NUTRIENT_RULES[key].label} %`}
                  aria-label={`New food ${NUTRIENT_RULES[key].label} (%)`}
                  value={addRow[key]}
                  onChange={e => setAddRow({ ...addRow, [key]: e.target.value })}
                  min={0}
                  max={100}
                  step={0.01}
                  inputMode="decimal"
                />
              ))}
              <button type="submit" className="button-small" disabled={!addRowComplete}>Add</button>
            </form>
            )}
          </div>
          </fieldset>
          {addRowError && <div className="message message-error" role="alert">{addRowError}</div>}
        </section>

        {/* Step 3: Mix Food */}
        <section className="card" aria-labelledby="step-3-heading" id="step-3">
          <h2 id="step-3-heading"><span className="step-number">3</span> Your mix</h2>
          <p className="lead">
            The result below shows the best mix (by <b>weight</b>) to match your target. All percentages are by weight, not by volume.
          </p>
          <p className="fine-print">
            The calculator only looks at the numbers, though, so the result may not suit what your pigeons actually eat,
            what you can buy, or other practical concerns. Some ingredients, such as filler seeds like red milo, may end up
            in larger amounts than you'd like. Adjust the amounts below or change your ingredient selection until the mix makes sense for your birds.
          </p>

          {!hasMix ? (
            <div className="result-empty">No mix to show yet. Select or add foods to see a result.</div>
          ) : (
            <>
              {Object.keys(manualAmounts).length > 0 && !viewingShared && (
                <div className="adjusted-note" role="note">
                  <span className="adjusted-icon" aria-hidden="true">✏️</span>
                  <span className="adjusted-text">
                    <b>You've adjusted the amounts.</b> The nutrition below reflects your changes.
                  </span>
                  <button type="button" className="button-small" onClick={clearManualAmounts}>Reset to suggested mix</button>
                </div>
              )}
              <fieldset className="plain-fieldset" disabled={viewingShared}>
              <ul className="mix-list" aria-label="Mix amounts">
                {Object.entries(result.foods).map(([food, amount]) => {
                  const value = manualAmounts[food] ?? amount;
                  const share = totalParts > 0 ? (amount / totalParts) * 100 : 0;
                  return (
                    <li key={food} className="mix-row">
                      <span className="mix-name">{food}</span>
                      <span className="mix-share" title={`${fmtPct(share)} of the mix by weight`}>
                        <span className="mix-bar"><span className="mix-bar-fill" style={{ width: `${share}%` }} /></span>
                        <span className="mix-share-label">{Math.round(share)}%</span>
                      </span>
                      <span className="stepper">
                        <button
                          type="button"
                          aria-label={`Less ${food}`}
                          onClick={() => setAmount(food, value - 1)}
                          disabled={value <= MIN_MANUAL_AMOUNT}
                        >−</button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_MANUAL_AMOUNT}
                          step={1}
                          value={roundAmount(value)}
                          onChange={e => {
                            // Accept valid amounts as they're typed; anything below the
                            // minimum is corrected when the field loses focus.
                            const val = Number(e.target.value);
                            if (e.target.value !== '' && Number.isFinite(val) && val >= MIN_MANUAL_AMOUNT) setAmount(food, val);
                          }}
                          onBlur={e => {
                            const val = Number(e.target.value);
                            if (e.target.value === '' || !Number.isFinite(val) || val < MIN_MANUAL_AMOUNT) {
                              e.target.value = String(MIN_MANUAL_AMOUNT);
                              setAmount(food, MIN_MANUAL_AMOUNT);
                            }
                          }}
                          aria-label={`Amount for ${food}`}
                        />
                        <button type="button" aria-label={`More ${food}`} onClick={() => setAmount(food, value + 1)}>+</button>
                        <span className="stepper-unit">part{value !== 1 && 's'}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              </fieldset>

              <div className="max-parts">
                <label htmlFor="max-parts">Maximum parts per ingredient</label>
                <select
                  id="max-parts"
                  value={maxParts}
                  disabled={viewingShared}
                  onChange={e => {
                    setMaxParts(Number(e.target.value));
                    clearManualAmounts();
                  }}
                >
                  {MAX_PARTS_OPTIONS.map(n => (
                    <option key={n} value={n}>{n}{n === DEFAULT_MAX_PARTS ? ' (suggested)' : ''}</option>
                  ))}
                </select>
                <p className="fine-print">
                  A higher number gives a more precise mix, but lets a few ingredients make up most of it and can be harder to measure out.
                  A lower number keeps more variety. We suggest leaving this at {DEFAULT_MAX_PARTS}.
                  Changing it resets any amounts you've adjusted.
                </p>
              </div>

              <h3>Nutrition</h3>
              <div className="compare" role="table" aria-label="Nutrition comparison">
                <div className="compare-row compare-head" role="row">
                  <span role="columnheader">Nutrient</span>
                  <span role="columnheader" className="num">Target</span>
                  <span role="columnheader" className="num">Mix</span>
                  <span role="columnheader" className="num">Difference</span>
                </div>
                {NUTRIENT_KEYS.map(key => {
                  const diff = result.nutrition[key] - targets[key];
                  const level = assessment[key].level;
                  return (
                    <div className="compare-row" role="row" key={key}>
                      <span role="cell">{NUTRIENT_RULES[key].label}</span>
                      <span role="cell" className="num">{fmtPct(targets[key])}</span>
                      <span role="cell" className="num strong">{fmtPct(result.nutrition[key])}</span>
                      <span role="cell" className={`num diff diff-${level}`}>
                        <span aria-hidden="true">{LEVEL_ICONS[level]} </span>
                        {Math.abs(diff) < 0.05 ? '0.0' : `${diff > 0 ? '+' : ''}${diff.toFixed(1)}`} pts
                        <span className="visually-hidden">, {LEVEL_LABELS[level]}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="callout callout-important">
                <span className="callout-icon" aria-hidden="true">⚠️</span>
                <div>
                  <b>Not all nutrients are represented here.</b> This calculator only balances protein, fat and fiber.
                  It doesn't account for micronutrients such as vitamins, minerals and amino acids. A diverse diet should be
                  prioritized for long-term health and wellbeing.
                  See <ExternalLink href={`${PIGEON_GUIDE}/diet`}>pigeon.guide</ExternalLink> for more on a balanced pigeon diet.
                </div>
              </div>
            </>
          )}

          <div className="callout callout-important">
            <span className="callout-icon" aria-hidden="true">⚠️</span>
            <div>
              <b>Seeds don't provide enough calcium or vitamin D3.</b> Pigeons need calcium for strong bones and eggshells,
              and vitamin D3 to absorb that calcium. They make D3 from <b>UVB light</b> (unfiltered sunlight, or a{' '}
              <ExternalLink href={`${PIGEON_GUIDE}/uv-lighting`}>bird UVB lamp</ExternalLink>{' '}
              for indoor birds), or can get it from a supplement. Without enough of both, birds can develop weak bones,
              egg-laying problems and other illnesses. Offer pigeon grit with a calcium source alongside this mix.{' '}
              <ExternalLink href={`${PIGEON_GUIDE}/grit`}>Learn about grit, calcium and supplements on pigeon.guide</ExternalLink>.
            </div>
          </div>

          {shareState.status === 'manual' && (
            <div className="share-manual">
              <label htmlFor="share-link">Copy this link to share your mix:</label>
              <input id="share-link" type="text" readOnly value={shareState.url} onFocus={e => e.target.select()} />
            </div>
          )}
          <div className="card-footer">
            {!viewingShared && (
              <button type="button" onClick={handleReset} className="button-quiet">Start over</button>
            )}
            <button type="button" onClick={handleShare} className="button-small" disabled={!hasMix || !targetsValid}>
              {shareState.status === 'copied' ? 'Link copied!' : 'Share this mix'}
            </button>
          </div>
        </section>

        {/* Step 4: Make the mix */}
        <section className="card" aria-labelledby="step-4-heading" id="step-4">
          <h2 id="step-4-heading"><span className="step-number">4</span> Make your mix</h2>
          {hasMix ? (
            <>
              <p className="lead">Choose how much to make, and we'll work out how much of each ingredient to weigh out.</p>
              <ShoppingList
                mix={Object.entries(result.foods)}
                totalParts={totalParts}
                size={batchSize}
                unit={batchUnit}
                onSizeChange={setBatchSize}
                disabled={viewingShared}
                onUnitChange={setBatchUnit}
              />
            </>
          ) : (
            <p className="lead">Once you have a mix, you'll get a shopping list for the amount you want to make here.</p>
          )}
          <h3>Steps</h3>
          <ol className="how-to">
            <li><b>Source your ingredients.</b> Most pigeon foods can be found at feed stores, pet shops, or online. Look for high-quality, clean grains and seeds. Specialty items may be available from bird supply retailers.</li>
            <li><b>Weigh out each ingredient</b> using the list above. Measure by weight, not by volume: a cup of peas weighs much more than a cup of millet.</li>
            <li><b>Mix thoroughly</b> in a large container or bucket. Store in a cool, dry place.</li>
            <li><b>Watch what gets eaten.</b> Over time, drop ingredients your pigeons never touch and recalculate.</li>
          </ol>
          <p className="fine-print">Always check ingredients for freshness and quality!</p>
        </section>

        <footer className="site-footer">
          Questions? Comments? Concerns? <ContactEmail />
        </footer>
      </main>
    </div>
  );
}

export default App;
