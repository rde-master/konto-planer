import { describe, expect, it } from 'vitest';
import { cleanText, clipOf, isTruncated } from './full-text';

describe('clipOf', () => {
	it('recognises one line with an ellipsis', () => {
		expect(clipOf({ textOverflow: 'ellipsis', lineClamp: 'none' })).toBe('ellipsis');
		expect(clipOf({ textOverflow: 'clip ellipsis', lineClamp: '' })).toBe('ellipsis');
	});

	it('recognises a line clamp before the ellipsis', () => {
		expect(clipOf({ textOverflow: 'clip', lineClamp: '2' })).toBe('clamp');
		expect(clipOf({ textOverflow: 'ellipsis', lineClamp: ' 3 ' })).toBe('clamp');
	});

	it('ignores texts that are not cut off by style', () => {
		expect(clipOf({ textOverflow: 'clip', lineClamp: 'none' })).toBeNull();
		expect(clipOf({ textOverflow: '', lineClamp: '' })).toBeNull();
		expect(clipOf({ textOverflow: 'clip', lineClamp: '0' })).toBeNull();
	});
});

describe('isTruncated', () => {
	const box = { scrollWidth: 100, clientWidth: 100, scrollHeight: 40, clientHeight: 40 };

	it('compares the width for an ellipsis', () => {
		expect(isTruncated({ ...box, clip: 'ellipsis' })).toBe(false);
		expect(isTruncated({ ...box, clip: 'ellipsis', scrollWidth: 101 })).toBe(false);
		expect(isTruncated({ ...box, clip: 'ellipsis', scrollWidth: 102 })).toBe(true);
		// A taller content does not matter for one line.
		expect(isTruncated({ ...box, clip: 'ellipsis', scrollHeight: 80 })).toBe(false);
	});

	it('compares the height for a line clamp', () => {
		expect(isTruncated({ ...box, clip: 'clamp' })).toBe(false);
		expect(isTruncated({ ...box, clip: 'clamp', scrollHeight: 41 })).toBe(false);
		expect(isTruncated({ ...box, clip: 'clamp', scrollHeight: 60 })).toBe(true);
		expect(isTruncated({ ...box, clip: 'clamp', scrollWidth: 300 })).toBe(false);
	});
});

describe('cleanText', () => {
	it('collapses spaces and keeps paragraphs', () => {
		expect(cleanText('  Miete   Wohnung\t Mai  ')).toBe('Miete Wohnung Mai');
		expect(cleanText('Erste Zeile\n   \n\n\n  zweite   Zeile ')).toBe(
			'Erste Zeile\n\nzweite Zeile'
		);
		expect(cleanText('a\nb')).toBe('a\nb');
	});
});
