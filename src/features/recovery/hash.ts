import type { RecoverySnapshot } from '../../types.ts';

/**
 * Fast deterministic 64-bit dual FNV-1a content digest for dirty-state checks,
 * external-change comparison, and monotonic recovery validation.
 * Runs synchronously without external dependencies or network calls.
 */
export function hashText(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const len = text.length;
  for (let i = 0; i < len; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const part3 = len.toString(16).padStart(8, '0');
  return `${part1}${part2}-${part3}`;
}

export interface RecoveryEligibility {
  eligible: boolean;
  reason:
    | 'recoverable_dirty'
    | 'stale_generation'
    | 'matches_saved_disk'
    | 'clean_snapshot';
}

/**
 * Strict stale-proof recovery check.
 * Guarantees an older snapshot can NEVER overwrite a newer document version
 * or silently restore stale edits over a successfully saved file.
 */
export function evaluateSnapshotEligibility(
  snapshot: RecoverySnapshot,
  currentDisk?: {
    docGeneration: number;
    savedContentHash: string;
    diskContentHash?: string;
  }
): RecoveryEligibility {
  if (!snapshot.isDirty) {
    return { eligible: false, reason: 'clean_snapshot' };
  }

  if (currentDisk) {
    // Reject if snapshot is from an older document generation
    if (snapshot.docGeneration < currentDisk.docGeneration) {
      return { eligible: false, reason: 'stale_generation' };
    }
    // Reject if snapshot content already matches the saved disk hash
    if (
      currentDisk.diskContentHash &&
      snapshot.snapshotContentHash === currentDisk.diskContentHash
    ) {
      return { eligible: false, reason: 'matches_saved_disk' };
    }
    // Reject if disk was updated after the snapshot was anchored to an older savedContentHash
    if (
      currentDisk.diskContentHash &&
      snapshot.savedContentHash !== currentDisk.savedContentHash &&
      snapshot.docGeneration <= currentDisk.docGeneration
    ) {
      return { eligible: false, reason: 'stale_generation' };
    }
  }

  return { eligible: true, reason: 'recoverable_dirty' };
}
