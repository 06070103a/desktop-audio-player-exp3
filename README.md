# 实验五　校园跑腿小程序（后端）

Node.js 原生 HTTP 模块 + Node 内置 SQLite（`node:sqlite`）实现的校园跑腿后端服务，零第三方依赖，与实验四前端小程序的状态口径和 REST 契约保持一致。

## 一、技术栈选型理由

| 维度 | 选择 | 理由 |
| --- | --- | --- |
| 运行时 | Node.js 22 LTS | 与实验四小程序前端同属 JavaScript 生态，字段、状态与错误码口径一致，减少联调翻译成本 |
| HTTP 框架 | 原生 `node:http` | 零外部依赖、免安装编译，路由、鉴权、限流、统一响应均可直接控制，适合教学与本地验证 |
| 数据库 | SQLite（`node:sqlite`） | 单文件免部署，支持 `CHECK` 约束、外键、事务与部分唯一索引，可直接验证接单事务一致性 |
| 认证 | HMAC-SHA256 签名 Bearer Token | 无状态凭证、防篡改、带过期时间；生产环境应改用平台登录码换取并托管密钥 |
| 部署形态 | 独立服务器（本地 127.0.0.1:38080） | 灵活可控，便于通过环境变量切换生产域名与 HTTPS 网关 |

## 二、目录结构

```
campus-errand-backend/
  config/index.js           # 端口、数据库路径、密钥、限流与上传限制
  models/db.js              # 建表、约束、索引、种子数据
  utils/{response,token,errors}.js
  services/{auth,order,upload,notify}Service.js
  routes/router.js          # 声明式路由表与权限声明
  server.js                 # HTTP 服务、限流、静态资源、统一异常
  docs/console.html         # 本地接口文档与验证面板
  tests/api.test.mjs        # T01–T17 自动化测试与缺陷回归
  data/campus.db            # SQLite 数据库（运行后生成）
  uploads/                  # 上传图片目录（运行后生成）
```

## 三、启动与验证

```bash
node server.js                 # 启动服务，默认 http://127.0.0.1:38080
curl http://127.0.0.1:38080/api/health
node tests/api.test.mjs        # 执行 T01–T17 接口测试，输出 tests/results.json
```

浏览器打开 `http://127.0.0.1:38080/` 可查看 E-R 图、状态机、实时表数据、接口文档与测试结果。

## 四、接口契约

统一响应：`{ code: 0, message: 'ok', data: ... }`；错误码：400 参数/状态、401 未登录、403 无权限、404 不存在、413 请求体/文件过大、429 限流、500 服务器内部错误（不返回堆栈）。

订单状态：`PENDING → ONGOING → COMPLETED`，`PENDING / ONGOING → CANCELLED`，`ONGOING → PENDING`（放弃接单）。

权限矩阵：发布订单（用户/跑腿员）、接单（仅跑腿员）、取消（仅发布者/管理员）、查看详情（发布者/接单者/管理员）、统计（仅管理员）。

## 五、部署说明

1. 生产环境通过环境变量设置 `PORT`、`HOST`、`TOKEN_SECRET`、`DB_PATH`、`UPLOAD_DIR`，禁止密钥硬编码。
2. 反向代理配置 HTTPS，并在小程序后台配置 `request合法域名` 白名单。
3. 首次部署运行 `node server.js` 自动建表与建索引，定期备份 `data/campus.db`。
4. 上线前重新执行 `node tests/api.test.mjs`（应 17/17 通过），并用 `/api/health` 确认数据库连通。

## 六、本地联调与证据

- 实验四前端契约：`GET /errands`、`POST /errands`、`POST /errands/:id/take|finish|giveup|cancel|rate`、`POST /upload`；本后端对应 `/api/orders` 系列接口，仅需将 `baseURL` 指向部署地址并携带 `Authorization: Bearer <token>`。
- 真实证据：真实运行服务、SQLite 数据、接口文档面板与 T01–T17 测试结果截图见实验报告。
