import { expect } from 'chai';
import { isStatus, lastSign, statusOf } from './evaluate';

const MINUTE = 60_000;
const T0 = new Date('2026-10-05T12:00:00Z').getTime();
const update = { mode: 'update' as const, timeoutMs: 30 * MINUTE };
const change = { mode: 'change' as const, timeoutMs: 30 * MINUTE };

describe('evaluate', () => {
    it('reads ts in update mode and lc in change mode', () => {
        const observed = { ts: T0, lc: T0 - 5 * MINUTE };
        expect(lastSign(update, observed)).to.equal(T0);
        expect(lastSign(change, observed)).to.equal(T0 - 5 * MINUTE);
    });

    it('is missing only when the watched object is deleted', () => {
        expect(statusOf(update, { ts: T0, lc: T0 }, T0, 0, false)).to.equal('missing');
        expect(statusOf(update, null, T0, 0, false)).to.equal('missing');
    });

    describe('object present without a state', () => {
        it('runs the deadline from the start time when no sign of life is known', () => {
            expect(statusOf(update, null, T0 + 30 * MINUTE, T0, true)).to.equal('ok');
            expect(statusOf(update, null, T0 + 30 * MINUTE + 1, T0, true)).to.equal('stale');
        });

        it('runs the deadline from the last sign seen in this run when it is later than the start', () => {
            const seen = { ts: T0 + 20 * MINUTE, lc: T0 + 20 * MINUTE };
            expect(statusOf(update, seen, T0 + 50 * MINUTE, T0, true)).to.equal('ok');
            expect(statusOf(update, seen, T0 + 50 * MINUTE + 1, T0, true)).to.equal('stale');
        });

        it('treats a timestamp that is not a finite number as an unknown sign', () => {
            const odd = { ts: Number.NaN, lc: Number.POSITIVE_INFINITY };
            expect(statusOf(update, odd, T0 + 10 * MINUTE, T0, true)).to.equal('ok');
            expect(statusOf(change, odd, T0 + 31 * MINUTE, T0, true)).to.equal('stale');
        });

        it('stays stale without a known sign when the grace is off (restored stale watch)', () => {
            expect(statusOf(update, null, T0, 0, true)).to.equal('stale');
        });
    });

    it('is ok exactly at the deadline and stale one millisecond later', () => {
        const observed = { ts: T0, lc: T0 };
        expect(statusOf(update, observed, T0 + 30 * MINUTE, 0, true)).to.equal('ok');
        expect(statusOf(update, observed, T0 + 30 * MINUTE + 1, 0, true)).to.equal('stale');
    });

    it('treats a fresh update with an old value as ok in update mode and stale in change mode', () => {
        const observed = { ts: T0, lc: T0 - 60 * MINUTE };
        expect(statusOf(update, observed, T0 + MINUTE, 0, true)).to.equal('ok');
        expect(statusOf(change, observed, T0 + MINUTE, 0, true)).to.equal('stale');
    });

    it('gives an old state the full deadline after Staleguard started', () => {
        const observed = { ts: T0 - 24 * 60 * MINUTE, lc: T0 - 24 * 60 * MINUTE };
        expect(statusOf(update, observed, T0 + 10 * MINUTE, T0, true)).to.equal('ok');
        expect(statusOf(update, observed, T0 + 31 * MINUTE, T0, true)).to.equal('stale');
    });

    it('evaluates the raw timestamp when the grace is off', () => {
        const observed = { ts: T0 - 24 * 60 * MINUTE, lc: T0 - 24 * 60 * MINUTE };
        expect(statusOf(update, observed, T0 + MINUTE, 0, true)).to.equal('stale');
    });

    it('stays ok while ts lies in the future (clock moved back)', () => {
        const observed = { ts: T0 + 120 * MINUTE, lc: T0 + 120 * MINUTE };
        expect(statusOf(update, observed, T0, 0, true)).to.equal('ok');
    });

    it('recognizes valid status strings only', () => {
        expect(isStatus('stale')).to.equal(true);
        expect(isStatus('dead')).to.equal(false);
        expect(isStatus(null)).to.equal(false);
    });
});
