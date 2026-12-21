# 学习错题本（Mistake Book）

一个用于收集和复习错题的网页应用：按科目记下错题与错误原因，复习后标记"已掌握"。
除了录入和筛选，还能搜索题目、按"最久没复习"排序、记录每次复习、看各科掌握情况图，
以及把数据导出成 CSV 或备份成 JSON。页面顶部实时显示错题总数、该复习数量、已掌握数量和掌握率。

## 功能清单

| 模块 | 说明 |
| --- | --- |
| 录入 | 选科目、填题目与错因，题目非空、最多 2000 字；可附最多 3 张图片（每张 5MB 内） |
| 筛选 | 按科目 + 状态（全部 / 该复习 / 未掌握 / 已掌握）叠加筛选 |
| 搜索 | 关键词匹配题目、错因或科目，与筛选条件叠加 |
| 排序 | 最新优先 / 最久没复习 / 按科目排 |
| 复习记录 | 每点一次"记录一次复习"，复习次数 +1 并记下时间；超过 3 天没复习的未掌握错题标"该复习了" |
| 统计 | 顶部四项统计 + 各科未掌握/已掌握条形图 |
| 导出 | 当前筛选结果导出 CSV（带 BOM，Excel 不乱码）、全量备份 JSON |

- 前端：纯 HTML + CSS + JavaScript（无框架、无构建步骤）
- 数据库：Supabase（PostgreSQL + 自动生成的 REST 接口）
- 图片存储：Supabase Storage 公开桶 mistake-images，删除错题时同步删除图片
- 部署：Vercel 静态托管，GitHub 推送后自动重新部署

## 目录结构

```
index.html            页面
assets/style.css      样式
assets/app.js         交互逻辑与接口请求
assets/config.js      Supabase 地址与公开密钥
supabase/schema.sql   建表语句（含索引、RLS 策略、权限）
screenshots/          操作与试用截图
```

## 本地运行

```bash
python3 -m http.server 8899
# 浏览器打开 http://localhost:8899
```

## 数据库

在 Supabase 的 SQL Editor 中执行 `supabase/schema.sql`，会创建 `public.mistakes` 表：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键，自动生成 |
| subject | text | 科目，限 1–12 字 |
| question | text | 题目内容，限 1–2000 字，去空格后不能为空 |
| reason | text | 错误原因，最多 500 字 |
| mastered | boolean | 是否已掌握，默认 false |
| review_count | integer | 复习次数，默认 0 |
| last_reviewed_at | timestamptz | 上次复习时间，未复习为 null |
| images | jsonb | 图片公开链接数组，默认空数组；图片文件存于 Storage 桶 mistake-images |
| created_at | timestamptz | 创建时间，默认当前时间 |

表启用了行级安全（RLS），当前为课程演示版，未接入登录，因此对 `anon` 角色开放读写；
若要上线给多人使用，应改为按登录用户（`auth.uid()`）隔离的策略。

> `assets/config.js` 中的 `anon key` 是 Supabase 的公开密钥，本就设计为可放在前端；
> 真正的权限边界由 RLS 控制，切勿把 `service_role` 密钥写进前端。

## 接口一览（PostgREST）

| 操作 | 请求 |
| --- | --- |
| 读取全部 | `GET /rest/v1/mistakes?select=*&order=created_at.desc` |
| 新增 | `POST /rest/v1/mistakes` |
| 修改掌握状态 | `PATCH /rest/v1/mistakes?id=eq.{id}` |
| 记录一次复习 | `PATCH /rest/v1/mistakes?id=eq.{id}`，body 带 `review_count` 与 `last_reviewed_at` |
| 删除 | `DELETE /rest/v1/mistakes?id=eq.{id}` |

## 部署

仓库推送到 GitHub 后，在 Vercel 中 Import 该仓库，Framework 选择 Other，
无需构建命令，输出目录留空即可（纯静态文件）。
