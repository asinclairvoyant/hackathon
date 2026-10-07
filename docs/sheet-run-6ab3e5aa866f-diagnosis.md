# Sheet run 6ab3e5aa866f：数据库污染复现与修复

后续：普通启动的数据交付问题已继续核对，参考实现与结果见 [启动契约后续记录](sheet-startup-contract-followup.md)。下文保留首次诊断时的证据边界。

日期：2026-10-08（北京时间）。本次未上传官网、未启动官方或付费评测。

## 结论与边界

**已确认且可复现的 agent 缺陷：自测门禁把交付应用的运行数据库当作一次性测试库，删除原记录并保留最后一条测试的结束状态。** 最新队长源码 `50188ab9358e08527b6bcc1e787b486be901b2b5` 仍有此缺陷。产生失败的 `c67c819` 与 `50188ab` 的 `_run_scenario_tests` AST、`arcbench_e2e_server.js` 内容分别完全相同。

该缺陷与本轮正式失败高度吻合：29 条测试找不到对应工作簿链接，另一条能打开唯一留下的工作簿，但找不到被最后自测删除的格式规则。已通过真实浏览器复现这条因果链。**不能由此认定官网零通过问题已经全部解决，也不能断言第一轮同样零通过的每项失败都由它导致。**

修复仅隔离自测数据库，不把所有测试 JSON 合并灌入交付库，也不修改生成应用的功能或测试期望。正式部署的初始数据交付仍有独立缺口，见下文。

## 材料与完整性

- 实际下载文件：`finals/sheet-run-6ab3e5aa866f-project.zip.zip`（文件名有两个 `.zip`）。
- 原 ZIP SHA-256：`87bad87faeabd870071c1de93d7a4463a4a82330316a5ba804d2dcd60545382f`。
- 1074 个归档条目，其中 773 个文件；解压原件逐文件与 ZIP 比较，零修改。
- 只读证据目录：`finals/diagnostics/6ab3e5aa866f/original-project/template`。
- 关键原件：`.arc/playwright-report.json`、`.arc/stdout.log`、`backend/database.db`、`requirements/requirements.yaml`。
- `captain-revision-source` 开始检查时 HEAD 为上述 `50188ab`，工作区干净。
- 第一轮 `1816f53d5141` 的既有记录显示正式 0/30；本次没有其正式逐项报告和最终数据库。旧源码存在相同路径风险，尚不足以证明两轮逐项根因一致。

## 正式失败的已确认事实

正式报告统计：`expected=0, unexpected=30, skipped=0, flaky=0`，全部最终状态 `timedOut`；单项超时 10 秒，正式测试开始于 `2026-10-07T16:27:03.720Z`。

| 项目 | 证据 |
| --- | --- |
| 29 条失败 | `support/e2e.ts:9`：`page.goto(baseUrl())` 后，等待具有对应 EVO 名称的 link 并点击，直到超时 |
| 1 条例外 | `REQ-7-2-1: Conditional formatting - Scenario 3` 已打开 `EVO-N04-FORMAT-EDIT` 并进入格式对话框，等待 `Edit rule 1` 超时 |
| 最终数据库 | `workbooks` 只有 `evo-n04-format-edit / EVO-N04-FORMAT-EDIT` 一条记录，文档中的 `conditionalFormattingRules=[]` |
| 最后自测 | stdout 第 607 行为 `REQ-7-2-1 - edit and delete a conditional formatting rule` passed；其 spec 第 63 行删除规则 |
| 自测起始 fixture | `req_7_2_1_evo_format_edit.json` 给该工作簿提供 Signals 的 L3:L5、Greater than 20、Red fill 规则 |
| 正式启动 | stdout 第 715–743 行：前端构建成功，后端 `npm start` → `node src/index.js`，监听 3000 |
| 页面入口 | `/` 展示工作簿，React Router `<Link>` 文本为工作簿名；API 是同源 `/api` |

最终数据库是**正式评测结束后的快照**。其 `lastUpdated=2026-10-07T16:31:54.052Z` 位于正式测试期间，不能把这个时间误称为自测写入时间。状态与最后自测一致是关联证据；旧门禁的本地真实复现进一步证实其破坏行为。

“前端始终未启动”“首页全是 button 而非 link”“所有功能分别未实现”均不能解释上述证据。报告没有连接拒绝或 Vite 构建失败；本地正式入口也能打开唯一工作簿。

## 自测与正式评测契约对比

| 维度 | agent 自测 | 本轮正式评测 |
| --- | --- | --- |
| 启动入口 | trusted `arcbench_e2e_server.js` 初始化 harness，再导入 `src/app.js` | 日志明确 `npm start` → `src/index.js` |
| 数据库 | 旧版继承父环境；否则 cwd 是 backend，使用 `backend/database.db`；setup 和每次 reset 都删除选中库 | `init_db.js` 同样优先 `ARC_DB_FILE`、其次 `DATABASE_FILE`，否则 cwd 下 `database.db`；实际环境变量未提供 |
| 场景导入 | 临时 spec 注入 beforeEach，通过 token reset endpoint 调用 `seedScenario(fixture, db)` | 报告 `webServer/globalSetup/globalTeardown=null`；独立 `/workspace/tests`；完整 fixtures/hooks 源码未提供，不能仅凭 null 排除其他导入机制 |
| 普通启动的数据行为 | 被 harness 绕过 | `index.js` 调用的 `seedDatabase()` 是空函数；它不会自动调用 `seedScenario` |
| 页面入口 | 相对 `/`，runner 设置 `PLAYWRIGHT_BASE_URL` 为本地端口 | 报错片段为 `page.goto(baseUrl())`；完整 `baseUrl()` 实现缺失 |
| 超时 | 自带配置 30 秒，runner 控制单 worker 和重置 | 私有配置 10 秒，单 worker、无重试 |

调用链：`implement_modules` → `_run_requirement_gates(output_dir, ...)` → `_run_scenario_tests(output_dir, ...)`。这里的 `output_dir` 是权威交付项目。旧逻辑只在 finally 停服务和删临时 spec，没有恢复数据库。数据库又被两层 `.gitignore` 的 `*.db` 排除，Git 工作区干净不是数据库未被污染的证据。

## 可复现验证

脚本与结果在 `finals/diagnostics/6ab3e5aa866f/`：

- `reproduce_database_boundary.py`：实际运行现有项目的条件格式自测，并用 `npm start`、Chromium 检查随后页面。
- `before-reproduction.json` / `after-reproduction.json`：数据库 SHA-256、记录及浏览器结果。
- `before-default-gate.log` / `after-*-gate.log`：门禁完整输出。
- `official-case-error-summary.json`：30 条正式错误归纳。
- `project-evidence-review.md`：逐项证据与源文件位置。
- `version-gate-comparison.json` / `evidence-integrity.json`：旧版代码等价与原件完整性。

所有运行都在 `--network none` 的一次性 Docker 容器内完成，复制原项目到临时目录。依赖取自既有本地基线只读卷后复制；与下载项目的前后端 package-lock 均逐字节相同。Node `20.19.2`，npm `9.2.0`，Python `3.12.14`，Playwright `1.57.0`，Chromium headless shell `143.0.7499.4 / build 1200`。镜像 ID：`sha256:c22761c50280492fee23d9d21b34c7e16a1af9bb5959e3b02ab0824efedeabf7`。

测试控制：在临时库中放入独立 `BOUNDARY-SENTINEL` 记录和带初始规则的该格式工作簿，然后实际运行其原有自测。不把这两条控制记录当作完整决赛初始数据。

| 版本 / 数据库配置 | 原有自测 | 交付库字节不变 | 普通启动后结果 |
| --- | --- | --- | --- |
| 旧 `50188ab` / 默认库 | passed | 否 | sentinel 消失，规则消失，与正式失败状态吻合 |
| 修复 / 默认库 | passed | 是 | sentinel、原规则都保留 |
| 修复 / 父环境 ARC_DB_FILE | passed | 是 | 指定库和默认库均保留，页面规则存在 |
| 修复 / 父环境 DATABASE_FILE | passed | 是 | 指定库和默认库均保留，页面规则存在 |

未修改原项目直接普通启动的浏览器结果也是：HTTP 200、唯一 link 为 `EVO-N04-FORMAT-EDIT`、首个正式工作簿 link 不存在、`Edit rule 1` 不存在、无 pageerror。这不是正式评测重跑。

## 通用修复与回归结果

`main.py` 在**构建/发现之前**为每次门禁创建唯一临时库；只对子进程环境同时设置绝对 `ARC_DB_FILE` 和 `DATABASE_FILE`。构建、发现、trusted server、Playwright 均使用同一路径。原 finally 先停服务、删临时 spec，外层随后删除临时库；早退或异常同样清理。父进程环境不变。

新增 `tests/test_gate_database_isolation.py` 覆盖 4 种父配置 × 6 种退出路径，共 24 组子测试：默认、ARC、DATABASE、两者各指向不同原库；成功、构建失败、发现失败、启动异常、测试失败、意外异常。检查真实 SQLite sentinel 文件 SHA、不污染父环境、临时目录清理、临时 spec 清理，以及正常/测试失败时服务器已停止。

离线 Linux 全套 **178 tests / OK**，包括这 24 组子测试。验证脚本 `verify_agent_offline.py` 使用此前已有的 SDK 依赖链接测试替身修正，仅作用于临时测试副本，未加入产品改动或 ZIP。第一次沿用旧验证脚本漏复制新 v7 测试所需的历史 requirements 树，补全验证输入后全套通过；不是删除或弱化失败测试。匹配浏览器只下载一次，不涉及模型或付费评测。

## 尚未闭合的部署数据问题

已确认：下载的初赛数据库有 101 个工作簿，**没有 EVO 前缀工作簿**；最终项目普通启动的 seed 是空函数；公开决赛 requirements 要求各场景独立的预置 EVO 工作簿。隔离门禁只能保证“不销毁原库”，**不会自动提供决赛前置数据**。

缺少：正式测试完整源码（包括 fixtures/hooks、`support/e2e.ts` 的 baseUrl 实现）、启动时实际数据库环境、正式执行前数据库快照、报告引用的 30 份 error-context 附件、第一轮对应报告/最终项目，以及平台是否约定独立的数据导入流程。没有证据时不能假定平台自动调用 agent 私有 reset endpoint。

也不能无条件合并所有自测 JSON：初赛 fixture 中存在同名工作簿的不同起始状态，而且部分字段是特定测试控制状态。应用正式预置数据应当由明确的公开需求/运行契约决定，并独立验证正常入口的导入、幂等性和保存行为。此次不凭猜测新增该机制。

**交付状态：可复现的数据库破坏已修复并验证；正式场景数据交付未验证；没有新的官网通过率。** 新 ZIP 是该已证实缺陷的修复版，不能标记为“官网问题全部解决”。
