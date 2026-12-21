// Links back into WeRead: the web reader's address of a book (its id
// coded the way weread.qq.com codes it) and the app's deep link to a
// highlight. The id coding follows obsidian-weread-plugin (MIT,
// github.com/zhaohongxuan/obsidian-weread-plugin).

/** MD5 of an ASCII string, as hex. */
export function md5(text: string): string {
  const bytes = [...unescape(encodeURIComponent(text))].map((c) => c.charCodeAt(0));
  const n = (((bytes.length + 8) >> 6) + 1) * 16;
  const words = new Array<number>(n).fill(0);
  bytes.forEach((b, i) => (words[i >> 2] |= b << ((i % 4) * 8)));
  words[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8);
  words[n - 2] = bytes.length * 8;
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (let o = 0; o < n; o += 16) {
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      const f = r === 0 ? (b & c) | (~b & d) : r === 1 ? (d & b) | (~d & c) : r === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = r === 0 ? i : r === 1 ? (5 * i + 1) % 16 : r === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const s = S[r * 4 + (i % 4)];
      const x = (a + f + K[i] + words[o + g]) | 0;
      [a, d, c] = [d, c, b];
      b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
    }
    [a0, b0, c0, d0] = [(a0 + a) | 0, (b0 + b) | 0, (c0 + c) | 0, (d0 + d) | 0];
  }
  return [a0, b0, c0, d0]
    .map((w) => Array.from({ length: 4 }, (_, i) => ((w >>> (i * 8)) & 0xff).toString(16).padStart(2, "0")).join(""))
    .join("");
}

/** A book id as weread.qq.com's addresses carry it. */
export function codeId(id: string): string {
  const hash = md5(id);
  let kind: string;
  let parts: string[];
  if (/^\d*$/.test(id)) {
    kind = "3";
    parts = [];
    for (let i = 0; i < id.length; i += 9) parts.push(parseInt(id.slice(i, i + 9), 10).toString(16));
  } else {
    kind = "4";
    parts = [[...id].map((c) => c.charCodeAt(0).toString(16)).join("")];
  }
  let out = hash.slice(0, 3) + kind + "2" + hash.slice(-2);
  out += parts.map((p) => p.length.toString(16).padStart(2, "0") + p).join("g");
  if (out.length < 20) out += hash.slice(0, 20 - out.length);
  return out + md5(out).slice(0, 3);
}

export const readerUrl = (bookId: string) => `https://weread.qq.com/web/reader/${codeId(bookId)}`;

/** Opens the WeRead app at a highlight. */
export function highlightUrl(bookId: string, chapterUid: number, range: string): string {
  const [start, end] = range.split("-");
  return `weread://bestbookmark?bookId=${encodeURIComponent(bookId)}&chapterUid=${chapterUid}&rangeStart=${start}&rangeEnd=${end || start}`;
}

/** The web reader at a chapter. */
export const chapterUrl = (bookId: string, chapterUid: number) => `${readerUrl(bookId)}k${codeId(String(chapterUid))}`;
