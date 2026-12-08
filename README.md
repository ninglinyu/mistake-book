# 学习错题本（Mistake Book）

一个用于收集和复习错题的网页应用：按科目记下错题与错误原因，复习后标记"已掌握"，
页面顶部实时显示错题总数、已掌握数量和掌握率。

- 前端：纯 HTML + CSS + JavaScript（无框架、无构建步骤）
- 数据库：Supabase（PostgreSQL + 自动生成的 REST 接口）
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
| 删除 | `DELETE /rest/v1/mistakes?id=eq.{id}` |

## 部署

仓库推送到 GitHub 后，在 Vercel 中 Import 该仓库，Framework 选择 Other，
无需构建命令，输出目录留空即可（纯静态文件）。
