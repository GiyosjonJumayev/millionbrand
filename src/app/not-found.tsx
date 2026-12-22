import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="font-display text-4xl font-extrabold">This page isn&apos;t on the wall</h1>
      <p className="mt-3 text-muted">The brand may have moved, or the link is wrong.</p>
      <Link href="/" className="btn btn-primary mt-6">Back to the wall</Link>
    </div>
  );
}
