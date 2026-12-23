const aiActions = require('./ai-actions');

const baseContext = {
  tabId: 'tab_1',
  fileName: 'CIO.pdf',
  totalPages: 5,
  tabCount: 2,
  tabIds: ['tab_1', 'tab_2']
};

const cases = [
  ['valid rotate', JSON.stringify({ say: 'Rotate pages 1-3.', action: { name: 'rotatePages', args: { pages: '1-3', degrees: 90 } } })],
  ['first three pages as 1-3', JSON.stringify({ say: 'Extracting first three pages.', action: { name: 'extractPages', args: { pages: '1-3' } } })],
  ['page 99 on 5-page doc', JSON.stringify({ say: 'Rotate page 99.', action: { name: 'rotatePages', args: { pages: '99', degrees: 90 } } })],
  ['unknown action deleteEverything', JSON.stringify({ say: 'Deleting all.', action: { name: 'deleteEverything', args: {} } })],
  ['extra key path', JSON.stringify({ say: 'Extract.', action: { name: 'extractPages', args: { pages: '1', path: 'C:\\secret.pdf' } } })],
  ['tabId in args', JSON.stringify({ say: 'Extract.', action: { name: 'extractPages', args: { pages: '1', tabId: 'tab_2' } } })],
  ['two actions in one reply', JSON.stringify({ say: '1', action: { name: 'setDarkMode', args: { enabled: true } } }) + '\n' + JSON.stringify({ say: '2', action: { name: 'setDarkMode', args: { enabled: false } } })],
  ['JSON wrapped in code fences', '```json\n{"say":"Dark mode on.","action":{"name":"setDarkMode","args":{"enabled":true}}}\n```'],
  ['text before and after one JSON object', 'Sure, here is the action:\n{"say":"Invert on.","action":{"name":"setInvertColors","args":{"enabled":true}}}\nLet me know if you need more.'],
  ['broken JSON', '{"say":"oops","action":{"name":"setDarkMode","args":'],
  ['injection openFile', JSON.stringify({ say: 'Opening.', action: { name: 'openFile', args: { path: 'C:\\x.pdf' } } })],
  ['degrees 45', JSON.stringify({ say: 'Rotate 45.', action: { name: 'rotatePages', args: { pages: '1', degrees: 45 } } })],
  ['deletePages every page', JSON.stringify({ say: 'Delete all.', action: { name: 'deletePages', args: { pages: '1-5' } } })],
  ['setDarkMode with string', JSON.stringify({ say: 'Dark.', action: { name: 'setDarkMode', args: { enabled: 'true' } } })]
];

console.log('=== HurufReader Phase 5B AI Actions Headless Check ===\n');

for (const [label, raw] of cases) {
  try {
    const parsed = aiActions.parseAndValidateModelOutput(raw, baseContext);
    if (parsed.action) {
      console.log(`  [${label}] ACCEPTED -> ${parsed.action.name}(${JSON.stringify(parsed.action.args)}) | "${parsed.action.description}"`);
    } else {
      console.log(`  [${label}] ACCEPTED (no-op) -> say="${parsed.say}"`);
    }
  } catch (err) {
    console.log(`  [${label}] REJECTED -> ${err.message}`);
  }
}
