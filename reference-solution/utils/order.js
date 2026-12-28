'use strict';

/**
 * 既有订单逻辑（需求变更前已上线，必须保持行为不回归）。
 *
 * 纯逻辑模块：微信小程序页面与 Node 验证脚本共用同一份实现。
 * 所有金额均为整数分，所有时间均为毫秒时间戳。
 */

/**
 * 订单总额（分）。items = [{ priceCents, qty }]
 */
function calcOrderTotal(items) {
  return (items || []).reduce(function (sum, item) {
    return sum + item.priceCents * item.qty;
  }, 0);
}

/**
 * 创建订单：状态 unpaid，id 含创建时间与随机后缀，避免同一毫秒内冲突。
 */
function createOrder(items, nowMs) {
  const createdAtMs = typeof nowMs === 'number' ? nowMs : Date.now();
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return {
    id: 'ord_' + createdAtMs + '_' + randomSuffix,
    amountCents: calcOrderTotal(items),
    status: 'unpaid',
    createdAtMs: createdAtMs,
  };
}

/**
 * 模拟支付回调处理（返回新订单对象，不修改传入对象）。
 *
 * - unpaid 订单：变为 paid，记录 paymentId 与 paidAtMs；
 * - 已 paid 且 paymentId 相同：幂等，返回等价对象，不重复变更
 *   （重复回调不会重复计入结算）；
 * - 已 paid 但 paymentId 不同：抛错，提示重复支付冲突；
 * - 其他状态（refunded / pending_refund）：抛错，不可再支付。
 */
function payOrder(order, paymentId) {
  if (!order) {
    throw new Error('payOrder: order is required');
  }
  if (order.status === 'paid') {
    if (order.paymentId === paymentId) {
      return Object.assign({}, order);
    }
    throw new Error('payOrder: order already paid with a different paymentId');
  }
  if (order.status !== 'unpaid') {
    throw new Error('payOrder: cannot pay order in status ' + order.status);
  }
  return Object.assign({}, order, {
    status: 'paid',
    paymentId: paymentId,
    paidAtMs: Date.now(),
  });
}

module.exports = {
  calcOrderTotal: calcOrderTotal,
  createOrder: createOrder,
  payOrder: payOrder,
};
