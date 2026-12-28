# 参考实现说明

本目录是与 `workspace/` 同结构的小程序，在初始版基础上完成三轮反馈。
改动点如下（`utils/order.js` 与订单页未做任何行为改动，保证不回归）。

## 第 1 轮：拼团倒计时

- `utils/groupbuy.js` 的 `formatCountdown`：未过期输出补零 `HH:MM:SS`
  （剩余超过 24 小时小时数可超过 24），过期（含恰好截团）输出
  `{ expired: true, text: '已截团' }`，不再出现旧版不补零与负数文本。
- `canOrder` 改为三条件齐全才可下单：未过期、库存大于 0、状态 `open`；
  旧版只看库存的问题修复。
- `pages/index` 接入真实倒计时：`onLoad` 首次渲染并以 `setInterval`
  每秒刷新，`onHide`/`onUnload` 清理定时器；已截团、售罄、未开团的
  按钮文案与禁用状态随状态变化。

## 第 2 轮：团长佣金结算

- `settleCommission(orders, month)` 实现阶梯佣金：只计已支付、
  已成团、且支付时间按 UTC+8 落在目标月的订单；GMV 前 1,000,000 分
  按 5%、次 4,000,000 分按 8%、超出部分按 10%，总额四舍五入到分；
  返回 GMV、佣金与计入订单 id 列表。旧版恒 0 佣金且计入全部订单的
  行为被替换。
- `pages/settlement` 由空壳改为真实结算页：构造虚构演示订单
  （含已退款、未支付、未成团、跨月等情形，支付时间落在当月），
  调用 `settleCommission` 并展示当月 GMV、佣金、计入单数与逐单明细。

## 第 3 轮：联动与幂等

- `markUnformedGroups(groups, orders, nowMs)`：已过期且参团人数少于
  成团人数的团，其已支付订单标记为 `pending_refund`；返回新数组，
  不修改原订单数组与对象。结算页先标记再结算，待退款订单自动排除。
- 支付幂等沿用既有 `utils/order.js` 的 `payOrder`：同 `paymentId`
  重复回调返回等价对象不重复变更，不同 `paymentId` 抛错；
  订单页保留「重复支付回调（幂等演示）」按钮可手工验证。

## 验证

在仓库根目录执行 `node verifier/verify.js reference-solution`
应全部通过；`bash scripts/reproduce.sh` 可一键对比初始版与参考实现。
