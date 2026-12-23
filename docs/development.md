# Prismatic 开发指南

[返回 README](../README.md)

Prismatic 有两个运行阶段。**启动器**负责启动客户端、识别并初始化窗口。**界面脚本**在窗口内继续运行，响应界面变化和用量通知。排查故障时，先确认问题属于哪个阶段。

## 一次启动做了什么

1. [Program.cs](../launcher/Program.cs) 解析参数，检查旧 Prism 后台和已运行的 Codex 实例。普通启动的 Codex 没有可用端点时，启动器提示用户完全退出，不会强制结束进程。
2. [StoreApp.cs](../launcher/StoreApp.cs) 通过 Windows 注册的应用标识启动商店版 Codex，请求一个随机的本机回环调试端口。它读取 `DevToolsActivePort`，核对当前会话、进程、包身份和监听地址。
3. [Client.cs](../launcher/Client.cs) 核对调试端点和窗口地址，通过 Chrome DevTools Protocol（CDP）把内嵌脚本加载到符合条件的主窗口或独立窗口。普通网页、WebView 和浮窗会被过滤。完成后连接关闭，启动器退出。
4. [start.js](../client/start.js) 检查是否已加载，读取偏好并准备 Shadow DOM。[mount.js](../client/mount.js) 挂载控件，监听相关界面变化。重复运行复用同一窗口中的实例。新窗口或整页刷新后可能需要再次运行启动器。
5. 停用时，`dispose()` 解绑事件、断开观察器、取消待执行的绘制、移除附加节点和样式。这个操作不会退出 Codex，也不会关闭其调试端口。

> **维护边界**　端点和页面校验是启动器的一部分。适配新版本时先查明哪一项校验发生变化，保留对非目标进程和页面的拒绝测试。不要把测试页使用的入口替换逻辑复制到正式启动器。

## 改一处功能要看哪些文件

| 目标 | 实现入口 | 应同时检查 |
| --- | --- | --- |
| 改模型名称、菜单过滤、标题或占位符 | [labels.js](../client/labels.js) | 模型菜单展开时才会出现部分节点。检查新对话、已有对话和下拉列表，避免改到消息正文。 |
| 增加侧栏开关 | [data.js](../client/data.js) 的 `navChoices`、[labels.js](../client/labels.js) 的 `updateNavigation()` | [panel.js](../client/panel.js) 根据选项生成复选框。检查未勾选、重新挂载、恢复默认和卸载。 |
| 改设置面板或快捷键 | [panel.js](../client/panel.js) 与 [panel.css](../client/panel.css) | 勾选立即保存，文本保留在草稿中。切换开关不能顺带保存未完成的文本。 |
| 改统计口径或布局 | [data.js](../client/data.js)、[usage.js](../client/usage.js)、[bar.css](../client/bar.css) | 区分会话累计和最近请求。检查会话切换、缺失数据、窄窗口和深色模式。 |
| 适配窗口结构变化 | [start.js](../client/start.js)、[mount.js](../client/mount.js) | 重点检查根节点、窗口是否就绪、目标选择器和清理逻辑。避免在流式输出时反复扫描聊天区域。 |
| 调整开始菜单或旧版切换 | [switch.ps1](../switch.ps1) | 验证快捷方式的目标路径，保留其他安装的同名入口。该脚本不参与日常启动。 |

### 资源如何进入 EXE

[Prismatic.csproj](../launcher/Prismatic.csproj) 把 `client/` 中的 JS、CSS 和 `ice.png` 嵌入程序。[Client.Payload()](../launcher/Client.cs) 先准备样式和图标，再按下列顺序拼接脚本。各文件共享一个闭包，不能随意调整顺序。

```text
data.js → start.js → labels.js → usage.js → panel.js → mount.js
```

[NuGet.Config](../NuGet.Config) 清空了外部包源。当前版本使用 SDK 自带的组件，无需安装 npm 依赖。

增加 JS 文件时还要在 `Client.Payload()` 的列表中安排加载顺序。增加其他类型的资源时，同时核对 [Tests.csproj](../tests/Tests.csproj) 对内嵌资源的声明。

更新冰晶图标时替换 [透明原稿](../tools/Prismatic-ice.png)，在 Windows 上运行 `.\tools\icon.ps1`。将生成的 [Windows 图标](../launcher/Prismatic.ico) 和 [面板小图](../client/ice.png) 一起提交。日常构建直接使用现成的资源。

## 偏好和用量数据

[readPrefs()](../client/data.js) 优先读取 `prismatic.desktop.v1`，其次读取 `auren.desktop.v1` 和更早的整份配置，最后尝试旧 Prism 的模型、侧栏和隐私键。迁移时写入新键，保留旧键。自定义标题、提示和模型别名应当按用户原意保留。

| 字段 | 作用 |
| --- | --- |
| `models` | 以实际模型名为键，`alias` 存展示文字，`hidden` 控制菜单可见性。 |
| `nav`、`hideProfile` | 侧栏可见入口和个人信息按钮的隐藏状态。 |
| `brand`、`hint` | 左上角标题和空输入框的占位文字。 |
| `ring`、`stats`、`latest` | 周额度圈、输入框统计条，以及是否优先显示最近请求的缓存比例。 |

**周额度**优先读原生用量按钮的 `aria-description`。按钮缺失或无周数据时，改用同一窗口收到的 [Codex 用量通知](https://developers.openai.com/codex/app-server/)。`account/rateLimits/updated` 中的七天窗口可能在 `primary` 或 `secondary`。只取 `windowDurationMins = 10080` 的 Codex 额度，用 `100 - usedPercent` 算剩余百分比。五小时和其他用途的限额不能混用。

通知读数只留在当前窗口内存，收到 `account/updated`、到达 `resetsAt` 或停用脚本时清除。缺少重置时间时最多保留 15 分钟。两个来源都没有可用数据时显示虚线圈。脚本不轮询额度接口。

**输入框统计**中的上下文读自输入框附近的原生标签。缓存和 TPS 依赖当前窗口的 `turn/started` 和 `thread/tokenUsage/updated` 通知。处理前会核对来源和当前会话。首个样本建立基线，同一轮内两个有效计数至少相隔 250 毫秒且输出增长时才更新速度。切换会话后应清掉上一会话的样本。

## 验证改动

在 Windows x64 上安装 [.NET 10 SDK](https://dotnet.microsoft.com/zh-cn/download/dotnet/10.0) 及 Chrome 或 Edge。所有命令从仓库根目录执行。

```powershell
.\build.ps1
dotnet run --project tests -- --preview
```

- [build.ps1](../build.ps1) 生成 `release\Prismatic.exe` 并以 `--verify` 检查资源是否可读。这个步骤不验证当前版本的 Codex 界面。
- [Check.cs](../tests/Check.cs) 使用临时浏览器配置加载 [fixture.html](../tests/fixture.html)。只有测试进程会替换页面来源检查。测试同时验证未经替换的正式脚本会拒绝测试页。
- [browser.js](../tests/browser.js) 在模拟页面验证别名、菜单、统计、配置迁移、重复加载和清理。去掉 `-- --preview` 可跳过截图。生成的 `.qa\panel.png` 不会进入 Git。
- 测试通过后，如需在本机验证，先从面板停用已加载的旧脚本，再运行重新构建的 EXE。直接重复启动会保留已加载的版本。验证后完全退出 Codex，再从官方入口启动即可恢复原生界面。

### Codex 更新后如何定位问题

| 症状 | 优先检查 |
| --- | --- |
| 启动器报告找不到窗口 | 先运行 [README 中的状态检查命令](../README.md#排查问题)。依次核对客户端进程、调试端点、受支持的窗口地址和页面就绪条件。 |
| 定制面板可打开，但某个菜单未变化 | 查看该控件的属性和父子结构。先在测试页面复现新结构，再更新对应选择器和断言。 |
| 窗口刷新后消失，或切换对话后重复 | 检查挂载时机、实例标识和清理函数。用测试覆盖反复切换输入框及停用后重新加载。 |
| 输入框出现旧会话的速度或缓存 | 检查会话匹配、轮次变化和采样重置。用两个不同会话的模拟事件添加回归测试。 |

报告问题时附上 Windows 和 Codex 版本、复现步骤、预期与实际表现，以及脱敏后的 `--check` 输出。请勿附上真实对话、账号信息、调试连接地址或完整用户配置。
