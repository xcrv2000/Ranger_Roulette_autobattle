# 漫游轮盘 · 自走棋 (Roaming Roulette Autobattler)

面向手机竖屏玩家的 **异步 PvP 弹匣老虎机自走棋**，基于纯 TypeScript 全栈 Monorepo（React + Vite + Tailwind + Fastify + Node 24 内置 SQLite），支持单容器一键部署到公开服务器。

在线游玩：<https://123.206.213.52/ranger/>

## 核心玩法特色

- **12 胜夺冠 / 6 负淘汰**：单局 10~15 分钟，每场战前满血、随天数成长最大 HP。
- **3+3 对称对射战场**：双方各自 3 格（1 后排 / 2 中位 / 3 前线），相对距离 `1~5`，固定交替轮次（玩家轮1 → 对手轮1 → 玩家轮2 → 对手轮2…）。
- **默认消耗 + 少数【常驻】**：绝大多数子弹打出后本场消耗，仅少数【常驻】弹可反复抽中；单方弹匣打空提前触发个体递增疲劳，双方打空或同归于尽平局均判真实玩家胜。
- **明日方舟招募式「子弹研发室」**：
  - 开奖前二选一：**打开桌面左侧邮筒**（刷新 6 枚子弹任拿）或 **无视邮筒进入锻造炉**（刷新 4 个饰品，每毁 3 弹换 1 普通饰品；Day 4+ 首位固定刷新 5 把新弹匣科研饰品，毁 7 弹换取）。
  - **「灵感」定向模块**：每回合从 13 标签池（含【续航】）随机刷 6 标签，勾选 0~6 个调整下回合邮筒刷新权重。
  - **自由调仓与单弹匣原地三合一**：未解锁第四弹匣前锁匣可作临时仓库；同弹匣凑齐 3 枚同名同星子弹原地升星；允许携带空弹匣出战。
- **57 张全标签子弹 + 16 普通饰品 + 5 新弹匣（壹/贰/叁/肆/零之枪）**，内置 Day 1~17 冷启动 AI 枪手池与真实玩家异步快照匹配。

## 本地开发

环境要求：**Node.js >= 24**

```bash
npm install
npm test
npm run build
```

启动开发模式（开两个终端）：

```bash
# 终端 1：启动后端 API（默认 http://localhost:3001）
npm run dev:server

# 终端 2：启动前端 Vite 开发服（默认 http://localhost:5173，自动代理 /api）
npm run dev:web
```

或直接以生产单进程模式启动（同时托管前端与 API）：

```bash
npm run build
node apps/server/dist/index.js
# 浏览器打开 http://localhost:3001
```

## 文案集中配置与实机批注迭代

- **子弹 / 饰品 / 新弹匣 / 标签词条说明**：集中在 [packages/shared/src/data/gameTexts.json](packages/shared/src/data/gameTexts.json)
- **界面按钮与提示文案**：集中在 [apps/web/src/data/uiText.json](apps/web/src/data/uiText.json)
- **实机批注与热改工作台**：启动服务打开游戏页面后，右侧（窄屏点右下角 `📝 批注`）自带实机工作台：
  - 支持直接在真实美术资产的运行画面上点选任意区域记录批注，自动持久化至服务端 SQLite 与 `data/dev_annotations.md`（可通过 `/api/dev/annotations/markdown` 直接读取）。
  - 支持在线搜索并修改任意子弹效果、饰品说明、可点击标签词条与界面文案；本地开发时自动写回源码 JSON 文件并实时热刷新界面。
  - 对外正式发布若需隐藏工作台，构建前端时设置 `VITE_HIDE_DEV_TOOLS=true`。

## 后台运营与平衡数据看板

服务端自动在 SQLite 的 `battle_logs`、`telemetry_events`、`snapshots`、`hall_of_fame` 表中记录全量战斗、匹配来源、卡牌/饰品/新弹匣胜率及研发室行为埋点：

- **可视化看板**：浏览器访问 `https://<你的域名>/api/admin/dashboard`（支持按近 24h / 7天 / 14天 / 30天 / 全部筛选）
- **原始 JSON 导出**：`GET /api/admin/stats?days=14`
- **访问保护（可选）**：在容器环境变量中配置 `ADMIN_TOKEN=你的口令`，访问时附加 `?token=你的口令` 或 `Authorization: Bearer <口令>`。

## 挂载到服务器（Docker 一键部署）

将仓库上传至公开 GitHub 后，在服务器上执行：

```bash
git clone https://github.com/xcrv2000/Ranger_Roulette_autobattle.git
cd Ranger_Roulette_autobattle
docker compose up -d --build
```

服务默认只绑定 `127.0.0.1:3001`，SQLite 数据库持久化保存在 `./server-data/roaming-roulette.db`。Docker 构建时默认设置 `VITE_HIDE_DEV_TOOLS=true`，正式部署不显示批注工作台。

如果服务器上已有 Caddy 容器，并且希望由它直接反代本服务，可使用共享网络覆盖文件：

```bash
docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d --build
```

`docker-compose.caddy.yml` 默认加入名为 `danmaku-web_default` 的外部网络；其他环境可用 `SHARED_WEB_NETWORK` 指定网络名。对应的 Caddy 站点中增加：

```caddy
handle /ranger/* {
    reverse_proxy roaming-roulette:3001
}

handle /api/* {
    reverse_proxy roaming-roulette:3001
}

handle /assets/* {
    reverse_proxy roaming-roulette:3001
}

handle /favicon.svg {
    reverse_proxy roaming-roulette:3001
}
```

该游戏的静态资源与 API 使用根路径 `/assets`、`/api`，因此挂在子路径（如 `/ranger/`）时，需要把这两个根路径一并反代到本服务；若独占一个域名，则只需 `reverse_proxy roaming-roulette:3001`。

### Caddy / Nginx 反向代理参考

Caddyfile 示例：

```caddy
your-domain.com {
    reverse_proxy 127.0.0.1:3001
}
```

## 服务器自动部署

线上服务器的 `main` 分支已接入 GitHub Webhook，不使用定时轮询：

- GitHub 在 `main` 收到 push 时 POST 到 `https://123.206.213.52/hooks/ranger-roulette`；服务器用 HMAC-SHA256 校验 `X-Hub-Signature-256`，签名不通过会被拒绝，其他分支会被忽略。
- 校验通过后写入触发文件，systemd path 单元立即启动部署服务；部署的是本次 push 事件中的 commit。
- 下载 GitHub 官方归档并重新构建镜像，构建成功后先启动预检容器做健康检查，通过后再切换正式服务。
- 构建或预检失败不会切换当前运行版本；失败记录会写入日志。
- 自动同步不会覆盖 `server-data/`，SQLite 数据保留在服务器本地。

该服务器直连 `github.com` 的 git 服务不可达，因此使用 GitHub Webhook + GitHub 官方归档；对开发者而言效果一致：本地 `git push` 到 `main` 后即时上线。

服务器上的维护命令：

```bash
systemctl status ranger-autodeploy.path
journalctl -u ranger-autodeploy.service -f
docker logs -f ranger-webhook
```
