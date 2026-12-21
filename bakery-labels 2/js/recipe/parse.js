// parse.js: turn messy recipe text (blog page, Instagram caption, typed list) into
// { title, servings, ingredients, instructions }.
// Plain ES module, no dependencies; runs in the browser and in Node.

import { normalizeUnit, unitKind, ML_PER, G_PER } from "./units.js";

// ---------- Text clean-up ----------

const UNICODE_FRACTIONS = {
  "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅕": "1/5", "⅖": "2/5", "⅗": "3/5",
  "⅘": "4/5", "⅙": "1/6", "⅚": "5/6", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8",
  "⅐": "1/7", "⅑": "1/9", "⅒": "1/10",
};
const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join("");

function normalizeText(s) {
  return String(s ?? "")
    .replace(/\r\n?|[\u2028\u2029\u0085]/g, "\n") // TikTok captions can carry Unicode line separators
    .replace(/[\u00A0\u2007\u202F\u2009\u200A]/g, " ")
    .replace(/[\u200B\u200C\u2060\uFEFF]/g, "")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2044/g, "/"); // fraction slash: 1⁄2 -> 1/2
}

// "1½" -> "1 1/2", "½" -> "1/2", "1-1/2" -> "1 1/2"
function normalizeFractions(s) {
  s = s.replace(new RegExp(`(\\d)\\s*([${FRACTION_CHARS}])`, "g"), (m, d, f) => `${d} ${UNICODE_FRACTIONS[f]}`);
  s = s.replace(new RegExp(`[${FRACTION_CHARS}]`, "g"), (f) => UNICODE_FRACTIONS[f]);
  return s.replace(/(\d)-(\d+\/\d+)/g, "$1 $2");
}

const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0E\uFE0F\u200D\u20E3]/gu;
const BULLET_CHARS = "•·▪▫◦‣⁃●○◆◇■□▢☐☑✓✔✗✘➤➢►▶→⇒*>~+|";

/** Strip emojis, hashtags, mentions, bullets, checkboxes and list numbering from one line. */
function cleanLine(line) {
  let s = normalizeFractions(normalizeText(line));
  s = s.replace(/\d\uFE0F?\u20E3/gu, " ").replace(/\u{1F51F}/gu, " "); // keycap numbers (1️⃣) are list markers
  s = s.replace(/(^|\s)[#＃][\p{L}\p{N}_]+/gu, " "); // hashtags
  s = s.replace(/(^|\s)@[\w.]+/g, " "); // @mentions
  s = s.replace(EMOJI_RE, " ");
  s = s.replace(/\*\*|__/g, ""); // markdown bold
  s = s.replace(/\s+/g, " ").trim();
  // Leading bullets / dashes / checkboxes.
  s = s.replace(new RegExp(`^(?:[${escapeRe(BULLET_CHARS)}]|[-–—]\\s)+\\s*`, "u"), "");
  s = s.replace(/^[-–—](?=\s*[\d\p{L}])/u, "");
  // "1. 2 cups flour", "2) eggs", "Step 3:" list numbering.
  s = s.replace(/^step\s*\d+\s*[:.)\-–]?\s*/i, "");
  s = s.replace(/^\d{1,2}\s*[.)]\s+(?=\S)/, "");
  return s.trim();
}

function escapeRe(s) {
  return s.replace(/[\\^$.*+?()[\]{}|\-]/g, "\\$&");
}

// ---------- Quantities ----------

const NUM_SRC = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?|\.\d+)`;
const WORD_NUMBERS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, half: 0.5,
};
const WORD_NUM_SRC = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve";

function numValue(str) {
  str = String(str).trim();
  if (/^[a-z]+$/i.test(str)) return WORD_NUMBERS[str.toLowerCase()] ?? null;
  return str.split(/\s+/).reduce((sum, part) => {
    if (part.includes("/")) {
      const [a, b] = part.split("/").map(Number);
      return sum + (b ? a / b : 0);
    }
    return sum + parseFloat(part);
  }, 0);
}

/** Read a leading quantity: returns { qty, qtyMax, rest, isWord } (qty null when none). */
function readQty(s) {
  let m = s.match(new RegExp(`^(${NUM_SRC})(?:\\s*(?:-|–|—|to|or)\\s*(${NUM_SRC}))?(?![\\d/])`, "i"));
  if (m) {
    let qty = numValue(m[1]);
    let qtyMax = m[2] ? numValue(m[2]) : null;
    let rest = s.slice(m[0].length);
    // "1 and 1/2 cups", "1 and a half cups"
    const and = rest.match(new RegExp(`^\\s+and\\s+(?:(\\d+\\/\\d+)|a\\s+half)\\b`, "i"));
    if (and) {
      qty += and[1] ? numValue(and[1]) : 0.5;
      rest = rest.slice(and[0].length);
    }
    // "2 dozen eggs"
    const dz = rest.match(/^\s*dozen\b/i);
    if (dz) {
      qty *= 12;
      if (qtyMax != null) qtyMax *= 12;
      rest = rest.slice(dz[0].length);
    }
    if (qtyMax != null && qtyMax < qty) qtyMax = null; // "1/2-1" style oddities
    return { qty, qtyMax, rest: rest.trim(), isWord: false };
  }
  // Word quantities: "a pinch", "one and a half cups", "half an onion", "a dozen eggs", "a few sprigs".
  m = s.match(new RegExp(
    `^(?:(a\\s+dozen|half\\s+a\\s+dozen)|((?:${WORD_NUM_SRC}|an?)\\s+and\\s+a\\s+half)|(a\\s+couple(?:\\s+of)?|couple\\s+of|a\\s+few|several)|(half\\s+(?:an?|of\\s+an?|of)|an?\\s+half(?:\\s+of)?|half)|(${WORD_NUM_SRC}|an?)(?:\\s+dozen)?)\\b`,
    "i"));
  if (m) {
    let qty;
    if (m[1]) qty = /^half/i.test(m[1]) ? 6 : 12;
    else if (m[2]) qty = numValue(m[2].split(/\s+/)[0]) + 0.5;
    else if (m[3]) qty = /couple/i.test(m[3]) ? 2 : 3;
    else if (m[4]) qty = 0.5;
    else qty = numValue(m[5]) * (/dozen/i.test(m[0]) ? 12 : 1);
    return { qty, qtyMax: null, rest: s.slice(m[0].length).trim(), isWord: true };
  }
  return { qty: null, qtyMax: null, rest: s, isWord: false };
}

// Units the parser reports (SPEC list). Anything else normalizeUnit knows is folded in or ignored.
const PARSER_UNITS = new Set([
  "cup", "tbsp", "tsp", "oz", "floz", "lb", "g", "kg", "ml", "l", "pinch", "dash", "clove", "can", "jar",
  "package", "bunch", "slice", "stick", "head", "sprig", "piece", "quart", "pint", "gallon",
]);
const UNIT_TOKEN_RE = /^(fl\.?\s*oz\.?|fluid\s+ounces?|fl\.?\s+ounces?|[a-z]+\.?)(?=[\s,;:()/…]|$)/i;

const CONTAINER_SINGULAR = {
  bag: "bag", bags: "bag", box: "box", boxes: "box", carton: "carton", cartons: "carton", bottle: "bottle",
  bottles: "bottle", block: "block", blocks: "block", tub: "tub", tubs: "tub", container: "container",
  containers: "container", packet: "packet", packets: "packet", package: "package", packages: "package",
  pkg: "package", pkgs: "package", pack: "package", packs: "package",
  sachet: "packet", sachets: "packet", // UK/African word for a packet
};
const COUNT_NOUN_SINGULAR = { leaves: "leaf", thumbs: "thumb" };

/** Read a unit word at the start of s. Returns { unit, rest } or null. */
function readUnit(s) {
  const m = s.match(UNIT_TOKEN_RE);
  if (!m) return null;
  const token = m[1];
  const unit = normalizeUnit(token);
  if (unit === "each") return { unit: null, word: null, rest: s.slice(m[0].length).trim() };
  if (!unit || !PARSER_UNITS.has(unit)) return null;
  // Keep the container word ("bag", "box", "carton") so catalog unitMaps can use it.
  const w = token.toLowerCase().replace(/\.$/, "");
  const word = unit === "package" ? (CONTAINER_SINGULAR[w] || null) : null;
  return { unit, word, token: token.toLowerCase().replace(/\.$/, ""), rest: s.slice(m[0].length).trim() };
}

/** Parse "15 oz", "about 2 lbs", "400g" into { qty, unit } with a weight or volume unit, else null. */
function readAmount(s) {
  const m = String(s).trim().match(new RegExp(
    `^(?:about|approx\\.?|approximately|around|roughly|~|each|total|or)?\\s*(${NUM_SRC})\\s*-?\\s*(fl\\.?\\s*oz\\.?|fluid\\s+ounces?|[a-z]+\\.?)(?=[\\s,;)]|$)`, "i"));
  if (!m) return null;
  const unit = normalizeUnit(m[2]);
  const kind = unitKind(unit);
  if (kind !== "weight" && kind !== "volume") return null;
  return { qty: numValue(m[1]), unit, text: m[0].trim() };
}

const SIZE_WORDS_RE = /^(extra[-\s]large|extra[-\s]small|large|medium|small|jumbo|big|thick-cut|thin-cut|thick|thin|heaping|heaped|level|scant|generous|good|full|rounded|firmly\s+packed|lightly\s+packed|loosely\s+packed|packed)\b\s*/i;
const CONTAINER_WORDS = "cans?|tins?|jars?|packages?|pkgs?|packs?|packets?|bags?|boxes|box|containers?|cartons?|bottles?|blocks?|tubs?|sticks?|pieces?|loaf|loaves";

// Prep and descriptor words that are moved from the name to the note.
const PREP_WORDS = [
  "chopped", "diced", "minced", "sliced", "grated", "shredded", "julienned", "cubed", "crumbled",
  "melted", "softened", "beaten", "whisked", "sifted", "peeled", "halved", "quartered", "trimmed",
  "seeded", "deseeded", "cored", "pitted", "rinsed", "drained", "patted", "torn", "zested", "juiced",
  "mashed", "smashed", "pressed", "divided", "finely", "roughly", "coarsely", "thinly", "thickly",
  "freshly", "lightly", "firmly", "loosely", "very", "large", "medium", "small", "jumbo",
  "extra-large", "packed", "heaping", "scant", "cold", "chilled", "warm", "warmed", "lukewarm",
  "room-temperature", "uncooked", "raw", "good-quality", "quality", "about", "approximately",
];
const PREP_SET = new Set(PREP_WORDS);
// Words that can sit alone before a comma and still belong to the name ("boneless, skinless chicken").
const DESCRIPTOR_SET = new Set([
  ...PREP_WORDS, "boneless", "skinless", "bone-in", "skin-on", "ripe", "unsalted", "salted", "organic",
  "low-sodium", "reduced-sodium", "lean", "extra", "virgin", "whole", "dried", "frozen", "canned", "cooked",
  "hot", "mild", "sweet", "plain", "light", "dark", "nonfat", "low-fat", "full-fat", "skim", "thick", "thin",
  "fresh", "skin-off", "bone-out",
]);
// Words that cannot be a name on their own ("4 whole cloves" is not 4 cloves of "whole").
const NAME_FILLER = new Set([...DESCRIPTOR_SET, "fresh", "freshly"]);
const TAIL_NOTE_RE = /\s*,?\s*\b(plus\s+(?:more|extra)\b.*|or\s+more\b.*|or\s+to\s+taste\b.*|to\s+taste\b.*|as\s+needed\b.*|if\s+(?:desired|needed|you\s+like)\b.*|for\s+(?:garnish(?:ing)?|serving|topping|frying|greasing|dusting|drizzling|brushing|the\s+pan|the\s+pot|decoration|decorating|sprinkling|rolling|coating|dipping)\b.*|(?:softened\s+)?to\s+room\s+temperature\b.*|at\s+room\s+temperature\b.*|room\s+temperature\b.*|cut\s+into\b.*|cut\s+in\b.*)$/i;

/**
 * Parse one ingredient line.
 * Returns { raw, qty, qtyMax, unit, unitWord, name, note, optional, packSize, alt } or null for headers / junk.
 *   unitWord: the recipe's own word when it is not a standard unit ("bag", "stalk", "scoop"), else null
 *   packSize: { qty, unit } contents of one container ("1 (15 oz) can" -> {qty:15, unit:"oz"})
 *   alt:      { qty, unit } a stated weight/volume for counted items ("2 breasts (about 1 lb)")
 */
export function parseIngredientLine(line) {
  const raw = String(line ?? "").trim();
  // A post's picture link ("2 tbsp… pic.twitter.com/Cd…") is not part of the ingredient.
  let s = cleanLine(raw.replace(/\s*(?:pic\.twitter\.com|https?:\/\/t\.co)\/\S+/gi, "")).replace(/…$/, "").trim();
  if (!s || !/\p{L}/u.test(s)) return null;
  if (isIngredientHeader(s) || isStopHeader(s) || isSubHeader(s) || isJunk(s)) return null;

  // "11/4 cups (300g) warm water": a mixed number that lost its space (1 1/4, not 11/4).
  s = s.replace(/^([1-9])([1-7])\/([2348])(?![\d/])/, (m, w, n, d) => (Number(n) < Number(d) ? `${w} ${n}/${d}` : m));
  // "bone in, skin on chicken thighs": the store calls these "bone-in" and "skin-on".
  s = s.replace(/\b(bone|skin)\s+(in|on|off|out)\b(?!\s+(?:the|a|an)\b)/gi, (m, a, b) => `${a}-${b}`);
  // "soft butter" is softened butter (spreadable butter and butter spread stay their own products).
  s = s.replace(/\bsoft(?=\s+(?:(?:unsalted|salted|sweet|cream)\s+)?butter\b(?!\s+spread))/gi, "softened");

  // "water: 500 ml (17 fl oz)", "garlic: 2 cloves": name first, then only an amount.
  // Turn it round to "500 ml water (17 fl oz)". Left alone when more words follow the amount
  // ("Topping: 1 cup cheese").
  // "Butter – 3 tbsp (42g)", "Salt - ½ tsp", "Garlic cloves - 2 crushed": the same with a dash.
  const named = s.match(/^(\p{L}[\p{L}\s'&()-]{0,40}?)\s*(?::|\s[-–—]|[–—])\s*(.+)$/u);
  if (named && startsWithQty(named[2])) {
    const amt = named[2].replace(/^(\d+)\s+\/\s*(\d+)/, "$1/$2").replace(/\.$/, ""); // "1 /2 tsp", "3 to 4 sprigs."
    const q = readQty(amt);
    const u = q.qty != null ? readUnit(q.rest) : null;
    const after = u ? u.rest : q.rest;
    const onlyNote = !after || /^\([^()]*\)$/.test(after)
      || after.split(/[\s,]+/).every((w) => PREP_SET.has(w.toLowerCase()) || /^(?:and|crushed|nos?|pcs?|pieces?)$/i.test(w));
    if (q.qty != null && onlyNote) {
      const n = named[1].trim().replace(/\s*\(\s*optional\s*\)?$/i, " (optional)");
      s = `${amt.slice(0, amt.length - after.length).trim()} ${n}${after ? `${/^\(/.test(after) ? " " : ", "}${after}` : ""}`.trim();
    }
  }

  // "Plain Flour 200g (1 and ⅓ cups)", "Eggs 3", "Apricot Jam 2-3 tablespoons": name first, then
  // only an amount at the end.
  if (!startsWithQty(s)) {
    const tail = s.match(/^([\p{L}][\p{L}\s'’&/-]{1,40}?)\s+(\d[\d\s./-]*(?:\s*[a-z]+\.?)?)\s*(\([^()]*\))?\s*$/iu);
    if (tail && !/^(?:serves?|servings?|makes?|yields?|step|day|prep|cook|total|bake|size|pack|for|at|in|about)\b/i.test(tail[1])) {
      const q = readQty(tail[2].trim());
      const u = q.qty != null ? readUnit(q.rest) : null;
      const left = u ? u.rest : q.rest;
      if (q.qty != null && (!left || /^(?:nos?|pcs?|pieces?)$/i.test(left))) {
        s = `${tail[2].trim()} ${tail[1].trim()}${tail[3] ? ` ${tail[3]}` : ""}`;
      }
    }
  }

  const notes = [];
  let optional = false;

  // Optional markers anywhere: "(optional)", ", optional", "optional:".
  if (/\boptional\b|\(opt\.?\)/i.test(s)) {
    optional = true;
    s = s.replace(/\(\s*optional\s*\)|\(opt\.?\)|^optional\s*[:\-–]?\s*|[,;\-–]?\s*\boptional\b\s*[:]?/gi, " ").replace(/\s+/g, " ").trim();
  }

  // "Juice of 1 lemon", "zest and juice of 2 limes".
  const juice = s.match(/^(?:the\s+)?((?:finely\s+)?(?:grated\s+)?(?:zest|juice)(?:\s+(?:and|&)\s+(?:zest|juice))?)\s+(?:of|from)\s+(.+)$/i);
  if (juice) {
    const inner = parseIngredientLine(juice[2]);
    if (inner) {
      inner.raw = raw;
      inner.note = [juice[1].toLowerCase(), inner.note].filter(Boolean).join(", ");
      inner.optional = inner.optional || optional;
      return inner;
    }
  }

  // Vague amounts ("a handful of spinach", "a drizzle of oil"): no number, buy the smallest pack.
  const vague = s.match(/^(?:an?\s+|some\s+)?(?:small\s+|large\s+|big\s+|good\s+)?(handful|splash|drizzle|sprinkle|sprinkling|knob|squeeze|squirt|glug|bit|little|dollop)s?(?:\s+of)?\s+(?=\p{L})/iu);
  if (vague) {
    notes.push(vague[0].trim().replace(/\s+of$/i, "").toLowerCase());
    s = s.slice(vague[0].length);
    const inner = parseIngredientLine(s);
    if (!inner) return null;
    return { ...inner, raw, qty: null, qtyMax: null, unit: null, unitWord: vague[1].toLowerCase().replace(/s$/, ""), note: [notes[0], inner.note].filter(Boolean).join(", "), optional: inner.optional || optional };
  }

  // "about 2 cups" -> drop the hedge.
  s = s.replace(/^(?:about|approx\.?|approximately|around|roughly|~)\s+(?=[\d.])/i, "");

  let { qty, qtyMax, rest } = readQty(s);
  let unit = null;
  let unitToken = null;
  let unitWord = null;
  let packSize = null;
  let alt = null;

  if (qty != null) {
    // "1-inch piece ginger", "2 inch knob": a dimension, not part of the name.
    const dim = rest.match(/^-?\s*(?:inch(?:es)?|in\.|cm|")(?=[\s,-]|$)\s*-?\s*/i);
    if (dim) {
      notes.push(`${fmtNum(qty)}-inch`);
      qty = 1;
      qtyMax = null;
      rest = rest.slice(dim[0].length);
    }
  }

  // Size words before the unit: "1 large can", "2 heaping tbsp".
  let sz;
  while ((sz = rest.match(SIZE_WORDS_RE)) && qty != null) {
    notes.push(sz[1].toLowerCase());
    rest = rest.slice(sz[0].length);
  }

  if (qty != null) {
    // Pack size in parentheses right after the count: "1 (15 oz) can".
    const paren = rest.match(/^\(([^()]*)\)\s*/);
    if (paren) {
      const amt = readAmount(paren[1]);
      if (amt) {
        packSize = { qty: amt.qty, unit: amt.unit };
        notes.push(paren[1].trim());
        rest = rest.slice(paren[0].length);
      }
    }
    // "1 15-oz can", "2 14.5 ounce cans", "2 x 400g tins".
    if (!packSize) {
      const pm = rest.match(new RegExp(
        `^(?:[x×]\\s*)?(${NUM_SRC})\\s*-?\\s*(fl\\.?\\s*oz\\.?|[a-z]+\\.?)\\s+(?=(?:${CONTAINER_WORDS})\\b)`, "i"))
        || rest.match(new RegExp(`^[x×]\\s*(${NUM_SRC})\\s*-?\\s*(fl\\.?\\s*oz\\.?|[a-z]+\\.?)(?=\\s)`, "i"));
      if (pm) {
        const u = normalizeUnit(pm[2]);
        const kind = unitKind(u);
        if (kind === "weight" || kind === "volume") {
          packSize = { qty: numValue(pm[1]), unit: u };
          notes.push(`${fmtNum(packSize.qty)} ${u === "floz" ? "fl oz" : u}`);
          rest = rest.slice(pm[0].length).trim();
        }
      }
    }
    while ((sz = rest.match(SIZE_WORDS_RE))) {
      notes.push(sz[1].toLowerCase());
      rest = rest.slice(sz[0].length);
    }
  }

  // Count nouns that are not units: "1 scoop protein powder", "2 stalks celery", "1 ear corn".
  if (qty != null) {
    const cn = rest.match(/^(scoops?|links?|fillets?|filets?|stalks?|ribs?|ears?|strips?|wedges?|sheets?|envelopes?|drops?|leaves|leaf|cubes?|knobs?|thumbs?|bulbs?)\b(?:\s+of)?\s+(?=\p{L})/iu);
    if (cn) {
      const w = cn[1].toLowerCase();
      unitWord = COUNT_NOUN_SINGULAR[w] || w.replace(/s$/, "").replace(/^filet$/, "fillet");
      notes.push(w);
      rest = rest.slice(cn[0].length);
    }
  }

  // Unit word ("cups", "Tbsp.", "cloves") - also "pinch of salt" with no number.
  const u = readUnit(rest);
  if (u && (qty != null || ["pinch", "dash"].includes(u.unit))) {
    unit = u.unit;
    unitToken = u.token;
    if (u.word) unitWord = u.word;
    rest = u.rest;
    if (qty == null) qty = 1;
  }

  // A size in parentheses after a unit: "1 can (15 oz)", "1 cup (240 ml)", "2 breasts (about 1 lb)".
  if (qty != null) {
    const paren = rest.match(/^\(([^()]*)\)\s*/);
    if (paren) {
      const amt = readAmount(paren[1]);
      const k = unitKind(unit);
      if (amt && !packSize && (k === "container" || unit === null || unit === "piece")) {
        packSize = { qty: amt.qty, unit: amt.unit };
      } else if (amt && !alt && k !== "volume" && k !== "weight") {
        alt = { qty: amt.qty, unit: amt.unit };
      }
      notes.push(paren[1].trim());
      rest = rest.slice(paren[0].length);
    }
  }

  // "1/2 cup + 2 tbsp", "1 cup plus 2 tablespoons": add amounts of the same kind.
  if (qty != null && unit) {
    const plus = rest.match(/^(?:\+|plus|and)\s+/i);
    if (plus) {
      const q2 = readQty(rest.slice(plus[0].length));
      const u2 = q2.qty != null ? readUnit(q2.rest) : null;
      const k1 = unitKind(unit);
      if (u2 && k1 === unitKind(u2.unit) && (k1 === "volume" || k1 === "weight")) {
        const table = k1 === "volume" ? ML_PER : G_PER;
        const add = (q2.qty * table[u2.unit]) / table[unit];
        qty = round4(qty + add);
        if (qtyMax != null) qtyMax = round4(qtyMax + add);
        rest = u2.rest;
      }
    }
  }

  rest = rest.replace(/^of\s+/i, "").replace(/^the\s+/i, "");

  // Other parentheses anywhere: notes (and a weight for counted items).
  rest = rest.replace(/[([]([^()[\]]*)[)\]]/g, (m, inner) => {
    inner = inner.trim();
    if (!inner) return " ";
    const amt = readAmount(inner);
    const k = unitKind(unit);
    if (amt && !alt && !packSize && k !== "volume" && k !== "weight") alt = { qty: amt.qty, unit: amt.unit };
    notes.push(inner);
    return " ";
  }).replace(/\s+/g, " ").trim();
  // A bracket the recipe never closed ("powdered sugar (about 1 3/4-2 cups") is a note too.
  rest = rest.replace(/\s*[([]([^()[\]]*)$/, (m, inner) => {
    if (inner.trim()) notes.push(inner.trim());
    return "";
  }).trim();

  // " - chopped" / " – diced" act like commas.
  rest = rest.replace(/\s+[-–—]\s+/g, ", ");

  // Trailing "to taste", "for garnish", "cut into cubes"...
  const tail = rest.match(TAIL_NOTE_RE);
  let tailNote = null;
  if (tail && tail.index > 0) {
    tailNote = tail[1].trim();
    rest = rest.slice(0, tail.index);
  } else if (tail && tail.index === 0) {
    tailNote = tail[1].trim();
    rest = "";
  }

  // Name is the part before the first comma, unless that part is only descriptors.
  const parts = rest.split(/\s*[,;]\s*/).filter(Boolean);
  let name = parts.shift() || "";
  while (parts.length && name.split(/\s+/).every((w) => DESCRIPTOR_SET.has(w.toLowerCase()))) {
    name = `${name} ${parts.shift()}`;
  }
  if (parts.length) notes.push(parts.join(", "));
  if (tailNote) notes.push(tailNote);

  // Move prep words out of the name ("1 cup chopped onion", "onion finely chopped").
  // Canned goods keep them: "diced tomatoes" and "sliced olives" are products.
  const canned = unit === "can" || unit === "jar" || !!packSize;
  const kept = [];
  const prep = [];
  for (const w of name.split(/\s+/)) {
    const lw = w.toLowerCase().replace(/[.,;:]+$/, "");
    if (PREP_SET.has(lw) && !(canned && /(?:ed)$/.test(lw) && !["packed", "divided", "drained", "rinsed"].includes(lw))) prep.push(lw);
    else kept.push(w);
  }
  if (kept.length) name = kept.join(" ");
  if (prep.length && kept.length) notes.unshift(prep.join(" "));

  name = name.replace(/^(?:of|the)\s+/i, "").replace(/\band\s*$|\bor\s*$/i, "").replace(/[.,;:!*"]+$/g, "")
    .replace(/\s+/g, " ").trim().toLowerCase();

  // "4 cloves" / "4 whole cloves": nothing but filler is left after the unit, so the unit word
  // is the food itself (the spice), not a measure.
  const onlyFiller = (str) => !str || str.split(/\s+/).every((w) => NAME_FILLER.has(w));
  if (qty != null && unitToken && unitKind(unit) === "count" && onlyFiller(name)) {
    name = `${name} ${unitToken}`.trim();
    unit = null;
  }

  // "3 garlic cloves", "4 bacon slices": the trailing noun is really the unit.
  if (qty != null && !unit) {
    const tm = name.match(/^(.+?)\s+(cloves?|sprigs?|slices?|heads?)$/);
    const st = name.match(/^(.+?)\s+stalks?$/);
    if (tm && !onlyFiller(tm[1])) {
      unit = normalizeUnit(tm[2]);
      name = tm[1];
    } else if (st) {
      unitWord = "stalk";
      name = st[1];
    }
  }
  if (!name || !/\p{L}/u.test(name)) return null;

  return {
    raw, qty: qty == null ? null : round4(qty), qtyMax: qtyMax == null ? null : round4(qtyMax),
    unit, unitWord, name, note: notes.filter(Boolean).join(", "), optional, packSize, alt,
  };
}

function round4(x) {
  return Math.round(x * 10000) / 10000;
}
function fmtNum(x) {
  return String(Math.round(x * 100) / 100);
}

// ---------- Line classification ----------

const ING_HEADER_RE = /^(?:the\s+)?(?:ingredients?(?:\s+list)?|ingredient\s+list|what\s+you'?ll\s+need|what\s+you\s+need|you'?ll\s+need|you\s+will\s+need|shopping\s+list|grocery\s+list|what\s+to\s+buy)\b\s*(?:\([^)]*\))?\s*(?:[:\-–]\s*|$)/i;
const INSTR_HEADER_RE = /^(?:the\s+)?(?:instructions?|directions?|method|steps?|preparation|prep\s+steps|how\s+to\s+(?:make|prepare|cook)\b[^:]{0,40}|to\s+make|cooking\s+instructions|let'?s\s+cook|recipe\s+steps)\s*(?:\([^)]*\))?\s*(?:[:\-–]\s*|$)/i;
const STOP_RE = /^(?:the\s+)?(?:instructions?|directions?|method|steps?|preparation|prep\s+steps|how\s+to\s+(?:make|prepare|cook)\b[^:]{0,40}|cooking\s+instructions|notes?|recipe\s+notes|cook'?s\s+notes?|chef'?s\s+notes?|tips?(?:\s+and\s+tricks)?|nutrition(?:\s+(?:facts|information|info|per\s+serving))?|nutritional\s+info(?:rmation)?|macros?|equipment|tools|video|storage|storing|make\s+ahead|faqs?|frequently\s+asked\s+questions|substitutions?|variations?)\b\s*(?:\([^)]*\))?\s*(?:[:\-–].*|$)/i;
const END_OF_RECIPE_RE = /^(?:comments?|reviews?|\d+\s+comments?|did\s+you\s+make\s+this|tried\s+this\s+recipe|reader\s+interactions|leave\s+a\s+(?:comment|reply|review)|rate\s+this\s+recipe|you\s+may\s+also\s+like|more\s+recipes|related\s+(?:recipes|posts)|share\s+this|pin\s+(?:this|it)|follow\s+(?:me|us)|nutrition(?:\s+(?:facts|information|info))?|notes?|recipe\s+notes|storage|video)\b/i;
const JUNK_RE = /^(?:\d+(?:\.\d+)?\s*(?:k?cals?|calories|kcal)[,.;|]?|\d+(?:\.\d+)?\s*g\s+(?:fat|carbs?|carbohydrates?|protein|fiber|fibre)[,.;]?|(?:per\s+serving|macros)\b.*|(?:see|read|show)?\s*more(?:\s+below)?|jump\s+to\s+(?:recipe|video)|print(?:\s+recipe)?|pin(?:\s+recipe)?|save(?:\s+recipe)?|rate(?:\s+this)?(?:\s+recipe)?|cook\s+mode|prevent\s+your\s+screen\s+from\s+going\s+dark|us\s+customary(?:\s*[-/|]?\s*metric)?|metric|imperial|(?:for|serves|feeds)\s+\d+(?:\s*(?:-|to)\s*\d+)?(?:\s+(?:people|persons|servings|adults))?|\d+x(?:\s*\d+x)*|scale|ingredients?\s+(?:us|metric)|keep\s+screen\s+on|click\s+to\s+.*|watch\s+.*video.*|(?:prep|cook|total|active|rest|inactive)\s+time\b.*|course\b.*|cuisine\b.*|keyword\b.*|author\b.*|calories\b.*|servings?\s*:?\s*$|yield\s*:?\s*$|▢)$/i;
const IMPERATIVE_RE = /^(?:preheat|heat|mix|combine|add|stir|whisk|bake|cook|place|put|pour|bring|boil|simmer|saute|sauté|fry|roast|grill|serve|season|toss|transfer|remove|let|cover|blend|pulse|fold|spread|top|garnish|slice|chop|dice|cut|in\s+a|in\s+the|once|when|while|meanwhile|then|after|finally|first|next|reduce|drain|return|repeat|enjoy|store|refrigerate|chill|freeze|line|grease|spray|brush|roll|shape|form|divide|melt|beat|cream|knead|marinate|set\s+aside|make\s+sure|you\s+can|this\s+is)(?![a-z])|^i\s+/i;

function isIngredientHeader(s) {
  if (/^(?:main|basic|all|the|dry|wet|cake|dough|base|key)\s+ingredients?\s*:?$/i.test(s.trim())) return true;
  return ING_HEADER_RE.test(s) && s.replace(/\([^)]*\)/g, "").split(/[:\-–]/)[0].trim().split(/\s+/).length <= 5;
}
function isStopHeader(s) {
  return STOP_RE.test(s) && s.split(/\s+/).length <= 8 && !startsWithQty(s);
}
function isInstructionHeader(s) {
  return INSTR_HEADER_RE.test(s) && s.split(/[:\-–]/)[0].trim().split(/\s+/).length <= 6;
}
function isJunk(s) {
  return JUNK_RE.test(s.trim());
}
// "For the sauce:", "Marinade:", "For the topping"
function isSubHeader(s) {
  if (startsWithQty(s) || /\d/.test(s)) return false;
  if (/^[^:]{2,40}:$/.test(s) && s.split(/\s+/).length <= 6) return true;
  return /^for\s+(?:the\s+)?[\p{L}\s'&-]{2,40}$/iu.test(s) && s.split(/\s+/).length <= 6;
}

const QTY_START_RE = new RegExp(
  `^(?:\\d|\\.\\d|(?:${WORD_NUM_SRC}|half|a\\s+dozen|a\\s+couple|a\\s+few)\\b|(?:a|an)\\s+(?:pinch|dash|handful|cup|tablespoon|teaspoon|tbsp|tsp|pound|lb|ounce|oz|can|jar|clove|bunch|sprig|stick|head|slice|piece|package|bag|box|half|few|couple)\\b)`,
  "i");
function startsWithQty(s) {
  return QTY_START_RE.test(s);
}

// Does a cleaned line look like an ingredient (as opposed to prose or a step)?
function looksLikeIngredient(s) {
  if (!s || !/\p{L}/u.test(s)) return false;
  if (startsWithQty(s)) return s.length <= 220 && !/^\d+\s*(?:minutes?|mins?|hours?|hrs?|seconds?|degrees?|°)/i.test(s);
  if (/\bto taste\b|\bas needed\b|\bfor garnish\b|\bfor serving\b/i.test(s) && s.split(/\s+/).length <= 10) return true;
  if (NAME_AMOUNT_LINE_RE.test(s) && s.length <= 80 && !/[.!?]\s+\S/.test(s)) return true; // "Curry leaves - 3 to 4 sprigs."
  const words = s.split(/\s+/);
  if (words.length > 7) return false;
  if (/[.!?]$/.test(s) && words.length > 2) return false;
  if (/[.!?]\s+\S/.test(s)) return false;
  if (IMPERATIVE_RE.test(s)) return false;
  if (/^https?:|www\./i.test(s)) return false;
  return true;
}

// Inside an ingredients section, "chopped cilantro" or "cooked white rice" (no amount, starts with
// a prep word) is still an ingredient, even though it reads a little like a step.
const PREP_LINE_START = new Set([
  ...PREP_WORDS.filter((w) => /ed$/.test(w)), "torn", "freshly", "finely", "roughly", "coarsely", "thinly",
  "cooked", "toasted", "roasted", "grilled", "steamed", "boiled", "fried", "crushed", "ground", "fresh", "dried",
]);
function isPrepNameLine(s) {
  const words = s.split(/\s+/);
  if (words.length < 2 || words.length > 8) return false;
  if (!PREP_LINE_START.has(words[0].toLowerCase().replace(/[,:;]+$/, ""))) return false;
  if (/[.!?]\s+\S/.test(s) || /^https?:|www\./i.test(s)) return false;
  return true;
}

// Split a line that holds several ingredients ("2 cups flour, 1 tsp salt, 3 eggs").
const INLINE_QTY_START = `(?:\\d|\\.\\d|(?:${WORD_NUM_SRC})\\s)`;
function splitInline(s) {
  // Commas inside brackets do not separate items: "8 tablespoons (1 stick, 115 grams) unsalted butter".
  const KEEP = "\u0001";
  const guarded = s.replace(/\([^()]*\)/g, (m) => m.replace(/[,;]/g, KEEP));
  let parts = guarded.split(new RegExp(`\\s*(?:[,;]|\\s[•·▪|]|\\s(\\+)\\s(?=(?:\\d+\\s+)?\\d+(?:\\/\\d+)?\\s+[a-z]{3,}))\\s*(?=${INLINE_QTY_START})`, "i"));
  // split() puts the captured "+" between parts; "1/2 cup + 2 tbsp flour" is one amount, not two items.
  const joined = [];
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    if (p === undefined) continue;
    if (p === "+") {
      const prev = joined[joined.length - 1];
      const q = prev != null ? readQty(prev) : null;
      const u = q && q.qty != null ? readUnit(q.rest) : null;
      if (u && !u.rest) joined[joined.length - 1] = `${prev} + ${parts[++k] ?? ""}`;
      continue;
    }
    joined.push(p);
  }
  parts = joined.reduce((acc, p) => {
    if (acc.length && /^\d/.test(p) && readUnit(readQty(p).rest) && /\b(?:plus|\+)\s*$/i.test(acc[acc.length - 1])) {
      acc[acc.length - 1] += ` ${p}`;
    } else acc.push(p);
    return acc;
  }, []).map((p) => p.split(KEEP).join(","));
  // A list of short names with no amounts: "salt, pepper, garlic powder".
  if (parts.length === 1 && !startsWithQty(s)) {
    // "Salt, pepper, and garlic powder": the last item's "and" is not part of its name.
    const names = s.split(/\s*[,;]\s*/).filter(Boolean).map((n, k, all) => (k === all.length - 1 && k > 0 ? n.replace(/^(?:and|&)\s+/i, "") : n));
    if (names.length >= 3 && names.every((n) => n.split(/\s+/).length <= 4 && !PREP_SET.has(n.split(/\s+/)[0].toLowerCase()) && !/\bto taste\b/i.test(n))) {
      return names;
    }
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

// ---------- Captions with no line breaks ----------
// TikTok keeps no line breaks in captions, and search previews and page descriptions drop them too,
// so a whole recipe can arrive as one line: "Ingredients 3 cups of flour 2 tbsp of baking powder 1 egg
// ... Instructions 1. Mix ...". Such a line is cut back into lines before the normal parsing.

const RUN_UNIT = String.raw`(?:cups?|c\.|tbsps?|tbs|tbl|tablespoons?|tsps?|teaspoons?|g|gm|grams?|kg|kilograms?|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|oz|ounces?|fl\.?\s*oz|lbs?|pounds?|pinch(?:es)?|dash(?:es)?|cloves?|cans?|tins?|jars?|sticks?|slices?|bunch(?:es)?|heads?|sprigs?|packets?|packages?|sachets?|pieces?|pcs?|quarts?|pints?)`;
const RUN_QTY = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)`;
const RUN_AMOUNT_RE = new RegExp(String.raw`(?:^|[\s(-])${RUN_QTY}\s*(?:-\s*${RUN_QTY}\s*)?${RUN_UNIT}(?![\p{L}])`, "giu");
const RUN_ING_HEAD = String.raw`(?:ingredients?(?:\s+you'?ll\s+need)?|what\s+you'?ll\s+need|you'?ll\s+need)`;
const RUN_STEP_HEAD = String.raw`(?:instructions?|directions?|method|steps|how\s+to\s+make(?:\s+it)?|preparation)`;

function isRunOn(line) {
  const c = normalizeFractions(line);
  const amounts = (c.match(RUN_AMOUNT_RE) || []).length;
  if (amounts >= 3 && c.length >= 80) return true;
  // Some line breaks kept, some lost: "1 tsp garlic powder 1 tsp onion powder",
  // "... making dinner easy! Ingredients 1 1/2 lbs ground beef". Not a step ("Add 2 cups broth and 1 tsp salt").
  // Amounts in brackets restate the same one ("500 ml (17 fl oz)"); "water: 500 ml" lines are read as they are.
  const bare = c.replace(/\([^()]*\)/g, " ");
  const bareAmounts = (bare.match(RUN_AMOUNT_RE) || []).length;
  if (bareAmounts >= 2 && !/[.!?]\s+\S/.test(c) && !IMPERATIVE_RE.test(cleanLine(c)) && !/^\s*\p{L}[^:\d]{0,40}:\s*\d/u.test(c)) return true;
  return amounts >= 1 && new RegExp(String.raw`\S\s+(?:Ingredients|INGREDIENTS)\b`).test(c);
}

/** Cut one run-on caption line into lines. */
// "• Butter – 3 tbsp (42g) • Salt – ½ tsp": a name, a dash and only an amount, up to the next bullet
// or the end. The dash joins name and amount; it is not a list dash or a section name.
const NAME_DASH_AMOUNT_RE = new RegExp(String.raw`([\p{L}][\p{L}'’-]*(?: [\p{L}'’()-]+){0,3})\s+[-–—]\s*((?:${RUN_QTY})(?:\s*(?:-|to)\s*${RUN_QTY})?\s*(?:${RUN_UNIT}|nos?|pcs?)?\.?(?:\s*\([^()]*\))?)(?=\s*(?:[•·▪]|$| {2,}))`, "giu");
const NAME_DASH = "\u0002";
// "pork neck: 1.5 kg (3 lb) soy sauce: 30 ml (1 fl oz) honey: 20 g": one "name: amount" after another.
const NAME_COLON_AMOUNT_RE = new RegExp(String.raw`(^|[\s)])([\p{L}][\p{L}'’-]*(?: [\p{L}'’-]+){0,3})\s*:\s*((?:${RUN_QTY})\s*(?:${RUN_UNIT}|pcs?|pc)?\.?(?:\s*\([^()]*\))?)(?=\s+[\p{L}]|\s*$)`, "giu");
const NAME_COLON = "\u0003";
function splitRunOn(line) {
  let s = normalizeFractions(line).replace(NAME_DASH_AMOUNT_RE, `$1${NAME_DASH}$2`);
  if ((s.match(NAME_COLON_AMOUNT_RE) || []).length >= 3) {
    s = s.replace(NAME_COLON_AMOUNT_RE, (m, pre, name, amt) => {
      const unitFirst = name.match(new RegExp(String.raw`^(${RUN_UNIT})\s+(.+)$`, "iu"));
      const lead = unitFirst ? `${unitFirst[1]} ` : "";
      return `${pre}${lead}\n${unitFirst ? unitFirst[2] : name}${NAME_COLON}${amt}\n`;
    });
  }
  // "—Chicken Marinade—", "—Sauce Ingredients—": a section name between dashes.
  s = s.replace(/[\u2014\u2015]\s*([\p{L}][\p{L}'’ &]{1,38}?)\s*[\u2014\u2015]/gu, "\n$1:\n");
  s = s.replace(/[\u2E3B\u2014\u2015]{1,}/g, "\n"); // "⸻" separators
  s = s.replace(/\t+/g, "\n");
  // Section names: "Ingredients", "INSTRUCTIONS", "Directions:", "Sauce :", "FILLING", "For the filling, combine together:".
  s = s.replace(new RegExp(String.raw`(^|\s)(${RUN_ING_HEAD}|${RUN_STEP_HEAD})(\s*[:;.\-–]|\s+(?=[\d•·\-–]|[A-Z]))`, "giu"),
    (m, pre, word, post, off, all) => {
      // Not "a couple of ingredients, a few minutes": a heading is capitalised or followed by ":"/";".
      if (!/[:;]/.test(post) && !/^[A-Z]/.test(word)) return m;
      // "Sauce Ingredients:" on a line of its own is one section name.
      const lineStart = all.lastIndexOf("\n", off) + 1;
      if (/^ingredients?$/i.test(word) && /[:;]/.test(post) && /^[\p{L}][\p{L}'’ &]{1,30}$/u.test(all.slice(lineStart, off + pre.length).trim()) && !/[.!?]/.test(all.slice(lineStart, off))) {
        return `${pre}${word}:\n`;
      }
      return `${pre}\n${word}${post.trim() && /[:;]/.test(post) ? ":" : ""}\n`;
    });
  // "Sauce :", "For the filling, combine together:". Words right after the colon that are no item
  // ("Sauce : double for extra saucy") stay with the section name.
  s = s.replace(/(^|\s)((?:for\s+the\s+)?[A-Za-z][a-z]+(?:,?\s+[a-z]+){0,4})\s*:(?=\s)((?:\s+[a-z][a-z']*){1,6}(?= {2,}|\s+(?:\d|[-–•])))?/g, (m, pre, head, comment, off, all) =>
    (/you'?ll\s*$/i.test(all.slice(Math.max(0, off - 20), off + pre.length)) ? m
      // "Chicken Marinade:", "Sauce Ingredients:" alone on their line stay one section name.
      : `${pre}${/^(?:[A-Z][\p{L}'’&]*\s+){1,3}$/u.test(all.slice(all.lastIndexOf("\n", off) + 1, off + pre.length)) ? "" : "\n"}${head}${comment ? ` (${comment.trim()})` : ""}:\n`));
  // Capitals are a section name only before an item, not as emphasis ("Do NOT overcook").
  s = s.replace(/(^|\s)((?:[A-Z]{3,}\b\s*){1,3})(?=$|\s+(?:[\d•·\-–]|[A-Z]|$))/g, (m, pre, caps) =>
    (new RegExp(`^${RUN_UNIT}$`, "i").test(caps.trim()) ? m : `${pre}\n${caps.trim().replace(/\s+/g, " ")}:\n`)); // "DOUGH", "BEFORE BAKING", not "TBSP"
  // A short name right before a dashed list is its section name: "Tangzhong - 25g ...", "Dough - 475g ...".
  s = s.replace(/(^|\n[ \t]*| {2,})([A-Z][\p{L}]+(?: [\p{L}]+){0,2})\s+[-–]\s*(?=\d)/gu, "$1\n$2:\n");
  // Bullets: "•", and "- " / "-3 Cups" dashes when the caption uses them as a list (three or more).
  s = s.replace(/\s*[•·▪]\s*/g, "\n");
  if ((s.match(/(?:^|\s)[-–]\s*(?=\d)/g) || []).length >= 3) s = s.replace(/(?:^|\s)[-–]\s*(?=[\d\p{L}])/gu, "\n");
  // Numbered items "1. 600 grams ..." / "2. Gradually add ..." when the caption numbers its list.
  if ((s.match(/(?:^|\s)\d{1,2}\.\s+(?=\S)/g) || []).length >= 3) s = s.replace(/(?:^|\s)(\d{1,2}\.)\s+(?=\S)/g, "\n$1 ");
  s = s.replace(/ {2,}/g, "\n"); // a double space is often where a line break was
  // A capitalised step verb starts the method: "... melting cheese (I used mozzarella) Preheat the oven".
  s = s.replace(/\s+(?=(?:Preheat|Heat|Mix|Combine|Add|Stir|Whisk|Bake|Cook|Place|Put|Pour|Bring|Boil|Simmer|Fry|Roast|Grill|Serve|Season|Toss|Transfer|Remove|Let|Cover|Blend|Fold|Spread|Top|Garnish|Melt|Beat|Knead|Grease|Brush|Roll|Drain|Enjoy|Start|Sift|Divide|Flatten|Cut)\s+[a-z])/g, "\n");
  // "1/2 large onion, diced Olive oil, for sauteing": a capitalised word after a prep word is the next item.
  s = s.replace(new RegExp(`(,\\s*(?:${PREP_WORDS.filter((w) => /ed$/.test(w)).join("|")}|uncooked)|\\bto taste)\\s+(?=[A-Z][a-z])`, "g"), "$1\n");

  const out = [];
  let inSteps = false;
  for (let part of s.split("\n")) {
    part = part.trim();
    if (!part) continue;
    if (new RegExp(String.raw`^${RUN_STEP_HEAD}\s*:?$`, "i").test(part)) inSteps = true;
    else if (new RegExp(String.raw`^${RUN_ING_HEAD}\s*:?$`, "i").test(part)) inSteps = false;
    if (inSteps || /[.!?]\s+[A-Z]/.test(part) && (part.match(RUN_AMOUNT_RE) || []).length < 2) {
      out.push(part);
      continue;
    }
    out.push(...(part.includes(NAME_DASH) || part.includes(NAME_COLON) ? [part] : splitBeforeAmounts(part)));
  }
  return out.map((p) => p.split(NAME_DASH).join(" – ").split(NAME_COLON).join(": "));
}

// "3 cups of flour 2 tbsp of baking powder 1 egg Pinch of salt" -> one item per amount.
const RUN_START_RE = new RegExp(String.raw`\s(?=(?:${RUN_QTY})\s*(?:-\s*${RUN_QTY}\s*)?(?:\(|${RUN_UNIT}(?![\p{L}])|\s*(?:large|medium|small|whole)?\s*[\p{L}]))|\s(?=(?:half\s+a|a\s+pinch|pinch)\s+(?:of\s+)?[\p{L}])`, "giu");
const RUN_NO_CUT_BEFORE_CAP = new RegExp(String.raw`(?:^|\s)(?:or|and|as|like|with|of|the|a|an|such|used|use|plus|into|from|by|in|on|${RUN_UNIT})$`, "i");
function splitBeforeAmounts(part) {
  // A capitalised word right after a lower-case word starts a new item ("beef broth Onion buns Mayo"),
  // except after "or", "such as", a unit ("2 cups All purpose flour") or inside brackets.
  let depth0 = 0;
  let cut = "";
  for (const tok of part.split(/(\s+)/)) {
    depth0 += (tok.match(/\(/g) || []).length - (tok.match(/\)/g) || []).length;
    if (/^[A-Z][a-z]/.test(tok) && depth0 <= 0 && /(?:^|\s)[a-z][a-z'-]*,?\s+$/.test(cut) && !RUN_NO_CUT_BEFORE_CAP.test(cut.trim()) && !DESCRIPTOR_SET.has(cut.trim().split(/\s+/).pop().toLowerCase()) && !PREP_LINE_START.has(cut.trim().split(/\s+/).pop().toLowerCase()) && !/^I$/.test(tok)) cut = cut.trimEnd() + "\n";
    cut += tok;
  }
  if (cut.includes("\n")) return cut.split("\n").flatMap((p) => splitBeforeAmountsOne(p.trim())).filter(Boolean);
  return splitBeforeAmountsOne(part);
}
function splitBeforeAmountsOne(part) {
  const pieces = [];
  let last = 0;
  let depth = 0;
  for (let i = 0; i < part.length; i++) {
    const ch = part[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth || !/\s/.test(ch)) continue;
    RUN_START_RE.lastIndex = i;
    const m = RUN_START_RE.exec(part);
    if (!m || m.index !== i) continue;
    const before = part.slice(last, i).trim();
    const next = part.slice(i + 1);
    // Not a new item: "cut into 1 1/2-inch pieces", "bake for 35 minutes", "3 - 4", "about 2", "x 400g".
    if (/^[\d./\s]+(?:-|\s)?(?:inch|in\b|cm|minutes?|mins?|hours?|hrs?|seconds?|degrees?|°)/i.test(next)) continue;
    if (/(?:\b(?:into|about|approx\.?|around|for|of|to|or|and|at|x|by|plus|used|use|makes?|serves)|[-–\d/])$/i.test(before)) continue;
    if (new RegExp(String.raw`\b${RUN_UNIT}\s*\+$`, "i").test(before)) continue; // "1/2 cup + 2 tbsp"
    if (!/\p{L}/u.test(before)) continue; // "1 1/2" or "2 x" on its own
    // "cheese sticks 12 pieces": an amount with no name after it belongs to the name before it.
    if (new RegExp(String.raw`^${RUN_QTY}\s*(?:${RUN_UNIT}|nos?)?\.?\s*(?:\([^()]*\))?\s*$`, "iu").test(next.trim())) continue;
    pieces.push(before.replace(/\s*[+&]$/, ""));
    last = i + 1;
  }
  pieces.push(part.slice(last).trim());
  return pieces.filter(Boolean);
}

// "thinly sliced2 cups plain breadcrumbs1 cup panko…cheeseSaltPepperGarlic powder": a list pasted
// with its line breaks lost and nothing in their place. Only when it happens three or more times.
function unglue(line) {
  // Not inside @handles, #tags or links ("@UngaWaDola", "#OnePotMeals").
  const glue = /([a-z])(?=\d+(?:\.\d+|\/\d+)?\s*[a-zA-Z])|([a-z])(?=[A-Z][a-z])/g;
  const inTag = (off) => /^[@#]|https?:|www\./i.test(line.slice(line.lastIndexOf(" ", off) + 1));
  let n = 0;
  line.replace(glue, (m, a, b, off) => { if (!inTag(off)) n++; return m; });
  if (n < 3) return line;
  return line.replace(glue, (m, a, b, off) => (inTag(off) ? m : `${m}\n`));
}

function unflatten(text) {
  return text.split("\n").flatMap((line) => unglue(line).split("\n")).flatMap((line) => (isRunOn(line) ? splitRunOn(line) : [line])).flatMap(splitSectionLabel).join("\n");
}

// "Sauce: 2 tbsp soy sauce", "For the glaze: 1 cup powdered sugar": the label names a part of the
// recipe and the rest is its first ingredient. ("Garlic: 2 cloves" is a name and an amount; left alone.)
const SECTION_WORDS = String.raw`sauces?|dressing|marinade|toppings?|filling|glaze|dough|crust|batter|garnish(?:es)?|seasoning|spice\s+mix|rub|slurry|frosting|icing|base|crumble|streusel|syrup|cream|coating|breading|dip|salsa|broth|stock|brine|pickle|salad|soup|curry\s+paste|paste|mix`;
const SECTION_LABEL_RE = new RegExp(String.raw`^((?:for\s+(?:the\s+)?)?(?:[\p{L}'-]+\s+){0,2}(?:${SECTION_WORDS}))\s*:\s*(.+)$`, "iu");
function splitSectionLabel(line) {
  const c = cleanLine(line);
  const m = c.match(SECTION_LABEL_RE);
  if (!m || !startsWithQty(m[2]) || !looksLikeIngredient(m[2])) return [line];
  const q = readQty(m[2]);
  const u = q.qty != null ? readUnit(q.rest) : null;
  const after = (u ? u.rest : q.rest).replace(/\([^()]*\)/g, "").trim();
  if (!/\p{L}{2}/u.test(after)) return [line]; // only an amount follows: "Sauce: 1 cup"
  return [`${m[1].trim()}:`, m[2]];
}

// ---------- Recipe-level parsing ----------

/** Parse a whole recipe text. Returns { title, servings, ingredients, instructions }. */
export function parseRecipe(text) {
  const lines = unflatten(normalizeText(text)).split("\n").map((raw) => ({ raw: raw.trim(), clean: cleanLine(raw) }));

  const section = findIngredientSection(lines);
  const titleIdx = findTitleIndex(lines, section);
  let title = titleIdx >= 0 ? tidyTitle(lines[titleIdx].clean) : null;

  // Build ingredients.
  const ingredients = [];
  for (const it of section.items) {
    if (it.index === titleIdx) continue;
    for (const seg of splitInline(it.text).flatMap(splitSharedAmount)) {
      const ing = parseIngredientLine(seg);
      if (!ing) continue;
      for (const one of splitCombined(ing)) ingredients.push({ ...one, group: it.group || null });
    }
  }
  // A second list after the steps ("ICING:" then amounts) is part of the recipe too.
  const later = laterIngredientGroups(lines, section);
  for (const it of later) {
    for (const seg of splitInline(it.text).flatMap(splitSharedAmount)) {
      const ing = parseIngredientLine(seg);
      if (ing) for (const one of splitCombined(ing)) ingredients.push({ ...one, group: it.group });
    }
  }
  if (title && ingredients.some((i) => i.raw === lines[titleIdx].clean)) title = null;

  return {
    title,
    servings: findServings(lines),
    ingredients,
    instructions: findInstructions(lines, section, new Set(later.flatMap((x) => [x.index, x.headerIndex]))),
  };
}

// "For the sauce (double for extra saucy):" -> "sauce"; "Sauce Ingredients:" -> "Sauce".
function groupName(c) {
  return c.replace(/\s*\([^)]*\)/, "").replace(/:$/, "").replace(/^for\s+(?:the\s+)?/i, "").replace(/,.*$/, "")
    .replace(/\s+ingredients?$/i, "").trim();
}

// "Hung Curd – ½ cup", "soy sauce: 30 ml": a name, then an amount.
const NAME_AMOUNT_LINE_RE = /^[\p{L}][^\d:–—]{0,40}?(?::|\s[-–—]|[–—])\s*\d/u;

// After the ingredient list: a section name followed by two or more lines with amounts.
function laterIngredientGroups(lines, section) {
  const out = [];
  if (!section.items.length) return out;
  const taken = new Set(section.items.map((x) => x.index));
  for (let i = Math.max(section.end, 0); i < lines.length; i++) {
    const c = lines[i].clean;
    if (!c || taken.has(i) || !isSubHeader(c) || isStopHeader(c)) continue;
    const block = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const t = lines[j].clean;
      if (!t) continue;
      if (!looksLikeIngredient(t) || isSubHeader(t) || isStopHeader(t)) break;
      block.push({ text: t, index: j });
    }
    if (block.filter((b) => startsWithQty(b.text) || NAME_AMOUNT_LINE_RE.test(b.text)).length >= 2) {
      const group = groupName(c);
      for (const b of block) out.push({ ...b, group, headerIndex: i });
      i = j - 1;
    }
  }
  return out;
}

/** Parse a list of ingredient lines (a recipe page's own list), splitting "salt and pepper" as parseRecipe does. */
export function parseIngredientLines(lines) {
  return (lines || []).flatMap((l) => splitSharedAmount(String(l))).map((l) => parseIngredientLine(l)).filter(Boolean).flatMap(splitCombined);
}

// "1 teaspoon salt, black pepper, garlic powder": one amount, then a list of names -> that amount
// of each (the user's rule). Needs two or more names after the first, each a plain food name:
// "1 cup onion, diced", "2 lb chicken, boneless, skinless" and "1 cup cheese, cheddar" stay one item.
function splitSharedAmount(seg) {
  const c = cleanLine(seg).replace(/[.!]+$/, "");
  const q = readQty(c);
  if (q.qty == null || q.isWord || q.qtyMax != null) return [seg];
  const u = readUnit(q.rest);
  // Spoon and cup measures only: "3-4 lb Chuck Roast Salt, pepper" is a run-on, not 3 lb of pepper.
  if (!u || !["tsp", "tbsp", "cup", "pinch", "dash"].includes(u.unit)) return [seg];
  const body = u ? u.rest : q.rest;
  if (/[()[\]]/.test(body)) return [seg];
  const parts = body.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return [seg];
  const names = parts.slice(1).map((p, k, all) => (k === all.length - 1 ? p.replace(/^(?:and|&)\s+/i, "") : p))
    .flatMap((p, k, all) => (k === all.length - 1 ? p.split(/\s+(?:and|&)\s+/) : [p]));
  const plain = (p) => {
    const ws = p.split(/\s+/);
    if (ws.length > 4 || !/^[\p{L}\s'-]+$/u.test(p)) return false;
    if (/\b(?:and|or|plus|such|about|to|for|as|if|at|into|cut|more|extra|each|divided|optional)\b|&/i.test(p)) return false;
    return ws.every((w) => !PREP_SET.has(w.toLowerCase()) && !DESCRIPTOR_SET.has(w.toLowerCase()) && !/(?:ed|ly)$/i.test(w) || /^(?:black|white|red|green|smoked|ground)$/i.test(w))
      && !ws.every((w) => DESCRIPTOR_SET.has(w.toLowerCase()));
  };
  if (!plain(parts[0]) || !names.every(plain)) return [seg];
  const amount = c.slice(0, c.length - body.length).trim();
  return [parts[0], ...names].map((n) => `${amount} ${n}`);
}

// "salt and pepper" -> two ingredients.
function splitCombined(ing) {
  const m = ing.name.match(/^((?:kosher\s+|sea\s+|table\s+|fine\s+)?salt)\s*(?:and|&|\+)\s*((?:freshly\s+)?(?:ground\s+)?(?:black\s+|white\s+)?pepper)$/i);
  if (!m) return [ing];
  return [{ ...ing, name: m[1].toLowerCase() }, { ...ing, name: m[2].replace(/^freshly\s+/i, "").toLowerCase() }];
}

// "Garnish with green onions and sesame seeds", "Top with cheddar cheese", "Season beef (salt, pepper,
// garlic, italian)": inside an ingredient list these name things to buy. Returns item lines or null.
const CUISINE_SEASONING = /^(?:italian|cajun|creole|greek|mexican|taco|jerk|ranch|fajita|cajun|poultry|steak)$/i;
function itemsFromStepLine(s) {
  if (s.split(/\s+/).length > 12) return null;
  const list = (str) => str.replace(/[.!]+$/, "").split(/\s*,\s*(?:and\s+|&\s+)?|\s+(?:and|&)\s+/).map((x) => x.trim()).filter(Boolean);
  let m = s.match(/^(garnish|top|serve|sprinkle|finish)\s+(?:it\s+|them\s+|each\s+)?(?:off\s+)?with\s+(.+)$/i);
  if (m) {
    const why = { garnish: "for garnish", top: "for topping", serve: "for serving", sprinkle: "for topping", finish: "for topping" }[m[1].toLowerCase()];
    return list(m[2]).map((x) => `${x}, ${why}`);
  }
  m = s.match(/^season(?:\s+[a-z]+){0,3}\s*\(([^()]+)\)\.?$/i);
  if (m) return list(m[1]).map((x) => (CUISINE_SEASONING.test(x) ? `${x} seasoning` : x));
  return null;
}

// After a line that is not an ingredient: do more ingredients follow (two amounts in a row, or a
// section name with an amount under it)? Then the line was a step between two lists.
function moreIngredientsAhead(lines, j) {
  const next = [];
  for (let n = j + 1; n < lines.length && next.length < 3; n++) if (lines[n].clean) next.push(lines[n].clean);
  const qtyLine = (c) => c && startsWithQty(c) && looksLikeIngredient(c);
  if (!next.length || isStopHeader(next[0]) || isIngredientHeader(next[0])) return false;
  if (isSubHeader(next[0])) return qtyLine(next[1]) || !!(next[1] && looksLikeIngredient(next[1]) && qtyLine(next[2]));
  return qtyLine(next[0]) && qtyLine(next[1]);
}

function findIngredientSection(lines) {
  const candidates = [];
  for (let i = 0; i < lines.length; i++) {
    const c = lines[i].clean;
    if (!c || !isIngredientHeader(c)) continue;
    // Content on the header line itself: "Ingredients: 2 cups flour, 1 tsp salt".
    const inline = ING_HEADER_RE.test(c) ? c.replace(ING_HEADER_RE, "").trim() : "";
    candidates.push(collectIngredients(lines, i + 1, inline ? { text: inline, index: i } : null, i));
  }
  const score = (sec) => sec.items.filter((x) => startsWithQty(x.text)).length * 2 + sec.items.length;
  let best = null;
  for (const sec of candidates) if (sec.items.length && (!best || score(sec) >= score(best))) best = sec;
  if (best) return best;
  return heuristicSection(lines);
}

function collectIngredients(lines, start, inline, headerIdx) {
  const items = [];
  if (inline) items.push({ text: inline.text, index: inline.index, group: null });
  let group = null;
  let started = items.length > 0;
  let j = start;
  let blanks = 0;
  for (; j < lines.length; j++) {
    const c = lines[j].clean;
    if (!c) {
      blanks++;
      if (started && blanks >= 3) break;
      continue;
    }
    blanks = 0;
    if (isStopHeader(c) || END_OF_RECIPE_RE.test(c) && c.split(/\s+/).length <= 6) break;
    if (isIngredientHeader(c)) break;
    if (isJunk(c)) continue;
    if (isSubHeader(c)) {
      group = groupName(c);
      continue;
    }
    // Copied recipe cards sometimes split "2" / "cups" / "flour" onto separate lines.
    let text = c;
    let k = j;
    while (/^[\d./\s-]+$/.test(text) || (/^[\d./\s-]+\s*[a-z.]+$/i.test(text) && readUnit(readQty(text).rest) && !readUnit(readQty(text).rest).rest)) {
      let n = k + 1;
      while (n < lines.length && !lines[n].clean) n++;
      if (n >= lines.length || isStopHeader(lines[n].clean)) break;
      text = `${text} ${lines[n].clean}`;
      k = n;
    }
    const fromStep = itemsFromStepLine(text);
    if (fromStep) {
      for (const t of fromStep) items.push({ text: t, index: j, group });
      started = true;
      continue;
    }
    if (!looksLikeIngredient(text) && !isPrepNameLine(text)) {
      if (started && moreIngredientsAhead(lines, k)) continue;
      if (started) break;
      if (j - start > 12) break;
      continue;
    }
    items.push({ text, index: j, group });
    started = true;
    j = k;
  }
  return { items, start: headerIdx, end: j, header: true };
}

// No "Ingredients" header: find the best run of ingredient-looking lines.
function heuristicSection(lines) {
  const runs = [];
  let cur = null;
  let group = null;
  let blanks = 0;
  for (let i = 0; i < lines.length; i++) {
    const c = lines[i].clean;
    if (!c) {
      blanks++;
      if (cur && blanks >= 2) {
        runs.push(cur);
        cur = null;
      }
      continue;
    }
    blanks = 0;
    if (isJunk(c)) continue;
    if (isSubHeader(c)) {
      group = groupName(c);
      continue;
    }
    const fromStep = cur ? itemsFromStepLine(c) : null;
    if (fromStep) {
      for (const t of fromStep) cur.items.push({ text: t, index: i, group });
      cur.end = i + 1;
    } else if (looksLikeIngredient(c) && !isStopHeader(c) && !isInstructionHeader(c)) {
      if (!cur) cur = { items: [], start: i, end: i };
      cur.items.push({ text: c, index: i, group });
      cur.end = i + 1;
    } else if (cur && moreIngredientsAhead(lines, i)) {
      continue;
    } else if (cur) {
      runs.push(cur);
      cur = null;
    }
  }
  if (cur) runs.push(cur);
  const qtyCount = (r) => r.items.filter((x) => startsWithQty(x.text)).length;
  let best = null;
  for (const r of runs) {
    if (!best || qtyCount(r) > qtyCount(best) || (qtyCount(r) === qtyCount(best) && r.items.length > best.items.length)) best = r;
  }
  if (!best) return { items: [], start: -1, end: 0, header: false };
  // A leading line with no amount, followed by lines with amounts, is the title, not an ingredient.
  if (qtyCount(best) > 0) {
    while (best.items.length > 1 && !startsWithQty(best.items[0].text) && best.items[0].index === firstContentIndex(lines)) {
      best.items.shift();
    }
  }
  return { ...best, header: false };
}

function firstContentIndex(lines) {
  return lines.findIndex((l) => l.clean && /\p{L}/u.test(l.clean) && !isJunk(l.clean));
}

const NAV_RE = /^(?:home|menu|search|skip\s+to\s+(?:content|main|recipe)|recipes?|subscribe|log\s*in|sign\s+in|sign\s+up|about(?:\s+me|\s+us)?|contact|shop|newsletter|close|share|facebook|pinterest|instagram|twitter|email|by\s+\S.*|posted\s+.*|published\s+.*|updated\s+.*|last\s+updated.*|this\s+post\s+may\s+contain.*|.*\baffiliate\s+links?.*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}.*|\d+\s+comments?|\d+(?:\.\d+)?\s+from\s+\d+\s+(?:votes?|reviews?).*|\d+\s+(?:likes?|views?))$/i;

function findTitleIndex(lines, section) {
  for (let i = 0; i < lines.length; i++) {
    const c = lines[i].clean;
    if (!c || !/\p{L}/u.test(c)) continue;
    if (isJunk(c) || NAV_RE.test(c) || isIngredientHeader(c) || isStopHeader(c) || isInstructionHeader(c)) continue;
    if (/:$/.test(c) && isSubHeader(c)) continue; // "dough:" names a part of the list
    if (/[»›]|\s>\s|^https?:|www\./i.test(c)) continue;
    if (/^(?:serves|servings?|yields?|makes|feeds)\b/i.test(c)) continue;
    // A line that is only a time and/or a serving count ("25min · 8 servings"), not "5 minute garlic bread".
    if (/^(?:\d+\s*(?:min(?:ute)?s?|h(?:ou)?rs?|hours?)\b|\d+\s*(?:servings?|people|portions?)\b|[\s·•|,\-–]+)+$/i.test(c)) continue;
    if (c.length < 3 || c.length > 140) continue;
    if (section.items.some((x) => x.index === i)) return -1; // the first line is already an ingredient
    if (startsWithQty(c) && looksLikeIngredient(c)) return -1;
    return i;
  }
  return -1;
}

function tidyTitle(s) {
  // "Biscoff cinnamon rolls DOUGH": a section name in capitals ends the title line.
  s = s.replace(/\s+(?:INGREDIENTS|DOUGH|FILLING|SAUCE|TOPPING|FROSTING|ICING|GLAZE|MARINADE|CRUST|BATTER|DRESSING)\s*:?\s*$/, "");
  let t = s.replace(/\s*[-–|(]?\s*(?:serves|makes|feeds|yields?|for)\s*:?\s*\d+[^)]*\)?\s*$/i, "").trim();
  if (t.length > 80) {
    const cut = t.match(/^(.{10,80}?)(?:[.!?]\s|\s[-–|]\s|:\s)/);
    t = cut ? cut[1] : `${t.slice(0, 77).replace(/\s+\S*$/, "")}...`;
  }
  return t.replace(/[\s:;,.\-–|]+$/, "").replace(/!{2,}$/, "!").trim() || null;
}

const SERV_NUM = `(?:\\d+(?:\\.\\d+)?|${WORD_NUM_SRC})`;
const SERVINGS_LABEL_RE = new RegExp(
  `(?:^|[^a-z])(?:serves|servings?|yields?|makes|feeds|portions?)\\b\\s*(?:about|approx\\.?|approximately|up\\s+to|around|roughly)?\\s*[:\\-–=]?\\s*(?:about|approx\\.?|approximately|up\\s+to|around|roughly)?\\s*(${SERV_NUM})(?:\\s*(?:-|–|to|or)\\s*(${SERV_NUM}))?\\s*(dozen)?\\s*([a-z]+)?`, "i");
const SERVINGS_TAIL_RE = new RegExp(`\\b(${SERV_NUM})(?:\\s*(?:-|–|to)\\s*${SERV_NUM})?\\s+(?:servings|portions|people|persons|adults|hungry\\s+people)\\b`, "i");

/** Servings from "Serves 4", "Servings: 4-6", "Yield: 2 dozen", "makes 12 cookies", "for 4 people". */
function findServings(lines) {
  const texts = [];
  for (let i = 0; i < lines.length; i++) {
    const c = lines[i].clean;
    if (!c) continue;
    // "Servings" on one line and "4" on the next.
    if (/^(?:servings?|serves|yields?|makes)\s*:?$/i.test(c)) {
      const next = lines.slice(i + 1).find((l) => l.clean);
      if (next) texts.push(`${c} ${next.clean}`);
      continue;
    }
    texts.push(c);
  }
  const toNum = (s) => (/^\d/.test(s) ? parseFloat(s) : WORD_NUMBERS[s.toLowerCase()]);
  for (const t of texts) {
    if (/\bserving\s+size\b|\bper\s+serving\b/i.test(t) && !/\bserves\b/i.test(t)) continue;
    const m = t.match(SERVINGS_LABEL_RE);
    if (!m) continue;
    const word = m[4] ? m[4].toLowerCase() : "";
    if (word && (normalizeUnit(word) && unitKind(normalizeUnit(word)) !== "count" || /^(?:kcal|cal|calories|minutes?|mins?|hours?|inch|in)$/.test(word))) continue;
    let n = toNum(m[1]);
    if (m[3]) n *= 12;
    if (n > 0 && n <= 500) return Math.round(n);
  }
  for (const t of texts) {
    const m = t.match(SERVINGS_TAIL_RE);
    if (m) {
      const n = toNum(m[1]);
      if (n > 0 && n <= 500) return Math.round(n);
    }
  }
  return null;
}

/** Best-effort list of steps. */
function findInstructions(lines, section, skip = new Set()) {
  let start = -1;
  // Prefer an instructions header after the ingredients.
  for (let i = Math.max(0, section.end); i < lines.length; i++) {
    if (lines[i].clean && isInstructionHeader(lines[i].clean)) {
      start = i;
      break;
    }
  }
  if (start < 0) {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].clean && isInstructionHeader(lines[i].clean) && !section.items.some((x) => x.index === i)) {
        start = i;
        break;
      }
    }
  }
  const steps = [];
  const ingIdx = new Set(section.items.map((x) => x.index));
  if (start >= 0) {
    const inline = lines[start].clean.replace(INSTR_HEADER_RE, "").trim();
    if (inline.length > 3) steps.push(inline);
    for (let i = start + 1; i < lines.length && steps.length < 60; i++) {
      const c = lines[i].clean;
      if (!c) continue;
      if (END_OF_RECIPE_RE.test(c) && c.split(/\s+/).length <= 6) break;
      if (isIngredientHeader(c)) break;
      if (skip.has(i) || isJunk(c) || isSubHeader(c) || c.length < 4) continue;
      if (/^(?:yields?|serves|servings?|makes|feeds)\b/i.test(c) && c.split(/\s+/).length <= 6) continue;
      steps.push(c);
    }
    return steps;
  }
  // No header: sentences after the ingredient list.
  for (let i = Math.max(0, section.end); i < lines.length && steps.length < 60; i++) {
    const c = lines[i].clean;
    if (!c || ingIdx.has(i) || skip.has(i)) continue;
    if (END_OF_RECIPE_RE.test(c) && c.split(/\s+/).length <= 6) break;
    if (isJunk(c)) continue;
    if (c.length >= 20 || IMPERATIVE_RE.test(c)) steps.push(c);
  }
  return steps;
}

// Exposed for tests and for the UI (e.g. cleaning pasted captions).
export { cleanLine, splitInline, readQty };
