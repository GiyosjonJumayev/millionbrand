"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Looks again every 4 seconds for 2 minutes, while the payment provider confirms to our server. */
export function RefreshUntilPaid() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => { if (++n > 30) clearInterval(id); else if (!document.hidden) router.refresh(); }, 4000);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
