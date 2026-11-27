/**
 * Observed-Remove Set (OR-Set) CRDT
 * Allows concurrent additions and removals of items across multiple devices without data loss.
 */

export interface ORSetElement<T> {
  readonly value: T;
  readonly tag: string; // Unique GUID generated upon addition
}

export class ORSet<T> {
  private addSet: Map<string, ORSetElement<T>> = new Map(); // tag -> element
  private removeSet: Set<string> = new Set();               // set of removed tags

  add(value: T, tag: string): void {
    this.addSet.set(tag, { value, tag });
  }

  remove(tag: string): void {
    this.removeSet.add(tag);
    this.addSet.delete(tag);
  }

  read(): T[] {
    const seen = new Set<string>();
    const activeValues: T[] = [];
    for (const [tag, element] of this.addSet.entries()) {
      if (!this.removeSet.has(tag)) {
        const val = element.value;
        const key = JSON.stringify(val);
        if (!seen.has(key)) {
          seen.add(key);
          activeValues.push(val);
        }
      }
    }
    return activeValues;
  }

  merge(other: ORSet<T>): void {
    // 1. Merge all tombstones first
    for (const tag of other.removeSet) {
      this.removeSet.add(tag);
      this.addSet.delete(tag);
    }
    // 2. Add elements whose tags have not been removed
    for (const [tag, element] of other.addSet.entries()) {
      if (!this.removeSet.has(tag)) {
        this.addSet.set(tag, element);
      }
    }
  }

  exportState(): { adds: ORSetElement<T>[]; removes: string[] } {
    return {
      adds: Array.from(this.addSet.values()),
      removes: Array.from(this.removeSet),
    };
  }

  importState(state: { adds: ORSetElement<T>[]; removes: string[] }): void {
    for (const tag of state.removes) {
      this.removeSet.add(tag);
      this.addSet.delete(tag);
    }
    for (const el of state.adds) {
      if (!this.removeSet.has(el.tag)) {
        this.addSet.set(el.tag, el);
      }
    }
  }
}
