"use client";

import { usePathname } from "next/navigation";

/** The public site's header and footer. The dashboards have a frame of their own (ConsoleShell). */
export function PublicOnly({ children }: { children: React.ReactNode }) {
  return /^\/\w\w\/(admin|dashboard)(\/|$)/.test(usePathname() ?? "") ? null : <>{children}</>;
}
