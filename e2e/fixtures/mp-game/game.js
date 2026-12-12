// Advertises one session through the host's `sessions` capability. kadrum.min.js is copied in by the test.
import { kadrum } from './kadrum.min.js';

const k = kadrum({ id: 'e2e.mp', required: ['sessions'] });
k.ready();
const session = await k.call('sessions', 'advertise', { game: 'e2e.mp', build: 'sha256:e2e', compat: '1', provider: 'webrtc', join: 'room-e2e' });
const found = await k.call('sessions', 'list', 'e2e.mp', '1');
k.event('advertised', { id: session.id, listed: found.length });
