/**
 * Is this a try-out copy or the real site? A production server is the real site unless DEMO_MODE=true says otherwise:
 * no sample brands, no demo accounts or passwords, no test payments, and two-step sign-in for admins.
 * `npm run dev` is a try-out copy unless DEMO_MODE=false.
 */
export const demoMode = () => (process.env.DEMO_MODE ? process.env.DEMO_MODE !== "false" : process.env.NODE_ENV !== "production");

/** Sample brands in a new database: SEED=sample or SEED=empty decides, otherwise only a try-out copy gets them. */
export const withSamples = () => (process.env.SEED ? process.env.SEED !== "empty" : demoMode());

/** `next build` opens a database to draw the first pages. Nobody signs in to that one. */
export const building = () => process.env.NEXT_PHASE === "phase-production-build";
