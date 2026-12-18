import fs from 'node:fs';

const KEY_RE = /(?:[sp]k|mfk)_[A-Za-z0-9_-]{12,}/g;
const CARD_RE = /\b(?:\d{4}[- ]?){3}\d{4}\b/g;
const DIGIT_4_RE = /\d{4}/;

const L = new Uint8Array(256);
const D = new Uint8Array(256);
const T = new Uint8Array(256);

for (let i = 0; i < 256; i++) {
  const c = String.fromCharCode(i);
  if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '.' || c === '_' || c === '%' || c === '+' || c === '-') {
    L[i] = 1;
  }
  if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '.' || c === '-') {
    D[i] = 1;
  }
  if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) {
    T[i] = 1;
  }
}

function redactEmail(s) {
  let out = null;
  let last = 0;
  let resume = 0;
  const len = s.length;
  let i = -1;

  while ((i = s.indexOf('@', resume)) !== -1) {
    let ls = i;
    while (ls > resume && L[s.charCodeAt(ls - 1)] === 1) {
      ls--;
    }
    if (ls === i) {
      resume = i + 1;
      continue;
    }

    let j = i + 1;
    while (j < len && D[s.charCodeAt(j)] === 1) {
      j++;
    }

    let bestP = -1;
    let bestTCount = 0;

    for (let k = j - 1; k > i + 1; k--) {
      if (s.charCodeAt(k) === 46) {
        let tCount = 0;
        let tk = k + 1;
        while (tk < len && T[s.charCodeAt(tk)] === 1) {
          tCount++;
          tk++;
        }
        if (tCount >= 2) {
          bestP = k;
          bestTCount = tCount;
          break;
        }
      }
    }

    if (bestP === -1) {
      resume = i + 1;
      continue;
    }

    const end = bestP + 1 + bestTCount;
    out = (out === null ? '' : out) + s.slice(last, ls) + '[EMAIL]';
    last = resume = end;
  }

  return out === null ? s : out + s.slice(last);
}

function redact(buf) {
  const sOriginal = buf.toString('latin1');
  const hasK = sOriginal.includes('k_');
  const hasAt = sOriginal.includes('@');
  const hasCard = DIGIT_4_RE.test(sOriginal);

  if (!hasK && !hasAt && !hasCard) {
    return { modified: false, buf, str: sOriginal };
  }

  let s = sOriginal;
  if (hasK) {
    s = s.replace(KEY_RE, '[KEY]');
  }
  if (hasAt) {
    s = redactEmail(s);
  }
  if (hasCard) {
    s = s.replace(CARD_RE, '[CARD]');
  }

  if (s === sOriginal) {
    return { modified: false, buf, str: sOriginal };
  }

  return { modified: true, buf, str: s };
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let entries = [];
try {
  entries = fs.readdirSync(inputDir, { withFileTypes: true });
} catch {}

let validEntries = [];
for (const entry of entries) {
  if (entry.name.endsWith('.in')) {
    const inPath = inputDir + '/' + entry.name;
    let isFile = false;
    try {
      isFile = fs.statSync(inPath).isFile();
    } catch {}
    if (isFile) {
      validEntries.push({ name: entry.name, inPath });
    }
  }
}

if (validEntries.length === 0) {
  const inputBuf = fs.readFileSync(0);
  const res = redact(inputBuf);
  if (res.modified) {
    process.stdout.write(res.str, 'latin1');
  } else {
    process.stdout.write(res.buf);
  }
} else {
  fs.mkdirSync(outputDir, { recursive: true });
  for (const item of validEntries) {
    const baseName = item.name.slice(0, -3);
    const outPath = outputDir + '/' + baseName + '.out';
    const inputBuf = fs.readFileSync(item.inPath);
    const res = redact(inputBuf);
    if (res.modified) {
      fs.writeFileSync(outPath, res.str, 'latin1');
    } else {
      fs.writeFileSync(outPath, res.buf);
    }
  }
}
