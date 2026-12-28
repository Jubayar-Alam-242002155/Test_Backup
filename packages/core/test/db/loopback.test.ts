import { describe, expect, it } from 'vitest';
import { isLoopbackHost } from '../../src/adapters/db/connection';

describe('isLoopbackHost (gates MySQL public key retrieval)', () => {
  it.each(['localhost', '127.0.0.1', '127.0.1.1', '::1'])('%s is this computer', (h) => expect(isLoopbackHost(h)).toBe(true));
  it.each(['mysql', '192.168.1.5', '127.0.0.1.example.com', 'localhost.example.com', '10.127.0.1', ''])('"%s" is not', (h) => expect(isLoopbackHost(h)).toBe(false));
});
