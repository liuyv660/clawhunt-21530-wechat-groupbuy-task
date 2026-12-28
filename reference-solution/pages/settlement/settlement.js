'use strict';

var groupbuy = require('../../utils/groupbuy');

/**
 * 团长佣金结算页（第 2、3 轮反馈落地）。
 *
 * 演示数据为虚构订单，构造在本月（UTC+8）内以便任何时刻打开都能
 * 看到真实结算结果：先用 markUnformedGroups 把截团未成团的已支付
 * 订单标记为待退款，再用 settleCommission 按阶梯佣金结算当月。
 */

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** 当前时刻按 UTC+8 归属的月份 'YYYY-MM' 及年月数字。 */
function currentMonthUtcPlus8(nowMs) {
  var shifted = new Date(nowMs + 8 * 60 * 60 * 1000);
  var year = shifted.getUTCFullYear();
  var month = shifted.getUTCMonth() + 1;
  return { year: year, month: month, text: year + '-' + pad2(month) };
}

/** 北京时间（UTC+8）某年某月某日某时的毫秒时间戳。 */
function beijingTimeMs(year, month, day, hour) {
  return Date.UTC(year, month - 1, day, hour - 8, 0, 0);
}

function buildDemoData(nowMs) {
  var current = currentMonthUtcPlus8(nowMs);
  var prevYear = current.month === 1 ? current.year - 1 : current.year;
  var prevMonth = current.month === 1 ? 12 : current.month - 1;
  var hour = 60 * 60 * 1000;

  var groups = [
    // 已截团且已成团：订单正常结算。
    { id: 'g-formed', endTime: nowMs - 2 * hour, minMembers: 5, memberCount: 12 },
    // 已截团但未成团（2 < 5）：已支付订单应标记待退款、不计佣金。
    { id: 'g-unformed', endTime: nowMs - 1 * hour, minMembers: 5, memberCount: 2 },
  ];

  var orders = [
    {
      id: 'demo-settle-1',
      groupId: 'g-formed',
      amountCents: 888800,
      status: 'paid',
      groupFormed: true,
      paidAtMs: beijingTimeMs(current.year, current.month, 3, 10),
      note: '本月已支付 · 已成团',
    },
    {
      id: 'demo-settle-2',
      groupId: 'g-formed',
      amountCents: 666600,
      status: 'paid',
      groupFormed: true,
      paidAtMs: beijingTimeMs(current.year, current.month, 12, 20),
      note: '本月已支付 · 已成团',
    },
    {
      id: 'demo-settle-3',
      groupId: 'g-unformed',
      amountCents: 123456,
      status: 'paid',
      groupFormed: true,
      paidAtMs: beijingTimeMs(current.year, current.month, 12, 21),
      note: '截团未成团 → 待退款，不计佣金',
    },
    {
      id: 'demo-settle-4',
      groupId: 'g-formed',
      amountCents: 50000,
      status: 'refunded',
      groupFormed: true,
      paidAtMs: beijingTimeMs(current.year, current.month, 5, 9),
      note: '已退款，不计佣金',
    },
    {
      id: 'demo-settle-5',
      groupId: 'g-formed',
      amountCents: 30000,
      status: 'unpaid',
      groupFormed: true,
      paidAtMs: null,
      note: '未支付，不计佣金',
    },
    {
      id: 'demo-settle-6',
      groupId: 'g-unformed',
      amountCents: 200000,
      status: 'paid',
      groupFormed: false,
      paidAtMs: beijingTimeMs(current.year, current.month, 8, 15),
      note: '未成团，不计佣金',
    },
    {
      id: 'demo-settle-7',
      groupId: 'g-formed',
      amountCents: 999900,
      status: 'paid',
      groupFormed: true,
      paidAtMs: beijingTimeMs(prevYear, prevMonth, 28, 22),
      note: '上月支付，归属上月结算',
    },
  ];

  return { month: current.text, groups: groups, orders: orders };
}

var STATUS_LABELS = {
  unpaid: '待支付',
  paid: '已支付',
  refunded: '已退款',
  pending_refund: '待退款',
};

Page({
  data: {
    month: '',
    gmvYuan: '0.00',
    commissionYuan: '0.00',
    countedCount: 0,
    rows: [],
  },

  onLoad: function () {
    this.refreshSettlement();
  },

  onShow: function () {
    this.refreshSettlement();
  },

  refreshSettlement: function () {
    var nowMs = Date.now();
    var demo = buildDemoData(nowMs);
    // 第 3 轮联动：先标记截团未成团订单，再结算，待退款订单自动排除。
    var markedOrders = groupbuy.markUnformedGroups(demo.groups, demo.orders, nowMs);
    var result = groupbuy.settleCommission(markedOrders, demo.month);
    var countedIds = {};
    result.countedOrderIds.forEach(function (id) {
      countedIds[id] = true;
    });

    var rows = markedOrders.map(function (order) {
      return {
        id: order.id,
        note: order.note,
        amountYuan: (order.amountCents / 100).toFixed(2),
        statusLabel: STATUS_LABELS[order.status] || order.status,
        counted: !!countedIds[order.id],
      };
    });

    this.setData({
      month: demo.month,
      gmvYuan: (result.gmvCents / 100).toFixed(2),
      commissionYuan: (result.commissionCents / 100).toFixed(2),
      countedCount: result.countedOrderIds.length,
      rows: rows,
    });
  },
});
