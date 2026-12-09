# dsh-approval-reminder

[Русский](README.md) | [English](README.en.md) | **中文**

[![check](https://github.com/alexey-marochkin/dsh-approval-reminder/actions/workflows/check.yml/badge.svg)](https://github.com/alexey-marochkin/dsh-approval-reminder/actions/workflows/check.yml) [![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

这是 [alexey-marochkin 的分支](https://github.com/alexey-marochkin/dsh-approval-reminder)，基于 [In-clude 的原版](https://github.com/In-clude/dsh-approval-reminder)。本页说明 **0.9.2（2026-12-01）** 在 Windows 上的行为，适用于 DSH Desktop 或 Microsoft Edge 中的 DSH Web。

## 什么时候会提醒？

| 你在哪里 | 遇到提问、审批或一轮任务结束时 |
| --- | --- |
| 正在看发生事件的会话，页面可见且窗口有焦点 | 不弹桌面通知；启用「页面内提醒提示音」后会响两声（默认开启）。 |
| 正在看同一窗口中的另一个会话 | 发出 Windows 桌面通知，即使 DSH 仍有焦点。 |
| 正在用其他应用，或 DSH 页面隐藏、窗口最小化 | 不论选中了哪个会话，都发出桌面通知。 |

离开仍在等待回答或审批的会话时，同一请求只补发一次通知。提问通知显示第一道题和会话名；审批通知显示原因和会话名。通知上没有「允许 / 拒绝」按钮：点击只打开相应会话，答案和审批仍由你在会话中提交。

「任务完成通知」默认开启，可同时关闭完成通知和完成提示音，不影响提问和审批。子代理会话结束时不提醒。「全局提醒提示音」默认关闭；启用且音频可用时，用插件的两声提示音替代通知原有的声音。音频需先在 DSH 中点击或按键解锁。

## 安装与权限

在 **设置 → 插件** 中安装 `github:alexey-marochkin/dsh-approval-reminder`。npm 上同名的包是上游原版。用命令行时，请按使用的客户端选择其一：

```powershell
# DSH Desktop
dsh plugin --profile desktop add alexey-marochkin/dsh-approval-reminder
# DSH Web（Edge）
dsh plugin --profile web add alexey-marochkin/dsh-approval-reminder
```

在 **设置 → 通知提醒 → 审批桌面通知** 中允许通知。「发送测试通知」只检查通知是否可见：它不关联会话，也不测试窗口激活。Windows 将 **DeepSeek Harness** 和 **Microsoft Edge** 视为不同的发送方；Edge 还需要站点通知权限。保持 DSH Desktop 或 DSH Web 打开，只有 headless/API 客户端不会显示 Windows 通知。插件不使用 Service Worker 或 Push。全屏或 Windows「请勿打扰」可能隐藏横幅。

![Windows 11 的系统通知设置](docs/images/windows11-notification-settings.png)

## 点击通知：打开会话和激活窗口是两步

点击真实的提问、审批或任务完成通知，客户端用完整的会话 ID 选择来源会话。**仅当点击发生时 DSH Desktop 窗口在后台，且是 Windows 上的主框架**，客户端才额外向本机 DSH 宿主的已认证端点 `POST /api/approval-reminder/activate` 发送空请求。宿主唯一的原生操作是通过系统自带的 Windows PowerShell 打开固定地址 `dsh://open`；请求不带题目、会话 ID、命令或用户提供的 URL。

通知刚创建时不会抢焦点。在 Edge、嵌入的子框架、非 Windows 平台、已经聚焦的 DSH 窗口以及测试通知中，均不触发该原生操作。通知文本不发送到外部服务。Windows 是否最终将 DSH 窗口置于前台，需要实际观察；如果没有，请用 `Alt+Tab` 返回已经选中的会话。

## 自测与通知日志

1. 在 **设置 → 通知提醒 → 通知日志** 中点击「开始记录」。在会话 A 中让智能体用 `ask_user_question` 提问，不回答；打开会话 B，再点击问题通知，检查当前会话是否变回 A。
2. 单独测试窗口激活：让 A 稍后再提问，先打开 B 并用 `Alt+Tab` 切到其他应用。通知出现时不要切回，**直接点击通知正文**。分别确认：Windows 是否把 DSH 带到了前台？DSH 中是否选中了 A？
3. 回到同一窗口的日志，查看「问题」而非「测试」行。「已请求激活 DSH 窗口」记录请求；随后可能出现「已将请求交给 Windows」或「无法将请求交给 Windows」。请求已转交不等于窗口已在前台。通知对象已创建或浏览器报告已显示，也不等于你看到了横幅。
4. 日志显示本地时间、事件类型和处理步骤，不含会话名、ID 或题目文本。可复制日志；点「停止并清除本页日志」即可结束记录并删除本窗口的日志，不影响提醒。

## 验证状态与开发

- **0.9.1 的实测结果：** 用户在另一个会话和另一个应用中均看到了真实问题的横幅，点击后选中了正确会话。使用其他应用时，DSH 窗口仍在后台，用户需要 `Alt+Tab` 才能看到问题。
- **0.9.2 尚未通过真实点击验证。** 自动测试和「已将请求交给 Windows」都不是窗口已置前的证据。
- 无需构建或额外的运行时包。客户端监听 `uiSession.sessionStatus`，不拦截问答或审批。宿主入口 `index.js` 与 `windows-activation.mjs` 处理受限的本地激活请求。静态检查通过 `node:vm` 解析客户端脚本，通过 `node --check` 检查两个宿主模块的语法，不执行它们。可运行 `node --test scripts/activation.test.mjs` 检查激活逻辑，并运行 `npm test` 检查项目。

在 **设置 → 插件** 禁用或移除此分支。版本历史见 [CHANGELOG.md](CHANGELOG.md)。

[MIT](LICENSE) © 2026 In-clude
