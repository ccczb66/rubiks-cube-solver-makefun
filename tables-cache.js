// Optional disk cache for the large move/pruning tables so repeated
// invocations of the solver do not rebuild them (~0.8s) every time.
import * as fs from 'fs';
import * as path from 'path';
import { buildTables } from './tables.js';

const CACHE_FILE = path.join(import.meta.dirname, '.tables-cache.bin');
const MAGIC = Buffer.from('RUBT'); // Rubik Tables
const VERSION = 1;

const TABLE_SPEC = [
  ['twistMove', 'Uint16Array'],
  ['flipMove', 'Uint16Array'],
  ['sliceMove', 'Uint16Array'],
  ['cornerPermMove', 'Uint16Array'],
  ['udEdgePermMove', 'Uint16Array'],
  ['sliceSortedMove', 'Uint16Array'],
  ['prunTwistSlice', 'Uint8Array'],
  ['prunFlipSlice', 'Uint8Array'],
  ['prunCornerSlice', 'Uint8Array'],
  ['prunEdgeSlice', 'Uint8Array'],
];

function saveTables(tables) {
  const parts = [MAGIC, Buffer.alloc(4)];
  parts[1].writeUInt32LE(VERSION);
  for (const [name, typ] of TABLE_SPEC) {
    const arr = tables[name];
    const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32LE(buf.length);
    parts.push(lenBuf, buf);
  }
  fs.writeFileSync(CACHE_FILE, Buffer.concat(parts));
}

function loadTables() {
  if (!fs.existsSync(CACHE_FILE)) return null;
  try {
    const data = fs.readFileSync(CACHE_FILE);
    if (data.length < 8 || !data.subarray(0, 4).equals(MAGIC)) return null;
    if (data.readUInt32LE(4) !== VERSION) return null;
    let offset = 8;
    const tables = {};
    for (const [name, typ] of TABLE_SPEC) {
      if (offset + 4 > data.length) return null;
      const len = data.readUInt32LE(offset);
      offset += 4;
      if (offset + len > data.length) return null;
      const slice = data.subarray(offset, offset + len);
      offset += len;
      if (typ === 'Uint16Array') {
        tables[name] = new Uint16Array(slice.buffer, slice.byteOffset, len / 2);
      } else {
        tables[name] = new Uint8Array(slice.buffer, slice.byteOffset, len);
      }
    }
    // depths is a small object, rebuild or ignore (solver doesn't require it for search)
    return tables;
  } catch {
    return null;
  }
}

export function getTables() {
  let tables = loadTables();
  if (tables) return tables;
  tables = buildTables();
  try { saveTables(tables); } catch { /* ignore write errors */ }
  return tables;
}
