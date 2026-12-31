# OpenComma

[English](README.md) · [Русский](README.ru.md) · **中文**

**一个开源、自托管、在后台持续工作的个人智能体。** 思路与 OpenAI 的 Dots 相同：每人一个常驻智能体，有自己的机器、定时任务和记忆。不同的是，服务器、数据和模型全部归你所有。

- **底层是未经修改的 Codex CLI。** 聊天走 `codex app-server`，后台任务和 IDE 走 ACP：自有网关把 ACP 转换到同一个 app-server，不依赖落后于 Codex 的第三方适配器。
- **主动工作。** 定时任务自动拉取你的对话，维护一份"关于用户的一切"本体，并把建议推送到信息流。
- **本体就是 markdown + git**，采用 [ontoship](https://github.com/vakovalskii/ontoship) 格式：人物、项目、偏好、习惯、目标、日记、收件箱。可以直接阅读和手动修改。
- **ACP 是通用集成层。** 同一个智能体、同一份记忆，可通过 `opencomma-acp` 接入 bb、Zed、JetBrains 和 Orca。
- **隔离。** 每个用户一个 gVisor 容器，没有直接的互联网访问（唯一出口是 egress 代理），登录需要密码和 2FA。

一页看懂架构：[docs/architecture.html](docs/architecture.html)（俄文）。

基于 Paddock 网页控制台（MIT）：四窗格控制台在 `/`，Dot 在 `/dot`。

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

完整对比及可借鉴之处：[docs/reference/opendots-comparison.md](docs/reference/opendots-comparison.md)（英文）。

## 目录结构

| 目录 | 内容 |
|---|---|
| `web/` | Next.js：Dot（`/dot`）、控制台、2FA 登录、聊天 WS 桥、集成入口 `/acp`、`/api/proactive` |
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
| `bootstrap` | 每小时 | 创建或修复 `/workspace/me` |
| `sources` | 每 15 分钟 | Bitrix24、新的 Telegram 和 ChatGPT 导出、浏览器中的实时 Telegram → `/workspace/sources` |
| `observe` | 每 30 分钟 | 从聊天、代码和数据源中提取稳定事实 → 本体，并写当日摘要 |
| `morning` | 工作日 9:00 | 在 `inbox/` 中给出今天的 1–3 条建议 |
| `curate` | 3:30 | 合并重复、清理过时事实、重建索引和图谱 |

在容器中添加自己的任务：`docker compose exec proactive-<user> node proactive.mjs add <id> "<cron>" "<任务>"`。另有 `list`、`run <id>`、`enable`、`disable`。

无人值守时，智能体不发送、不删除、不花钱、不推送。它只自动接受"仅此一次"的权限；其余一律拒绝，并在收件箱中留下建议。

## 运行

需要：
- **虚拟机**：Ubuntu 24.04，1–2 人用 2 vCPU / 4 GB / 40 GB，Docker 及 compose 插件。
- **gVisor**：安装 `runsc`，在 `/etc/docker/daemon.json` 中注册并加上 `"runtimeArgs": ["--network=host"]`（使用容器自身的网络命名空间；否则 gVisor 下 Docker 内部 DNS 无法解析，harness 连不上 `egress`），重启 Docker，并在 `.env` 中设置 `HARNESS_RUNTIME=runsc`。小规格虚拟机还需设置 `HARNESS_CPUS` 和 `HARNESS_MEM`。
- **域名**：例如 `dot.example.com`，A 记录指向虚拟机 IP。主机上的 Caddy 或 Traefik 签发 TLS 并代理到 `127.0.0.1:8088`。在 `secrets/web.env` 中把同一地址设为 `PUBLIC_URL`，否则浏览器 WebSocket 会被拒绝（防 CSWSH）。
- **模型**：在界面中用 device code 登录 ChatGPT，或任何支持 Responses API 的 OpenAI 兼容服务。

```bash
git clone https://github.com/<you>/opencomma && cd opencomma
mkdir -p secrets/egress && cp docs/ops/web.env.example secrets/web.env   # PUBLIC_URL、BETTER_AUTH_SECRET
cp docs/ops/gost.yaml.example secrets/egress/gost.yaml                     # 代理：见"代理"
./add-user.sh me --admin            # harness 与集成令牌，users/me.yml
EDGE_BIND=127.0.0.1 docker compose up -d --build
docker compose exec web npm run create-user -- me@hub.local '<密码>'
```

然后打开 `https://dot.example.com/dot`。

更多：[docs/ops/deploy.md](docs/ops/deploy.md)（部署方式沿用 Paddock）。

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

```bash
npm i -g ./clients            # 或 npx opencomma-acp
export OPENCOMMA_URL=wss://dot.example.com/acp
export OPENCOMMA_TOKEN=$(cat secrets/integrations/me.token)
```

- **bb、Zed、JetBrains**：添加 ACP 智能体，命令为 `opencomma-acp`，并设置上述环境变量。
- **Orca 和任意终端**：把同一命令作为 CLI 智能体。

智能体、记忆和本体都在服务器上，所以无论在哪里，回答你的都是同一个 Dot。

## 数据源

- **Bitrix24**：带 `im` 权限的入站 webhook。在 harness 环境中设置 `BITRIX24_WEBHOOK`。
- **Telegram 归档**：Telegram Desktop → 导出，JSON 格式。把 `result.json` 放入 `/workspace/inbox/telegram/`。
- **Telegram 实时会话**：`docker compose --profile browser up -d browser-<user>`，通过 KasmVNC（经 SSH 隧道）扫码登录一次。智能体通过 CDP 读取标签页。
- **ChatGPT**：Settings → Data controls → Export。把 `conversations.json` 放入 `/workspace/inbox/chatgpt/`。

## 状态

原型。已可用并测试：镜像构建、ACP 桥、调度器（经测试用 ACP 智能体完成一轮）、stdio 客户端、cron、web 类型检查。待完成：
- 在真实虚拟机上运行；
- 无需 SSH 隧道的浏览器登录；
- 在界面中编辑任务；
- 在界面中浏览本体（ontoship 图谱）；
- Telegram 通知。

## 许可证

MIT。包含 Paddock 代码（MIT）和 ontoship 技能（MIT，`harness/skills/ONTOSHIP-LICENSE`）。
