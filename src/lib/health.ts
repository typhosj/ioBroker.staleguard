/**
 * Findings for the page "Health" of admin, the answer to its message `getHealth`. A finding is a
 * condition: it is listed as long as it is true, so the answer is built from the current status
 * alone. Pure.
 */

import type { Status } from './evaluate';
import { invalidText, missingText, moreText, silentText, type Lang } from './messages';
import type { WatchError } from './watchlist';

/** One finding as admin expects it in the answer to `getHealth`. */
export interface HealthFinding {
    /** Kind of finding; findings of one kind are shown together. */
    check: 'invalidWatch' | 'missingState' | 'silentState' | 'more';
    /**
     * Always `warning`: admin raises a notification for every `error`, and Staleguard raises its
     * own already.
     */
    severity: 'warning';
    /** Area of the score in admin. */
    lens: 'config' | 'devices';
    /** The watched state; the instance when not set. */
    subject?: string;
    /** Heading of the findings of this kind. */
    title: Record<Lang, string>;
    /** What is wrong. */
    message: Record<Lang, string>;
    /** Where it is repaired; the instance settings when not set. */
    link?: string;
}

/** Current status of one watch, as the adapter keeps it. */
export interface WatchHealth {
    /** Watched state id. */
    id: string;
    /** Display name. */
    name: string;
    /** Current status. */
    status: Status;
    /** Deadline in ms. */
    timeoutMs: number;
}

/** admin takes at most this many findings of one instance and drops the rest. */
export const MAX_FINDINGS = 20;

const TITLES: Record<HealthFinding['check'], Record<Lang, string>> = {
    invalidWatch: { en: 'Watches with an invalid setting', de: 'Überwachungen mit ungültiger Einstellung' },
    missingState: { en: 'Watched states that do not exist', de: 'Überwachte States, die nicht existieren' },
    silentState: { en: 'Silent states', de: 'Stille States' },
    more: { en: 'More watched states with a problem', de: 'Weitere überwachte States mit Problem' },
};

function both(message: (lang: Lang) => string): Record<Lang, string> {
    return { en: message('en'), de: message('de') };
}

/**
 * The custom settings of a state in the object browser of admin: its route `settings` opens that
 * dialog. admin decodes every segment of the route, so an id with `/` or `#` stays whole.
 *
 * @param id state id
 */
function customsLink(id: string): string {
    return `#tab-objects/settings/${encodeURIComponent(id)}`;
}

/**
 * Findings of all watches: invalid settings first, then deleted states, then silent ones. More
 * than `max` findings end in one that counts the rest, because admin would drop them without a
 * word.
 *
 * @param watches current status of every valid watch
 * @param errors watches rejected at the last reload
 * @param max most findings in the answer, at least 1
 */
export function healthFindings(watches: WatchHealth[], errors: WatchError[], max = MAX_FINDINGS): HealthFinding[] {
    const findings: HealthFinding[] = [];
    for (const error of errors) {
        findings.push({
            check: 'invalidWatch',
            severity: 'warning',
            lens: 'config',
            subject: error.id,
            title: TITLES.invalidWatch,
            message: both(l => invalidText(l, error.id, error.problem)),
            link: customsLink(error.id),
        });
    }
    for (const watch of watches.filter(entry => entry.status === 'missing')) {
        // The object is gone, so are its custom settings: the instance settings are the link.
        findings.push({
            check: 'missingState',
            severity: 'warning',
            lens: 'config',
            subject: watch.id,
            title: TITLES.missingState,
            message: both(l => missingText(l, watch.id)),
        });
    }
    for (const watch of watches.filter(entry => entry.status === 'stale')) {
        const timeoutMin = Math.round(watch.timeoutMs / 60_000);
        findings.push({
            check: 'silentState',
            severity: 'warning',
            lens: 'devices',
            subject: watch.id,
            title: TITLES.silentState,
            message: both(l => silentText(l, watch.name, watch.id, timeoutMin)),
            link: customsLink(watch.id),
        });
    }
    if (findings.length <= max) {
        return findings;
    }
    const kept = findings.slice(0, max - 1);
    const rest = findings.length - kept.length;
    kept.push({
        check: 'more',
        severity: 'warning',
        lens: 'config',
        title: TITLES.more,
        message: both(l => moreText(l, rest)),
    });
    return kept;
}
