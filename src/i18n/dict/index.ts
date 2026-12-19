import en, { type Dict } from "./en";
import ru from "./ru";
import uz from "./uz";
import kk from "./kk";
import tr from "./tr";
import { overlay } from "./merge";
import type { Locale } from "../config";

export type { Dict };
// Kazakh and Turkish are drafts: anything not translated yet shows in Russian or English.
const DICTS: Record<Locale, Dict> = { uz, ru, en, kk: overlay(ru, kk), tr: overlay(en, tr) };
export const getDict = (lang: Locale): Dict => DICTS[lang];

/** Translates a server error message (thrown in English) into the visitor's language. */
export function tError(message: string, lang: Locale): string {
  const table = DICTS[lang].errors as Record<string, string>;
  return table[message] ?? message;
}
