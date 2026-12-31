// Stand-ins for Node's globals. Injected into every file by build.mjs.
import { Buffer as B } from "buffer/";
export const Buffer = B;
export const process = {
  env: { NODE_ENV: "production", DEMO_MODE: "true", SITE_URL: "https://millionbrands.test", DATA_DIR: "/data", RATE_LIMITS: "off", LEAD_SALT: "demo", TELEGRAM_BOT_NAME: "MillionBrandsTestVersion" },
  argv: [], cwd: () => "/app", version: "v22.0.0", versions: {}, platform: "browser", nextTick: (f, ...a) => queueMicrotask(() => f(...a)), on() {}, uptime: () => 0, memoryUsage: () => ({ rss: 0, heapUsed: 0 }),
};
globalThis.Buffer ??= B;
globalThis.process ??= process;
globalThis.setImmediate ??= (f, ...a) => setTimeout(f, 0, ...a);
// Internal addresses the site itself goes through instead of the browser's own address bar and cookies (see runtime.js).
