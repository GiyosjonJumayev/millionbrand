// A little more sample activity than the usual sample data has, so every part of the owner's dashboard has something to show.
import { defaultSettings } from "@/lib/bookingRules";
export function enrich(db) {
  const b = db.prepare("SELECT id FROM brands WHERE slug = 'silk-road-coffee'").get().id;
  const year = new Date(Date.now() + 365 * 864e5).toISOString();
  db.transaction(() => {
    db.prepare("UPDATE brands SET pro_until = ?, hours = ?, booking = ? WHERE id = ?")
      .run(year, "Mon-Sat 08:00-22:00", JSON.stringify({ ...defaultSettings("Asia/Tashkent"), on: true, places: 4, guests: true }), b);
    const service = db.prepare("INSERT INTO booking_services (brand_id, name, minutes, places, price, position) VALUES (?,?,?,?,?,?)");
    service.run(b, "Table for coffee", 60, 6, "", 0);
    service.run(b, "Barista class", 120, 4, "600 000", 1);
    db.prepare("INSERT INTO brand_offers (brand_id, title, details, coupon, days) VALUES (?,?,?,1,14)").run(b, "Second coffee free", "Buy any coffee and get a second one free. Show the coupon at the till.");
    const user = db.prepare("INSERT INTO users (email, name, password_hash) VALUES (?,?,'disabled')");
    const review = db.prepare("INSERT INTO reviews (brand_id, user_id, rating, body, status) VALUES (?,?,?,?,?)");
    for (const [n, name, stars, text, status] of [[1, "Sample visitor 1", 5, "Sample review: great coffee and a calm place to work.", "approved"], [2, "Sample visitor 2", 4, "Sample review: tasty non bread, a bit busy at lunch.", "approved"], [3, "Sample visitor 3", 5, "Sample review waiting for an admin to check it.", "pending"]])
      review.run(b, Number(user.run(`visitor${n}@millionbrands.test`, name).lastInsertRowid), stars, text, status);
    const ask = db.prepare("INSERT INTO enquiries (brand_id, name, email, phone, message) VALUES (?,?,?,?,?)"), lead = db.prepare("INSERT INTO leads (brand_id, kind, enquiry_id) VALUES (?, 'message', ?)");
    for (const [name, text] of [["Sample customer", "Hello! Can you cater coffee for 40 people next Friday?"], ["Another sample customer", "Do you sell beans by the kilo?"]])
      lead.run(b, Number(ask.run(b, name, "customer@example.com", "+1 555 0100", text).lastInsertRowid));
    // Visits before the usual 30 days, so the weekly and monthly charts have a year to show.
    const visits = db.prepare("INSERT OR IGNORE INTO analytics_events (brand_id, type, day, count) SELECT id, 'profile_view', date('now', '+5 hours', ?), ? FROM brands WHERE slug = ?");
    for (let d = 364; d >= 30; d--) for (const [slug, most] of [["silk-road-coffee", 40], ["tandir-house", 12]])
      visits.run(`-${d} days`, Math.round(most * (1.1 - d / 420) * (0.75 + 0.25 * Math.sin(d * 0.9) + (d % 7 < 2 ? 0.3 : 0))) + 1, slug);
  })();
}
