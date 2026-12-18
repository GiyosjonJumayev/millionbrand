import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { Mark } from "./Mark";
import { SignOut } from "./SignOut";

export async function Header() {
  const user = await currentUser();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <div className="wrap flex h-16 items-center gap-3 sm:gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-display text-[19px] font-800 font-extrabold tracking-tight text-ink">
          <Mark /> <span className="hidden sm:inline">Million <span className="text-brand-600">Brands</span></span>
        </Link>
        <form action="/brands" className="relative hidden min-w-0 max-w-md flex-1 sm:block">
          <label htmlFor="hq" className="sr-only">Search brands</label>
          <input id="hq" name="q" placeholder="Search brands, products, cities" className="input !min-h-10 !rounded-full !pl-10 !bg-paper" />
          <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        </form>
        <nav className="ml-auto hidden items-center gap-5 text-[15px] font-medium text-muted lg:flex">
          <Link href="/brands" className="hover:text-ink">Directory</Link>
          <Link href="/#pricing" className="hover:text-ink">Pricing</Link>
          <Link href="/#how" className="hover:text-ink">How it works</Link>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
          {user ? (
            <>
              {user.role === "admin" && <Link href="/admin" className="btn btn-ghost hidden sm:inline-flex">Admin</Link>}
              <Link href="/dashboard" className="btn btn-ghost">Dashboard</Link>
              <SignOut />
            </>
          ) : (
            <Link href="/login" className="btn btn-ghost hidden sm:inline-flex">Sign in</Link>
          )}
          <Link href="/advertise" className="btn btn-primary">Get your spot</Link>
        </div>
      </div>
    </header>
  );
}
