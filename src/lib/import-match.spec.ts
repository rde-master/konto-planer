import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checksumText, parseExport } from './csv-import';
import {
	analyzeRows,
	detectInterval,
	isInterestRow,
	namesMatch,
	paidBy,
	suggestItems,
	type ImportContext,
	type MatchItem,
	type PaidCandidate
} from './import-match';

const OWN = 'giro';
const SAVINGS = 'spar';
const rows = parseExport(
	new Uint8Array(readFileSync('tests/fixtures/volksbank-beispiel.csv'))
).rows.map((r) => ({ ...r, checksum: checksumText(r) }));

function item(over: Partial<MatchItem>): MatchItem {
	return {
		id: 'x',
		name: 'x',
		kind: 'expense',
		accountId: OWN,
		targetAccountId: null,
		counterparty: null,
		iban: null,
		mandateReference: null,
		creditorId: null,
		categoryId: null,
		interval: 'monthly',
		customEvery: null,
		customUnit: null,
		startDate: '2026-10-01',
		endDate: null,
		amounts: [{ amount: 100, validFrom: '2026-01-01' }],
		...over
	};
}

const base: ImportContext = {
	accountId: OWN,
	known: new Set(),
	items: [],
	dues: [],
	replaceable: [],
	ownAccounts: [
		{ id: OWN, name: 'Giro', iban: 'DE09123456780001234567', archived: false },
		{ id: SAVINGS, name: 'Sparbuch', iban: 'DE25123456780007654321', archived: false }
	],
	counterCandidates: []
};

describe('analyzeRows', () => {
	it('assigns by mandate even if the amount changed, and flags the difference', () => {
		const strom = item({
			id: 'strom',
			name: 'Strom',
			startDate: '2026-10-02',
			mandateReference: 'mr-strom-0815',
			amounts: [{ amount: 60_00, validFrom: '2026-10-02' }]
		});
		const result = analyzeRows(rows, {
			...base,
			items: [strom],
			dues: [
				{
					id: 'd1',
					recurringId: 'strom',
					dueDate: '2026-11-02',
					status: 'provisional',
					sideBookingId: 'b1',
					sideProvisional: true
				}
			]
		});
		const nov = result.find((r) => r.bookingDate === '2026-11-03')!;
		expect(nov.status).toBe('recurring');
		expect(nov.recurring).toMatchObject({
			id: 'strom',
			via: 'mandate',
			amountDiffers: true,
			due: { dueDate: '2026-11-02', storedId: 'd1', replaceBookingId: 'b1' }
		});
		expect(result.find((r) => r.bookingDate === '2026-10-02')?.recurring?.due?.dueDate).toBe(
			'2026-10-02'
		);
	});

	it('assigns by IBAN and name, then by amount and date', () => {
		const miete = item({
			id: 'miete',
			iban: rows.find((r) => r.counterparty === 'Hausverwaltung Beispiel')!.counterpartyIban,
			counterparty: 'hausverwaltung',
			amounts: [{ amount: 850_00, validFrom: '2026-01-01' }]
		});
		const lohn = item({
			id: 'lohn',
			kind: 'income',
			startDate: '2026-10-01',
			amounts: [{ amount: 2_500_00, validFrom: '2026-01-01' }]
		});
		const result = analyzeRows(rows, { ...base, items: [miete, lohn] });
		expect(result.filter((r) => r.recurring?.id === 'miete').map((r) => r.recurring?.via)).toEqual([
			'iban',
			'iban'
		]);
		// 01.11.2026 is a Sunday: the due day moves to 02.11.
		expect(result.filter((r) => r.recurring?.id === 'lohn').map((r) => r.recurring?.via)).toEqual([
			'amount',
			'amount'
		]);
	});

	it('recognises transfers to own accounts and links an existing counter booking', () => {
		const result = analyzeRows(rows, {
			...base,
			counterCandidates: [{ id: 'c1', accountId: SAVINGS, date: '2026-10-05', amount: 200_00 }]
		});
		// File order is newest first: November, then October.
		const sparen = result.filter((r) => r.purpose?.startsWith('Sparen'));
		expect(sparen.map((r) => r.transfer)).toEqual([
			{ accountId: SAVINGS, accountName: 'Sparbuch', counterBookingId: null },
			{ accountId: SAVINGS, accountName: 'Sparbuch', counterBookingId: 'c1' }
		]);
	});

	it('a transfer item matches by the IBAN of the other account', () => {
		const sparen = item({
			id: 'sparen',
			kind: 'transfer',
			targetAccountId: SAVINGS,
			startDate: '2026-10-05',
			amounts: [{ amount: 200_00, validFrom: '2026-01-01' }]
		});
		const result = analyzeRows(rows, { ...base, items: [sparen] });
		expect(result.filter((r) => r.recurring?.id === 'sparen')).toHaveLength(2);
	});

	it('replaces manual bookings; duplicates stay duplicates', () => {
		const result = analyzeRows(rows, {
			...base,
			replaceable: [{ id: 'm1', date: '2026-11-13', amount: -12_80, kind: 'manual' }]
		});
		expect(result.filter((r) => r.status === 'replace').map((r) => r.replace?.id)).toEqual(['m1']);
		expect(result.filter((r) => r.status === 'duplicate')).toHaveLength(1);
	});

	it('skips rows whose booking the user deleted, and says so', () => {
		const gone = rows[0].checksum;
		const result = analyzeRows(rows, { ...base, removed: new Set([gone]) });
		const skipped = result.filter((r) => r.checksum === gone);
		expect(skipped.every((r) => r.status === 'duplicate' && r.removed === true)).toBe(true);
		// Duplicates for another reason are not marked.
		const known = analyzeRows(rows, { ...base, known: new Set([gone]) });
		expect(known.filter((r) => r.checksum === gone).every((r) => r.removed === undefined)).toBe(
			true
		);
	});
});

/** A card statement row: no IBAN, the day of purchase in the name. */
function cardRow(line: number, bookingDate: string, counterparty: string | null, amount: number) {
	const r = {
		line,
		accountIban: '',
		bookingDate,
		valueDate: bookingDate,
		counterparty,
		counterpartyIban: null,
		bookingText: 'Kartenzahlung',
		purpose: null as string | null,
		amount,
		balanceAfter: null,
		note: null,
		bankCategory: null,
		creditorId: null,
		mandateReference: null
	};
	return { ...r, checksum: `${line}|${bookingDate}|${counterparty}|${amount}` };
}

describe('matching by name', () => {
	const streaming = item({
		id: 'stream',
		name: 'Streaming',
		counterparty: 'Filmdienst Beispiel',
		startDate: '2026-09-24',
		amounts: [{ amount: 13_99, validFrom: '2026-01-01' }]
	});
	const ctx = { ...base, items: [streaming] };

	it('recognises a card payment whose name carries the day of purchase', () => {
		const [nov, dec, other] = analyzeRows(
			[
				cardRow(2, '2026-11-26', 'FILMDIENST BEISPIEL 24.11.', -13_99),
				cardRow(3, '2026-12-28', 'FILMDIENST BEISPIEL 24.12.', -13_99),
				cardRow(4, '2026-11-25', 'Buchhandlung Muster 24.11.', -13_99 - 1)
			],
			ctx
		);
		expect(nov.recurring).toMatchObject({ id: 'stream', via: 'name', amountDiffers: false });
		expect(nov.recurring?.due?.dueDate).toBe('2026-11-24');
		expect(dec.recurring?.due?.dueDate).toBe('2026-12-24');
		expect(other.status).toBe('new');
	});

	it('accepts a price change, but no amount far from the plan', () => {
		const [raised] = analyzeRows([cardRow(2, '2026-11-25', 'Filmdienst Beispiel', -15_99)], ctx);
		expect(raised.recurring).toMatchObject({ id: 'stream', via: 'name', amountDiffers: true });
		const [purchase] = analyzeRows([cardRow(2, '2026-11-25', 'Filmdienst Beispiel', -59_00)], ctx);
		expect(purchase.status).toBe('new');
		// A varying amount is expected to differ.
		const [varying] = analyzeRows([cardRow(2, '2026-11-25', 'Filmdienst Beispiel', -59_00)], {
			...base,
			items: [{ ...streaming, variable: true }]
		});
		expect(varying.recurring?.id).toBe('stream');
	});

	it('needs a due date nearby', () => {
		const [early] = analyzeRows([cardRow(2, '2026-11-10', 'Filmdienst Beispiel', -13_99)], ctx);
		expect(early.status).toBe('new');
	});

	it('takes the payment with the exact amount when two name the item', () => {
		const result = analyzeRows(
			[
				cardRow(2, '2026-11-20', 'Filmdienst Beispiel Shop', -12_00),
				cardRow(3, '2026-11-25', 'Filmdienst Beispiel 24.11.', -13_99)
			],
			ctx
		);
		expect(result.map((r) => r.recurring?.id ?? r.status)).toEqual(['new', 'stream']);
	});

	it('knows the item by its own name as whole words, also in the purpose', () => {
		const gym = item({
			id: 'gym',
			name: 'Sportpark',
			startDate: '2026-10-01',
			amounts: [{ amount: 29_00, validFrom: '2026-01-01' }]
		});
		const rowsIn = [
			cardRow(2, '2026-11-02', 'SPORTPARK MUSTERSTADT 01.11.', -29_00),
			cardRow(3, '2026-12-02', null, -29_00),
			cardRow(4, '2027-01-04', 'Sportparkhaus City', -29_00 - 100)
		];
		rowsIn[1].purpose = 'Beitrag Sportpark 12/2026';
		const result = analyzeRows(rowsIn, { ...base, items: [gym] });
		expect(result.map((r) => r.recurring?.via ?? r.status)).toEqual(['name', 'name', 'new']);
	});

	it('follows a payee whose name changed while the IBAN stayed', () => {
		const power = item({
			id: 'strom',
			name: 'Strom',
			counterparty: 'Stadtwerke Musterstadt',
			iban: 'DE02120300000000202051',
			startDate: '2026-10-01',
			amounts: [{ amount: 60_00, validFrom: '2026-01-01' }]
		});
		const renamed = {
			...cardRow(2, '2026-11-02', 'Energie Beispiel AG', -64_00),
			counterpartyIban: 'DE02120300000000202051'
		};
		const [hit] = analyzeRows([renamed], { ...base, items: [power] });
		expect(hit.recurring).toMatchObject({ id: 'strom', via: 'iban', amountDiffers: true });
		// Without a due date nearby the other name is somebody else at the same bank account.
		const [miss] = analyzeRows([{ ...renamed, bookingDate: '2026-11-16' }], {
			...base,
			items: [power]
		});
		expect(miss.status).toBe('new');
	});

	it('without IBAN and with another name the exact amount counts within ten days, if unambiguous', () => {
		const late = cardRow(2, '2026-12-01', 'ZAHLUNGSDIENST*XY 30.11.', -13_99);
		const [hit] = analyzeRows([late], ctx);
		expect(hit.recurring).toMatchObject({ id: 'stream', via: 'amount' });
		expect(hit.recurring?.due?.dueDate).toBe('2026-11-24');
		// Two items with this amount: nobody can tell which one it is.
		const twin = { ...streaming, id: 'twin', name: 'Zeitung', counterparty: 'Verlag Beispiel' };
		const [open] = analyzeRows([late], { ...base, items: [streaming, twin] });
		expect(open.status).toBe('new');
		// With an IBAN the bank day is reliable: three days as before.
		const [giro] = analyzeRows([{ ...late, counterpartyIban: 'DE02120300000000202051' }], ctx);
		expect(giro.status).toBe('new');
	});

	it('suggests a card subscription although the name differs every month', () => {
		const analyzed = analyzeRows(
			[
				cardRow(2, '2026-10-26', 'MUSIKDIENST MUSTER 24.10.', -9_99),
				cardRow(3, '2026-11-26', 'MUSIKDIENST MUSTER 24.11.', -9_99)
			],
			base
		);
		expect(suggestItems(analyzed, [])).toMatchObject([
			{ key: 'musikdienst muster', name: 'MUSIKDIENST MUSTER', interval: 'monthly', count: 2 }
		]);
	});
});

describe('assigned by hand', () => {
	const streaming = item({
		id: 'stream',
		name: 'Streaming',
		counterparty: 'Filmdienst Beispiel',
		startDate: '2026-09-24',
		amounts: [{ amount: 13_99, validFrom: '2026-01-01' }]
	});
	const paper = item({
		id: 'paper',
		name: 'Zeitung',
		startDate: '2026-09-20',
		amounts: [{ amount: 30_00, validFrom: '2026-01-01' }]
	});
	const ctx = { ...base, items: [streaming, paper] };

	it('goes to the chosen item and its nearest open due date, whatever name and amount', () => {
		const row = { ...cardRow(2, '2026-12-10', 'ZAHLDIENST*77 08.12.', -21_50), assign: 'stream' };
		const [hit] = analyzeRows([row], ctx);
		expect(hit.recurring).toMatchObject({ id: 'stream', via: 'manual', amountDiffers: true });
		expect(hit.recurring?.due?.dueDate).toBe('2026-12-24');
		// Without a due date within 31 days the booking still belongs to the item.
		const [far] = analyzeRows([{ ...row, bookingDate: '2026-07-01' }], ctx);
		expect(far.recurring).toMatchObject({ id: 'stream', via: 'manual', due: null });
	});

	it('takes its due date before the automatic assignment', () => {
		const result = analyzeRows(
			[
				cardRow(2, '2026-11-23', 'Filmdienst Beispiel', -13_99),
				{ ...cardRow(3, '2026-11-25', 'Irgendwer', -13_99), assign: 'stream' }
			],
			ctx
		);
		expect(result[1].recurring?.due?.dueDate).toBe('2026-11-24');
		// The earlier row would have matched by name; its due date is taken now.
		expect(result[0].status).toBe('new');
	});

	it('"no recurring item" switches the automatic assignment off', () => {
		const auto = cardRow(2, '2026-11-25', 'Filmdienst Beispiel 24.11.', -13_99);
		expect(analyzeRows([auto], ctx)[0].status).toBe('recurring');
		expect(analyzeRows([{ ...auto, assign: null }], ctx)[0].status).toBe('new');
	});

	it('ignores an item of the other direction or of another account', () => {
		const income = { ...cardRow(2, '2026-11-25', 'Erstattung', 13_99), assign: 'stream' };
		expect(analyzeRows([income], ctx)[0].status).toBe('new');
		const unknown = { ...cardRow(2, '2026-11-25', 'Irgendwer', -5_00), assign: 'nobody' };
		expect(analyzeRows([unknown], ctx)[0].status).toBe('new');
	});

	it('a learned name is recognised at the next import', () => {
		const learned = { ...ctx, items: [streaming, { ...paper, aliases: ['kiosk am markt'] }] };
		const [dec] = analyzeRows([cardRow(2, '2026-12-22', 'KIOSK AM MARKT 21.12.', -32_00)], learned);
		expect(dec.recurring).toMatchObject({ id: 'paper', via: 'name', amountDiffers: true });
		// Not learned: no match.
		expect(
			analyzeRows([cardRow(2, '2026-12-22', 'KIOSK AM MARKT 21.12.', -32_00)], ctx)[0].status
		).toBe('new');
	});
});

describe('suggestions', () => {
	it('detects intervals', () => {
		expect(detectInterval(['2026-10-01', '2026-11-02'])).toBe('monthly');
		expect(detectInterval(['2026-01-01', '2026-04-01', '2026-07-01'])).toBe('quarterly');
		expect(detectInterval(['2026-01-01', '2026-01-15'])).toBeNull();
		expect(namesMatch('Stadtwerke', 'STADTWERKE Musterstadt')).toBe(true);
		expect(namesMatch(null, 'x')).toBe(false);
	});

	it('suggests payees paid twice at a regular interval, not transfers or single payments', () => {
		const result = suggestItems(analyzeRows(rows, base), []);
		expect(result.map((s) => [s.name, s.kind, s.interval, s.amount])).toEqual([
			['Beispiel Maschinenbau GmbH', 'income', 'monthly', 2_500_00],
			['Hausverwaltung Beispiel', 'expense', 'monthly', 850_00],
			['Stadtwerke Musterstadt', 'expense', 'monthly', 64_00]
		]);
		expect(result[0].lastDate).toBe('2026-11-02');
	});

	it('uses earlier imports for payees seen once in the file', () => {
		const cafe = rows.find((r) => r.counterparty === 'Café Übersee')!;
		const result = suggestItems(analyzeRows(rows, base), [
			{
				date: '2026-10-12',
				amount: -12_80,
				counterparty: cafe.counterparty,
				counterpartyIban: cafe.counterpartyIban
			}
		]);
		expect(result.map((s) => s.name)).toContain('Café Übersee');
	});
});

describe('paidBy', () => {
	const cloud = item({ id: 'cloud', name: 'APPLE.COM iCloud' });
	const side = { accountId: OWN, amount: -349, date: '2026-11-26' };
	const booking = (over: Partial<PaidCandidate>): PaidCandidate => ({
		id: 'b',
		accountId: OWN,
		date: '2026-11-26',
		amount: -349,
		counterparty: null,
		purpose: 'APPLE.COM/BILL IRL CORK EUR 3,49 Umsatz vom 24.11.2026 MC Hauptkarte',
		iban: null,
		mandateReference: null,
		...over
	});

	it('takes the booking with the planned amount within three days, whatever its name', () => {
		expect(paidBy(cloud, side, [booking({})])?.id).toBe('b');
		expect(paidBy(cloud, side, [booking({ date: '2026-11-29' })])?.id).toBe('b');
		expect(paidBy(cloud, side, [booking({ date: '2026-11-30' })])).toBeNull();
	});

	it('needs the same account, direction and amount', () => {
		expect(paidBy(cloud, side, [booking({ accountId: SAVINGS })])).toBeNull();
		expect(paidBy(cloud, side, [booking({ amount: 349 })])).toBeNull();
		expect(paidBy(cloud, side, [booking({ amount: -399 })])).toBeNull();
	});

	it('looks ten days around the due date when the booking names the item', () => {
		const netflix = item({ id: 'n', name: 'Netflix', iban: 'DE02120300000000202051' });
		const far = { date: '2026-11-18', purpose: null };
		expect(paidBy(netflix, side, [booking(far)])).toBeNull();
		expect(
			paidBy(netflix, side, [booking({ ...far, counterparty: 'NETFLIX.COM 18.11.' })])?.id
		).toBe('b');
		expect(paidBy(netflix, side, [booking({ ...far, iban: 'DE02120300000000202051' })])?.id).toBe(
			'b'
		);
		const byMandate = item({ id: 'm', name: 'Strom', mandateReference: 'MR-1' });
		expect(paidBy(byMandate, side, [booking({ ...far, mandateReference: 'mr-1' })])?.id).toBe('b');
		expect(
			paidBy(item({ id: 'a', name: 'Zeitung', aliases: ['kiosk zentral'] }), side, [
				booking({ ...far, counterparty: 'KIOSK ZENTRAL 4711' })
			])?.id
		).toBe('b');
	});

	it('accepts another amount only for an item with varying amounts that is named', () => {
		const named = booking({ amount: -512, counterparty: 'Stadtwerke Musterstadt', purpose: null });
		const strom = item({ id: 's', name: 'Strom', counterparty: 'Stadtwerke Musterstadt' });
		expect(paidBy(strom, side, [named])).toBeNull();
		expect(paidBy({ ...strom, variable: true }, side, [named])?.id).toBe('b');
		expect(paidBy({ ...cloud, variable: true }, side, [booking({ amount: -512 })])).toBeNull();
	});

	it('prefers the exact amount, then the named booking, then the nearest day', () => {
		const list = [
			booking({ id: 'late', date: '2026-11-28' }),
			booking({ id: 'near', date: '2026-11-27' }),
			booking({ id: 'named', date: '2026-11-29', counterparty: 'APPLE.COM iCloud', purpose: null })
		];
		expect(paidBy(cloud, side, list)?.id).toBe('named');
		expect(paidBy(cloud, side, list.slice(0, 2))?.id).toBe('near');
	});

	it('names a transfer by amount and day only', () => {
		const transfer = item({
			id: 't',
			name: 'Sparplan',
			kind: 'transfer',
			targetAccountId: SAVINGS
		});
		const far = booking({ date: '2026-11-18', counterparty: 'Sparplan', purpose: null });
		expect(paidBy(transfer, side, [far])).toBeNull();
		expect(paidBy(transfer, side, [booking({ counterparty: 'Sparplan' })])?.id).toBe('b');
	});

	it('takes one side of a transfer between the two accounts of a transfer item only', () => {
		const transfer = item({
			id: 't',
			name: 'Hauskonto',
			kind: 'transfer',
			targetAccountId: SAVINGS
		});
		const toSide = { ...side, otherAccountId: SAVINGS };
		const pair = booking({ counterparty: null, pairAccountId: SAVINGS });
		expect(paidBy(transfer, toSide, [pair])?.id).toBe('b');
		// The pair of accounts names it: ±10 days like a payee.
		expect(paidBy(transfer, toSide, [{ ...pair, date: '2026-12-04' }])?.id).toBe('b');
		expect(paidBy(transfer, toSide, [{ ...pair, date: '2026-12-08' }])).toBeNull();
		// A transfer to another account, or a plain expense item, does not take it.
		expect(paidBy(transfer, toSide, [{ ...pair, pairAccountId: 'other' }])).toBeNull();
		expect(paidBy(cloud, side, [pair])).toBeNull();
		expect(paidBy(transfer, side, [pair])).toBeNull();
	});
});

describe('savings accounts', () => {
	const GIRO_IBAN = 'DE09123456780001234567';
	const line = (over: Partial<(typeof rows)[number]>) => ({
		line: 2,
		accountIban: 'DE25123456780007654321',
		bookingDate: '2026-11-02',
		valueDate: '2026-11-02',
		counterparty: null,
		counterpartyIban: null,
		bookingText: null,
		purpose: null,
		amount: 100_00,
		balanceAfter: null,
		note: null,
		bankCategory: null,
		creditorId: null,
		mandateReference: null,
		checksum: `c${over.line ?? 2}`,
		...over
	});
	const savings: ImportContext = { ...base, accountId: SAVINGS };
	const order = item({
		id: 'spar',
		name: 'Sparrate',
		kind: 'transfer',
		targetAccountId: SAVINGS,
		startDate: '2026-10-01',
		amounts: [{ amount: 100_00, validFrom: '2026-01-01' }]
	});
	const incoming = line({ counterparty: 'Erika Muster', counterpartyIban: GIRO_IBAN });

	it('takes the side of a transfer the giro account’s import booked already', () => {
		const [r] = analyzeRows([incoming], {
			...savings,
			items: [order],
			dues: [
				{
					id: 'd1',
					recurringId: 'spar',
					dueDate: '2026-11-01',
					status: 'booked',
					sideBookingId: 'p1',
					sideProvisional: true,
					sideOpen: true
				}
			]
		});
		expect(r.status).toBe('recurring');
		expect(r.recurring?.due).toMatchObject({ storedId: 'd1', replaceBookingId: 'p1' });
	});

	it('leaves a transfer alone whose side on this account is real already', () => {
		const [r] = analyzeRows([incoming], {
			...savings,
			items: [order],
			dues: [
				{
					id: 'd1',
					recurringId: 'spar',
					dueDate: '2026-11-01',
					status: 'booked',
					sideBookingId: 'real',
					sideProvisional: false,
					sideOpen: false
				}
			]
		});
		expect(r.recurring).toBeNull();
	});

	it('keeps the standing order for the row with its amount, other transfers stay transfers', () => {
		const extra = line({ ...incoming, bookingDate: '2026-10-30', amount: 300_00 });
		const later = line({ ...incoming, line: 3, checksum: 'c3', bookingDate: '2026-11-20' });
		const result = analyzeRows([extra, { ...incoming, line: 4, checksum: 'c4' }, later], {
			...savings,
			items: [order]
		});
		// The extra transfer comes first but does not take the due date of the standing order …
		expect(result[0]).toMatchObject({ status: 'new', transfer: { accountId: OWN } });
		expect(result[1].recurring?.due?.dueDate).toBe('2026-11-01');
		// … and a transfer without a due date nearby is none of the standing order either.
		expect(result[2]).toMatchObject({ status: 'new', recurring: null });
	});

	it('takes another amount for the standing order when no row pays the planned one', () => {
		const [r] = analyzeRows([line({ ...incoming, amount: 120_00 })], {
			...savings,
			items: [order]
		});
		expect(r.recurring).toMatchObject({ id: 'spar', via: 'iban', amountDiffers: true });
	});

	it('replaces the transfer the app booked for a savings goal', () => {
		const [r] = analyzeRows([line({ amount: -250_00, counterpartyIban: GIRO_IBAN })], {
			...savings,
			replaceable: [{ id: 'g1', date: '2026-11-03', amount: -250_00, kind: 'goal' }]
		});
		expect(r.status).toBe('replace');
		expect(r.replace).toMatchObject({ id: 'g1', kind: 'goal' });
	});

	it('knows the bank’s interest rows', () => {
		expect(isInterestRow(line({ bookingText: 'Abschluss', amount: 19_50 }))).toBe(true);
		expect(isInterestRow(line({ bookingText: 'ABSCHLUß', amount: 19_50 }))).toBe(true);
		expect(isInterestRow(line({ purpose: 'Habenzinsen 2,00 %', amount: 19_50 }))).toBe(true);
		expect(isInterestRow(line({ bookingText: 'Zinsgutschrift', amount: 19_50 }))).toBe(true);
		// Taxes on the interest go out; a transfer named "Zinsen" has a paying account.
		expect(isInterestRow(line({ purpose: 'KapSt auf Zinsen', amount: -4_88 }))).toBe(false);
		expect(isInterestRow(line({ purpose: 'Zinsen', counterpartyIban: GIRO_IBAN }))).toBe(false);
		expect(isInterestRow(line({ bookingText: 'Gutschrift', purpose: 'Sparrate' }))).toBe(false);
	});

	const interest = {
		rhythm: 'yearly' as const,
		credits: [{ id: 'k25', periodEnd: '2025-12-31', amount: 20_00, confirmed: false }]
	};
	const closing = line({ bookingDate: '2025-12-30', bookingText: 'Abschluss', amount: 19_50 });

	it('lets the bank’s interest replace the computed credit of its period', () => {
		const [r] = analyzeRows([closing], { ...savings, interest });
		expect(r.status).toBe('interest');
		expect(r.interest).toEqual({ periodEnd: '2025-12-31', creditId: 'k25', before: 20_00 });
	});

	it('books interest of a period the app has no credit for', () => {
		const [r] = analyzeRows([{ ...closing, bookingDate: '2027-01-04' }], { ...savings, interest });
		expect(r.interest).toEqual({ periodEnd: '2026-12-31', creditId: null, before: null });
	});

	it('takes a period once: a second row, a confirmed credit or another rhythm is a plain booking', () => {
		const twice = analyzeRows([closing, { ...closing, line: 3, checksum: 'c3' }], {
			...savings,
			interest
		});
		expect(twice.map((r) => r.status)).toEqual(['interest', 'new']);
		const confirmed = { ...interest, credits: [{ ...interest.credits[0], confirmed: true }] };
		expect(analyzeRows([closing], { ...savings, interest: confirmed })[0].status).toBe('new');
		const midYear = { ...closing, bookingDate: '2025-06-30' };
		expect(analyzeRows([midYear], { ...savings, interest })[0].status).toBe('new');
	});

	it('does not look for interest on other accounts', () => {
		expect(analyzeRows([closing], savings)[0].status).toBe('new');
	});
});

describe('payment services (PayPal)', () => {
	const PAYPAL = 'PayPal Europe S.a.r.l. et Cie S.C.A';
	const PAYPAL_IBAN = 'LU89751000135104200E';
	const MANDATE = '4ABC2256EQ4EU';
	/** A debit by PayPal: always the same payee, IBAN and mandate – the merchant in the purpose. */
	const paypalRow = (
		line: number,
		bookingDate: string,
		merchant: string | null,
		amount: number
	) => ({
		...cardRow(line, bookingDate, PAYPAL, amount),
		counterpartyIban: PAYPAL_IBAN,
		bookingText: 'Lastschrift',
		purpose: merchant ? `PP.6789.PP . ${merchant}, Ihr Einkauf bei ${merchant}` : 'PP.6789.PP',
		mandateReference: MANDATE,
		creditorId: 'LU96ZZZ0000000000000000058'
	});
	const music = item({
		id: 'music',
		name: 'Musik',
		counterparty: 'Tonstrom',
		startDate: '2026-09-05',
		amounts: [{ amount: 10_99, validFrom: '2026-01-01' }]
	});
	const films = item({
		id: 'films',
		name: 'Filmdienst',
		startDate: '2026-09-07',
		amounts: [{ amount: 13_99, validFrom: '2026-01-01' }]
	});
	const ctx = { ...base, items: [music, films] };

	it('tells the items apart by the merchant in the purpose', () => {
		const [a, b, shop] = analyzeRows(
			[
				paypalRow(2, '2026-11-06', 'FILMDIENST GMBH', -13_99),
				paypalRow(3, '2026-11-06', 'TONSTROM AB', -10_99),
				paypalRow(4, '2026-11-06', 'Buchladen Muster', -24_90)
			],
			ctx
		);
		expect(a.recurring).toMatchObject({ id: 'films', via: 'name' });
		expect(b.recurring).toMatchObject({ id: 'music', via: 'name' });
		// A single purchase belongs to no item, although PayPal debits it the same way.
		expect(shop.status).toBe('new');
	});

	it('accepts a new price by the merchant, not by the name PayPal', () => {
		const [raised, other] = analyzeRows(
			[
				paypalRow(2, '2026-11-06', 'TONSTROM AB', -12_99),
				paypalRow(3, '2026-11-07', 'Gartenmarkt Muster', -12_99)
			],
			ctx
		);
		expect(raised.recurring).toMatchObject({ id: 'music', via: 'name', amountDiffers: true });
		expect(other.status).toBe('new');
	});

	it('never goes by the IBAN or the mandate of the service', () => {
		// Entered as the bank shows them: every purchase through PayPal would fit.
		const wrong = item({
			id: 'wrong',
			name: 'Zeitung',
			counterparty: PAYPAL,
			iban: PAYPAL_IBAN,
			mandateReference: MANDATE,
			startDate: '2026-09-06',
			amounts: [{ amount: 30_00, validFrom: '2026-01-01' }]
		});
		const [shop, exact] = analyzeRows(
			[
				paypalRow(2, '2026-11-06', 'Buchladen Muster', -24_90),
				paypalRow(3, '2026-11-06', null, -30_00)
			],
			{ ...base, items: [wrong] }
		);
		expect(shop.status).toBe('new');
		// The planned amount on its day still counts, as for any payee.
		expect(exact.recurring).toMatchObject({ id: 'wrong', via: 'amount' });
	});

	it('knows a merchant by a name learned from an assignment by hand', () => {
		const learned = { ...films, aliases: ['kinowelt digital'] };
		const [row] = analyzeRows([paypalRow(2, '2026-11-08', 'KINOWELT DIGITAL', -13_99)], {
			...base,
			items: [learned]
		});
		expect(row.recurring).toMatchObject({ id: 'films', via: 'name' });
	});

	it('suggests an item per merchant, without the IBAN of the service', () => {
		const analyzed = analyzeRows(
			[
				paypalRow(2, '2026-10-06', 'LERNPORTAL MUSTER', -7_99),
				paypalRow(3, '2026-11-06', 'LERNPORTAL MUSTER', -7_99),
				paypalRow(4, '2026-10-20', 'Buchladen Muster', -24_90),
				paypalRow(5, '2026-11-12', 'Gartenmarkt Muster', -18_00)
			],
			base
		);
		expect(suggestItems(analyzed, [])).toMatchObject([
			{ name: 'LERNPORTAL MUSTER', iban: null, interval: 'monthly', amount: 7_99, count: 2 }
		]);
	});

	it('takes a PayPal booking for the payment of a due date only by its merchant', () => {
		const side = { accountId: OWN, amount: -10_99, date: '2026-11-05' };
		const paid = (merchant: string, date: string): PaidCandidate => ({
			id: merchant,
			accountId: OWN,
			date,
			amount: -10_99,
			counterparty: PAYPAL,
			purpose: `PP.6789.PP . ${merchant}, Ihr Einkauf bei ${merchant}`,
			iban: PAYPAL_IBAN,
			mandateReference: MANDATE
		});
		const withMandate = { ...music, iban: PAYPAL_IBAN, mandateReference: MANDATE };
		// Nine days off: only the name can carry that – and the IBAN of PayPal is none.
		expect(paidBy(withMandate, side, [paid('Gartenmarkt Muster', '2026-11-14')])).toBeNull();
		expect(paidBy(withMandate, side, [paid('TONSTROM AB', '2026-11-14')])?.id).toBe('TONSTROM AB');
	});
});
