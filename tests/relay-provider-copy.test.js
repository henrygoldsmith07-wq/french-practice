// The Settings banner must name the provider the app actually calls.
// src/lib/groq.js posts to https://integrate.api.nvidia.com/v1 (NVIDIA NIM),
// so telling a BYO-key learner they are making "Direct Groq calls" is simply
// the wrong provider in user-facing copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getRelayConfig } from '../src/lib/relay.js';

test('the direct-key banner names NVIDIA NIM, not Groq', () => {
  const cfg = getRelayConfig();
  assert.equal(cfg.enabled, false, 'no relay configured in this environment');
  assert.match(cfg.note, /^Direct NVIDIA NIM calls/);
  assert.doesNotMatch(cfg.note, /Direct Groq calls/i);
});
