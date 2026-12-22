// Uzbek Cyrillic <-> Latin, so search finds a word in either script.
const C2L: [string, string][] = [
  ["ё", "yo"], ["ю", "yu"], ["я", "ya"], ["ш", "sh"], ["ч", "ch"], ["ў", "o‘"], ["ғ", "g‘"], ["ц", "ts"], ["щ", "sh"],
  ["а", "a"], ["б", "b"], ["в", "v"], ["г", "g"], ["д", "d"], ["е", "e"], ["ж", "j"], ["з", "z"], ["и", "i"], ["й", "y"],
  ["к", "k"], ["л", "l"], ["м", "m"], ["н", "n"], ["о", "o"], ["п", "p"], ["р", "r"], ["с", "s"], ["т", "t"], ["у", "u"],
  ["ф", "f"], ["х", "x"], ["қ", "q"], ["ҳ", "h"], ["ъ", "ʼ"], ["ь", ""], ["ы", "i"], ["э", "e"],
];
const L2C: [string, string][] = [
  ["o‘", "ў"], ["g‘", "ғ"], ["o'", "ў"], ["g'", "ғ"], ["sh", "ш"], ["ch", "ч"], ["yo", "ё"], ["yu", "ю"], ["ya", "я"],
  ["a", "а"], ["b", "б"], ["v", "в"], ["g", "г"], ["d", "д"], ["e", "е"], ["j", "ж"], ["z", "з"], ["i", "и"], ["y", "й"],
  ["k", "к"], ["l", "л"], ["m", "м"], ["n", "н"], ["o", "о"], ["p", "п"], ["r", "р"], ["s", "с"], ["t", "т"], ["u", "у"],
  ["f", "ф"], ["x", "х"], ["q", "қ"], ["h", "ҳ"],
];

function convert(s: string, table: [string, string][]) {
  let out = "";
  for (let i = 0; i < s.length; ) {
    const hit = table.find(([from]) => s.startsWith(from, i));
    if (hit) { out += hit[1]; i += hit[0].length; } else { out += s[i]; i++; }
  }
  return out;
}

export const cyrToLat = (s: string) => convert(s.toLowerCase(), C2L);
export const latToCyr = (s: string) => convert(s.toLowerCase(), L2C);
