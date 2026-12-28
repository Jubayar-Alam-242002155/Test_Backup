import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AesGcmCipher, IdCodec } from '../../src/adapters/crypto';

describe('IdCodec (encrypted ids in URLs)', () => {
  const codec = new IdCodec(new AesGcmCipher(randomBytes(32)).deriveKey('gitvault/url-ids/v1'));

  it('round-trips ids and gives stable, opaque 22-character refs', () => {
    for (const id of [1, 2, 42, 123_456, Number.MAX_SAFE_INTEGER]) {
      const ref = codec.encode('job', id);
      expect(ref).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(codec.encode('job', id)).toBe(ref);
      expect(codec.decode('job', ref)).toBe(id);
    }
    expect(codec.encode('job', 1)).not.toBe(codec.encode('job', 2));
  });

  it('a job ref is not a run ref, and refs from another install or edited refs are rejected', () => {
    const ref = codec.encode('job', 7);
    expect(codec.decode('run', ref)).toBeNull();
    const other = new IdCodec(randomBytes(32));
    expect(other.decode('job', ref)).toBeNull();
    const edited = (ref[0] === 'A' ? 'B' : 'A') + ref.slice(1);
    expect(codec.decode('job', edited)).toBeNull();
    for (const bad of ['', '1', 'not-a-ref', ref + 'x', '!'.repeat(22)]) expect(codec.decode('job', bad)).toBeNull();
  });

  it('derived keys differ per purpose and from the master key', () => {
    const key = randomBytes(32);
    const c = new AesGcmCipher(key);
    expect(c.deriveKey('a').equals(c.deriveKey('b'))).toBe(false);
    expect(c.deriveKey('a').equals(key)).toBe(false);
    expect(c.deriveKey('a').equals(new AesGcmCipher(key).deriveKey('a'))).toBe(true);
  });
});
