/**
 * Currency utility functions for multi-currency support.
 */

/** Known currency symbols/codes used in the application */
export const CURRENCY_SYMBOLS: Record<string, string> = {
  XLM: 'XLM',
  USDC: 'USDC',
  USD: '$',
  EUR: '€',
  GBP: '£',
  NGN: '₦',
  KES: 'KES',
  GHS: 'GHS',
  ZAR: 'R',
};

/** Default base currency for conversion normalization */
export const DEFAULT_BASE_CURRENCY = 'XLM';

/**
 * Format an amount with its currency code/symbol.
 * @param amount - The numeric amount
 * @param currency - The currency code (e.g. "XLM", "USDC", "EUR")
 * @returns Formatted string like "50 USDC" or "€25"
 */
export function formatAmount(amount: number | string, currency: string): string {
  const code = (currency || DEFAULT_BASE_CURRENCY).toUpperCase();
  const symbol = CURRENCY_SYMBOLS[code] || code;
  const numericAmount = typeof amount === 'string' ? parseFloat(amount) : amount;

  // For codes that are the same as the symbol (XLM, USDC, etc.), use "50 USDC" format
  if (symbol === code) {
    return `${numericAmount} ${code}`;
  }

  // For symbols like $, €, £, use "€25" format
  return `${symbol}${numericAmount}`;
}

/**
 * Get the display label for a currency code.
 */
export function getCurrencyLabel(currency: string): string {
  const code = (currency || DEFAULT_BASE_CURRENCY).toUpperCase();
  return CURRENCY_SYMBOLS[code] || code;
}

/**
 * Convert an amount from one currency to another using a provided exchange rate.
 * In production, this would call an exchange rate service.
 * For now, the rate must be provided.
 *
 * @param amount - The amount to convert
 * @param fromCurrency - Source currency code
 * @param toCurrency - Target currency code
 * @param exchangeRate - The exchange rate (1 fromCurrency = exchangeRate toCurrency)
 * @returns The converted amount
 */
export function convertAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  exchangeRate: number
): number {
  if (fromCurrency.toUpperCase() === toCurrency.toUpperCase()) {
    return amount;
  }
  return amount * exchangeRate;
}

/**
 * Build conversion metadata for storage alongside a donation.
 */
export function buildConversionMetadata(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  exchangeRate: number
): {
  baseCurrency: string;
  exchangeRate: number;
  convertedAmount: number;
  conversionTimestamp: Date;
} {
  return {
    baseCurrency: toCurrency.toUpperCase(),
    exchangeRate,
    convertedAmount: convertAmount(amount, fromCurrency, toCurrency, exchangeRate),
    conversionTimestamp: new Date(),
  };
}
