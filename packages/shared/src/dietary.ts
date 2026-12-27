import { DietPreference, VegType } from './types.js';

export const KNOWN_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  tree_nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  pistachios: 'tree_nut',
  hazelnut: 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cream: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  barley: 'gluten',
  rye: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  crustacean: 'shellfish',
  crustaceans: 'shellfish',
  seafood: 'shellfish',
};

export function canonicalizeAllergen(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/-/g, ' ');
  return ALLERGEN_SYNONYMS[key] ?? key.replace(/\s+/g, '_');
}

export function canonicalizeAllergens(list: readonly string[] | null | undefined): string[] {
  if (!list || !Array.isArray(list)) return [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim().length > 0) {
      seen.add(canonicalizeAllergen(item));
    }
  }
  return Array.from(seen).sort();
}

export function normalizeDietPreference(raw: string): DietPreference {
  const lower = raw.trim().toLowerCase();
  if (lower === 'vegetarian' || lower === 'veg') return 'veg';
  if (lower === 'jain') return 'jain';
  if (lower === 'egg' || lower === 'eggetarian' || lower === 'eggitarian') return 'eggetarian';
  if (lower === 'non-veg' || lower === 'non veg' || lower === 'nonveg') return 'nonveg';
  throw new Error(`Unsupported diet preference: ${raw}`);
}

export function isDishDietCompatible(
  diet: DietPreference,
  vegType: VegType,
  jainFriendly: boolean
): { compatible: boolean; reason?: string } {
  switch (diet) {
    case 'jain':
      if (vegType !== 'veg' || !jainFriendly) {
        return {
          compatible: false,
          reason: `Dish is not Jain-friendly (veg_type=${vegType}, jain_friendly=${jainFriendly}).`,
        };
      }
      return { compatible: true };
    case 'veg':
      if (vegType !== 'veg') {
        return {
          compatible: false,
          reason: `Dish is ${vegType} and incompatible with a vegetarian diet.`,
        };
      }
      return { compatible: true };
    case 'eggetarian':
      if (vegType === 'nonveg') {
        return {
          compatible: false,
          reason: `Dish is non-vegetarian and incompatible with an eggetarian diet.`,
        };
      }
      return { compatible: true };
    case 'nonveg':
      return { compatible: true };
  }
}

export interface AllergenCheckResult {
  safe: boolean;
  conflictingAllergens: string[];
  unknownAllergenData: boolean;
  reason?: string;
}

/**
 * Conservative allergen safety check:
 * - Normalizes synonyms (e.g. peanuts -> peanut, prawns -> shellfish).
 * - If dish allergen metadata is missing/null/undefined or explicitly tagged "unknown",
 *   any user with declared allergens is conservatively blocked.
 * - Cross-checks dish name keywords for high-risk allergens as defense-in-depth.
 */
export function checkDishAllergens(
  userAllergens: readonly string[],
  dishAllergens: readonly string[] | null | undefined,
  dishName?: string
): AllergenCheckResult {
  const normalizedUser = canonicalizeAllergens(userAllergens);
  if (normalizedUser.length === 0) {
    const isUnknown = !Array.isArray(dishAllergens) || dishAllergens.some((a) => a.toLowerCase() === 'unknown');
    return { safe: true, conflictingAllergens: [], unknownAllergenData: isUnknown };
  }

  if (!Array.isArray(dishAllergens)) {
    return {
      safe: false,
      conflictingAllergens: [],
      unknownAllergenData: true,
      reason: 'Allergen data is missing for this dish; conservatively blocked for your safety.',
    };
  }

  const normalizedDish = canonicalizeAllergens(dishAllergens);
  if (normalizedDish.includes('unknown') || normalizedDish.includes('unspecified')) {
    return {
      safe: false,
      conflictingAllergens: [],
      unknownAllergenData: true,
      reason: 'Allergen data is unknown for this dish; cannot verify it is allergen-free.',
    };
  }

  const dishSet = new Set(normalizedDish);

  // Defense-in-depth name check (never relaxes structured allergen tags)
  if (dishName) {
    const lower = dishName.toLowerCase();
    if (/\bpeanut/.test(lower)) dishSet.add('peanut');
    if (/\b(prawn|shrimp|shellfish|crab|lobster)\b/.test(lower)) dishSet.add('shellfish');
    if (/\begg\b/.test(lower)) dishSet.add('egg');
    if (/\b(cashew|almond|walnut|pistachio)\b/.test(lower)) dishSet.add('tree_nut');
    if (/\b(paneer|cheese|butter|ghee|cream|malai|milk|curd|lassi|dahi)\b/.test(lower)) {
      dishSet.add('dairy');
    }
    if (/\b(soy|soya|tofu)\b/.test(lower)) dishSet.add('soy');
  }

  const conflicts = normalizedUser.filter((a) => dishSet.has(a));
  if (conflicts.length > 0) {
    return {
      safe: false,
      conflictingAllergens: conflicts,
      unknownAllergenData: false,
      reason: `Dish contains restricted allergen(s): ${conflicts.join(', ')}.`,
    };
  }

  return { safe: true, conflictingAllergens: [], unknownAllergenData: false };
}

export function validateDishForUser(
  user: { diet: DietPreference; allergens: readonly string[] },
  dish: {
    name: string;
    vegType: VegType;
    jainFriendly: boolean;
    allergens: readonly string[] | null | undefined;
  }
): { allowed: boolean; violations: string[]; code?: 'DIETARY_VIOLATION' | 'ALLERGEN_VIOLATION' } {
  const violations: string[] = [];
  const dietResult = isDishDietCompatible(user.diet, dish.vegType, dish.jainFriendly);
  if (!dietResult.compatible && dietResult.reason) {
    violations.push(dietResult.reason);
  }
  const allergenResult = checkDishAllergens(user.allergens, dish.allergens, dish.name);
  if (!allergenResult.safe && allergenResult.reason) {
    violations.push(allergenResult.reason);
  }
  if (violations.length === 0) {
    return { allowed: true, violations: [] };
  }
  return {
    allowed: false,
    violations,
    code: !allergenResult.safe ? 'ALLERGEN_VIOLATION' : 'DIETARY_VIOLATION',
  };
}
