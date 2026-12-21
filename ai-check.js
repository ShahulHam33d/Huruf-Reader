const aiProviders = require('./ai-providers');

async function testAdapter(name, config) {
  const start = performance.now();
  const tokens = [];
  const adapter = aiProviders.createAdapter(config);
  const reply = await adapter.chat({
    messages: [{ role: 'user', content: 'Say hello in five words or fewer.' }],
    onToken: (t) => tokens.push(t)
  });
  const elapsedMs = performance.now() - start;
  console.log(`  [${name}] streamed="${tokens.join('').trim() || reply.trim()}" (${elapsedMs.toFixed(1)} ms)`);
}

async function main() {
  console.log('=== HurufReader Phase 5A Headless AI Check ===\n');

  // 1. Wrong port error test
  try {
    const badOllama = aiProviders.createAdapter({
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:59999',
      model: 'qwen2.5:3b'
    });
    await badOllama.chat({ messages: [{ role: 'user', content: 'hi' }] });
    console.log('  [wrong-port] UNEXPECTEDLY SUCCEEDED');
  } catch (err) {
    console.log(`  [wrong-port] plain error -> "${err.message}"`);
  }

  // 2. Cancelled request test
  try {
    const ac = new AbortController();
    const cancelOllama = aiProviders.createAdapter({
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:59999',
      model: 'qwen2.5:3b'
    });
    ac.abort();
    await cancelOllama.chat({
      messages: [{ role: 'user', content: 'hi' }],
      signal: ac.signal
    });
    console.log('  [cancel] UNEXPECTEDLY SUCCEEDED');
  } catch (err) {
    console.log(`  [cancel] stopped cleanly (${err.name})`);
  }

  // 3. Configured adapters (keys from env vars only; never printed)
  console.log('\n--- Adapter Checks ---');

  // Ollama local
  try {
    await testAdapter('ollama', {
      provider: 'ollama',
      baseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
      model: process.env.OLLAMA_MODEL || 'qwen2.5:3b'
    });
  } catch (err) {
    console.log(`  [ollama] not tested (${err.message})`);
  }

  // Groq
  if (process.env.GROQ_API_KEY) {
    try {
      await testAdapter('groq', {
        provider: 'groq',
        apiKey: process.env.GROQ_API_KEY
      });
    } catch (err) {
      console.log(`  [groq] error: ${err.message}`);
    }
  } else {
    console.log('  [groq] not tested (no GROQ_API_KEY)');
  }

  // Google Gemini
  if (process.env.GEMINI_API_KEY) {
    try {
      await testAdapter('gemini', {
        provider: 'gemini',
        apiKey: process.env.GEMINI_API_KEY
      });
    } catch (err) {
      console.log(`  [gemini] error: ${err.message}`);
    }
  } else {
    console.log('  [gemini] not tested (no GEMINI_API_KEY)');
  }

  // Anthropic
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      await testAdapter('anthropic', {
        provider: 'anthropic',
        apiKey: process.env.ANTHROPIC_API_KEY
      });
    } catch (err) {
      console.log(`  [anthropic] error: ${err.message}`);
    }
  } else {
    console.log('  [anthropic] not tested (no ANTHROPIC_API_KEY)');
  }
}

main().catch((err) => {
  console.error('Fatal error:', aiProviders.sanitizeErrorForLog(err));
  process.exit(1);
});
