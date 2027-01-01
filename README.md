# Frameo

> 把存在硬盘里的照片，变成始终活着的一段记忆。
>
> *Frameo — a calm, self-hosted digital photo frame for NAS, iPad and browsers. Your memories, alive.*

[![Docker Image](https://img.shields.io/badge/docker-stark324%2Fframeo-2496ED?logo=docker&logoColor=white)](https://hub.docker.com/r/stark324/frameo)
[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f)](./LICENSE)
![Node.js](https://img.shields.io/badge/node-%3E%3D22.13-339933?logo=nodedotjs&logoColor=white)

Frameo 直接读取 NAS 中已有的照片，通过浏览器把 iPad、平板、旧手机或电脑变成长期运行的数码相框。管理后台、实时预览、照片索引、图片转码、天气与农历全部打包在同一个 Docker 容器中，原图始终只读。

![Frameo 相框播放效果](docs/images/frame-playback.png)

## 功能亮点

- **原图只读，绝不改动**：只索引不复制，不重命名、不移动、不删除原图；收藏、隐藏和设置只写入 Frameo 自己的 SQLite 数据库。
- **图片格式**：JPG、PNG、WebP、AVIF、TIFF、BMP（8/24/32 位无压缩）；多帧 GIF 原生动画播放；自动读取 EXIF 方向、拍摄日期、相机与 GPS，按屏幕尺寸生成清晰派生图。
- **实况与动态照片**：iPhone 实况（同名 JPG / HEIC + MOV 配对）与手机单文件动态照片（尾部内嵌视频）统一识别；轮播到该照片时自动播放一次再回到静态封面，支持「仅静态 / 静音动态 / 完整含声」三态与左上角动态标识。首次播放由容器内 ffmpeg 转码并缓存，失败自动回退静态，普通短视频不会入库。
- **7 种过渡方式**：Ken Burns、柔和淡化、平滑滑动、景深交融、视差揭幕、光圈渐显，以及「随机混搭」；支持独立开关的动态运镜。
- **4 种画面填充**：默认「模糊填充」以同图明亮虚化自然延伸留白区域，另有完整适应、充满屏幕、原始平铺。
- **克制的环境信息**：右上角天气（含当日高低温），右下角时钟 + 日历 + 农历磨砂卡片，左下角拍摄信息（均可独立开关）；内置中国省 / 市 / 县三级离线搜索索引，海外地名回退在线查询。
- **为长期常亮设计**：Screen Wake Lock 原生请求 + 状态看门狗、图片加载 20 秒超时自动跳下一张、SSE 播放列表实时同步不中断当前照片、每日静默刷新、夜间柔光时钟（带像素漂移）或纯黑休眠。
- **横竖屏自适应**：动态视口高度与刘海安全区适配；横图竖屏、竖图横屏都能自然展示，手机、平板、桌面浏览器开箱即用。
- **PWA 与触控**：支持「添加到主屏幕」独立窗口运行、左右滑动切图、键盘控制（方向键切图、空格暂停、F 全屏）。
- **缓存自动治理**：派生图按 256px 尺寸分档复用，避免窗口尺寸变化产生大量重复缓存；派生图与动态视频共享容量上限（默认 2 GB），超限自动清理最久未使用文件，后台「照片库」可查看当前占用，原图永不触碰。
- **实用运行日志**：启动即输出版本、照片/动态照片数量、ffmpeg 自检与缓存占用；扫描与转码记录结果、数量和耗时；接口记录状态与耗时、慢请求自动告警；每 10 分钟输出运行状态（内存、缓存、转码统计）。默认单行中文可读，`LOG_FORMAT=json` 可切回结构化日志。
- **安全容器默认配置**：根文件系统只读、非 root 运行、收敛 capabilities、`no-new-privileges`、CPU / 内存 / PID / 日志限额。

![Frameo 管理后台与实时预览](docs/images/admin-dashboard.png)

## 快速开始

### 方式一：Docker Compose（推荐）

1. 准备两个目录（照片目录已存在则无需创建）：

   ```bash
   mkdir -p /path/to/frameo/data/cache
   chmod -R 755 /path/to/frameo
   ```

2. 下载或新建 `docker-compose.yml`，**修改两处挂载左侧路径**为你的实际目录：

   ```yaml
   name: frameo
   services:
     frameo:
       image: stark324/frameo:latest
       container_name: frameo
       restart: unless-stopped
       ports:
         - "18988:8787"             # 宿主机访问端口
       environment:
         NODE_ENV: production
         HOST: 0.0.0.0
         PORT: 8787
         PHOTOS_DIR: /photos
         DATA_DIR: /data
         PUBLIC_DIR: /app/client/dist
         TZ: Asia/Shanghai
         LOG_LEVEL: info
         IMAGE_CONCURRENCY: 2
       volumes:
         # 照片所在目录或整个共享文件夹（支持整盘/整共享挂载，后台可再勾选子目录）
         - /path/to/photos:/photos:ro
         # Frameo 自身数据目录（存索引数据库与缩略图缓存），勿放在照片目录内
         - /path/to/frameo/data:/data
       read_only: true
       tmpfs:
         - /tmp:size=128m,mode=1777
       cap_drop:
         - ALL
       cap_add:
         - CHOWN
         - SETUID
         - SETGID
       security_opt:
         - no-new-privileges:true
       pids_limit: 256
       mem_limit: 1g
       cpus: 1.5
       logging:
         driver: json-file
         options:
           max-size: 10m
           max-file: "3"
   ```

3. 启动并检查健康状态：

   ```bash
   docker compose up -d
   curl http://localhost:18988/health
   ```

   返回包含 `"status":"ok"` 即启动成功。使用 NAS 图形界面的用户，也可在应用的「自定义 Compose / 创建应用」入口直接粘贴上面的 YAML（先预建数据目录，并把挂载左侧路径改成你的实际目录）。

### 方式二：docker run

```bash
docker run -d \
  --name frameo \
  --restart unless-stopped \
  -p 18988:8787 \
  -v /path/to/photos:/photos:ro \
  -v /path/to/frameo/data:/data \
  -e TZ=Asia/Shanghai \
  stark324/frameo:latest
```

### 版本与升级

当前版本 `1.1.0`，修复记录见 [CHANGELOG.md](CHANGELOG.md)。升级时 `/data` 中的照片索引、收藏、隐藏与设置原样保留，无需重新扫描：

```bash
docker compose pull && docker compose up -d
```

升级后访问 `http://localhost:18988/health`，返回 `"version":"1.1.0"` 即为新版；需要固定版本时可将镜像标签改为 `stark324/frameo:1.1.0`。

### 配置项说明

| 环境变量 | 默认值 | 含义与修改建议 |
|---|---|---|
| `NODE_ENV` | `production` | 运行模式。Docker 部署固定 `production`，开启性能优化与生产配置，不要改 |
| `HOST` | `0.0.0.0` | 服务监听的网卡地址。`0.0.0.0` 表示接受局域网/外部设备连接；改成 `127.0.0.1` 会导致容器外访问不到 |
| `PORT` | `8787` | **容器内**监听端口。镜像内置健康检查按此端口探测，建议保持默认；想改宿主机访问端口只改 `ports` 左侧 |
| `PHOTOS_DIR` | `/photos` | 容器内照片读取目录，须与 `volumes` 中照片映射的**右侧**路径一致 |
| `DATA_DIR` | `/data` | 容器内 SQLite 数据库与缩略图缓存目录，须与数据映射的**右侧**路径一致，且必须在照片目录之外 |
| `PUBLIC_DIR` | `/app/client/dist` | 前端页面静态资源目录（镜像内已打包的路径），保持默认不要改 |
| `TZ` | `Asia/Shanghai` | 时区（IANA 名称），决定页面时钟、农历日期与夜间模式起止判断；海外可改为如 `Europe/Berlin` |
| `LOG_LEVEL` | `info` | 日志详细级别（`fatal`/`error`/`warn`/`info`/`debug`/`trace`），排障可临时改 `debug` |
| `LOG_FORMAT` | `pretty` | 日志输出格式：`pretty` 为单行中文可读（推荐 `docker logs` 直接查看），`json` 保留 pino 结构化字段供日志系统采集 |
| `CACHE_MAX_MB` | `2048` | `/data/cache` 容量上限（MB，128–102400）。超出后按最久未使用自动清理到上限的 80%；只删派生缓存，不影响原图与数据库 |
| `STATUS_LOG_INTERVAL_MINUTES` | `10` | 周期性「运行状态」日志间隔（分钟），输出内存、照片数、缓存与转码统计；设为 `0` 关闭 |
| `IMAGE_CONCURRENCY` | `2` | Sharp 图片转码并发数（1–4）；内存紧张或 CPU 较弱的设备可调为 `1` |

| 挂载路径 | 权限 | 内容 |
|---|---|---|
| `/photos` | **只读 `:ro`** | 照片来源根目录：既可挂某个相册目录，也可挂整个共享文件夹，然后在后台勾选子目录；只读不改原图 |
| `/data` | 读写 | SQLite 索引与设置、`/data/cache` 派生图与动态视频缓存（自动限额清理）；升级镜像不丢数据，删除缓存文件也只会重建派生文件 |

## 三步上手

1. **选择照片来源**：打开 `http://<NAS_IP>:18988/` →「照片库」，左侧浏览目录并勾选，右侧确认后点「保存并扫描照片库」。更换来源后重新扫描即可更新索引。
2. **调整播放与显示**：在「播放设置」和「显示与夜间」中调整过渡、停留时长、方向/日期筛选、填充模式、天气城市、输出分辨率与夜间时段。右侧实时预览即真实效果，保存后所有已打开的相框通过 SSE 立即同步。
3. **在 iPad / 平板上运行**：
   - 用浏览器打开 `http://<NAS_IP>:18988/frame`；
   - 在 Safari 中选择「分享 → 添加到主屏幕」，从主屏幕图标启动获得独立窗口；
   - 同时支持横屏与竖屏摆放，旋转设备后自动按新视口请求图片。

### 屏幕常亮说明（重要边界）

浏览器与系统对熄屏控制的限制不同，Frameo 会显示真实状态而非虚报「已常亮」：

- **原生 Screen Wake Lock**：需要 HTTPS（或 localhost）安全上下文 + 浏览器支持。Android Chrome / 三星浏览器在 HTTPS 下通常可用。
- **iPadOS 18.4 及以上**：主屏幕 Web App 支持 Wake Lock；普通 Safari 标签页支持情况视版本而定。
- **iPadOS 14 等更早系统**：系统不提供 Wake Lock API，视频回退也不能保证阻止熄屏。请在「设置 → 显示与亮度 → 自动锁定 → 永不」中关闭自动锁定，需要隐藏状态栏时可开启「引导式访问」。
- **普通 HTTP 局域网访问**：属于非安全上下文，浏览器不会开放原生 Wake Lock；追求稳定常亮建议使用 HTTPS 入口，或按设备系统设置关闭自动锁定。

## 远程访问安全建议

Frameo **当前没有内置账号与登录系统**，请勿把端口直接映射到公网。访问者只要网络可达即可看到照片与设置。

| 方案 | 推荐度 | 说明 |
|---|---|---|
| Tailscale / ZeroTier 私有组网 | 推荐 | 不暴露公网端口，NAS 与展示设备加入同一私有网络即可 |
| 域名 + HTTPS 反向代理（加认证） | 可用 | 必须在反代层配置 Basic Auth / SSO 等认证，并正确转发 SSE |
| 路由器直接端口映射 | 不推荐 | 无认证暴露照片与元数据 |

反向代理额外注意：

- 使用受信任的 HTTPS 证书（同时也是系统 Wake Lock 的前提）；
- `/api/events` 为 SSE 长连接，需关闭代理缓冲与缓存（Nginx：`proxy_buffering off;`、`proxy_cache off;`）并放宽读取超时；
- 保留原始 `Host` 头；若启用全站认证，请确保图片、manifest、Service Worker 与 SSE 请求走同一认证链路。

## 从源码构建与开发

**Docker 本地构建镜像**

```bash
docker build -t stark324/frameo:local .
docker run -d -p 18988:8787 -v /path/to/photos:/photos:ro -v /path/to/frameo/data:/data stark324/frameo:local
```

**本地开发（Node.js >= 22.13）**

```bash
npm ci
npm run dev        # 前端 Vite :5173 + 后端 Fastify :8787，自动代理 /api

npm run typecheck  # TypeScript 类型检查
npm test           # 后端单元测试
npm run build      # 生产构建
```

主要目录结构：

```text
client/                        React 管理后台与相框播放引擎（PWA / Wake Lock / 动效）
server/                        Fastify API、SQLite 索引、目录扫描、Sharp 图片管线、天气
server/src/features/weather/   天气服务 + 中国行政区划离线索引
Dockerfile                     多阶段生产镜像（非 root 运行、内置 healthcheck）
```

## 隐私与数据边界

- 原图只读挂载，Frameo 不修改、不上传你的照片；缩略图与索引只保存在你自己的 `/data` 卷中。
- 天气来自 [Open-Meteo](https://open-meteo.com/)（无需 API Key），仅向天气服务发送经纬度；天气请求失败不会中断照片播放。
- 「IP 自动定位」只在你主动点击时，由服务端向 `ipwho.is` 查询一次公网出口的大致城市，不做持续跟踪；结果受运营商 / 代理 / VPN 出口影响。
- 离线城市搜索完全不联网；未命中离线索引时，海外或英文地名回退至 Open-Meteo Geocoding。
### 数据与开源许可致谢

- 行政区划名称与代码：国家统计局《统计用区划代码和城乡划分代码》2023 版，经 [modood/Administrative-divisions-of-China](https://github.com/modood/Administrative-divisions-of-China) 整理（WTFPL）。
- 城市坐标：中央气象台（www.nmc.cn）公开预报站点坐标，精度约 0.01°，仅用于气象查询，不作为地图定位、行政边界或测绘依据；港澳台统一标注为「中国香港」「中国澳门」「中国台湾」。
- Open-Meteo 天气数据遵循 CC BY 4.0；城市搜索未命中离线索引时回退至 Open-Meteo Geocoding（基于 GeoNames，非商用 CC BY-NC 4.0）。

## License

[MIT License](LICENSE) © 2026 [Stark-C](https://github.com/chqmoon)

第三方依赖与上述公开数据各自遵循其原始许可协议。
