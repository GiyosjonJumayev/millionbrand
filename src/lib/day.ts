/**
 * Days are counted on the clock in Tashkent (UTC+5 all year), so "today" in the numbers is the owner's today.
 * Times themselves are stored in UTC.
 */
export const SITE_OFFSET_HOURS = 5;
export const siteDay = (daysAgo = 0, now = Date.now()) => new Date(now + SITE_OFFSET_HOURS * 36e5 - daysAgo * 864e5).toISOString().slice(0, 10);
/** SQL for the day of a UTC time column. */
export const dayOf = (column: string) => `date(${column}, '+${SITE_OFFSET_HOURS} hours')`;
