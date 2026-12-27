import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkBrackets, run } from '../main.ts';

/**
 * Independent reference oracle: strips all non-bracket characters from a line
 * and repeatedly removes adjacent matching pairs (), [], {} until fixed point.
 */
function oracleLine(line: string): boolean {
  let s = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '(' || c === ')' || c === '[' || c === ']' || c === '{' || c === '}') {
      s += c;
    }
  }
  let prev = '';
  while (s.length !== prev.length) {
    prev = s;
    s = s.replace(/\(\)|\[\]|\{\}/g, '');
  }
  return s.length === 0;
}

function runTest(name: string, fn: () => void): void {
  const t0 = performance.now();
  fn();
  const dt = (performance.now() - t0).toFixed(1);
  console.log(`PASS ${name} (${dt} ms)`);
}

// 1. Empty file and only empty lines
runTest('empty-and-only-lf', () => {
  assert.equal(checkBrackets(Buffer.alloc(0)).length, 0);
  assert.equal(checkBrackets(Buffer.from('\n')).toString('utf8'), 'true\n');
  assert.equal(checkBrackets(Buffer.from('\n\n\n\n')).toString('utf8'), 'true\ntrue\ntrue\ntrue\n');
  assert.equal(checkBrackets(Buffer.from('\n()\n\n)(\n\n')).toString('utf8'), 'true\ntrue\ntrue\nfalse\ntrue\n');
});

// 2. Exhaustive all bracket strings of length 0..6 (sum_{k=0}^6 6^k = 55,987 lines)
runTest('exhaustive-length-0-to-6', () => {
  const chars = ['(', ')', '[', ']', '{', '}'];
  const lines: string[] = [''];
  const expected: string[] = ['true'];

  let cur: string[] = [''];
  for (let len = 1; len <= 6; len++) {
    const next: string[] = [];
    for (const prefix of cur) {
      for (const ch of chars) {
        const s = prefix + ch;
        next.push(s);
        lines.push(s);
        expected.push(oracleLine(s) ? 'true' : 'false');
      }
    }
    cur = next;
  }

  const input = Buffer.from(lines.join('\n') + '\n', 'utf8');
  const want = Buffer.from(expected.join('\n') + '\n', 'utf8');
  const got = checkBrackets(input);
  assert.equal(Buffer.compare(got, want), 0);
});

// 3. Separators, control characters, NUL, BOM, Unicode lookalikes, low-byte collisions
runTest('separators-control-unicode', () => {
  const cases: Array<[Buffer, boolean]> = [
    [Buffer.from('\xef\xbb\xbf()', 'binary'), true],
    [Buffer.from('\xef\xbb\xbf(', 'binary'), false],
    [Buffer.from('(\x00)', 'binary'), true],
    [Buffer.from('\x00)', 'binary'), false],
    [Buffer.from('(\x0b\x0c\x1c\x1d\x1e\x1f)', 'binary'), true],
    [Buffer.from('(\u0085)', 'utf8'), true],
    [Buffer.from('(\u2028)', 'utf8'), true],
    [Buffer.from('(\u2029)', 'utf8'), true],
    [Buffer.from('[\u2029(', 'utf8'), false],
    // Code points whose lower byte matches ()[]{} (0x28, 0x29, 0x5B, 0x5D, 0x7B, 0x7D)
    [Buffer.from('(\u0128\u0129\u015b\u015d\u017b\u017d)', 'utf8'), true],
    [Buffer.from('\u0128\u0129\u015b\u015d\u017b\u017d', 'utf8'), true],
    // Fullwidth, CJK, ornamental, angle brackets, entities, quotes, comments, backslashes
    [Buffer.from('\uff08\uff09\u3010\u3011<>{}[]()', 'utf8'), true],
    [Buffer.from('\uff08)', 'utf8'), false],
    [Buffer.from('&#40;)', 'utf8'), false],
    [Buffer.from('"("\'[\'\\{ // ) ] }', 'utf8'), false],
    [Buffer.from('"("\'[\'\\{ // } ] )', 'utf8'), true],
    [Buffer.from('true ( false )', 'utf8'), true],
    [Buffer.from('   \t  ', 'utf8'), true],
  ];

  const inputParts: Buffer[] = [];
  const wantLines: string[] = [];
  for (const [buf, ok] of cases) {
    inputParts.push(buf, Buffer.from('\n'));
    wantLines.push(ok ? 'true' : 'false');
  }
  const got = checkBrackets(Buffer.concat(inputParts));
  assert.equal(got.toString('utf8'), wantLines.join('\n') + '\n');
});

// 4. Deep nests: 10,800 (hidden max) and 70,000 (tests stack growth past 65,536)
runTest('deep-nests-and-stack-growth', () => {
  const mkDeep = (depth: number, breakMiddle: boolean): string => {
    const opens = '([{';
    const closes = ')]}';
    const openArr: string[] = [];
    const closeArr: string[] = [];
    for (let i = 0; i < depth; i++) {
      openArr.push(opens[i % 3]);
      closeArr.push(closes[i % 3]);
    }
    closeArr.reverse();
    if (breakMiddle) {
      closeArr[Math.floor(depth / 2)] = closeArr[Math.floor(depth / 2)] === ')' ? ']' : ')';
    }
    return openArr.join('') + closeArr.join('');
  };

  const lines = [
    mkDeep(10800, false),
    mkDeep(10800, true),
    '('.repeat(10800),
    ')'.repeat(10800),
    mkDeep(70000, false),
    mkDeep(70000, true),
  ];
  const got = checkBrackets(Buffer.from(lines.join('\n') + '\n', 'utf8'));
  assert.equal(got.toString('utf8'), 'true\nfalse\nfalse\nfalse\ntrue\nfalse\n');
});

// 5. Nests level by level (1..72 with fault at each level)
runTest('nests-level-by-level', () => {
  const lines: string[] = [];
  const want: string[] = [];
  for (let d = 1; d <= 72; d++) {
    const open = '('.repeat(d);
    const close = ')'.repeat(d);
    lines.push(open + close);
    want.push('true');
    for (let k = 0; k < d; k++) {
      const badClose = ')'.repeat(k) + ']' + ')'.repeat(d - 1 - k);
      lines.push(open + badClose);
      want.push('false');
    }
  }
  const got = checkBrackets(Buffer.from(lines.join('\n') + '\n', 'utf8'));
  assert.equal(got.toString('utf8'), want.join('\n') + '\n');
});

// 6. Worst-case 12MB file (7 x 1MB lines + 40k bracket lines + deep nests)
runTest('stress-12mb-largest', () => {
  const parts: Buffer[] = [];
  const want: string[] = [];

  // 7 lines of exactly 1,000,000 bytes
  const bigValid = Buffer.from('(' + 'a'.repeat(999998) + ')\n');
  const bigInvalidEarly = Buffer.from(')' + 'a'.repeat(999998) + '(\n');
  const bigInvalidLate = Buffer.from('(' + 'a'.repeat(999998) + ']\n');
  for (let i = 0; i < 3; i++) {
    parts.push(bigValid);
    want.push('true');
  }
  for (let i = 0; i < 2; i++) {
    parts.push(bigInvalidEarly);
    want.push('false');
  }
  for (let i = 0; i < 2; i++) {
    parts.push(bigInvalidLate);
    want.push('false');
  }

  // 40,000-bracket lines
  const b40k = Buffer.from('()[]{}'.repeat(6666) + '()\n');
  for (let i = 0; i < 50; i++) {
    parts.push(b40k);
    want.push('true');
  }

  // Fill to ~12MB with mixed lines
  const mixed = Buffer.from('const x = f(a[0], { b: [1, 2, (3)] }); // comment\n');
  let total = parts.reduce((acc, b) => acc + b.length, 0);
  while (total + mixed.length <= 12_000_000) {
    parts.push(mixed);
    want.push('true');
    total += mixed.length;
  }

  const input = Buffer.concat(parts);
  const t0 = performance.now();
  const got = checkBrackets(input);
  const elapsed = performance.now() - t0;
  assert.equal(got.toString('utf8'), want.join('\n') + '\n');
  assert.ok(elapsed < 1000, `12MB took too long: ${elapsed.toFixed(1)} ms`);
  console.log(`  12MB (${input.length} bytes, ${want.length} lines): ${elapsed.toFixed(1)} ms`);
});

// 7. Worst-case 500,000 lines
runTest('stress-500k-lines', () => {
  const n = 500_000;
  const lines: string[] = new Array(n);
  const want: string[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i % 4 === 0) {
      lines[i] = '';
      want[i] = 'true';
    } else if (i % 4 === 1) {
      lines[i] = '([{}])';
      want[i] = 'true';
    } else if (i % 4 === 2) {
      lines[i] = '([)]';
      want[i] = 'false';
    } else {
      lines[i] = 'x(y)';
      want[i] = 'true';
    }
  }
  const input = Buffer.from(lines.join('\n') + '\n', 'utf8');
  const t0 = performance.now();
  const got = checkBrackets(input);
  const elapsed = performance.now() - t0;
  assert.equal(got.toString('utf8'), want.join('\n') + '\n');
  assert.ok(elapsed < 1000, `500k lines took too long: ${elapsed.toFixed(1)} ms`);
  console.log(`  500k lines (${input.length} bytes): ${elapsed.toFixed(1)} ms`);
});

// 8. End-to-end filesystem run() with MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR
runTest('filesystem-io-end-to-end', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'balanced-test-'));
  try {
    const inDir = join(tmp, 'in');
    const outDir = join(tmp, 'out');
    const fsIn = join(inDir, 'sample-01.in');
    const fsOut = join(outDir, 'sample-01.out');
    mkdirSync(inDir, { recursive: true });
    writeFileSync(fsIn, Buffer.from('\n([{}])\n([)]\n\n', 'utf8'));
    run(inDir, outDir);
    assert.equal(readFileSync(fsOut, 'utf8'), 'true\ntrue\nfalse\ntrue\n');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

