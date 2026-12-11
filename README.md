# 会员空间平台 · 官网首页可点击原型

S1-PROTO-033 交付工程：会员空间平台官网首页的灰度线框中保真原型，桌面 1440 与移动 375 两套画板，单套静态代码通过断点切换形态。全部企业、活动、数据、场地与人物均为虚构示例，页面不采集、不发送任何真实信息，不依赖任何境外服务或第三方 SDK。

## 目录结构

| 路径 | 内容 |
| --- | --- |
| `app/index.html` | 首页：导航、首屏、数据条、空间卡、近期活动、Logo 墙、播客专区、页脚，以及预约（兼入会申请）与活动详情两个弹层 |
| `app/space.html` | 空间卡锚点目标页，4 个锚点区块，用于演示跳转与目标高亮 |
| `app/styles.css` | 灰度线框样式、768 断点、375 无横滚布局、弹层与抽屉 |
| `app/app.js` | 导航吸顶、抽屉、弹层、活动详情、播客播放态、图片回退、预约表单状态机 |
| `app/assets/venue.svg` | 空间实景示意矢量图（本地资源，无外链） |
| `scripts/serve.mjs` | 本地静态服务，默认端口 4912，仅监听本机 |
| `tests/e2e/homepage.spec.ts` | 14 条 Playwright 用例，覆盖 4 条验收条件、统一入口、提交幂等与全部状态 |
| `verify/verify_static.mjs` | 不依赖浏览器的静态自检：区块顺序与数量、虚构标注、联系方式与禁词扫描 |
| `docs/INTERACTION.md` | 交互说明交付物 |
| `docs/screenshots/` | 双画板、汉堡菜单、预约三步、失败态、空活动、图片回退、空间锚点截图 |
| `docs/evidence/` | 每个 AC 的状态日志、测试运行日志、静态自检日志、截图清单 |

## 运行环境

- 运行依赖：任一支持原生 `<dialog>` 的现代浏览器（Chrome / Edge 等）。页面本体为纯静态 HTML / CSS / JS，无构建、无第三方 SDK、无外部请求，不连后端、数据库或缓存。
- http 演示与自动化需要静态文件服务，二选一：`node scripts/serve.mjs`（需 Node ≥18，本机实测 v26.13.1）或 `python -m http.server 4912 -d app`（需 Python 3）；端口固定 4912。
- 直接双击 app/index.html（file://）可看全部界面并手工走通预约主流程；?booking=fail 与 ?events=none 两个 URL 参数态与自动化用例需经 http 提供，端口 4912。
- http 启动二选一：`node scripts/serve.mjs`（需 Node ≥18，本机实测 v26.13.1）或 `python -m http.server 4912 -d app`（需 Python 3）。Node 只在起服务或跑 Playwright 时需要，页面本身不需要 Node。
- 自动化工具链：一次性 `npm install` 安装 @playwright/test，并用 `npx playwright install chromium` 安装配套浏览器（仅该准备步骤需要网络）；它是评审复现工具链，不是页面运行时依赖。

## 运行

```
node scripts/serve.mjs                # 需 Node ≥18
python -m http.server 4912 -d app     # 需 Python 3，等价
```

启动后浏览器打开本机 4912 端口即可。也可直接双击 app/index.html 查看界面并手工走通预约主流程；失败态（?booking=fail）与空活动态（?events=none）需在 http 地址后追加参数。

## 测试与自检

```
npx playwright test            # 14 条端到端用例
node verify/verify_static.mjs  # 静态自检，退出码 0 表示全部通过
```

Playwright 配置内的 `webServer` 会自动启动静态服务；若本机已有同端口服务则直接复用。用例会把截图写入 `docs/screenshots/`，把设备状态日志写入 `docs/evidence/`。

本机实测结果：

- `npx playwright test`：14 passed，退出码 0。
- `node verify/verify_static.mjs`：ALL PASS，退出码 0。

## 验收条件逐条复现

### AC1 桌面与移动两套画板齐全，移动端导航折叠为汉堡菜单

1. 执行 `node scripts/serve.mjs`。
2. 浏览器窗口 1440 px：导航横向展开，5 个导航项与「入会申请」按钮同排；截图 `docs/screenshots/board-desktop-1440.png`。
3. 窗口缩到 375 px：导航项隐藏，只剩汉堡按钮；截图 `docs/screenshots/board-mobile-375.png`，且页面 `scrollWidth` 恰为 375。
4. 点击汉堡：右侧抽屉展开，`aria-expanded` 变为 true；截图 `docs/screenshots/mobile-menu-open.png`。点击关闭后抽屉隐藏。
5. 断点实测：769 px 为桌面形态，767 px 为移动形态。

### AC2 八个区块均可见

`app/index.html` 中 8 个区块均带 `data-section` 与 `data-section-name`，顺序为导航、首屏、数据条、空间类型卡、近期活动、Logo 墙、播客专区、页脚；数量为数据条 4 项、空间卡 4 张、活动 3 场、Logo 12 个、播客 3 期。数据条四项为在驻会员企业数 96 家、举办活动场次 412 场、促成对接次数 2,860 次、可用工位数 128 个，下方明确标注虚构示例值。整页截图 `docs/screenshots/board-desktop-1440.png` 可依次看到全部区块。

### AC3 预约参观弹层走通填写 → 提交 → 显示已收到

1. 首页点击「预约参观」，或点击导航 / 抽屉 / 首屏的「入会申请」「申请入会」——四处入口统一打开同一个预约弹层，弹层标题为「预约参观」。
2. 空表单时提交按钮禁用；填 10 位手机号仍禁用；补齐姓名、11 位手机号、企业名称、晚于今天的期望日期后启用；截图 `docs/screenshots/booking-form.png`。
3. 提交后进入提交中状态：按钮变「提交中…」、输入框禁用、加载条出现；截图 `docs/screenshots/booking-submitting.png`。
4. 1.4 秒后显示「已收到您的预约」与「已收到，工作人员将联系你。」，并回显四项输入；截图 `docs/screenshots/booking-done.png`。
5. 提交幂等：连点两次提交只发生一次 loading 与一次 done；提交中关闭弹层会取消定时器并复位，重新打开后可再次正常提交（均有端到端断言）。

### AC4 不出现真实地址、手机号或其他真实联系方式

`verify/verify_static.mjs` 与端到端用例对 `app/` 下 HTML、CSS、JS 及页面渲染后的 DOM 全文扫描手机号、座机、邮箱、街道门牌、域名与 tel/mailto 链接，命中数均为 0。用例还包含反向对照：故意注入一条手机号、地址、邮箱与域名后检查必须命中，以证明扫描规则有效。日志见 `docs/evidence/ac-AC4-states.log` 与 `docs/evidence/contact-scan.log`。

## 状态演示开关

| 开关 | 效果 | 证据 |
| --- | --- | --- |
| `?booking=fail` | 提交进入失败态，显示错误码 `ERR-SITE-5011`，重试后输入保留 | `docs/screenshots/booking-error.png` |
| `?events=none` | 近期活动整块隐藏（模拟接口返回空列表） | `docs/screenshots/events-empty.png` |
| 图片地址失效 | 图片隐藏，显示斜线纹理回退块 | `docs/screenshots/image-error-fallback.png` |

## 交互与表单要点

- 预约表单四项：姓名（2–20 字）、手机号（11 位且首位 1、次位 3–9）、企业名称（2–40 字）、期望日期（晚于今天）。
- 深色主按钮与浅色次按钮形成灰度层级；成功态用深灰圆形对勾，不使用彩色，保持灰度线框。
- 原生 `<dialog>` 弹层支持 Esc 关闭；移动端抽屉支持 Esc、遮罩点击与滚动锁定。
- 详细交互见 `docs/INTERACTION.md`。

## 与投标提案的差异（以验收条件为准）

| 项 | 提案稿 | 本工程 |
| --- | --- | --- |
| 预约表单字段 | 称呼 / 手机号 / 意向空间 | 姓名 / 手机号 / 企业名称 / 期望日期（按需求原文） |
| 成功态强调色 | 绿色对勾 | 深灰对勾（需求要求灰度线框） |
| 产物目录 | `dist/`、`reports/` | `app/`、`docs/evidence/`、`docs/screenshots/`（静态站无构建） |

## 后续对接点

- 活动列表：目前由页面内静态数组驱动，真实接口接入时把 `data-section="events"` 的列表替换为接口返回，空数组即隐藏整块。
- 预约提交：`app/app.js` 的 `submitBooking()` 当前用 1.4 秒定时器模拟网络；接入后端时替换为真实请求，失败分支保留在 `showFailure()`。
- 播客音频：播放按钮只切换状态，接入音频文件或播放器时替换 `play-btn` 的点击处理。
- 空间详情：`app/space.html` 为锚点演示页，后续工单可替换为真实空间详情内容。

## 虚构与隐私声明

页面内全部企业名称、活动、数据、场地、嘉宾与备案号均为虚构示例；页面不包含真实地址、电话、邮箱、二维码内容或任何个人信息，不发起网络请求，提交表单不会发送数据。
