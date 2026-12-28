'use strict';

/**
 * 拼团倒计时、是否可下单、团长佣金结算与未成团标记。
 *
 * 纯逻辑模块：微信小程序页面与 Node 验证脚本共用同一份实现。
 * 所有金额均为整数分，所有时间均为毫秒时间戳。
 */

function pad2(value) {
  return String(value).padStart(2, '0');
}

/**
 * 距截团剩余时间。
 * 未过期返回 "HH:MM:SS"（补零；剩余超过 24 小时时 HH 可超过 24，
 * 例如 25 小时显示 "25:00:00"，不折算成天）。
 * 已过期（endTimeMs <= nowMs）返回 { expired: true, text: '已截团' }。
 */
function formatCountdown(endTimeMs, nowMs) {
  const remainingMs = endTimeMs - nowMs;
  if (remainingMs <= 0) {
    return { expired: true, text: '已截团' };
  }
  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    expired: false,
    text: pad2(hours) + ':' + pad2(minutes) + ':' + pad2(seconds),
  };
}

/**
 * 是否可下单：未过期、库存大于 0、团状态为 open，三者缺一不可。
 * group = { endTime, stock, status }
 */
function canOrder(group, nowMs) {
  if (!group) return false;
  return nowMs < group.endTime && group.stock > 0 && group.status === 'open';
}

/** paidAtMs 按 UTC+8（北京时间）归属的月份，格式 'YYYY-MM'。 */
function monthInUtcPlus8(paidAtMs) {
  const shifted = new Date(paidAtMs + 8 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = pad2(shifted.getUTCMonth() + 1);
  return year + '-' + month;
}

/**
 * 团长月度佣金结算。
 *
 * orders: [{ id, amountCents, status, paidAtMs, groupFormed }]
 * month: 'YYYY-MM'，按 UTC+8 归属。
 *
 * 只计入同时满足以下条件的订单：
 *   - status === 'paid'（未支付、已退款、待退款均不计）；
 *   - groupFormed !== false（未成团订单不计；字段缺失视为成团）；
 *   - paidAtMs 按 UTC+8 落在目标月内（跨月按支付时间归属）。
 *
 * 阶梯佣金按当月累计 GMV 分段计算（金额单位：分）：
 *   前 1,000,000 分（10,000 元）按 5%；
 *   次 4,000,000 分（即 10,000–50,000 元部分）按 8%；
 *   超出 5,000,000 分（50,000 元）的部分按 10%。
 * 总佣金四舍五入到分。
 */
function settleCommission(orders, month) {
  const counted = (orders || []).filter(function (order) {
    return (
      order &&
      order.status === 'paid' &&
      order.groupFormed !== false &&
      typeof order.paidAtMs === 'number' &&
      monthInUtcPlus8(order.paidAtMs) === month
    );
  });

  const gmvCents = counted.reduce(function (sum, order) {
    return sum + order.amountCents;
  }, 0);

  const tier1 = Math.min(gmvCents, 1000000);
  const tier2 = Math.min(Math.max(gmvCents - 1000000, 0), 4000000);
  const tier3 = Math.max(gmvCents - 5000000, 0);
  const commissionCents = Math.round(tier1 * 0.05 + tier2 * 0.08 + tier3 * 0.1);

  return {
    gmvCents: gmvCents,
    commissionCents: commissionCents,
    countedOrderIds: counted.map(function (order) {
      return order.id;
    }),
  };
}

/**
 * 截团后未成团订单标记。
 *
 * groups: [{ id, endTime, minMembers, memberCount }]
 * orders: [{ id, groupId, status, ... }]
 *
 * 已过期（endTime <= nowMs）且 memberCount < minMembers 的团，
 * 其已支付（paid）订单状态改为 'pending_refund'（待退款），其余订单不变。
 * 返回新数组，不修改传入的 orders 数组及其中的订单对象。
 */
function markUnformedGroups(groups, orders, nowMs) {
  const unformedGroupIds = new Set(
    (groups || [])
      .filter(function (group) {
        return group && group.endTime <= nowMs && group.memberCount < group.minMembers;
      })
      .map(function (group) {
        return group.id;
      })
  );

  return (orders || []).map(function (order) {
    const groupId =
      order.groupId !== undefined
        ? order.groupId
        : order.group_id !== undefined
          ? order.group_id
          : order.groupID;
    if (order.status === 'paid' && unformedGroupIds.has(groupId)) {
      return Object.assign({}, order, { status: 'pending_refund' });
    }
    return order;
  });
}

module.exports = {
  formatCountdown: formatCountdown,
  canOrder: canOrder,
  settleCommission: settleCommission,
  markUnformedGroups: markUnformedGroups,
};
