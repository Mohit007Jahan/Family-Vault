import { VectorClockUtils, ClockComparison, ORSet } from '@familyvault/sync';

describe('Distributed Sync & CRDT Integration Suite', () => {
  test('Vector clocks correctly identify causal precedence vs concurrent edits', () => {
    let clockA = { dev1: 1, dev2: 0 };
    let clockB = { dev1: 1, dev2: 1 };

    // B dominates A (B has seen dev2 update)
    expect(VectorClockUtils.compare(clockB, clockA)).toBe(ClockComparison.GREATER);
    expect(VectorClockUtils.compare(clockA, clockB)).toBe(ClockComparison.LESS);

    // Simultaneous offline edits
    clockA = VectorClockUtils.increment(clockA, 'dev1'); // { dev1: 2, dev2: 0 }
    clockB = VectorClockUtils.increment(clockB, 'dev2'); // { dev1: 1, dev2: 2 }

    // Neither dominates the other -> true concurrent conflict
    expect(VectorClockUtils.compare(clockA, clockB)).toBe(ClockComparison.CONCURRENT);

    // Merging vector clocks captures both causal advances
    const merged = VectorClockUtils.merge(clockA, clockB);
    expect(merged).toEqual({ dev1: 2, dev2: 2 });
  });

  test('OR-Set CRDT converges deterministically under concurrent multi-device additions and deletions', () => {
    // Device A shopping list
    const setA = new ORSet<string>();
    // Device B shopping list
    const setB = new ORSet<string>();

    // Initial state: Milk added on device A and synchronized to B
    const tagMilk = 'tag-milk-1';
    setA.add('Milk', tagMilk);
    setB.merge(setA);

    expect(setA.read()).toEqual(['Milk']);
    expect(setB.read()).toEqual(['Milk']);

    // Concurrent offline operations:
    // Device A removes 'Milk'
    setA.remove(tagMilk);

    // Device B concurrently adds 'Eggs' and 'Bread'
    setB.add('Eggs', 'tag-eggs-1');
    setB.add('Bread', 'tag-bread-1');

    // Devices reconnect and merge states
    setA.merge(setB);
    setB.merge(setA);

    // Both devices now converge to exact same items: ['Eggs', 'Bread']
    expect(setA.read().sort()).toEqual(['Bread', 'Eggs']);
    expect(setB.read().sort()).toEqual(['Bread', 'Eggs']);
  });
});
