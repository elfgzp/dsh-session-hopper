const LIMIT = 4 * 1024 * 1024;
const IDLE_MS = 120_000;
const CONCURRENT = 4;
const OPEN = 1;

export function poolError(code, safeToRetry = false) {
  return Object.assign(new Error(code), { code, safeToRetry });
}

const str = value => typeof value === 'string';
const fields = (obj, keys, valid) => Object.fromEntries(keys.flatMap(
  k => valid(obj?.[k]) ? [[k, obj[k]]] : []));
const textFields = (obj, keys) => fields(obj, keys, str);

function cleanBlock(block) {
  if (['text', 'reasoning'].includes(block?.type) && str(block.text)) {
    return { type: block.type, text: block.text };
  }
  if (block?.type === 'tool-call' && [block.id, block.name, block.arguments].every(str)) {
    return { type: 'tool-call', ...textFields(block, ['id', 'name', 'arguments']) };
  }
  throw poolError('HOPPER_UNSUPPORTED_INPUT');
}

export function requestOptions(options) {
  if (!Array.isArray(options?.messages)) throw poolError('HOPPER_BAD_REQUEST');
  const messages = options.messages.flatMap((msg, i) => {
    // The adapter advertises no incremental tool updates, so only the active tool list goes over the wire.
    if (msg?.role === 'developer') return [];
    if (!['user', 'system', 'assistant', 'tool'].includes(msg?.role) || !Array.isArray(msg.content)) {
      throw poolError('HOPPER_UNSUPPORTED_INPUT');
    }
    const message = { role: msg.role, id: `hopper-message-${i}`, content: msg.content.map(cleanBlock) };
    if (msg.role === 'tool') {
      if (!str(msg.toolCallId)) throw poolError('HOPPER_BAD_REQUEST');
      message.toolCallId = msg.toolCallId;
      message.isError = msg.isError === true;
      message.source = { kind: 'tool', callId: msg.toolCallId };
    } else if (msg.role === 'assistant') {
      message.source = { kind: 'model', provider: 'hopper-history', model: 'history' };
    } else {
      message.source = { kind: msg.role === 'system' ? 'system-prompt' : 'user' };
    }
    return [message];
  });
  const tools = Array.isArray(options.tools) ? options.tools.map(tool => {
    if (!str(tool?.name) || !str(tool.description) || !tool.parameters || typeof tool.parameters !== 'object'
        || Array.isArray(tool.parameters)) throw poolError('HOPPER_BAD_REQUEST');
    return { name: tool.name, description: tool.description, parameters: tool.parameters };
  }) : undefined;
  return {
    messages, tools, ...textFields(options, ['system', 'reasoningEffort']),
    ...fields(options, ['maxTokens'], n => Number.isSafeInteger(n) && n > 0),
    ...fields(options, ['temperature'], Number.isFinite),
    ...(Array.isArray(options.stop) && options.stop.every(str) ? { stop: options.stop } : {}),
  };
}

const int = value => Number.isSafeInteger(value) && value >= 0;
const FINISH = new Set(['stop', 'tool-calls', 'max-tokens', 'error', 'aborted']);
const SAFE_CODES = new Set(['RATE_LIMITED', 'QUOTA_EXCEEDED', 'ABORTED', 'TOO_MANY_REQUESTS', 'HTTP_429']);
export function cleanChunk(chunk) {
  if (chunk?.type === 'usage') {
    return { type: 'usage', usage: fields(chunk.usage, [
      'inputTokens', 'outputTokens', 'totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens',
    ], int) };
  }
  if (chunk?.type === 'finish' && FINISH.has(chunk.reason?.kind)) {
    const kind = chunk.reason.kind;
    if (['error', 'aborted'].includes(kind)) {
      const f = chunk.reason.failure;
      return { type: 'finish', reason: { kind, failure: {
        message: kind === 'aborted' ? 'Shared model call cancelled' : 'Shared model provider failed',
        code: SAFE_CODES.has(f?.code) ? f.code : 'HOPPER_UPSTREAM',
        ...fields(f, ['status', 'providerRetryAfterMs'], int),
      } } };
    }
    return { type: 'finish', reason: { kind } };
  }
  if (int(chunk?.index)) {
    const { type, index } = chunk;
    if (type === 'block-start' && ['text', 'reasoning', 'tool-call'].includes(chunk.blockType)) {
      return { type, index, blockType: chunk.blockType };
    }
    if (type === 'block-end') return { type, index, block: cleanBlock(chunk.block) };
    if (['text-delta', 'reasoning-delta'].includes(type) && str(chunk.text)) return { type, index, text: chunk.text };
    if (type === 'tool-call-delta' && str(chunk.id) && str(chunk.argumentsDelta)) {
      return { type, index, ...textFields(chunk, ['id', 'name', 'argumentsDelta']) };
    }
  }
  throw poolError('HOPPER_BAD_STREAM');
}

function encode(value) {
  const frame = Buffer.from(JSON.stringify(value));
  if (frame.length > LIMIT) throw poolError('HOPPER_PAYLOAD_TOO_LARGE');
  return frame;
}

function send(ws, frame) {
  return new Promise((resolve, reject) => {
    if (ws.readyState !== OPEN) return reject(poolError('HOPPER_DISCONNECTED'));
    ws.send(frame, { binary: true }, error => error ? reject(poolError('HOPPER_DISCONNECTED')) : resolve());
  });
}

// The relay is an opaque binary pipe after its ready record. Buffer only a bounded amount when the reader stalls.
export async function* exchange(open, request, signal) {
  const frame = encode(request);
  signal?.throwIfAborted();
  let ws;
  try { ws = open(); } catch { throw poolError('HOPPER_OFFLINE', true); }
  let stopped = false, sent = false, ready = false, queued = 0, timer, wake;
  const queue = [];
  const notify = () => { const resume = wake; wake = undefined; resume?.(); };
  function close() { stopped = true; clearTimeout(timer); notify(); }
  function resetTimer() { clearTimeout(timer); timer = setTimeout(abort, IDLE_MS); timer.unref?.(); }
  function abort() { close(); ws.terminate(); }
  function message(data, binary) {
    if (stopped) return;
    resetTimer();
    if (!ready) {
      if (binary || String(data) !== '{"ready":1}') return abort();
      ready = true;
      if (signal?.aborted) return abort();
      sent = true;
      void send(ws, frame).catch(abort);
      return;
    }
    if (!binary || !Buffer.isBuffer(data) || data.length > LIMIT || queued + data.length > 2 * LIMIT
        || queue.length >= 512) return abort();
    queued += data.length;
    queue.push(data);
    if (queued > LIMIT || queue.length >= 128) ws.pause();
    notify();
  }
  ws.on('message', message);
  ws.once('close', close);
  ws.on('error', close);
  signal?.addEventListener('abort', abort, { once: true });
  resetTimer();
  try {
    if (signal?.aborted) abort();
    while (true) {
      signal?.throwIfAborted();
      const data = queue.shift();
      if (data) {
        queued -= data.length;
        if (!stopped && queued < LIMIT / 2 && queue.length < 64 && ws.isPaused) ws.resume();
        try { yield JSON.parse(data); } catch (error) {
          if (error instanceof SyntaxError) throw poolError('HOPPER_BAD_STREAM');
          throw error;
        }
      } else if (stopped) throw poolError('HOPPER_DISCONNECTED', !sent);
      else await new Promise(resolve => { wake = resolve; });
    }
  } finally {
    signal?.removeEventListener('abort', abort);
    ws.off('message', message);
    abort();
  }
}

export function serveModelSocket(ws, identity, valid, dispatch, active) {
  if (!valid(identity) || active.size >= CONCURRENT || ws.readyState !== OPEN) return false;
  const stop = new AbortController();
  let received = false, timer;
  function resetTimer() { clearTimeout(timer); timer = setTimeout(abort, IDLE_MS); timer.unref?.(); }
  function cleanup() {
    clearTimeout(timer);
    active.delete(ws);
    stop.abort();
  }
  function abort() { cleanup(); ws.terminate(); }
  active.set(ws, { identity, abort });
  ws.once('close', cleanup);
  ws.on('error', abort);
  resetTimer();
  ws.on('message', async (data, binary) => {
    if (received || !binary || !Buffer.isBuffer(data) || data.length > LIMIT || !valid(identity)) return abort();
    received = true;
    try {
      const request = JSON.parse(data);
      for await (const chunk of dispatch(request, stop.signal)) {
        if (!valid(identity) || stop.signal.aborted) break;
        resetTimer();
        await send(ws, encode(chunk));
      }
      if (ws.readyState === OPEN) ws.close();
    } catch { abort(); }
  });
  return true;
}
