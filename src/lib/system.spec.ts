import { describe, expect, it } from 'vitest';
import {
	changesSince,
	compareVersions,
	formatBytes,
	formatDuration,
	parseChangelog,
	RECENT_VERSIONS,
	recentAndOlder
} from './system';

const md = `# Changelog

Text.

## [0.3.0] – Drittes

### Neu

- Punkt \`a\`
  weiter
- Punkt b

### Hinweis

- Achtung

## [0.2.1] – Fix

- Behoben

## [0.2.0] – Zweites

### Neu

- Alt
`;

describe('parseChangelog', () => {
	it('reads versions, sections and items', () => {
		const e = parseChangelog(md);
		expect(e.map((x) => x.version)).toEqual(['0.3.0', '0.2.1', '0.2.0']);
		expect(e[0].title).toBe('Drittes');
		expect(e[0].sections).toEqual([
			{ heading: 'Neu', items: ['Punkt a weiter', 'Punkt b'] },
			{ heading: 'Hinweis', items: ['Achtung'] }
		]);
		expect(e[1].sections).toEqual([{ heading: '', items: ['Behoben'] }]);
	});
	it('picks what is new since the last seen version', () => {
		const e = parseChangelog(md);
		expect(changesSince(e, '0.2.0', '0.3.0').map((x) => x.version)).toEqual(['0.3.0', '0.2.1']);
		expect(changesSince(e, '0.3.0', '0.3.0')).toEqual([]);
	});
});

describe('recentAndOlder', () => {
	const versions = Array.from({ length: 13 }, (_, i) => `0.${13 - i}.0`);
	it('keeps the newest ten and folds the rest', () => {
		const { recent, older } = recentAndOlder(versions);
		expect(RECENT_VERSIONS).toBe(10);
		expect(recent).toEqual(versions.slice(0, 10));
		expect(older).toEqual(['0.3.0', '0.2.0', '0.1.0']);
	});
	it('folds nothing up to the limit', () => {
		expect(recentAndOlder(versions.slice(0, 10))).toEqual({
			recent: versions.slice(0, 10),
			older: []
		});
		expect(recentAndOlder([])).toEqual({ recent: [], older: [] });
	});
	it('takes another limit', () => {
		expect(recentAndOlder(versions, 2).recent).toEqual(['0.13.0', '0.12.0']);
		expect(recentAndOlder(versions, 2).older).toHaveLength(11);
		expect(recentAndOlder(versions, -1).recent).toEqual([]);
	});
});

describe('helpers', () => {
	it('compares versions numerically', () => {
		expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
		expect(compareVersions('v1.0.0', '1.0.0')).toBe(0);
	});
	it('formats sizes and durations', () => {
		expect(formatBytes(512)).toBe('512 B');
		expect(formatBytes(1536)).toBe('1,5 KB');
		expect(formatBytes(250 * 1024 * 1024)).toBe('250 MB');
		expect(formatDuration(850)).toBe('850 ms');
		expect(formatDuration(2500)).toBe('2,5 s');
	});
});
