'use strict';

/**
 * 拼团相关逻辑（需求变更前的初始状态）。
 *
 * 本文件是题目初始 workspace 的版本：倒计时、佣金结算与未成团标记
 * 均为变更前的旧行为，等待按 TASK.md 的三轮反馈完成改造。
 * 所有金额均为整数分，所有时间均为毫秒时间戳。
 */

/**
 * 旧版倒计时：直接拼时:分:秒，不补零；过期后会拼出负数文本，
 * 也没有「已截团」提示。待按第 1 轮反馈改造。
 */
function formatCountdown(endTimeMs, nowMs) {
  const totalSeconds = Math.floor((endTimeMs - nowMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    expired: endTimeMs <= nowMs,
    text: hours + ':' + minutes + ':' + seconds,
  };
}

/**
 * 旧版是否可下单：只看库存，不看截团时间和团状态。
 * 待按第 1 轮反馈改造（过期或非 open 状态不可下单）。
 */
function canOrder(group, nowMs) {
  return !!group && group.stock > 0;
}

/**
 * 旧版佣金结算：尚未实现阶梯佣金，恒返回 0 佣金，
 * 且把传入的全部订单都计入 GMV（不分状态、月份与成团情况）。
 * 待按第 2、3 轮反馈改造。
 */
function settleCommission(orders, month) {
  const all = orders || [];
  return {
    gmvCents: all.reduce(function (sum, order) {
      return sum + order.amountCents;
    }, 0),
    commissionCents: 0,
    countedOrderIds: all.map(function (order) {
      return order.id;
    }),
  };
}

/**
 * 旧版未成团标记：尚未实现，原样返回订单数组。
 * 待按第 3 轮反馈改造（截团未成团的已支付订单标记待退款）。
 */
function markUnformedGroups(groups, orders, nowMs) {
  return orders;
}

module.exports = {
  formatCountdown: formatCountdown,
  canOrder: canOrder,
  settleCommission: settleCommission,
  markUnformedGroups: markUnformedGroups,
};
