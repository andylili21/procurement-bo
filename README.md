# 采购平台自动化脚本

通过 Playwright 连接已有 Chrome 浏览器，读取 Excel 采购清单，自动搜索商品并辅助加入购物车。

## 项目定位

半自动人机协同工具 — 机器负责重复的搜索和记录，人负责商品确认和加购操作。

## 快速开始

### 1. 启动 Chrome（调试模式）

仅首次需要退出日常 Chrome 并重启，之后该 Chrome 可一直开着：

```bash
# 使用默认用户数据目录，保留所有登录状态和书签
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 &
```

### 2. 运行脚本

```bash
npm run dev
```

脚本会连接到已打开的 Chrome，自动找到采购平台页面并开始处理。

## 两种运行模式

| 模式 | `mode` | 行为 |
|------|--------|------|
| 半自动搜索 | `searchOnly`（默认） | 逐条搜索商品，浏览器弹出确认面板，人工点击确认结果 |
| 全自动加购 | `autoCart` | 自动匹配、进入详情页、填写数量、加入购物车 |

在 [src/config.ts](src/config.ts) 中切换 `mode` 字段。

## 模块结构

| 模块 | 文件 | 作用 |
|------|------|------|
| 主流程 | [src/index.ts](src/index.ts) | 连接浏览器、逐条处理、人工确认面板 |
| 配置 | [src/config.ts](src/config.ts) | 模式、超时、采购平台地址、财务信息 |
| Excel 读取 | [src/excel.ts](src/excel.ts) | 读取商品名、数量、价格、SKU |
| 搜索 | [src/search.ts](src/search.ts) | 关键词清理、搜索框操作、SKU 高级搜索 |
| 匹配 | [src/matcher.ts](src/matcher.ts) | 商品标题打分（全自动模式） |
| 加购 | [src/cart.ts](src/cart.ts) | 设置数量、配送地址、供应商、加入购物车 |
| 财务弹窗 | [src/finance.ts](src/finance.ts) | 自动确认财务信息 |
| 日志 | [src/logger.ts](src/logger.ts) | 结果记录、截图保存、续跑日志 |
| 类型 | [src/types.ts](src/types.ts) | 类型定义 |

## 核心能力

- **续跑跳过** — 已加购物车的商品自动跳过，支持中断后继续
- **续跑日志** — 全部商品已处理完时，后续运行写入独立时间戳日志文件，不覆盖主结果
- **价格显示** — 日志中显示单价和合计金额
- **页面内确认** — 浏览器右下角注入面板，无需切换终端
- **截图记录** — 失败时自动截图保存到 `data/screenshots/`

## 数据文件

| 文件 | 用途 |
|------|------|
| `data/input.xlsx` | Excel 采购清单 |
| `data/result.json` | 执行结果（机器续跑用） |
| `data/result.md` | 执行结果（人阅读用） |
| `data/result-YYYYMMDD-HHMMSS.json` | 续跑日志（时间戳文件） |
| `data/screenshots/` | 失败截图 |

### Excel 列映射

| Excel 列 | 字段 | 含义 |
|----------|------|------|
| A | — | 序号 |
| B | — | 领用人姓名 |
| C | `name` | 商品名称 |
| D | `quantity` | 数量 |
| E | `price` | 网上商城价格 |
| I | `sku` | 供应商 SKU（供应商编号） |

## 开发文档

- [加购流程说明](加购流程说明.md) — 搜索到加购的完整操作时序
- [半自动脚本技术架构笔记](半自动脚本技术架构笔记.md) — 架构设计和可复用经验

---

## 开发日志

### 2026-05-08 — 半自动搜索模式 + 续跑 + 价格 + CDP 连接优化

**新增功能**
- 添加 `searchOnly` 半自动模式：逐条搜索 + 浏览器内确认面板 + 即时保存结果
- 页面右下角注入 `procurement-bot-manual-panel`（已加购物车 / 跳过未加 / 停止）
- 续跑机制：读取 `result.json`，已加购物车商品自动跳过
- 续跑日志：全部商品已处理时，后续运行写入 `result-YYYYMMDD-HHMMSS.json/md` 独立文件
- Excel 读取 E 列价格，日志显示"单价 ¥X.XX，合计 ¥X.XX"
- 结果表格新增"单价"列

**CDP 连接优化**
- 连接后自动查找采购平台页面（通过 `.env` 中的 `PROCUREMENT_DOMAIN` 匹配），直接使用已有登录态页面
- 连接失败时给出明确提示（Chrome 未以调试模式启动）

**搜索流程改进**
- 搜索前检查当前页面是否为首页，不是则自动导航回首页
- SKU 高级搜索增加弹层动画等待（1s），使用键盘输入代替 `fill()`
- 关键词搜索使用清理后完整商品名（半自动模式），自动加购模式使用前 10 字符

**全自动加购流程（`autoCart` 模式）**
- 商品详情页打开：多选择器策略定位商品链接
- 设置配送地址、查询库存、选择可用供应商
- 财务信息弹窗自动确认（平台已预填）

### 2026-05-08 — 全自动加购能力建设

- 从"关键词搜索 + SKU 备选"的简单流程升级为完整的加购流程
- 关键词搜索失败时回退到 SKU 高级搜索
- SKU 搜索使用 `#platformSku` 输入框 + 键盘输入
- 财务信息从 `.env` 读取（资金来源、成本中心等通过环境变量配置），不再硬编码于代码中

### 2026-05-08 — 项目初始化

- Playwright + TypeScript 基础架构
- Excel 读取（xlsx）、关键词清理、商品匹配
- Ant Design AutoComplete 搜索框交互（点击可见外壳 + 键盘输入）
- 连接已有 Chrome（CDP 端口 9222）
