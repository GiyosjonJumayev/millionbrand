import type { approvedReviews } from "@/lib/community";
import type { Dict } from "@/i18n/dict/en";
import { fill } from "@/i18n/config";
import { Stars } from "../Community";

type Reviews = ReturnType<typeof approvedReviews>;

/** Customers' reviews with the owner's answers. `after` adds something under each one, such as the owner's reply form. */
export function ReviewList({ name, rating, reviews, t, after }: { name: string; rating: { avg: number; count: number }; reviews: Reviews; t: Dict; after?: (r: Reviews[number]) => React.ReactNode }) {
  const g = t.growth;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 id="reviews-title" className="font-display text-2xl font-bold">{g.reviewsTitle}</h2>
        {rating.count > 0 && <span className="flex items-center gap-2 text-[15px] text-muted"><Stars value={rating.avg} /> {rating.avg} · {fill(g.reviewsN, { n: rating.count })}</span>}
      </div>
      {reviews.length === 0 && <p className="mt-3 text-muted">{g.noReviews}</p>}
      <ul className="mt-4 space-y-4">
        {reviews.map((r) => (
          <li key={r.id} className="card p-4">
            <div className="flex flex-wrap items-center gap-3"><Stars value={r.rating} /><span className="font-semibold">{r.author}</span><span className="text-sm text-muted">{r.created_at.slice(0, 10)}</span></div>
            <p className="mt-2 whitespace-pre-line text-[15px]">{r.body}</p>
            {r.reply && <div className="mt-3 rounded-xl bg-paper p-3 text-[15px]"><p className="text-sm font-semibold">{fill(g.replyFrom, { name })}</p><p className="mt-1 whitespace-pre-line">{r.reply}</p></div>}
            {after?.(r)}
          </li>
        ))}
      </ul>
    </>
  );
}
