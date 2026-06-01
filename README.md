# 独立财务网站

## 任务目标
- 使用服务器 SQLite 作为财务系统唯一真源。
- 网站提供看板、筛选、流水增删改查、预算维护、账户配置和分期维护。
- OpenClaw 继续通过 `finance-write`、`finance-query`、`finance-correct`、`finance-self-test` 写入和查询。
- Obsidian 只作为自动导出的 Markdown 备份，不再作为写入来源。

## 完成内容
- 新增 `server/` 后端：
  - SQLite schema
  - Obsidian Markdown 一次性迁移
  - REST API
  - OpenClaw CLI 包装入口
  - Obsidian 备份导出
- 前端从 `finance.json` 改为 API 驱动。
- 新增网页管理入口：
  - 新增/修改/删除流水
  - dry-run 校验
  - 分类预算维护
  - 账户初始配置维护
  - 分期计划维护
- 服务器部署：
  - `finance-api.service`
  - `finance-obsidian-export.timer`
  - Cloudflare Tunnel：`finance-api.vsdoex.asia -> http://localhost:8732`
  - Cloudflare Access 同时保护 `finance.vsdoex.asia` 和 `finance-api.vsdoex.asia`

## 常用命令
```powershell
npm run dev
npm test
npm run lint
npm run build
npm run server:build
```

服务器：
```bash
finance-write --json '<流水JSON>' --dry-run
finance-write --json '<流水JSON>' --write
finance-query --intent month-due --date 2026-05-29
finance-correct --action update --index 1 --field 金额 --value 22 --dry-run
finance-self-test
finance-export-obsidian
```

## 验证结果
- 本地：`npm test` 6 passed。
- 本地：`npm run lint` 通过。
- 本地：`npm run build` 通过。
- 服务器：Obsidian 迁移到 SQLite 成功。
- 服务器：`finance-api.service` active。
- 服务器：`finance-self-test` 返回 `PASS`。
- OpenClaw 容器内：`finance-self-test` 返回 `PASS`。
- Cloudflare：`finance.vsdoex.asia` 和 `finance-api.vsdoex.asia` 未登录均被 Access 拦截。

## 后续注意事项
- 数据库路径：`/opt/finance-app/data/finance.db`。
- Obsidian 备份路径：`/srv/obsidian-vault/CN`。
- 旧 `finance-dashboard-watcher.service` 已禁用，网站数据刷新不再依赖 Obsidian 文件监听。
- 本机旧的 Finance Vault 双向同步启动项已禁用，避免 Obsidian 重新变成写入来源。

## 2026-05-29 财务网站登录失败修复
- 修复登录 `finance.vsdoex.asia` 后页面显示 `Failed to fetch` 的问题。
- 前端生产环境改为同域 `/api`，由 Cloudflare Pages Function 代理到 `finance-api.vsdoex.asia`。
- Pages Function 使用 Access Service Token 和后端 `FINANCE_API_TOKEN` 访问 API；密钥不写入仓库和记忆文件。
- Pages 默认域名 `finance-dashboard-dq3.pages.dev/api/*` 返回 403，避免绕过 Access。
- 验证：Pages production deployment `c4fb49e1` 成功，服务器 `finance-self-test` PASS。
