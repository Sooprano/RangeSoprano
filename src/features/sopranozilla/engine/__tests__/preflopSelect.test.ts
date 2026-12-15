import { describe, expect, it } from 'vitest';
import { ALL_HANDS } from '@/utils/handUtils';
import { combosOfClass, COMBO_COUNT } from '../combos';
import { PREFLOP_ORDER, PREFLOP_EQUITY } from '../preflopOrder';
import { groupHands, handsByPercent, weightsOfHands } from '../preflopSelect';

const combos = (hands: readonly string[]) =>
  hands.reduce((s, h) => s + combosOfClass(h).length, 0);

describe('preflop order (D157)', () => {
  it('has the 169 classes once, best first', () => {
    expect(PREFLOP_ORDER).toHaveLength(169);
    expect(new Set(PREFLOP_ORDER).size).toBe(169);
    expect([...PREFLOP_ORDER].sort()).toEqual([...ALL_HANDS].sort());
    expect(PREFLOP_ORDER[0]).toBe('AA');
    expect(PREFLOP_ORDER[1]).toBe('KK');
    expect(PREFLOP_ORDER[168]).toBe('32o');
  });

  it('equity goes down along the order and matches known values', () => {
    for (let i = 1; i < PREFLOP_ORDER.length; i++) {
      expect(PREFLOP_EQUITY[PREFLOP_ORDER[i]!]!).toBeLessThanOrEqual(
        PREFLOP_EQUITY[PREFLOP_ORDER[i - 1]!]!,
      );
    }
    // Equity vs a random hand, all in preflop (well-known values, ±0.3 pts).
    expect(PREFLOP_EQUITY.AA).toBeCloseTo(0.852, 2);
    expect(PREFLOP_EQUITY['72o']).toBeCloseTo(0.346, 2);
    expect(PREFLOP_EQUITY.AKs).toBeCloseTo(0.67, 2);
  });
});

describe('handsByPercent', () => {
  it('0–100 % is every class; 0–0 % is none', () => {
    expect(handsByPercent(0, 100)).toHaveLength(169);
    expect(handsByPercent(0, 0)).toHaveLength(0);
  });

  it('fills from the best hand down and lands near the asked share', () => {
    const top = handsByPercent(0, 10);
    expect(top[0]).toBe('AA');
    expect(Math.abs((combos(top) / COMBO_COUNT) * 100 - 10)).toBeLessThan(1);
  });

  it('the left handle takes the best hands out (e.g. what 3-bets)', () => {
    const call = handsByPercent(5, 40);
    expect(call).not.toContain('AA');
    expect(call).not.toContain('KK');
    const all = new Set(handsByPercent(0, 40));
    const top = handsByPercent(0, 5);
    expect(combos(call) + combos(top)).toBe(combos([...all]));
  });

  it('follows the order it is given', () => {
    expect(handsByPercent(0, 1, ['72o', 'AA', ...ALL_HANDS.filter((h) => h !== '72o' && h !== 'AA')])).toEqual(['72o']);
  });
});

describe('quick groups', () => {
  it('Pocket, Suited, Broadway, All', () => {
    expect(groupHands('pocket')).toHaveLength(13);
    expect(groupHands('suited')).toHaveLength(78);
    expect(groupHands('all')).toHaveLength(169);
    const bw = groupHands('broadway');
    expect(bw).toContain('AKo');
    expect(bw).toContain('TT');
    expect(bw).toContain('KTs');
    expect(bw).not.toContain('A9s');
    // 5 pairs (30) + 10 suited (40) + 10 offsuit (120).
    expect(bw).toHaveLength(25);
    expect(combos(bw)).toBe(190);
  });

  it('weightsOfHands puts every combo at the weight', () => {
    const w = weightsOfHands(['AKs', 'QQ'], 50);
    expect(w.reduce((a, b) => a + b, 0)).toBe(5);
  });
});
