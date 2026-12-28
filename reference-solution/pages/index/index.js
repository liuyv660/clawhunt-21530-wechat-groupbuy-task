'use strict';

var groupbuy = require('../../utils/groupbuy');
var orderUtil = require('../../utils/order');

// 演示拼团数据（虚构商品与团信息，截团时间相对当前时间生成，
// 保证任何时刻打开都能看到进行中、跨天与已截团三种状态）。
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
    this.refreshCountdowns();
    this.startTimer();
  },

  onShow: function () {
    if (this._groups) {
      this.refreshCountdowns();
      this.startTimer();
    }
  },

  onHide: function () {
    this.stopTimer();
  },

  onUnload: function () {
    this.stopTimer();
  },

  startTimer: function () {
    if (this._timer) return;
    var that = this;
    this._timer = setInterval(function () {
      that.refreshCountdowns();
    }, 1000);
  },

  stopTimer: function () {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  refreshCountdowns: function () {
    var nowMs = Date.now();
    var groups = (this._groups || []).map(function (group) {
      var countdown = groupbuy.formatCountdown(group.endTime, nowMs);
      var orderable = groupbuy.canOrder(group, nowMs);
      return Object.assign({}, group, {
        priceYuan: (group.priceCents / 100).toFixed(2),
        countdownText: countdown.text,
        expired: countdown.expired,
        orderable: orderable,
        buttonText: countdown.expired
          ? '已截团'
          : group.stock <= 0
            ? '已售罄'
            : group.status !== 'open'
              ? '未开团'
              : '立即参团',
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
