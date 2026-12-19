/**
 * Links shown in the "Powered by" footer of every HTML report.
 * Can be overridden at runtime with the PROMO_URL / REPO_URL environment variables.
 */
export const PROMO_URL = process.env.PROMO_URL ?? 'https://apify.com/b.bouhacina/affiliate-spy?fpr=i6ouv';

export const REPO_URL = process.env.REPO_URL ?? 'https://github.com/Weapower/affiliate-spy';

export const ACTOR_NAME = 'Affiliate Spy';

/** Pay-per-event event charged for each page or video analyzed. */
export const CHARGE_EVENT = 'page-analyzed';
