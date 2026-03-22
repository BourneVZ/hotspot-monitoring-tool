# HotPulse 热点监控工具

HotPulse 是一个面向 AI 编程创作者、金融内容博主与趋势研究者的热点监控工作台。它会从多个信息源持续抓取候选内容，使用 AI 判断相关性与可信度，并通过浏览器实时推送和 Webhook 把真正值得关注的信号尽快送达。

## 项目定位

- 适合需要尽早发现热点、验证真假、快速形成内容判断的人
- 覆盖 AI 模型发布、宏观政策变化、行业动态等高波动主题
- 不只是搜索聚合，而是强调多源交叉验证与 AI 审核解释

## 当前能力

- 支持创建两类任务：`关键词监控` 与 `范围热点发现`
- 聚合 Google News RSS、DuckDuckGo 网页搜索、官方 AI Newsroom、X/Twitter
- 使用 UniAPI 的 OpenAI 兼容接口做相关性与真实性判断
- 支持浏览器 SSE 实时推送与 Webhook 通知
- 提供中文深色科技风仪表盘，适合长时间盯盘和热点筛选
- 通过 Agent Skill 形式对外复用热点监控能力

## 文档

- 需求文档： [docs/requirements.md](docs/requirements.md)
- 技术方案： [docs/technical-solution.md](docs/technical-solution.md)
- 前端重构记录： [docs/frontend-redesign.md](docs/frontend-redesign.md)

## 技术栈

### 后端

- Node.js 22
- Express 5
- node-cron
- Cheerio
- RSS Parser
- OpenAI SDK（接入 UniAPI）
- 文件型 JSON 存储

### 前端

- React 19
- Vite 8
- Tailwind CSS v4
- motion
- Lucide React
- 基于 Aceternity UI 思路落地的 `Spotlight`、`HoverBorderGradient`、`CardSpotlight` 组件

## 目录说明

- `src/`：后端服务与业务逻辑
- `frontend/`：前端源码，包含 React 页面与 UI 组件
- `public/`：前端构建产物，由 Express 直接静态托管
- `docs/`：需求、方案和设计沉淀文档
- `test/`：Vitest 与 Supertest 测试
- `.github/skills/hotspot-monitoring/`：供 Agent 复用的技能封装

## 环境变量

复制 `.env.example` 为 `.env`，并按需填写。

### 必填

- `UNIAPI_API_KEY`：UniAPI 的访问密钥
- `TWITTERAPI_IO_API_KEY`：twitterapi.io 的访问密钥

### 可选

- `PORT`：服务端口，默认 `3000`
- `UNIAPI_MODEL`：默认 `gpt-4o-mini`
- `MIN_AI_CONFIDENCE`：默认 `0.65`
- `REQUEST_TIMEOUT_MS`
- `WEBHOOK_TIMEOUT_MS`
- `MAX_CANDIDATES_PER_SOURCE`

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
- `GET /api/events`
- `GET /api/notifications`
- `GET /api/stream`

## 信息源策略

- 官方来源优先：OpenAI、Anthropic、Google DeepMind 等官方内容优先纳入
- 搜索来源补充：Google News RSS 与网页搜索承担广覆盖职责
- 社交来源预警：X/Twitter 用于更早发现潜在信号，但必须经过 AI 过滤
- 至少两个来源：创建任务时要求至少启用两个来源，降低单点误报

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

技能文件位于 `.github/skills/hotspot-monitoring/SKILL.md`，可供其他智能体创建任务、触发扫描与总结热点。
