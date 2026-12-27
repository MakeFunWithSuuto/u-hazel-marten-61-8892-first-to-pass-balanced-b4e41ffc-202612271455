import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LF = 0x0a;
const LPAREN = 0x28;
const RPAREN = 0x29;
const LBRACK = 0x5b;
const RBRACK = 0x5d;
const LBRACE = 0x7b;
const RBRACE = 0x7d;

const ACTION_LF = 1;
const ACTION_CLOSE = 2;

// Lookup table for every byte value (0..255):
//   0            -> ignore
//   ACTION_LF    -> line terminator (0x0A)
//   ACTION_CLOSE -> closing bracket byte ) ] }
//   other (> 2)  -> opening bracket; value is the matching closing byte
const BYTE_ACTION = new Uint8Array(256);
BYTE_ACTION[LF] = ACTION_LF;
BYTE_ACTION[LPAREN] = RPAREN;
BYTE_ACTION[LBRACK] = RBRACK;
BYTE_ACTION[LBRACE] = RBRACE;
BYTE_ACTION[RPAREN] = ACTION_CLOSE;
BYTE_ACTION[RBRACK] = ACTION_CLOSE;
BYTE_ACTION[RBRACE] = ACTION_CLOSE;

const CHUNK_SIZE = 262144;

/**
 * Evaluate each LF-terminated line in raw UTF-8 bytes for balanced ASCII brackets ()[]{}.
 * Because UTF-8 never uses bytes < 0x80 inside multibyte sequences, scanning bytes directly
 * is exact for all Unicode inputs, control characters, BOM, NUL, and non-LF separators.
 */
export function checkBrackets(input: Buffer): Buffer {
  const len = input.length;
  if (len === 0) {
    return Buffer.alloc(0);
  }

  let stack = new Uint8Array(65536);
  let top = 0;

  const chunks: Buffer[] = [];
  let outBuf = Buffer.allocUnsafe(CHUNK_SIZE);
  let outPos = 0;

  const emitTrue = (): void => {
    if (outPos + 5 > CHUNK_SIZE) {
      chunks.push(outBuf.subarray(0, outPos));
      outBuf = Buffer.allocUnsafe(CHUNK_SIZE);
      outPos = 0;
    }
    outBuf[outPos] = 0x74;     // t
    outBuf[outPos + 1] = 0x72; // r
    outBuf[outPos + 2] = 0x75; // u
    outBuf[outPos + 3] = 0x65; // e
    outBuf[outPos + 4] = LF;
    outPos += 5;
  };

  const emitFalse = (): void => {
    if (outPos + 6 > CHUNK_SIZE) {
      chunks.push(outBuf.subarray(0, outPos));
      outBuf = Buffer.allocUnsafe(CHUNK_SIZE);
      outPos = 0;
    }
    outBuf[outPos] = 0x66;     // f
    outBuf[outPos + 1] = 0x61; // a
    outBuf[outPos + 2] = 0x6c; // l
    outBuf[outPos + 3] = 0x73; // s
    outBuf[outPos + 4] = 0x65; // e
    outBuf[outPos + 5] = LF;
    outPos += 6;
  };

  let terminatedEarly = false;

  for (let i = 0; i < len; i++) {
    const b = input[i];
    const action = BYTE_ACTION[b];
    if (action === 0) {
      continue;
    }
    if (action === ACTION_LF) {
      if (top === 0) {
        emitTrue();
      } else {
        emitFalse();
        top = 0;
      }
      continue;
    }
    if (action === ACTION_CLOSE) {
      if (top > 0 && stack[top - 1] === b) {
        top--;
        continue;
      }
      emitFalse();
      top = 0;
      const nextLf = input.indexOf(LF, i + 1);
      if (nextLf === -1) {
        terminatedEarly = true;
        break;
      }
      i = nextLf;
      continue;
    }
    // Opening bracket: action holds the expected closing byte.
    if (top === stack.length) {
      const grown = new Uint8Array(stack.length * 2);
      grown.set(stack);
      stack = grown;
    }
    stack[top++] = action;
  }

  // Handle a non-LF-terminated final line defensively, though the spec guarantees trailing LF.
  if (!terminatedEarly && input[len - 1] !== LF) {
    if (top === 0) {
      emitTrue();
    } else {
      emitFalse();
    }
  }

  if (chunks.length === 0) {
    return outBuf.subarray(0, outPos);
  }
  if (outPos > 0) {
    chunks.push(outBuf.subarray(0, outPos));
  }
  return Buffer.concat(chunks);
}

export function run(
  inputDir: string = process.env.MAKEFUN_INPUT_DIR || '/input',
  outputDir: string = process.env.MAKEFUN_OUTPUT_DIR || '/output',
): void {
  const entries = readdirSync(inputDir)
    .filter((name) => name.endsWith('.in'))
    .sort();
  if (entries.length === 0) {
    throw new Error(`No .in file found in ${inputDir}`);
  }
  const inputName = entries[0];
  const caseId = inputName.slice(0, -3);
  const inputPath = join(inputDir, inputName);
  const outputPath = join(outputDir, `${caseId}.out`);

  const data = readFileSync(inputPath);
  const result = checkBrackets(data);
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(outputPath, result);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run();
}
