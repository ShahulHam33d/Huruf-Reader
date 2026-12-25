const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRecentStore } = require('./recent-store');

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hurufreader-recent-'));
const storePath = path.join(tmpDir, 'recent.json');
const store = createRecentStore(storePath);

console.log('=== HurufReader Phase 7A Recent Store Check ===\n');

try {
  // 1. Add and atomic write check
  const sampleFiles = [];
  for (let i = 1; i <= 55; i++) {
    const fp = path.join(tmpDir, `doc_${i}.pdf`);
    fs.writeFileSync(fp, `%PDF-1.4 dummy ${i}`);
    sampleFiles.push(fp);
  }

  store.add(sampleFiles[0]);
  assert(!fs.existsSync(`${storePath}.tmp`), 'Temp file should be renamed away after atomic write');
  assert(store.has(sampleFiles[0]), 'Added file should be present');
  console.log(`  [add & atomic] PASSED (count=${store.list().length}, leftoverTmp=false)`);

  // 2. Star oldest entry and test dedupe preserving starred flag
  store.toggleStar(sampleFiles[0]);
  assert(store.list().find(e => e.path === sampleFiles[0]).starred === true, 'Star should be true');
  store.add(sampleFiles[0]);
  const deduped = store.list();
  assert(deduped.length === 1, 'Dedupe should keep length at 1');
  assert(deduped[0].starred === true, 'Dedupe should preserve starred flag');
  console.log(`  [star & dedupe] PASSED (count=${deduped.length}, starred=${deduped[0].starred})`);

  // 3. Add 54 more files -> cap at 50 while keeping starred entry
  for (let i = 1; i < sampleFiles.length; i++) {
    store.add(sampleFiles[i]);
  }
  const afterCap = store.list();
  assert(afterCap.length === 50, `Expected 50 entries, got ${afterCap.length}`);
  assert(afterCap.some(e => e.path === sampleFiles[0] && e.starred), 'Starred entry must survive 50-entry cap');
  console.log(`  [cap 50 + keep starred] PASSED (count=${afterCap.length}, oldestStarredKept=true)`);

  // 4. Missing file flagged
  fs.unlinkSync(sampleFiles[0]);
  const missingEntry = store.list().find(e => e.path === sampleFiles[0]);
  assert(missingEntry && missingEntry.exists === false, 'Deleted file should be flagged exists=false');
  console.log(`  [missing file flagged] PASSED (exists=${missingEntry.exists})`);

  // 5. Remove entry
  store.remove(sampleFiles[0]);
  assert(!store.has(sampleFiles[0]), 'Removed file should not be in store');
  console.log(`  [remove] PASSED (count=${store.list().length})`);

  // 6. Clear all
  store.clear();
  assert(store.list().length === 0, 'Store should be empty after clear()');
  console.log(`  [clear] PASSED (count=${store.list().length})`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
