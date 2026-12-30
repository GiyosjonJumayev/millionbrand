/** Whole amounts written out in words, as contracts and invoices here carry them. Up to 999 999 999 999. */
type Lang = "uz" | "ru" | "en";

const EN1 = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const EN10 = "- - twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const UZ1 = "nol bir ikki uch to‘rt besh olti yetti sakkiz to‘qqiz".split(" ");
const UZ10 = "- o‘n yigirma o‘ttiz qirq ellik oltmish yetmish sakson to‘qson".split(" ");
const RU1 = "ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать".split(" ");
const RU10 = "- - двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто".split(" ");
const RU100 = "- сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот".split(" ");

/** One group of three digits. `fem` is for Russian thousands: одна тысяча, две тысячи. */
function group(n: number, lang: Lang, fem = false): string[] {
  const h = Math.floor(n / 100), r = n % 100, t = Math.floor(r / 10), u = r % 10;
  if (lang === "uz") return [...(h ? [UZ1[h], "yuz"] : []), ...(t ? [UZ10[t]] : []), ...(u ? [UZ1[u]] : [])];
  if (lang === "ru") {
    const one = (x: number) => (fem && x === 1 ? "одна" : fem && x === 2 ? "две" : RU1[x]);
    return [...(h ? [RU100[h]] : []), ...(r >= 20 ? [RU10[t], ...(u ? [one(u)] : [])] : r ? [one(r)] : [])];
  }
  return [...(h ? [EN1[h], "hundred"] : []), ...(r >= 20 ? [EN10[t] + (u ? `-${EN1[u]}` : "")] : r ? [EN1[r]] : [])];
}

const SCALE = {
  uz: [["milliard"], ["million"], ["ming"]],
  ru: [["миллиард", "миллиарда", "миллиардов"], ["миллион", "миллиона", "миллионов"], ["тысяча", "тысячи", "тысяч"]],
  en: [["billion"], ["million"], ["thousand"]],
};
const plural = (n: number, f: string[]) => (f.length === 1 ? f[0] : n % 10 === 1 && n % 100 !== 11 ? f[0] : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? f[1] : f[2]);

export function inWords(n: number, locale: string): string {
  const lang: Lang = locale === "uz" ? "uz" : locale === "ru" || locale === "kk" ? "ru" : "en";
  if (n === 0) return { uz: UZ1, ru: RU1, en: EN1 }[lang][0];
  const parts = [1e9, 1e6, 1e3].flatMap((size, i) => {
    const g = Math.floor(n / size) % 1000;
    return g ? [...group(g, lang, i === 2), plural(g, SCALE[lang][i])] : [];
  });
  return [...parts, ...group(n % 1000, lang)].join(" ");
}
