// Display-only prices (BRL). Charges always use the Stripe price IDs; tests/stripe-prices.test.ts fails if these drift from Stripe.
export const MONTHLY_PRICE = 14.9;
export const ANNUAL_PRICE = 139.9;

/** Length of the free trial (first subscription of an account only). Used by Checkout and by the copy on the site. */
export const TRIAL_DAYS = 14;
