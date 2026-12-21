# AI积分网关

**自己的账号、每日权益与模型入口，一个本机工作台。**

AI积分网关连接你已登录的桌面客户端与已配置的官方 API，集中查看账号、余额、每日领取、WorkBuddy 任务和模型路由，再通过 OpenAI 兼容接口接入 DSH、Hermes 或其他客户端。

[下载 WebView2 便携版](https://github.com/spdw666/multi-agent-checkin-dsh/releases/download/v0.8.3-desktop-webview2.1/AiCreditGateway-WebView2-0.8.3-web.1-win-x64.zip) · [三步上手](#三步开始使用) · [功能与平台](#支持的平台与能力边界) · [完整使用手册](docs/getting-started.md) · [隐私与发行核对](docs/release-privacy.md)

> **先看这三点：**下载包不附个人账号，首次打开是空工作台，需要自己登录或导入自己的账号；平台权益由官方账号与当前服务决定；模型目录、余额、签到回执和真实调用是四种不同证据。

**本页导航：** [选择入口](#选择你的入口) · [三步上手](#三步开始使用) · [十二个页面](#新工作台四个主视图八个管理内页) · [能力矩阵](#支持的平台与能力边界) · [账号与模型](#账号备份与模型发布别混淆) · [数据与更新](#本机数据备份与回滚) · [版本校验](#版本下载与校验) · [源码构建](#快速开始) · [故障排查](#诊断与常见问题)

反代稳定性与错误排查：见 [请求能力、重试和期限说明](docs/reliability.md)、[Windows 运行时与流清理](docs/runtime-reliability.md)，以及 [Hermes 接入](docs/hermes.md)。

请求诊断、路由预演与接入生效检查：见[原生操作与状态说明](docs/diagnostics-and-readiness.md)。默认只读本机保存状态，真实体检另行确认；WB 账号卡顶部直接显示今日签到状态。

## 选择你的入口

| 入口 | 适合谁 | 获取与启动 |
|---|---|---|
| **WebView2 工作台 · 便携预览版** | 想直接使用新界面的 Windows 用户 | [下载 Windows x64 ZIP](https://github.com/spdw666/multi-agent-checkin-dsh/releases/download/v0.8.3-desktop-webview2.1/AiCreditGateway-WebView2-0.8.3-web.1-win-x64.zip)，**完整解压**，双击 `AI积分网关.exe` 或 `启动新版工作台.cmd`。自带 Node.js 与后端，普通用户无需 npm |
| **WinForms 原生界面** | 继续使用原生桌面、已有原生部署的用户 | 保留原生界面与配置方式；源码默认入口仍是 [`desktop/build.ps1`](desktop/build.ps1)，[原生构建说明](docs/getting-started.md#winforms-原生桌面) |
| **Node.js 服务 / CLI** | 自行部署、接入客户端或使用管理 API | [源码启动](docs/getting-started.md#源码启动后端)、[Linux 部署](docs/linux.md)、[API 手册](docs/api.md)；浏览器基础管理页与完整桌面工作台分开说明 |

Web 版是**独立实例**，不自动接管原生版账号、配置或快捷方式。新增可选 Web 构建没有切换默认 WinForms builder。已有原生用户按自己的需要选择；不要把两个实例的数据目录混在一起。

### Web 版运行环境

- Windows **10/11 x64**、.NET Framework **4.8+**。
- Microsoft **WebView2 Evergreen Runtime**。普通 Edge 浏览器与 Runtime 不等同；启动时会检测实际 Runtime。
- 缺少 Runtime 时，可按提示主动运行随包附带的 Microsoft 签名 bootstrapper，或从[微软官方下载](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download-section)。安装 Runtime 需要联网；已安装时不重装。
- Node.js **22.23.3** 已随便携包附带；平台自己的官方客户端、账号与可选集成依赖仍按对应平台准备。

## 三步开始使用

### 1. 打开工作台，准备自己的账号

完整解压 ZIP，启动工作台。在官方平台完成自己的登录，再到“账号管理”选择支持的登录来源；WorkBuddy 可添加官方登录、保存客户端当前账号或导入自己的 JSON/ZIP 备份。先核对平台、国内/国际版与账号身份，再看余额。**首次启动不会自动导入其他软件的登录，不会自动签到或测试模型。**

### 2. 选择模型，先验证一小组

到“路由配置”发现模型目录，选择要发布的模型并保存路由。目录出现只说明发现了条目；需要时对选中路由做定向体检，分别查看普通回答、SSE、工具调用与工具结果回传。体检可能产生真实调用和额度消耗，不默认全量执行。

### 3. 接入调用端，再开启所需自动化

使用本实例的 `/v1` 地址、模型密钥和完整路由 ID，按[通用客户端](docs/openai-clients.md)、[DSH](docs/dsh.md)或[Hermes](docs/hermes.md)说明接入。先完成一次你需要的真实任务，再按需启用计划领取、WB 任务或账号轮换；这些开关彼此独立。

**便携版首次使用 `port=0`，系统分配的端口在重启后可能变化。**长期接入 DSH/Hermes 等外部客户端前，先在“业务偏好”设置未占用的固定端口，重启本便携版后台，再配置客户端。查看 `/health` 只能确认后台在线，不代表账号或模型验证已通过。

## 新工作台：四个主视图，八个管理内页

| 页面 | 主要用途 |
|---|---|
| **总览** | 查看平台状态、余额摘要、任务回执与后台状态 |
| **平台与账号** | 按平台浏览目录、搜索账号，常驻详情中分别核对登录、余额与权益 |
| **模型路由** | 查看已发布模型及其供给，不因浏览页面改动实际选择 |
| **任务记录** | 从记录与回执追踪结果，不把一次提示当作服务端结算 |
| **账号管理** | 添加、编辑、启停账号，配置登录来源和签到任务 |
| **路由配置** | 管理上游、免费平台入口、模型导入/移出、优先级、同模型接力与定向体检 |
| **领取记录** | 检索领取结果与账本明细，区分既有领取、本次新增和待核验 |
| **业务偏好** | 计划、监听地址/端口、请求与接力策略；高级项按需配置 |
| **请求诊断** | 定向身份检查、路由预览和请求详情，区分认证、能力与上游错误 |
| **WorkBuddy 账号池** | 账号详情、积分包、任务、官方登录、切换、积分调用开关、交换备份与轮换 |
| **软件更新** | 检查客户端版本和状态，打开已登记客户端或创建快捷方式；不自动下载安装客户端升级 |
| **运行中心** | 模型健康、应用独立密钥、会话策略、到期日历与通知设置 |

管理功能在 Web 内页完成；导出保存等必要系统文件对话框由宿主处理。新界面带平台标识、目录与常驻详情、键盘选择和命令面板。界面变化不代表新增了上游权益或所有模型都已通过测试。

## 先找到你要做的事

| 你要做什么 | 从哪里开始 | 操作后看什么 |
|---|---|---|
| 看各平台还剩多少额度 | **积分总览**；WB 单独看 **wb帐号池** | 单位、查询时间、是否缓存，以及剩余/总额；未知不是零 |
| 今天主动签到或领奖 | 顶部 **全部账号签到**，或账号管理 **领取所选账号** | 到 **领取记录**看逐账号回执，不只看操作完成提示 |
| 只想更新余额 | 顶部 **刷新全部余额**；WB 页 **刷新积分** | 新核验时间与结果；刷新不会凭空增加积分 |
| 加入已经登录的桌面账号 | **账号管理 → 添加平台账号**，选择读取本机登录并保存，再 **读取登录态** 诊断；WB 可 **保存当前WorkBuddy账号** | 新账号已保存，主体、版本与凭据状态对应要用的账号；诊断本身不新增账号 |
| 从账号备份迁入 WB | **wb帐号池 → 导入账号** | 先预览 UID/版本/重复项，再看新增、替换、跳过回执 |
| 备份 WB 登录快照 | **wb帐号池 → 导出账号**，或每号 **更多操作 → 导出此号** | 保存到你选的文件；这与模型页的“导出”不同 |
| 把模型交给 DSH/Hermes | **模型路由 → 全部模型 / 选择导入** | 保存后回到主列表，并在调用端刷新模型列表 |
| 只测试几款模型 | 主列表勾选 **选测**，点 **测试选中模型**；未导入条目用 `scope:models` 管理 API | 普通、流式、长文、工具和回传五项结果及失败原因；测试不自动导入 |
| 使用 OpenCode 免费模型 | [OpenCode 接入步骤](#opencode-免费模型接入) | 官方本机服务、最近普通/SSE 结果及文本桥接边界 |
| 使用 ZCode 模型及原 DSH 工具 | [ZCode 标准代理接入](#zcode-标准代理接入) | 安装本机代理、分别重载 DSH worker 与桌面 HTTP 后台，再验证真实工具闭环 |
| 检查官方客户端版本或打开软件 | **软件更新 → 刷新 / 立即检查**；双击或右键对应行 | 来源、最后检查时间、缓存与待重启说明；检查不安装更新 |
| 暂时不发布一款模型 | 模型页取消导入，或 **导出选中模型** | 路由从主列表和 `/v1/models` 隐藏，配置与历史保留 |
| WB 某账号不再消耗积分 | 浏览该账号，点 **停用该账号** | 显示积分调用已停用；自动签到和任务开关不变 |
| 运行 WB 已接入的真实任务 | 账号 **积分任务 → 执行可自动任务** | 后台阶段和逐项回执；最终以官方达标、已领取状态为准 |
| 下次优先使用快到期的 WB 积分 | **wb帐号池 → 轮换设置** | 先预览候选与排除原因，保存后再决定是否开启 |
| 排查请求到底用了谁 | **请求诊断台**，以及账号余额卡的调用明细 | 路由、实际供给、尝试次序、错误和计费来源 |
| 让界面退出但接口继续提供服务 | 托盘 **退出窗口，后台继续** | Node 后台仍运行；完整停止使用另一项菜单 |

模型体检、真实任务执行和正常聊天都可能使用上游额度。余额刷新、读取账本、查看活动和交换账号文件不等同于模型生成；具体平台的续期与业务查询结果仍按各自回执展示。

## 第一次使用：从登录到模型回答

已有可运行桌面版本时，从下面第 1 步开始。源码用户先完成[快速开始](#快速开始)中的安装与启动。

1. **先登录官方客户端。** 选择正确的国内/国际版。API 平台按对应入口录入 Key 或引用本机私有凭据文件，别把另一平台的登录态混到同一槽位。
2. **确认网关后台已连接。** 底部可点“启动后台”。`/health` 正常只证明服务在线，接下来还要核对账号。
3. **保存并核对账号。** 进入“账号管理”读取登录态、选中账号做服务端体检；WB 也可在“wb帐号池”添加登录或保存客户端当前账号。先确认身份和版本，再查余额。
4. **选择你真正要用的模型。** 打开“全部模型 / 选择导入”，按平台、名称、类型筛选，勾选后保存。主列表只保留已启用路由。目录出现但未测试的模型，仍是待核验。
5. **先做小范围体检。** 勾选一两条路由，点“测试选中模型”，检查五项结果。只要聊天时，可接受“聊天通过”的已知边界；要用 Agent 工具时，还要确认工具及回传。
6. **配置调用端并完成一次真实任务。** 通用客户端填写网关 `/v1` 地址、模型密钥和完整路由 ID；DSH 安装 bundle，Hermes 添加命名 Provider。先测试普通回答，再验证本地工具执行和结果回传。

日常使用无需反复导入、切号或全量测试。需要定时领取时再打开对应排程；WB 自动任务、轮换和聊天迁移各有独立开关，按你的用途开启。

## 几个容易混淆的词

| 词语 | 在本项目里指什么 |
|---|---|
| 账号 | 一个本机保存的登录主体；同平台可以保存多个 |
| 上游 / 供给 | 实际接收模型请求的平台适配器及账号 |
| 模型目录 | 平台能发现的型号清单，还没有证明每款都能调用 |
| 路由 | 调用端填写的稳定模型 ID，指向一个或多个实际供给 |
| 导入模型 / 发布模型 | 选择并启用路由，使它出现在调用端模型列表中 |
| 导出选中模型 | 此按钮的既有名称；实际取消导入并停用选中路由，不生成文件 |
| 导出账号 | 把 WB 已保存登录快照写为 JSON/ZIP 文件，不改路由发布状态 |
| 体检 / 审计 | 分别检查普通、流式、工具调用与结果回传，有可能发生真实生成 |
| 接力 | 同一请求交付前，故障或低额度时尝试同版同款兼容供给 |
| 轮换 | 提前决定后续请求或下一次 CLI 启动的优先账号 |
| 刷新 / 签到 / 任务 | 查询当前状态 / 执行领取契约 / 完成对应真实功能，三者不互相代替 |

## 目录

- [选择你的入口](#选择你的入口)
- [三步开始使用](#三步开始使用)
- [新工作台：四个主视图，八个管理内页](#新工作台四个主视图八个管理内页)
- [先找到你要做的事](#先找到你要做的事)
- [第一次使用：从登录到模型回答](#第一次使用从登录到模型回答)
- [几个容易混淆的词](#几个容易混淆的词)
- [支持的平台与能力边界](#支持的平台与能力边界)
- [账号备份与模型发布，别混淆](#账号备份与模型发布别混淆)
- [账号导入、导出与整理](#账号导入导出与整理)
- [账号自动轮换](#账号自动轮换)
- [同模型自动接力](#同模型自动接力)
- [ZCode 标准代理接入](#zcode-标准代理接入)
- [CodeArts 模型接入](#codearts-模型接入)
- [OpenCode 免费模型接入](#opencode-免费模型接入)
- [OpenAI 兼容客户端接入](#openai-兼容客户端接入)
- [DSH 与 Hermes 接入](#dsh-与-hermes-接入)
- [上下文、工具、推理与超时](#上下文工具推理与超时)
- [七视频平台每日积分](#七视频平台每日积分)
- [每日签到与自动刷新](#每日签到与自动刷新)
- [额度、用量与活动怎么看](#额度用量与活动怎么看)
- [常用工作流](#常用工作流)
- [配置参考](#配置参考)
- [本机数据、备份与回滚](#本机数据备份与回滚)
- [版本、下载与校验](#版本下载与校验)
- [快速开始](#快速开始)
- [诊断与常见问题](#诊断与常见问题)
- [产品定位与架构](#产品定位与架构)
- [Windows 原生桌面](#windows-原生桌面)
- [九个页面](#九个页面)
- [wb帐号池详解](#wb帐号池详解)
- [运行中心与更新检查](#运行中心与更新检查)
- [积分状态与窗口恢复](#积分状态与窗口恢复)
- [WorkBuddy 渠道校验与更新防回退](#workbuddy-渠道校验与更新防回退)
- [WorkBuddy 传输诊断](#workbuddy-传输诊断)
- [测试、发布与贡献](#测试发布与贡献)
- [文档导航](#文档导航)
- [许可与致谢](#许可与致谢)

## 支持的平台与能力边界

### 能力矩阵

| 能力 | 已实现的产品入口 | 使用时的边界与核对点 |
|---|---|---|
| 账号与凭据 | 桌面登录读取、私有文件引用、特定平台官方登录、WB 账号交换 | 来源与版本对应；普通展示 DTO 不批量返回凭据；账号有效性另做核对 |
| 每日权益 | 对已实现的平台查询、领取、排程与回执账本 | 资格、活动窗口和结算由官方返回；无签到、待核验、此前已领、本次新增分开展示 |
| WB 账号池 | 独立登录快照、积分包、任务、积分调用开关、轮换、切换与可选迁移 | 接受任务、执行任务、领奖是不同动作；关闭进度窗口不等于取消后台任务 |
| 模型与调用 | 目录发现、选择发布、稳定路由 ID、普通/SSE/工具调用链路 | 目录不是全模型验收；不同型号、地区、套餐及工具组合分别验证 |
| 同模型接力 | 兼容供给的优先级、跳过与故障归类 | 保持同款/同版及请求约束；已交付内容或工具结果后不重放整个请求 |
| 诊断与运行 | 请求元数据、模型体检、用量账本、会话策略、通知 | 体检按选择执行；用量估算与官方余额来源分开；敏感原始内容不用于公开反馈 |
| 客户端接入 | OpenAI 兼容 API、DSH bundle、Hermes 命名 Provider | 网关在线、客户端配置生效、真实工具闭环是不同验证层 |
| 发布与隐私 | 独立便携目录、空配置模板、固定依赖校验、发行文件清单 | 下载原件与首次运行产生的个人数据分开；公开审计方法和本轮状态见[隐私说明](docs/release-privacy.md) |

### 专用平台与接入类型

以下名称与类型来自公开源码的适配器注册和分发，不是某台机器的账号数量，也不是实时免费额度清单。

| 平台 / 类型 | 用途与说明 |
|---|---|
| WorkBuddy `workbuddy` | 账号池、积分与任务、模型目录和调用；[完整账号池手册](docs/wb-account-pool.md) |
| Trae 国内/国际 `trae` | 官方登录态、SOLO/目录与调用能力分开核对；[思考输出说明](docs/trae-reasoning-only.md) |
| Qoder `qoder`、CodeBuddy `codebuddy` | 账号显式区分国内/国际版；[桌面平台手册](docs/desktop-platforms.md) |
| WorkBuddy AI `workbuddyai`、Cline `cline` | 使用各自适配器和当前官方能力；共享领取/计费主体的展示不重复相加 |
| CodeArts Agent `codearts` | 已公开的登录读取、活动查询/领取、模型接入；[适配说明](docs/provider-codearts.md)与[验证说明](docs/codearts-validation.md) |
| LobsterAI `lobster`、小浣熊 `raccoon`、Loomy `loomy` | 桌面账号、权益与模型能力按各平台实现；[来源与归属](docs/provider-attributions.md) |
| 千问办公 `qwenwork`、MiniMax Code `minimax` | 按账号资格核对目录、用量与调用；服务端自动重置额度不伪装成手动签到 |
| 豆包 `doubao` | 桌面客户端「工作」模式的同源协议，凭据是本机登录态；10 个模型的目录、额度与每日签到独立核对，[接入说明](docs/doubao.md) |
| ZCode `zcode` | 标准代理、本机登录与精确目录；可选代理需单独准备，[接入说明](docs/zcode.md) |
| BigModel `bigmodel`、NVIDIA NIM `nvidia` | 官方 API、私有 Key 与额度来源；[BigModel](docs/bigmodel.md)、[NVIDIA](docs/nvidia-source-notes.md) |
| Antigravity `antigravity` | 明确的本机 loopback 桥接；独立桥和登录不随网关打包，[说明](docs/antigravity.md) |
| OpenCode Zen `opencode` | 官方 CLI 的免费文本桥与当前目录，[纯文本契约](docs/opencode.md) |
| 固定官方 API 注册表 `freeapi` | 例如 Cloudflare、OpenRouter、SiliconFlow；按平台注册条件配置自己的 Key，不接任意中转 URL，[免费平台](docs/free-providers.md)与[Key 录入](docs/free-provider-key.md) |
| 即梦、可灵、小云雀、海螺、Liblib Art、Vidu、PixVerse | 每日积分/权益的独立领取适配，不作为自动生成图像或视频的承诺，[视频每日权益](docs/video-daily.md) |

平台注册、免费资格、目录可见、余额读取、签到、推理、SSE 与工具闭环分别判断。当前状态以你的账号和官方响应为准，不按注册条目数量推导“全部可用”。

### 免费平台入口：直接填 Key，再选可导入模型

在 **模型路由 → 免费平台入口** 选择平台和本机账号 ID，填写默认遮挡的 API Key；需要时可切换显示/隐藏。Cloudflare 等平台还要填写对应附加字段，例如 Account ID。现有旧版私有 JSON 文件引用继续兼容，不需要把已经正常工作的账号重新添加一次。

提交时会核对本次目录和选择的模型，保存账号隔离的私有凭据文件，普通配置只保留引用。然后检查返回状态：Key 已录入、目录验证通过、真实聊天成功是三个不同结果。鉴权拒绝、网络失败或缺少凭据的账号保留待配置/停用状态，不显示为已连通。

“免费平台”清单说明已有注册适配、接入条件与来源，不承诺你已获得当前免费资格，也不代表每个平台都有自动签到。先看所选平台说明、额度单位和模型目录，再决定是否导入；不接收任意第三方中转站 URL。详见 [直接 API Key 录入](docs/free-provider-key.md)。

## 账号备份与模型发布，别混淆

| 操作 | 实际效果 |
|---|---|
| **导入 / 导出账号** | WB JSON、ZIP 或兼容 `switch-json` 的登录快照交换。先预览、选条目、确认提交；导出会生成含登录数据的备份文件 |
| **导入模型 / 发布模型** | 启用选定路由，使其出现在调用端的模型列表，不导入账号凭据 |
| **“导出选中模型” / 移出模型** | 既有按钮名指取消模型导入、停用选定路由，**不生成账号或模型备份文件** |
| **停用账号 / 暂停积分调用** | 控制账号或 WB 推理候选，不等同于删除凭据、移出模型、停止排程或取消已运行任务 |
| **轮换 / 接力** | 轮换影响下一次候选偏好；接力处理同一请求交付前的兼容供给故障 |

账号导出物包含真实凭据，应只保存在自己的私密备份位置；普通预览与账号列表的脱敏展示不代表导出文件也已脱敏。详见 [WB 账号交换](docs/WB_ACCOUNT_TRANSFER.md)、[轮换](docs/WB_ROTATION.md)和[同模型接力](docs/model-relay.md)。

## 账号导入、导出与整理

旧版仅保存 Access Token 的账号也支持三种格式导出与重新导入；缺失的 Refresh Token 保持为空，不伪造续期能力。预览会标注访问态账号，到期后需要重新登录。

完整格式与 API 见 [WB 账号交换手册](docs/WB_ACCOUNT_TRANSFER.md)。WB 帐号池顶部固定有“导入账号”“导出账号”“轮换设置”，每号“更多操作”有“修改名称 / 备注”“导出此号”；原管理入口继续处理添加登录、保存当前客户端和本地显示名/备注，保持原来的身份、积分、任务与会话管理。

### 导入的操作顺序

1. 选择一个或多个 `.json` / `.zip`；先做只读预览。
2. 核对国内/国际版、稳定 UID、有效期、格式问题与重复项。
3. 选择导入条目，决定“跳过已有”还是“替换已有登录态”，再提交。
4. 查看新增、替换、跳过及逐项回执；之后按需刷新身份和积分。

支持附件类 `account` / `auth` JSON（单对象、对象数组或带 `schemaVersion:1` 的 `workbuddy-auths` 包），以及 workbuddy-switch 原始明文扁平数组；ZIP 可装多个账号 JSON。预览不返回 token，也不执行登录续期、签到或生成。JSON 中的昵称不是网关稳定 ID，文件名也不作为身份依据。

```json
{
  "account": {"uid":"SAMPLE_UID","enterpriseId":"SAMPLE_ENTERPRISE","nickname":"SAMPLE 工作号"},
  "auth": {"accessToken":"SAMPLE_ACCESS_TOKEN","refreshToken":"SAMPLE_REFRESH_TOKEN","expiresAt":1893456000000,"domain":"www.workbuddy.cn"},
  "gateway": {"label":"SAMPLE 国内号","notes":"SAMPLE 本地备注","inferenceEnabled":true}
}
```

身份按**版本 + UID**去重，默认跳过已有；显式替换只更新对应主体的已保存凭据，不覆盖原账号 ID、显示名、备注、整体启用、积分调用开关、任务和路由策略。导入的账号会自动加入所有开启中的同版账号池，明确关闭的池与停用路由保持原样。新增账号按保存回执建立，不用文件内任意路径决定本机落盘位置。

### 导出与本地整理

导出选择当前浏览账号、全部或明确多选账号，保存为兼容 JSON、逐账号 ZIP 或 workbuddy-switch JSON（`switch-json`）；格式与导入相对应，包含实际登录数据，而日常 summary/details 仍隐藏 token。把导出物留在本机私密备份目录；公开仓库只包含 SAMPLE 格式示例，不包含个人账号包、账号清单、密钥或压缩包。

显示名与备注仅影响本机识别，不修改官方 UID、登录地区或路由 ID。备注空串表示清空；账号详情继续显示身份、登录期限、封禁依据、积分包与任务。预览、保存、官方认证有效与真实推理是不同验收步骤，不把成功解析文件描述为模型已经可用。

选择格式时可按用途决定：

| 格式 | 适合什么场景 | 重新导入时 |
|---|---|---|
| 兼容 JSON | 少量账号交换，直接检查 `account / auth / gateway` 结构 | 可识别身份、登录态与本网关名称/备注字段 |
| ZIP | 多账号备份，逐账号 JSON 放在同一包 | 先预览包内有效项，再选要提交的账号 |
| workbuddy-switch JSON | 与参考项目的明文扁平数组互通 | 按 UID 与 CN/AI 归属识别，不沿用外部 ID 覆盖本网关槽位 |

实际操作：先选当前账号、全部或明确多选，再选格式与保存位置。保存后可用“导入账号”打开该文件做只读预览，核对账号数量和版本，随后关闭预览即可；无需为了验证文件而再次提交。导出只读取已保存快照，不为备份额外续期。

想整理昵称时，在该账号的 **更多操作 → 修改名称 / 备注** 中保存。适合标记工作号、备用号等本机用途；对外路由和官方身份仍保持原样。把账号移出调用候选用“停用该账号”，把模型移出发布列表到模型页操作，两者不要混用。

### 管理接口速查

| 接口 | 用途 |
|---|---|
| `POST /admin/workbuddy/accounts/import/preview` | 只读解析与去重预览 |
| `POST /admin/workbuddy/accounts/import/commit` | 按选择和策略提交 |
| `POST /admin/workbuddy/accounts/export` | 返回所选账号 JSON/ZIP 的 base64 内容 |
| `POST /admin/workbuddy/accounts/ACCOUNT/profile` | 保存显示名和备注 |
| `POST /admin/workbuddy/accounts/ACCOUNT/inference` | 仅暂停/恢复积分调用 |

全部使用 `adminKey`。普通管理 HTTP 请求为 4 MiB；账号导入入口为 base64 / JSON 转义提供 16 MiB 包装正文上限，解码后的原始文件合计仍为 4 MiB，另有单 JSON、账号与解压限制，见完整手册。导出响应含登录数据，客户端直接保存文件，不把响应正文写入反馈日志。

## 账号自动轮换

轮换默认关闭，在 [WB 轮换手册](docs/WB_ROTATION.md) 中配置目标、策略、频率、冷却、紧迫窗口、差异阈值和最小剩余积分。设置、预览、实际评估与提交回执分别展示。

| 选择 | 含义 |
|---|---|
| 到期优先 `expiry` | 有效包中剩余积分的最早到期更紧迫者优先 |
| 顺序轮换 `round_robin` | 在有效候选中按稳定顺序前进 |
| 网关 `gateway` | 只改同版同型号 WB 池下一请求偏好 |
| CodeBuddy CLI `codebuddy-cli` | 为空闲 CLI 的后续启动准备身份 |
| 两者 `both` | 两个目标分别核对并报告结果 |

整体停用、暂停积分调用、封禁、凭据/余额不满足条件、过期或未知的账号退出轮换候选。冷却和到期差异门槛用于避免抖动，不跨国内/国际版或型号替换。网关更新后不打断已经开始的生成，不重放工具，不改模型 ID/输入历史/预算。

CLI 检测到心跳新鲜的会话或明确运行进程时推迟，不关闭用户 CLI 或重启客户端。配置写入前保留原件，地区、已有 helper/环境覆盖与凭据条件分别核对；运行中进程仍持有自己的旧 token，写盘不当成该进程实时换号。

自动轮换不等于故障接力：前者按策略选择**下一次**，后者在同一请求交付前按明确故障分类选择兼容备用；两者都遵守账号积分开关。自动签到和真实任务有独立开关/幂等账本，不随轮换停止。

首次配置时，先保持开关关闭，选版本、目标与策略并保存；点“预览候选”检查被选和被排除账号，再按需点“立即评估”。立即评估使用已保存策略尝试提交，不发模型生成，也不会自动把轮换开关打开。`both` 的两个目标可能一个成功、一个推迟，要分别读回执。开启周期轮换后，可随时关闭，账号及历史保留。

```json
{"enabled":false,"target":"gateway","strategy":"expiry","intervalMinutes":5,"cooldownMinutes":120,"minUrgencyHours":72,"minRemainingCredits":0,"minGapHours":6,"edition":"cn"}
```

`GET /admin/workbuddy/rotation` 返回设置、状态与预览；`POST` 同路径保存平铺设置；`POST /admin/workbuddy/rotation/evaluate` 默认 `{"dryRun":true}` 只预览，`dryRun:false` 才尝试按策略提交。开关开启与实际切换成功分别检查，不用 HTTP 200 代替逐目标回执。

## 同模型自动接力

```json
{
  "modelRelay": {
    "enabled": true,
    "reservePercent": 10,
    "reserveCredits": 100,
    "partitions": { "workbuddy": true, "other": true }
  }
}
```

- **WB 分区**：WB 模型只接 WB 账号。
- **其他分区**：非 WB 供应之间按同款同版本接力，排除 WB。
- 全局开关、分区开关与单路由 `relay:false` 分别生效。
- 精确型号/版本匹配，Flash、Pro 和其他版本不互换。
- 保留客户端模型 ID、消息历史、工具定义/回执和输出预算，不删历史制造成功。
- 未知余额不填零，积分阈值不与现金比较；停用账号、封禁账号与停用路由不自动恢复。

额度低/耗尽、限流、认证拒绝、目录缺失和通道故障分别分类。候选需满足实际上下文、工具、图片与输出能力；能力不兼容不应写成硬额度耗尽。主供应能力广播与备用筛选分开，备用窗口较小不应压低主供应声明。

直接 SSE 已交付内容后不重放请求。接力模式采用有界完整响应缓冲，所以首批可见输出可能晚于上游首包；正文、推理和工具增量刷新进度计时。取消优先，已交付后不重放。

**单一重试所有权**：网关在本次总期限内管理候选接力与有依据的恢复；配套 DSH/Hermes 适配收到 `gatewayManagedRetry` 标记的终局错误后，不再从头执行整个池。Hermes 还需核对其实际流式执行点适配版本，单填 Provider 配置不代替该项集成。`relayFailure.root` 保留原供给 typed 根因，`last`、`skippedCount` 与 `attemptCount` 说明后续经过；后备容量错误不覆盖原认证、限流或上游故障。HTTP 429 / `6004` 长窗口限流与积分余额分开。

活动详情将候选跳过、真实派发、传输恢复与最终请求结果分开显示，不用“跳过了多个候选”冒充“上游失败了多次”。见 [可靠性契约](docs/reliability.md)、[接力说明](docs/model-relay.md) 与 [API 契约](docs/api.md)。

接力发生在同一请求内容交付前，按明确错误、可用额度和兼容供给顺序选择目标，不是把整个模型池无差别重试。WB 模型只接 WB，并保留版本、型号、上下文、工具集合、输入历史与显式预算；其他分区独立处理。已产生正文、推理或工具调用之后不整体重放。账号轮换则影响下一次候选偏好，不代表当前请求已实时换号。策略、候选跳过与真实尝试的区别见[同模型接力](docs/model-relay.md)、[可用性](docs/relay-availability.md)和[思考档位](docs/relay-reasoning.md)。

## ZCode 标准代理接入

ZCode 可选用本机完整标准代理链路，保留原 DSH 的工具选择、执行和结果回填，不替换成 ZCode Agent。当前账号权益目录中的 **`glm-5.3` 与 `glm-5.3-flash` 两款模型均已在原 DSH 完成真实 `read` → 工具结果回填 → 最终正文验收**，保留 **331 个工具、128000 输出预算**；Default 选择在这次网关请求中实际使用 `max`。型号清单以账号当前目录为准，上游兼容映射表不代表账号获得了其中全部模型。

```powershell
node scripts/setup-zcode-standard-proxy.mjs --config config.local.json --app-version 3.16.3 --bun BUN_EXE
```

将 `BUN_EXE` 换成实际 Bun 可执行文件，`--app-version` 与已安装 ZCode 客户端版本一致。脚本固定安装上游版本到网关数据目录，动态生成本机私有密钥；安装本身不发送模型请求、不领取额度。需要同步多个网关代码副本时可重复指定 `--target-root GATEWAY_ROOT`，离线复用固定提交可用 `--source PINNED_CHECKOUT`。

**DSH 私有 worker 与桌面/CLI HTTP 后台是不同进程，更新后分别重载。** 只重载其中一个，另一个仍可能执行旧直连代码。代理按需隐藏启动；3012 保留原始上游 HTTP/业务码并触发同账号本地冷却，不自动重发，本地冷却期限不是官方解封时间。完整安装、验收、诊断与回滚见 [ZCode 接入](docs/zcode.md)。

## CodeArts 模型接入

使用已登录的 CodeArts Agent 账号，在模型路由中读取该供给目录并导入所需型号。当前验证合同覆盖 GLM-5.2、Qwen3-VL-235B、kimi-k2.6-vl、openpangu-2.0-flash/pro、glm-5.3、glm-5.2-sft-harmony、deepseek-v4.1-flash、kimi-k3 共 9 型号；未来新增型号仍需逐项验证。

网关保留独立聊天与工具回填关联，并向 DSH 首包传递模型专属的上下文和默认输出预算；不削减工具集、不静默裁剪显式预算。更新后分别确认 DSH worker 和桌面 HTTP 后台已载入新代码，再刷新模型目录。

**验证层级分开看**：9 型号正式四链路测试为 36/36，两款 VL 图片测试通过；原 DSH 保留全部 331 工具的真实读取/回填/最终正文闭环为 9/9。Kimi-K3 已通过保留全部参数约束的无引用紧凑化完成完整闭环；简单工具体检与完整客户端验收仍分别记录。容量标记为本地 configured_limit，不冒充官方声明或已验证最大输出长度。

接入与错误分类见[CodeArts 适配说明](docs/provider-codearts.md)；逐型号容量、实测快照及尚未通过项见[CodeArts 验证快照](docs/codearts-validation.md)。

每日签到按官方当前有效活动读取 `campaignId` 和奖励数量，不把历史固定金额写死为每日承诺。新活动使用独立活动账本键；上一活动已结算不阻断新活动，已提交未确认的旧活动仍只读核验。`CLAIMED` 先补确认再回读 `CONFIRMED` / `CONSUMED`，未知提交不盲目重发。当前官方返回的金额就是当次展示依据（例如 100），不是固定 1000。

## OpenCode 免费模型接入

OpenCode 走 **已安装的官方 CLI / 本机服务**，不是把桌面 OAuth 令牌直接发往公共免费推理 URL。网关读取官方服务状态并验证认证后的本机 API；服务未就绪时调用官方 `service start`，重新发现端口后再调用。首次官方登录仍需在 OpenCode 完成。免费目录从官方本机服务实时读取，仅选择 `providerID:opencode` 的 `-free` 条目，模型下线或改名按本轮目录处理。

1. **安装并登录 OpenCode 官方桌面版。** 保留其登录数据库与本机服务配置；当前自动冷启动使用 Windows 标准安装位置的 `opencode-cli.exe`。
2. **保存 OpenCode 账号与上游。** 使用 `opencode` 类型和本机回环地址，凭据读取本机登录态；字段片段与路径含义见 [详细接入文档](docs/opencode.md)。
3. **打开全部模型目录，先核验再按需导入。** 目录出现、余额有值和模型调用成功是不同结果。未导入模型可用 `scope:models` 精确测试，不为体检擅自改变导入开关。
4. **普通与 SSE 都看最新记录。** OpenCode 每个体检阶段有界 120 秒；超时或上游错误保留具体阶段和原因。“对话已验证”只代表普通 + SSE 通过且工具未声明。
5. **客户端从最小纯文本请求开始。** 当前桥接只接单条 `user` 字符串消息；不要附显式输出预算、采样参数或外部工具/图片。需要完整历史、工具或预算的原始请求保持原样，由兼容同款供应处理或返回 typed 不兼容结果，不静默删字段制造成功。

OpenCode 当前声明 `tools:false`、`multimodal:false`，不把官方 Agent 自带工具等同于调用端工具透传。SSE 是官方完整回答组装后再映射为单块输出及 `[DONE]`，不是逐 Token 原生直通；等待首块要同时核对客户端与网关总期限。

**可选专用连接**：上游可通过 `networkProfile` 引用本机私有配置，按需启动独立连接进程与独立官方服务；它不改变用户全局代理、官方共享服务配置或其他客户端网络。未设置时沿用默认官方服务发现路径，不把专用连接当作默认必装组件。凭据、节点配置与完整控制口令只留本机；示例和错误分层见 [OpenCode 免费文本桥](docs/opencode.md)。

免费请求剩余数是本机数据库用量结合社区日上限估算，**不是官方实时剩余 API**；Zen 付费余额单独展示。官方免费资格、限流和可用性以实际回执为准，不把估算次数当成成功承诺。

## OpenAI 兼容客户端接入

| 字段 | 值 |
|---|---|
| Base URL | `http://127.0.0.1:19421/v1`，包含 `/v1` |
| API Key | 本机 `api-keys.json` 的 `apiKey` |
| Model | `/v1/models` 返回的启用路由 ID，含斜杠原样填写 |

`TOKEN` 是占位符，实际密钥从本机读取，不提交源码/反馈日志。

```powershell
$Headers = @{ Authorization = 'Bearer TOKEN' }
Invoke-RestMethod 'http://127.0.0.1:19421/v1/models' -Headers $Headers
$Body = @{
  model = 'UPSTREAM/MODEL'
  messages = @(@{role='user'; content='只回复连接正常'})
  stream = $false
} | ConvertTo-Json -Depth 20
Invoke-RestMethod 'http://127.0.0.1:19421/v1/chat/completions' `
  -Method Post -Headers $Headers -ContentType 'application/json' -Body $Body
```

换成真实路由。模型调用用 `apiKey`，管理面用 `adminKey`，二者不互换。验证顺序：健康 → 目录 → 普通请求 → SSE → 工具请求/结果回传 → 客户端真实任务。目录可见或“测试连接”成功不等于工具闭环。

FleshOut 等支持自定义 OpenAI 端点的客户端无需修改程序。同步客户端数据库时先备份整库并保留原默认模型。见 [OpenAI 客户端](docs/openai-clients.md) 与 [FleshOut 同步](docs/fleshout-sync.md)。

这里的兼容入口以 Chat Completions 为准。目录中的向量、图像等类型不代表统一实现了对应生成端点，也不把 `/v1/responses` 当作 `/v1/chat/completions` 的同义地址。客户端应选择与实际接口一致的模式。

FleshOut 的托管同步脚本用于维护已有托管行，默认只预览，显式 `--apply` 加上预览的指纹才提交。它不新增模型、不修改非托管模型或写作数据；修正输出预算和显式清理过时托管项，与在客户端手工新增连接是不同操作。

客户端使用本实例 `/v1` 地址与推理 `apiKey`，模型列表来自 `GET /v1/models`，普通聊天和 SSE 使用 `POST /v1/chat/completions`。鉴权形状为 `Authorization: Bearer TOKEN`，这里的 TOKEN 是占位符；管理 `adminKey` 与推理密钥分开。模型名填完整路由 ID，不用中文显示名代替。首次先验证一条所需路由，再按用途验证工具调用、工具执行回填与最终回复；具体示例及差异见[通用客户端](docs/openai-clients.md)。

## DSH 与 Hermes 接入

### DSH bundle

```powershell
Set-Location C:\Gateway
$env:AI_CREDIT_NODE = (Get-Command node).Source
node scripts/install-dsh.mjs --config C:\Gateway\config.local.json
```

脚本定位 Desktop CLI，备份实际 `desktop` profile，添加 bundle 并同步代码，记录在数据目录 `dsh-install/`。不自动重启 DSH；worker 使用独立 Node，Windows 推荐已验证的 22.23.3，不将 Electron 当 Node，也不改 DSH 宿主的运行时。

peers 范围见 [package.json](package.json)，安装/回滚见 [DSH](docs/dsh.md)，预算与重试见 [DSH 请求策略](docs/dsh-request-policy.md)。保留已有 profile、默认模型与其他插件。

安装后，在 DSH 的模型选择器找到 `ai-credit` 发布的路由。导入变化后先让模型列表同步；若 DSH 仍载着旧模块，等当前任务结束后用模型页“重启 DSH”重新加载。这个按钮会退出客户端，不在运行中的长任务上直接使用。DSH 的私有 worker 与主网关有各自进程，不能只凭主网关版本推断当前 worker 已更新。

### Hermes 命名 Provider

```yaml
providers:
  ai-credit:
    name: AI积分网关
    base_url: http://127.0.0.1:19421/v1
    api_mode: chat_completions
    discover_models: true
    key_cmd: '"C:/Tools/node/node.exe" "C:/Gateway/scripts/hermes-key.mjs" "C:/Gateway/data/api-keys.json"'
    extra_body:
      reasoning_effort: null
```

换成实际 Node、脚本和数据目录。`key_cmd` 只读取 `apiKey`，通过标准输出交 Hermes，不写 YAML；不要把 helper 输出复制到日志。

`discover_models:true` 获取启用路由。示例 `extra_body.reasoning_effort:null` 清除 Hermes 统一档位，由网关/上游默认处理，不等于逐平台透传全部菜单档位。显式档位需核对最终序列化请求，避免 `extra_body` 覆盖预期值。Hermes 无需 DSH 插件。见 [Hermes 配置/回滚](docs/hermes.md)。

接入后先刷新 Hermes 模型目录，选择完整路由 ID，完成普通回答和本地工具闭环。保留原默认 Provider，确认新入口可用后再按你的偏好切默认；无需为了接网关删除已有直连账号。

Hermes 模型菜单的 `WB国内 / WB国际 / OpenCode` 等**显示前缀**属于可选配套 UI 补丁，不是所有 Hermes 安装默认已有；适用版本、原文件校验和安装/回滚见 [配套补丁说明](integrations/hermes/ui-model-prefix.md)。前缀只帮助识别入口，不修改真实模型 ID、默认 Provider 或供给证明；同一显示名经哪一个账号/平台回答，仍查网关活动里的实际供给。

DSH 通过 bundle 和 `ai-credit` Provider 接入，`discover_models` 控制模型发现；既有 profile、默认模型和工具配置按你的选择保留。Hermes 使用独立命名 Provider，按文档设置 `key_cmd` 等取钥方式，不覆盖其他厂商 helper。两者都需要核对正确实例、固定端口、路由和密钥，配置写入、服务健康与真实任务闭环分别验证。安装、预算、客户端重载与回滚见 [DSH](docs/dsh.md)、[DSH 请求策略](docs/dsh-request-policy.md)及 [Hermes](docs/hermes.md)。

## 上下文、工具、推理与超时

保留消息历史、工具 schema、调用 ID/回执、客户端模型 ID 与显式输出预算。能力不匹配时给具体错误或跳过候选，不静默删工具/历史/输出预算。声明窗口、实际输入 Token、请求体字节与最大输出 Token 是不同指标。

DSH 没有显式指定输出预算时，适配器优先使用该型号声明的 `defaultMaxTokens`；该字段缺省时，使用同一路由当前目录中的正整数 `maxTokens` 作为本地默认值，并在首包同步传递。不同供应池分别计算，不借用同名模型在其他注册表中的预算。显式为空或无效的默认值、未知上限仍保持未知；本地默认值不代表实测最大输出。调用方显式给出的 `maxTokens` 保持原样，超出真实供应能力时仍由原能力检查返回具体错误，而不是悄悄夹紧请求。目录刷新后重新计算未来请求的默认值，已准备的请求快照保持。

### 原生目录参数

Trae 的展示目录与实际 chat 通道分别核验；输出上限只采用精确匹配的原生 wire 配置，不把上下文选择器当输出预算，也不替缺失通道补造参数。Qoder 原生 `context_config` / `thinking_config` 以带来源的 `qoderNativeParameters` 保留；这些选项与实际输入上限、通用 OpenAI 控制字段分开，未验证的请求映射标记为 `wireVerified:false`。缺失输入容量的型号仍保持不可调用，配置默认输出值不冒充官方上限。详见 [目录参数与验证](docs/model-directory.md) 和 [Qoder 官方模型选择策略](https://docs.qoder.com/cli/sdk/model-policy)。

Qoder 请求按原生 `parameters` 信封传递输出预算，以及调用方明确指定的思考档、采样和已声明的上下文选项；上下文选择器不改写模型实际输入上限。SSE 同时区分传输 HTTP 与内层 `statusCodeValue`，保留有界、脱敏的失败原因和状态，不再把内层拒绝一律折叠成无原因的流错误。兼容原生 finish、空控制帧及已有实际模型内容后的 EOF；控制帧、目录可见和离线回归都不算模型回复或账号权益证明。

Lobster 缺省的输入容量按精确型号分别保留来源：既有六项来自原客户端 registry；`qwen3.5-plus-2026-04-20` 采用制造商对同一快照的 1,000,000 tokens 声明，并标记 `manufacturer_documentation`，不冒充 Lobster 官方通道声明。官方有效容量优先，显式异常值不套用回退，其他型号不借用该容量；输出预算、权益和工具声明不随此改变。见 [精确来源说明](docs/lobster-qwen-manufacturer-context.md)。

当前 Qoder 协议兼容基线与已核验原客户端 `1.1.75-hotfix.1` 对齐，同步使用在 `Cosy-Version`、COSY payload 和签名 body 的版本字段；身份、签名算法、协议 v1/v3 与调用方参数保持。版本对齐本身不作为型号已接通的证据。

Qoder 对显式 `message` JSON 链保留有界内层业务码和有限排队字段，避免把所有外层 403 直接等同于余额不足；最多解析四层，每段 UTF-8 不超过 4096 字节，不记录原始消息。此诊断不自动启用轮询、重放或账户切换；只有实际取得内层码后才判断相应条件。参考 [Qoder 官方队列状态说明](https://docs.qoder.com/cli/sdk/references-typescript#sdkmodelqueuestatusmessage)。

Qoder 在已接纳请求收到结构化 `10605` 且尚未交付任何正文或 usage 时，按原生队列状态等待，并最多恢复一次相同模型与语义内容的请求；按原生规则刷新 request_id/chat_record_id 并重新签名，保持原 request_set_id、session_id、消息、工具、预算和凭据。等待不延长原总截止，取消和目标配置变更会终止恢复；仅队列等待期间暂停供应 idle 计时，出队后恢复。客户端仍只发一次请求，实际供应 POST、队列 GET、恢复次数和等待时间分别记账，不把排队当回复，也不自动切换账户。

Lobster 的 `glm-5v-turbo` 缺省容量另采用 Hermes 精确客户端 registry 的 `202752`，标记 `client_model_registry`，不将其称为厂家或 Lobster 通道声明；既有 Qwen 制造商来源及六项 native 来源保持独立。见 [来源说明](docs/lobster-glm5v-client-registry-context.md)。

Buddy HTTP 拒绝会在错误文本保留有界数字 `businessCode`，方便区分参数错误和其他服务端拒绝；不复制上游原始消息、请求或凭据。诊断数字与已知策略码分开，未知码继续标未知，不据此新增重试、用量或订阅判断。

连通性检查先对精确供应、精确型号发送一条无工具短消息，分别记录 DSH 与 Hermes 的非空回复、错误、耗时和实际供给账本。随后再检查简单工具闭环及完整原生工具配置，三个层级分开统计。某个型号的套餐门禁不等于整个账号池资源耗尽；未提交、实际失败和已通过保留各自状态。

### 工具闭环

1. 客户端发送工具定义与消息。
2. 模型返回结构化 `tool_calls`。
3. 客户端实际执行工具。
4. 客户端以原 `tool_call_id` 回传结果。
5. 模型依据结果完成回答。

五步完成才算闭环。请求诊断台的“携带工具/文件上下文”不冒充已执行操作。

### 接力时，思考强度怎么处理

“模型会推理”和“用户能选推理档位”是两回事。发生同模型换供给时，网关按实际目标声明转换控制，不把所有平台都强行写成 `max`：

| 来源与目标 | 处理方式 |
|---|---|
| 来源选了强度，目标没有可选档位 | 移除目标不支持的控制字段，由该目标自身推理行为处理 |
| 来源无可选档位，目标有档位 | 取目标实际声明的最高档；最高名称可能是 `high` 或 `xhigh`，不一定是 `max` |
| 两边都有档位 | 尽量保留合法显式意图，按目标声明映射；上限以目标真实能力为准 |
| 目标只声明思考开关，或能力未知 | 按真实开关处理，或不添加未声明参数；不虚构强度 |

转换只发生在请求控制副本，消息、工具参数、调用 ID、结果和输出预算保持不变。普通未接力调用保留原行为。遇到档位错误时，先核对调用端实际发送字段和目标元数据；不要用另一款模型或缩减历史来掩盖。完整规则见 [思考档位转换](docs/relay-reasoning.md)。

### 三类时间预算

| 层 | 作用 |
|---|---|
| 调用端 | DSH/Hermes/客户端首包、整轮、取消与重试 |
| 网关 HTTP | `server.requestTimeoutMs` 或精确路由 `modelRequestTimeouts` |
| 供给有效进展 | 默认约 30 秒无进展超时，正文/推理/工具增量刷新计时 |

HTTP 默认 180000ms，允许 1000–1200000ms。接力缓冲时可见首包较晚不等于上游没进展；OpenCode 这类完整回答桥自身有 120 秒生成期限；若启用接力，还要遵守供给无进展与剩余总预算，不能把桥接期限当成客户端和各层预算均已自动延长。连接/TLS、响应头、首个语义输出、持续生成空闲和整轮截止分别判断，SSE 心跳不等于生成进展。延长客户端超时不会修复认证、能力或额度错误，接力共用剩余总预算。详见 [可靠性说明](docs/reliability.md)。

```json
{
  "server": {
    "host": "127.0.0.1",
    "port": 19421,
    "requestTimeoutMs": 180000,
    "modelRequestTimeouts": { "UPSTREAM/MODEL": 600000 },
    "bodyLimitBytes": 67108864
  }
}
```

这是字段片段，不是完整配置。映射键精确匹配路由；改名同步改键。聊天正文默认 64 MiB，普通管理正文固定 4 MiB；WB 账号导入有独立 16 MiB 包装上限、原始文件合计仍 4 MiB。体积超限与模型上下文超限分开。见 [API](docs/api.md)。

上下文窗口、默认输出预算、HTTP 请求体字节和端到端时间截止是不同约束。`bodyLimitBytes` 不是 token 上限；`modelRequestTimeouts` 是精确路由预算，不等于所有平台官方期限。模型元数据保留官方、本地配置和观察来源，不静默压缩输入或降低显式输出。工具支持也要验证实际声明、执行和回填，目录上的标签不是完整客户端验收。重试由单一层拥有，接力时保留兼容请求；详见[可靠性](docs/reliability.md)、[目录](docs/model-directory.md)和[流清理](docs/runtime-reliability.md)。

## 七视频平台每日积分

Vidu、PixVerse、即梦 Jimeng、可灵 Kling、小云雀、海螺、Liblib 使用独立的 **只签到账号**。账号可读取余额、核对当日权益并执行固定的 `daily-checkin`；不创建视频模型、upstream 或反代路由，不生成视频，也不因刷新页面消耗生成积分。豆包不属于此入口。

### 卡片、Logo 与官网入口

- 七个平台卡片左上角使用各自官网提供的 Logo；Logo 文件随桌面安装保存，显示时不临时联网。
- 底部操作顺序为 **重新核验 → 进入 → 额度明细**。**进入** 通过 Microsoft Edge 打开当前账号对应的官网，国内站与国际站依据已核验的登录来源区分；此按钮只打开官网，不触发签到或生成。
- **重新核验** 重新读取官方状态及同一主体、同一权益日的有效回执，不把现有余额当作今日领取证明；**额度明细** 展示余额、权益状态、核验时间、原因和下一权益窗口。

| 卡片状态 | 含义 | 是否计作本轮自动新增 |
|---|---|---|
| 今日已签到 | 当前权益日的官方记录确认已领，包括此前由用户手动完成的签到 | 否；只有本次真实动作和新增官方回执才计入 |
| 今日已核验 · 0 新增 | 官方当日领取返回 0，或同日零回执仍有效 | 否 |
| 当前无每日领取资格 | 当前官网账号或站点没有已验证的每日领取资格 | 否，不显示为待领取 |
| 待领取 | 官方明确确认当前任务可领取，且尚未领取 | 领取后仍须回读确认 |
| 签到待核验 / 核验失败 | 当前证据不足、登录过期、网络错误或来源变化 | 否 |

`checkedIn` 保留 true / false / null 三态；未知、官方零回执和资格不适用不折算成 false。零回执只表示本次没有新积分，不等同于收到正数奖励。

### 首次连接与日常自动运行

首次需要连接一次当前已登录的官网会话。导入服务仅监听 `127.0.0.1`，导入需本机页面与扩展分别确认；会话由 Windows 当前用户 DPAPI 加密保存。导入窗口会过期且单次使用，扩展不是常驻签到执行器；重新绑定仍须核验官方同一账号，不把其他账号的缓存挪给当前账号。

日常由网关后台直接访问官网协议，**不要求打开 Edge、其他浏览器、导入扩展或无头浏览器**。自动运行仍以电脑开机且网关后台运行、网络可用、加密会话有效、官方当前存在领取资格为前提。关闭窗口到托盘不等于退出后台；电脑关机期间不执行请求，恢复运行后由调度器检查已到期任务。

- 使用当前配置中的每日计划与随机延迟，不因添加七站而改写原账号、路由、默认模型或签到时间。
- 调度器约每 30 秒检查到期任务，按账号/主体/任务/权益日保存执行记录、租约和退避。重启后保留记录，睡眠恢复后继续检查已到期项；对已提交但结果未知的动作只读对账，不盲目重复领取。
- PixVerse 按 UTC 日期结算，下一日窗口为北京时间 08:00；其余平台适配器按各自已核定的中国日期窗口处理，不把午夜前的昨日回执当作今日已领。
- 会话过期、资格不符或官方接口变化会呈现明确原因和待恢复状态；浏览器完全退出时的成功运行仅证明独立执行链路，不预先证明下一天必定获得新积分。

### 平台协议与权益边界

| 平台 | 核对与领取规则 |
|---|---|
| Vidu | 余额读取与每日领取分离；官方正数回执才是新增，0 记录为当日已核验、无新增，同日不重放已提交领取 |
| PixVerse | 仅处理官方 DAILY / LOGIN 且已完成的任务；领取应答后必须回读 CLAIMED，普通 HTTP 200 不算到账 |
| 即梦 | 根据同一主体、当日已确认的免费日积分记录核对；余额与既有领取分开，不重放手动已完成项 |
| 可灵 | 按当前站点与账号会员权益核验；不把历史固定“每天 66”文案当作人人均有的资格 |
| 小云雀 | 使用同一主体、当日免费日积分账本核对，不把欢迎礼包或历史余额算成日签到 |
| 海螺 | 区分中国站与国际站；一次性试用、订阅权益与每日领取独立，未核定的每日资格不试领 |
| Liblib | 按实际 Art / TV 来源分流；Art 当日日积分与 LibTV 礼包、欢迎奖励不混合计数 |

预览与追加缺失的七个专用账号：

```powershell
node scripts/setup-video-daily.mjs --config CONFIG_FILE
node scripts/setup-video-daily.mjs --config CONFIG_FILE --apply
```

重复执行不覆盖已有账号，也不创建登录态。具体导入、确认与故障恢复步骤见 [视频平台每日积分](docs/video-daily.md) 和 [独立每日权益协议](docs/video-independent-daily.md)。凭据、Cookie、Token、会话数据库与本机运行回执不进入 GitHub。

## 每日签到与自动刷新

| 展示/状态 | 含义 |
|---|---|
| 每日签到领取 | 需要真实签到/领取，刷新余额不代替领取 |
| 今日签到额度已到账 | 同日有效官方账单确认；旧账单或正余额不算今日已领 |
| 官方每日自动额度 | 服务端自动重置，网关只观察 |
| 自动刷新 | 重新查询状态/余额，查询本身不加积分 |
| `success` | 按平台契约成功，结合回执与确认字段 |
| `already` | 此前已完成，不是又发一次 |
| `observed` | 观察到官方状态，不冒充主动领取 |
| `action_required` | 需要真实操作、登录或未接入执行器 |

排程含启动检查、每日时间、随机延迟与失败重试。幂等按稳定主体、任务、日期/活动窗口去重；HTTP 200 不代表每账号都领到了。完整状态见 [API](docs/api.md)。

### 自动签到的补偿与复核

- **逐账号、逐任务补偿**：临时读取/网络失败按 1、5、15、60 分钟退避，只重查未解决项；`scheduler.retryMinutes` 是普通重试间隔上限。平台明确返回的 `retryAt` 或等待时长优先，后台重启保留下一次重试时间。暂未开放的活动、设备当日占用、明确拒绝和需登录/交互的任务按较低频率复核，不把它们误当作当天全部完成。
- **启动与睡醒恢复**：启动批次也持久化逐项结果，避免随后立即重复整批；电脑睡眠、断网恢复后补查已到期任务。平台明确给出的领取窗口可先于普通排程触发，例如 Qoder 的每日 10:00 窗口；其他平台的常规定时不会因此被跳过。
- **提交与确认分开**：提交前写入 `preparing`，调用领取接口前原子标记 `submitted`，同时使用租约标识防止旧工作进程覆盖新回执。普通奖励接口只有明确停在提交前的中断才恢复写操作，旧版不明 `running` 和已提交超时只读对账；CodeArts 官方已领取待确认状态沿用专用确认流程。明确可重入的日常初始化仅白名单两项：小浣熊 `daily-quota` 的原生 GET 会话链、Loomy `daily-quota` 的幂等 `first-login`；宠物打工及其他奖励 POST 不在例外内。
- **短复核不重发**：领取后最多三次只读核验（立即、再等 0.3 秒、再等 1.2 秒）。响应丢失但官方已到账时自动闭环；官方仍未确认则保留待核验，后续由持久补偿继续对账。只有 `known:true` 且布尔 `claimed:true` 才记录签到成功。
- **凭据与展示不混淆**：WB 签到状态遇明确 401 时，仅尝试一次网关自有登录快照续期并重新读取官方状态；不重放领取 POST。本地“已处理”不再掩盖官方核验失败。Loomy 冷启动仅凭同主体、当日有效官方回执和新鲜余额恢复“每日额度已刷新”，不从余额为正推断签到完成。
- **原生登录更新立即复查**：CodeArts 登录失败退避期间，每 30 秒只读检查原生登录记录的内容版本。有效来源变化后，仅唤醒该失败任务；无关数据库更新不触发领取，读取失败不覆盖旧版本，官方明确要求的等待时间仍优先。
- **按平台执行真实日任务**：LobsterAI 的请求幂等键遵守官方 64 字符上限。小浣熊运行原生 `user_info → setting_info` 初始化，再以当日 `daily_grant` 账单延期确认，读取收入账单并有界分页；一次性桌面登录奖励不是每日签到，账单未完整读完不显示已知未完成。Loomy 只在当日日期、额度字段和新鲜余额匹配后核实登录额度，缺失或畸形回执继续补偿。
- **自动执行与此前已完成分开**：领取记录包含 `trigger / triggerSource`、`operationAttempted`、`automaticOperationConfirmed`、`automaticRewardConfirmed` 和 `benefitOutcome`。自动批次开始前官方已完成，只记 `available_before_run`，不算本次自动操作或新奖励。Loomy 的 `alreadyProcessed` 只用于区分 first-login 新处理／此前已处理，不单独证明每日积分新发放；小浣熊确认的是当日积分有效期延长，不是再发一笔积分。

- **本机身份读取恢复**：Qoder 原生身份 helper 的启动、超时、非零退出及响应格式故障归为本机临时不可用，由任务补偿重读，不误报为官方认证 401；不额外同步启动 helper、不返回过期身份。Trae 会跳过没有 `main.log` 的空日志会话；存在日志但身份仍在初始化时继续等待，不从历史记录任意选择设备。
- **登录态待恢复**：已保存 WB 快照缺少续期凭据、续期凭据被官方拒绝，或 CodeArts 要求重新登录时，先在对应客户端重新登录并更新网关保存的对应账号快照，再手动签到或等待后台补偿。刷新余额不代替重新登录，也不代替领取；错误项不计入签到成功。

每日签到、自动刷新额度、一次性免费计划和 WB 积分任务仍是不同类型；停用积分调用不关闭签到，官方未开放活动也不记为签到成功。后台需要持续运行，任务级补偿状态可在 `/admin/state` 的 `lastRun.tasks` 查看（`attempt`、`retryDue`、`nextClaimAt`、`reason`）。

### 如何确认是后台自动完成

“今日已完成”回答的是当前官方状态，不直接回答是谁完成。到“领取记录”核对本次回执：

| 字段 | 读法 |
|---|---|
| `trigger / triggerSource` | 区分手动调用与后台启动、定时、补偿、登录来源变化触发 |
| `operationAttempted` | 本次是否进入平台操作，而不只是查询已有状态 |
| `automaticOperationConfirmed` | 后台操作是否获得对应官方状态确认 |
| `automaticRewardConfirmed` | 是否另有本次自动新奖励证据；不能仅由余额为正推断 |
| `benefitOutcome=available_before_run` | 批次开始前已完成，手动或其他客户端完成均不会冒记为本次自动领取 |

小浣熊的自动日任务确认当日积分有效期延长，不是重复发放每日额度；Loomy 的 `newly_processed / already_processed` 只描述官方登录初始化，不能单独证明每日积分新到账。代码测试通过、GitHub CI 通过、官方已完成及真正自动新增权益，分别记录。

刷新是查询，签到是领取，任务是完成对应功能；三者分别核对。计划任务、启动检查、WB 自动任务和轮换不共享一个总开关，首次便携配置保持关闭。官方自动重置不记作本机新增领取，既有回执也不当作本轮奖励。活动日、自然日和窗口变化按平台协议处理；后台暂停、关机或未登录时，不按计划时间推定执行。详细回执、重查和无签到/待核验语义见[每日权益](docs/video-daily.md)与[状态说明](docs/points-state-and-window-recovery.md)。

## 额度、用量与活动怎么看

这三个视图回答不同问题：**余额**说明账号目前有多少权益，**用量账本**说明经本网关发起过哪些尝试，**请求诊断台**帮助还原请求的组成与接力过程。

### 看一次调用：先筛选，再打开详情

从非 WB 平台余额卡进入详情，打开调用明细。选择日期范围，按实际模型 ID 和完成/失败/取消/进行中筛选，点 **刷新明细**。需要更早记录时点 **加载更多**；选中一行可读请求 ID、路由、实际账号/上游、尝试序号、普通或流式、工具标记、耗时、首字与用量。

**导出已加载明细**只把当前已经加载到表格的行保存为 CSV，不自动导出筛选范围内尚未加载的全部记录。想保留更多行，先加载更多再导出。WB 账号也可按管理 API 的 `accountId` 查询同一用量账本，字段与分页契约见 [用量说明](docs/usage.md)。

同一次客户端请求可能留下多次上游尝试。用 `requestId` 与 `attempt` 对照，不把接力后的最终成功当成所有失败尝试都没有消耗。`running` 也可能是进程异常后尚未收尾的历史记录，不等于请求还在正常输出。

### 数字旁边的来源比数字本身更重要

| 你看到的值 | 正确读法 |
|---|---|
| 上游输入/输出/缓存/推理 Token | 按上游明确返回计数；没返回就保持未知 |
| 积分或金额为 `null` / 未返回 | 没有精确扣费证据，不是免费或扣费为零 |
| 官方明确返回 `0` | 该字段的真实零值，与未知不同 |
| 两次余额核验差额 | 账号在这段时间的净变化，可能混合领取、到期及其他客户端消费 |
| 官方速率/日请求策略上限 | 政策或窗口观测，不当作账号此刻剩余 |
| 请求诊断台输入组成、字符估算 | 请求体积参考，不是官方计费 Token，也不证明客户端做过压缩 |

积分、现金、Token、次数、百分比和不同时间窗口各自展示，不跨单位相加。旧版本没有记录的历史和绕过网关的调用，不会被账本补造出来。

### 体检与正常调用分开看

模型体检按普通、流式、工具、回传分阶段保存结果、原因与时间；正常请求则按实际供给记账。体检使用独立来源，不让备用接力的成功覆盖被测平台失败。查看“全部通过”时还要看最近测试时间和账号/型号，旧结果不保证此刻额度、登录或上游服务仍然正常。

## 常用工作流

### 今天只想领取，再检查余额

点“全部账号签到” → 打开“领取记录”核对各账号结果 → 刷新余额 → WB 另到帐号池看今日签到和积分包。官方自动重置额度的平台会显示观察结果，不必反复点签到期待再次增加。

### 加一个 WB 账号，不改现有模型选择

添加登录、保存当前客户端账号或导入备份 → 核对版本/UID → 刷新身份与积分 → 修改名称/备注。所有开启中的同版账号池都会自动接纳新号，既有成员的先后次序保留；明确关闭的池和停用路由保持原样。需要新模型时再显式导入，不把账号添加当成已经发布模型。

### 一个模型不稳定，只做定向排查

保留客户端完整路由 ID → 查活动里的实际供给和错误 → 对选中模型做体检 → 按失败阶段处理登录、能力、容量、限流或额度。停用故障账号只影响它的候选资格；修复后重新核对，不靠循环全量测试或改成另一款模型。

### 执行 WB 任务后先离开，回来再核对

进入“积分任务” → 点“执行可自动任务” → 查看后台作业已受理 → 关闭窗口。回来重开窗口接管运行进度；若服务重启或作业已结束，先“重新查询”并读逐项回执。只想停止本批剩余动作时点停止按钮，不重复启动同一操作。

### 想优先用快到期积分，但不打断手头任务

保持轮换关闭 → 选国内/国际版与目标 → 保存策略 → 预览候选和排除原因 → 决定是否立即评估或启用周期轮换。网关目标影响后续请求；CLI 活跃时推迟。正在进行的回答、工具和上下文不迁移。

## 配置参考

完整模板见 [config.example.json](config.example.json)。三层关系：`accounts` 账号 → `upstreams.accountId` 适配器 → `routes.targets` 对外路由。

日常操作优先使用前面的界面入口。下面字段供高级配置、脚本管理和故障核对使用；示例片段不替代完整配置。

<details>
<summary>展开服务、账号、路由、WB 与接力配置字段</summary>

### 服务与排程

| 字段 | 用途 |
|---|---|
| `schemaVersion` | 当前 `1` |
| `dataDir` | 相对路径基于配置所在目录，不基于终端 cwd |
| `server.host` / `port` | 默认 `127.0.0.1:19421` |
| `server.allowRemote` | 非 loopback 需显式开启，默认关闭 |
| `server.requestTimeoutMs` | HTTP 通用截止，默认 180000ms |
| `server.modelRequestTimeouts` | 精确路由覆盖，最多 500 项 |
| `server.bodyLimitBytes` | 聊天字节上限 1024–67108864 |
| `scheduler.enabled` / `startup` | 排程与启动检查 |
| `scheduler.timezone` / `hour` / `minute` | 每日时区与时间 |
| `scheduler.jitterSeconds` / `retryMinutes` | 随机延迟与失败重试 |

### 账号、上游与路由

| 字段 | 用途 |
|---|---|
| `accounts[].id` / `platform` / `label` / `enabled` | 稳定槽位、平台、名称、启停 |
| `accounts[].edition` | 支持地区/版本的平台选择 |
| `accounts[].credentials.kind` / `file` | 本机读取方式/文件引用，`auto` 由适配器定位 |
| `credentials.executable` / `autoLaunch` | 部分客户端短期凭据选项 |
| `accounts[].tasks[].id` / `enabled` | 平台已实现的领取任务 |
| `accounts[].personalTeamId` | 千问办公个人团队选择 |
| `upstreams[].id` / `kind` / `accountId` / `enabled` | 上游与账号引用 |
| `upstreams[].localLimits` | NVIDIA 本机并发/间隔，不冒充官方配额 |
| `routes[].id` / `enabled` | 稳定客户端模型 ID 与是否发布 |
| `routes[].targets[].upstreamId` / `model` | 精确目标与上游模型 |
| `routes[].relay` | `false` 单独停接力 |
| `routes[].accountPool.accountIds` / `cooldownSeconds` | WB 候选与冷却 |

各类 ID 唯一，引用完整，账号平台与上游类型一致。停用路由保留配置/历史但从 `/v1/models` 隐藏。

### WB 与接力

| 字段 | 用途 |
|---|---|
| `workbuddy.autoMigrateSessions` | 切号迁移本机会话副本，默认关闭 |
| `workbuddy.autoTasks` | 周期执行已实现真实任务，默认关闭 |
| `workbuddy.rotation` | 账号轮换设置，默认关闭；与签到任务和接力分开 |
| `accounts[].inferenceEnabled` | 仅控制 WB 模型积分调用，缺省为 true |
| `accounts[].notes` | 本机账号备注，不作为上游身份 |
| `modelRelay.enabled` | 自动接力总开关 |
| `modelRelay.partitions.workbuddy` / `other` | 两分区开关 |
| `modelRelay.reserveCredits` | 已知积分预留，默认 100 |
| `modelRelay.reservePercent` | 已知总额预留，默认 10%，范围 0–50 |
| `modelRelay.balanceMaxAgeSeconds` | 余额新鲜度，默认 60 秒，范围 5–600 |

内联 `apiKey`、`refreshToken`、`cookie` 等凭据会被配置校验拒绝。官方 API Key 也放账号专属本机文件，由配置引用。

</details>

通用配置为 `accounts → upstreams → routes` 三层引用，平台和账号类型对应，凭据使用本机私有引用而不是内嵌到公开配置。服务字段包括监听、`bodyLimitBytes` 和 `modelRequestTimeouts`；排程与 WB 任务各自控制。接力的 `reserveCredits`、`reservePercent` 和余额新鲜度是本地策略，不当作官方剩余额度。`account-deletion-backups` 等目录可能含敏感备份。完整字段和示例见[配置速查](docs/getting-started.md#配置字段速查)、[配置示例](config.example.json)及[API](docs/api.md)。

## 本机数据、备份与回滚

| 文件/目录 | 内容 |
|---|---|
| `config.local.json` | 私有账号、上游与路由，不提交 |
| `data/api-keys.json` | 自动生成 `apiKey` 与 `adminKey` |
| `data/runtime.json` | 当前进程与地址 |
| `data/service.log` | 后台日志 |
| 数据目录 SQLite | 领取账本、用量、池状态与幂等 |
| `data/account-deletion-backups/` | 删号前私密配置备份 |
| `data/account-transfer-backups/` | 导入/替换前的私密配置与凭据原件 |
| WB 快照/迁移备份 | 独立凭据、原数据库/文件与迁移映射 |

`data/` 指实际 `dataDir`，不保证在仓库。

Web 便携版默认使用 `user-data/config.local.json`、`user-data/data`、`user-data/webview-profile` 与 `user-data/memory`；解压目录不可写时，改用 `%LOCALAPPDATA%/AiCreditGatewayWebPortable/<目录身份哈希>`。WinForms 的默认配置位置与便携版不同，见[数据位置表](docs/getting-started.md#数据位置与更新)。备份覆盖配置、整个数据目录和涉及的客户端登录/会话文件。活跃 SQLite 用一致性备份或停服务后复制，不能只复制主 DB 漏掉 WAL。

| 动作 | UI | 本实例后台 |
|---|---|---|
| 点击主窗口 X | 收至托盘 | 继续运行 |
| 托盘“退出窗口，后台继续” | 退出 UI | 继续运行 |
| 底部“暂停后台” | 保留窗口 | 暂停本实例；之后手动启动 |
| 停止后台并退出 | 退出窗口 | 请求停止本实例，按各操作收尾规则处理 |

### 更新步骤

1. 记录版本、配置、实际 Node 与服务地址。
2. 停桌面/后端，备份程序、配置、数据并记录 SHA-256。
3. 拉取源码，运行 `npm ci` 与 `npm run check`，需要界面时重建 `desktop/build.ps1`。
4. 部署程序/后端，保留私有配置/数据，不用示例覆盖。
5. 核对 `/health`、主体、余额、启停路由和真实工具闭环。

更新前可用这张核对表确定备份是否完整：

更新前先确认实际配置与数据位置，暂停该实例后台、退出 UI、备份数据，再替换程序文件。保留自己的账号、密钥、路由、profile 与历史；首次运行后的 `user-data` 不属于可公开分发原件。下载新包不是迁移账号，也不是自动升级所有官方客户端。

- 实际启动入口、Node 和后端目录已找到；桌面默认配置、`--config` 或 `desktop.local.json` 覆盖已核对。
- 私有配置指向的实际 `dataDir`、密钥、数据库、账号快照都已包含；不是只保存 `config.example.json`。
- 涉及切号/会话迁移时，对应官方客户端文件和会话库也有原件；导出的 WB 账号文件不替代整个网关数据备份。
- 备份有 SHA-256，数据库可读；对活跃库使用一致性备份，或停止写入后复制。
- 更新后账号、路由启停、默认模型和用户新设置仍保持；需要 DSH 新模块时，再选择合适时机正常重载。

### 回滚步骤

先在独立副本验证旧程序及对应配置/数据，确认恢复旧行为再应用安装。恢复前再次备份当前状态，保留升级后新增历史；不要随意混配新旧 DB、配置与程序。

DSH profile 用 [DSH 回滚](docs/dsh.md) 和 `scripts/rollback-dsh.mjs`；删号、迁移、客户端模型同步分别用各自备份。删号不删聊天，所以账号配置回滚与聊天回滚不同。

恢复时先确定你要回退的是程序、账号凭据、配置、会话还是第三方客户端模型表。只恢复对应原件和引用，避免用旧整包覆盖升级后新增账号、聊天与路由。回滚成功要看旧行为和文件核验，不只看复制命令结束。

## 版本、下载与校验

| 项目 | 当前公开发行 |
|---|---|
| 后端产品版本 | **0.8.8**，与源码 `main` 同步的 npm 后端包；不夹带其他分支的本机未发布功能 |
| Web UI 版本 | **0.8.3-web.1** |
| Web 预览标签 | [`v0.8.3-desktop-webview2.1`](https://github.com/spdw666/multi-agent-checkin-dsh/releases/tag/v0.8.3-desktop-webview2.1) |
| Windows x64 附件 | `AiCreditGateway-WebView2-0.8.3-web.1-win-x64.zip`，**43,482,191 字节** |
| ZIP SHA-256 | `3e10c6b23e0a8b0ca3bdf88c45f3373a6001b5e5547c5172a60b5bcc4f4f60f6` |
| 校验与构建资料 | [SHA256SUMS](https://github.com/spdw666/multi-agent-checkin-dsh/releases/download/v0.8.3-desktop-webview2.1/SHA256SUMS)、[BUILD-INFO.json](https://github.com/spdw666/multi-agent-checkin-dsh/releases/download/v0.8.3-desktop-webview2.1/BUILD-INFO.json)、包内 `checksums.sha256` |

```powershell
Get-FileHash -Algorithm SHA256 .\AiCreditGateway-WebView2-0.8.3-web.1-win-x64.zip
```

核对下载附件名、完整 SHA-256 和文件大小；不要把 `dsh-ai-credit-gateway-0.8.8.tgz` 当 Windows 桌面包。`v0.8.8` 是后端 npm 包，`v0.8.3-desktop-webview2.1` 是 Windows 桌面包（本轮未重建 WebView2，桌面包仍是 0.8.3-web.1）；`v0.8.7`、`v0.8.6`、`v0.8.5`、`v0.8.3`、`v0.8.2`、`v0.8.2-desktop-webview2.1`、`v0.8.1` 与 `v0.8.1-desktop-webview2.1` 作为历史资产原字节保留、不覆盖。源码、SDK、Node、bootstrapper pin 和编译输入的说明见 [Web 分发手册](docs/webview-desktop.md)。

## 快速开始

### 环境

- Node.js **最低 22.23.3**：以 `package.json` 的 `engines.node` 为准；服务使用内置 SQLite，npm 构建使用 esbuild。**Windows 推荐配套已验证的官方 22.23.3 LTS**，不是将任意较新大版本视为已验运行时。自然退出与流清理口径见 [运行时说明](docs/runtime-reliability.md)。
- Git：拉取源码与更新。
- Windows 原生界面另需本机 C# 编译环境，由 `desktop/build.ps1` 检测。
- 使用桌面账号的平台先在官方客户端登录；各平台地区、套餐、目录与能力并不相同。

### 从源码启动后端

以 `C:\Gateway` 为自选安装目录示例，不要复制别人的私有配置与数据目录。

```powershell
git clone https://github.com/spdw666/multi-agent-checkin-dsh.git C:\Gateway
Set-Location C:\Gateway
npm ci
npm run build
node bin/ai-credit.mjs init --config C:\Gateway\config.local.json
notepad C:\Gateway\config.local.json
node bin/ai-credit.mjs doctor --config C:\Gateway\config.local.json
node bin/ai-credit.mjs serve --config C:\Gateway\config.local.json
```

首次用 `serve` 在前台看启动错误，成功会打印 `GATEWAY_READY`。另开终端检查：

```powershell
Invoke-RestMethod http://127.0.0.1:19421/health
```

确认前台运行正常后，先在 `serve` 所在终端按 **Ctrl+C** 结束前台服务，再用下面的 `start` 启动后台。同一配置只保留一个服务实例；前台尚在运行时，`start` 只会识别已有服务，不会把它变成后台进程。

```powershell
node bin/ai-credit.mjs start --config C:\Gateway\config.local.json
node bin/ai-credit.mjs stop --config C:\Gateway\config.local.json
```

Linux/macOS 可运行同一 Node 后端，使用自己的绝对路径；平台凭据读取取决于客户端与系统，WinForms 桌面不在这两个系统运行。长期服务见 [Linux 部署](docs/linux.md)。

### 常用 CLI

```powershell
node bin/ai-credit.mjs doctor --config C:\Gateway\config.local.json
node bin/ai-credit.mjs health --account ACCOUNT --config C:\Gateway\config.local.json
node bin/ai-credit.mjs claim --account ACCOUNT --task daily-checkin --config C:\Gateway\config.local.json
node bin/ai-credit.mjs models --config C:\Gateway\config.local.json
node bin/ai-credit.mjs records --config C:\Gateway\config.local.json
```

`ACCOUNT` 换成配置账号 ID。批量领取用 `POST /admin/claim` 并省略 `accountId`，不把 CLI 未实现的参数当批量开关。配置可由 `--config` 或 `AI_CREDIT_CONFIG` 指定。

### 浏览器管理页与登录后自启

原生桌面之外，CLI 也保留浏览器基础管理页，包含账号与领取、模型与路由、领取记录、配置四区。它连接同一后台，不会另建一套账号或路由；原生八页和 WB 高级任务窗口仍在 Windows 桌面使用。打开浏览器管理页前，需要服务已经启动：

```powershell
node bin/ai-credit.mjs ui --config C:\Gateway\config.local.json
```

该命令从本机数据目录读取管理密钥并打开页面。不要分享带管理状态的页面地址、完整截图或本机密钥文件。

Windows 用户可安装当前用户**登录后**启动后台的计划任务：

```powershell
node bin/ai-credit.mjs install-autostart --config C:\Gateway\config.local.json
# 取消登录后自启；不删除账号、路由或历史
node bin/ai-credit.mjs uninstall-autostart --config C:\Gateway\config.local.json
```

自启任务使用当前 Node 与配置路径，以普通当前用户身份运行；不是无人登录也运行的 Windows 系统服务。移动目录或更换 Node 后，重新核对计划任务路径。机器关机、用户未登录或后台被手动暂停时，不把计划时间当作已经领取。

仅运行便携 ZIP 不需要构建。源码后端最低 Node.js 22.23.3；Web 便携构建固定使用官方 **22.23.3 x64**，还需要 Windows .NET Framework 编译环境。WebView2 SDK、bootstrapper 与第三方许可有固定来源及 hash。

```powershell
git clone https://github.com/spdw666/multi-agent-checkin-dsh.git
Set-Location multi-agent-checkin-dsh
npm ci
npm run build
# 选择其一；两者默认不互相替换
.\desktop\build.ps1 -BundleCore -NodeExecutable (Get-Command node.exe).Source
.\scripts\build-webview-desktop.ps1 -BundleCore -NodeExecutable (Get-Command node.exe).Source
```

[后端与原生启动步骤](docs/getting-started.md#源码启动后端) · [Web 构建/打包](docs/webview-desktop.md#从干净源码构建) · [Linux](docs/linux.md) · [API](docs/api.md)

### WebView2 便携版构建（可选，不替换原生）

便携 ZIP 的默认构建入口是 `desktop/webview-shell/package-portable.ps1`，不是 `desktop/build.ps1`；后者只产出默认 WinForms 版。

```powershell
$repo = (Get-Location).Path
$node = '<官方 Node.js 22.23.3 x64 的 node.exe 绝对路径>'
.\desktop\webview-shell\package-portable.ps1 `
  -CoreDirectory $repo -NodeExecutable $node `
  -OutputDirectory "$repo\artifacts\webview-release" `
  -ArchivePath "$repo\artifacts\AiCreditGateway-WebView2-0.8.3-web.1-win-x64.zip" `
  -DependencyDirectory "$repo\.cache\webview2"
```

便携构建固定 Node.js **22.23.3 x64**，并核对 WebView2 SDK 包、三个原生 DLL 与官方 bootstrapper 的固定 SHA-256；构建结束输出 `WEBVIEW2_BUILD_OK`，打包器再输出 `PORTABLE_PACKAGE_OK`。提交前用 `scripts/audit-webview-release.mjs --zip ...` 审计发行包。完整参数、审计口径和还原步骤见 [Web 分发手册](docs/webview-desktop.md#从干净源码构建)。

## 诊断与常见问题

请求诊断台提供 **路由预演** 与 **接入生效检查**，分别核对路由候选、实际供给和客户端当前加载状态。网关在线、配置已保存、客户端已生效、真实工具闭环仍是不同结果；操作入口见[原生操作与状态说明](docs/diagnostics-and-readiness.md)。

Web 版仍标为预览。已做源码/合同与 mock 回归、Windows 构建、中文空格路径空账号首启、独立配置/profile/端口和退出生命周期检查；这不等于每个平台登录、全部模型、所有官方权益或全新 Windows 环境都已验证。**已有 Runtime 的 Windows 验收，不记作缺 Runtime 的全新虚拟机安装已通过。**本轮发行隐私复核的结果和证据范围见[隐私与发行核对](docs/release-privacy.md)。
### 健康正常，模型失败

`/health` 只说明服务运行。继续查认证、目录/导入、能力与真实调用，记录路由/错误码/普通或 SSE/工具阶段，以及失败发生在生成前、中还是回传后。

### 有积分却用不了

查详情的最近成功/失败与积分包，再看分类：`tools_not_supported`、上下文超限、401、429、`same_model_credits_exhausted` 分别是能力、容量、认证、限流与额度，不是一回事。

### 等很久才开始输出

核对接力完整响应缓冲、调用端重试和首包预算。请求诊断台可区分尝试与交付。有推理/正文/工具进展不按固定短时限杀掉；无进展、取消或整轮截止仍会终止。

### 新登录仍显示旧状态

用 `doctor` 核对官方主体与槽位绑定；新有效登录优先于旧缓存。换主体需明确重绑，不把两个主体历史静默合并；未知续期不重复使用旧旋转令牌。

### 封禁与认证拒绝混淆

所有保存账号包括停用/封禁项都保留。核对官方证据、本机标记、`auth_rejected` 和未知；401/403 不独立证明封禁。删号前核对 ID/UID。

### 汇总、积分包与任务不一致

核对时间、单位、全部分页与缓存；“已知积分”只统计有结果账号，未知不填零。过期包、奖励预告和当前余额不同；接受、执行、达标、领奖分别查回执，未接入执行器保留待操作。

### 413 / 上下文超限

413 是 `server.bodyLimitBytes` 字节上限，模型 Token 上限另查上游。网关不静默剪历史；调用端采用明确上下文管理策略或选择兼容供给。

### 401 / Host / Origin

模型面 `apiKey`、管理面 `adminKey`。Host/Origin 满足实际监听契约；远程监听、代理与客户端地址要一起配置。见 [API](docs/api.md)。

### 界面断连，请求仍运行

区分轮询、进程与模型长连接。先查健康、日志与请求状态，避免重复提交已受理的领取/删除/切号。GET 重连不重放写操作，手动暂停按用户操作恢复。

### 导入成功但账号仍然认证失败

导入说明交换文件已保存，不是一次官方续期或真实推理。先核对 UID、国内/国际版、到期时间与定向身份/余额查询；同主体凭据过期可重新授权或显式替换，不将认证拒绝误写为封禁。ZIP/JSON 错误在预览修正后再提交。

### 轮换开启却没有换账号

查看轮换预览与最近回执：当前已为目标、没有有效余额候选、冷却中、到期差异不够、积分调用暂停以及 CLI 存活都是不同原因。`gateway` 目标只影响下一次网关请求，原生客户端未换号符合该目标语义。正在输出的请求不为轮换而重放。

### 刷新后一直显示正在处理

账号操作成功、失败、取消与“操作已成功但刷新失败”有独立终态；按钮会恢复。界面更新以匹配的保存回执为准，HTTP 失败不乐观切换账号开关。反馈时给操作、终态文字与去密时间，不重复提交已受理的写操作。

### WB 任务窗口关闭了，为什么任务还在运行

关闭只结束本窗口等待。重开“积分任务”可接管仍在运行的作业；想停止后续动作要点“停止后续任务”或“停止整个批次”。如果显示“正在停止”，当前外部动作还待确认，先等回执，不连点执行。

### 重连或服务重启后，是否要重新点执行

先点“重新连接（只读）”找原作业；启动回执未知时不自动重发 POST。服务重启可能丢失内存句柄，但持久的待确认、领取和执行计划仍在。先重新查询官方状态，按逐项结果处理，别把“找不到作业”当成“上次没有发生”。

### 模型“导出”后为什么没有文件

“导出选中模型”是取消导入并停用路由，确认框已经列出语义。它保留目标和历史；到全部模型窗口重新勾选即可恢复发布。要保存 WB 账号文件，用帐号池的“导出账号”，这两个按钮操作不同对象。

### Windows 登录后没有自动运行

先确认已安装登录后自启任务，以及它引用的 Node、安装目录和配置仍存在。该任务只在当前用户登录后运行；它不保证关机、无人登录或网络不可用时领取成功。手动启动后查服务健康、日志、排程和逐账号结果，不只看任务已触发。

### 如何反馈

给版本、平台、客户端版本、路由、错误码、时间、请求模式、工具阶段与去密日志。不提交 token、Cookie、密钥、登录快照、个人 DB 或完整聊天。以错误分类和源码证据为准，不仅凭截图猜测。

### 常见现象对照

| 遇到的问题 | 先核对什么 |
|---|---|
| 打不开新界面 / 缺 Runtime | 是否完整解压、Windows x64、.NET 4.8、实际 WebView2 Runtime；[启动排查](docs/webview-desktop.md#启动排查) |
| 工作台没有账号 | 首启就是空配置；登录自己的平台，核对正确实例与版本，再添加或导入 |
| 客户端连不上，后台却正常 | 本实例地址、端口、模型密钥、完整路由 ID；port=0 重启后可能变化 |
| 目录有模型却调用失败 | 登录、资格、目录能力、上下文与工具分别查；[模型复测](docs/model-retry.md)、[诊断与预演](docs/diagnostics-and-readiness.md) |
| ZCode 返回 3012 / 异常活动拦截 | 多为请求形状与当前官方客户端不一致：应用版本头、system 块 0/1 文本、恰好 3 块、会话类型四项各自生效；[四重指纹](docs/zcode.md#3012冷却与诊断) |
| 余额存在但没有“本次新增” | 余额与领取结算分开；[积分状态](docs/points-state-and-window-recovery.md) |
| 401 / 413 / 等待很久 / 流中断 | [请求可靠性](docs/reliability.md)、[Windows 流清理](docs/runtime-reliability.md)、[请求策略](docs/dsh-request-policy.md) |
| WB 任务窗口关闭后仍在运行 | UI 等待、后台执行与取消各有生命周期；[后台任务手册](docs/WB_TASK_EXECUTION.md) |

反馈时附版本、脱敏错误码、操作入口、发生时间和可复现步骤；不要附账号导出包、凭据文件、带管理状态的 URL 或未审查的个人截图。更多情形见[使用手册](docs/getting-started.md#故障排查)。

<details>
<summary><strong>进阶使用与原生兼容入口</strong>：架构、WB、客户端、请求预算、排程与配置（按需展开）</summary>

这些摘要保留原生教程与既有后端契约的术语，完整步骤迁至[使用手册](docs/getting-started.md)和对应专题。它们不是新 Web 页面数量，也不是新增上游权益。

## 产品定位与架构

### 本项目做什么

1. **管理权益**：按账号读取本机登录态、检查余额、执行已实现的真实签到或领取流程，并保留服务端回执与本机幂等账本。
2. **统一调用**：把不同上游协议映射为 `/v1/models` 与 `/v1/chat/completions`，供 DSH、Hermes、FleshOut 等客户端使用。
3. **组织账号池**：让同款模型在兼容供给间接力；WB 与非 WB 隔离，登录失败、限流、能力不足和真实额度耗尽分别处理。
4. **保留可诊断性**：目录声明、离线测试、真实调用、客户端工具闭环与云同步确认分别记录，不用一个绿色图标代替这些证据。

```text
Windows 原生桌面 ── adminKey ──┐
CLI / 本机管理 API ───────────┤
                             ▼
                       Node.js 本机服务
                    配置 / SQLite / 调度器
                             ▲
DSH / Hermes / 其他客户端 ─ apiKey ─ /v1
                             │
                    路由 / 同模型接力 / 适配器
                             │
                  本机已登录账号 / 官方 API
```

- **界面与服务分离**：WinForms 负责交互；Node 负责凭据、签到、余额、任务、模型与账本。界面重连不应取消正在进行的模型请求。
- **工具由调用端执行**：网关转换和传递 `tool_calls`，不会把一段工具调用 JSON 当成真实文件操作已完成。
- **不同计费单位分别展示**：积分、Token、现金和资源包不相加；WB 汇总只统计该池同单位的已知结果。
- **本机凭据不进配置**：配置保存文件引用；令牌、Cookie、运行密钥和数据库留在本机，不随源码分发。

### 仓库结构

| 路径 | 内容 |
|---|---|
| `desktop/AiCreditDesktop.cs` | Windows WinForms 桌面源码、八页导航与 WB 详情 |
| `desktop/build.ps1` | Windows 本机编译入口 |
| `bin/ai-credit.mjs` | CLI 与前台/后台服务入口 |
| `src/` | 服务、路由、适配器、任务、账号池与会话迁移 |
| `vendor/` | 保留来源、版权与许可证的复用模块 |
| `bundle/`、`cordis.patch.yml` | DSH bundle 入口与插件声明 |
| `scripts/` | 构建、DSH 安装、诊断与 Hermes helper |
| `tests/` | 协议、状态、分页、任务、文档与原生源码检查 |
| `docs/` | API、平台来源、接入与行为说明 |

公开仓库包含原生桌面源码与构建入口，不包含个人安装目录、登录数据、数据库或聊天。本机已有 EXE/Node runtime 不等于仓库发行附件；下载二进制以实际 Releases 附件为准。

### WB 日常工作流

**新账号**：添加官方登录 / 保存当前客户端账号 / 导入 JSON 或 ZIP → 核对账号身份与版本 → 刷新积分 → 选择需要发布的模型。**整理账号**：修改显示名与备注 → 按 ID/UID 搜索 → 只停用积分调用或显式删除。**多账号使用**：同版同模型池按额度故障接力；另可开启到期优先/顺序轮换，提前决定后续账号。导入、发布路由、真实模型请求与官方任务完成分别给回执，不合并为一个“成功”。

常用入口与操作区别：

| 操作 | 改变什么 | 保留什么 |
|---|---|---|
| 添加/导入账号 | 新的独立登录快照；显式替换只换同主体凭据 | 原账号、稳定 ID、路由启停、历史与其他平台 |
| 导出账号 JSON/ZIP | 将选中已保存登录数据写到用户选择路径 | 账号和路由保持原状，不执行推理或任务 |
| 停用该账号 | `inferenceEnabled:false`，暂停模型/积分调用 | 自动签到、自动任务、资料和登录态 |
| 账号管理整体停用 | `enabled:false`，退出自动调度/使用 | 账号配置与历史 |
| 自动轮换 | 后续网关请求/后续 CLI 启动的优先账号 | 已开始的生成、模型 ID、上下文与工具 |
| 模型路由“导出选中” | 取消发布选中模型路由 | 账号、登录态、路由定义与历史 |

详细对照：[workbuddy-switch 参考矩阵](docs/WB_SWITCH_COMPARISON.md)。本项目使用其格式/策略知识独立适配，完整上游许可保留；IDE 插件切号、悬浮窗、签名更新等参考项目桌面功能不自动成为本网关功能。

客户端 → 稳定路由 → 兼容供给 → 官方服务，是本项目的调用方向；账号、上游和路由分别管理。本机 Node 服务负责凭据引用、领取账本、模型分发和诊断，WinForms 与 WebView2 都是调用同一管理契约的展示/操作层。Web 便携版拥有独立配置与后台身份，不自动读取另一安装实例的账号。DSH worker 与桌面 HTTP 后台也可能是不同进程，更新后分别核对载入版本，而不是只看源码文件已替换。

## Windows 原生桌面

### 构建与启动

```powershell
Set-Location C:\Gateway
powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\build.ps1
```

默认仅编译到 `desktop/dist/AI积分网关.exe`。若需要可单独放置的桌面目录，同时打包后端与指定 Node runtime：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\build.ps1 `
  -BundleCore -NodeExecutable (Get-Command node.exe).Source
```

`-OutputDirectory` 可指定输出目录，`-CoreDirectory` 可指定后端源码根目录。脚本默认定位 Windows .NET Framework 64 位 C# 编译器，找不到时查找 PATH 中的 `csc.exe`。需要先在根目录完成 `npm ci` / `npm run build`。仅编译出的 EXE 还需要可用后端与 Node；`-BundleCore` 才把 `core/` 与 `runtime/` 一起准备好，不复制个人配置/数据。程序入口为 **AI积分网关.exe**。

桌面默认配置位于 `%LOCALAPPDATA%\AiCreditGateway\config.local.json`，不一定在 EXE 旁。可用 EXE 同目录 `desktop.local.json` 的 `configFile` 或启动参数 `--config` 指定其他配置。更新和备份前先确认实际使用的文件，别只备份源码目录。

仓库只分发自有 app-logo 素材。`platform-icons/` 是可选本机图标目录，不参与编译依赖；没有平台图标时使用原生占位显示。本机已有的官方客户端图标不上传公共仓库。

### 重连与更新

页面轮询、后台进程和模型长连接是不同生命周期。短暂 GET 失败采用有界重试与退避；领取、删除、切号等写操作不因重连自动重放。手动暂停后台后，不应被自动恢复立即拉起。

升级先停止旧实例，备份实际配置与数据目录，再部署程序和后端；不要只换界面却保留不兼容 API，不要覆盖用户配置、密钥和历史。回退见[本机数据、备份与回滚](#本机数据备份与回滚)。

### 关闭窗口、托盘与后台的区别

| 操作 | 窗口与托盘 | 后台签到、任务与模型接口 |
|---|---|---|
| 点击主窗口右上角 X | 隐藏到托盘；双击托盘或“打开主窗口”恢复 | 继续运行 |
| 托盘“退出窗口，后台继续” | 关闭桌面进程及托盘 | Node 服务继续运行 |
| 底部“暂停后台” | 窗口保留，显示已暂停 | 停止后台；界面不自动拉起，之后手动点“启动后台” |
| 托盘“停止后台并退出” | 结束窗口及托盘 | 请求关闭后台；运行中的操作按各自取消/收尾规则处理 |

窗口隐藏后暂停界面轮询与动效，后台排程不依赖窗口可见。需要停止 WB 某个批次时，先用任务窗口的停止按钮；“关闭任务窗口”只结束该窗口等待。不要把暂停整个后台当作单账号停用。

原生源码入口仍是 `desktop/AiCreditDesktop.cs` 与 `desktop/build.ps1`，不是 Web 专用 wrapper。先构建后端，编译 EXE；需要独立运行目录时选择 `-BundleCore`，仅编译界面不等于已经包含 Node 与后端。原生实际配置可能在 LocalAppData，也可能通过显式参数覆盖；更新前确认真实使用位置。完整命令、启动参数、独立输出与回滚见[原生说明](docs/getting-started.md#winforms-原生桌面)，已有原生部署不因新增 Web 发行而切换默认入口。

## 九个页面

新增 **运行中心**：健康与选路、应用密钥、会话与到期、通知四个子页。其他八个页面原有操作保持；详见[运行中心说明](docs/operations-center.md)。

| 页面 | 用途 | 关键语义 |
|---|---|---|
| 积分总览 | 非 WB 平台余额、每日领取和核验 | **排除 WorkBuddy**；不同单位不相加；未知不填零 |
| 账号管理 | 平台账号、启停、登录与删除 | 稳定身份绑定，换主体明确重绑 |
| 模型路由 | 模型导入、启停、目标与接力分区 | 目录发现、体检与发布分离 |
| 领取记录 | 签到、领取、重复与失败回执 | `success`、`already`、`observed` 分开 |
| 偏好设置 | 每日排程、随机延迟与后台偏好 | 保存配置不等于官方任务已完成 |
| 请求诊断台 | 请求、上下文组成、供给尝试与原因 | 字符估算不冒充官方 Token，只观察本网关流量 |
| wb帐号池 | 身份、封禁、积分包、完整任务与会话管理 | 封禁、认证失效、停用账号仍保留展示 |
| 软件更新 | 官方客户端版本监测、启动入口与桌面快捷方式 | 区分缓存、检查失败及待重启；不下载、不安装客户端更新 |

“积分总览”排除 WB 是展示分工，不是从配置、账本或管理 API 删除 WB。管理工具需要全部平台时仍可使用原有未筛选余额接口。

### 1. 积分总览：查余额、套餐和扣费依据

登录或领取后，点顶部“刷新全部余额”。卡片显示本次能确认的余额、单位、时间和状态；失败时保留错误或缓存标识。WB 积分去第七页看，不在这里重复统计。

点击余额卡详情，可查看套餐/额度窗口、余额核验差额、本网关调用明细。不同平台返回字段不同：有的返回积分包，有的返回模型组窗口，有的只公布策略上限。查看 NVIDIA 时，要区分官方限额、本机用量与逐模型状态。

需要判断某次调用扣了多少，打开调用明细，别仅用前后余额相减。余额还会受官方客户端直接使用、领取和套餐到期影响。详细口径见[额度、用量与活动怎么看](#额度用量与活动怎么看)。

### 2. 账号管理：确认登录主体与领取规则

先选中账号，再按目的操作：

- **读取登录态**检查本机凭据来源；**服务端体检**检查所选账号的官方状态，两者和模型生成是不同检查。
- **领取所选账号**运行该账号已启用的领取任务；未配置任务时会给出提示。批量入口是顶部“全部账号签到”。
- **添加平台账号**选择平台、版本、账号 ID、名称及凭据来源。WB 多账号通常直接用“保存当前WorkBuddy账号”或 WB 页官方登录入口。
- **编辑账号**维护这个槽位；**启用 / 停用整个账号**控制整个账号参与调度和使用。若只想暂停 WB 积分调用，使用 WB 页的独立按钮。
- **删除账号**会清理引用并保留私密回滚备份，聊天与历史保留。只是暂时不用时，先选停用。

操作后核对下方结果与主体。更换官方登录主体时要明确重绑；修改显示名称不会把一个主体变成另一个主体。

### 3. 模型路由：从发现到发布，再按需要体检

主列表只显示启用路由。首次添加或找回停用项，按这个顺序操作：

1. 点 **全部模型 / 选择导入**。
2. 按平台、名称或模型 ID 搜索，再用类型筛选区分聊天、向量、图像等。非聊天目录项仍会保留类型与可导入状态。
3. 逐项勾选，或点 **勾选筛选结果 / 取消筛选结果**。筛选只是改变视野；保存只提交本次真正改动的条目。
4. 点 **保存导入选择**，查看回执。勾选代表启用发布，取消勾选代表取消导入并停用；原配置和体检历史保留。
5. 回到主列表，核对路由 ID、状态与优先级上游。客户端使用这里的完整 ID，不是随意填写官方展示名。

目录窗口先显示，再异步读取数据；读取期间可关闭，失败可在原窗口重试。千项目录采用虚拟表格，搜索有短防抖，筛选和排序不会丢失未保存的勾选。国内 WorkBuddy 同型号只显示一行、平台筛选只留一个国内账号池入口；国际版及其他平台保持独立。合并展示不会删除国内账号或改变账号轮换，取消导入仍精确作用于原来源对应的已导入路由。

大批选择在服务端一次校验、一次原子保存，支持最多 5000 项导入变更；末项校验失败不会留下前面已保存的半批结果。取消现有路由与其历史记录分开，非聊天、目录缺失及能力未知的条目如实标注。目录显示、可导入、官方声明工具和客户端真实工作验收是四个不同状态；只有实际工具执行、结果回填和最终回复通过，才作为该客户端的工作验收。原生目录回归及性能复现见 [模型目录显示与验证](docs/model-directory.md)。

日常测试按需要选一种：

| 按钮 | 做什么 | 适合什么时候用 |
|---|---|---|
| 测试选中模型 | 只测试“选测”列勾选的启用路由 | 登录变化、单款故障或少量模型验收 |
| 刷新目录 | 更新模型目录，不运行生成体检 | 查目录变化或刚保存的导入选择 |
| 体检已导入模型 | 确认范围与阶段后，对已导入模型做四阶段体检 | 复核正在使用的模型；执行前查看耗时提示 |
| 测试全部模型 | 遍历发现的模型进行体检 | 有明确全目录核验需求时，先考虑账号额度与耗时 |
| 重启 DSH | 退出并重开 DSH，让其重新加载代码/模型 | 已保存导入而 DSH 仍载旧模块；先结束 DSH 内的运行任务 |

体检状态可为全部通过、部分通过、待复测、当前通道未提供或失败。悬停状态列查看原因和时间。普通回答通过不代表工具结果回传也通过；体检为被测供给独立记录，接力成功不替代原供给通过。

**目录里还没导入的型号也能定向核验**：管理 API 接受 `{"scope":"models","items":[{"upstreamId":"SAMPLE","model":"SAMPLE"}]}`，按上游与模型精确选择，不先启用路由、不自动更改导入选择。主列表的“测试选中模型”仍按已启用 `routeIds` 选择。执行中两种精确选择均返回 `409 audit_in_progress`，避免测试集合被悄悄换掉；完整校验、轮询与历史保留规则见 [模型体检 API](docs/api.md#7-模型体检post-adminmodel-tests)。

目录中的 **“对话已验证”**（`chat_verified`）表示最近保存记录的普通与 SSE 均通过、工具未声明；它不是“五项全部通过”，也不是图片或外部工具能力证明。失败阶段、最新时间与先前尝试仍可查，历史通过不保证当前可用。

要调整优先级，选路由后打开可视化顺序编辑，使用上移 / 下移排列目标，核对保存前后预览再提交，前面的目标先尝试。高级 JSON 编辑仍可使用；旧窗口目标列表已变化时，顺序保存返回冲突并要求重新加载。表格按列排序只是查看方式，不是保存后的供给优先级；可视化编辑提供独立的上移 / 下移按钮。WB 的 **WorkBuddy账号池** 入口另管理该路由的成员与优先账号：池里保存的成员顺序就是优先次序，保存后仍会继续接纳同版新账号，不需要每加一个号就回来重勾一遍。唯一例外是把整个池关掉，那是有意停用，不会被自动打开。

**取消导入 / 停用所选路由**（原“导出选中模型”）的确认框会列出要停用的路由。此处“导出”不是下载文件，也不会删除账号、登录态、目标或历史。恢复时在全部模型窗口重新勾选。账号 JSON/ZIP 备份请到 WB 页操作。

### 4. 领取记录：确认每个账号发生了什么

点“刷新领取记录”，按时间、平台/账号、任务和结果找对应记录；双击一行打开完整领取详情。`already` 表示已经做过，`observed` 表示观察到官方自动额度，二者都不表示又加了一次积分。

一次批量请求可能同时包含成功、已完成、待操作和失败。看逐项原因、官方确认字段和重新查询后的状态；顶层 HTTP 成功与窗口结束不替代账号级回执。

### 5. 偏好设置：安排自动领取，保留高级配置

打开 **定时与平台设置**，设置每日自动领取、显示时区下的执行时间、随机延迟上限，以及哪些账号整体启用，然后保存。随机延迟表示在计划时间后分散执行，不是保证整点已经领完；机器关机时服务不会运行。

**高级配置**切换到 JSON 编辑器，适合维护窗口、超时、路由等完整字段。点“保存配置”后按提示处理需要重启的监听设置；“重新载入”读取已保存版本，尚未保存的编辑要先保留。WB 自动接任务、轮换与自动迁移不由“每日自动领取”一个开关统一控制。

### 6. 请求诊断台：定位一次请求的供给与接力原因

原“活动洞察”已整合进左侧“请求诊断台”，领取与活动时间轴继续保留为独立页签。

选择 **近 24 小时、近 7 天、近 30 天或累计全部**，按来源、模型和文字筛选，再打开时间轴中的记录。可以看到本网关的请求终局、实际尝试、候选跳过、生成派发、已返回 Token、输入组成估算与接力原因。“累计全部”仍受本机实际保存范围和接口扫描上限约束，查看覆盖提示，不当作全平台全历史。

Token 使用 **K/M/B/T** 短级制（如 `540.6M`）；字符数、请求数与 Token 各有口径，不因为格式缩短而混成同一种数据。`skippedCandidates` 是本地候选跳过，`attempts` 是实际候选尝试，`dispatches` 包含有界传输恢复的实际派发；跳过候选不计成真实上游失败。

例如客户端仍显示原模型 ID，但实际由另一个同款账号回答，可以在这里核对供给变化。活动记录中的工具名和文件操作分类说明请求携带了什么，不证明客户端真正执行过工具。本网关之外的调用不在这里。

### 7. wb帐号池：一号一页，管理积分与任务

顶部“刷新全部余额”会同时核验 WB 官方今日签到状态，并同步账号卡上的“今日已签到 / 今日未签到 / 今日签到待核验”。它只查询，不代替“全部账号签到”；回执显示核验数量，待核验项显示具体原因。

用账号下拉、名称/账号 ID/UID 搜索，或“首 / 上 / 下 / 末”翻页。浏览账号不会切换官方客户端，也不会改变下次模型供给。刷新会尽量保留正在读的账号与资料位置。

宽窗口分栏展示身份资料、登录与封禁、积分包和任务；窄窗口用资料页签。长内容通过“资料 N/M”继续翻看，不需要把十几个账号挤在同一长列表。底部保留切换、积分任务、启停、删除及更多操作。

先查看“积分剩余 / 总额”和数据时间，再操作具体账号。顶部“模型”可展开 WB 聚合型号；查看型号数量不等于每个账号都已通过该型号生成。详细操作见下节。

### 8. 软件更新：查版本、打开客户端、保留状态来源

进入 **软件更新**，先看“最后检查”与“来源”。**刷新**只读取后端保存的上次报告；**立即检查**才向对应官方来源重新核对。同一服务已有检查运行时共用该次任务，不并发重复启动。自动检查默认每 24 小时一次，周期可配置；后台关闭期间不会补造已执行记录。

逐行区分“有新版本”“已是最新”“本地较新”“未检测到”“检查失败”与停用状态。客户端下载已就绪但尚未重启时，说明列标记 **已下载就绪，重启客户端后生效**（`pendingRestart:true`）；这不是当前进程已经运行新版本的证明。旧缓存、读取到的新版本目录与运行中进程各有自己的时间点。

双击行或点 **打开所选** 启动对应客户端；右键可打开安装目录、官网、查看检测详情、复制路径、创建单个/全部桌面快捷方式。快捷方式只是入口，不安装软件。监测本身 **不下载、不安装** 更新，也不结束正在进行的客户端任务；收到新版本后按官方客户端流程升级。已实现接口与后续自动安装调研见 [客户端版本监测](docs/client-updates.md)。

“九个页面”是旧原生教程的导航称呼，保留用于查阅原生操作；本页前文的新 Web 工作台实际为四个主视图与八个管理内页。原生的积分总览、账号管理、模型路由、领取记录、偏好设置、WB 账号池等术语可按用途映射到新内页；活动洞察属于用量/账本相关视图，不应被数作新 Web 的额外页面。积分总览排除 WorkBuddy，WB 的余额和积分包在独立账号池里核对。布局名称变化不改变现有账号、路由 ID 或账本语义。

## wb帐号池详解

完整字段与管理协议见 [WB 帐号池手册](docs/wb-account-pool.md)。

### 汇总与账号卡

- 顶部独立区域以大字号展示池 **积分剩余 / 总额（总资产）**，另列 **可调用积分剩余 / 总额**、账号启用、积分调用启停与封禁数量。仅暂停积分调用的账号仍有已保存资产，但不计入可调用资产；两种口径分开读。
- 每账号单独一张卡；停用、认证拒绝或封禁账号不因过滤而消失。
- 卡片给身份、状态、积分、最近核验与操作入口，账号详情完整展开更多字段。
- 相同 WB 模型按精确型号只展示一次，不按账号重复铺开。
- 部分余额未知时写“已知积分剩余 / 总额”，不把未知账号当零纳入汇总。

### 身份与登录信息

| 字段 | 含义 |
|---|---|
| 账号 ID / `accountId` | 网关配置槽位，用于 API 与引用 |
| UID / `uid` | 上游主体标识，缺失保留未知 |
| 用户 ID / `userId` | 上游用户 ID，是否与 UID 相同以实际数据为准 |
| 昵称、用户名、邮箱、域/版本 | 已返回资料及国内/国际版归属 |
| 凭据状态与有效期 | Access/Refresh 状态、有效期与来源；**不展示令牌值** |
| 核验时间与来源 | 官方结果、缓存或人工本机标记分别说明 |

“添加登录”打开官方授权，国内与国际版分别处理。“保存客户端当前账号”捕获官方客户端当前登录并保存独立快照；同主体再次保存时合并，不无限产生重复账号。

多账号常驻指保存多个独立登录快照，不代表一个官方登录文件同时承载多个主体。后续切换复用保存状态；官方撤销、过期或策略变化按实际结果提示新登录。

### 封禁、认证拒绝与删除

- **已封禁**：有官方明确封禁/blocked 证据，或用户主动做了本地封禁标记；详情保留来源与原因。
- **认证拒绝 / `auth_rejected`**：会话撤销、登录失效或凭据被拒；HTTP 401/403 单独出现不等于官方封禁。
- **未知**：本次查询证据不足；保留最近成功数据与失败原因，不猜测为正常或封禁。
- **手动标记封禁**：本机整理功能，可清除；标记后退出 WB 接力候选，不自动删聊天。
- **停用该账号 / 启用该账号**：每个 WB 账号都有独立按钮，仅暂停该账号的积分与模型调用；账号资料、登录态、自动签到和自动任务继续保留。停用后不会加入模型候选或自动切号；再次启用恢复参与。该开关对应 `accounts[].inferenceEnabled`，与停用整个账号的 `enabled` 不同。
- **删除账号**：确认后清理账号、上游、池与失效路由引用；保留聊天、历史及私密回滚备份，与“停用”不同。

核对账号 ID、UID 与封禁来源后再删除。封禁卡保留是为了识别整理，不让它继续参与调用。

### 积分与积分包

详情包含**官方该查询范围返回的全部积分包**，保留其中已耗尽/过期行：包 ID、名称、编码、原始总额、剩余、已用、创建/到期/刷新时间及状态，以实际上游字段为准。查询起点为 `2000-01-01`，保留官方协议状态筛选 `[0,3]`；`queryScope` 返回起止时间和状态范围，`complete` 只代表此范围分页齐全，不保证任意状态的全部历史均可获取。

“总额”是当前官方积分包/余额体系的可核验总额，不是历史累计充值或每天承诺发放量；缺失显示待获取。最近成功、最近失败、缓存时间与错误码同时保留，帮助区分“还有积分却用不了”的具体层次。

正余额不保证任意模型、地区、套餐或工具均可用。工具不兼容、上下文超限、限流、认证与真实耗尽分别记录，不把所有错误都归为积分不足。

### 任务内容、状态与自动任务

完整任务列表给出 ID/编码、标题、说明、类型、适用端、目标与当前进度、积分/Buddy 等奖励、接受/达标/领取/锁定状态、查询时间和最近执行回执。

当前真实自动流程覆盖：

1. 查询官方任务，接受可接受任务。
2. 执行已实现的真实每日签到。
3. 领取服务端已达标且可领取任务的奖励。
4. 重新查询任务/余额，核对结果并持久去重。

**后台已接入真实功能执行器：对话、技能、专家、画布、外观、资料库与本地自动化按各自入口执行，并回查官方任务进度。** 首次对话前置任务优先处理；应用授权、订阅等待时间、资料正文与业务组件等条件未就绪时保留具体状态。完整流程、幂等规则与组件要求见 [WB 自动执行器说明](docs/WB_TASK_EXECUTORS.md)。只有官方查询确认达标才领取，只有再查 `claimed` 才显示已领取。没有执行器的任务继续显示 `manual_action_required`；已接入但条件未就绪的任务返回具体等待原因。

界面中的 **自动接任务** 是周期执行开关，后台约每 30 分钟检查，同账号互斥，默认关闭。它与每日签到排程、账号积分调用及自动轮换分开保存。关闭后停止后续自动流程；查询、接受、执行与领取分别有状态，以官方回查为准。

WB 真实任务执行器使用共享 SQLite 租约，桌面核心与 DSH 同时触发同一账号、任务时仅一个进程执行；丢租后停止后续动作，已提交但结果不确定的操作保留待核验，不重复生成。

### 积分任务窗口：接受、执行、领奖分开操作

单号入口是账号底部 **积分任务**。全号入口在 **账号池操作 → 全部接受任务 / 执行可自动任务**；这两个入口打开统一任务窗口，进入后再选择具体操作，不把打开窗口当成已经执行。

| 窗口操作 | 实际用途 | 结果怎么看 |
|---|---|---|
| 全部接受 / 单项接受任务 | 按对应操作接受任务 | 接受成功不代表功能已完成或可以领奖 |
| 执行可自动任务 / 单项真实执行 | 运行已有执行器的真实功能，处理前置条件并回查 | 看执行回执，再看官方 `current / target`；条件不足保留原因 |
| 领取已达标奖励 / 单项领取奖励 | 领取官方已达标、可领取的奖励 | 回查 `claimed`，不只看请求已提交 |
| 重新查询 | 向官方更新任务状态 | 不运行模型、不重新创建资源，也不等于重做任务 |

执行会立即建立后台作业，窗口持续显示当前账号、任务代码、查询/接受/真实执行/核验/领奖阶段、已处理数量与耗时。批量执行优先处理可领取奖励、前置任务和有真实执行器的工作；纯手工任务或仅等待外部条件的条目保留相应状态。不要把“已处理 N 项”读成“到账 N 项”。

| 你想做什么 | 应用哪个操作 | 后续行为 |
|---|---|---|
| 暂时离开任务窗口 | **关闭** | 只结束本窗口等待；后台保留，重开可接管仍在运行的作业 |
| 不再执行剩余任务 | **停止后续任务**；全号作业显示 **停止整个批次** | 发出停止请求，等待当前已提交动作确认，随后才显示终态 |
| 断线后找回进度 | **重新连接（只读）**，或等待自动查询恢复 | 保留作业 ID 与旧列表，只查询，不重发执行 POST |

停止整个批次会影响该批次所有账号，不只是当前浏览账号。“正在停止”说明尚有在途动作待确认，不表示锁已释放。已领取回执和 `submitted / pending` 记录不会因关闭、取消或超时被清空。

管理执行作业默认 180 秒后停止安排新动作；查询作业默认 30 秒。外部服务已接收的动作仍需确认，预算不是保证所有服务在此时刻返回。状态可能是完成、取消、超时或失败；完成也只说明该次作业收尾，待核验任务仍待核验。

服务重启后，内存中的作业句柄可能已经不存在。先重新查询官方任务和持久回执，再决定下一次操作；找不到旧作业不是重新执行已提交动作的理由。完整行为和接口见 [WB 自动任务执行与取消说明](docs/WB_TASK_EXECUTION.md)。

<details>
<summary>脚本接入：后台作业接口与旧接口兼容</summary>

以下端点使用 `adminKey`。启动请求返回 **HTTP 202** 和 `jobId`，表示后台已经受理，不代表官方任务已完成：

```text
POST /admin/workbuddy/task-jobs
GET  /admin/workbuddy/task-jobs?accountId=ACCOUNT
GET  /admin/workbuddy/task-jobs/JOB_ID
POST /admin/workbuddy/task-jobs/JOB_ID/cancel
```

启动正文如 `{"accountId":"ACCOUNT","action":"run"}`；`action` 可选 `run / accept / claim / query`，省略 `accountId` 为全号批次。按返回 ID 查询 `status / progress / snapshot`；`completed` 时读取固定 `result`，取消、超时或失败时核对 `snapshot`、可选 `error / cancelReason` 和官方状态。取消是请求停止，不提前假定已结束。旧 `GET/POST /admin/workbuddy/tasks` 继续兼容，新原生窗口使用作业接口。

</details>

### 切号与聊天迁移

- **切换此号**：写官方客户端登录文件并切网关后续请求的池偏好，正在输出的请求不迁移。
- **只切网关**：API 的 `switchClient:false` 只改后续请求，不写客户端登录文件。
- **一键合并聊天**：把已保存账号的本机可读 JSONL/SQLite 会话以新 ID 加法复制到目标账号，保留来源和幂等映射。
- **切号自动迁移聊天**：开启后在切号前执行同样的本机复制；默认关闭。

先关闭 WorkBuddy，再切换/迁移。写入前备份与校验，失败恢复客户端登录和网关选择，不强行关闭正在执行的用户任务。

`cloudSyncConfirmed:false` 表示只完成本机处理，云端归属和同步需官方客户端下次启动确认。源会话保留；结构未适配或正文不全时返回待处理状态，不用调用账本冒充聊天正文。

界面开关名为 **自动迁移聊天**。首次迁移可先手动运行并核对目标会话，再决定是否开启；仅浏览另一账号页或给账号改备注不会触发迁移。

wb帐号池显示身份与版本、登录期限、封禁依据、积分包、任务和积分剩余 / 总额。`401/403` 不等于官方封禁：认证拒绝、用户标记与官方明确证据分别记录。接受、执行、达标与领奖各有回执；`manual_action_required` 保留所需官方操作，不制造完成。可选迁移保留原文和本地副本，`cloudSyncConfirmed:false` 不声称云端同步；`autoMigrateSessions`、`autoTasks` 和轮换各自配置，详见[账号池](docs/wb-account-pool.md)及[执行器](docs/WB_TASK_EXECUTORS.md)。

## 运行中心与更新检查

**运行中心**把模型健康、可选选路策略、应用独立密钥、会话亲和、积分到期日历和异常通知放在同一入口；原生桌面与网页均可操作。默认沿用既有路由顺序，通知和会话亲和需要主动开启，不会自动发起生成式体检。软件更新页支持失败项重试、单项检查、逐项进度、完整错误及上次成功版本。详见[运行中心与应用控制](docs/operations-center.md)。

## 积分状态与窗口恢复

- **海螺**：余额和每日权益独立核验；正常流量 Cookie 更新不触发登录失效。仅有试用额度而没有已核验每日权益时显示“无每日签到”，不把旧余额当作本次成功。
- **Liblib Art**：从官网钱包读取可用积分，分别展示免费与充值积分；真实零余额保留。每日领取记录不代替账户余额，LibTV 与模型卡积分不合并。
- **原生窗口**：从托盘或再次启动恢复窗口时校验当前显示器工作区，修复最小化哨兵坐标、已断开的显示器和分辨率变化，同时保留有效的负坐标多屏位置。

核验条件、状态含义和复现命令见[积分状态与窗口恢复说明](docs/points-state-and-window-recovery.md)。后台运行和每日领取结果分别记录；既有领取记录不代表本轮自动新增奖励。

## WorkBuddy 渠道校验与更新防回退

0.8.1 起，已验证的系统提示词适配已固化进 TypeScript 正式源文件，并在构建、打包和回归中检查生成模块，避免更新覆盖临时补丁。明确的上游 `11128` 显示为“WorkBuddy 渠道校验未通过（11128）”，与普通参数错误、登录失效和额度不足分开。

接力沿用已启用的同型号、分区与完整请求约束；本次请求跳过被拒绝的同一渠道，不逐账号重复撞同一规则。收到正文、推理或工具调用后不再重复生成，DSH/Hermes 也不重放整个网关池。详见[渠道校验与接力说明](docs/workbuddy-channel-reliability.md)。

## WorkBuddy 传输诊断

网络传输失败与官方 HTTP 错误分别报告：连接/传输异常使用类型化错误并保留脱敏的底层错误码；真实官方 HTTP 502 保持 HTTP 错误语义。详见 [WorkBuddy 传输错误诊断](docs/workbuddy-transport-diagnostics.md)。

## 测试、发布与贡献

```powershell
npm ci
npm run check
node --test tests/docs-contract.test.mjs
node --test tests/http.test.mjs
```

`npm run check` 构建 vendor 后执行完整离线回归，不对真实账号领奖。覆盖 OpenAI 普通/SSE/工具、取消、体积、鉴权、身份、池、额度/限流、账本、分页、任务、会话副本与文档。

文档契约检查必要章节、有效相对链接、API、完整致谢与凭据占位符，不用固定 README 行数代替完整性。Windows 构建在 Windows 验证；跨平台 CI 不代替真实登录或工具闭环。

### 真实验收与发布

按“基线 → 修改 → 独立副本回滚”记录命令、输入、输出、退出码、SHA 与行为。真实请求会使用账号额度，按目的分层测试；零余额或官方拒绝先保留状态，不循环发送付费生成。

正常提交/推送，保留历史与无关并发修改。发布前跑测试、链接/凭据检查；发布后核对远端提交、CI 与实际 Release 附件。本机安装、Git push、CI 与二进制发行分别验收。

### 贡献约定

- 新平台给来源/许可证、凭据形状、能力矩阵和离线测试。
- 改 API 同步调用方/文档；任务明确真实执行、达标与领奖回查，不伪造完成。
- 保留模型 ID、上下文、工具 ID/结果与输出预算，回退核对兼容性。
- 不提交凭据、完整设备标识、DB、聊天或本机安装二进制。
- UI 检查缩放、滚动、长字段、未知/失败状态与减少动效。

源码可执行 `npm ci`、`npm run check` 和文档合同测试。前台启动输出 `GATEWAY_READY` 只证明服务就绪；离线合同、构建、真实官方结算与客户端工具闭环分开记录。Web 专用 CI 与既有后端/原生检查并行保留，不通过 CI 执行真实账号领取。改功能同步文档、能力边界、来源与测试，保留无关并发修改。发布还要核对远端提交、附件、完整 hash 和实际下载；个人配置、账号导出、数据库、日志及真实状态截图不进入新公开提交。

</details>

## 文档导航

| 文档 | 内容 |
|---|---|
| [WB 帐号池](docs/wb-account-pool.md) | 身份、封禁、积分包、任务、迁移与 API |
| [WB 后台任务进度](docs/WB_TASK_EXECUTION.md) / [真实执行器](docs/WB_TASK_EXECUTORS.md) | 接受、执行、领奖、关闭/停止、只读重连、组件与持久回执 |
| [WB 账号交换](docs/WB_ACCOUNT_TRANSFER.md) | 添加、JSON/ZIP 预览/去重/导出、备注与回执 |
| [WB 轮换](docs/WB_ROTATION.md) | 到期/顺序策略、目标、CLI 存活门控与故障 |
| [workbuddy-switch 功能对照](docs/WB_SWITCH_COMPARISON.md) | 固定来源、能力矩阵、复用与独立实现选择 |
| [API](docs/api.md) / [用量](docs/usage.md) | 管理契约、状态、分页与记账 |
| [同模型接力](docs/model-relay.md) / [可靠性契约](docs/reliability.md) | 候选跳过、真实尝试、单一重试所有权、typed 根因与期限 |
| [Windows 运行时与流清理](docs/runtime-reliability.md) | 最低 Node 22.23.3、已验运行时与自然退出验证 |
| [OpenCode 免费文本桥](docs/opencode.md) | 官方 CLI 冷启动、实时免费目录、可选专用连接与纯文本契约 |
| [ZCode 标准代理](docs/zcode.md) | 完整代理安装、账号实时目录、原 DSH 工具闭环、双进程重载与 3012 冷却 |
| [DSH](docs/dsh.md) / [请求策略](docs/dsh-request-policy.md) | bundle、profile、预算与回滚 |
| [Hermes](docs/hermes.md) / [OpenAI 客户端](docs/openai-clients.md) | Provider、helper 与接入 |
| [FleshOut](docs/fleshout-sync.md) | 同步、整库备份与冲突检测 |
| [平台登录态](docs/desktop-platforms.md) / [模型复测](docs/model-retry.md) | 凭据与定向体检 |
| [CodeArts](docs/provider-codearts.md) / [小浣熊](docs/provider-raccoon.md) | 认证、额度与错误 |
| [Antigravity](docs/antigravity.md) / [NVIDIA](docs/nvidia-source-notes.md) | 本机桥、策略与限流 |
| [BigModel](docs/bigmodel.md) / [免费平台](docs/free-providers.md) | 资源包与固定官方平台 |
| [直接填写 API Key](docs/free-provider-key.md) / [思考档位转换](docs/relay-reasoning.md) | 本机私有凭据保存、旧文件兼容与实际目标最高档 |
| [归属](docs/provider-attributions.md) / [第三方声明](THIRD_PARTY_NOTICES.md) | 固定来源与复用边界 |
| [客户端版本监测](docs/client-updates.md) | 已实装监测/缓存/待重启、快捷方式与未启用的自动安装调研 |

### 按任务找入口

| 主题 | 手册 |
|---|---|
| 新人、日常操作、数据与升级 | [完整使用手册](docs/getting-started.md)、[Web 发行](docs/webview-desktop.md)、[隐私核对](docs/release-privacy.md) |
| WB 账号与任务 | [账号池](docs/wb-account-pool.md)、[账号交换](docs/WB_ACCOUNT_TRANSFER.md)、[任务进度](docs/WB_TASK_EXECUTION.md)、[真实执行器](docs/WB_TASK_EXECUTORS.md)、[轮换](docs/WB_ROTATION.md) |
| 模型与接力 | [目录与验证](docs/model-directory.md)、[复测](docs/model-retry.md)、[接力](docs/model-relay.md)、[可用性](docs/relay-availability.md)、[思考档位](docs/relay-reasoning.md)、[渠道校验](docs/workbuddy-channel-reliability.md) |
| 客户端 | [OpenAI 兼容](docs/openai-clients.md)、[DSH](docs/dsh.md)、[DSH 请求策略](docs/dsh-request-policy.md)、[Hermes](docs/hermes.md)、[FleshOut](docs/fleshout-sync.md) |
| 平台与权益 | [桌面平台](docs/desktop-platforms.md)、[官方 API 平台](docs/free-providers.md)、[Key 录入](docs/free-provider-key.md)、[视频每日权益](docs/video-daily.md)、[独立每日协议](docs/video-independent-daily.md) |
| ZCode | [标准代理接入](docs/zcode.md)，含 3012 的四重内容指纹与诊断顺序 |
| 豆包 | [桌面同源协议接入](docs/doubao.md)，含模型目录、工具提示词桥、600000 窗口声明与额度签到 |
| 诊断与运行 | [API](docs/api.md)、[用量](docs/usage.md)、[运行中心](docs/operations-center.md)、[客户端更新](docs/client-updates.md)、[性能与取消隔离](docs/performance-and-correctness.md) |
| 全部已有专题 | [专题索引](docs/getting-started.md#专题手册索引)，保留原主页的完整后端专题入口 |

## 许可与致谢

原创实现采用 [MIT](LICENSE)；复用代码、可选独立组件和平台素材保留各自许可与归属。[第三方声明](THIRD_PARTY_NOTICES.md)、[适配归属](docs/provider-attributions.md)、[平台图标来源](docs/platform-icon-sources.md)和[完整致谢](#许可与致谢)分别列明。可选 ZCode 标准代理 runtime 的许可与历史上下文组件不同，以对应第三方声明为准。平台商标和图标不视为本项目原创品牌资产。

兼容名称继续保留：npm 包 `dsh-ai-credit-gateway`，CLI / DSH Provider `ai-credit`。平台、参考项目与本项目各自维护；功能以当前公开实现、你的账号资格和实际服务端结果为准。

<details>
<summary>完整上游与设计参照致谢</summary>

原创实现采用 [MIT](LICENSE)。可选 ZCode 标准代理使用的上游 v4.8.5 runtime 采用 **CC-BY-NC-SA-4.0**，与历史 `vendor/zcode-context` 固定提交的 MIT 声明分开记录，不因本仓库 MIT 声明而变更。第三方保留版权头、完整许可证、固定来源与修改说明，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。代码复用、独立组件与设计/协议参照分开记录，不把上游整项目功能当成本项目功能。

| 项目 | 使用方式 |
|---|---|
| [dingminhua/dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy) / [hawklithm/workbuddy2api](https://github.com/hawklithm/workbuddy2api) | WorkBuddy bridge / DSML 复用，保留 MIT 与解析器来源 |
| [dingminhua/dsh-connect-trae](https://github.com/dingminhua/dsh-connect-trae) | 身份、目录、区域、SOLO bridge 与签到模块 |
| [spirodelazz/ide-daily-checkin](https://github.com/spirodelazz/ide-daily-checkin) / [88lin/workbuddy-auto-signin](https://github.com/88lin/workbuddy-auto-signin) | 本机凭据助手，不直接执行其成长/抽奖 |
| [changexbc/workbuddy-switch](https://github.com/changexbc/workbuddy-switch) | 登录/交换格式、账号整理、会话复制、到期轮换和 CLI 存活门控参照；独立适配 Node/WinForms，范围见功能对照，不冒称其全部客户端切换/悬浮窗/自动更新 |
| [linguo2625469/workbuddy2api-panel](https://github.com/linguo2625469/workbuddy2api-panel) | 池、额度/限流、任务协议与卡片组织，未移植 Go/Web UI |
| [Ebony-Vinyl/dsh-our-free-model](https://github.com/Ebony-Vinyl/dsh-our-free-model) | CodeArts/小浣熊续期、额度与分类参照，不复制匿名渠道或整仓承诺 |
| [tashfeenahmed/freellmapi](https://github.com/tashfeenahmed/freellmapi) / [bowenliang123/dsh-context](https://github.com/bowenliang123/dsh-context) | 同款供给、免费平台与活动组织，未复制程序/素材 |
| [ZlaxeyX/workbuddy-auto-checkin](https://github.com/ZlaxeyX/workbuddy-auto-checkin) | 每日幂等/计划任务参照，未照搬旧端点 |
| [wangmingdong/workbuddy-signin](https://github.com/wangmingdong/workbuddy-signin) | MiniMax 签到与积分卡片组织 |
| [Shuffle-1992/TraeSign](https://github.com/Shuffle-1992/TraeSign) | ZCode 登录形状与验证流程 |
| [TriDefender/zcode-api](https://github.com/TriDefender/zcode-api) | 历史三个上下文模块保留原提交 MIT 声明与 vendor NOTICE；可选完整标准代理固定 v4.8.5 / CC-BY-NC-SA-4.0，许可与改动另记 |
| [wicm84266964/Buddy2api](https://github.com/wicm84266964/Buddy2api) | 千问协议助手与完整许可 |
| [MiniMax-AI/minimax-code](https://github.com/MiniMax-AI/minimax-code) | 官方目录/Mavis/Matrix 核对，独立统一映射 |
| [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | bundle / Provider / PiAiAdapter 契约 |
| [router-for-me/CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI) | 独立 Antigravity 本机桥，不打包 |
| [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) | 可选执行点适配与 UI 差异补丁，保留 MIT；不打包完整客户端/用户数据 |
| [hucuyuu/zhipu-balance](https://github.com/hucuyuu/zhipu-balance) | 智谱余额端点线索 |
| [cmochance/codex-app-transfer](https://github.com/cmochance/codex-app-transfer) / [0xgetz/minimax-agent-automation](https://github.com/0xgetz/minimax-agent-automation) | 目录/持久化登录观察，未纳入批量注册 |
| [jsongo/buddy-proxy](https://github.com/jsongo/buddy-proxy) | Qoder COSY 签名/信封/端点移植，完整许可 |
| [xxhhlk/raccoon2api](https://github.com/xxhhlk/raccoon2api) / [Patrick130306/loomy2api](https://github.com/Patrick130306/loomy2api) | 小浣熊/Loomy 交叉参考，独立实现 |
| [rockswang/wild-work](https://github.com/rockswang/wild-work) | 协议交叉参照，未复制 |
| [RobbsLuo/Coding2API](https://github.com/RobbsLuo/Coding2API) / [Jasery/opencode-lobster-auth](https://github.com/Jasery/opencode-lobster-auth) | CodeArts 签名移植/Lobster 协议，归属见平台来源 |
| [netease-youdao/LobsterAI](https://github.com/netease-youdao/LobsterAI) | 官方协议核对，客户端独立安装 |
| [denysvitali/llm-proxy](https://github.com/denysvitali/llm-proxy) | 查阅说明，许可不明确，未复制 |
| [BeUI](https://beui.dev/) / [shadcn/ui](https://ui.shadcn.com/) / [Rare UI](https://www.rareui.com/) / [Transitions](https://transitions.dev/) / Galaxy / HTMLrev | 视觉/动效参照，**未复制实现**，不打包其 React 组件 |

WB 完整 MIT 文本及固定提交另见 [参考声明模块](src/workbuddy-reference-license.mjs)。平台图标属于各平台商标资源，不视为本项目原创品牌资产。

感谢以上作者与贡献者。上游项目、平台服务和本项目独立维护；具体能力以本仓库实现、账号资格和实际服务端回执为准。

</details>
