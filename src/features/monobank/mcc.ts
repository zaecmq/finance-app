/**
 * MCC (merchant category code) → built-in expense category key (shared/db/seed.ts).
 * Covers the codes that are common in Ukraine; the rest fall back to "other".
 */
const GROUPS: Record<string, (number | [number, number])[]> = {
  groceries: [5411, 5412, 5422, 5441, 5451, 5462, 5499, 5297, 5298, 5300, 5921],
  cafe: [5812, 5813, 5814],
  transport: [4111, 4112, 4121, 4131, 4784, 4789],
  car: [5511, 5521, 5531, 5532, 5533, 5541, 5542, 5552, 5571, 5983, 7511, 7512, 7523, [7531, 7549]],
  utilities: [4900],
  mobile: [4812, 4814, 4816],
  subscriptions: [4899, 5815, 5816, 5817, 5818, 7372],
  health: [5047, 5122, 5912, 5975, 5976, [8011, 8099]],
  clothes: [5137, 5139, 5611, 5621, 5631, 5651, 5661, 5681, 5691, 5697, 5698, 5699, 5948, 5949],
  entertainment: [
    5733, 5735, 7829, 7832, 7841, 7922, 7929, 7932, 7933, 7991, 7993, 7994, 7996, 7998, 7999, 7995,
  ],
  gifts: [5947, 5992],
  education: [5111, 5192, 5942, 5943, 8211, 8220, 8241, 8244, 8249, 8299],
  tech: [5044, 5045, 5065, 5722, 5732, 5734, 5946],
  beauty: [5977, 7230, 7297, 7298],
  sport: [5655, 5940, 5941, 7911, 7941, 7997],
  home: [5021, 5039, 5200, 5211, 5231, 5251, 5261, 5712, 5713, 5714, 5718, 5719],
  household: [5310, 5311, 5331, 5399, 5964, 5965, 5969, 7210, 7211, 7216, 7217],
  pets: [742, 5995],
  kids: [5641, 5945, 8351],
  travel: [[3000, 3299], [3501, 3999], 4411, 4511, 4582, 4722, 7011, 7012, 7032, 7033],
  charity: [8398, 8661],
  bad_habits: [5993],
  insurance: [5960, 6300],
  taxes: [9211, 9222, 9311, 9399, 9402],
}

const MAP = new Map<number, string>()
const RANGES: [number, number, string][] = []
for (const [key, codes] of Object.entries(GROUPS)) {
  for (const c of codes) {
    if (Array.isArray(c)) RANGES.push([c[0], c[1], key])
    else MAP.set(c, key)
  }
}

/** ATM / cash withdrawal */
export const isCashWithdrawal = (mcc: number) => mcc === 6010 || mcc === 6011

/** expense category key for an MCC, or undefined when unknown */
export function expenseKeyForMcc(mcc: number): string | undefined {
  const direct = MAP.get(mcc)
  if (direct) return direct
  return RANGES.find(([a, b]) => mcc >= a && mcc <= b)?.[2]
}

/** income category key from the bank's description */
export function incomeKeyFor(description: string): string {
  const d = description.toLowerCase()
  if (d.includes('кешбек') || d.includes('cashback')) return 'cashback'
  if (d.includes('відсот') || d.includes('процент')) return 'interest'
  if (d.includes('повернення') || d.includes('refund')) return 'refund'
  if (d.includes('зарплат') || d.includes('заробітн')) return 'salary'
  if (d.includes('стипенд')) return 'scholarship'
  return 'other_income'
}

/** "АТБ-Маркет №123" and "атб маркет 45" → same rule key */
export function ruleKey(description: string): string {
  return description
    .toLowerCase()
    .replace(/[№#]\s*\d+/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
