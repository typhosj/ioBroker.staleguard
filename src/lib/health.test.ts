import { expect } from 'chai';
import { healthFindings, MAX_FINDINGS, type WatchHealth } from './health';

const HOUR = 3_600_000;

function watch(id: string, status: WatchHealth['status'], timeoutMs = HOUR): WatchHealth {
    return { id, name: `Name of ${id}`, status, timeoutMs };
}

describe('health', () => {
    it('reports nothing when every watch is ok', () => {
        expect(healthFindings([watch('a.0.x', 'ok'), watch('a.0.y', 'ok')], [])).to.deep.equal([]);
        expect(healthFindings([], [])).to.deep.equal([]);
    });

    it('reports a silent state with its deadline, in English and German, linked to its settings', () => {
        const [finding, ...rest] = healthFindings([watch('hm-rpc.0.door', 'stale', 150 * 60_000)], []);
        expect(rest).to.deep.equal([]);
        expect(finding).to.deep.equal({
            check: 'silentState',
            severity: 'warning',
            lens: 'devices',
            subject: 'hm-rpc.0.door',
            title: { en: 'Silent states', de: 'Stille States' },
            message: {
                en: "No sign of life from 'Name of hm-rpc.0.door' (hm-rpc.0.door) within its deadline of 150 min.",
                de: "Kein Lebenszeichen von 'Name of hm-rpc.0.door' (hm-rpc.0.door) innerhalb der Frist von 150 min.",
            },
            link: '#tab-objects/settings/hm-rpc.0.door',
        });
    });

    it('reports a deleted state without a link, because its settings are gone with it', () => {
        const [finding] = healthFindings([watch('a.0.gone', 'missing')], []);
        expect(finding.check).to.equal('missingState');
        expect(finding.lens).to.equal('config');
        expect(finding.subject).to.equal('a.0.gone');
        expect(finding.message.en).to.equal('The watched state a.0.gone does not exist.');
        expect(finding).to.not.have.property('link');
    });

    it('reports an invalid setting with the reason and encodes the id in the link', () => {
        const [finding] = healthFindings([], [{ id: 'a.0./x y#z', problem: { code: 'timeout', value: 0 } }]);
        expect(finding.check).to.equal('invalidWatch');
        expect(finding.lens).to.equal('config');
        expect(finding.subject).to.equal('a.0./x y#z');
        expect(finding.message.en).to.contain("'Deadline (min)' must be a whole number from 1 to 10080, but is 0.");
        expect(finding.message.de).to.contain('„Frist (min)“');
        expect(finding.link).to.equal('#tab-objects/settings/a.0.%2Fx%20y%23z');
    });

    it('never answers with severity error, so admin raises no second notification', () => {
        const findings = healthFindings(
            [watch('a.0.s', 'stale'), watch('a.0.m', 'missing')],
            [{ id: 'a.0.e', problem: { code: 'ownStates' } }],
        );
        expect(findings.map(finding => finding.severity)).to.deep.equal(['warning', 'warning', 'warning']);
    });

    it('lists invalid settings first, then deleted states, then silent ones', () => {
        const findings = healthFindings(
            [watch('a.0.s', 'stale'), watch('a.0.m', 'missing'), watch('a.0.ok', 'ok')],
            [{ id: 'a.0.e', problem: { code: 'mode', value: 'x' } }],
        );
        expect(findings.map(finding => finding.subject)).to.deep.equal(['a.0.e', 'a.0.m', 'a.0.s']);
    });

    it('answers exactly the limit without a summary', () => {
        const watches = Array.from({ length: MAX_FINDINGS }, (_, i) => watch(`a.0.s${i}`, 'stale'));
        const findings = healthFindings(watches, []);
        expect(findings).to.have.length(MAX_FINDINGS);
        expect(findings.every(finding => finding.check === 'silentState')).to.equal(true);
    });

    it('counts the findings beyond the limit in one last finding instead of dropping them', () => {
        const watches = Array.from({ length: MAX_FINDINGS + 5 }, (_, i) => watch(`a.0.s${i}`, 'stale'));
        const findings = healthFindings(watches, []);
        expect(findings).to.have.length(MAX_FINDINGS);
        const last = findings[MAX_FINDINGS - 1];
        expect(last.check).to.equal('more');
        expect(last).to.not.have.property('subject');
        expect(last.message.en).to.equal(
            "6 more watched states have a problem. Staleguard's notifications and log name all of them.",
        );
        expect(last.message.de).to.contain('6 weitere');
    });

    it('keeps the summary when the limit is 1', () => {
        const findings = healthFindings([watch('a.0.s', 'stale'), watch('a.0.t', 'stale')], [], 1);
        expect(findings.map(finding => finding.check)).to.deep.equal(['more']);
        expect(findings[0].message.en).to.match(/^2 more/);
    });
});
