# LOVELO 项目进度文档

> 更新时间：2026-12-20  
> 当前分支：`main`（最新功能提交：`3c70ec3`）  
> Service Worker 缓存版本：`lovelo-shell-v51`（待上线）  
> Android 客户端版本：`v1.1.0`（本地打包 + 尾款系统通知 + 细腻震动）

---

## 一、项目概览

**LOVELO** 是一款面向 **Lolita / 量产系 / 地雷系 / 亚文化 / 国牌原创** 爱好者的全栈衣橱记录、穿搭日记、消费账本、公共图鉴与亲友互动应用，支持电脑网页、手机浏览器、PWA 主屏幕应用与 Android 客户端。

- **线上地址**：`https://ovochat.xyz/lovelo/`
- **代码仓库**：`https://github.com/linmuxiaocrystal-oss/lovelo`
- **健康检查**：`https://ovochat.xyz/lovelo/api/health`（当前返回 `200 OK`）
- **当前线上状态**：`lovelo-shell-v51` 与 Android `v1.1.0` 构建完成待部署（上一版 `lovelo-shell-v50` 在线）

---

## 二、技术栈与目录结构

- **前端**：React + TypeScript + Vite + Tailwind CSS + Lucide Icons + `motion`（`LazyMotion` 按需加载）（PWA + Capacitor Android）
- **后端**：Express + TypeScript + `node:sqlite` + Zod
- **测试**：Node.js 内置测试框架（`node --test tests/*.test.mjs`，已拆分为 `api.test.mjs`、`account-recovery.test.mjs`、`ai-unit.test.mjs` 与 `webSearch.test.mjs`）
- **主要目录**：
  - `src/`：前端页面、组件、API 封装、工具与常量
  - `server/`：Express 路由、数据库初始化、鉴权与隐私隔离、邮件发信服务（`mailer.ts`）、图鉴/官网解析、模块化单次 VLM 识图引擎（`server/ai/`）与全网搜图模块（`webSearch.ts`）
  - `public/`：PWA manifest、图标与 `sw.js`
  - `android/`、`release/`：Android 客户端工程与打包产物目录
  - `tests/`：全栈 API 与核心解析/隐私边界自动化测试

---

## 三、已完成功能里程碑

### 1. 衣橱画廊、穿搭日记与消费账本
- 支持 **9 大品类**（JSK / OP / SK / 套装 / 衬衫 / KC / 裙撑 / 鞋袜 / 小物）与 **4 种状态**（已拥有 / 预约待尾款 / 心愿单 / 已出闲置）。
- 采用 **奶油樱花粉蕾丝风** 视觉与极简原生交互文案；手机端支持 **2 列 / 3 列** 一键切换。
- 支持多图上传（前端自动压缩）、切换封面主图、关键词搜索与多维度筛选排序。
- 支持一键生成并导出 **单品图鉴卡 / 衣橱总结海报 PNG**。
- **尾款提醒与消费账本**：置顶到期提醒、一键「已补尾款 → 转入已拥有」、统计投入/预算/回血与品类/品牌/色系分布。
- **穿搭日记（Coord）**：勾选单品组合搭配、记录上身返图与场合，自动统计上身次数与单次穿着成本。
- **全站图片点击放大预览（`ImageLightbox`）**：已覆盖所有上传预览（单品图集、AI 双图与结果主图、图鉴官图、穿搭返图、设置头像）及所有详情页（单品详情、穿搭卡片、公共图鉴详情多图切换）；支持点击放大/还原、放大后拖拽平移、未放大左右滑动切图及键盘快捷键。
- **衣橱单品长按快捷菜单（`ItemQuickActionSheet` + `useLongPress`）**：移动端长按 `300ms`（滑动超过 `10px` 自动取消防误触）或电脑端右键弹出奶油樱花粉底部抽屉；支持预约款一键「已补尾款 → 转已拥有」、状态秒切、私密切换、放大看图、编辑、查看详情与删除。
- **UI 与手感全套优化（iOS 丝滑阻尼动效 `v47` + 方案 A 樱花水釉液态玻璃 `v48`–`v50` + 安卓原生增强 `v1.1.0` / `v51`）**：
  - 动效（`v47`）：引入 `motion`（`<LazyMotion features={domMax}>` + `<MotionConfig reducedMotion="user">`）与统一参数 `src/lib/motion.ts`（`[0.32, 0.72, 0, 1]` 曲线、`240–420ms` 舒展节奏与临界阻尼弹簧）；全站弹窗/抽屉/Toast/`ImageLightbox` 补齐 `AnimatePresence` 真实退场与移动端下滑关闭手势；区分一级 Tab 轻浮与二级页 push/pop 横向推进；`ImageLightbox` 支持方向性切图与阻尼缩放；卡片按压过渡舒展并收敛 `.card-stagger` 位移。
  - 质感（`v48`–`v50`）：在不改变既有奶油波点底纹、珍珠蕾丝、香槟金四角与 `LOVELO` 字标的前提下，落地「方案 A · 樱花水釉液态玻璃」全域糖霜琉璃 Token 体系（`--glass-*`）；顶部栏与 `LaceDivider` 半透明融合；移动端底部 5-Tab 升级为 **iOS 悬浮液态胶囊 Dock**（液态水滴选中滑块），「回到顶部」保留柔和玻璃圆球；`v49` 将全站胶囊与按钮配色调回原版纯净樱花粉 `#d96b8a` 与蕾丝粉边 `#f2d7df`；`v50` 还原右下角「+」按钮为原版纯色均匀樱花粉，并移除移动端抽屉/弹窗本体的全屏实时 `backdrop-filter`（仅桌面端保留）叠加 GPU 合成提示、`decoding="async"` 与详情回填错峰，彻底消除移动端弹窗滑入的 60Hz 掉帧感。
  - 安卓原生增强（App `v1.1.0` / Web `v51`）：安装 `@capacitor/local-notifications` 与 `@capacitor/haptics`；预约款尾款到期自动排程本地系统通知（提前 3 天 / 前 1 天 / 当天 `09:30`，点击直达 `/ledger`），App「设置」页新增提醒开关、排程计数与测试通知按钮；接入细腻原生震动反馈（点赞 `Light`、长按卡片 `Medium`、补尾款成功 `Success`）；移除 `capacitor.config.ts` 远程 `server.url`，改为双模式构建将前端独立打包至 `dist/android-web` 随 APK 本地秒开，并补齐服务端精确 CORS 白名单、图片 `cross-origin` CORP 与 `Authorization: Bearer` 原生会话支持（网页端维持纯 `httpOnly` Cookie）。
- **浪漫动效（无设置开关）**：衣橱 / 公共图鉴 / 穿搭 / 亲友衣橱卡片错落入场、点赞成功时爱心与星屑迸发、补尾款成功时庆祝彩带与横幅、AI 识图加载时的魔法棒与单条百分比进度条。不含飘落花瓣，系统开启「减少动态效果」时自动暂停。
- **单品与图鉴列表分页**：`GET /api/items` 与 `GET /api/catalog` 支持可选 `page`、`pageSize` 分页返回；衣橱页首屏 30 件按需「加载更多」，公共图鉴页接入服务端分页（每次 24 款）。

### 2. 账号、亲友社交、公告与蝴蝶结激励
- **注册与邀请机制**：注册无需强制填写邀请码（选填）；所有用户均可生成邀请码并同步生成专属邀请链接（兼容网页与 Android App，新增 `/invite/:code` 短链重定向与 `?invite=` 参数透传），好友点击链接注册时自动绑定邀请码（支持修改）并完成双方蝴蝶结奖励与自动互关。
- **7 天限时注册福利**：活动期间新用户注册自动赠送 **10 个蝴蝶结**（独立于邀请码奖励，截至 `2026-12-25`）。
- **账号恢复与邮箱系统**：注册支持选填邮箱，老用户可在「设置」绑定并验证 6 位邮箱验证码，验证后支持「用户名或已验证邮箱」登录（公开接口不暴露邮箱）；登录页新增「忘记密码？」邮箱验证码自助找回（10 分钟有效、60s 防刷冷却、5 次错误失效、防枚举）；管理后台新增「邮件服务设置」（`/me/mail-settings`，支持 SMTP 与 Resend API，密钥脱敏存储并可发送测试邮件）以及「用户管理」30 分钟一次性重置链接（`/reset-password?token=...`，哈希入库、用后即废）；重置密码后自动吊销该账号全部旧登录会话。
- **亲友互关与隐私保护**：通过好友码互关后可逛对方衣橱与穿搭、点赞评论、抄进心愿单；支持单品级「仅自己可见」与账号级「对亲友与公开链接隐藏价格」，由后端接口严格隔离脱敏。
- **个人中心与管理功能**：
  - 交互式 **头像裁剪** 后上传；
  - 底部 **向开发者留言** 入口与管理员 **开发者留言箱**；
  - 管理员 **用户管理**（查看用户信息、禁用/启用、增减蝴蝶结）；
  - 管理员 **公告管理**（发布后全站用户打开网页/软件可见弹窗提醒）。

### 3. 公共图鉴与多商城链接导入
- 线上公共图鉴已收录 **139 条** 无重复、已镜像本地图片的热门单品（覆盖多品牌裙款及 SK / BLOUSE / KC / SHOES / ACCESSORY / SET / PETTICOAT 等品类）。
- **链接导入与快捷跳转** 已接入：
  - **Lolibrary**（`lolibrary.org`）
  - **Liz Lisa**（Tokyo Kawaii Life，`www.tokyokawaiilife.jp`）
  - **梦展望 / DearMyLove**（`dreamvs.jp`，走官网公开 Boost 搜索索引接口稳定解析）
  - **MA\*RS / Princess Melody**（LiLimPark，`lilimpark.jp`）
  - **ACRO TOKYO**（REFLEM / DimMoire / GALFY / TRAVAS TOKYO，`www.acrotokyo.com`）
  - **KRY clothing**（`www.kry.tokyo`）
  - **Amilige**（`a-am-studio.jp`）及 **Ank Rouge**（`ailand-store.jp`）解析器

### 4. 智能 AI 识图系统（`server/ai/` 单次 VLM + Serper 以图搜图优先）
- **模块化重构（`server/ai/`）**：拆分为 `config.ts`（配置/URL 解析/纠偏会话）、`catalog.ts`（本地图鉴检索）、`vlm.ts`（单次多模态识别与候选比对）与 `pipeline.ts`（统一流水线），`server/ai.ts` 仅做导出，`server/routes/ai.ts` 回归纯 HTTP 路由层；移除易失效的 6 官网 AI HTML 爬虫与历史死代码（`server/lolibrary.ts` 的「粘贴官网链接导入」功能完整保留不受影响）。
- **先搜图、再单次 VLM 决策**：有图时并行发起 **Serper Lens 以图搜图** 与本地图鉴检索，把用户原图（最多 2 张）+ 候选信息与镜像缩略图（最多 4 张）一次性交给视觉模型（调用次数 2 → 1）；并针对通义千问兼容接口尝试开启 `enable_search: true`（上游不支持时自动降级重试）。
- **修复两个核心痛点**：
  1. `resolvePublicBaseUrl` 增加 `X-Forwarded-Host` / `Host` 自动兜底（过滤本地/内网地址），并在生产环境配置 `ai_public_base_url`，让 Serper Google Lens 以图搜图真正触发；
  2. 移除「无 exact 候选就强制覆盖为未识别」的错误约束——当候选无 `exact` 但模型本身明确认出了真实具体款式时，允许直接返回 `recognized: true`、`confidence: "high"`。
- **修复千问思考模式超时**：线上实测 `qwen3.8-flash` 默认开启思考模式导致带图 + `enable_search: true` 超过 45 秒中止；现对千问/DashScope 兼容接口追加 `enable_thinking: false` 并将兜底超时放宽至 60 秒（上游不支持该字段时自动回退重试），实测响应降至约 1.6 秒。
- **识图结果图片二选一（`用我的图 / 用官方图`）**：在 `ItemFormModal` 的 AI 识别结果卡内新增紧凑双图切换器（当同时存在用户上传图与搜到的官图/候选图/图鉴图时显示）；实时联动主预览图与 `ImageLightbox`，并在点击「一键填入表单」「备选同款」或「公共图鉴相似款」时仅填入所选来源的图片（不会混入未选来源的图，也不会自动填写备注心得）。
- **识图准确率全面升级包（配合线上切换 `qwen4-max`）**：
  1. **上传前「框选裙子主体」裁剪弹窗（`AiPhotoCropModal`）**：`3:4` 竖框手势拖拽/双指缩放/滚轮裁剪（支持「直接使用原图」跳过），裁掉人脸、头发与背景后上身照识图更准；
  2. **搜图域名加权排序 + 候选池扩容**：Serper Lens 拉取前 15 条后按可信来源加权（`lolibrary.org` / `wunderwelt.jp` / `closetchild.jp` / 日牌官网 / Mercari / 淘宝等排前，Pinterest / Ins 等图床降权），送检候选池扩至 8~10 条、镜像预算升至 5 张；
  3. **真人上身照抗干扰提示词 + 中文关键词补搜兜底**：提示词明确忽略人物、内搭外套、背景与滤镜；未可靠命中且候选不足时，用模型提取的 `search_keywords` 自动补一次中文关键词搜图；
  4. **422 未识别不扣费 + 相似款参考兜底**：保持 `422 AI_NOT_RECOGNIZED` 不扣蝴蝶结、不覆盖表单，同时附带 `similarCandidates` 供用户直接点选并可切换「用我的图 / 用候选图」；
  5. **公共图鉴中英日双语别名匹配**：支持 `AP / Baby / AATP / Meta / Liz Lisa / 梦展望` 及常见柄图昵称扩展检索；
  6. **管理员「最近 20 次识图诊断日志」**：新增 `ai_identify_logs` 表与 `GET /api/admin/ai-settings/logs`，在 `/me/ai-settings` 展示每次识图的模型、耗时、候选数量、状态与失败原因。
- **防偏题保护（条件补词 + 非服饰红线）**：纯文字搜图仅对不含品牌/品类词的歧义裸词（如「香水小熊」）自动补 `(lolita OR 洛丽塔 OR 连衣裙)`，结果少于 2 条时自动回退原词，量产/地雷/带品牌与品类查询保持原样；同时在 VLM 提示词中明确禁止香水、美妆、食品、动漫、玩具等非穿戴商品被判为匹配项。
- **未识别不填表、不扣蝴蝶结**：保持 `isReliableAiIdentification` 判定与 `422 AI_NOT_RECOGNIZED` 返回契约（失败不扣费、不消耗免费纠偏次数、保留已有纠偏会话）。
- **免费纠偏重搜与蝴蝶结计费**：`ai_refine_sessions` 表（30 分钟有效、绑定账号），每次成功识别赠送 **1 次免费「补充线索重搜」**，第 2 次起正常扣费；管理员免扣。
- **识图过程与填入细节**：单一连续进度条（上限 95%）+ 魔法棒 +「兔子先生正在全力搜索中...」；应用结果时不会自动填写「备注心得」栏。
- **上传目录自动清理（`server/uploadCleanup.ts`）**：定时扫描数据库引用，自动清理未被引用且超过 24 小时的孤儿临时图片（启动 60 秒后首次执行，之后每 6 小时一次）。
- **管理后台（`/me/ai-settings`）**：支持配置 OpenAI 兼容视觉大模型与全网以图搜图引擎、公网 Base URL、API Key 脱敏显示与清除、以及「测试连接」「测试搜图引擎」。
- **前端路由懒加载与类型校验**：除首屏 `AuthPage` 与 `WardrobePage` 外，其余 16 个页面改为 `React.lazy` + `Suspense` 按需分包加载；新增 `src/vite-env.d.ts` 并在 `build:client` 与 `typecheck` 中接入前端 `tsc --noEmit`。

### 5. 多端发布与下载引导
- 支持 PWA 添加到主屏幕及 Android APK 打包。
- 提供设备自适应的公开下载引导页 `/download`，针对安卓浏览器、iOS、微信/QQ 内置浏览器与电脑端（扫码下载 + iOS 使用说明）展示对应指引。

---

## 四、最近提交记录

| Commit | 说明 |
| --- | --- |
| `3c70ec3` | 完善账号系统：选填邮箱注册、绑定验证邮箱、邮箱登录、6 位验证码找回密码、后台 SMTP/Resend 邮件配置与 30 分钟一次性重置链接 |
| `a26e3ef` | 架构优化：路由级 `React.lazy` 懒加载分包（主包降至 `446 kB`）、接入前端 `tsc --noEmit` 与拆分纯单元测试套 |
| `9ba90a2` | AI 防偏题：歧义裸词条件补 `(lolita OR 洛丽塔 OR 连衣裙)`（少于 2 条回退原词）并禁止非穿戴商品判为匹配 |
| `0a497e9` | 邀请码升级：生成时同步给出专属邀请链接（兼容网页与 App），新用户点击链接注册自动绑定（新增 `/invite/:code`） |
| `5e49465` | AI 识图准确率升级包：`3:4` 框选裁剪弹窗、域名加权排序、候选池扩容、上身照抗干扰提示词、中文补搜兜底、422 相似款参考、双语别名与管理员诊断日志 |
| `64d8b87` | AI 识图结果支持切换「用我的图 / 用官方图」并联动放大预览与填入表单 |
| `50d1d6c` | 修复千问思考模式导致的识图超时：追加 `enable_thinking: false` 并将兜底超时放宽至 60s |
| `366376a` | 重构 AI 识图为模块化单次 VLM + Serper 以图搜图优先流水线（`server/ai/`），修复公网 Base URL 兜底与高置信自识别被覆盖问题 |
| `bfa296f` | AI 识图加载进度改为单条连续百分比进度条与「兔子先生正在全力搜索中...」文案，移除三阶段提示 |
| `299d9bb` | AI 识别未确认可靠同款时不再返回猜测结果：隐藏结果与候选、提示搜索失败且不扣蝴蝶结，保留纠偏会话与免费重搜 |
| `5e10280` | 移除飘落花瓣与设置页「浪漫动效」卡片，其余动效保留，仅跟随系统「减少动态效果」 |
| `4aadc7c` | 新增可开关的「浪漫动效」：飘落花瓣、卡片错落入场、点赞爱心迸发、补尾款彩带与 AI 魔法棒加载 |
| `917c853` | 衣橱单品卡片新增 `300ms` 长按 / 右键快捷操作抽屉 |
| `d831f6c` | UI 与手感全套优化（按压回弹、抽屉动效、Toast/确认框、大图手势、骨架屏渐显等） |
| `db79310` | AI 识别应用结果时不再自动填写「备注心得」栏 |
| `db79803` | 新增孤儿临时图定时清理、详情页大图预览、AI 识别三阶段进度与单品/图鉴分页 |
| `5864080` | 接入梦展望（DreamVS / DearMyLove）官网搜索与链接导入 |
| `93aa97d` | 全站所有上传图片预览新增点击放大 `ImageLightbox` |
| `7125afe` | AI 识图升级：双图上传、两阶段视觉重排、多候选卡片、免费重搜 1 次与可选全网搜图引擎 |
| `213e43c` | AI 识图新增按品牌分流检索日本官方商城 |
| `14f2b86` | 新增 GALFY / KRY / DimMoire / Amilige / REFLEM 官方商城链接导入 |
| `9468c15` | 新增 7 天新用户注册自动赠送 10 蝴蝶结活动 |

---

## 五、当前验证状态

- **前端与服务端校验及构建**：`npm run typecheck`（前后端严格 TS 检查）零报错，`npm run build` 通过（前端按路由懒加载分包，主包 `453.06 kB`，无超 500 kB 警告）。
- **自动化测试**：`npm test`（`node --test tests/*.test.mjs`，共 4 个测试文件、**9 pass / 0 fail**），涵盖全栈 API、隐私边界、账号邮箱绑定/验证码重置/一次性重置链接/旧会话吊销、单次 VLM 识图与免费重搜计费、域名加权与条件补词、双语图鉴别名、各官方商城解析器、SSRF 拦截、孤儿临时图清理及单品/图鉴分页接口。
- **线上实测**：2026-12-20 部署 `lovelo-shell-v42` 后，`https://ovochat.xyz/lovelo/api/health` 返回 `200`、`https://ovochat.xyz/lovelo/api/auth/recovery-status` 正常返回，公网 `sw.js` 首行为 `CACHE_NAME = 'lovelo-shell-v42'`，PM2 `lovelo` 状态 `online` 无报错；线上已配置 `ai_public_base_url` 与 Serper Google Lens（实测 200 OK），且 `qwen4-max`（配合 `enable_search: true`、`enable_thinking: false`）实测返回 `200`（耗时约 `1.1s`）。
- **动效实测**：在隔离临时数据目录下用无头浏览器复测：设置页已无「浪漫动效」卡片与开关，旧本地偏好字段被清理，页面无花瓣节点；卡片错落入场、点赞爱心迸发（9 枚粒子）、账本补尾款彩带（46 片 + 横幅）均正常且无控制台报错；`npm run build`、前端类型检查与 `npm test` 通过。
- **AI 未识别实测**：在隔离临时数据中用无头浏览器 mock 验证：未识别时只显示「搜索失败」卡，无「一键填入」/候选/旧结果，手动录入草稿与 AI 线索未被改动，余额显示不变；纠偏重搜失败后免费重搜仍保留 1 次并可继续成功重搜，无控制台报错。
- **AI 进度条实测**：无头浏览器 mock 延迟请求验证：首次识别与补充线索重搜都只显示一条进度条和实时百分比（350ms 约 6% → 1.85s 约 36% → 4.35s 约 66%，随进度增长），文案为「兔子先生正在全力搜索中...」，不再出现任何阶段名称；请求结束后进度条消失并恢复结果展示，`role="progressbar"` 无障碍属性正确，无控制台报错。

---

## 六、后续可选计划

- [x] 在后台配置 **Serper** 搜图引擎 API Key 与 `ai_public_base_url`，开启全网 Google Lens 以图搜图（已线上验证连通）。
- [x] 完成前端路由懒加载分包、前端 `tsc --noEmit` 与纯单元测试拆分。
- [ ] 完成 **Resend** 域名 DNS 验证（腾讯云 DNSPod 添加 TXT/MX 记录），并在 `/me/mail-settings` 填入 `LOVELO <noreply@ovochat.xyz>` 启用全站邮箱验证码发信。
- [ ] 拆分超大文件：`ItemFormModal.tsx`（1,645 行）、`CatalogPage.tsx`（1,013 行）与 `server/lolibrary.ts`（`server/importers/`）。
- [ ] 为服务器 SQLite 数据库（`/opt/lovelo/data/lovelo.db`）配置每日自动热备份（保留最近 14 天）。
- [ ] 根据实际使用反馈，将近期前端更新重新打包为新版 Android APK 并同步至下载页 / GitHub Releases。
- [ ] 持续扩充公共图鉴（补充更多量产系、地雷系与热门国牌款式）。
