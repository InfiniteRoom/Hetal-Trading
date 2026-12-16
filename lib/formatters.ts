/**
 * Utility functions for rounding and formatting currency amounts across the web app.
 * Rule: >= 0.5 rounds UP, < 0.5 rounds DOWN (standard Math.round).
 */

export function roundAmount(val: number | null | undefined): number {
  if (val === null || val === undefined || isNaN(val)) return 0;
  return Math.round(val);
}

export function formatAmount(val: number | null | undefined): string {
  return roundAmount(val).toLocaleString('en-IN');
}

export function formatCurrency(val: number | null | undefined): string {
  return `₹${formatAmount(val)}`;
}

/**
 * Capitalizes the first letter of each word while preserving spaces.
 */
export function toTitleCase(value: string): string {
  return value.replace(/(^|\s)\S/g, (char) => char.toUpperCase());
}

/**
 * Strips non-digit characters and limits to 6 digits for Indian pincodes.
 */
export function sanitizeIndianPincode(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6);
}

/**
 * Validates a 6-digit Indian pincode (cannot start with 0).
 */
export function isValidIndianPincode(value: string): boolean {
  return /^[1-9][0-9]{5}$/.test(value.trim());
}

/**
 * Strips non-digit characters and limits to 10 digits for Indian mobile numbers.
 */
export function sanitizeIndianPhone(value: string): string {
  return value.replace(/\D/g, '').slice(0, 10);
}

/**
 * Validates a 10-digit Indian mobile number (must start with 6-9).
 */
export function isValidIndianPhone(value: string): boolean {
  return /^[6-9][0-9]{9}$/.test(value.trim());
}

/**
 * All 28 States and 8 Union Territories of India.
 */
export const INDIAN_STATES: readonly string[] = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;

const STATE_PINCODE_PREFIXES: Record<string, string[]> = {
  'andaman and nicobar islands': ['744'],
  'andhra pradesh': ['51', '52', '53'],
  'arunachal pradesh': ['790', '791', '792'],
  'assam': ['78'],
  'bihar': ['80', '81', '82', '83', '84', '85'],
  'chandigarh': ['160'],
  'chhattisgarh': ['49'],
  'dadra and nagar haveli and daman and diu': ['396'],
  'delhi': ['11'],
  'goa': ['403'],
  'gujarat': ['36', '37', '38', '39'],
  'haryana': ['12', '13'],
  'himachal pradesh': ['17'],
  'jammu and kashmir': ['18', '19'],
  'jharkhand': ['81', '82', '83'],
  'karnataka': ['56', '57', '58', '59'],
  'kerala': ['67', '68', '69'],
  'ladakh': ['194'],
  'lakshadweep': ['682'],
  'madhya pradesh': ['45', '46', '47', '48'],
  'maharashtra': ['40', '41', '42', '43', '44'],
  'manipur': ['795'],
  'meghalaya': ['793', '794'],
  'mizoram': ['796'],
  'nagaland': ['797', '798'],
  'odisha': ['75', '76', '77'],
  'puducherry': ['605', '607', '609', '533', '673'],
  'punjab': ['14', '15', '16'],
  'rajasthan': ['30', '31', '32', '33', '34'],
  'sikkim': ['737'],
  'tamil nadu': ['60', '61', '62', '63', '64'],
  'telangana': ['50'],
  'tripura': ['799'],
  'uttar pradesh': ['20', '21', '22', '23', '24', '25', '26', '27', '28'],
  'uttarakhand': ['24', '26'],
  'west bengal': ['70', '71', '72', '73', '74'],
};

/**
 * Normalizes a state name to its canonical entry in INDIAN_STATES if matched case-insensitively.
 */
export function normalizeIndianState(state: string): string {
  const trimmed = state.trim().toLowerCase();
  const match = INDIAN_STATES.find((s) => s.toLowerCase() === trimmed);
  return match || state.trim();
}

/**
 * Validates that a 6-digit Indian pincode belongs to the specified Indian state/UT.
 */
export function isValidPincodeForState(pincode: string, state: string): boolean {
  const cleanPincode = pincode.trim();
  if (!isValidIndianPincode(cleanPincode)) return false;
  const prefixes = STATE_PINCODE_PREFIXES[state.trim().toLowerCase()];
  if (!prefixes) return false;
  return prefixes.some((prefix) => cleanPincode.startsWith(prefix));
}

/**
 * Strips non-alphanumeric characters, uppercases, and limits to 15 characters for Indian GSTIN.
 */
export function sanitizeGstNumber(value: string): string {
  return value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
}

/**
 * Validates a 15-character Indian GSTIN (e.g., 24AGWPD0844K1Z7).
 */
export function isValidGstNumber(value: string): boolean {
  return /^(0[1-9]|[1-2][0-9]|3[0-8]|97|99)[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(
    value.trim().toUpperCase()
  );
}
