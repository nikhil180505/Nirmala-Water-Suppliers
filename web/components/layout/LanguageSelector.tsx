"use client";

import { useLocale } from "@/i18n/LocaleProvider";

export function LanguageSelector() {
  const { locale, setLocale } = useLocale();
  return (
    <>
      <label className="sr-only" htmlFor="site-language">Language</label>
      <select
        id="site-language"
        aria-label="Language"
        value={locale}
        onChange={(event) => setLocale(event.target.value === "hi" ? "hi" : "en")}
        className="min-h-11 w-[52px] sm:w-[64px] rounded-lg border border-white/15 bg-white/5 px-1 sm:px-1.5 text-xs font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      >
        <option className="text-slate-900" value="en">EN</option>
        <option className="text-slate-900" value="hi">हि</option>
      </select>
    </>
  );
}
