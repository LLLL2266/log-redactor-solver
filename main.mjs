import fs from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Precomputed 256-bit character classification tables for email scanner
const localTbl = new Uint8Array(256);
const domainTbl = new Uint8Array(256);
const letterTbl = new Uint8Array(256);

for (let i = 0; i < 256; i++) {
  const ch = i;
  if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57) || 
      ch === 46 || ch === 95 || ch === 37 || ch === 43 || ch === 45) {
    localTbl[i] = 1;
  }
  if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57) || 
      ch === 46 || ch === 45) {
    domainTbl[i] = 1;
  }
  if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122)) {
    letterTbl[i] = 1;
  }
}

// Regex patterns for tokens and cards
const tokenRegex = /(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g;
const cardRegex = /\b\d{4}(?:[ -]?\d{4}){3}\b/g;

function redactTokens(s) {
  if (!s.includes('k_')) return s;
  return s.replace(tokenRegex, '[KEY]');
}

function redactEmails(s) {
  if (!s.includes('@')) return s;
  
  let out = '';
  let lastEnd = 0;
  let changed = false;
  let atIdx = s.indexOf('@');
  
  while (atIdx !== -1) {
    let l = atIdx - 1;
    while (l >= lastEnd && l >= 0 && localTbl[s.charCodeAt(l)]) {
      l--;
    }
    const localStart = l + 1;
    
    if (localStart < atIdx) {
      let r = atIdx + 1;
      const len = s.length;
      while (r < len && domainTbl[s.charCodeAt(r)]) {
        r++;
      }
      const domainEnd = r;
      
      let bestDot = -1;
      let bestLetterEnd = -1;
      
      for (let i = domainEnd - 1; i > atIdx + 1; i--) {
        if (s.charCodeAt(i) === 46) {
          if (i > atIdx + 1) {
            if (i + 2 < domainEnd && letterTbl[s.charCodeAt(i + 1)] && letterTbl[s.charCodeAt(i + 2)]) {
              let le = i + 1;
              while (le < domainEnd && letterTbl[s.charCodeAt(le)]) {
                le++;
              }
              bestDot = i;
              bestLetterEnd = le;
              break;
            }
          }
        }
      }
      
      if (bestDot !== -1) {
        if (localStart > lastEnd) {
          out += s.slice(lastEnd, localStart);
        }
        out += '[EMAIL]';
        lastEnd = bestLetterEnd;
        changed = true;
      }
    }
    
    atIdx = s.indexOf('@', atIdx + 1);
  }
  
  if (!changed) return s;
  if (lastEnd < s.length) {
    out += s.slice(lastEnd);
  }
  return out;
}

function redactCards(s) {
  const len = s.length;
  if (len < 16) return s;
  let hasFour = false;
  for (let i = 0, limit = len - 3; i < limit; i++) {
    const c0 = s.charCodeAt(i);
    if (c0 >= 48 && c0 <= 57) {
      const c1 = s.charCodeAt(i + 1);
      if (c1 >= 48 && c1 <= 57) {
        const c2 = s.charCodeAt(i + 2);
        if (c2 >= 48 && c2 <= 57) {
          const c3 = s.charCodeAt(i + 3);
          if (c3 >= 48 && c3 <= 57) {
            hasFour = true;
            break;
          }
        }
      }
    }
  }
  if (!hasFour) return s;
  return s.replace(cardRegex, '[CARD]');
}

function processString(s) {
  if (s.length < 5) return s;
  if (!s.includes('k_') && !s.includes('@')) {
    let hasFour = false;
    const len = s.length;
    if (len >= 16) {
      for (let i = 0, limit = len - 3; i < limit; i++) {
        const c0 = s.charCodeAt(i);
        if (c0 >= 48 && c0 <= 57) {
          const c1 = s.charCodeAt(i + 1);
          if (c1 >= 48 && c1 <= 57) {
            const c2 = s.charCodeAt(i + 2);
            if (c2 >= 48 && c2 <= 57) {
              const c3 = s.charCodeAt(i + 3);
              if (c3 >= 48 && c3 <= 57) {
                hasFour = true;
                break;
              }
            }
          }
        }
      }
    }
    if (!hasFour) return s;
  }
  let res = redactTokens(s);
  res = redactEmails(res);
  res = redactCards(res);
  return res;
}

function runFileMode() {
  let entries;
  try {
    entries = fs.readdirSync(inputDir);
  } catch {
    return false;
  }

  let qualifying = [];
  for (let i = 0; i < entries.length; i++) {
    const name = entries[i];
    if (name.length < 3) continue;
    if (name.charCodeAt(name.length - 3) !== 46 || 
        name.charCodeAt(name.length - 2) !== 105 || 
        name.charCodeAt(name.length - 1) !== 110) continue;
        
    const inPath = inputDir + '/' + name;
    try {
      const stat = fs.statSync(inPath);
      if (stat.isFile()) {
        qualifying.push(name);
      }
    } catch {
      // ignore
    }
  }

  if (qualifying.length === 0) {
    return false;
  }

  fs.mkdirSync(outputDir, { recursive: true });

  for (let i = 0; i < qualifying.length; i++) {
    const name = qualifying[i];
    const inPath = inputDir + '/' + name;
    const outName = name.slice(0, -3) + '.out';
    const outPath = outputDir + '/' + outName;

    let buf;
    try {
      buf = fs.readFileSync(inPath);
    } catch {
      continue;
    }

    const inputStr = buf.toString('latin1');
    const outputStr = processString(inputStr);

    if (outputStr === inputStr) {
      fs.writeFileSync(outPath, buf);
    } else {
      fs.writeFileSync(outPath, outputStr, 'latin1');
    }
  }

  return true;
}

function runStdinMode() {
  let buf;
  try {
    buf = fs.readFileSync(0);
  } catch {
    buf = Buffer.alloc(0);
  }
  const inputStr = buf.toString('latin1');
  const outputStr = processString(inputStr);
  if (outputStr === inputStr) {
    fs.writeSync(1, buf);
  } else {
    fs.writeSync(1, Buffer.from(outputStr, 'latin1'));
  }
}

if (!runFileMode()) {
  runStdinMode();
}
