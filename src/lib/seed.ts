import type Database from "better-sqlite3";
import crypto from "node:crypto";
import { CATEGORIES, GRID } from "./config";
import { siteDay } from "./day";
import { building, demoMode, withSamples } from "./mode";
import { sampleLogoSvg, saveSampleLogo } from "./logo";
import en from "@/i18n/dict/en";

/**
 * Sample data so the wall is not empty in development and demos.
 * Every sample brand is fictional, flagged is_sample = 1, and uses example.com links and 555 numbers.
 * Only a try-out copy gets them (lib/mode.ts); the real site starts empty.
 */

type Hero = [name: string, cat: string, country: string, city: string, color: string, tagline: string, about: string, items: [string, string][], w: number, h: number];

/** Prices in so'm for the Uzbek sample brands: item name, price, group. */
const SAMPLE_PRICES: Record<string, [string, number, string][]> = {
  "Silk Road Coffee": [["Signature beans", 145000, "Coffee"], ["Barista classes", 600000, "Classes"]],
  "Samarkand Ceramics": [["Lagan platters", 450000, "Tableware"], ["Tea sets", 380000, "Tableware"]],
  "Tandir House": [["Patir non", 8000, "Bread"], ["Samsa", 7000, "Samsa"]],
};

const HEROES: Hero[] = [
  ["Silk Road Coffee", "food-drink", "Uzbekistan", "Tashkent", "#7a3e1d", "Small-batch coffee roasted on the old trade route.", "We source beans from growers we know by name and roast them in Tashkent every morning. Our cafés serve pour-overs, cardamom lattes and fresh non bread from the tandir next door.", [["Signature beans", "Washed Ethiopian and Colombian blends, 250 g bags."], ["Café catering", "Coffee bar for events of up to 300 guests."], ["Barista classes", "Weekend courses for beginners."]], 20, 20],
  ["Samarkand Ceramics", "retail", "Uzbekistan", "Samarkand", "#1565c0", "Hand-painted ceramics in the Rishtan tradition.", "A family workshop making plates, bowls and tiles with the cobalt and turquoise glazes our grandparents used. We ship worldwide in protective crates.", [["Lagan platters", "Large serving plates, 30 to 50 cm."], ["Tea sets", "Teapot with six piyola bowls."], ["Custom tiles", "Architectural tiles made to order."]], 20, 20],
  ["Orbit Analytics", "technology", "Germany", "Berlin", "#0f766e", "Dashboards your whole team understands.", "Orbit connects to your sales, marketing and finance tools and turns them into clear, shared dashboards. No data team required.", [["Orbit Cloud", "Hosted analytics from $29 per month."], ["Data onboarding", "We connect your first five sources for you."], ["Training", "Two-hour live workshop for teams."]], 40, 25],
  ["Kestrel Air", "travel", "United Arab Emirates", "Dubai", "#b91c1c", "Short hops across Central Asia and the Gulf.", "A regional airline flying modern turboprops between 18 cities. Free checked bag on every fare.", [["Economy", "One checked bag and a hot meal."], ["Flex fares", "Change your flight with no fee."], ["Cargo", "Next-day freight between hubs."]], 20, 20],
  ["Nurafshon Solar", "home", "Uzbekistan", "Bukhara", "#f59e0b", "Rooftop solar for homes and farms.", "We design, install and maintain solar systems sized to your roof and your bills, with a ten-year workmanship warranty.", [["Home kits", "3 to 10 kW systems with batteries."], ["Farm pumps", "Solar irrigation pumps."], ["Maintenance", "Annual cleaning and inspection."]], 10, 10],
  ["Lumen Dental", "health", "Turkey", "Istanbul", "#0891b2", "Gentle dentistry with clear prices.", "A modern clinic for check-ups, whitening, implants and orthodontics. Every treatment plan comes with a fixed written quote.", [["Check-up and clean", "45-minute visit with X-rays."], ["Clear aligners", "Straightening without metal braces."], ["Implants", "Single tooth to full arch."]], 10, 10],
  ["Meridian Pay", "finance", "United Kingdom", "London", "#4338ca", "Card payments for small shops.", "Meridian Pay gives independent retailers a card reader, online checkout and next-day payouts in one account.", [["Pocket reader", "Accepts cards and phones."], ["Online checkout", "Payment links and web checkout."], ["Next-day payouts", "Money in your bank the next working day."]], 20, 20],
  ["Bloom Academy", "education", "Kazakhstan", "Almaty", "#db2777", "Languages for children, taught through play.", "Small groups of up to eight children learn English, Chinese and Russian with native-speaking teachers.", [["English club", "Ages 5 to 12, twice weekly."], ["Summer camp", "Two-week immersive camp."], ["Online lessons", "One-to-one video classes."]], 10, 10],
  ["Velo Motors", "auto", "South Korea", "Seoul", "#111827", "City electric cars that fit anywhere.", "Velo builds compact electric cars with a 300 km range and a five-year battery warranty.", [["Velo One", "Four seats, 300 km range."], ["Home charger", "Installed in a day."], ["Service plan", "Five years of servicing."]], 40, 25],
  ["Atlas Freight", "services", "Uzbekistan", "Tashkent", "#ea580c", "Trucking and customs across the Silk Road.", "Full and part loads between China, Central Asia and Europe, with customs brokerage handled in-house.", [["Full truck loads", "Door to door, tracked."], ["Groupage", "Pay only for the space you use."], ["Customs brokerage", "Declarations and certificates."]], 10, 10],
  ["Juniper & Co", "fashion", "Italy", "Milan", "#166534", "Linen clothing made to last.", "Shirts, dresses and trousers cut from European linen and sewn in our own atelier.", [["Linen shirts", "Six colours, sizes XS to XXL."], ["Summer dresses", "Midi and maxi lengths."], ["Repairs", "Free mending for life."]], 10, 10],
  ["Pixel Harbor Studios", "media", "Canada", "Toronto", "#7c3aed", "Animation for brands and broadcasters.", "A 40-person studio producing explainer videos, title sequences and children's series.", [["Explainer videos", "60 to 90 seconds."], ["Motion design", "Logos, titles and idents."], ["Series production", "From script to delivery."]], 10, 10],
  ["Golden Valley Honey", "food-drink", "Kyrgyzstan", "Bishkek", "#ca8a04", "Raw mountain honey from wild meadows.", "Our beekeepers move their hives up the Tian Shan every summer. We bottle it raw and unfiltered.", [["White honey", "Creamy sainfoin honey, 500 g."], ["Gift boxes", "Three jars and a wooden dipper."], ["Wholesale", "Buckets for bakeries and cafés."]], 5, 5],
  ["Arka Architects", "home", "Uzbekistan", "Tashkent", "#334155", "Homes designed around courtyards.", "An architecture practice drawing on the hovli courtyard house for modern family homes and boutique hotels.", [["Residential design", "Concept to permits."], ["Interiors", "Furniture and lighting plans."], ["Renovation", "Restoring older houses."]], 5, 5],
  ["Brightline Insurance", "finance", "United States", "Chicago", "#2563eb", "Insurance in plain English.", "Home, renters and small business insurance you can buy in ten minutes, with claims handled by real people.", [["Renters", "From $9 per month."], ["Small business", "Liability and property cover."], ["Claims", "Answered within one working day."]], 10, 10],
  ["Tandir House", "food-drink", "Uzbekistan", "Fergana", "#9a3412", "Bread and samsa from a clay oven.", "Fresh non and samsa baked through the day in our tandir ovens, with delivery across Fergana.", [["Patir non", "Layered flatbread."], ["Samsa", "Beef, pumpkin or chicken."], ["Catering", "Trays for weddings and offices."]], 5, 5],
  ["Northwind Outdoor", "retail", "Norway", "Oslo", "#0e7490", "Gear for cold mornings.", "Jackets, tents and boots tested in the Norwegian winter, with free repairs for two years.", [["Down jackets", "Rated to -25 °C."], ["Tents", "Two to four person."], ["Rentals", "Weekend gear hire."]], 10, 10],
  ["CodeNest", "education", "India", "Bengaluru", "#16a34a", "Learn to code in twelve weeks.", "Part-time evening bootcamps in web development and data, with mentors from local tech companies.", [["Web bootcamp", "JavaScript, React and Node."], ["Data bootcamp", "Python, SQL and dashboards."], ["Career support", "Mock interviews and CV reviews."]], 5, 5],
  ["Aurora Hotels", "travel", "Georgia", "Tbilisi", "#be185d", "Boutique stays in old town houses.", "Five small hotels in restored nineteenth-century houses, each with a rooftop breakfast terrace.", [["Classic rooms", "Courtyard view."], ["Suites", "Balcony and city view."], ["Wine tours", "Day trips to Kakheti."]], 10, 10],
  ["Vita Pharmacy", "health", "Uzbekistan", "Namangan", "#059669", "Your neighbourhood pharmacy, online too.", "Prescriptions, vitamins and baby care with free same-day delivery in the city.", [["Prescriptions", "Upload a photo of your prescription."], ["Vitamins", "Over 400 products."], ["Delivery", "Free over a small minimum order."]], 5, 5],
  ["Quantum Print", "services", "Poland", "Warsaw", "#0f172a", "Business printing, next-day delivery.", "Business cards, flyers, packaging and signage printed on our own presses.", [["Business cards", "From 100 cards."], ["Packaging", "Custom printed boxes."], ["Signage", "Banners and window graphics."]], 5, 5],
  ["Sahro Textiles", "fashion", "Uzbekistan", "Margilan", "#c026d3", "Atlas and adras silk, woven by hand.", "Our weavers in Margilan make ikat silk by hand on traditional looms. We sell fabric by the metre and ready-made pieces.", [["Silk by the metre", "Over 60 ikat patterns."], ["Scarves", "Silk and cotton blends."], ["Workshop tours", "See the weaving process."]], 10, 10],
  ["Harbor FM", "media", "Australia", "Sydney", "#dc2626", "Music and talk for the harbour city.", "An independent radio station with local news, live sessions and advertising packages for local businesses.", [["Radio ads", "30-second spots."], ["Sponsorship", "Show and segment sponsorship."], ["Podcasts", "Production and hosting."]], 5, 5],
  ["GreenCart", "retail", "Netherlands", "Amsterdam", "#65a30d", "Groceries without the plastic.", "A zero-waste grocery delivering in reusable crates that we collect on the next delivery.", [["Weekly box", "Seasonal fruit and vegetables."], ["Pantry refills", "Grains, oil and spices."], ["Office fruit", "Delivered every Monday."]], 5, 5],
];

/** Sample translations of hero taglines (uz, ru). */
const TR: Record<string, [string, string]> = {
  "Silk Road Coffee": ["Qadimiy savdo yo‘lida qovurilgan kichik partiyali qahva.", "Кофе малыми партиями, обжаренный на древнем торговом пути."],
  "Samarkand Ceramics": ["Rishton an’analaridagi qo‘lda bezatilgan sopol buyumlar.", "Керамика ручной росписи в традициях Риштана."],
  "Orbit Analytics": ["Butun jamoangiz tushunadigan dashbordlar.", "Дашборды, понятные всей команде."],
  "Kestrel Air": ["Markaziy Osiyo va Fors ko‘rfazi bo‘ylab qisqa reyslar.", "Короткие перелёты по Центральной Азии и Персидскому заливу."],
  "Nurafshon Solar": ["Uylar va fermalar uchun tom ustidagi quyosh panellari.", "Солнечные панели на крышу для домов и ферм."],
  "Lumen Dental": ["Aniq narxlar bilan nozik stomatologiya.", "Бережная стоматология с понятными ценами."],
  "Meridian Pay": ["Kichik do‘konlar uchun karta orqali to‘lov.", "Оплата картой для небольших магазинов."],
  "Bloom Academy": ["Bolalar uchun o‘yin orqali o‘rgatiladigan tillar.", "Языки для детей через игру."],
  "Velo Motors": ["Hamma joyga sig‘adigan shahar elektromobillari.", "Городские электромобили, которые помещаются везде."],
  "Atlas Freight": ["Ipak yo‘li bo‘ylab yuk tashish va bojxona.", "Грузоперевозки и таможня по Шёлковому пути."],
  "Juniper & Co": ["Uzoq xizmat qiladigan zig‘ir kiyimlar.", "Льняная одежда, которая служит долго."],
  "Pixel Harbor Studios": ["Brendlar va telekanallar uchun animatsiya.", "Анимация для брендов и телеканалов."],
  "Golden Valley Honey": ["Yovvoyi yaylovlardan xom tog‘ asali.", "Сырой горный мёд с диких лугов."],
  "Arka Architects": ["Hovli atrofida loyihalangan uylar.", "Дома, спроектированные вокруг двора."],
  "Brightline Insurance": ["Oddiy tilda sug‘urta.", "Страхование простым языком."],
  "Tandir House": ["Tandirda yopilgan non va somsa.", "Хлеб и самса из тандыра."],
  "Northwind Outdoor": ["Sovuq tonglar uchun jihozlar.", "Снаряжение для холодных утр."],
  "CodeNest": ["O‘n ikki haftada dasturlashni o‘rganing.", "Научитесь программировать за двенадцать недель."],
  "Aurora Hotels": ["Eski shahar uylaridagi butik mehmonxonalar.", "Бутик-отели в домах старого города."],
  "Vita Pharmacy": ["Mahallangizdagi dorixona, endi onlayn ham.", "Аптека рядом с домом, теперь и онлайн."],
  "Quantum Print": ["Biznes uchun bosma, ertasi kuni yetkazish.", "Печать для бизнеса с доставкой на следующий день."],
  "Sahro Textiles": ["Qo‘lda to‘qilgan atlas va adras.", "Атлас и адрас ручного ткачества."],
  "Harbor FM": ["Port shahri uchun musiqa va suhbatlar.", "Музыка и разговоры для города у гавани."],
  "GreenCart": ["Plastiksiz oziq-ovqat.", "Продукты без пластика."],
};
const BLURB_TR: Record<string, [string, string]> = {
  technology: ["O‘sib borayotgan bizneslar uchun dasturiy ta’minot va IT xizmatlari.", "Программы и IT-услуги для растущего бизнеса."],
  "food-drink": ["Har kuni mahalliy tayyorlanadigan yangi taom va ichimliklar.", "Свежая еда и напитки, приготовленные на месте каждый день."],
  fashion: ["G‘amxo‘rlik bilan yaratilgan kiyim va aksessuarlar.", "Одежда и аксессуары, созданные с заботой."],
  travel: ["Siz uchun rejalashtirilgan sayohat va dam olish.", "Поездки и отдых, спланированные для вас."],
  health: ["Butun oila uchun g‘amxo‘rlik va salomatlik.", "Забота и здоровье для всей семьи."],
  finance: ["Odamlar va bizneslar uchun oddiy moliyaviy xizmatlar.", "Простые финансовые услуги для людей и бизнеса."],
  education: ["Haqiqiy ko‘nikmalar beradigan kurslar va repetitorlik.", "Курсы и репетиторство, которые дают реальные навыки."],
  home: ["Uy qurish va jihozlash uchun hamma narsa.", "Всё для строительства и обустройства дома."],
  auto: ["Ishonchli avtomobillar, ehtiyot qismlar va servis.", "Автомобили, запчасти и сервис, которым можно доверять."],
  services: ["Biznesni harakatda ushlab turadigan amaliy xizmatlar.", "Практичные услуги, на которых держится бизнес."],
  retail: ["Adolatli narxlarda sifatli mahsulotlar.", "Качественные товары по честным ценам."],
  media: ["Hikoyalar, musiqa va ko‘ngilochar.", "Истории, музыка и развлечения."],
};

const PRE = ["Nova", "Apex", "Blue", "Sun", "Terra", "Swift", "Cedar", "Iron", "Luna", "Peak", "Coral", "Echo", "Zen", "Orbit", "Prime", "Maple", "Silk", "Amber", "River", "Stone", "Pixel", "Bright", "Urban", "Royal", "Sky", "Oasis", "Falcon", "Lotus", "Vertex", "Polar"];
const SUF: Record<string, string[]> = {
  technology: ["Labs", "Soft", "Cloud", "Systems", "AI"],
  "food-drink": ["Bakery", "Kitchen", "Tea", "Grill", "Foods"],
  fashion: ["Wear", "Atelier", "Studio", "Threads", "Boutique"],
  travel: ["Tours", "Hotels", "Travel", "Trips", "Resorts"],
  health: ["Clinic", "Care", "Fitness", "Spa", "Health"],
  finance: ["Capital", "Pay", "Bank", "Invest", "Finance"],
  education: ["Academy", "School", "Learning", "Tutors", "Institute"],
  home: ["Homes", "Build", "Interiors", "Furniture", "Garden"],
  auto: ["Motors", "Auto", "Tyres", "Garage", "Rentals"],
  services: ["Partners", "Logistics", "Consulting", "Print", "Cleaning"],
  retail: ["Market", "Store", "Mart", "Shop", "Goods"],
  media: ["Media", "Films", "Radio", "Games", "Records"],
};
const BLURB: Record<string, string> = {
  technology: "Software and IT services for growing businesses.",
  "food-drink": "Fresh food and drinks, made locally every day.",
  fashion: "Clothing and accessories designed with care.",
  travel: "Trips and stays planned around you.",
  health: "Care and wellbeing for the whole family.",
  finance: "Simple financial services for people and businesses.",
  education: "Courses and tutoring that build real skills.",
  home: "Everything for building and furnishing a home.",
  auto: "Cars, parts and service you can trust.",
  services: "Practical services that keep businesses running.",
  retail: "Quality products at fair prices.",
  media: "Stories, music and entertainment.",
};
const PLACES: [string, string][] = [["Uzbekistan", "Tashkent"], ["Uzbekistan", "Samarkand"], ["Kazakhstan", "Astana"], ["Turkey", "Ankara"], ["Germany", "Munich"], ["United States", "Austin"], ["United Kingdom", "Manchester"], ["India", "Mumbai"], ["Brazil", "São Paulo"], ["Japan", "Osaka"], ["Spain", "Valencia"], ["Kenya", "Nairobi"], ["Mexico", "Monterrey"], ["Indonesia", "Jakarta"], ["France", "Lyon"]];
const COLORS = ["#1d4ed8", "#b91c1c", "#047857", "#7c3aed", "#c2410c", "#0e7490", "#be123c", "#4d7c0f", "#1e293b", "#a16207", "#0369a1", "#9d174d", "#15803d", "#6d28d9", "#b45309"];

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function hash(pw: string) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
}

/**
 * The first admin, made when there is none yet. ADMIN_EMAIL should be a real inbox: password resets and sign-in
 * alerts go there. Without ADMIN_PASSWORD the real site makes one up and writes it to the server log once;
 * only a try-out copy has the published password.
 */
export function ensureAdmin(db: Database.Database) {
  if (building() || db.prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").get()) return;
  const email = (process.env.ADMIN_EMAIL || "admin@millionbrands.test").trim().toLowerCase();
  const made = process.env.ADMIN_PASSWORD || demoMode() ? "" : crypto.randomBytes(12).toString("base64url");
  const added = db.prepare("INSERT OR IGNORE INTO users (email, name, password_hash, role) VALUES (?,?,?, 'admin')").run(email, "Platform admin", hash(process.env.ADMIN_PASSWORD || made || "admin1234"));
  if (made && added.changes) console.log(`\nAdmin account created. Email: ${email}  Password: ${made}\nChange it after signing in (Security), and set ADMIN_EMAIL to a real inbox before the first start.\n`);
}

export function seedDatabase(db: Database.Database) {
  const r = rng(20261218);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  db.transaction(() => {
    const insCat = db.prepare("INSERT OR IGNORE INTO categories (slug, name) VALUES (?, ?)");
    for (const c of CATEGORIES) insCat.run(c.slug, en.categories[c.slug as keyof typeof en.categories]);

    ensureAdmin(db);
    // A clean launch database has no demo account with a published password.
    if (!withSamples()) return;
    const demoId = Number(
      db.prepare("INSERT INTO users (email, name, password_hash) VALUES (?,?,?)").run("demo@millionbrands.test", "Sample brand owner", process.env.SAMPLE_OWNER_PASSWORD ? hash(process.env.SAMPLE_OWNER_PASSWORD) : "disabled").lastInsertRowid
    );
    // Owner of the other sample brands. It has no usable password, so nobody can sign in as it.
    const sampleOwner = Number(
      db.prepare("INSERT INTO users (email, name, password_hash, status) VALUES (?,?,?, 'suspended')").run("samples@millionbrands.test", "Sample brands", "disabled").lastInsertRowid
    );

    type B = { name: string; cat: string; tr?: [string, string]; country: string; city: string; color: string; tagline: string; about: string; items: [string, string][]; w: number; h: number };
    const brands: B[] = HEROES.map(([name, cat, country, city, color, tagline, about, items, w, h]) => ({ name, cat, country, city, color, tagline, about, items, w, h }));
    const used = new Set(brands.map((b) => b.name));
    const sizes = [...Array(36).fill([10, 10]), ...Array(110).fill([5, 5]), ...Array(140).fill([2, 2]), ...Array(60).fill([1, 1])] as [number, number][];
    for (const [w, h] of sizes) {
      const cat = pick(CATEGORIES).slug;
      let name = "";
      do name = `${pick(PRE)} ${pick(SUF[cat])}`; while (used.has(name));
      used.add(name);
      const [country, city] = pick(PLACES);
      brands.push({ name, cat, tr: BLURB_TR[cat], country, city, color: pick(COLORS), tagline: BLURB[cat], about: `${name} is a ${en.categories[cat as keyof typeof en.categories].toLowerCase()} business based in ${city}, ${country}. ${BLURB[cat]}`, items: [], w, h });
    }

    // Pack placements outward from the middle of the wall, biggest first.
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    const hit = (x: number, y: number, w: number, h: number) =>
      taken.some((t) => x < t.x + t.w + 1 && x + w + 1 > t.x && y < t.y + t.h + 1 && y + h + 1 > t.y);
    const place = (w: number, h: number) => {
      const spread = 70;
      const cx = GRID / 2 + (r() - 0.5) * spread * 2, cy = GRID / 2 + (r() - 0.5) * spread * 1.2;
      const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
      for (let k = 0; k < 400; k++)
        for (let d = -k; d <= k; d++)
          for (const [x, y] of [[x0 + d, y0 - k], [x0 + d, y0 + k], [x0 - k, y0 + d], [x0 + k, y0 + d]])
            if (x >= 0 && y >= 0 && x + w <= GRID && y + h <= GRID && !hit(x, y, w, h)) {
              taken.push({ x, y, w, h });
              return { x, y };
            }
      throw new Error("wall full");
    };

    const insBrand = db.prepare(
      `INSERT INTO brands (user_id, slug, name, tagline, description, category, country, city, website, email, phone, address, color, verified, featured, rights_confirmed, status, is_sample, socials, main_lang, i18n)
       VALUES (@user, @slug, @name, @tagline, @about, @cat, @country, @city, @website, @email, @phone, @address, @color, @verified, @featured, 1, @status, 1, @socials, 'en', @i18n)`
    );
    const setLogo = db.prepare("UPDATE brands SET logo_file = ? WHERE id = ?");
    const insItem = db.prepare("INSERT INTO products_services (brand_id, kind, name, description, position) VALUES (?,?,?,?,?)");
    const setPrice = db.prepare("UPDATE products_services SET price = ?, currency = 'UZS', grp = ? WHERE brand_id = ? AND name = ?");
    const insPl = db.prepare("INSERT INTO placements (brand_id, x, y, w, h, status, published_at) VALUES (?,?,?,?,?,?, datetime('now'))");
    const insUnit = db.prepare("INSERT INTO ad_units (unit, placement_id) VALUES (?, ?)");
    const insEv = db.prepare("INSERT INTO analytics_events (brand_id, day, type, count) VALUES (?,?,?,?)");
    const insOrder = db.prepare("INSERT INTO orders (user_id, placement_id, units, amount_cents, status, paid_at) VALUES (?,?,?,?, 'paid', datetime('now'))");
    const insPay = db.prepare("INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status) VALUES (?, 'demo', ?, ?, 'succeeded')");

    brands.sort((a, b) => b.w * b.h - a.w * a.h);
    brands.forEach((b, i) => {
      const slug = slugify(b.name);
      const ownedByDemo = b.name === "Silk Road Coffee" || b.name === "Tandir House";
      const id = Number(
        insBrand.run({
          user: ownedByDemo ? demoId : sampleOwner, slug, name: b.name, tagline: b.tagline, about: b.about, cat: b.cat, country: b.country, city: b.city,
          website: `https://www.example.com/${slug}`, email: `hello@example.com`, phone: `+1 555 01${String(i % 100).padStart(2, "0")}`,
          address: `${b.city}, ${b.country}`, color: b.color, status: b.name === "Tandir House" ? "draft" : "live", verified: b.items.length ? 1 : r() < 0.4 ? 1 : 0, featured: b.w >= 20 ? 1 : 0,
          i18n: JSON.stringify((() => {
            const t = TR[b.name] ?? b.tr;
            if (!t) return {};
            // Procedural brands have a one-line story, so it translates whole; heroes translate the tagline.
            return b.tr ? { uz: { tagline: t[0], description: t[0] }, ru: { tagline: t[1], description: t[1] } } : { uz: { tagline: t[0] }, ru: { tagline: t[1] } };
          })()),
          socials: JSON.stringify(b.items.length ? { instagram: `https://www.example.com/ig/${slug}`, telegram: `https://www.example.com/tg/${slug}` } : {}),
        }).lastInsertRowid
      );
      setLogo.run(saveSampleLogo(id, sampleLogoSvg(b.name, b.color, i)), id);
      b.items.forEach(([n, d], k) => insItem.run(id, k === 2 ? "service" : "product", n, d, k));
      // Sample prices, so the demo catalog shows prices and order requests.
      for (const [n, price, grp] of SAMPLE_PRICES[b.name] ?? []) setPrice.run(price, grp, id, n);
      const { x, y } = place(b.w, b.h);
      // One sample brand waits in the moderation queue so the admin screen has something to review.
      const status = b.name === "Tandir House" ? "in_review" : "live";
      const pid = Number(insPl.run(id, x, y, b.w, b.h, status).lastInsertRowid);
      for (let yy = y; yy < y + b.h; yy++) for (let xx = x; xx < x + b.w; xx++) insUnit.run(yy * GRID + xx, pid);
      if (ownedByDemo) {
        const oid = Number(insOrder.run(demoId, pid, b.w * b.h, b.w * b.h * 100).lastInsertRowid);
        insPay.run(oid, `seed-${oid}`, b.w * b.h * 100);
      }
      // Sample analytics for the last 30 days, scaled by size.
      const base = Math.sqrt(b.w * b.h);
      for (let d = 0; d < 30; d++) {
        const day = siteDay(d);
        const imp = Math.round(base * (40 + r() * 60) * (1 + (30 - d) / 60));
        insEv.run(id, day, "impression", imp);
        insEv.run(id, day, "wall_click", Math.round(imp * (0.01 + r() * 0.02)));
        insEv.run(id, day, "profile_view", Math.round(imp * (0.012 + r() * 0.02)));
        insEv.run(id, day, "website_click", Math.round(imp * (0.003 + r() * 0.006)));
      }
    });
  })();
}
