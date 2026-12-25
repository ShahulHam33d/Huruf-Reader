const fs = require('fs');
const path = require('path');

const MAX_RECENT = 50;

function normalizePath(filePath) {
  return path.resolve(filePath).toLowerCase();
}

function enforceCap(entries, max = MAX_RECENT) {
  const starred = [];
  const unstarred = [];
  for (const e of entries) {
    if (e.starred) starred.push(e);
    else unstarred.push(e);
  }
  const remainingSlots = Math.max(0, max - starred.length);
  const keptUnstarred = unstarred
    .sort((a, b) => new Date(b.lastOpened).getTime() - new Date(a.lastOpened).getTime())
    .slice(0, remainingSlots);

  const combined = [...starred, ...keptUnstarred];
  combined.sort((a, b) => new Date(b.lastOpened).getTime() - new Date(a.lastOpened).getTime());
  return combined;
}

function createRecentStore(filePath) {
  function readRaw() {
    try {
      if (!fs.existsSync(filePath)) return [];
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!Array.isArray(data)) return [];
      return data.filter(e => e && typeof e.path === 'string' && typeof e.name === 'string');
    } catch (err) {
      console.error('Error reading recent.json:', err.message);
      return [];
    }
  }

  function writeAtomic(entries) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  function add(targetPath) {
    if (typeof targetPath !== 'string' || !targetPath.trim()) return [];
    const resolved = path.resolve(targetPath);
    const norm = normalizePath(resolved);
    let size = 0;
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) return readRaw();
      size = stat.size;
    } catch (_) {
      return readRaw();
    }

    const entries = readRaw();
    const existingIdx = entries.findIndex(e => normalizePath(e.path) === norm);
    let starred = false;
    if (existingIdx !== -1) {
      starred = Boolean(entries[existingIdx].starred);
      entries.splice(existingIdx, 1);
    }

    entries.unshift({
      path: resolved,
      name: path.basename(resolved),
      size,
      lastOpened: new Date().toISOString(),
      starred
    });

    const capped = enforceCap(entries, MAX_RECENT);
    writeAtomic(capped);
    return capped;
  }

  function list() {
    return readRaw().map(e => ({
      path: e.path,
      name: e.name,
      size: typeof e.size === 'number' ? e.size : 0,
      lastOpened: e.lastOpened || '',
      starred: Boolean(e.starred),
      exists: fs.existsSync(e.path)
    }));
  }

  function remove(targetPath) {
    if (typeof targetPath !== 'string') return readRaw();
    const norm = normalizePath(targetPath);
    const next = readRaw().filter(e => normalizePath(e.path) !== norm);
    writeAtomic(next);
    return next;
  }

  function clear() {
    writeAtomic([]);
    return [];
  }

  function toggleStar(targetPath) {
    if (typeof targetPath !== 'string') return readRaw();
    const norm = normalizePath(targetPath);
    const entries = readRaw();
    const item = entries.find(e => normalizePath(e.path) === norm);
    if (!item) return entries;
    item.starred = !item.starred;
    writeAtomic(entries);
    return entries;
  }

  function has(targetPath) {
    if (typeof targetPath !== 'string' || !targetPath.trim()) return false;
    const norm = normalizePath(targetPath);
    return readRaw().some(e => normalizePath(e.path) === norm);
  }

  return {
    MAX_RECENT,
    add,
    list,
    remove,
    clear,
    toggleStar,
    has
  };
}

module.exports = {
  MAX_RECENT,
  createRecentStore,
  enforceCap
};
