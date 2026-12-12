import { describe, expect, it } from 'vitest';
import { amountForCopy, ibanForCopy } from './copy';

describe('ibanForCopy', () => {
	it('removes all spaces and upper-cases', () => {
		expect(ibanForCopy('DE89 3704 0044 0532 0130 00')).toBe('DE89370400440532013000');
		expect(ibanForCopy(' de89 3704 0044 0532 0130 00 ')).toBe('DE89370400440532013000');
	});
});

describe('amountForCopy', () => {
	it('uses a decimal comma without thousands separator or currency', () => {
		expect(amountForCopy(123456)).toBe('1234,56');
		expect(amountForCopy(123456789)).toBe('1234567,89');
		expect(amountForCopy(5)).toBe('0,05');
		expect(amountForCopy(1000)).toBe('10,00');
		expect(amountForCopy(0)).toBe('0,00');
	});

	it('drops the sign', () => {
		expect(amountForCopy(-4999)).toBe('49,99');
	});
});
