#!/usr/bin/env bash
# 一键复现验证：
#   1. 对初始 workspace 运行 verifier —— 新功能未实现，预期失败（退出码非 0）；
#   2. 对 reference-solution 运行 verifier —— 预期全部通过（退出码 0）。
# 两者都符合预期时本脚本退出码为 0，否则为 1。
# verifier 缺失时给出明确提示并以退出码 2 结束。

set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERIFIER="$ROOT/verifier/verify.js"

if [ ! -f "$VERIFIER" ]; then
  echo "错误：未找到 verifier/verify.js（期望路径：$VERIFIER）。" >&2
  echo "verifier 由独立成员编写，请确认仓库完整（verifier/ 目录存在）后重试。" >&2
  exit 2
fi

if ! command -v node >/dev/null 2>&1; then
  echo "错误：未找到 node，请先安装 Node.js 后重试。" >&2
  exit 2
fi

echo "=== [1/2] 初始版 workspace（预期：新功能失败、既有功能通过） ==="
echo "\$ node verifier/verify.js workspace"
node "$VERIFIER" "$ROOT/workspace"
initial_exit=$?
echo "[initial exit code: $initial_exit]"
echo

echo "=== [2/2] 参考实现 reference-solution（预期：全部通过） ==="
echo "\$ node verifier/verify.js reference-solution"
node "$VERIFIER" "$ROOT/reference-solution"
reference_exit=$?
echo "[reference exit code: $reference_exit]"
echo

echo "=== 汇总 ==="
if [ "$initial_exit" -ne 0 ]; then
  echo "初始版：失败（符合预期，新功能未实现）"
else
  echo "初始版：通过（不符合预期，初始版不应实现新功能）"
fi
if [ "$reference_exit" -eq 0 ]; then
  echo "参考实现：全部通过（符合预期）"
else
  echo "参考实现：存在失败项（不符合预期）"
fi

if [ "$initial_exit" -ne 0 ] && [ "$reference_exit" -eq 0 ]; then
  echo "复现结果：符合预期。"
  exit 0
fi
echo "复现结果：与预期不符，请查看上方逐项输出。"
exit 1
