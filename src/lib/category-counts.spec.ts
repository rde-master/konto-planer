import { describe, expect, it } from 'vitest';
import { bookingCount, countValue, countsFooter, mainNote } from './category-counts.js';

describe('bookingCount', () => {
	it('uses singular and plural and German thousands separators', () => {
		expect(bookingCount(0)).toBe('0 Buchungen');
		expect(bookingCount(1)).toBe('1 Buchung');
		expect(bookingCount(56)).toBe('56 Buchungen');
		expect(bookingCount(1234)).toBe('1.234 Buchungen');
	});
});

describe('countValue', () => {
	it('formats the number of the row', () => {
		expect(countValue(0)).toBe('0');
		expect(countValue(12345)).toBe('12.345');
	});
});

describe('mainNote', () => {
	it('is empty without subcategories', () => {
		expect(mainNote(0, 12)).toBe('');
	});

	it('names the subcategories and the total', () => {
		expect(mainNote(1, 1)).toBe('1 Unterkategorie · zusammen 1 Buchung');
		expect(mainNote(5, 120)).toBe('5 Unterkategorien · zusammen 120 Buchungen');
		expect(mainNote(2, 0)).toBe('2 Unterkategorien · zusammen 0 Buchungen');
	});
});

describe('countsFooter', () => {
	it('says whose accounts are counted', () => {
		expect(countsFooter(true)).toContain('auf allen Konten');
		expect(countsFooter(false)).toContain('auf den Konten, die du siehst');
		expect(countsFooter(false)).toContain('Anzahl der Buchungen');
	});
});
