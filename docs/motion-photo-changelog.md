# 动态照片支持 · 变更说明

> **增量更新（同日）**：新增缓存治理与运行日志两项改动，见文末「十一、缓存治理与运行日志」。

> **状态：未发布，本地验证阶段**
> 本次改动仅部署在内部 NAS 验证实例，GitHub 与 Docker Hub 均未提交、未推送，等待验收通过后另行发布。
> 版本号仍为 `1.0.2`，正式发布时需定新版本号并补 `CHANGELOG.md` / Release。

---

## 一、背景与目标

此前播放页把所有照片当静态图处理：iPhone 实况照片只有 `.jpg/.heic` 封面入库、配对的 `.mov` 被跳过；手机动态照片（单文件 JPEG 尾部内嵌 MP4）也只显示静帧。用户希望在不牺牲静态画质、不引入短视频的前提下，让这两类照片在轮播中「活起来」。

**目标边界**

- 支持 iPhone 实况照片（`.jpg` / `.heic` + 同名 `.mov` 配对）与手机动态照片（单文件 `.jpg` / `.heic` 内嵌视频段）。
- **不纳入**普通短视频、独立的 MOV / MP4 文件、Live Photo 之外的视频片段。
- 原图目录保持只读；不改动用户索引、收藏、隐藏、设置与既有缓存。
- 三态可调：仅静态 / 静音动态 / 完整含声，默认静音动态。

## 二、功能变化

| 项目 | 变化 |
|---|---|
| 播放行为 | 轮播到动态照片时，静音自动播放一次（约 2–3 秒）→ 回到静态封面，不循环 |
| 左上角标识 | 仅当照片确有动态画面且当前模式可播放时，显示「动态照片」胶囊标识；与已关闭的 `overlay.photoInfo` 互不干扰 |
| 后台设置 | 「播放设置 → 播放节奏 → 动态照片播放」三态分段控件：`仅静态` / `静音动态`（默认）/ `完整含声` |
| 夜间模式 | 夜间与休眠（`nightActive`）下不播放动态画面、不显示标识，保持纯静态 |
| 转场 | 有动态画面时跳过 Ken Burns 等 CSS 动效，避免与视频叠加 |
| 失败降级 | 探测、转码或自动播放任一环节失败，静默退回静态封面，不弹错、不中断轮播 |

## 三、技术方案

### 3.1 索引阶段：两类来源归一

两类来源在扫描时统一记为「静态封面 + 一段视频」，后续只有一条转码与播放管线，前端无需感知设备厂商。

- **配对式（iPhone）**：扫描时将 `.mov` 收进独立的伴生表（sidecars），**不单独入库、不进轮播**；按「同目录 + 去扩展名后同名（大小写不敏感）」匹配已入库封面。没有同名封面的 `.mov` 直接丢弃，由此守住「普通短视频不纳入」的边界。
- **内嵌式（华为等）**：只做只读字节嗅探，从文件尾向前查找合法 `ftyp` box，校验品牌标识（`isom`/`mp42`/`qt  ` 等）并走完 `ftyp + moov + mdat` box 链，得到视频段起点与长度；最多回扫 32 MB，分块读取、内存占用恒定。
  - 从尾部反向查找，避免把 EXIF 内嵌缩略图里的假 EOI / 假 `ftyp` 当成视频起点；尾部厂商标记（如 `LIVE_`）通过 box 链长度自然剔除。
  - 探测不到就当静态图，绝不抛错。

### 3.2 惰性串行转码

- 索引**不转码**；只有第一次轮播到该照片且模式非 `static` 时，才请求 `/api/photos/:id/motion` 触发一次转码。
- 串行队列 + 同 key 请求合并（`inFlight`），避免多设备同时点开导致并发 ffmpeg 打满 CPU；单次超时 90 秒。
- 输出浏览器可直接播放的 H.264 / AAC MP4：`libx264 -preset veryfast -crf 23 -pix_fmt yuv420p`、`scale='min(1280,iw)':-2`、`-t 5` 上限、`+faststart`；`silent` 去音轨（`-an`），`full` 保留 AAC 96k。
- 内嵌式先用 `createReadStream({ start, end })` 把视频段切到临时文件再转码，临时文件在 `finally` 中清理，原图始终只读。
- 缓存到 `/data/cache/motion/<hash前2位>/<hash>.mp4`，key 由照片 id、size、mtime、动态指纹、播放模式组成，源文件变化自动失效；转码结果先写临时文件再 `rename`，避免留下半截文件。
- 接口支持 `Range`，返回 `206` / `Content-Range` / `Accept-Ranges`，iPad Safari 可正常拖动与播放。

### 3.3 播放与音频策略

- `<video muted playsinline preload="auto">` 叠加在静态封面之上，播放成功后以 260ms 淡入；`onEnded` 淡出回封面。
- `full` 模式下若浏览器因缺少用户手势拒绝有声播放，自动降级为静音播放（点一下相框后即可有声），不报错、不阻塞轮播。
- 预览态与播放态共用 `PhotoLayer`，通过 `livePhotoMode` / `nightActive` 透传控制。

## 四、接口与数据结构

**新增接口**

```
GET /api/photos/:id/motion?mode=silent|full
  → video/mp4，支持 Range（206）、Cache-Control: public, max-age=86400
  → 无动态画面 404；转码失败 422 MOTION_TRANSCODE_FAILED
```

**设置 Schema**

```ts
playback.livePhotoMode: z.enum(['static', 'silent', 'full']).default('silent')
```

使用 `.default()`，旧 `settings.json` 无该字段时自动落到 `silent`，无需手动迁移。

**照片 DTO**

新增 `hasMotion: boolean`（由 `motionKind !== 'none'` 派生），前端据此决定是否显示标识与请求视频。

**数据库迁移**（幂等 `PRAGMA table_info` + `ALTER TABLE`，旧库自动补列）

| 列 | 说明 |
|---|---|
| `motion_kind` | `none` / `paired` / `embedded` |
| `motion_path` | 配对式伴生视频相对路径 |
| `motion_start` / `motion_length` | 内嵌式视频段字节范围 |
| `motion_fingerprint` | 动态源指纹，用于增量扫描判定与缓存失效 |

`motion_fingerprint` 对已确认静态的图也写入 `n:1` 标记，保证重复扫描零写入；伴生视频新增、移除或变更时通过指纹比对触发重索引。

## 五、改动清单

**新增**

| 文件 | 职责 |
|---|---|
| `server/src/features/motion/detect.ts` | 内嵌 MP4 字节探测（反向 `ftyp` + box 链校验） |
| `server/src/features/motion/motion.service.ts` | 惰性串行转码、缓存、失败降级 |
| `server/test/motion.test.ts` | 3 项探测单测（含真实结构构造与伪造 `ftyp` 反例） |

**修改**

| 文件 | 改动 |
|---|---|
| `server/src/db.ts` | `PhotoRecord` / 行映射扩展 + 幂等迁移 |
| `server/src/features/library/library.service.ts` | 伴生视频收集、配对、内嵌探测、指纹增量判定、INSERT/UPDATE 扩展 |
| `server/src/features/photos/photos.routes.ts` | 新增 motion 接口与 Range 支持 |
| `server/src/features/photos/photos.service.ts` | DTO 增加 `hasMotion` |
| `server/src/features/settings/settings.schema.ts` | `livePhotoMode` 与默认值 |
| `server/src/app.ts` | 装配并注入 `MotionService` |
| `Dockerfile` | 运行阶段 `apt-get install ... ffmpeg` |
| `client/src/types.ts` | `LivePhotoMode`、`hasMotion`、设置字段 |
| `client/src/components/admin/PlaybackPage.tsx` | 三态分段控件 |
| `client/src/components/PhotoFrame.tsx` | 视频层、标识、转场互斥、夜间禁用、自动播放降级 |
| `client/src/styles.css` | `.motion-video`、`.motion-badge` 及安全区适配 |

统计：11 个既有文件修改（+209 / −23 行），3 个新文件。

## 六、依赖与部署影响

- 镜像运行阶段新增 `ffmpeg`（Debian 包，约增加 80–100 MB）。**不使用 NAS 自带的 ffmpeg**（版本过旧且缺 h264/hevc/aac 编码），由镜像自带保证可移植。
- 运行时零常驻 CPU；只在首次播放某张动态照片时发生一次转码，之后命中缓存（实测 4–13 ms 返回）。
- 转码产物与临时文件均落在 `/data`，`/photos` 保持 `:ro`，容器仍以 `--read-only` + 非 root 运行。
- **本地验证镜像与正式 Dockerfile 存在差异**：因验证 NAS 的构建环境无法访问 Debian 源，本地采用「基于 `1.0.2` 增量层 + 静态 ffmpeg 二进制」的方式构建。**正式发布前必须按完整 `Dockerfile` 从头构建一次并复跑验收**，确认 apt 安装 ffmpeg 的版本与编码器可用。这是发布前唯一的必办项。

## 七、验证结果

| 项目 | 结果 |
|---|---|
| 后端单测 | 16/16 通过（新增 3 项） |
| 前后端类型检查 / 构建 | 全部通过 |
| 浏览器脚本错误 | 0 |
| 重复扫描 | `updated 0`、`errors 0` |

**真实样本端到端**（iPhone 实况图 ×1、手机动态照片 ×2、GIF 动图 ×1）

| 类型 | 识别 | 转码产物 | 缓存命中 |
|---|---|---|---|
| iPhone 配对式 | `paired` | 约 670–710 KB | 4–13 ms |
| 内嵌式 ×2 | `embedded` | 约 442–511 KB | 4–5 ms |
| GIF 动图 | 保持既有动画 | `image/gif` 原文件 | — |

**三态浏览器验收**：`static` 无标识无视频；`silent` 有标识且 `muted=true`；`full` 有标识且 `muted=false`。既有只读挂载、`--read-only`、天气/转场/填充/信息层等用户设置全部保留。

## 八、已知限制

- 仅覆盖「同名伴生 `.mov`」与「单文件尾部 ISO-BMFF」两类结构；其他厂商变体（如 XMP `MicroVideoOffset`、`Container:Directory`）暂未实现定位器，会静默按静态展示。扩展时只需新增定位器，转码/缓存/三态/UI 无需改动。
- 经微信、QQ、云盘压缩转发的动态照片，尾部视频通常已被剥离，自然退回静态，属预期行为。
- 内嵌式最多回扫尾部 32 MB；超长视频段不识别。
- 转码上限 5 秒、宽度上限 1280，超出部分截断。
- `full` 模式的声音受浏览器自动播放策略约束，需用户手势；未解锁时自动降级静音。
- 夜间模式、减弱动态效果偏好下不播放动态画面。

## 九、发布状态与回滚

- **未发布**：改动仅在本地工作区与内部 NAS 验证实例；GitHub / Docker Hub 未提交、未推送。
- 本地验证镜像为独立标签，`1.0.2` 原镜像保留，回滚只需切回原镜像重建容器，`/data` 中的数据库、设置与缓存不受影响（新增列为幂等追加，旧版本忽略即可）。
- 发布前待办：① 完整 Dockerfile 构建与复验；② 定版本号并更新 `CHANGELOG.md`、README 支持格式说明与 Release 正文；③ 经授权后推送。

## 十、验收指引

1. 后台「播放设置 → 播放节奏」切换三态，观察相框左上角标识与视频行为。
2. 首次轮播到动态照片会有一次短暂转码，之后切换快速；可在 `/data/cache/motion` 查看缓存文件。
3. 切到「完整含声」后，若 iPad Safari 未有声，点击一次相框任意位置再观察。
4. 验收完成后可在后台「照片库 → 来源设置」移除临时加入的测试来源。

---

## 十一、缓存治理与运行日志

### 11.1 问题实测

动态照片上线后实测发现：仅 58 张照片，`/data/cache` 已达 **721 MB / 2657 个派生图**。根因是派生图缓存 key 直接使用视口宽高（`viewportWidth × viewportHeight`），浏览器窗口、设备方向、后台预览尺寸稍有变化就生成一份新的全尺寸派生图，缓存随使用时间无限增长。动态视频缓存同期仅 4.9 MB，并非膨胀来源。

### 11.2 缓存治理

- **尺寸分档**：`bucketViewport()` 把视口宽高向上归入 256px 桶并钳制到 `maxResolution`，附近尺寸共享同一份派生图，从源头消除缓存碎片化。函数放在 `server/src/shared/viewport.ts` 以便独立单测。
- **容量上限 + LRU**：新增 `CacheManager`（`server/src/shared/cache.ts`），默认上限 `CACHE_MAX_MB=2048`，超限后按「最久未使用」清理到上限的 80%；命中缓存时 `utimes` 刷新时间戳保证 LRU 语义；正在写入的 `.tmp.` / `.src.` 文件不参与淘汰；启动时与每次写入后（2 秒节流、串行防重入）各检查一次。**只删派生文件，绝不触碰原图与数据库。**
- **占用可见**：新增 `GET /api/system/status`，返回版本、运行时长、内存、照片/动态照片数、缓存分类占用、ffmpeg 与转码计数；后台「照片库」显示「本地缓存 x / 上限」。占用统计带 15 秒快照，轮询接口不做磁盘遍历。

### 11.3 运行日志实用化

原实现只有 Fastify 默认的 JSON 请求日志，`/health`、`/api/library/status` 等轮询刷屏，扫描与转码没有任何结果记录，单文件索引进程失败被静默吞掉。改为：

| 类别 | 内容 |
|---|---|
| 启动摘要 | 版本、监听地址、照片/数据目录、照片与动态照片数量、来源与自动扫描、动态播放模式、ffmpeg 自检（缺失时明确告警并说明回退静态）、缓存占用与上限 |
| 扫描 | 开始（触发来源：手动/自动/启动）、完成（发现/新增/更新/移除/失败/耗时）、单文件失败 warn 含路径与原因、整体失败 error |
| 转码 | 开始（照片、模式、paired/embedded）、完成（输出大小、耗时）、失败 warn 并说明回退静态；缓存命中降为 debug |
| 接口 | 仅记录 `/api/*`，含方法、路径、状态码、毫秒耗时；≥400 或 >2 秒告警，≥500 记 error；健康检查、SSE、状态轮询不记，图片/视频成功请求降为 debug 避免后台缩略图刷屏 |
| 周期状态 | 每 `STATUS_LOG_INTERVAL_MINUTES`（默认 10，0 关闭）输出运行时长、RSS 内存、照片数、缓存/上限、转码成功/失败/缓存命中计数 |
| 设置 | 记录发生变化的顶层配置节，不打印具体取值 |

- 默认 `LOG_FORMAT=pretty`：自研 `formatLogLine()` 把 pino JSON 转为单行中文可读（时间 + 级别 + 消息 + 关键字段 + 错误原因与前 3 行堆栈），零新增依赖；`LOG_FORMAT=json` 保留原结构化输出。
- 使用 Fastify `LogController({ disableRequestLogging: true })` 关闭默认请求日志，避免 deprecated 用法。
- 新增配置：`LOG_FORMAT`、`CACHE_MAX_MB`、`STATUS_LOG_INTERVAL_MINUTES`，README 配置表已同步。

### 11.4 验证

- 后端单测 **22/22** 通过（新增缓存淘汰/分档 3 项、日志格式 3 项）；前后端类型检查与构建通过。
- 本地 `app.inject` 冒烟：`/api/system/status` 200、启动摘要与接口日志按预期输出、无弃用警告。

### 11.5 新增/修改文件（本增量）

- 新增：`server/src/shared/log-format.ts`、`cache.ts`、`viewport.ts`、`features/system/runtime.ts`、`features/system/system.routes.ts`、`server/test/cache.test.ts`、`log-format.test.ts`
- 修改：`config.ts`、`app.ts`、`index.ts`、`photos.service.ts`、`motion.service.ts`、`library.service.ts`、`settings.service.ts`、`client/src/types.ts`、`api.ts`、`LibraryPage.tsx`、`README.md`

