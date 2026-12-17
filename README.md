# 电子礼簿系统

一款**纯本地、零后端、完全离线运行的 Web 应用**，旨在为各类红白喜事提供一个现代化、安全、高效的礼金（份子钱）管理解决方案。它彻底告别了传统的手写礼簿，通过数字化的方式解决了记录、统计、查询和存档的全部流程，以**简单易用**为最高设计原则。

[在线演示](https://jingguanzhang.github.io/gift-book/)

![unnamed](https://github.com/user-attachments/assets/1ebb4003-3dd5-442e-bc65-066ea17958eb)

> **严正声明**
>
> 本项目开源仅供**个人学习、研究或自用**。
> **严禁任何形式的商业转售**（包括但不限于直接出售源码、打包倒卖、二次封装收费等）。

> 如果需要二开倒卖请使用这个版本 https://github.com/jingguanzhang/gift-book-lite (含微信小程序)。
> 请尊重开源精神，违者必究。

---

## 核心特性

### 数据主权，绝对安全

* **拔线能用**：纯静态资源（内置全部离线第三方依赖），无后端服务器交互，数据 100% 本地存储，不依赖任何云服务。
* **本地加密**：礼金明细采用 **AES-256** 加密落库（IndexedDB），管理密码 **SHA-256** 哈希保护，支持短时免密缓存与敏感操作强制二次校验。

### 极致的录入体验

* **秒级记账**：姓名、金额、渠道（现金 / 微信 / 支付宝 / 其他）全键盘操作，回车即录；支持预设备注标签（礼品、关系、电话、地址）与自定义备注。
* **精确计算**：金额统一采用整数“分”运算，避免浮点数累加误差。
* **智能风控**：实时检测重名、重复金额，防止“记重了、记错了”。
* **自动大写**：输入数字，自动生成规范中文大写（如：壹仟元整）。
* **语音播报**：支持浏览器 TTS 语音朗读（“张三 贺礼 一千元整”），可自定义音色与最低播报金额，方便宾客现场核对。

### 双屏互动 & 仪式感

* **访客副屏**：支持开启独立副屏页面（`guest-screen.html`），通过同源 `postMessage` 实时投射当前页数据到外接屏幕/电视。
* **隐私脱敏**：支持开启隐私模式，仅展示最新记录全名，历史记录自动打码。
* **收款码与富文本展示**：副屏支持自定义上传支付宝/微信收款码、切换左右布局，并支持富文本自定义提示语（自动清洗不安全标签）。
* **双色主题 & 样式定制**：内置「喜庆红」与「肃穆灰」两套皮肤，支持自定义每页列数、字体/字号/配色、封面图与背景图（支持调用本地已安装字体）。

### 专业级报表与归档

* **双 PDF 引擎**：支持「浏览器打印/另存为 PDF」与内置「PDF-LIB.JS 引擎」（兼容 PC/移动端），支持自定义字体、封面/封底、背景纹理、备注附录与汇总页。
* **智能分批**：数据量超过 1008 条自动分卷生成，避免浏览器内存溢出；大数据集采用空闲分批解密。
* **审计留痕**：全链路记录修改历史（时间轴与快照），支持姓名逐字纠错（含次数与字数上限）、金额单次修改与**软删除（作废）**。
* **多重备份**：
  * **Excel**：标准 `.xlsx` 报表，含完整修改日志，存在礼品备注时自动附带「礼品清单」工作表。
  * **JSON / 加密 `.bin`**：支持导出明文 JSON 与 AES 加密的 `.bin`（EGLB v1）备份文件；`.bin` 导入支持跨设备、跨管理密码自动重加密恢复。

---

## 📸 界面预览

<img width="1310" height="978" alt="QQ截图20251130181935" src="https://github.com/user-attachments/assets/b00c5369-5a47-4d19-b70a-f5c89d7912ad" />

<img width="1047" height="736" alt="QQ截图20251130181740" src="https://github.com/user-attachments/assets/113fb4f7-fe35-4a09-b2d8-0765bc93f535" />
<img width="1053" height="744" alt="QQ截图20251130181723" src="https://github.com/user-attachments/assets/2f7c22b7-2237-4a6c-97b3-b794b576981d" />

---

## 🚀 快速上手

本系统由纯静态文件组成，**无需安装 Node 依赖或执行构建**。由于采用浏览器原生 ES Modules 且依赖同源环境，**不支持通过 `file://` 直接双击 `index.html` 打开**。

### 选择运行方式

* **方式一：在线访问（最省事）**
  直接打开 [在线演示](https://jingguanzhang.github.io/gift-book/)，所有数据仍完全保存在您自己的浏览器本地。
* **方式二：本地下载一键启动（推荐，最新版）**
  1. 下载本仓库源码压缩包并解压（或使用 `git clone`）。
  2. 按操作系统运行根目录对应脚本，程序会自动启动本地 HTTP 服务并打开 `http://127.0.0.1:8000/`：
     * **Windows**：双击 `start-windows.bat`（无需安装 Python/Node，未安装时自动使用系统内置 PowerShell 零依赖服务）。
     * **macOS**：在访达中双击 `start-mac.command`。
     * **Linux / WSL**：在终端运行 `./start-linux.sh`。
* **方式三：Windows 预编译包（旧版 v1.1）**
  如需旧版单文件打包的 `.exe`，可在 Releases 下载：[gift-book.exe (v1.1)](https://github.com/jingguanzhang/gift-book/releases/download/1.1/gift-book.exe)。

### 使用流程

1. **初始化**：设置事项名称、起止时间及**管理密码**（请务必牢记，丢失无法找回）。
2. **记账**：录入宾客姓名、金额、收款方式与备注，可按需开启语音播报或访客副屏。
3. **归档**：活动结束后，请务必导出 **Excel**、**PDF** 或加密 **`.bin`** 备份，并保存到电脑硬盘、微信收藏或网盘长期留存。

---

## 📦 版本与兼容性说明

* **架构升级（v2 模块化重构）**：在保持零构建框架与纯静态离线运行的前提下，将原单文件 `index.html` / `guest-screen.html` / `static/GiftListPDFGenerator.js` 拆分为四层单向依赖的原生 ES Modules 架构，便于长期维护与二次扩展；同步修复了浮点金额精度、跨密码 `.bin` 导入未重加密、异步解密竞争、PDF 作废记录统计偏差、副屏同源校验与富文本清洗、导出文件名非法字符、Blob URL 泄漏等问题，并新增跨平台一键启动脚本与单元测试。
* **破坏性变更**：不再兼容 `file://` 协议直接双击 `index.html`，请使用一键启动脚本或任意静态 HTTP/HTTPS 服务器访问。
* **数据完全兼容**：完整保留旧版 IndexedDB（`GiftRegistryDB` v1）、CacheStorage、Storage 键名及 `.bin` v1（EGLB）备份格式，同时兼容旧版字符串备注与无 `changedFields` 的历史记录。
* **旧版代码**：重构前的单文件 v1.1 版本对应基线提交 `c5bd035`（如需单独保留可基于该提交创建旧版分支）。

---

## 👨‍💻 开发者指南

**本项目基于原生 Vanilla JS（ES Modules）+ HTML + CSS 开发，零构建工具、零 `node_modules`，源码即产物。**

### 1. 获取代码

```bash
# 克隆项目
git clone https://github.com/jingguanzhang/gift-book.git

# 进入目录
cd gift-book
```

### 2. 环境准备

你只需要一个代码编辑器（推荐 **VS Code**）和一个现代浏览器（Chrome / Edge / Safari / Firefox）。

### 3. 启动本地服务

请使用项目根目录提供的一键启动脚本（**不支持 `file://` 协议**）：

| 操作系统 | 启动方式 | 说明 |
| --- | --- | --- |
| **Windows** | 双击 `start-windows.bat`（或在 PowerShell 运行 `.\start-windows.ps1`） | 优先使用 Python 3 → Node.js，**均未安装时自动启用 Windows 内置 PowerShell 静态服务（零依赖、无需管理员权限）** |
| **macOS** | 访达双击 `start-mac.command` | 复用 `start-linux.sh`；首次双击如提示无权限或无法验证，可执行 `chmod +x start-mac.command start-linux.sh` 或右键选择「打开」 |
| **Linux / WSL** | 终端运行 `./start-linux.sh` | 优先使用 Python 3 → Node.js → PHP，自动调用系统浏览器打开（支持 `xdg-open` / `wslview` / `open`） |

* **默认地址与端口**：`http://127.0.0.1:8000/`，仅绑定本地回环地址（不会触发局域网暴露）；若端口被占用会自动顺延（`8000–8020`），也可传参指定端口（如 `./start-linux.sh 8080`、`start-windows.bat 8080`），或传入 `--no-open` / `-NoOpen` 禁用自动打开浏览器。
* **数据隔离提示**：浏览器 `IndexedDB` 与 `CacheStorage` 按「协议 + 域名 + 端口」隔离，建议固定使用默认端口 `8000`（如曾通过 `http://localhost:8000` 保存过数据，请继续访问 `localhost:8000` 或使用 `.bin` 备份迁移）。
* **手动启动**：也可在 VS Code 中使用 Live Server，或自行运行 `python3 -m http.server 8000 --bind 127.0.0.1`。

### 4. 项目结构

采用**零构建、四层单向依赖**架构（`pages/features → services/ui → infra/core → domain/shared`）：

```text
gift-book/
├── index.html                  # 主界面入口页
├── guest-screen.html           # 访客副屏入口页
├── start-windows.bat           # Windows 一键启动脚本（双击运行，调用 start-windows.ps1）
├── start-windows.ps1           # Windows PowerShell 启动脚本（Python / Node / 内置零依赖服务）
├── start-mac.command           # macOS 一键启动脚本（双击运行，复用 start-linux.sh）
├── start-linux.sh              # Linux / WSL / macOS 通用启动脚本
├── vendor/                     # 离线第三方依赖（Tailwind、XLSX、CryptoJS、Grid.js、PDF-Lib、Fontkit、Pell、RemixIcon）
├── assets/                     # 字体与默认封面/背景/二维码图片
├── styles/                     # 原生 CSS（设计令牌、主题、共享礼簿栅格、弹窗、打印样式、主/副屏入口）
├── src/
│   ├── config/                 # 配置与扩展点定义（常量、主题、收款类型、备注字段）
│   ├── shared/                 # 无副作用纯工具（整数分金额/大写、日期、脱敏、HTML 转义/清洗、下载、环境）
│   ├── core/                   # 事件总线（EventBus）、状态容器（Store）、注册表（Registry）
│   ├── domain/                 # 纯业务规则与编解码（事项、礼金、纠错审计、备注、分页、统计、样式、EGLB 备份）
│   ├── infra/                  # 浏览器存储与能力适配（IndexedDB、CacheStorage、Storage、AES/SHA、TTS、本地字体、跨窗口通信）
│   ├── services/               # 用例服务与导出插件（鉴权、事项、礼金、样式、语音、副屏同步、备份、Excel/打印/PDF-Lib）
│   ├── ui/                     # 共享无业务 UI 组件（弹窗管理、Toast、礼簿格子、备注表单、主题应用、全屏、音色选择器）
│   ├── features/               # 主界面功能模块（初始化、顶栏、录入、礼簿、详情与历史、搜索、统计、设置、导出/备份、快捷键）
│   └── pages/                  # 页面装配入口（main.js、guest.js、guestSettingsModal.js）
└── tests/                      # 基于 Node 内置测试运行器的单元测试（零 npm 依赖）
```

> **常见扩展方式**：
> * 新增**收款方式 / 备注字段 / 界面主题**：修改 `src/config/` 对应配置（主题同步在 `styles/tokens.css` 添加变量）。
> * 新增**导出格式 / 统计筛选器**：分别向 `src/pages/main.js` 中的 `exportRegistry` 或 `src/domain/stats.js` 中的 `createStatsFilterRegistry()` 注册即可。

### 5. 运行单元测试

使用 Node.js 20/22+ 内置 `node --test` 运行，无需安装 `node_modules`：

```bash
node --experimental-default-type=module --test tests/*.test.js
```

### 6. 部署上线

本项目是纯静态资源，部署非常简单：

* **直接上传**：将仓库文件部署至 GitHub Pages、Vercel、Nginx 或任意静态文件服务器（建议使用 HTTPS 以启用 `CacheStorage` 与本地字体 API）。
* **无需编译**：不需要执行 `build` 命令，源码即产物。

---

## 🧩 技术栈

* **Core**: Vanilla JS（原生 ES Modules），零构建四层架构
* **Style**: Tailwind CSS + 原生 CSS 变量 / `@import`
* **Storage**: IndexedDB（原生 Promise 封装）、CacheStorage（封面/背景/收款码缓存）、Web Storage
* **Crypto**: CryptoJS（AES-256 / SHA-256）
* **Export**:
  * `SheetJS`（Excel `.xlsx`）
  * `PDF-Lib` & `Fontkit`（客户端 PDF 生成）
  * 浏览器原生打印样式（`styles/print.css`）
* **UI & Browser API**: Grid.js（统计表格）、Pell（副屏富文本）、RemixIcon（图标）、Web Speech API（语音播报）、Local Font Access API（本地字体）
* **Test**: Node.js 内置 `node:test` + `node:assert/strict`

---

## ⚖️ 免责声明

本应用为便携式电子礼簿工具，仅用于现场临时记账，应用不可作为长期数据存储载体。

本应用按“原样”提供，不含任何形式的明示或默示担保。

**开发者不对因使用本应用造成的任何数据丢失（如忘记密码、清理电脑、浏览器缓存、重装系统或遗忘管理密码等）承担责任。**

数据无价，活动结束后，请立即使用 **导出 Excel / PDF / `.bin` 备份** 功能将数据保存到安全的地方。
