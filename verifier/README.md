# 独立验证器（订单 21530）

## 用法

```bash
node verifier/verify.js <targetDir>
```

`<targetDir>` 为待验实现根目录，验证器通过 `require` 黑盒加载
`<targetDir>/utils/groupbuy.js` 与 `<targetDir>/utils/order.js`。
每项输出 `PASS`/`FAIL` 与名称，末尾汇总 `passed`/`failed`；
全部通过退出码为 0，否则为 1。判定只看行为，不读取源码文本。

## 覆盖范围

- `formatCountdown`：补零（剩 5 秒、1 小时 2 分 3 秒、9:08:07）、
  恰 24 小时、>24 小时（49 小时、49:01:02、100 小时）、
  恰好过期、过期后、过期很久（`expired=true`、`text="已截团"`）。
- `canOrder`：正常 / 过期（含恰到截止）/ 无库存 / 非 `open` 状态
  （`closed`、`pending`）/ 全部不满足的组合。
- `settleCommission`：
  - 0 单；GMV 恰 1,000,000 分、恰 5,000,000 分、超出（6,000,000 分）
    的分段佣金（5% / 8% / 10%）；
  - 非常规金额 333 分、999,999 分、1,000,001 分、1,234,567 分、
    5,000,001 分、7,777,777 分的公式与四舍五入结果；
  - 分段按累计 GMV 而非逐单计（2×600,000 分、10×600,000 分）；
  - 全退款、未支付、`pending_refund`、`groupFormed=false` 不计入，
    `groupFormed` 未定义仍计入；混合状态下 `countedOrderIds` 内容与顺序；
  - 跨月 UTC+8 边界：北京时间月初 00:30 / 恰 00:00、月末 23:30 / 23:59、
    UTC 仍在上月末但北京时间已入下月的订单归属；
  - 固定种子伪随机订单集（3 个种子 × 200 单 × 3 个月份）与
    50 次随机单笔金额，用验证器内独立实现的期望公式断言，防硬编码。
- `markUnformedGroups`：过期未成团标记 `pending_refund`（含恰到截止）、
  成团（等于/超过最低人数）不标记、未过期不标记、非 `paid` 订单不改、
  其他团/未知团订单不改、返回新数组且原数组与原对象不被修改、空输入。
- `order.js` 回归：`calcOrderTotal` 多商品/单商品/空/零数量；
  `createOrder` 的 `id`、`amountCents`、`status='unpaid'`、`createdAtMs`；
  `payOrder` 正常支付（新对象、记录 `paymentId` 与 `paidAtMs`、原单不变）、
  同 `paymentId` 幂等（`paidAtMs` 不变）、不同 `paymentId` 抛错。

## 独立性说明

本验证器由未参与出题的独立 verifier 角色编写，仅依据任务给定的
接口契约（函数签名、字段与语义），未读取参考解或任何实现文件。
期望值（含佣金分段公式与 UTC+8 归月逻辑）在验证器内独立重写，
并以硬编码锚点值与固定种子伪随机集双重断言，避免与实现同源出错
或被硬编码返回值蒙混。

作弊样本位于 `../evidence/cheat-sample/`：其佣金恒按 5% 计算
（只对低段金额“正确”），跑本验证器应失败，可用于确认验证器
确实能拦截硬编码/简化实现。
