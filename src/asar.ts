import crypto from 'node:crypto';

export interface AsarIntegrity {
  algorithm: 'SHA256';
  hash: string;
  blockSize: number;
  blocks: string[];
}

export interface AsarNode {
  files?: Record<string, AsarNode>;
  size?: number;
  offset?: string;
  unpacked?: boolean;
  integrity?: AsarIntegrity;
}

const DEFAULT_BLOCK_SIZE = 4 * 1024 * 1024;

export function sha256(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function computeIntegrity(data: Buffer, blockSize = DEFAULT_BLOCK_SIZE): AsarIntegrity {
  const blocks: string[] = [];
  if (data.length === 0) {
    blocks.push(sha256(data));
  } else {
    for (let offset = 0; offset < data.length; offset += blockSize) {
      blocks.push(sha256(data.subarray(offset, offset + blockSize)));
    }
  }
  return {
    algorithm: 'SHA256',
    hash: sha256(data),
    blockSize,
    blocks,
  };
}

export class AsarArchive {
  readonly table: AsarNode;
  private payload: Buffer;

  constructor(archive: Buffer, expectedHeaderHash?: string) {
    if (archive.length < 16) {
      throw new Error('Invalid ASAR archive: buffer is too small');
    }
    const pickleSize = archive.readUInt32LE(0);
    const headerPayloadSize = archive.readUInt32LE(4);
    const headerStringSize = archive.readUInt32LE(12);
    if (pickleSize !== 4) {
      throw new Error(`Unexpected ASAR header pickle size: ${pickleSize}`);
    }
    const payloadStart = 8 + headerPayloadSize;
    const headerBytes = archive.subarray(16, 16 + headerStringSize);
    if (expectedHeaderHash) {
      const actualHash = sha256(headerBytes);
      if (actualHash !== expectedHeaderHash) {
        throw new Error(
          `ASAR header checksum mismatch: expected ${expectedHeaderHash}, got ${actualHash}`,
        );
      }
    }
    this.table = JSON.parse(headerBytes.toString('utf8')) as AsarNode;
    this.payload = Buffer.from(archive.subarray(payloadStart));
  }

  private getEntry(entryPath: string[]): AsarNode {
    let current: AsarNode = this.table;
    for (const segment of entryPath) {
      const next = current.files?.[segment];
      if (!next) {
        throw new Error(`ASAR entry not found: ${entryPath.join('/')}`);
      }
      current = next;
    }
    if (current.unpacked) {
      throw new Error(`ASAR entry is unpacked and cannot be patched in-archive: ${entryPath.join('/')}`);
    }
    if (current.offset === undefined || current.size === undefined) {
      throw new Error(`ASAR entry is not a packed file: ${entryPath.join('/')}`);
    }
    return current;
  }

  readFile(entryPath: string[]): Buffer {
    const entry = this.getEntry(entryPath);
    const start = Number(entry.offset);
    const end = start + entry.size!;
    const data = this.payload.subarray(start, end);
    if (entry.integrity?.hash) {
      const actual = sha256(data);
      if (actual !== entry.integrity.hash) {
        throw new Error(`ASAR file hash mismatch for ${entryPath.join('/')}: expected ${entry.integrity.hash}, got ${actual}`);
      }
    }
    return Buffer.from(data);
  }

  patchFile(entryPath: string[], transform: (oldData: Buffer) => Buffer): void {
    const entry = this.getEntry(entryPath);
    const start = Number(entry.offset);
    const end = start + entry.size!;
    const oldData = this.readFile(entryPath);
    const updated = transform(oldData);
    const delta = updated.length - oldData.length;
    const blockSize = entry.integrity?.blockSize ?? DEFAULT_BLOCK_SIZE;

    entry.size = updated.length;
    entry.integrity = computeIntegrity(updated, blockSize);

    const shiftOffsets = (node: AsarNode): void => {
      if (!node.files) return;
      for (const child of Object.values(node.files)) {
        if (child.offset !== undefined && Number(child.offset) >= end) {
          child.offset = String(Number(child.offset) + delta);
        }
        shiftOffsets(child);
      }
    };
    shiftOffsets(this.table);

    this.payload = Buffer.concat([
      this.payload.subarray(0, start),
      updated,
      this.payload.subarray(end),
    ]);
  }

  patchText(entryPath: string[], transform: (oldText: string) => string): void {
    this.patchFile(entryPath, data => Buffer.from(transform(data.toString('utf8')), 'utf8'));
  }

  pack(): { buffer: Buffer; headerHash: string } {
    const header = Buffer.from(JSON.stringify(this.table), 'utf8');
    const padLen = (4 - (header.length % 4)) % 4;
    const padded = Buffer.concat([header, Buffer.alloc(padLen)]);
    const prefix = Buffer.alloc(16);
    prefix.writeUInt32LE(4, 0);
    prefix.writeUInt32LE(padded.length + 8, 4);
    prefix.writeUInt32LE(padded.length + 4, 8);
    prefix.writeUInt32LE(header.length, 12);

    const buffer = Buffer.concat([prefix, padded, this.payload]);
    this.verifyAll(this.table, this.payload);
    return {
      buffer,
      headerHash: sha256(header),
    };
  }

  private verifyAll(node: AsarNode, payload: Buffer, prefix = ''): void {
    if (!node.files) return;
    for (const [name, child] of Object.entries(node.files)) {
      const fullPath = prefix ? `${prefix}/${name}` : name;
      if (child.offset !== undefined && child.size !== undefined && !child.unpacked && child.integrity?.hash) {
        const start = Number(child.offset);
        const end = start + child.size;
        const data = payload.subarray(start, end);
        const actual = sha256(data);
        if (actual !== child.integrity.hash) {
          throw new Error(`Integrity verification failed for ${fullPath}`);
        }
      }
      this.verifyAll(child, payload, fullPath);
    }
  }
}

export function createSimpleAsar(files: Record<string, Buffer>, blockSize = DEFAULT_BLOCK_SIZE): Buffer {
  const table: AsarNode = { files: {} };
  const chunks: Buffer[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const parts = name.split('/');
    let node = table;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i]!;
      node.files ??= {};
      node.files[part] ??= { files: {} };
      node = node.files[part]!;
    }
    const fileName = parts[parts.length - 1]!;
    node.files ??= {};
    node.files[fileName] = {
      size: content.length,
      offset: String(offset),
      integrity: computeIntegrity(content, blockSize),
    };
    chunks.push(content);
    offset += content.length;
  }

  const header = Buffer.from(JSON.stringify(table), 'utf8');
  const padLen = (4 - (header.length % 4)) % 4;
  const padded = Buffer.concat([header, Buffer.alloc(padLen)]);
  const prefix = Buffer.alloc(16);
  prefix.writeUInt32LE(4, 0);
  prefix.writeUInt32LE(padded.length + 8, 4);
  prefix.writeUInt32LE(padded.length + 4, 8);
  prefix.writeUInt32LE(header.length, 12);
  return Buffer.concat([prefix, padded, ...chunks]);
}
