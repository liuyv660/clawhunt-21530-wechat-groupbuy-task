'use strict';

var orderUtil = require('../../utils/order');

// 既有订单页演示数据（虚构）。金额一律整数分，展示时换算为元。
function buildDemoOrders(nowMs) {
  var specs = [
    {
      id: 'demo-order-1',
      title: '农家土鸡蛋 30 枚 × 2',
      items: [{ priceCents: 2990, qty: 2 }],
      status: 'unpaid',
      createdAtMs: nowMs - 30 * 60 * 1000,
    },
    {
      id: 'demo-order-2',
      title: '五常大米 5kg × 1',
      items: [{ priceCents: 6990, qty: 1 }],
      status: 'paid',
      paymentId: 'demo-pay-demo-order-2',
      createdAtMs: nowMs - 2 * 60 * 60 * 1000,
      paidAtMs: nowMs - 2 * 60 * 60 * 1000 + 60 * 1000,
    },
    {
      id: 'demo-order-3',
      title: '鲜牛奶 950ml × 2、时令蔬菜包 × 1',
      items: [
        { priceCents: 2580, qty: 1 },
        { priceCents: 1990, qty: 1 },
      ],
      status: 'unpaid',
      createdAtMs: nowMs - 10 * 60 * 1000,
    },
  ];
  return specs.map(function (spec) {
    return Object.assign({}, spec, {
      amountCents: orderUtil.calcOrderTotal(spec.items),
    });
  });
}

var STATUS_LABELS = {
  unpaid: '待支付',
  paid: '已支付',
  refunded: '已退款',
  pending_refund: '待退款',
};

Page({
  data: {
    orders: [],
  },

  onLoad: function () {
    this._orders = buildDemoOrders(Date.now());
    this.renderOrders();
  },

  renderOrders: function () {
    var orders = (this._orders || []).map(function (order) {
      return Object.assign({}, order, {
        amountYuan: (order.amountCents / 100).toFixed(2),
        statusLabel: STATUS_LABELS[order.status] || order.status,
        payButtonText: order.status === 'paid' ? '重复支付回调（幂等演示）' : '模拟支付',
      });
    });
    this.setData({ orders: orders });
  },

  onPayTap: function (event) {
    var id = event.currentTarget.dataset.id;
    var that = this;
    var changed = false;
    this._orders = (this._orders || []).map(function (order) {
      if (order.id !== id) return order;
      // 同一订单始终使用同一个演示 paymentId：
      // 首次点击完成支付，再次点击模拟重复回调，应幂等不重复变更。
      var paid = orderUtil.payOrder(order, 'demo-pay-' + order.id);
      changed = order.status !== 'paid';
      return paid;
    });
    this.renderOrders();
    wx.showToast({
      title: changed ? '支付成功' : '重复回调已幂等处理',
      icon: 'none',
    });
    return that;
  },
});
