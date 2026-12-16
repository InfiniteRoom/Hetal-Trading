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
