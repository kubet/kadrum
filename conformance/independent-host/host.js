// A second Kadrum host, written from spec/host-protocol.md alone (no imports from packages/).
// Exists to prove the protocol is sufficient: games must run unchanged here and in @kadrum/host.

export function connect(transport, { providers = {}, controls = ['pause', 'resume'], name = 'independent-host', onMessage } = {}) {
  let granted = null;
  let session;
  let generation = 0;
  const reply = (m, gen = generation) => gen === generation && transport.send(session === undefined ? { kadrum: 1, ...m } : { kadrum: 1, ...m, session });

  const stop = transport.listen(async (m) => {
    if (!m || typeof m !== 'object' || typeof m.kadrum !== 'number' || typeof m.type !== 'string') return;
    if (m.type === 'hello') {
      if (m.kadrum !== 1) return transport.send({ kadrum: 1, type: 'reject', reason: 'protocol_unsupported', supported: [1], ...(typeof m.session === 'string' ? { session: m.session } : {}) });
      const list = (v) => (Array.isArray(v) ? v.filter((c) => typeof c === 'string') : []);
      const wanted = [...list(m.required), ...list(m.optional)];
      generation++;
      session = typeof m.session === 'string' ? m.session : undefined;
      granted = wanted.filter((c, i) => wanted.indexOf(c) === i && Object.prototype.hasOwnProperty.call(providers, c));
      return reply({ type: 'welcome', host: { name, version: '1' }, granted, controls });
    }
    if (!granted || m.kadrum !== 1) return;
    if (session !== undefined && m.session !== undefined && m.session !== session) return;
    onMessage?.(m);
    if (m.type !== 'call') return;
    const gen = generation;
    const error = (code, message) => reply({ type: 'result', id: m.id, ok: false, error: { code, message } }, gen);
    if (!granted.includes(m.capability)) return error('capability_unavailable', m.capability + ' not granted');
    const fn = Object.prototype.hasOwnProperty.call(providers[m.capability], m.method) && providers[m.capability][m.method];
    if (typeof fn !== 'function') return error('method_unknown', m.method);
    try {
      const value = await fn(...(m.args || []));
      reply(value === undefined ? { type: 'result', id: m.id, ok: true } : { type: 'result', id: m.id, ok: true, value }, gen);
    } catch (e) {
      error('provider_error', e && e.message ? e.message : String(e));
    }
  });

  return {
    control: (action) => granted && controls.includes(action) && reply({ type: 'control', action }),
    destroy: stop,
  };
}

export function mountFrame(container, src, options) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  const origin = new URL(src, location.href).origin;
  const session = connect(
    {
      send: (m) => frame.contentWindow && frame.contentWindow.postMessage(m, origin),
      listen(fn) {
        const h = (e) => e.source === frame.contentWindow && e.origin === origin && fn(e.data);
        addEventListener('message', h);
        return () => removeEventListener('message', h);
      },
    },
    options,
  );
  frame.src = src;
  container.append(frame);
  return { frame, ...session };
}
