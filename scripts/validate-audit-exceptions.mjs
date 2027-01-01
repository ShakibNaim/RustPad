import fs from 'node:fs';
import path from 'node:path';

const policyPath = process.argv[2] || path.join('rustpad', 'audit-exceptions.toml');
const outFile = process.argv[3] || '';

if (!fs.existsSync(policyPath)) {
  console.error(`Error: cargo-audit policy file not found: ${policyPath}`);
  process.exit(1);
}

const raw = fs.readFileSync(policyPath, 'utf8');
const lines = raw.split(/\r?\n/);

const entries = [];
let current = null;
let sawEmptyArray = false;

for (let i = 0; i < lines.length; i++) {
  const lineNum = i + 1;
  const line = lines[i].replace(/#.*$/, '').trim();
  if (!line) continue;

  if (line === '[[exception]]') {
    if (sawEmptyArray) {
      console.error(`Line ${lineNum}: Do not combine 'exception = []' with '[[exception]]' tables.`);
      process.exit(1);
    }
    if (current) entries.push(current);
    current = { lineNum, id: '', reason: '', review_by: '' };
    continue;
  }

  if (/^exception\s*=\s*\[\s*\]$/.test(line)) {
    if (current || entries.length > 0) {
      console.error(`Line ${lineNum}: Duplicate or conflicting 'exception = []' declaration.`);
      process.exit(1);
    }
    sawEmptyArray = true;
    continue;
  }

  const kv = line.match(/^([a-z_]+)\s*=\s*"([^"]*)"$/);
  if (!kv || !current) {
    console.error(`Line ${lineNum}: Unsupported or malformed policy line: ${lines[i]}`);
    process.exit(1);
  }

  const [, key, value] = kv;
  if (key === 'id' || key === 'reason' || key === 'review_by') {
    current[key] = value.trim();
  } else {
    console.error(`Line ${lineNum}: Unknown field '${key}' in [[exception]] entry.`);
    process.exit(1);
  }
}

if (current) entries.push(current);

const today = new Date().toISOString().slice(0, 10);
const idPattern = /^RUSTSEC-\d{4}-\d{4,}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const seen = new Set();
const ignoreIds = [];
let hasError = false;

for (const entry of entries) {
  if (!idPattern.test(entry.id)) {
    console.error(`Line ${entry.lineNum}: Invalid advisory id '${entry.id}' (expected RUSTSEC-YYYY-NNNN).`);
    hasError = true;
  } else if (seen.has(entry.id)) {
    console.error(`Line ${entry.lineNum}: Duplicate advisory id '${entry.id}'.`);
    hasError = true;
  } else {
    seen.add(entry.id);
  }

  if (entry.reason.length < 15) {
    console.error(`Line ${entry.lineNum}: Advisory '${entry.id || '?'}' must include a clear written reason (min 15 chars).`);
    hasError = true;
  }

  if (!datePattern.test(entry.review_by) || Number.isNaN(Date.parse(`${entry.review_by}T00:00:00Z`))) {
    console.error(`Line ${entry.lineNum}: Advisory '${entry.id || '?'}' has invalid review_by date '${entry.review_by}' (expected YYYY-MM-DD).`);
    hasError = true;
  } else if (entry.review_by < today) {
    console.error(`Line ${entry.lineNum}: Exception for '${entry.id}' expired on ${entry.review_by} (today is ${today}). Review or remove it.`);
    hasError = true;
  } else {
    ignoreIds.push(entry.id);
  }
}

if (hasError) {
  process.exit(1);
}

console.log(`Validated ${entries.length} cargo-audit exception(s) (policy date: ${today}).`);

if (outFile) {
  const args = ignoreIds.map((id) => `--ignore ${id}`).join(' ');
  fs.appendFileSync(outFile, `ignore_args=${args}\n`);
  fs.appendFileSync(outFile, `exception_count=${ignoreIds.length}\n`);
}
