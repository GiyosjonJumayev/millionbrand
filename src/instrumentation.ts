import type { Instrumentation } from "next";

/** Runs once when the server starts: begins watching for problems (lib/watch.ts). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { startWatch } = await import("./lib/watch");
  startWatch();
}

/** Every error a page or an address didn't handle itself. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { reportError } = await import("./lib/problems");
  reportError(error, request.method, request.path, context.routePath || request.path);
};
