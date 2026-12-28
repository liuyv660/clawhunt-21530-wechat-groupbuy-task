# 「邻里团」社区团购小程序 · 需求变更题

一道微信小程序需求变更题：既有社区团购小程序已上线商品列表、下单、
模拟支付与订单列表，现按三轮产品反馈追加拼团倒计时、团长阶梯佣金
结算、截团未成团自动待退款与支付幂等，要求持续修改的同时保留原有
支付与订单功能不回归。完整任务说明见 [TASK.md](TASK.md)。

## 目录

```
.
├── README.md                  # 本文件：题目总览与运行验证方法
├── TASK.md                    # 给做题者的任务说明（背景/三轮反馈/接口契约/验收标准）
├── SOURCE.md                  # 来源与授权说明（全部原创，授权 AI 训练与评测）
├── workspace/                 # 初始小程序：新功能未实现，既有下单/支付完整
│   ├── app.js / app.json / app.wxss
│   ├── project.config.json    # appid 为游客模式占位 touristappid
│   ├── pages/{index,orders,settlement}/
│   └── utils/{groupbuy,order}.js
├── reference-solution/        # 参考实现：同结构小程序，三轮反馈全部落地
│   ├── SOLUTION.md            # 参考实现改动点说明
│   ├── pages/{index,orders,settlement}/
│   └── utils/{groupbuy,order}.js
├── verifier/                  # 独立编写的验证脚本（只依赖 TASK.md 接口契约）
│   ├── verify.js              # 用法：node verifier/verify.js <targetDir>
│   └── README.md
├── scripts/
│   └── reproduce.sh           # 一键复现：初始版应失败、参考实现应通过
└── evidence/                  # 真实运行日志（初始/参考/作弊样本）
```

逻辑层（`utils/`）为 CommonJS 纯函数，Node 与小程序页面共用同一份
代码，零第三方依赖；金额一律整数分，时间一律毫秒时间戳。

## 如何运行验证

需要 Node.js，无需安装任何依赖，在仓库根目录执行：

```bash
# 一键复现（推荐）：对初始版运行 verifier 应失败，对参考实现应通过
bash scripts/reproduce.sh

# 或分别运行
node verifier/verify.js workspace           # 初始版：新功能项 FAIL、回归项 PASS，退出码 1
node verifier/verify.js reference-solution  # 参考实现：全部 PASS，退出码 0
```

验证脚本逐项输出 PASS/FAIL 与汇总，覆盖倒计时补零/跨天/过期、
可下单三条件、佣金阶梯边界与跨月（UTC+8）归属、未成团标记不改
原数组，以及既有计价与支付幂等回归。

页面效果可将 `workspace/` 或 `reference-solution/` 导入微信开发者
工具以游客模式（`touristappid`）预览；逻辑正确性以 Node 验证为准。

## 三方验证结果摘要

| 对象 | 预期 | 实际结果（Node v24.22.1，2026-12-28 实测） |
| --- | --- | --- |
| 初始版 `workspace/` | 新功能项失败、既有功能回归项通过 | 16 passed / 53 failed，退出码 1；失败均为新功能项，既有计价与支付幂等回归项全部 PASS（`evidence/initial.log`） |
| 参考实现 `reference-solution/` | 全部通过 | 69 passed / 0 failed，退出码 0（`evidence/reference.log`） |
| 作弊样本（佣金恒按 5% 硬编码） | 被 verifier 拦截失败 | 52 passed / 17 failed，退出码 1，分段佣金与随机订单集被拦截（`evidence/cheat.log`） |

`evidence/` 下日志含真实运行命令与原始输出；`bash scripts/reproduce.sh`
实测退出码 0，汇总为「初始版失败、参考实现全部通过，符合预期」。
