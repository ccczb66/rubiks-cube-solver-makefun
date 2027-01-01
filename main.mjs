#!/usr/bin/env node
/**
 * CLI entry: node main.mjs [cube.txt]
 * cube.txt = 54-char Kociemba facelet string (URFDLB order).
 * If no file, reads from stdin.
 * Prints solution moves to stdout. Stats to stderr.
 */
import * as fs from 'node:fs';
import { Solver } from './solver.js';

async function getCubeStr() {
  const file = process.argv[2];
  if (file) {
    const cubeStr = fs.readFileSync(file, 'utf8').trim().replace(/\s+/g, '');
    if (cubeStr.length !== 54) {
      console.error(`Invalid cube length ${cubeStr.length}, expected 54`);
      process.exit(1);
    }
    return cubeStr;
  }
  // Read from stdin
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const input = Buffer.concat(chunks).toString('utf8').trim().replace(/\s+/g, '');
  if (input.length !== 54) {
    console.error('Usage: node main.mjs <cube.txt> or pipe a 54-char cube string');
    process.exit(1);
  }
  return input;
}

const cubeStr = await getCubeStr();
const t0 = process.hrtime.bigint();
const solver = new Solver();
const moves = solver.solve(cubeStr);
const t1 = process.hrtime.bigint();
const ms = Number(t1 - t0) / 1e6;

if (!moves) {
  console.error('No solution found');
  process.exit(1);
}

console.log(Solver.movesToNames(moves));
console.error(`search: ${ms.toFixed(0)}ms cpu=${ms.toFixed(0)}ms nodes=${solver.nodes}`);
