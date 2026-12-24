"use client";

import { useEffect, useRef } from "react";

/** Put inside a row of tabs that scrolls sideways: brings the open tab into view on phones. */
export function ShowActiveTab({ active }: { active: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const nav = ref.current?.parentElement;
    const tab = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (nav && tab) nav.scrollLeft = tab.offsetLeft - nav.offsetLeft - (nav.clientWidth - tab.clientWidth) / 2;
  }, [active]);
  return <span ref={ref} hidden />;
}
