import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Bank,
  BankingError,
  formatMoney,
  paiseToDecimalString,
  parseMoneyToPaise,
  resolveDateRange,
} from './banking';

const TODAY = '2026-12-11';

test('seed balances and payees match exact INR totals', () => {
  const bank = new Bank(TODAY);
  assert.deepEqual(bank.balances(), {
    checking: 10712850,
    savings: 48525050,
  });
  assert.equal(formatMoney(bank.balances().checking), '₹1,07,128.50');
  assert.equal(formatMoney(bank.balances().savings), '₹4,85,250.50');
  assert.equal(Object.keys(bank.payees).length, 10);
  assert.equal(bank.transactions().length, 42);
});

test('recent transactions are newest first', () => {
  const bank = new Bank(TODAY);
  const rows = bank.recentTransactions(3);
  assert.deepEqual(
    rows.map((r) => r.occurredOn),
    ['2026-12-09', '2026-12-08', '2026-12-07'],
  );
  assert.equal(rows[0].description, 'UPI - Gladia Brewery');
});

test('search by keyword, amount, direction, and date range', () => {
  const bank = new Bank(TODAY);
  const groceries = bank.searchTransactions({
    keyword: 'groceries',
    direction: 'debit',
  });
  assert.equal(groceries.length, 3);
  assert.ok(groceries.every((r) => r.description.includes('Fresh Mart')));

  const filtered = bank.searchTransactions({
    minAmount: '1000.00',
    maxAmount: '5000.00',
    direction: 'debit',
    dateRange: 'last 30 days',
  });
  assert.ok(filtered.length > 0);
  assert.ok(
    filtered.every((r) => r.amountPaise >= 100000 && r.amountPaise <= 500000),
  );
  assert.ok(filtered.every((r) => r.direction === 'debit'));
  assert.ok(
    filtered.every((r) => r.occurredOn >= '2026-11-12' && r.occurredOn <= TODAY),
  );
});

test('relative date resolution matches calendar boundaries', () => {
  assert.deepEqual(resolveDateRange('today', TODAY), [TODAY, TODAY]);
  assert.deepEqual(resolveDateRange('yesterday', TODAY), [
    '2026-12-10',
    '2026-12-10',
  ]);
  assert.deepEqual(resolveDateRange('last 7 days', TODAY), [
    '2026-12-05',
    TODAY,
  ]);
  assert.deepEqual(resolveDateRange('last week', TODAY), [
    '2026-11-30',
    '2026-12-06',
  ]);
  assert.deepEqual(resolveDateRange('last month', TODAY), [
    '2026-11-01',
    '2026-11-30',
  ]);
});

test('search rejects invalid ranges and direction', () => {
  const bank = new Bank(TODAY);
  assert.throws(
    () => bank.searchTransactions({ minAmount: '100', maxAmount: '50' }),
    (err: unknown) =>
      err instanceof BankingError && /minimum amount/i.test(err.message),
  );
  assert.throws(
    () =>
      bank.searchTransactions({
        startDate: '2026-12-10',
        endDate: '2026-12-01',
      }),
    (err: unknown) =>
      err instanceof BankingError && /start date/i.test(err.message),
  );
  assert.throws(
    () => bank.searchTransactions({ direction: 'both' }),
    (err: unknown) =>
      err instanceof BankingError && /debit or credit/i.test(err.message),
  );
  assert.throws(
    () => bank.searchTransactions({ dateRange: 'whenever' }),
    (err: unknown) =>
      err instanceof BankingError && /last 30 days/i.test(err.message),
  );
});

test('parseMoneyToPaise rejects malformed values and rounds cents half-up', () => {
  assert.equal(parseMoneyToPaise(' ₹1,23,456.235 '), 12345624);
  assert.equal(parseMoneyToPaise('INR 2,00,000'), 20000000);
  for (const value of ['not-money', 'NaN', 'Infinity', '-Infinity', true, {}]) {
    assert.throws(() => parseMoneyToPaise(value), BankingError);
  }
  for (const value of ['0', '-0.01']) {
    assert.throws(() => parseMoneyToPaise(value), BankingError);
  }
  assert.equal(parseMoneyToPaise('0', { allowZero: true }), 0);
});

test('transfer validation failures produce exact error codes', () => {
  const cases: Array<[unknown, unknown, unknown, string]> = [
    [null, 'savings', '10', 'missing_source'],
    ['checking', null, '10', 'missing_destination'],
    ['checking', 'savings', null, 'missing_amount'],
    ['checking', 'savings', 'abc', 'invalid_amount'],
    ['checking', 'savings', 'NaN', 'invalid_amount'],
    ['checking', 'savings', 'Infinity', 'invalid_amount'],
    ['checking', 'savings', '0', 'invalid_amount'],
    ['checking', 'savings', '200000.01', 'over_limit'],
    ['unknown', 'savings', '10', 'invalid_account'],
    ['checking', 'unknown', '10', 'invalid_destination'],
    ['checking', 'checking', '10', 'same_account'],
  ];
  const bank = new Bank(TODAY);
  for (const [source, destination, amount, expectedCode] of cases) {
    assert.throws(
      () => bank.prepareTransfer(source, destination, amount),
      (err: unknown) => err instanceof BankingError && err.code === expectedCode,
    );
  }
});

test('insufficient funds is rechecked at execution', () => {
  const bank = new Bank(TODAY);
  const first = bank.prepareTransfer('checking', 'savings', '100000');
  const stale = bank.prepareTransfer('checking', 'savings', '20000');
  bank.executeTransfer(first);
  assert.throws(
    () => bank.executeTransfer(stale),
    (err: unknown) =>
      err instanceof BankingError && err.code === 'insufficient_funds',
  );
});

test('successful transfer between own accounts', () => {
  const bank = new Bank(TODAY);
  const quote = bank.prepareTransfer('checking', 'savings', '2500.005');
  assert.equal(paiseToDecimalString(quote.amountPaise), '2500.01');
  bank.executeTransfer(quote);
  assert.equal(bank.balances().checking, 10462849);
  assert.equal(bank.balances().savings, 48775051);
});

test('successful transfer to saved payee', () => {
  const bank = new Bank(TODAY);
  const quote = bank.prepareTransfer('checking', 'Aarav Sharma', '7500.00');
  const created = bank.executeTransfer(quote);
  assert.equal(created.length, 1);
  assert.equal(bank.balances().checking, 9962850);
  assert.equal(bank.balances().savings, 48525050);
  assert.equal(created[0].description, 'Transfer to Aarav Sharma');
});

test('Indian money formatting', () => {
  assert.equal(formatMoney(123450), '₹1,234.50');
  assert.equal(formatMoney(12345678), '₹1,23,456.78');
  assert.equal(formatMoney(-123456780), '-₹12,34,567.80');
});

test('new person payees, restaurants, petrol, and MF SIP EMI transactions exist', () => {
  const bank = new Bank(TODAY);
  for (const name of ['Lakshmi', 'Vasundhara', 'Madhu', 'Akarsh', 'Praneeth']) {
    const quote = bank.prepareTransfer('checking', name, '1000');
    assert.equal(quote.destinationName, name);
    assert.equal(quote.destinationType, 'payee');
  }
  assert.equal(bank.searchTransactions({ keyword: 'Gladia Brewery' }).length, 2);
  assert.equal(bank.searchTransactions({ keyword: 'Taco Street' }).length, 2);
  assert.equal(bank.searchTransactions({ keyword: 'Petrol' }).length, 3);
  assert.equal(bank.searchTransactions({ keyword: 'MF SIP EMI' }).length, 3);
});

test('PPF, NPS, FDs, MF balance, stock portfolio, and credit card payment updates', () => {
  const bank = new Bank(TODAY);

  assert.equal(bank.ppfAccount().balancePaise, 64_285_000);
  assert.equal(bank.npsAccount().totalPaise, 60_400_000);
  assert.equal(bank.fixedDeposits().deposits.length, 3);
  assert.equal(bank.fixedDeposits().totalPrincipalPaise, 45_000_000);
  assert.equal(bank.mutualFundSummary().totalCurrentPaise, 64_875_000);
  assert.equal(bank.mutualFundSummary().monthlySipTotalPaise, 2_500_000);
  assert.equal(bank.stockPortfolio().holdings.length, 6);
  assert.ok(bank.stockPortfolio().totalCurrentPaise > bank.stockPortfolio().totalInvestedPaise);

  assert.equal(bank.creditCards().totalBillDuePaise, 1_842_000);
  const ccQuote = bank.prepareTransfer('checking', 'HDFC Regalia Gold', '18420');
  bank.executeTransfer(ccQuote);
  assert.equal(bank.creditCards().totalBillDuePaise, 0);
  assert.equal(bank.creditCards().cards[0].status, 'Paid');
});
