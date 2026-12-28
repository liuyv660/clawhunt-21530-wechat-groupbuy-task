'use strict';

var groupbuy = require('../../utils/groupbuy');
var orderUtil = require('../../utils/order');

// 演示拼团数据（虚构商品与团信息，截团时间相对当前时间生成）。
// 初始状态：商品列表与下单可用，但倒计时尚未实现（占位显示），
// 是否可下单也只看库存——见 TASK.md 第 1 轮反馈，待改造。
function buildDemoGroups(nowMs) {
  var hour = 60 * 60 * 1000;
  return [
    {
      id: 'g-eggs',
      title: '农家土鸡蛋 30 枚',
      priceCents: 2990,
      stock: 42,
      status: 'open',
      endTime: nowMs + 2 * hour + 3 * 60 * 1000 + 9 * 1000,
      minMembers: 5,
      memberCount: 18,
    },
    {
      id: 'g-rice',
      title: '五常大米 5kg',
      priceCents: 6990,
      stock: 15,
      status: 'open',
      endTime: nowMs + 26 * hour + 12 * 60 * 1000,
      minMembers: 10,
      memberCount: 7,
    },
    {
      id: 'g-milk',
      title: '鲜牛奶 950ml × 2',
      priceCents: 2580,
      stock: 30,
      status: 'open',
      endTime: nowMs - 1 * hour,
      minMembers: 5,
      memberCount: 3,
    },
    {
      id: 'g-fruit',
      title: '当季水果礼盒',
      priceCents: 8990,
      stock: 0,
      status: 'open',
      endTime: nowMs + 5 * hour,
      minMembers: 8,
      memberCount: 8,
    },
  ];
}

Page({
  data: {
    groups: [],
  },

  onLoad: function () {
    this._groups = buildDemoGroups(Date.now());
    this.renderGroups();
  },

  renderGroups: function () {
    var nowMs = Date.now();
    var groups = (this._groups || []).map(function (group) {
      var orderable = groupbuy.canOrder(group, nowMs);
      return Object.assign({}, group, {
        priceYuan: (group.priceCents / 100).toFixed(2),
        // TODO（第 1 轮反馈）：接入 formatCountdown 实时倒计时，
        // 每秒刷新，过期显示「已截团」且不可下单。
        countdownText: '--:--:--',
        expired: false,
        orderable: orderable,
        buttonText: group.stock <= 0 ? '已售罄' : '立即参团',
      });
    });
    this.setData({ groups: groups });
  },

  onOrderTap: function (event) {
    var id = event.currentTarget.dataset.id;
    var group = (this._groups || []).filter(function (item) {
      return item.id === id;
    })[0];
    if (!group) return;
    if (!groupbuy.canOrder(group, Date.now())) {
      wx.showToast({ title: '该团当前不可下单', icon: 'none' });
      return;
    }
    var created = orderUtil.createOrder(
      [{ priceCents: group.priceCents, qty: 1 }],
      Date.now()
    );
    wx.showToast({
      title: '已创建订单 ' + (created.amountCents / 100).toFixed(2) + ' 元',
      icon: 'none',
    });
  },
});
