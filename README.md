# Byte-Scan Balanced Brackets Checker (Node 22)

[![make.fun competition](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc.svg)](https://make.fun/competitions/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc)
[![make.fun rank](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc/MakeFunWithSuuto/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc-202612271455/rank.svg)](https://make.fun/competitions/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc)
[![make.fun reward](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc/MakeFunWithSuuto/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc-202612271455/reward.svg)](https://make.fun/competitions/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc)

Node 22 program for the [make.fun](https://make.fun/competitions/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc) competition **First to pass: balanced brackets checker**.

## Overview

- Reads `/input/<id>.in` (or `$MAKEFUN_INPUT_DIR/<id>.in`) and writes `/output/<id>.out` (or `$MAKEFUN_OUTPUT_DIR/<id>.out`).
- Scans raw UTF-8 bytes directly, splitting lines strictly on LF (`0x0A`) so empty lines (including leading and trailing empty lines), NUL, VT, FF, U+0085, U+2028, U+2029, BOM, emoji, and non-ASCII lookalike brackets are handled without distortion.
- Checks only the six ASCII bracket bytes `( ) [ ] { }` using a reusable, dynamically growing `Uint8Array` stack (no recursion, no depth cap).
- Emits lowercase `true` or `false` followed by a single LF (`0x0A`) for every input line in exact order.
- Uses only Node.js built-in modules (`node:fs`, `node:path`, `node:url`), deterministic, exit code 0.
