import { VectorClock } from '@familyvault/shared-types';

export enum ClockComparison {
  EQUAL = 'EQUAL',
  GREATER = 'GREATER', // A dominates B (A is strictly newer)
  LESS = 'LESS',       // B dominates A (B is strictly newer)
  CONCURRENT = 'CONCURRENT', // True concurrent conflict
}

export class VectorClockUtils {
  static increment(clock: VectorClock, deviceId: string): VectorClock {
    const next = { ...clock };
    next[deviceId] = (next[deviceId] || 0) + 1;
    return next;
  }

  static merge(a: VectorClock, b: VectorClock): VectorClock {
    const merged: VectorClock = { ...a };
    for (const [deviceId, counter] of Object.entries(b)) {
      merged[deviceId] = Math.max(merged[deviceId] || 0, counter);
    }
    return merged;
  }

  static compare(a: VectorClock, b: VectorClock): ClockComparison {
    let aGreater = false;
    let bGreater = false;

    const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);

    for (const key of allKeys) {
      const valA = a[key] || 0;
      const valB = b[key] || 0;

      if (valA > valB) aGreater = true;
      if (valB > valA) bGreater = true;
    }

    if (aGreater && !bGreater) return ClockComparison.GREATER;
    if (bGreater && !aGreater) return ClockComparison.LESS;
    if (!aGreater && !bGreater) return ClockComparison.EQUAL;
    return ClockComparison.CONCURRENT;
  }
}
