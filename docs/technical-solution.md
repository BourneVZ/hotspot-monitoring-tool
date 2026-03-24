# HotPulse 技术方案文档

## 一、方案概述

HotPulse 当前采用“轻后端 + 监控服务 + React 前端工作台”的结构实现。目标不是一上来搭建复杂平台，而是在尽可能低成本的前提下，把热点发现、AI 审核、实时通知和页面交互跑通。

本次技术升级的重点是：

- 使用 Prisma + SQLite 替代文件型 JSON 存储，支持结构化查询和高效筛选排序
- 增强 AI 审核返回结构，新增 `relevanceScore`（0-100相关性评分）和 `importance`（重要性分级）
- 新增信息流筛选与排序功能，前后端协同实现
- 新增 React + Vite + Tailwind CSS v4 前端工程层
- 用 Aceternity UI 风格组件重构前端信息架构与视觉层次
- 维持现有 API 协议兼容，新增筛选排序查询参数

## 二、系统架构

### 1. 运行时组成

- Node.js 22
- Express 5
- React 19
- Vite 8
- Tailwind CSS v4
- Prisma ORM + SQLite
- motion
- node-cron

### 2. 外部服务

- `uniapi.ai`
  - 通过 OpenAI 兼容接口访问
  - 负责热点候选的相关性与真实性判断
- `twitterapi.io`
  - 负责 X/Twitter 高级搜索
  - 用于社交端早期信号发现

### 3. 内部分层

- API 层
- 任务调度层
- 多源采集层
- AI 审核层
- 通知分发层
- 文件存储层
- 前端展示层

## 三、当前项目结构

### 后端

- `src/server.js`：服务启动入口
- `src/app.js`：Express 应用与 API 路由
- `src/config.js`：配置读取

### 服务层

- `src/services/monitorService.js`：任务执行编排
- `src/services/sourceCollectors.js`：多源抓取
- `src/services/aiService.js`：AI 审核
- `src/services/notificationService.js`：通知发送与 SSE 广播
- `src/services/queryExpansionService.js`：AI 驱动的查询扩展，为监控关键词生成同义词和多语言变体
- `src/services/scheduler.js`：定时调度
- `src/services/sseHub.js`：SSE 客户端管理
- `src/services/logger.js`：日志服务

### 存储层

- `src/store/prismaStore.js`：Prisma + SQLite 存储层，支持结构化查询、筛选排序和分页
- `src/store/fileStore.js`：遗留的 JSON 文件存储层（已被 prismaStore 替换，保留作为备用）
- `prisma/schema.prisma`：数据模型定义（Task、Event、Candidate、Notification）
- `data/hotpulse.db`：SQLite 数据库文件（生产）

### 前端

- `frontend/index.html`：前端入口模板
- `frontend/tsconfig.json`：TypeScript 配置
- `frontend/src/App.tsx`：主页面逻辑（含热点雷达、监控词、搜索，集成筛选排序）
- `frontend/src/main.tsx`：React 入口
- `frontend/src/app.css`：Tailwind v4 全局样式与主题定义
- `frontend/src/vite-env.d.ts`：Vite 环境类型声明
- `frontend/src/lib/utils.ts`：通用工具函数
- `frontend/src/components/ui/`：Aceternity 风格组件（TypeScript）
  - `filter-sort-bar.tsx`：筛选排序工具栏（可复用，含下拉菜单和排序标签）
  - `card-spotlight.tsx`：聚光卡片
  - `hover-border-gradient.tsx`：渐变边框按钮
  - `spotlight.tsx`：背景聚光
- `public/`：Vite 构建产物，由 Express 直接托管

### 文档与技能

- `docs/requirements.md`：需求说明
- `docs/technical-solution.md`：技术方案
- `docs/frontend-redesign.md`：前端重构沉淀
- `.github/skills/hotspot-monitoring/SKILL.md`：Agent 技能封装

## 四、核心数据流

### 1. 创建任务

用户在前端页面创建任务，提交字段包括：

- `name`
- `type`
- `query`
- `description`
- `intervalMinutes`
- `webhookUrl`
- `sources`
- `enabled`

### 2. 调度与手动执行

- 定时器按周期检查所有启用任务
- 手动扫描通过 `POST /api/tasks/:taskId/run` 触发
- 统一由 `MonitorService` 编排整个执行流程

### 3. 多源采集

采集层会按照任务选择的来源并行抓取候选结果。

当前来源包括（共 21 个）：

- **通用搜索**：`google-news-rss`、`duckduckgo-search`、`brave-search`、`baidu`、`bing`、`sogou`
- **社交媒体**：`twitterapi.io`、`reddit`、`bilibili`、`weixin`
- **技术社区**：`hackernews`、`v2ex`、`juejin`、`oschina`、`github-trending`、`gitee`、`producthunt`
- **财经资讯**：`eastmoney`、`36kr`、`wallstreetcn`
- **官方 AI Newsroom**：`openai-newsroom`、`anthropic-newsroom`、`google-deepmind-news`

采集结果会进行 URL 去重，并按查询相关性做基础排序。

### 4. AI 审核

每条候选结果会进入 `AiService`，要求 AI 以结构化 JSON 返回，模板如下：

```json
{
  "relevant": true,
  "confidence": 0.86,
  "relevanceScore": 82,
  "importance": "high",
  "authenticity": "confirmed",
  "actionLevel": "priority_followup",
  "headline": "候选标题概括",
  "summary": "两句话中文摘要",
  "reason": "判定原因与可信度依据",
  "tags": ["官方发布", "高相关"]
}
```

AI 审核流程：

```
原始信息 → AI 分析 → 真实性判断 → 相关性评分(0-100) → 重要性分级(urgent/high/medium/low) → 摘要生成
```

字段说明：

- `relevant`：布尔值，内容是否与监控主题直接相关
- `confidence`：0-1 置信度小数
- `relevanceScore`：0-100 整数，与监控关键词的匹配度评分
- `importance`：重要性分级 — urgent（紧急突发）、high（高价值）、medium（一般相关）、low（低价值）
- `authenticity`：真实性 — confirmed（已证实）、likely（可能真实）、unclear（不确定）、fake_or_irrelevant（虚假/不相关）
- `actionLevel`：行动建议 — priority_followup（优先跟进）、watch（持续关注）、hold（暂缓）
- `headline`：标题概括
- `summary`：中文摘要
- `reason`：AI 判定原因
- `tags`：内容标签数组

当 AI 服务不可用时，系统会退回到关键词匹配评分逻辑，保证流程不中断。

### 5. 事件入库与通知

- 通过审核且满足最低置信度阈值的候选会写入 `events`
- 每次任务执行产出的候选、事件与通知会追加到文件存储
- 热点确认后触发：
  - SSE 广播
  - 浏览器通知
  - Webhook 推送（如果配置）

## 五、API 设计

当前已实现接口：

- `GET /api/health`
- `GET /api/dashboard`
- `GET /api/tasks`
- `POST /api/tasks`
- `PATCH /api/tasks/:taskId`
- `DELETE /api/tasks/:taskId`
- `POST /api/tasks/:taskId/run`
- `GET /api/events?source=&importance=&keyword=&timeRange=&sort=&page=&pageSize=`
- `GET /api/notifications`
- `POST /api/search`（支持 sort / filterSource / filterImportance / page / pageSize）
- `GET /api/stream`

事件查询参数说明：

| 参数 | 说明 | 示例 |
|------|------|------|
| source | 按信息来源过滤 | `?source=twitterapi.io` |
| importance | 按重要性过滤 | `?importance=urgent` |
| keyword | 按监控任务 ID 过滤 | `?keyword=task-uuid` |
| timeRange | 按时间范围过滤 | `?timeRange=24h`（1h/6h/24h/7d/all） |
| sort | 排序方式 | `?sort=hot`（discovered/newest/hot/relevance/importance） |
| page | 页码 | `?page=2` |
| pageSize | 每页条数 | `?pageSize=20`（上限100） |

这轮升级新增了筛选排序参数，但保持了原有 API 路径兼容性。

## 六、前端重构方案

### 1. 为什么要重构

旧版前端虽然具有“雷达”视觉符号，但存在明显问题：

- 首屏标题过大，占用有效信息区域
- 雷达动画不承载业务信息，只增加视觉噪音
- 信息分组虽然完整，但缺少“工作台”式的效率感
- 页面更像概念展示，而不是长期使用工具

### 2. 新方案目标

新的前端方案围绕以下原则：

- 首屏直接看到状态、动作和重点数据
- 深色、高密度、偏专业面板风格
- 保留科技感，但动效只服务于层次与反馈
- 让热点流、任务、AI 审查和通知形成清晰操作路径

### 3. 工程实现

引入新的前端工程层：

- 使用 Vite 构建 React 页面
- 使用 Tailwind CSS v4 管理样式
- 使用 `motion` 做轻量动画过渡
- 前端构建输出到 `public/`
- Express 继续静态托管 `public/`，不需要新增独立前端服务器

### 4. Aceternity UI 接入策略

根据 Context7 查询到的 Aceternity UI 最新接入方式，当前项目采用其组件思路进行本地化落地，避免大规模引入不必要脚手架。

本次已落地的核心组件包括：

- `Spotlight`
  - 用于首屏和页面背景的轻聚光效果
- `HoverBorderGradient`
  - 用于强调主按钮和关键操作
- `CardSpotlight`
  - 用于卡片 hover 聚光与层次增强

这样做的优点是：

- 保留 Aceternity UI 的质感表达
- 避免强行迁移到 Next.js 或完整 shadcn 工程
- 更适合当前已存在的 Express 项目结构

### 5. 视觉结构调整

重构后的页面结构：

- 顶部：品牌、实时连接状态、导航、扫描按钮、通知按钮
- 首屏主区：产品定位文案 + 决策依据卡片
- 统计区：关键指标卡片
- 任务区：新建任务表单 + 任务管理列表
- 事件区：实时热点流
- 侧栏区：AI 审查台 + 通知记录

### 6. 视觉风格原则

- 深色蓝黑基底
- 低饱和度发光边界与聚光背景
- 紧凑卡片与圆角面板
- 控制动画数量，不再使用无业务意义的大型雷达动画
- 文字、按钮、输入框优先保证连续使用下的可读性与操作效率

## 七、构建与运行方式

### 开发模式

- `npm run dev`
  - 同时启动前端构建监听与后端开发服务

### 生产模式

- `npm run start`
  - 先执行 `npm run build`
  - 再启动 Express 服务

### 前端输出策略

- 前端源码放在 `frontend/`
- 生产构建输出到 `public/`
- 这意味着后端服务始终只需关注 `public/` 目录即可

## 八、测试与验证

当前项目使用：

- Vitest
- Supertest

本轮变更后，API 测试仍需全部通过，以确保前端工程化没有破坏后端行为。

## 九、已知限制

- SQLite 单文件数据库适合单机 MVP，不适合高并发多实例场景
- 某些官方站点没有稳定 RSS，只能抓取新闻页或博客页
- 社交来源天生噪音更大，因此 AI 审核依赖度较高
- 前端当前是单页工作台，不含复杂用户系统或权限体系
- 热度综合排序和重要性排序目前在应用层计算，数据量极大时可能需要数据库层优化

## 十、后续技术方向

- 增强热点去重与聚类能力
- 引入趋势时间线与分组展示
- 增强 AI 审查的来源权重与可信度解释
- 支持更多通知渠道
- 使用 PostgreSQL 替代 SQLite 以适应更大规模场景
- 将前端页面继续拆分为更可维护的组件和模块