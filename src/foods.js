// Ingredient nutrition, as % of the food by weight ("as fed").
//
// Values come from Feedipedia (https://www.feedipedia.org/) wherever possible.
// Feedipedia reports protein (CP), fat (ether extract, EE) and fiber (crude
// fibre, CF) as % of dry matter (DM), so they are converted here:
//   as fed % = value % DM × DM % / 100
// Fiber is crude fibre, the same measure printed on feed labels.
//
// Each Feedipedia entry keeps the page's own numbers so it can be checked
// against the source. A food with no `source` is shown as "Not verified".

const round1 = n => Math.round(n * 10) / 10;

function feedipedia(name, node, table, { dm, cp, ee, cf }, note) {
  return {
    name,
    protein: round1((cp * dm) / 100),
    fat: round1((ee * dm) / 100),
    fiber: round1((cf * dm) / 100),
    source: { label: 'Feedipedia', url: `https://www.feedipedia.org/node/${node}`, table },
    ...(note ? { note } : {}),
  };
}

const PEA = [264, 'Pea seeds', { dm: 86.5, cp: 23.9, ee: 1.2, cf: 6.0 }];
const MAIZE = [556, 'Maize grain, Europe', { dm: 86.3, cp: 9.4, ee: 4.3, cf: 2.5 }];

const foods = [
  feedipedia('Austrian Peas', ...PEA, 'General field pea values; no Austrian pea data.'),
  feedipedia('Barley', 227, 'Barley grain', { dm: 87.1, cp: 11.8, ee: 2.0, cf: 5.2 }),
  feedipedia('Black Oil Sunflower Seeds', 40, 'Sunflower seeds', { dm: 92.8, cp: 16, ee: 48, cf: 17.1 }),
  feedipedia('Brown Rice', 747, 'Rice grain, brown', { dm: 88.6, cp: 10.5, ee: 2.2, cf: 2.0 }),
  feedipedia('Buckwheat', 25140, 'Buckwheat (Fagopyrum esculentum) grain', { dm: 84.9, cp: 13.2, ee: 2.6, cf: 13.1 }),
  feedipedia('Canadian Peas', ...PEA, 'General field pea values; no Canadian pea data.'),
  // Not on Feedipedia.
  { name: 'Canary seed', protein: 13.5, fat: 4.8, fiber: 8 },
  feedipedia('Canola', 15617, 'Rapeseeds, low erucic, low glucosinolates', { dm: 92.3, cp: 20.9, ee: 46.0, cf: 10.1 }),
  feedipedia('Corn', ...MAIZE),
  feedipedia('Flaxseed', 36, 'Linseeds', { dm: 91.5, cp: 23.7, ee: 37.2, cf: 10.4 }),
  feedipedia('Golden Foxtail Millet (Italian, German millet)', 725, 'Foxtail millet (Setaria italica), grain', { dm: 90.2, cp: 11.9, ee: 4.9, cf: 8.9 }),
  feedipedia('Proso Millet (common, broomcorn millet)', 722, 'Proso millet (Panicum miliaceum), grain', { dm: 90.6, cp: 14.2, ee: 5.6, cf: 7.4 }, 'The common red, white and golden bird seed millet: small, glossy, oval seeds. All colors have the same values.'),
  feedipedia('Green Peas', ...PEA, 'Dried peas. General field pea values.'),
  feedipedia('Lentils', 284, 'Lentil seeds', { dm: 88.3, cp: 26.9, ee: 1.6, cf: 4.9 }),
  feedipedia('Maple Peas', ...PEA, 'General field pea values; no maple pea data.'),
  feedipedia('Milo', 224, 'Sorghum grain', { dm: 87.4, cp: 10.8, ee: 3.4, cf: 2.8 }),
  feedipedia('Mung Beans', 235, 'Mung bean (Vigna radiata) seeds', { dm: 90.0, cp: 25.8, ee: 1.9, cf: 6.3 }),
  feedipedia('Oats', 231, 'Oats', { dm: 87.9, cp: 11.0, ee: 5.4, cf: 13.9 }),
  feedipedia('Peanuts (unsalted)', 55, 'Peanuts, without shells', { dm: 95.5, cp: 29.5, ee: 47.6, cf: 4.4 }, 'Shelled and unsalted. Never feed salted or flavored peanuts.'),
  feedipedia('Pigeon Peas', 329, 'Pigeon pea (Cajanus cajan) seeds', { dm: 89.2, cp: 22.4, ee: 2.2, cf: 8.5 }),
  feedipedia('Popcorn', ...MAIZE, 'General maize values; no popcorn data.'),
  feedipedia('Red Milo', 11658, 'Sorghum grain, red varieties', { dm: 89.8, cp: 10.7, ee: 3.5, cf: 3.1 }),
  feedipedia('Safflower', 49, 'Safflower (Carthamus tinctorius), seeds', { dm: 94.7, cp: 15.6, ee: 32.2, cf: 31.1 }, 'Based on only 1–3 samples.'),
  feedipedia('Split Green Peas', ...PEA, 'Whole pea values; split peas are a little lower in fiber.'),
  feedipedia('Thistle/Niger', 12376, 'Niger (Guizotia abyssinica), seeds', { dm: 94.2, cp: 22.9, ee: 38.9, cf: 15.7 }, 'Based on only 2 samples.'),
  feedipedia('Toasted soy beans', 42, 'Soybeans, toasted', { dm: 88.6, cp: 39.5, ee: 22.1, cf: 6.5 }),
  feedipedia('Vetch', 12014, 'Common vetch (Vicia sativa), seeds', { dm: 87.9, cp: 28.4, ee: 1.5, cf: 4.7 }),
  feedipedia('Wheat', 223, 'Wheat grain', { dm: 87.0, cp: 12.6, ee: 1.7, cf: 2.6 }),
  feedipedia('White Rice', 748, 'Rice grain, polished', { dm: 89.2, cp: 10.4, ee: 0.5, cf: 0.4 }),
  feedipedia('Quinoa', 229, 'Quinoa (Chenopodium quinoa), grain', { dm: 88.2, cp: 13.6, ee: 7.0, cf: 3.0 }),
  feedipedia('Chickpeas', 319, 'Chickpea seeds, kabuli type', { dm: 89.0, cp: 22.3, ee: 6.4, cf: 3.9 }, 'Light (kabuli) chickpeas. Dark (desi) chickpeas have more fiber.'),
  feedipedia('Cowpeas', 232, 'Cowpea seeds', { dm: 89.9, cp: 25.2, ee: 1.6, cf: 5.6 }),
  feedipedia('Hemp Seed', 50, 'Hemp seeds', { dm: 90.6, cp: 23.9, ee: 35.7, cf: 16.5 }, 'Based on only 1–3 samples.'),
  feedipedia('Oat Groats', 231, 'Oats, dehulled or from hulless or naked genotypes', { dm: 85.8, cp: 13.1, ee: 5.1, cf: 4.2 }),
  feedipedia('Paddy Rice', 226, 'Rough rice, paddy rice', { dm: 88.0, cp: 8.3, ee: 2.1, cf: 11.1 }, 'Rice still in its hull.'),
  feedipedia('Tic Beans', 4926, 'Faba bean (Vicia faba), all cultivars', { dm: 86.6, cp: 29.0, ee: 1.4, cf: 9.1 }, 'All faba bean cultivars; no data for small tic beans alone.'),
  feedipedia('Triticale', 6476, 'Triticale grain', { dm: 87.1, cp: 11.7, ee: 1.5, cf: 2.7 }),
];

foods.sort((a, b) => a.name.localeCompare(b.name));

export default foods;
