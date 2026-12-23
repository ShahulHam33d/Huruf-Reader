const REQUEST_TIMEOUT_MS = 120000;

const PROVIDER_PRESETS = {
  none: {
    label: 'None',
    baseUrl: '',
    model: '',
    isCloud: false,
    needsKey: false,
    adapter: null
  },
  ollama: {
    label: 'Ollama (local)',
    baseUrl: 'http://127.0.0.1:11434',
    model: 'qwen2.5:3b',
    isCloud: false,
    needsKey: false,
    adapter: 'ollama'
  },
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    isCloud: true,
    needsKey: true,
    adapter: 'openai'
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    isCloud: true,
    needsKey: true,
    adapter: 'openai'
  },
  custom: {
    label: 'Custom OpenAI-compatible',
    baseUrl: '',
    model: '',
    isCloud: true,
    needsKey: true,
    adapter: 'openai'
  },
  anthropic: {
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-3-7-sonnet-latest',
    isCloud: true,
    needsKey: true,
    adapter: 'anthropic'
  }
};

function sanitizeErrorForLog(err) {
  const msg = err && err.message ? err.message : String(err);
  return msg.replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
            .replace(/sk-[a-zA-Z0-9_-]+/g, '[REDACTED]')
            .replace(/AIza[a-zA-Z0-9_-]+/g, '[REDACTED]');
}

function formatUrlHostPath(urlStr) {
  try {
    const u = new URL(urlStr);
    return `${u.host}${u.pathname}`;
  } catch (_) {
    return String(urlStr || '').split('?')[0];
  }
}

function normalizeBaseUrl(baseUrl) {
  return String(baseUrl || '').trim().replace(/\/+$/, '');
}

function buildEndpointUrl(baseUrl, suffix) {
  const clean = normalizeBaseUrl(baseUrl);
  if (clean.endsWith(suffix)) {
    return clean;
  }
  return `${clean}${suffix}`;
}

async function readErrorBodyText(res) {
  try {
    const raw = await res.text();
    if (!raw) return '';
    let extracted = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.error) {
        extracted = typeof parsed.error === 'string'
          ? parsed.error
          : (parsed.error.message || JSON.stringify(parsed.error));
      } else if (parsed && parsed.message) {
        extracted = parsed.message;
      }
    } catch (_) {}
    const cleaned = sanitizeErrorForLog(String(extracted)).replace(/\s+/g, ' ').trim();
    return cleaned.slice(0, 200);
  } catch (_) {
    return '';
  }
}

function buildHttpError(status, urlStr, bodyText, extraHint) {
  const hostPath = formatUrlHostPath(urlStr);
  let prefix;
  if (status === 401 || status === 403) {
    prefix = 'Invalid API key';
  } else if (status === 404) {
    prefix = 'Not found: check the base URL and model name';
  } else if (status === 429) {
    prefix = 'Rate limit reached';
  } else {
    prefix = `HTTP ${status}`;
  }

  let msg = `${prefix} (HTTP ${status} ${hostPath})`;
  if (bodyText) {
    msg += `: ${bodyText}`;
  }
  if (extraHint) {
    msg += ` — ${extraHint}`;
  }
  const err = new Error(msg);
  err.isHttpError = true;
  err.status = status;
  return err;
}

async function checkOllamaModelInstalled(baseUrl, model, signal) {
  const clean = normalizeBaseUrl(baseUrl).replace(/\/api\/chat$/, '');
  const tagsUrl = `${clean}/api/tags`;
  const res = await fetch(tagsUrl, { method: 'GET', signal });
  if (!res.ok) return null;
  const data = await res.json();
  const models = Array.isArray(data && data.models) ? data.models : [];
  const installed = models.some(m => {
    const name = m && (m.name || m.model || '');
    return name === model || (!model.includes(':') && name === `${model}:latest`);
  });
  if (!installed) {
    const err = new Error(`Model not installed. Run: ollama pull ${model}`);
    err.isHttpError = true;
    err.status = 404;
    return err;
  }
  return null;
}

async function fetchOpenAiModelList(baseUrl, apiKey, signal) {
  try {
    const clean = normalizeBaseUrl(baseUrl).replace(/\/chat\/completions$/, '');
    const modelsUrl = `${clean}/models`;
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(modelsUrl, { method: 'GET', headers, signal });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data && data.data) ? data.data : [];
    return list
      .map(m => m && (m.id || m.name))
      .filter(Boolean)
      .slice(0, 10);
  } catch (_) {
    return [];
  }
}

function mapFetchError(err, provider, baseUrl) {
  if (err && err.name === 'AbortError') {
    return err;
  }
  const msg = (err && err.message ? err.message : String(err)) + ' ' + (err && err.cause ? String(err.cause.code || err.cause.message || '') : '');
  if (provider === 'ollama' && /ECONNREFUSED|fetch failed/i.test(msg)) {
    const host = (baseUrl || 'http://127.0.0.1:11434').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    return new Error(`Ollama is not running at ${host}`);
  }
  if (/timed out/i.test(msg)) {
    return new Error('Request timed out after 120 seconds');
  }
  return new Error('Network error');
}

function createCombinedSignal(externalSignal) {
  const timeoutController = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, REQUEST_TIMEOUT_MS);

  const onExternalAbort = () => timeoutController.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      timeoutController.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: timeoutController.signal,
    wasTimedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  };
}

async function readStreamLines(body, onLine) {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed) onLine(trimmed);
    }
  }
  if (buffer.trim()) {
    onLine(buffer.trim());
  }
}

function createAdapter(config) {
  const provider = config && config.provider ? config.provider : 'none';
  const preset = PROVIDER_PRESETS[provider];
  if (!preset || !preset.adapter) {
    throw new Error('No AI provider selected.');
  }

  const baseUrl = normalizeBaseUrl(config.baseUrl || preset.baseUrl || '');
  const model = (config.model || preset.model || '').trim();
  const apiKey = (config.apiKey || '').trim();

  if (!baseUrl) throw new Error('Base URL is required.');
  if (!model) throw new Error('Model name is required.');
  if (preset.needsKey && !apiKey) throw new Error('Invalid API key');

  return {
    async chat({ messages, signal, onToken, jsonMode = false }) {
      const combined = createCombinedSignal(signal);
      let fullText = '';
      const emit = (token) => {
        if (typeof token === 'string' && token.length > 0) {
          fullText += token;
          if (typeof onToken === 'function') onToken(token);
        }
      };

      try {
        if (preset.adapter === 'ollama') {
          const endpointUrl = buildEndpointUrl(baseUrl, '/api/chat');
          const makeOllamaReq = (useJson) => {
            const bodyObj = {
              model,
              messages,
              stream: true,
              keep_alive: '2m'
            };
            if (useJson) bodyObj.format = 'json';
            return fetch(endpointUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(bodyObj),
              signal: combined.signal
            });
          };
          let res = await makeOllamaReq(jsonMode);
          if (!res.ok) {
            const bodyText = await readErrorBodyText(res);
            if (res.status === 400 && jsonMode) {
              res = await makeOllamaReq(false);
              if (!res.ok) {
                const retryBody = await readErrorBodyText(res);
                throw buildHttpError(res.status, endpointUrl, retryBody);
              }
            } else {
              if (res.status === 404) {
                const tagErr = await checkOllamaModelInstalled(baseUrl, model, combined.signal).catch(() => null);
                if (tagErr) throw tagErr;
              }
              throw buildHttpError(res.status, endpointUrl, bodyText);
            }
          }
          await readStreamLines(res.body, (line) => {
            try {
              const parsed = JSON.parse(line);
              if (parsed.error) throw new Error(parsed.error);
              emit(parsed.message && parsed.message.content);
            } catch (e) {
              if (e instanceof SyntaxError) return;
              throw e;
            }
          });
          return fullText;
        }

        if (preset.adapter === 'openai') {
          const endpointUrl = buildEndpointUrl(baseUrl, '/chat/completions');
          const headers = { 'Content-Type': 'application/json' };
          if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
          const makeOpenAiReq = (useJson) => {
            const bodyObj = {
              model,
              messages,
              stream: true
            };
            if (useJson) bodyObj.response_format = { type: 'json_object' };
            return fetch(endpointUrl, {
              method: 'POST',
              headers,
              body: JSON.stringify(bodyObj),
              signal: combined.signal
            });
          };
          let res = await makeOpenAiReq(jsonMode);
          if (!res.ok) {
            const bodyText = await readErrorBodyText(res);
            if (res.status === 400 && jsonMode) {
              res = await makeOpenAiReq(false);
              if (!res.ok) {
                const retryBody = await readErrorBodyText(res);
                throw buildHttpError(res.status, endpointUrl, retryBody);
              }
            } else {
              let extraHint = '';
              if (res.status === 404) {
                const models = await fetchOpenAiModelList(baseUrl, apiKey, combined.signal);
                if (models.length > 0) {
                  extraHint = `Available models: ${models.join(', ')}`;
                }
              }
              throw buildHttpError(res.status, endpointUrl, bodyText, extraHint);
            }
          }
          await readStreamLines(res.body, (line) => {
            if (!line.startsWith('data:')) return;
            const dataStr = line.slice(5).trim();
            if (dataStr === '[DONE]') return;
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed.error) throw new Error(parsed.error.message || 'Provider error');
              const delta = parsed.choices && parsed.choices[0] && parsed.choices[0].delta;
              emit(delta && delta.content);
            } catch (e) {
              if (e instanceof SyntaxError) return;
              throw e;
            }
          });
          return fullText;
        }

        if (preset.adapter === 'anthropic') {
          const endpointUrl = buildEndpointUrl(baseUrl, '/messages');
          const systemParts = [];
          const userMessages = [];
          for (const m of messages) {
            if (m.role === 'system') systemParts.push(m.content);
            else userMessages.push({ role: m.role, content: m.content });
          }
          const bodyObj = {
            model,
            max_tokens: 2048,
            stream: true,
            messages: userMessages
          };
          if (systemParts.length > 0) {
            bodyObj.system = systemParts.join('\n\n');
          }
          const res = await fetch(endpointUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01'
            },
            body: JSON.stringify(bodyObj),
            signal: combined.signal
          });
          if (!res.ok) {
            const bodyText = await readErrorBodyText(res);
            throw buildHttpError(res.status, endpointUrl, bodyText);
          }
          await readStreamLines(res.body, (line) => {
            if (!line.startsWith('data:')) return;
            const dataStr = line.slice(5).trim();
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed.type === 'error') {
                throw new Error((parsed.error && parsed.error.message) || 'Provider error');
              }
              if (parsed.type === 'content_block_delta' && parsed.delta && parsed.delta.type === 'text_delta') {
                emit(parsed.delta.text);
              }
            } catch (e) {
              if (e instanceof SyntaxError) return;
              throw e;
            }
          });
          return fullText;
        }
      } catch (err) {
        if (combined.wasTimedOut()) {
          const timeoutErr = new Error('Request timed out after 120 seconds');
          console.error(`[AI] ${provider} error: ${timeoutErr.message}`);
          throw timeoutErr;
        }
        if (err && err.name === 'AbortError') {
          throw err;
        }
        const mapped = (err && err.isHttpError)
          ? err
          : mapFetchError(err, provider, baseUrl);
        console.error(`[AI] ${provider} error:`, sanitizeErrorForLog(mapped));
        throw mapped;
      } finally {
        combined.cleanup();
      }
    }
  };
}

module.exports = {
  PROVIDER_PRESETS,
  createAdapter,
  sanitizeErrorForLog
};
