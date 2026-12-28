#!/usr/bin/env node
'use strict';

/**
 * Independent black-box verifier for order 21530.
 *
 * Usage:
 *   node verifier/verify.js <targetDir>
 *
 * Loads only <targetDir>/utils/groupbuy.js and <targetDir>/utils/order.js
 * via require() and judges behaviour against the interface contract.
 * It never reads implementation source text.
 */

const path = require('path');

const targetArg = process.argv[2];
if (!targetArg) {
  console.log('FAIL load: missing <targetDir> argument');
  console.log('Summary: 0 passed, 1 failed');
  process.exit(1);
}

const targetDir = path.resolve(targetArg);

let groupbuy;
let order;
try {
  groupbuy = require(path.join(targetDir, 'utils', 'groupbuy.js'));
  order = require(path.join(targetDir, 'utils', 'order.js'));
} catch (err) {
  console.log(`FAIL load: cannot load utils from ${targetDir}: ${err && err.message}`);
  console.log('Summary: 0 passed, 1 failed');
  process.exit(1);
}

const { formatCountdown, canOrder, settleCommission, markUnformedGroups } = groupbuy;
const { calcOrderTotal, createOrder, payOrder } = order;

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}: ${err && err.message ? err.message : String(err)}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label || 'value'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertDeepEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`${label || 'value'}: expected ${e}, got ${a}`);
  }
}

function assertThrows(fn, label) {
  let threw = false;
  try {
    fn();
  } catch (_) {
    threw = true;
  }
  if (!threw) throw new Error(`${label || 'call'}: expected an error to be thrown`);
}

/* ------------------------------------------------------------------ */
/* Independent expected-value helpers (re-derived from the contract)  */
/* ------------------------------------------------------------------ */

function expectedCommissionCents(gmvCents) {
  const tier1 = Math.min(gmvCents, 1000000);
  const tier2 = Math.min(Math.max(gmvCents - 1000000, 0), 4000000);
  const tier3 = Math.max(gmvCents - 5000000, 0);
  return Math.round(tier1 * 0.05 + tier2 * 0.08 + tier3 * 0.10);
}

function beijingMonth(paidAtMs) {
  const d = new Date(paidAtMs + 8 * 60 * 60 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function expectedSettle(orders, month) {
  const counted = orders.filter(
    (o) => o.status === 'paid' && o.groupFormed !== false && beijingMonth(o.paidAtMs) === month
  );
  const gmvCents = counted.reduce((sum, o) => sum + o.amountCents, 0);
  return {
    gmvCents,
    commissionCents: expectedCommissionCents(gmvCents),
    countedOrderIds: counted.map((o) => o.id),
  };
}

/* ------------------------------------------------------------------ */
/* formatCountdown                                                    */
/* ------------------------------------------------------------------ */

const NOW = 1700000000000;

test('countdown: 5 seconds remaining is zero-padded 00:00:05', () => {
  const r = formatCountdown(NOW + 5000, NOW);
  assertEqual(r.expired, false, 'expired');
  assertEqual(r.text, '00:00:05', 'text');
});

test('countdown: 1h2m3s remaining is 01:02:03', () => {
  const r = formatCountdown(NOW + (3600 + 120 + 3) * 1000, NOW);
  assertEqual(r.expired, false, 'expired');
  assertEqual(r.text, '01:02:03', 'text');
});

test('countdown: 9h8m7s remaining is zero-padded 09:08:07', () => {
  const r = formatCountdown(NOW + (9 * 3600 + 8 * 60 + 7) * 1000, NOW);
  assertEqual(r.text, '09:08:07', 'text');
});

test('countdown: exactly 24h remaining is 24:00:00 and not expired', () => {
  const r = formatCountdown(NOW + 24 * 3600 * 1000, NOW);
  assertEqual(r.expired, false, 'expired');
  assertEqual(r.text, '24:00:00', 'text');
});

test('countdown: 49h remaining exceeds 24h as 49:00:00', () => {
  const r = formatCountdown(NOW + 49 * 3600 * 1000, NOW);
  assertEqual(r.expired, false, 'expired');
  assertEqual(r.text, '49:00:00', 'text');
});

test('countdown: 49h1m2s remaining is 49:01:02', () => {
  const r = formatCountdown(NOW + (49 * 3600 + 60 + 2) * 1000, NOW);
  assertEqual(r.text, '49:01:02', 'text');
});

test('countdown: 100h remaining is 100:00:00 (HH may exceed two digits)', () => {
  const r = formatCountdown(NOW + 100 * 3600 * 1000, NOW);
  assertEqual(r.text, '100:00:00', 'text');
});

test('countdown: exactly at endTime is expired with 已截团', () => {
  const r = formatCountdown(NOW, NOW);
  assertEqual(r.expired, true, 'expired');
  assertEqual(r.text, '已截团', 'text');
});

test('countdown: after endTime is expired with 已截团', () => {
  const r = formatCountdown(NOW - 1, NOW);
  assertEqual(r.expired, true, 'expired');
  assertEqual(r.text, '已截团', 'text');
});

test('countdown: long after endTime stays expired', () => {
  const r = formatCountdown(NOW - 86400000, NOW);
  assertEqual(r.expired, true, 'expired');
  assertEqual(r.text, '已截团', 'text');
});

/* ------------------------------------------------------------------ */
/* canOrder                                                           */
/* ------------------------------------------------------------------ */

test('canOrder: open, in stock, before end -> true', () => {
  assertEqual(canOrder({ endTime: NOW + 1000, stock: 1, status: 'open' }, NOW), true, 'result');
});

test('canOrder: expired (now after end) -> false', () => {
  assertEqual(canOrder({ endTime: NOW - 1, stock: 10, status: 'open' }, NOW), false, 'result');
});

test('canOrder: exactly at endTime -> false', () => {
  assertEqual(canOrder({ endTime: NOW, stock: 10, status: 'open' }, NOW), false, 'result');
});

test('canOrder: zero stock -> false', () => {
  assertEqual(canOrder({ endTime: NOW + 1000, stock: 0, status: 'open' }, NOW), false, 'result');
});

test('canOrder: non-open status (closed) -> false', () => {
  assertEqual(canOrder({ endTime: NOW + 1000, stock: 10, status: 'closed' }, NOW), false, 'result');
});

test('canOrder: non-open status (pending) -> false', () => {
  assertEqual(canOrder({ endTime: NOW + 1000, stock: 10, status: 'pending' }, NOW), false, 'result');
});

test('canOrder: all conditions bad -> false', () => {
  assertEqual(canOrder({ endTime: NOW - 1, stock: 0, status: 'closed' }, NOW), false, 'result');
});

/* ------------------------------------------------------------------ */
/* settleCommission                                                   */
/* ------------------------------------------------------------------ */

// Mid-month Beijing time: 2026-12-15 12:00 Beijing = 2026-12-15T04:00Z.
const DEC_MID = Date.UTC(2026, 11, 15, 4, 0, 0);
const MONTH = '2026-12';

function paid(id, amountCents, extra) {
  return Object.assign(
    { id, amountCents, status: 'paid', paidAtMs: DEC_MID, groupFormed: true },
    extra || {}
  );
}

function assertSettle(orders, month, gmv, commission, ids, label) {
  const r = settleCommission(orders, month);
  assertEqual(r.gmvCents, gmv, `${label} gmvCents`);
  assertEqual(r.commissionCents, commission, `${label} commissionCents`);
  assertDeepEqual(r.countedOrderIds, ids, `${label} countedOrderIds`);
}

test('settle: zero orders -> 0 / 0 / []', () => {
  assertSettle([], MONTH, 0, 0, [], 'zero');
});

test('settle: GMV exactly 1,000,000 -> 5% = 50,000', () => {
  assertSettle([paid('a', 1000000)], MONTH, 1000000, 50000, ['a'], 'tier1-top');
});

test('settle: GMV exactly 5,000,000 -> 50,000 + 320,000 = 370,000', () => {
  assertSettle([paid('a', 5000000)], MONTH, 5000000, 370000, ['a'], 'tier2-top');
});

test('settle: GMV 6,000,000 beyond top tier -> 370,000 + 100,000 = 470,000', () => {
  assertSettle([paid('a', 6000000)], MONTH, 6000000, 470000, ['a'], 'tier3');
});

test('settle: 333 cents -> 16.65 rounds to 17', () => {
  assertSettle([paid('a', 333)], MONTH, 333, 17, ['a'], '333');
});

test('settle: 999,999 cents -> 49,999.95 rounds to 50,000', () => {
  assertSettle([paid('a', 999999)], MONTH, 999999, 50000, ['a'], '999999');
});

test('settle: 1,000,001 cents crosses into 8% tier, rounds to 50,000', () => {
  // 50,000 + 1*0.08 = 50,000.08 -> 50,000
  assertSettle([paid('a', 1000001)], MONTH, 1000001, 50000, ['a'], '1000001');
});

test('settle: 1,234,567 cents -> 50,000 + 18,765.36 = 68,765', () => {
  assertSettle([paid('a', 1234567)], MONTH, 1234567, 68765, ['a'], '1234567');
});

test('settle: 5,000,001 cents crosses into 10% tier, rounds to 370,000', () => {
  assertSettle([paid('a', 5000001)], MONTH, 5000001, 370000, ['a'], '5000001');
});

test('settle: 7,777,777 cents matches tiered formula', () => {
  // 50,000 + 320,000 + 2,777,777*0.10 = 647,777.70 -> 647,778
  assertSettle([paid('a', 7777777)], MONTH, 7777777, 647778, ['a'], '7777777');
});

test('settle: tiers apply to cumulative GMV, not per order (2 x 600,000)', () => {
  // Cumulative 1,200,000 -> 50,000 + 200,000*0.08 = 66,000 (per-order 5% would be 60,000)
  assertSettle([paid('a', 600000), paid('b', 600000)], MONTH, 1200000, 66000, ['a', 'b'], 'cumulative');
});

test('settle: many small orders accumulate across tiers', () => {
  const orders = [];
  for (let i = 0; i < 10; i += 1) orders.push(paid(`s${i}`, 600000));
  // GMV 6,000,000 -> 470,000
  assertSettle(orders, MONTH, 6000000, 470000, orders.map((o) => o.id), 'many-small');
});

test('settle: all refunded -> nothing counted', () => {
  const orders = [
    paid('a', 500000, { status: 'refunded' }),
    paid('b', 700000, { status: 'refunded' }),
  ];
  assertSettle(orders, MONTH, 0, 0, [], 'all-refunded');
});

test('settle: unpaid orders are not counted', () => {
  const orders = [paid('a', 500000, { status: 'unpaid' }), paid('b', 100000)];
  assertSettle(orders, MONTH, 100000, 5000, ['b'], 'unpaid');
});

test('settle: pending_refund orders are not counted', () => {
  const orders = [paid('a', 500000, { status: 'pending_refund' }), paid('b', 100000)];
  assertSettle(orders, MONTH, 100000, 5000, ['b'], 'pending_refund');
});

test('settle: groupFormed=false paid orders are not counted', () => {
  const orders = [paid('a', 500000, { groupFormed: false }), paid('b', 100000)];
  assertSettle(orders, MONTH, 100000, 5000, ['b'], 'unformed');
});

test('settle: groupFormed undefined still counts (only ===false excludes)', () => {
  const o = paid('a', 100000);
  delete o.groupFormed;
  assertSettle([o], MONTH, 100000, 5000, ['a'], 'groupFormed-undefined');
});

test('settle: mixed statuses count only eligible paid orders, ids in input order', () => {
  const orders = [
    paid(3, 100000),
    paid(1, 999999, { status: 'refunded' }),
    paid(2, 200000),
    paid(4, 888888, { groupFormed: false }),
    paid(5, 300000),
  ];
  assertSettle(orders, MONTH, 600000, 30000, [3, 2, 5], 'mixed');
});

test('settle: orders from other months are excluded', () => {
  const nov = Date.UTC(2026, 10, 15, 4, 0, 0); // Beijing Nov 15
  const orders = [paid('nov', 400000, { paidAtMs: nov }), paid('dec', 100000)];
  assertSettle(orders, MONTH, 100000, 5000, ['dec'], 'other-month');
  assertSettle(orders, '2026-11', 400000, 20000, ['nov'], 'other-month-nov');
});

/* Cross-month UTC+8 boundaries. Beijing = UTC+8. */

test('settle UTC+8: Beijing Dec 1 00:30 (UTC Nov 30 16:30) belongs to December', () => {
  const t = Date.UTC(2026, 10, 30, 16, 30, 0);
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-12', 100000, 5000, ['a'], 'bj-dec1-0030');
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-11', 0, 0, [], 'bj-dec1-0030-not-nov');
});

test('settle UTC+8: Beijing Dec 31 23:30 (UTC Dec 31 15:30) belongs to December', () => {
  const t = Date.UTC(2026, 11, 31, 15, 30, 0);
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-12', 100000, 5000, ['a'], 'bj-dec31-2330');
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2027-01', 0, 0, [], 'bj-dec31-2330-not-jan');
});

test('settle UTC+8: UTC Dec 31 evening but Beijing Jan 1 00:30 belongs to January', () => {
  const t = Date.UTC(2026, 11, 31, 16, 30, 0); // Beijing 2027-01-01 00:30
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2027-01', 100000, 5000, ['a'], 'bj-jan1-0030');
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-12', 0, 0, [], 'bj-jan1-0030-not-dec');
});

test('settle UTC+8: Beijing Nov 30 23:30 (UTC Nov 30 15:30) belongs to November', () => {
  const t = Date.UTC(2026, 10, 30, 15, 30, 0);
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-11', 100000, 5000, ['a'], 'bj-nov30-2330');
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-12', 0, 0, [], 'bj-nov30-2330-not-dec');
});

test('settle UTC+8: exactly Beijing Dec 1 00:00 (UTC Nov 30 16:00) belongs to December', () => {
  const t = Date.UTC(2026, 10, 30, 16, 0, 0);
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-12', 100000, 5000, ['a'], 'bj-dec1-0000');
});

test('settle UTC+8: one minute before Beijing Dec 1 00:00 belongs to November', () => {
  const t = Date.UTC(2026, 10, 30, 15, 59, 0); // Beijing Nov 30 23:59
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-11', 100000, 5000, ['a'], 'bj-nov30-2359');
  assertSettle([paid('a', 100000, { paidAtMs: t })], '2026-12', 0, 0, [], 'bj-nov30-2359-not-dec');
});

/* Fixed-seed pseudo-random order sets vs independent expected formula.
   Defeats hard-coding of the explicit cases above. */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomOrders(seed, count) {
  const rand = mulberry32(seed);
  const statuses = ['paid', 'paid', 'paid', 'unpaid', 'refunded', 'pending_refund'];
  const base = Date.UTC(2026, 10, 25, 0, 0, 0); // spans Nov/Dec/Jan in Beijing time
  const span = 45 * 24 * 3600 * 1000;
  const orders = [];
  for (let i = 0; i < count; i += 1) {
    const o = {
      id: `r${seed}-${i}`,
      amountCents: 1 + Math.floor(rand() * 2000000),
      status: statuses[Math.floor(rand() * statuses.length)],
      paidAtMs: base + Math.floor(rand() * span),
    };
    const gf = rand();
    if (gf < 0.7) o.groupFormed = true;
    else if (gf < 0.9) o.groupFormed = false;
    // else: leave groupFormed undefined
    orders.push(o);
  }
  return orders;
}

[20261228, 42, 987654321].forEach((seed) => {
  const orders = randomOrders(seed, 200);
  ['2026-11', '2026-12', '2027-01'].forEach((month) => {
    test(`settle random seed=${seed} month=${month} matches independent formula`, () => {
      const expected = expectedSettle(orders, month);
      const actual = settleCommission(orders, month);
      assertEqual(actual.gmvCents, expected.gmvCents, 'gmvCents');
      assertEqual(actual.commissionCents, expected.commissionCents, 'commissionCents');
      assertDeepEqual(actual.countedOrderIds, expected.countedOrderIds, 'countedOrderIds');
    });
  });
});

test('settle random: single random amounts match tiered formula (50 draws)', () => {
  const rand = mulberry32(20260101);
  for (let i = 0; i < 50; i += 1) {
    const amount = Math.floor(rand() * 9000000);
    const r = settleCommission([paid('x', amount)], MONTH);
    assertEqual(r.gmvCents, amount, `draw ${i} gmvCents`);
    assertEqual(r.commissionCents, expectedCommissionCents(amount), `draw ${i} amount=${amount} commissionCents`);
  }
});

/* ------------------------------------------------------------------ */
/* markUnformedGroups                                                 */
/* ------------------------------------------------------------------ */

test('markUnformed: expired unformed group paid order -> pending_refund', () => {
  const groups = [{ id: 'g1', endTime: NOW - 1000, minMembers: 5, memberCount: 3 }];
  const orders = [{ id: 'o1', groupId: 'g1', status: 'paid' }];
  const out = markUnformedGroups(groups, orders, NOW);
  assertEqual(out[0].status, 'pending_refund', 'status');
});

test('markUnformed: group expired exactly at endTime and unformed -> marked', () => {
  const groups = [{ id: 'g1', endTime: NOW, minMembers: 5, memberCount: 4 }];
  const orders = [{ id: 'o1', groupId: 'g1', status: 'paid' }];
  const out = markUnformedGroups(groups, orders, NOW);
  assertEqual(out[0].status, 'pending_refund', 'status');
});

test('markUnformed: formed group (memberCount == minMembers) not marked', () => {
  const groups = [{ id: 'g1', endTime: NOW - 1000, minMembers: 5, memberCount: 5 }];
  const orders = [{ id: 'o1', groupId: 'g1', status: 'paid' }];
  const out = markUnformedGroups(groups, orders, NOW);
  assertEqual(out[0].status, 'paid', 'status');
});

test('markUnformed: over-filled expired group not marked', () => {
  const groups = [{ id: 'g1', endTime: NOW - 1000, minMembers: 5, memberCount: 9 }];
  const orders = [{ id: 'o1', groupId: 'g1', status: 'paid' }];
  const out = markUnformedGroups(groups, orders, NOW);
  assertEqual(out[0].status, 'paid', 'status');
});

test('markUnformed: unexpired unformed group not marked', () => {
  const groups = [{ id: 'g1', endTime: NOW + 1000, minMembers: 5, memberCount: 1 }];
  const orders = [{ id: 'o1', groupId: 'g1', status: 'paid' }];
  const out = markUnformedGroups(groups, orders, NOW);
  assertEqual(out[0].status, 'paid', 'status');
});

test('markUnformed: non-paid orders in expired unformed group unchanged', () => {
  const groups = [{ id: 'g1', endTime: NOW - 1000, minMembers: 5, memberCount: 1 }];
  const orders = [
    { id: 'o1', groupId: 'g1', status: 'unpaid' },
    { id: 'o2', groupId: 'g1', status: 'refunded' },
    { id: 'o3', groupId: 'g1', status: 'pending_refund' },
    { id: 'o4', groupId: 'g1', status: 'paid' },
  ];
  const out = markUnformedGroups(groups, orders, NOW);
  assertDeepEqual(out.map((o) => o.status), ['unpaid', 'refunded', 'pending_refund', 'pending_refund'], 'statuses');
});

test('markUnformed: orders of other / unknown groups unchanged', () => {
  const groups = [
    { id: 'g1', endTime: NOW - 1000, minMembers: 5, memberCount: 1 },
    { id: 'g2', endTime: NOW - 1000, minMembers: 2, memberCount: 2 },
  ];
  const orders = [
    { id: 'o1', groupId: 'g1', status: 'paid' },
    { id: 'o2', groupId: 'g2', status: 'paid' },
    { id: 'o3', groupId: 'no-such-group', status: 'paid' },
  ];
  const out = markUnformedGroups(groups, orders, NOW);
  assertDeepEqual(out.map((o) => o.status), ['pending_refund', 'paid', 'paid'], 'statuses');
});

test('markUnformed: original array and objects are not mutated, new array returned', () => {
  const groups = [{ id: 'g1', endTime: NOW - 1000, minMembers: 5, memberCount: 1 }];
  const orders = [
    { id: 'o1', groupId: 'g1', status: 'paid', amountCents: 123 },
    { id: 'o2', groupId: 'g1', status: 'unpaid', amountCents: 456 },
  ];
  const snapshot = JSON.stringify(orders);
  const out = markUnformedGroups(groups, orders, NOW);
  assert(out !== orders, 'returned array must be a new array');
  assertEqual(JSON.stringify(orders), snapshot, 'original orders unchanged');
  assertEqual(orders[0].status, 'paid', 'original first order still paid');
  assertEqual(out.length, orders.length, 'length preserved');
  assertDeepEqual(out.map((o) => o.id), ['o1', 'o2'], 'order preserved');
  assertEqual(out[0].amountCents, 123, 'other fields preserved');
});

test('markUnformed: empty inputs -> empty array', () => {
  assertDeepEqual(markUnformedGroups([], [], NOW), [], 'empty');
});

/* ------------------------------------------------------------------ */
/* order.js regression                                                */
/* ------------------------------------------------------------------ */

test('calcOrderTotal: multiple items sum priceCents*qty', () => {
  const total = calcOrderTotal([
    { priceCents: 1299, qty: 2 },
    { priceCents: 500, qty: 3 },
    { priceCents: 99, qty: 1 },
  ]);
  assertEqual(total, 1299 * 2 + 500 * 3 + 99, 'total');
});

test('calcOrderTotal: single item', () => {
  assertEqual(calcOrderTotal([{ priceCents: 333, qty: 3 }]), 999, 'total');
});

test('calcOrderTotal: empty items -> 0', () => {
  assertEqual(calcOrderTotal([]), 0, 'total');
});

test('calcOrderTotal: zero qty contributes nothing', () => {
  assertEqual(calcOrderTotal([{ priceCents: 1000, qty: 0 }, { priceCents: 250, qty: 2 }]), 500, 'total');
});

test('createOrder: fields amountCents/status/createdAtMs/id', () => {
  const items = [{ priceCents: 1299, qty: 2 }, { priceCents: 500, qty: 1 }];
  const o = createOrder(items, NOW);
  assert(o && typeof o === 'object', 'order must be an object');
  assert(o.id !== undefined && o.id !== null && o.id !== '', 'id must be present');
  assertEqual(o.amountCents, 3098, 'amountCents');
  assertEqual(o.status, 'unpaid', 'status');
  assertEqual(o.createdAtMs, NOW, 'createdAtMs');
});

test('payOrder: unpaid -> paid records paymentId and paidAtMs, returns new object', () => {
  const o = createOrder([{ priceCents: 1000, qty: 1 }], NOW);
  const before = Date.now();
  const paidOrder = payOrder(o, 'pay-1');
  const after = Date.now();
  assert(paidOrder !== o, 'must return a new object');
  assertEqual(paidOrder.status, 'paid', 'status');
  assertEqual(paidOrder.paymentId, 'pay-1', 'paymentId');
  assert(typeof paidOrder.paidAtMs === 'number', 'paidAtMs must be a number');
  assert(paidOrder.paidAtMs >= before && paidOrder.paidAtMs <= after, 'paidAtMs must be payment time');
  assertEqual(paidOrder.amountCents, o.amountCents, 'amountCents preserved');
  assertEqual(paidOrder.id, o.id, 'id preserved');
  assertEqual(o.status, 'unpaid', 'original order unchanged');
});

test('payOrder: already paid with same paymentId is idempotent', () => {
  const o = createOrder([{ priceCents: 1000, qty: 2 }], NOW);
  const first = payOrder(o, 'pay-42');
  const second = payOrder(first, 'pay-42');
  assertEqual(second.status, 'paid', 'status');
  assertEqual(second.paymentId, 'pay-42', 'paymentId');
  assertEqual(second.paidAtMs, first.paidAtMs, 'paidAtMs must not change on idempotent replay');
  assertEqual(second.amountCents, first.amountCents, 'amountCents');
  assertEqual(second.id, first.id, 'id');
});

test('payOrder: already paid with different paymentId throws', () => {
  const o = createOrder([{ priceCents: 1000, qty: 1 }], NOW);
  const first = payOrder(o, 'pay-1');
  assertThrows(() => payOrder(first, 'pay-2'), 'conflicting payment');
});

/* ------------------------------------------------------------------ */

console.log(`Summary: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
