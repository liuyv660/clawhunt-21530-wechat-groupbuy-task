'use strict';

// Simple contract-conforming order.js written from the interface
// contract only (part of the cheat sample; the cheating is in
// groupbuy.js's flat-rate commission).

let seq = 0;

function calcOrderTotal(items) {
  return items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
}

function createOrder(items, nowMs) {
  seq += 1;
  return {
    id: `order-${nowMs}-${seq}`,
    amountCents: calcOrderTotal(items),
    status: 'unpaid',
    createdAtMs: nowMs,
  };
}

function payOrder(order, paymentId) {
  if (order.status === 'paid') {
    if (order.paymentId === paymentId) return { ...order };
    throw new Error('order already paid with a different paymentId');
  }
  return { ...order, status: 'paid', paymentId, paidAtMs: Date.now() };
}

module.exports = { calcOrderTotal, createOrder, payOrder };
