# Cloudflare 后端部署说明

本项目原先使用 Supabase（免费项目闲置约 7 天会被自动暂停，域名直接失效 → 图片/发音打不开、登录按钮延迟）。
现已整体迁移到 Cloudflare，全部在免费额度内，**不会休眠**。

## 架构

| 组成 | Cloudflare 产品 | 地址 / 标识 |
|---|---|---|
| 静态资源（380 张插图 + 1527 个发音 + 词典） | Pages 项目 `word-memory-assets` | https://word-memory-assets.pages.dev |
| 认证 + 进度同步 API | Worker `word-memory-api` | https://word-memory-api.zhang22bin.workers.dev |
| 用户账号 + 学习进度数据 | D1 数据库 `word-memory-db` | id `3eab460b-e442-4d34-8c54-1b5ba9085c0f` |
| 站点本体（前端 JS/CSS） | GitHub Pages（沿用） | https://chengbin.vip/word-memory/ |

免费额度参考：Workers 10 万请求/天；D1 5GB 存储、500 万行读/天；Pages 不限带宽、500 次部署/月。
（R2 需要先在控制台开通/绑卡，故静态资源改用 Pages 托管。）

## 目录

- `schema.sql` —— D1 建表语句（users / user_progress）
- `worker/index.js` —— Worker 全部接口（注册/登录/会话/进度读写）
- `worker/wrangler.toml` —— Worker 配置（D1 绑定）

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/signup` | `{email, password}` → `{token, user}` |
| POST | `/api/signin` | `{email, password}` → `{token, user}` |
| GET | `/api/me` | 需 `Authorization: Bearer <token>` |
| GET | `/api/progress` | 读学习进度 |
| PUT | `/api/progress` | 写学习进度 `{progress, stories, quizCount, lastDay}` |
| GET | `/api/health` | 健康检查 |

密码用 PBKDF2-SHA256（10 万次迭代 + 随机盐）存储；令牌为 HMAC-SHA256 签名的 JWT 风格串，有效期 90 天，密钥在 Worker secret `AUTH_SECRET` 中（不在仓库里）。

## 部署 / 更新

```bash
# 1) 首次：建库建表（只需一次）
cd cloudflare/worker
npx wrangler d1 create word-memory-db
npx wrangler d1 execute word-memory-db --remote --file=../schema.sql
npx wrangler secret put AUTH_SECRET        # 任意长随机串，如 openssl rand -hex 32

# 2) 更新后端代码
npx wrangler deploy

# 3) 更新静态资源（插图 / 音频 / 词典）
#    先准备目录：scenes/ + audio/ + dictionary.json + _headers（见下）
npx wrangler pages deploy <目录> --project-name word-memory-assets --branch main
```

`_headers`（放在静态资源目录根部，让资源长缓存）：

```
/scenes/*
  Cache-Control: public, max-age=31536000, immutable
/audio/*
  Cache-Control: public, max-age=31536000, immutable
/dictionary.json
  Cache-Control: public, max-age=86400
```

## 前端构建（两个部署产物）

```bash
# GitHub Pages（子路径）
SKIP_IMAGE_SYNC=1 VITE_BASE=/word-memory/ \
  VITE_API_BASE=https://word-memory-api.zhang22bin.workers.dev \
  VITE_SCENE_BASE=https://word-memory-assets.pages.dev/scenes \
  VITE_AUDIO_BASE=https://word-memory-assets.pages.dev/audio \
  npm run build -- --outDir dist-ghpages
cd dist-ghpages && rm -rf scenes audio && touch .nojekyll

# CloudStudio（根路径）
SKIP_IMAGE_SYNC=1 VITE_BASE=/ \
  VITE_API_BASE=https://word-memory-api.zhang22bin.workers.dev \
  VITE_SCENE_BASE=https://word-memory-assets.pages.dev/scenes \
  VITE_AUDIO_BASE=https://word-memory-assets.pages.dev/audio \
  npm run build -- --outDir dist-cloud
cd dist-cloud && rm -rf scenes audio
```

## 备注

- 原来的 Supabase 相关脚本（`scripts/upload*-to-supabase.mjs`）已弃用，仅作历史参考。
- 旧 Supabase 账号无法直接沿用，需要在新系统重新注册；注册时会把该设备 localStorage 里已有的本地进度合并上传，不会丢。
