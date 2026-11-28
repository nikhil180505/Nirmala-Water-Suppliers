import fs from 'node:fs';

const file = new URL('../web/i18n/LocaleProvider.tsx', import.meta.url);
const text = fs.readFileSync(file, 'utf8');
const decoder = new TextDecoder('windows-1252');
const codePage = new Map();
for (let byte = 0; byte < 256; byte += 1) {
  codePage.set(decoder.decode(Uint8Array.of(byte)), byte);
}
const utf8 = new TextDecoder('utf-8', { fatal: true });
const repaired = text.replace(/"(?:\\.|[^"\\])*"/g, (quoted) => {
  const value = quoted.slice(1, -1);
  if (!/[à¤âÃÂ]/u.test(value)) return quoted;
  try {
    const bytes = Uint8Array.from([...value].map((character) => {
      const point = character.codePointAt(0);
      if (point >= 0x80 && point <= 0x9f) return point;
      const byte = codePage.get(character);
      if (byte === undefined) throw new Error('Not Windows-1252 text');
      return byte;
    }));
    const clean = utf8.decode(bytes);
    return `"${clean}"`;
  } catch {
    return quoted;
  }
});
fs.writeFileSync(file, repaired, 'utf8');
const after = fs.readFileSync(file, 'utf8');
if (/[à¤]/u.test(after)) throw new Error('Some corrupted Hindi text remains.');
console.log('Repaired corrupted Hindi/UTF-8 strings in LocaleProvider.tsx');
