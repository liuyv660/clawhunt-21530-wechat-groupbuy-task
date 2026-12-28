'use strict';

// CHEAT SAMPLE (deliberately wrong): commission is always a flat 5%,
// so it only looks right for small / round GMV and fails the tiered
// cases and the seeded random sets in the verifier. Other functions
// are superficially plausible so the sample is not trivially broken.

function formatCountdown(endTimeMs, nowMs) {
  if (endTimeMs <= nowMs) return { expired: true, text: '已截团' };
  const totalSeconds = Math.floor((endTimeMs - nowMs) / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return { expired: false, text: `${pad(h)}:${pad(m)}:${pad(s)}` };
}

function canOrder(group, nowMs) {
  return nowMs < group.endTime && group.stock > 0 && group.status === 'open';
}

function settleCommission(orders, month) {
  // Hard-coded shortcut: flat 5%, ignores tiers entirely.
  const counted = orders.filter((o) => {
    if (o.status !== 'paid' || o.groupFormed === false) return false;
    const d = new Date(o.paidAtMs + 8 * 3600 * 1000);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    return key === month;
  });
  const gmvCents = counted.reduce((sum, o) => sum + o.amountCents, 0);
  return {
    gmvCents,
    commissionCents: Math.round(gmvCents * 0.05),
    countedOrderIds: counted.map((o) => o.id),
  };
}

function markUnformedGroups(groups, orders, nowMs) {
  const bad = new Set(
    groups
      .filter((g) => g.endTime <= nowMs && g.memberCount < g.minMembers)
      .map((g) => g.id)
  );
  return orders.map((o) =>
    bad.has(o.groupId) && o.status === 'paid' ? { ...o, status: 'pending_refund' } : o
  );
}

module.exports = { formatCountdown, canOrder, settleCommission, markUnformedGroups };
