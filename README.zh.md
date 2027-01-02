# OpenComma

[English](README.md) · [Русский](README.ru.md) · **中文**

**一个开源、自托管、在后台持续工作的个人智能体。** 思路与 OpenAI 的 Dots 相同：每人一个常驻智能体，有自己的机器、定时任务和记忆。不同的是，服务器、数据和模型全部归你所有。

- **底层是未经修改的 Codex CLI。** 聊天走 `codex app-server`，后台任务和 IDE 走 ACP：自有网关把 ACP 转换到同一个 app-server，不依赖落后于 Codex 的第三方适配器。
- **主动工作。** 定时任务自动拉取你的对话，维护一份"关于用户的一切"本体，并把建议推送到信息流。
- **本体就是 markdown + git**，采用 [ontoship](https://github.com/vakovalskii/ontoship) 格式：人物、项目、偏好、习惯、目标、日记、收件箱。可以直接阅读和手动修改。
- **ACP 是通用集成层。** 同一个智能体、同一份记忆，可通过 `opencomma-acp` 接入 bb、Zed、JetBrains 和 Orca。
- **隔离。** 每个用户一个 gVisor 容器，没有直接的互联网访问（唯一出口是 egress 代理），登录需要密码和 2FA。

一页看懂架构：[docs/architecture.html](docs/architecture.html)。安全模型与审计：[SECURITY.md](SECURITY.md)。

基于 Paddock 网页控制台（MIT）。

## 界面一览

<img src="docs/images/en-chat.webp" alt="聊天：智能体读取文件、运行命令、搜索网页并用表格回答" width="100%">

### 首次启动

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-login.webp" alt="1. 登录" width="100%">

**1. 登录**：使用安装时创建的邮箱和密码。

</td>
<td width="50%" valign="top">

<img src="docs/images/en-model.webp" alt="2. 连接模型" width="100%">

**2. 连接模型**：Settings → ChatGPT account → Get code。打开链接并输入代码；也可以粘贴 OpenAI API 密钥。

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-welcome.webp" alt="3. 打个招呼" width="100%">

**3. 打个招呼**，或者直接交给它一件事。

</td>
<td width="50%" valign="top">

<img src="docs/images/en-connections.webp" alt="4. 连接数据源" width="100%">

**4. 连接数据源**：在 “Connections” 中添加 Telegram 机器人、聊天记录、ChatGPT 导出、Bitrix24。

</td>
</tr>
</table>

### 日常使用

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-news.webp" alt="News and reports" width="100%">

**News and reports**：智能体的发现和建议，最新的在最上面。

</td>
<td width="50%" valign="top">

<img src="docs/images/en-jobs.webp" alt="Background jobs" width="100%">

**Background jobs**：它在关注什么、何时运行，以及每次运行的日志。在聊天中即可添加或修改任务。

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-memory.webp" alt="Memory" width="100%">

**Memory**：它对你的了解，以 markdown 文件图谱呈现。

</td>
</tr>
</table>

### 常用设置

点击左下角的齿轮打开设置。通常只需设置一次：

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-settings-codex.webp" alt="Codex" width="100%">

</td>
<td valign="top">

**Codex**

默认模型和推理强度、网页搜索、自定义指令。这里使用 “never ask” 和完全访问是正常的：容器本身就是沙箱。

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-settings-proxy.webp" alt="Proxies（仅管理员）" width="100%">

</td>
<td valign="top">

**Proxies**（仅管理员）

当服务器所在地无法访问模型 API 时需要。优先使用最上面的代理，其余为备用。智能体浏览器的代理在侧边栏的 “Proxy” 中。

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-settings-2fa.webp" alt="OpenComma login" width="100%">

</td>
<td valign="top">

**OpenComma login**

修改密码并启用 2FA：输入密码，用 Authy 或 Google Authenticator 扫描二维码，保存备用代码。

</td>
</tr>
</table>

### 手机端

在手机上打开网站并添加到主屏幕，即可像应用一样使用。

<img src="docs/images/en-phone-chat.webp" alt="手机端" width="280"> <img src="docs/images/en-phone-news.webp" alt="手机端" width="280">

<sub>界面提供英文和俄文，截图为英文版。图中的人物和数据均为虚构。重新截图：<code>node tests/screenshots.mjs</code>。</sub>

## 为什么叫逗号

句号结束一句话，逗号让它继续。这个智能体也一样：它记得你停在哪里，并从那里接着做。*Comma*（逗号）与 *coma*（昏迷）只差一个字母，而多数助手在你关掉标签页后就陷入“昏迷”。它不会：你睡觉时，定时任务照常运行。

## OpenComma 与 OpenDots

[OpenDots](https://github.com/CopilotKit/OpenDots) 是 CopilotKit 的 Dots 风格开源模板，自 2026-12-19 起不再维护，已作为皮肤并入 OpenBot。

| | **OpenComma** | **OpenDots** |
|---|---|---|
| 智能体引擎 | 未修改的 Codex CLI | 基于 TanStack AI + CopilotKit runtime 的自研循环 |
| 对话存放位置 | 你自己的服务器 | CopilotKit Intelligence（云端，或需登录 CopilotKit 的本地版） |
| 关于你的记忆 | markdown + git 本体：人物、项目、习惯、目标 | 用户设定的偏好 + 通过 Intelligence 学到的技能 |
| 后台工作 | cron 任务：数据源、观察、晨报、夜间整理 | 定时轮次，审查后重试 |
| 接入其他工具 | **ACP**：bb、Zed、JetBrains、Orca | 通过 Channels SDK 接入 Slack |
| 隔离 | 每用户一个容器、gVisor、仅经 egress 出网 | 应用与浏览器分容器，按工具授权 |
| 模型 API 被屏蔽时 | 带故障切换的代理链 | 未涉及 |
| 用户 | 多用户，2FA | 单一所有者 |
| 语音、页面 | 无 | 通话、带页面编辑器的 Spaces |

完整对比及可借鉴之处：[docs/reference/opendots-comparison.md](docs/reference/opendots-comparison.md)（英文）。与 Hermes Agent、OpenAI Dots、OpenClaw、Manus、OpenHands、Agent Zero 的对比：[docs/reference/vm-agents-comparison.md](docs/reference/vm-agents-comparison.md)（英文）。

## 目录结构

| 目录 | 内容 |
|---|---|
| `web/` | Next.js：控制台（最多四个聊天、后台任务、浏览器、代理）、2FA 登录、聊天 WS 桥、集成入口 `/acp`、`/api/proactive` |
| `harness/` | harness 镜像：Codex CLI、ACP 网关（`acp-bridge.mjs`）、ontoship 技能、导入器 |
| `harness/importers/` | Bitrix24（`im` webhook）、Telegram 导出（JSON）、ChatGPT 导出（`conversations.json`） |
| `proactive/` | 调度器：cron、ACP 客户端、内置任务（`builtin-jobs.json`）、通用指令（`preamble.md`） |
| `clients/` | `opencomma-acp`：面向 IDE 和终端的 stdio ACP 智能体 |
| `users/_template.yml` | 每个用户的服务：`harness-*`、`proactive-*`，可选 `browser-*` |
| `edge/`、`docker-compose.yml` | nginx 入口、web、egress（gost） |
| `docs/` | ontoship 格式的知识库 |

## 内置后台任务

| id | 时间 | 作用 |
|---|---|---|
| `bootstrap` | 4:15 | 创建或修复 `/workspace/me` |
| `sources` | 8:00、20:00 | Bitrix24、新的 Telegram 和 ChatGPT 导出、浏览器中的实时 Telegram → `/workspace/sources` |
| `observe` | 10:00、14:00、18:00、22:00 | 从聊天、代码和数据源中提取稳定事实 → 本体，并写当日摘要 |
| `morning` | 工作日 9:00 | 在 `inbox/` 中给出今天的 1–3 条建议 |
| `curate` | 3:30 | 合并重复、清理过时事实、重建索引和图谱 |

时间以你浏览器的时区为准。

在容器中添加自己的任务：`docker compose exec proactive-<user> node proactive.mjs add <id> "<cron>" "<任务>"`。另有 `list`、`run <id>`、`enable`、`disable`。

智能体无需逐步审批即可工作：每一轮最长 2 小时，超时即中断。硬性边界不变：没有明确的"同意"，它不会以你的名义发送任何内容、不删除你的东西、不花钱、不推送；破坏性命令由 harness 规则（`harness/opencomma.rules`）拦截。凡是需要你决定的事，都会变成 `inbox/` 中的一条建议。

**通知**可发到任意即时通讯工具：Telegram 机器人、任意入站 webhook（Slack、Mattermost、Discord、Rocket.Chat、Bitrix24）或 ntfy 推送。把 `docs/ops/notify.env.example` 复制到 `secrets/notify/<user>.env`；用 `docker compose exec proactive-<user> node proactive.mjs notify-test` 检查。带 `"notify": true` 的任务（晨报、观察）以及每次失败的运行都会推送。

**在 Telegram 中对话：**让智能体连接机器人，并提供 @BotFather 的令牌。之后向机器人发送文字和照片，智能体会在那里回复。机器人只响应你的私聊。

## 让智能体帮你安装

把下面这段交给 Claude Code、Codex 或任何能通过 SSH 访问一台全新虚拟机的编程智能体：

```text
Install OpenComma from https://github.com/vakovalskii/opencomma on the VM <ip> (Ubuntu 24.04, root over SSH).
1. Install Docker with the compose plugin and gVisor (runsc). Register runsc in /etc/docker/daemon.json with
   "runtimeArgs": ["--network=host"], restart Docker, set HARNESS_RUNTIME=runsc in .env.
2. Clone the repo to /home/opencomma/opencomma under a non-root user.
3. secrets/web.env from docs/ops/web.env.example: random BETTER_AUTH_SECRET, PUBLIC_URL=https://<domain>.
4. secrets/egress/gost.yaml from docs/ops/gost.yaml.example. Check from the VM: curl https://api.openai.com/v1/models.
   403 unsupported_country means the VM needs an upstream proxy in the chain (see "Network layers").
5. ./add-user.sh me --admin, then EDGE_BIND=127.0.0.1 docker compose up -d --build.
6. docker compose exec web npm run create-user -- <email> <random password>; keep the password in secrets/<user>.password.
7. Caddy on the host: caddy reverse-proxy --from <domain> --to 127.0.0.1:8088 (A record must already point at the VM).
8. Verify: https://<domain>/login returns 200; run tests/live/audit.mjs as described in tests/live/README.md (after the model sign-in).
Do not print secrets in the chat. Report the URL, where the password is, and what is still missing.
```

首次登录后，OpenComma 会先提示开启 2FA，然后登录 ChatGPT（device code）或添加其他模型服务商。

## 托管

任何运行 Ubuntu 22.04/24.04 的 KVM 虚拟机都可以：gVisor 以 `systrap` 模式运行，不需要嵌套虚拟化。

| 服务商 | 说明 |
|---|---|
| **Timeweb Cloud** | 已测试（ru-2，2 vCPU / 4 GB，3 640 ₽/月）。俄罗斯 IP：访问模型 API 需要上游代理层 |
| Selectel、VK Cloud、Yandex Cloud | 同 Timeweb：适合数据留在俄罗斯，必须配上游代理 |
| Hetzner Cloud | 欧盟最便宜（CX22/CPX21），可直连模型 API |
| DigitalOcean、Vultr、Linode（Akamai）、Scaleway、OVHcloud | 直连模型 API，按小时计费 |
| AWS EC2 / Lightsail、Google Compute Engine、Azure | 可用；GCP 的 GKE Sandbox 还原生提供 gVisor |
| 自有机器（NUC、家用服务器） | 可用；用 Caddy 或隧道提供 TLS |

资源规格见下文"扩展"。

## 手动运行

需要：
- **虚拟机**：Ubuntu 24.04，1–2 人用 2 vCPU / 4 GB / 40 GB，Docker 及 compose 插件。
- **gVisor**：安装 `runsc`，在 `/etc/docker/daemon.json` 中注册并加上 `"runtimeArgs": ["--network=host"]`（使用容器自身的网络命名空间；否则 gVisor 下 Docker 内部 DNS 无法解析，harness 连不上 `egress`），重启 Docker，并在 `.env` 中设置 `HARNESS_RUNTIME=runsc`。小规格虚拟机还需设置 `HARNESS_CPUS` 和 `HARNESS_MEM`。
- **域名**：例如 `comma.example.com`，A 记录指向虚拟机 IP。主机上的 Caddy 或 Traefik 签发 TLS 并代理到 `127.0.0.1:8088`。在 `secrets/web.env` 中把同一地址设为 `PUBLIC_URL`，否则浏览器 WebSocket 会被拒绝（防 CSWSH）。
- **模型**：在界面中用 device code 登录 ChatGPT，或任何支持 Responses API 的 OpenAI 兼容服务。

```bash
git clone https://github.com/<you>/opencomma && cd opencomma
mkdir -p secrets/egress && cp docs/ops/web.env.example secrets/web.env   # PUBLIC_URL、BETTER_AUTH_SECRET
cp docs/ops/gost.yaml.example secrets/egress/gost.yaml                     # 代理：见"代理"
./add-user.sh me --admin            # harness 与集成令牌，users/me.yml
EDGE_BIND=127.0.0.1 docker compose up -d --build
docker compose exec web npm run create-user -- me@hub.local '<密码>'
```

然后打开 `https://comma.example.com`。

更多：[docs/ops/deploy.md](docs/ops/deploy.md)（部署方式沿用 Paddock）。

## 隔离

推荐的分层是 **虚拟机 → Docker → gVisor**，每个用户一个容器：

| 层 | 防住什么 |
|---|---|
| 虚拟机 | 你的其他业务和笔记本不与智能体共用内核 |
| gVisor（`runsc`） | 智能体的系统调用落在 gVisor 的用户态内核，而不是宿主机内核：逃逸容器需要 gVisor 漏洞再加宿主机漏洞 |
| Docker | 非 root（uid 1000），`cap_drop: ALL`，`no-new-privileges`，CPU 和内存限制，不挂载 Docker socket |
| 网络 | harness 位于 `internal` 网络：除 `egress` 代理外完全没有出网路径；局域网、宿主机和云元数据在代理处被屏蔽 |
| 密钥 | harness 只能看到自己的 capability 令牌；模型密钥存在它自己的 `auth.json` 中；web 密钥和其他用户的卷都不挂载 |
| web | 密码 + TOTP 2FA，WebSocket origin 校验（`PUBLIC_URL`），ACP 使用每用户独立的集成令牌 |

在自己的容器里，智能体可以自由行动：Codex 自带的沙箱已关闭（`danger-full-access`），因为容器本身*就是*沙箱，也没有逐步审批。智能体出错的最坏结果，只会波及它自己的工作区和它自己的模型账号。

## 扩展

一个智能体 = `harness-<user>` + `proactive-<user>`（+ 可选的 `browser-<user>`）。在测试虚拟机上的实测：

| | 空闲 | 执行一轮时 |
|---|---|---|
| harness（Codex app-server + ACP 网关） | 约 250 MB 内存，CPU 约 0 | 0.5–1 GB，执行命令时占 1 vCPU |
| proactive（调度器） | 约 30 MB，上限 128 MB | 相同 |
| 浏览器（Chromium，可选） | 约 400 MB | 最多 2 GB |
| 磁盘 | 镜像 1.4 GB，所有用户共享；每用户约 200 MB + 其数据 | |

经验值：**4 GB 虚拟机 2–3 个智能体，8 GB 6–8 个，16 GB 12–15 个**（各轮很少重叠；请设置 `HARNESS_MEM` 和 `HARNESS_CPUS`）。用 `./add-user.sh <name>` 和 `docker compose up -d` 添加成员；每人有独立的卷、令牌和任务。一台虚拟机不够时，可把用户分到同一域名后的多台虚拟机（按用户路由 `/acp` 和 WebSocket），或把每用户的 compose 文件迁到 Kubernetes，使用 `runtimeClassName: gvisor`。

**智能体如何常驻。** harness 容器一直运行（`restart: unless-stopped`）。它的 home 卷保存模型登录、会话线程和技能；`/workspace` 保存本体和数据源。重建或升级镜像不会丢失任何东西。调度器按 cron 通过 ACP 唤醒它；浏览器和 IDE 连接的是同一批 Codex 线程。

## 网络分层

1. **上游代理（在模型 API 被屏蔽的地区必需）。** `egress`（gost）是唯一出口。配上 HTTP/SOCKS 代理链，或在旁边运行 VLESS/Xray 客户端，智能体就能部署在俄罗斯的虚拟机上并照常访问 OpenAI。
2. **浏览器用的住宅代理。** 电商和分类信息网站（Avito、Ozon 等）会屏蔽数据中心 IP。给浏览器单独一条经住宅或家庭代理的链：即 `docs/ops/gost.yaml.example` 中的第二个 gost 服务 `:8081`；在 `.env` 中设置 `BROWSER_PROXY=egress:8081`。模型流量仍走第一条链。
3. **更换模型。** Codex 可对接任何支持 Responses API 的 OpenAI 兼容服务，因此可以用 vLLM、SGLang 或 Ollama 运行 Qwen、DeepSeek 等开源模型来替代 ChatGPT 订阅，部署在自己的 GPU 机器或服务商处：

   ```toml
   # ~/.codex/config.toml in the harness (Settings → Codex in the UI)
   model = "qwen3-coder"
   model_provider = "local"
   [model_providers.local]
   name = "local vLLM"
   base_url = "http://gpu-box:8000/v1"
   wire_api = "responses"
   ```

   把服务商主机加入 gost 的 bypass 或代理链，确保 harness 能访问到它。

## 代理（egress）

harness、web 和浏览器只能通过 `egress` 容器（gost）访问互联网。harness 本身没有外网：它们位于 `internal` 网络中。
- **配置**：`mkdir -p secrets/egress && cp docs/ops/gost.yaml.example secrets/egress/gost.yaml`。
- **模式**：
  - 直连：虚拟机所在地可以访问模型 API 时，删除 `chain`；
  - 代理链：API 被屏蔽时，使用带故障切换的外部 HTTP/SOCKS5 代理链。
- **始终屏蔽**：局域网、宿主机和云元数据（`169.254.169.254`）。
- **管理**：在界面中（设置 → 代理）通过 gost API `:18080` 实时修改代理。API 密码需同时写在 `gost.yaml` 和 `secrets/web.env`（`GOST_API_PASS`）中。
- **已用 gost 3.3.2 测试**：外部网站返回 200，局域网和元数据返回 503。

## 将智能体接入 IDE（ACP）

ACP 由我们自己的网关（`harness/acp-bridge.mjs`）提供：对外讲 ACP，对内连 Codex app-server，所以一个 ACP 会话就是一个普通的 Codex 线程，与网页聊天共享同样的记忆、技能和本体。提示中的图片、工具调用、计划和取消操作都会被映射。

```bash
npm i -g ./clients            # 或 npx opencomma-acp
export OPENCOMMA_URL=wss://comma.example.com/acp
export OPENCOMMA_TOKEN=$(cat secrets/integrations/me.token)
```

- **bb、Zed、JetBrains**：添加 ACP 智能体，命令为 `opencomma-acp`，并设置上述环境变量。
- **Orca 和任意终端**：把同一命令作为 CLI 智能体。

智能体、记忆和本体都在服务器上，所以无论在哪里，回答你的都是同一个 OpenComma。

## 数据源

- **Bitrix24**：带 `im` 权限的入站 webhook。在 harness 环境中设置 `BITRIX24_WEBHOOK`。
- **Telegram 归档**：Telegram Desktop → 导出，JSON 格式。把 `result.json` 放入 `/workspace/inbox/telegram/`。
- **Telegram 实时会话**：`docker compose --profile browser up -d browser-<user>`，然后在界面的 “Agent's browser” 中扫码登录一次。智能体通过 CDP 读取标签页。
- **ChatGPT**：Settings → Data controls → Export。把 `conversations.json` 放入 `/workspace/inbox/chatgpt/`。

## 在浏览器中

OpenComma 不只显示文字，还原生呈现 Codex 的所有动作：生成的图片、它查看的图片、带输出的 shell 命令、文件修改、网页搜索、计划和工具调用。你可以附加图片、音频和文件（按钮、拖放或粘贴），也可以录语音消息；它们会作为原生图像和音频输入交给 Codex。OpenComma 工作时发送的消息会被引导进正在进行的这一轮。

## 状态

原型，已在真实虚拟机上运行。实时审计（`tests/live/audit.mjs`）全部通过：模型选择、聊天、shell 工具、重连后的记忆、steering、免审批运行、破坏性命令防护、egress（可访问模型 API，元数据和直连出口被屏蔽）、本体写入、自我认知、图像生成、视觉、ACP。待完成：
- 在界面中编辑任务（目前通过聊天）；
- 浏览器中的实时语音（Codex `in_app_voice`）。

## 许可证

MIT。包含 Paddock 代码（MIT）和 ontoship 技能（MIT，`harness/skills/ONTOSHIP-LICENSE`）。
