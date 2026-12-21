// units.js: unit names, US conversions, and friendly display of amounts.
// Plain ES module, no dependencies; runs in the browser and in Node.

// Millilitres in one of each volume unit (US customary).
export const ML_PER = {
  tsp: 4.929, tbsp: 14.787, cup: 236.6, floz: 29.57,
  pint: 473, quart: 946, gallon: 3785, ml: 1, l: 1000,
  pinch: 0.31, dash: 0.62, // 1/16 tsp and 1/8 tsp
};

// Grams in one of each weight unit.
export const G_PER = { oz: 28.35, lb: 453.6, g: 1, kg: 1000 };

// Units that count whole things rather than measure them.
const COUNT_UNITS = new Set(["each", "piece", "whole", "head", "slice", "clove", "sprig", "bunch", "stick"]);
// Units that are containers whose contents size may be known (packSize).
const CONTAINER_UNITS = new Set(["can", "jar", "package"]);

// Size words that sometimes arrive as a "unit" ("2 large eggs"): treated as a plain count.
const SIZE_WORDS = new Set(["large", "medium", "small", "extra-large", "extra large", "jumbo", "big"]);

// Vague amounts with no standard size.
const VAGUE_WORDS = new Set(["handful", "splash", "drizzle", "sprinkle", "sprinkling", "knob", "squeeze", "squirt", "glug", "bit", "little", "dollop"]);

// Every spelling we accept (lower-case) -> canonical unit name.
const UNIT_ALIASES = {
  c: "cup", cup: "cup", cups: "cup",
  tbsp: "tbsp", tbsps: "tbsp", tbs: "tbsp", tbl: "tbsp", tbls: "tbsp", tblsp: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp", tbspn: "tbsp", tbspns: "tbsp", tbps: "tbsp", tbsn: "tbsp",
  tsp: "tsp", tsps: "tsp", teaspoon: "tsp", teaspoons: "tsp", tspn: "tsp", tspns: "tsp",
  oz: "oz", ozs: "oz", ounce: "oz", ounces: "oz",
  "fl oz": "floz", floz: "floz", "fluid ounce": "floz", "fluid ounces": "floz", "fl ounce": "floz", "fl ounces": "floz",
  lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
  g: "g", gr: "g", gm: "g", gms: "g", gram: "g", grams: "g", gramme: "g", grammes: "g",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
  ml: "ml", mls: "ml", milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml",
  l: "l", lt: "l", liter: "l", liters: "l", litre: "l", litres: "l",
  pinch: "pinch", pinches: "pinch", dash: "dash", dashes: "dash",
  clove: "clove", cloves: "clove",
  can: "can", cans: "can", tin: "can", tins: "can",
  jar: "jar", jars: "jar",
  package: "package", packages: "package", pkg: "package", pkgs: "package", pk: "package",
  pack: "package", packs: "package", packet: "package", packets: "package", sachet: "package", sachets: "package",
  box: "package", boxes: "package", bag: "package", bags: "package",
  container: "package", containers: "package", carton: "package", cartons: "package",
  bottle: "package", bottles: "package", block: "package", blocks: "package", tub: "package", tubs: "package",
  bunch: "bunch", bunches: "bunch",
  slice: "slice", slices: "slice",
  stick: "stick", sticks: "stick",
  head: "head", heads: "head",
  sprig: "sprig", sprigs: "sprig",
  piece: "piece", pieces: "piece", pc: "piece", pcs: "piece",
  quart: "quart", quarts: "quart", qt: "quart", qts: "quart",
  pint: "pint", pints: "pint", pt: "pint", pts: "pint",
  gallon: "gallon", gallons: "gallon", gal: "gallon", gals: "gallon",
  each: "each", ea: "each", whole: "whole",
};

/** Canonical unit for a spelling ("Tbsp." -> "tbsp", "T" -> "tbsp", "t" -> "tsp"), or null. */
export function normalizeUnit(token) {
  if (token == null) return null;
  let t = String(token).trim().replace(/\.+/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  // Capital T is tablespoon and lower-case t is teaspoon in older recipes.
  if (t === "T" || t === "Tb" || t === "TB") return "tbsp";
  if (t === "t") return "tsp";
  return UNIT_ALIASES[t.toLowerCase()] ?? null;
}

/** "volume" | "weight" | "count" | "container" | null (no unit = count). */
export function unitKind(unit) {
  if (unit == null) return "count";
  if (ML_PER[unit] != null) return "volume";
  if (G_PER[unit] != null) return "weight";
  if (CONTAINER_UNITS.has(unit)) return "container";
  if (COUNT_UNITS.has(unit)) return "count";
  return null;
}

const ok = (amount) => ({ amount, ok: true });
const fail = () => ({ amount: 0, ok: false });

/**
 * Convert a recipe amount to the item's base unit ("g", "ml" or "each").
 * `ing` is optional (pass the parsed ingredient) and may carry `unitWord` (the recipe's own word
 * when it is not a standard unit, e.g. "bag", "stalk", "handful": looked up in item.unitMap), `packSize` ({qty, unit}, e.g. 15 oz for "1 (15 oz) can")
 * and `alt` ({qty, unit}, e.g. "about 1 lb" for "2 chicken breasts (about 1 lb)").
 * Returns { amount, ok }; ok=false means the amount could not be worked out
 * (the caller then buys the smallest pack).
 */
export function toBase(qty, unit, item, ing = null) {
  if (qty == null || !Number.isFinite(qty) || qty <= 0 || !item) return fail();
  unit = unit == null ? null : (normalizeUnit(unit) ?? String(unit).toLowerCase());
  if (unit && SIZE_WORDS.has(unit)) unit = null; // "2 large" eggs are just 2 eggs
  const base = item.base || "each";
  const map = item.unitMap || {};

  // 1. Item-specific overrides win ("clove" of garlic, "stick" of butter, "can" of beans...).
  if (unit && map[unit] != null) return ok(qty * map[unit]);
  // The word the recipe used ("bag", "stalk", "scoop", "handful") when it isn't a standard unit.
  const word = ing && ing.unitWord ? String(ing.unitWord).toLowerCase() : null;
  if (word && map[word] != null) return ok(qty * map[word]);
  if (word && VAGUE_WORDS.has(word)) return fail(); // "a handful": unknown, buy the smallest pack
  if (!unit && map.each != null) return ok(qty * map.each);

  // 2. A container or a counted thing with a known contents size: "1 (15 oz) can", "1 (3 lb) chicken".
  const pack = ing && ing.packSize;
  if (pack && pack.qty > 0 && (unit == null || CONTAINER_UNITS.has(unit) || unit === "piece" || unit === "whole")) {
    const r = toBase(qty * pack.qty, pack.unit, item);
    if (r.ok) return r;
  }

  const kind = unitKind(unit);
  if (kind === "volume") {
    const r = fromMl(qty * ML_PER[unit], item);
    if (r.ok || (unit !== "pinch" && unit !== "dash")) return r;
    // A pinch or dash of something we can't convert: a tiny amount still means "buy the smallest pack".
    return ok(base === "each" ? 0.01 : qty * ML_PER[unit]);
  }
  if (kind === "weight") return fromGrams(qty * G_PER[unit], item, unit === "oz" ? qty : null);

  if (kind === "count") {
    // "2 chicken breasts (about 1 lb)": the stated weight beats an average piece weight.
    const alt = ing && ing.alt;
    if (alt && alt.qty > 0 && unitKind(normalizeUnit(alt.unit) ?? alt.unit) !== "count") {
      const r = toBase(alt.qty, alt.unit, item);
      if (r.ok) return r;
    }
    return fromCount(qty, unit, item);
  }

  if (kind === "container") {
    if (base === "each") return ok(qty);
    // "1 can black beans" with no size given: assume one of the item's smallest packs.
    const sizes = (item.packs || []).map((p) => p.size).filter((s) => s > 0);
    if (sizes.length) return ok(qty * Math.min(...sizes));
    return fail();
  }
  return fail();
}

// Volume (ml) -> base unit.
function fromMl(ml, item) {
  const base = item.base || "each";
  if (base === "ml") return ok(ml);
  const gpc = item.gramsPerCup;
  if (base === "g") return gpc ? ok((ml * gpc) / ML_PER.cup) : fail();
  if (base === "each" && gpc && item.gramsEach) return ok((ml * gpc) / ML_PER.cup / item.gramsEach);
  return fail();
}

// Weight (g) -> base unit. ozQty is set when the recipe said "oz" (may mean fluid oz for liquids).
function fromGrams(g, item, ozQty) {
  const base = item.base || "each";
  if (base === "g") return ok(g);
  if (base === "ml") {
    if (item.gramsPerCup) return ok((g * ML_PER.cup) / item.gramsPerCup);
    // No density known: "8 oz milk" almost always means fluid ounces; otherwise assume water.
    return ok(ozQty != null ? ozQty * ML_PER.floz : g);
  }
  if (base === "each" && item.gramsEach) return ok(g / item.gramsEach);
  return fail();
}

// Counted things -> base unit.
function fromCount(qty, unit, item) {
  const base = item.base || "each";
  const plainCount = unit == null || unit === "each" || unit === "piece" || unit === "whole" || unit === "head";
  if (base === "each") {
    if (plainCount) return ok(qty);
    if (unit === "clove") return ok(qty / 10); // a head of garlic has about 10 cloves
    return fail();
  }
  // A stick of butter is 4 oz (113 g) in the US.
  if (unit === "stick" && /butter/i.test(`${item.id} ${item.name}`)) {
    return base === "g" ? ok(qty * 113.4) : fromGrams(qty * 113.4, item, null);
  }
  if (plainCount && item.gramsEach) {
    return base === "g" ? ok(qty * item.gramsEach) : fromGrams(qty * item.gramsEach, item, null);
  }
  return fail();
}

// ---------- Display ----------

const FRACTIONS = [
  [0, ""], [1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [1 / 2, "½"], [2 / 3, "⅔"], [3 / 4, "¾"], [1, ""],
];

/** 1.5 -> "1½", 0.25 -> "¼", 2 -> "2". `allowed` limits which fractions are used. */
export function fractionString(x, allowed = ["⅛", "¼", "⅓", "½", "⅔", "¾"]) {
  if (!(x > 0)) return "0";
  let whole = Math.floor(x);
  const frac = x - whole;
  let best = FRACTIONS[0];
  for (const f of FRACTIONS) {
    if (f[1] && !allowed.includes(f[1])) continue;
    if (Math.abs(frac - f[0]) < Math.abs(frac - best[0])) best = f;
  }
  if (best[0] === 1) whole += 1;
  if (whole === 0 && !best[1]) {
    // Too small to round to zero: show the smallest allowed fraction.
    return allowed[0] || "0";
  }
  return `${whole || ""}${best[1]}` || "0";
}

// Round to a step and drop a trailing ".0": 1.50 -> "1.5", 2.0 -> "2".
function trimNum(x, step) {
  const r = Math.round(x / step) * step;
  return String(Math.round(r * 100) / 100);
}

/** Friendly US display of an amount in base units: "1.5 lb", "8 oz", "2 cups", "1 tbsp", "3". */
export function formatAmount(amount, base) {
  if (!(amount > 0)) return "0";
  if (base === "g") {
    if (amount >= G_PER.lb - 0.5) {
      const lb = amount / G_PER.lb;
      return `${trimNum(lb, lb >= 20 ? 1 : 0.1)} lb`;
    }
    const oz = amount / G_PER.oz;
    if (oz < 1) return `${trimNum(Math.max(oz, 0.1), 0.1)} oz`;
    return `${trimNum(oz, oz < 4 ? 0.5 : 1)} oz`;
  }
  if (base === "ml") {
    const cups = amount / ML_PER.cup;
    if (amount < ML_PER.tbsp * 0.95) return `${fractionString(amount / ML_PER.tsp)} tsp`;
    if (cups < 0.25 - 0.01) return `${fractionString(amount / ML_PER.tbsp, ["½"])} tbsp`;
    if (cups < 4 - 0.05) {
      const s = fractionString(cups, ["¼", "⅓", "½", "⅔", "¾"]);
      return `${s} ${cups > 1.05 ? "cups" : "cup"}`;
    }
    if (amount < ML_PER.gallon * 0.98) return `${fractionString(amount / ML_PER.quart, ["½"])} qt`;
    return `${fractionString(amount / ML_PER.gallon, ["½"])} gal`;
  }
  // Counted items: whole numbers with ½ (and ¼/¾ below one).
  if (amount < 1) return fractionString(amount, ["¼", "½", "¾"]);
  return fractionString(amount, ["½"]);
}
