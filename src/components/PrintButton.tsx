"use client";

export function PrintButton({ label }: { label: string }) {
  return <button className="btn btn-primary print:hidden" onClick={() => window.print()}>{label}</button>;
}
