import { createCipheriv, createDecipheriv } from 'node:crypto';

export type RefKind = 'job' | 'run';
const KIND: Record<RefKind, number> = { job: 1, run: 2 };
const MAGIC = [0x47, 0x56]; // "GV"

/**
 * Opaque, encrypted references for database ids in URLs (/jobs/<ref> instead of /jobs/1).
 *
 * One AES-256 block per id: [ "GV" | kind | 0 | id (uint64 BE) | 0 0 0 0 ], encrypted with a key
 * derived from the master key. The same id always gives the same 22-character ref, so links stay
 * stable. On decode, the magic bytes, the kind and the zero padding are checked: a guessed or
 * edited ref fails (about 1 in 2^56 chance of a random string passing), and a run ref can't be
 * used as a job ref. This hides ids and counts; access control is still the login.
 */
export class IdCodec {
  constructor(private readonly key: Buffer) {
    if (key.length !== 32) throw new Error('IdCodec key must be 32 bytes.');
  }

  encode(kind: RefKind, id: number): string {
    if (!Number.isSafeInteger(id) || id < 0) throw new Error(`Invalid id: ${id}`);
    const block = Buffer.alloc(16);
    block[0] = MAGIC[0]!; block[1] = MAGIC[1]!; block[2] = KIND[kind];
    block.writeBigUInt64BE(BigInt(id), 4);
    const c = createCipheriv('aes-256-ecb', this.key, null).setAutoPadding(false);
    return Buffer.concat([c.update(block), c.final()]).toString('base64url');
  }

  /** The id, or null if `ref` isn't a valid ref of this kind. */
  decode(kind: RefKind, ref: string): number | null {
    if (!/^[A-Za-z0-9_-]{22}$/.test(ref)) return null;
    const raw = Buffer.from(ref, 'base64url');
    if (raw.length !== 16) return null;
    const d = createDecipheriv('aes-256-ecb', this.key, null).setAutoPadding(false);
    const block = Buffer.concat([d.update(raw), d.final()]);
    if (block[0] !== MAGIC[0] || block[1] !== MAGIC[1] || block[2] !== KIND[kind] || block[3] !== 0) return null;
    if (block.readUInt32BE(12) !== 0) return null;
    const id = block.readBigUInt64BE(4);
    return id > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(id);
  }
}
