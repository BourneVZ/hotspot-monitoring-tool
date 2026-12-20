# HotPulse 热点监控工具

HotPulse 是一个面向 AI 编程创作者、金融内容博主与趋势研究者的热点监控工作台。它会从 23+ 信息源持续抓取候选内容，使用 AI 判断相关性与可信度，并通过浏览器实时推送和 Webhook 把真正值得关注的信号尽快送达。

## 项目定位

- 适合需要尽早发现热点、验证真假、快速形成内容判断的人
- 覆盖 AI 模型发布、宏观政策变化、行业动态等高波动主题
- 不只是搜索聚合，而是强调多源交叉验证与 AI 审核解释

## 当前能力

- 支持创建两类任务：`关键词监控` 与 `范围热点发现`
- 聚合 23+ 信息源：Google News RSS、DuckDuckGo、HackerNews、Reddit、X/Twitter、Brave Search、官方 AI Newsroom、百度、Bing、搜狗、微信公众号、B站、36氪、东方财富、华尔街见闻、V2EX、掘金、Gitee、开源中国、GitHub Trending、Product Hunt 等
- AI 驱动的查询扩展：自动生成中英文同义词、缩写变体，提升多源召回率
- 使用 UniAPI 的 OpenAI 兼容接口做相关性评分（0-100）、重要性分级与真实性判断
- 结构化 AI 审核：返回 relevanceScore、importance、authenticity、actionLevel 等多维字段
- 支持信息流筛选（来源、重要性、关键词、时间范围）与多维排序（热度、相关性、最新发布、最新发现、重要程度）
- 支持浏览器 SSE 实时推送与 Webhook 通知
- Prisma + SQLite 结构化存储，支持高效查询与分页
- 提供中文深色科技风仪表盘，适合长时间盯盘和热点筛选
- 通过自包含 Agent Skill 形式对外复用热点监控能力（无需后端服务）

## 文档

- 需求文档： [docs/requirements.md](docs/requirements.md)
- 技术方案： [docs/technical-solution.md](docs/technical-solution.md)
- 前端重构记录： [docs/frontend-redesign.md](docs/frontend-redesign.md)

## 技术栈

### 后端

- Node.js 22
- Express 5
- Prisma ORM + SQLite
- node-cron
- Cheerio + RSS Parser
- OpenAI SDK（接入 UniAPI）

### 前端

- React 19 + TypeScript
- Vite 8
- Tailwind CSS v4
- motion
- Lucide React
- 基于 Aceternity UI 思路落地的 `Spotlight`、`HoverBorderGradient`、`CardSpotlight`、`FilterSortBar` 组件

## 目录说明

- `src/`：后端服务与业务逻辑
- `src/services/`：核心服务层（多源采集、AI 审核、查询扩展、通知分发、调度器）
- `src/store/`：数据存储层（Prisma + SQLite）
- `prisma/`：数据模型定义与迁移文件
- `frontend/`：前端 TypeScript 源码，包含 React 页面与 UI 组件
- `public/`：前端构建产物，由 Express 直接静态托管
- `docs/`：需求、方案和设计沉淀文档
- `test/`：Vitest 与 Supertest 测试
- `.github/skills/hotspot-monitoring/`：自包含 Agent Skill（含 references/）

## 环境变量

复制 `.env.example` 为 `.env`，并按需填写。

### 必填

- `UNIAPI_API_KEY`：UniAPI 的访问密钥

### 可选

- `HOTPULSE_BLIPBIRD_KEY`：可选。设置后重启服务，已启用 X/Twitter 的任务会用 Blipbird 搜索。每次按关键词生成 2 到 3 个变体，各查一页，按返回结果收费，空页也有最低费用。
- `TWITTERAPI_IO_API_KEY`：仅供原路径使用，TwitterAPI.io 已停服。清空新变量后重启即可恢复原选择。两个变量都留空则跳过 X 搜索。任务中保存的 `twitterapi.io` 标识无需改动。
- `BRAVE_API_KEY`：Brave Search 的访问密钥（启用 Brave 源）
- `PORT`：服务端口，默认 `3000`
- `UNIAPI_BASE_URL`：默认 `https://api.uniapi.io/v1`
- `UNIAPI_MODEL`：默认 `deepseek-v3.2`
- `MIN_AI_CONFIDENCE`：默认 `0.65`
- `FRESHNESS_DAYS`：候选内容最大天数，默认 `7`
- `REQUEST_TIMEOUT_MS`：HTTP 请求超时，默认 `12000`
- `WEBHOOK_TIMEOUT_MS`
- `MAX_CANDIDATES_PER_SOURCE`：每个来源最多候选数，默认 `5`

## 启动方式

### 安装依赖

```bash
npm install
```

### 开发模式

```bash
npm run dev
```

该命令会同时启动：

- 前端构建监听：将 `frontend/` 自动编译到 `public/`
- 后端开发服务：监听 `src/server.js`

### 生产启动

```bash
npm run start
```

该命令会先构建前端，再启动 Express 服务。

## 测试

```bash
npm test
```

## API 概览

- `GET /api/health`
- `GET /api/dashboard`
- `GET /api/tasks`
- `POST /api/tasks`
- `PATCH /api/tasks/:taskId`
- `DELETE /api/tasks/:taskId`
- `POST /api/tasks/:taskId/run`
- `GET /api/events?source=&importance=&keyword=&timeRange=&sort=&page=&pageSize=`
- `GET /api/notifications`
- `POST /api/search`
- `GET /api/stream`

### 事件查询参数

| 参数 | 说明 | 示例 |
|------|------|------|
| source | 按信息来源过滤 | `?source=hackernews` |
| importance | 按重要性过滤 | `?importance=urgent` |
| keyword | 按任务 ID 过滤 | `?keyword=task-uuid` |
| timeRange | 时间范围 | `?timeRange=24h`（1h/6h/24h/7d/all） |
| sort | 排序方式 | `?sort=relevance`（discovered/newest/hot/relevance/importance） |
| page | 页码 | `?page=2` |
| pageSize | 每页条数 | `?pageSize=20`（上限 100） |

## 信息源策略

当前支持 23+ 信息源，按优先级分层：

- **官方来源优先**：OpenAI Newsroom、Anthropic Newsroom、Google DeepMind Blog
- **通用搜索补充**：Google News RSS、DuckDuckGo、Brave Search、百度、Bing、搜狗
- **社交与社区预警**：X/Twitter、Reddit、HackerNews、V2EX、B站、微信公众号
- **技术生态**：GitHub Trending、Gitee、掘金、开源中国、Product Hunt
- **财经资讯**：东方财富、36氪、华尔街见闻

创建任务时要求至少启用两个来源，降低单点误报。Twitter 与 Brave 需要 API Key，其余 21+ 源均为免费可用。

## 前端改造说明

这次前端重构的重点不是堆砌动效，而是把页面从“雷达演示风”调整成“热点工作台风”：

- 移除了原先超大标题和没有实际作用的雷达动画
- 改为深色、紧凑、偏交易面板式的信息布局
- 用更轻的科技感组件增强按钮、卡片和背景，而不是占用主视线
- 保留移动端可读性与输入可用性

## 常见问题

### 端口被占用

如果出现 `EADDRINUSE`，说明本机已有旧服务占用了当前端口。可以：

- 关闭旧的 Node 进程
- 或者修改 `.env` 中的 `PORT`

### 没有 AI 审核结果

如果未配置 `UNIAPI_API_KEY`，系统会退回到关键词评分兜底逻辑。此时仍可运行，但判断质量会下降。

### 没有 X/Twitter 结果

如果未配置 `TWITTERAPI_IO_API_KEY`，X/Twitter 采集会自动禁用。

## Agent Skill

技能文件位于 `.github/skills/hotspot-monitoring/`，已升级为**自包含设计**：

```
.github/skills/hotspot-monitoring/
├── SKILL.md                          # 主技能指令
└── references/
    ├── sources.md                    # 23+ 源完整抓取指南（URL 模板、解析规则、质量过滤）
    ├── evaluation-criteria.md        # AI 评估标准（三种任务类型、评分规则、噪音识别）
    └── query-expansion.md            # 查询扩展策略（中英文变体、缩写、同义词）
```

### 核心特点

- **完全自包含**：不依赖后端服务、数据库或 UniAPI 等第三方网关，部署后可直接使用
- **使用者即 AI 引擎**：分析逻辑写在 references 中，由使用 Skill 的 Agent 直接完成信息真假判断与重要性评估
- **零 API Key 可用**：21+ 源无需任何密钥，仅 Twitter / Brave 为可选增强
- **后端逻辑完整复用**：搜索策略、频率控制、去重、质量过滤、Twitter 互动量门槛等均从后端成熟代码移植

### 与 Web 工作台的关系

| 场景 | 推荐方式 |
|------|---------|
| 持续定时监控 + 通知推送 | Web 工作台（需部署后端） |
| 一次性即时查询 + 多源聚合 | Agent Skill（零部署） |

两者互补，共享相同的抓取策略和评估标准。
