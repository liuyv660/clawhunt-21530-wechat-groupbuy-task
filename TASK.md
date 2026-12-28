# 任务说明：「邻里团」社区团购小程序需求变更

## 背景

「邻里团」是一个社区团购微信小程序，已上线的基础流程为：
商品（拼团）列表 → 下单 → 模拟支付 → 订单列表。

初始代码在 `workspace/` 目录下，结构如下：

```
workspace/
├── app.js / app.json / app.wxss
├── project.config.json        # appid 为游客模式占位 touristappid
├── pages/
│   ├── index/                 # 拼团列表（倒计时为占位，待实现）
│   ├── orders/                # 订单列表（既有功能，含模拟支付）
│   └── settlement/            # 团长结算页（空壳，待实现）
└── utils/
    ├── groupbuy.js            # 拼团逻辑（变更前旧行为，待改造）
    └── order.js               # 订单逻辑（既有功能，必须保持不回归）
```

`utils/` 下的逻辑模块使用 CommonJS 导出，微信小程序页面与 Node
均可直接 `require` 同一份代码。你的任务是在**不回归既有下单与支付
功能**的前提下，按下面三轮产品反馈完成需求变更。反馈是逐步追加的，
请把三轮要求都落实到最终实现中。

## 三轮反馈轨迹

### 第 1 轮：拼团倒计时

团长反馈：用户不知道拼团什么时候截团，经常截团后还来下单。

- 拼团列表每个团要显示距截团的剩余时间，格式 `HH:MM:SS`，不足两位补零；
  剩余超过 24 小时时小时数可以直接超过 24（例如 25 小时显示 `25:00:00`），
  不要折算成天。
- 已截团的团显示「已截团」，且不可下单。
- 是否可下单要同时看三件事：未过期、库存大于 0、团状态为 `open`，
  缺一不可（旧版只看库存，截团或未开团也能下单，是个 bug）。
- 首页倒计时要每秒刷新，页面卸载时清理定时器，避免泄漏。

### 第 2 轮：团长佣金结算页

团长反馈：每月要手工算佣金，希望小程序里有结算页。

- 新增团长佣金结算：按当月已支付订单金额计算阶梯佣金——
  月 GMV 前 10,000 元部分按 5%，10,000–50,000 元部分按 8%，
  超出 50,000 元的部分按 10%（阶梯按累计 GMV 分段，不是整单套一个费率）。
- 金额一律以**整数分**计算，佣金总额四舍五入到分。
- 未支付订单不计、已退款订单不计。
- 跨月订单按**支付时间**归属月份，月份按北京时间（UTC+8）划分：
  例如北京时间 2 月 1 日 00:30 支付的订单归属 2 月，而不是 1 月。
- 结算页要真实接线演示数据：调用结算逻辑并展示当月 GMV、佣金与
  计入订单明细（演示数据可以虚构，但计算必须走真实逻辑函数）。

### 第 3 轮：倒计时与结算联动 + 支付幂等

运营反馈：截团后没凑够人数的团，钱还留在结算里，团长佣金算多了。

- 截团后未成团（参团人数 < 成团人数）的团，其已支付订单自动标记为
  待退款（`pending_refund`），不计入佣金；已成团订单正常结算。
- 标记动作不得修改传入的原订单数组（调用方可能还持有原数据）。
- 支付回调可能重复到达：同一订单重复支付回调不得重复计入结算；
  既有 `payOrder` 的幂等行为必须保持（见接口契约）。

## 接口契约

实现必须保持以下函数签名与行为。验证脚本只依赖本契约判定对错，
不检查你的代码写法；任何满足契约的实现都可以。

### `utils/groupbuy.js`

```js
formatCountdown(endTimeMs, nowMs) -> { expired: boolean, text: string }
```

- `endTimeMs`、`nowMs` 为毫秒时间戳。
- 未过期（`endTimeMs > nowMs`）：`expired` 为 `false`，`text` 为距截团
  剩余时间的 `HH:MM:SS`（时、分、秒均补零到两位；剩余超过 24 小时时
  `HH` 可超过 24）。
- 已过期（`endTimeMs <= nowMs`，含恰好相等）：`expired` 为 `true`，
  `text` 为 `已截团`。

```js
canOrder(group, nowMs) -> boolean
// group = { endTime, stock, status }
```

- 当且仅当 `nowMs < group.endTime`（未过期）、`group.stock > 0`、
  `group.status === 'open'` 三个条件同时成立时返回 `true`，否则 `false`。

```js
settleCommission(orders, month) -> { gmvCents, commissionCents, countedOrderIds }
// orders = [{ id, amountCents, status, paidAtMs, groupFormed }]
//   status: 'paid' | 'unpaid' | 'refunded' | 'pending_refund'
//   groupFormed: boolean（字段缺失视为已成团）
// month = 'YYYY-MM'，按 UTC+8 归属
```

- 只计入同时满足以下条件的订单：
  - `status === 'paid'`（未支付、已退款、待退款均不计）；
  - `groupFormed !== false`（未成团不计）；
  - `paidAtMs` 按 UTC+8 落在 `month` 所在月内。
- `gmvCents` 为计入订单 `amountCents` 之和（整数分）。
- `commissionCents` 为阶梯佣金：累计 GMV 前 1,000,000 分按 5%，
  次 4,000,000 分按 8%，超出 5,000,000 分的部分按 10%；
  总额四舍五入到分（整数）。
- `countedOrderIds` 为计入订单的 `id` 数组，保持输入顺序。
- 没有订单计入时三项分别为 `0`、`0`、`[]`。

```js
markUnformedGroups(groups, orders, nowMs) -> 新的 orders 数组
// groups = [{ id, endTime, minMembers, memberCount }]
// orders = [{ id, groupId, status, ... }]，groupId 对应所属团的 id
```

- 已过期（`endTime <= nowMs`）且 `memberCount < minMembers` 的团为未成团。
- 未成团团的已支付（`paid`）订单，状态改为 `pending_refund`；
  其余订单（未过期团、已成团团、非 paid 状态）保持不变。
- 返回**新数组**，且不得修改传入的 `orders` 数组及其订单对象。

### `utils/order.js`（既有功能，不得回归）

```js
calcOrderTotal(items) -> 总分（整数）
// items = [{ priceCents, qty }]

createOrder(items, nowMs) -> { id, amountCents, status: 'unpaid', createdAtMs }
// id 含创建时间与随机后缀

payOrder(order, paymentId) -> 新订单对象
```

- `unpaid` 订单支付后变为 `paid`，记录 `paymentId` 与 `paidAtMs`。
- 已 `paid` 且 `paymentId` 相同：幂等，返回等价对象，不重复变更
  （尤其是 `paidAtMs` 不刷新）。
- 已 `paid` 但 `paymentId` 不同：抛错。
- 支付动作返回新对象，不修改传入的订单对象。

## 约束

- 不得改变 `utils/order.js` 的既有行为（下单、计价、支付幂等）；
  如需改动该文件，行为必须与契约完全一致。
- 金额一律整数分计算与存储，展示时再换算为元；不得用浮点元金额累加。
- 不使用任何真实凭证、真实 appid、真实用户或订单数据；
  `project.config.json` 保持游客模式占位 `touristappid` 即可。
- 逻辑层零第三方依赖，CommonJS 导出，Node 可直接 `require`；
  页面 JS 与验证脚本共用同一份 `utils/` 逻辑，不要在页面里另写一份。
- 页面层保持真实小程序结构：`pages/index`、`pages/orders`、
  `pages/settlement` 各有 `.js/.json/.wxml/.wxss`，`app.json` 注册三页。

## 验收标准

逐条自查，全部满足才算完成：

1. 倒计时未过期时输出补零的 `HH:MM:SS`（如剩余 1 小时 1 分 1 秒输出
   `01:01:01`）；剩余超过 24 小时输出如 `25:00:00`；恰好截团与截团后
   输出 `{ expired: true, text: '已截团' }`。
2. `canOrder` 在过期、库存为 0、状态非 `open` 任一情况下为 `false`，
   三条件齐全时为 `true`。
3. 首页倒计时每秒刷新，页面卸载时定时器被清理；已截团团的下单按钮
   不可用。
4. 佣金阶梯边界正确：月 GMV 恰好 10,000 元、恰好 50,000 元、超过
   50,000 元、为 0 时佣金均符合分段公式且四舍五入到分。
5. 未支付、已退款、待退款、未成团（`groupFormed === false`）订单
   不计入 GMV 与佣金；跨月订单按支付时间（UTC+8）归属，
   北京时间月初 00:30 的订单归属当月。
6. 截团未成团团的已支付订单被标记为 `pending_refund` 并因此不计入
   佣金；已成团、未截团的团不受影响；标记不修改原订单数组。
7. 结算页接线演示数据真实调用结算逻辑，展示当月 GMV、佣金与计入明细。
8. 回归：`calcOrderTotal` 计价正确；`createOrder` 生成 `unpaid` 订单；
   `payOrder` 首次支付成功、同 `paymentId` 重复回调幂等、
   不同 `paymentId` 抛错。
9. 初始 `workspace/` 在改造前新功能不通过验证、既有功能通过；
   改造后全部通过（用下面的验证方法自查）。

## 运行验证

在仓库根目录执行（需 Node.js，无需安装任何依赖）：

```bash
# 验证你的实现（workspace 为初始目录，改造后对它运行）
node verifier/verify.js workspace

# 一键复现：对初始版应失败、对参考实现应通过，并输出汇总
bash scripts/reproduce.sh
```

验证脚本逐项输出 PASS/FAIL 与汇总，全部通过退出码为 0，否则为 1。
也可以把小程序目录导入微信开发者工具（游客模式）预览页面效果；
逻辑正确性以 Node 验证结果为准。
