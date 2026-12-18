import Link from "next/link";
import { Mark } from "./Mark";

export function Footer() {
  return (
    <footer className="mt-auto bg-ink text-white/80">
      <div className="wrap grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="flex items-center gap-2 font-display text-xl font-extrabold text-white"><Mark /> Million Brands</div>
          <p className="mt-3 max-w-xs text-[15px]">Discover. Connect. Grow. A wall of up to one million brands, each one a click away from its story.</p>
        </div>
        <div>
          <h3 className="font-semibold text-white">Explore</h3>
          <ul className="mt-3 space-y-2 text-[15px]">
            <li><Link href="/" className="hover:text-white">The wall</Link></li>
            <li><Link href="/brands" className="hover:text-white">Brand directory</Link></li>
            <li><Link href="/brands?sort=new" className="hover:text-white">Newest brands</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="font-semibold text-white">Advertise</h3>
          <ul className="mt-3 space-y-2 text-[15px]">
            <li><Link href="/advertise" className="hover:text-white">Get your spot</Link></li>
            <li><Link href="/#pricing" className="hover:text-white">Pricing</Link></li>
            <li><Link href="/dashboard" className="hover:text-white">Advertiser dashboard</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="font-semibold text-white">Trust</h3>
          <ul className="mt-3 space-y-2 text-[15px]">
            <li><Link href="/legal#rules" className="hover:text-white">Advertiser rules</Link></li>
            <li><Link href="/legal#terms" className="hover:text-white">Terms</Link></li>
            <li><Link href="/legal#privacy" className="hover:text-white">Privacy</Link></li>
            <li><Link href="/legal#refunds" className="hover:text-white">Refunds and takedowns</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="wrap py-5 text-sm text-white/60">© {new Date().getFullYear()} Million Brands. Brands on this demo are fictional sample data.</div>
      </div>
    </footer>
  );
}
