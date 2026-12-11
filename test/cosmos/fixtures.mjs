// Test-only encoders construct bytes; production never loads a Wasm runtime.
export function bech32(prefix, bytes, overrideWords) {
  const alphabet = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l', words = []; let acc = 0, bits = 0;
  for (const byte of bytes) { acc = ((acc << 8) | byte) & 65535; bits += 8; while (bits >= 5) { bits -= 5; words.push((acc >>> bits) & 31); } }
  if (bits) words.push((acc << (5 - bits)) & 31);
  const data = overrideWords ?? words, expanded = [...prefix].map(x => x.charCodeAt(0) >> 5).concat(0, [...prefix].map(x => x.charCodeAt(0) & 31));
  let check = 1;
  for (const v of [...expanded, ...data, 0, 0, 0, 0, 0, 0]) { const top = check >>> 25; check = (((check & 0x1ffffff) << 5) ^ v) >>> 0; for (const [i, generator] of [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].entries()) if ((top >>> i) & 1) check = (check ^ generator) >>> 0; }
  check = (check ^ 1) >>> 0;
  return prefix + '1' + data.concat(Array.from({ length: 6 }, (_, i) => (check >>> (5 * (5 - i))) & 31)).map(v => alphabet[v]).join('');
}
export const address = bech32('cosmos', Buffer.alloc(20, 1));
export const contractAddress = bech32('wasm', Buffer.alloc(32, 2));
export const hash = 'ab'.repeat(32);
export const uleb = n => { const b = []; do { let next = n % 128; n = Math.floor(n / 128); if (n) next |= 128; b.push(next); } while (n); return b; };
export const wasmName = name => { const b = Buffer.from(name); return [...uleb(b.length), ...b]; };
export const section = (id, data) => [id, ...uleb(data.length), ...data];
export const wasm = (...sections) => Buffer.from([0, 97, 115, 109, 1, 0, 0, 0, ...sections.flat()]);
export const simpleWasm = () => wasm(
  section(1, [1, 0x60, 0, 0]),
  section(2, [1, ...wasmName('env'), ...wasmName('db_read'), 0, 0]),
  section(3, [1, 0]),
  section(5, [1, 1, 1, 2]),
  section(7, [2, ...wasmName('execute'), 0, 1, ...wasmName('memory'), 2, 0]),
  section(10, [1, 2, 0, 0x0b])
);
