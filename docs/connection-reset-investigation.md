# 2026-09-26：依赖安装与模型连接故障排查

真实代码修复已写入 `main.py`、`agent_worker.py`、`agent_transport.py` 和
`template/frontend/package-lock.json`。之前的两个 10 节点运行都提前失败，不能用作性能结论。

## 本地依赖问题

v3.3 和 v3.6 的原始前端 `package.json` 均声明了 `vitest`、
`@testing-library/jest-dom`、`@testing-library/react`、`@testing-library/user-event`，
但原 lockfile 没有对应完整依赖记录。v3.6 在启动时执行 `npm ci`，因此在模型调用前退出。

已同步真实模板的 lockfile。`main.py` 会检查 lockfile 根依赖声明；发现不一致时先同步
lockfile，再安装。没有安装标记的既有 `node_modules` 还必须通过 `npm ls`，避免把安装中断
留下的空目录或残缺目录当成安装成功。同步失败或同步后仍不一致都会停止，而不会写入成功标记。

启动阶段修复的 lockfile 由 runner 单独提交，并保留其他已暂存文件，避免把依赖修复误归到
测试 agent 的提交中而触发文件范围检查。

排查中另一个 `EINTEGRITY` 并非正确 tarball 的校验值有误。npm 调试日志实际下载了
`https://mirrors.huaweicloud.com/@tailwindcss/oxide-wasm32-wasi/-/oxide-wasm32-wasi-4.1.18.tgz`，
得到 12,109 字节的网页内容；从官方源和另一个镜像直接下载的是 1,684,861 字节的 gzip tarball，
其 SHA-512 与原 lockfile 一致。Docker 镜像设置了大写 `NPM_CONFIG_REGISTRY`，使先前的小写
环境覆盖没有生效。预检已改用明确的命令行 registry 参数和 `replace-registry-host=never`，
保留完整性校验。[npm 配置说明](https://docs.npmjs.com/cli/v10/using-npm/config/)

## connection reset by peer

失败日志位于 `benchmarks/runs/spreadsheet-10-20260926/v3.3/agent.log`。模型请求已经成功执行
过数次，随后第一个叶节点的测试生成失败。返回的 JSON 错误含：

```text
code: proxy_error
type: invalid_request_error
Post https://api.taotoken.net/v1/responses: ... read: connection reset by peer
request id: 2026092611401273996818848279
```

客户端配置的入口是 `https://api.arc-bench.com/v1`。日志说明 ARC 转发链路从上游连接
读取响应时遇到重置，而本机 SDK 收到了网关返回的完整错误。它不是这条日志所指的本机到
ARC 入口连接直接断开，也没有证据表明它来自前端代码。日志未保留该响应的 HTTP 状态码，
不能仅凭 `invalid_request_error` 字样断言它是 HTTP 400 或参数错误。

服务器实例重启、过载、代理超时、负载均衡或中间网络设备均可能造成这类重置；目前无法从
客户端日志确认是哪一种。要进一步确定，需要服务商用上述 request id 检查 ARC 转发服务及
上游日志。相关失败在本地记录的时间为 2026-09-26 11:46:23（北京时间）。本次没有联系服务商。

本次小请求探测：普通 Responses 返回 HTTP 200、完成状态，耗时 1.830 秒；流式 Responses
也返回 HTTP 200、完成状态，耗时 1.964 秒。记录保存在
`benchmarks/runs/provider-diagnostics-20260926.json`。这证明当前两种模式可用；它不能证明此前
没有故障，或长上下文和长时间生成不会再次断开。

## 代码中的恢复方式

原 worker 在 `thread.run` 抛出异常后退出，导致整个叶节点失败。现在对明确的短暂连接错误
最多进行 2 次应用层恢复，使用指数退避和随机抖动。它继续相同 Codex 线程及私有工作区，
发送检查并接续现有工作的指令，保留所有角色、文件范围、测试保护及提交授权限制；不会重新
发送原始任务，也不会创建新线程或回滚已完成的工作。恢复日志会隐藏 API key。

认证、额度、上下文长度、参数错误和程序错误不进行这类恢复。可通过
`ARCBENCH_MODEL_TRANSPORT_RETRIES=0` 关闭，默认 `2`，允许范围 `0`–`10`。
这与三次实现修复、测试复核和最后一次实现尝试的策略独立。

Codex 已有 provider HTTP/流式重试配置，但失败仍可能最终成为失败的 turn；这里补充的是
失败 turn 返回后的任务恢复。[Codex 配置参考](https://learn.chatgpt.com/docs/config-file/config-reference)
支持在同一线程追加请求，而不必重建会话。[Codex SDK](https://learn.chatgpt.com/docs/codex-sdk)

有限恢复能容忍偶发故障，无法消除持续的上游服务故障。持续失败仍会保留原错误并终止。

## 验证

- 38 项自动测试通过，包括依赖同步、残缺安装、网络恢复上限、日志脱敏、流水线及内核隔离。
- 干净 npm 安装通过，后端原生模块和 Playwright 加载通过，前端生产构建通过。
- 修改后的真实 Landlock 隔离 worker 完成 SDK 模型请求并返回 `OK`。
- 上述普通和流式 Responses 小请求均完成。

恢复的异常路径通过故障注入测试验证；本次在线小请求没有重新触发同一个上游连接重置。
