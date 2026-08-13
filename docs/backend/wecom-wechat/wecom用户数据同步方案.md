# WeCom 用户数据同步方案（更新版）

## 渐进式架构设计：定时同步 → 回调驱动

---

## 1. 方案概述

### 核心思路

将同步逻辑抽象为统一的 **SyncService 服务层**，触发方式只是入口不同。不管数据从定时器来还是从回调来，最终调用同一套方法，未来切换零改动。

### 两阶段演进

| 阶段 | 触发方式 | 说明 |
|------|----------|------|
| **现阶段** | 定时器（每12h）→ `SyncService.full_sync()` | 全量拉取 + diff，立即可用 |
| **未来** | 回调事件 → `SyncService.sync_single_user()` + 定时器降为24h兜底 | 只需新增回调入口 |

### 架构示意

```
现阶段：
  定时器(12h) ──▶ SyncService.full_sync()
                      ├── 同步用户数据 → wecom_user 表
                      ├── 同步部门数据 → wecom_department 表
                      └── 自动匹配关联 → user.wecom_userid

未来加回调后：
  定时器(24h兜底) ──▶ SyncService.full_sync()
  回调事件 ─────────▶ SyncService.sync_single_user()
```

---

## 2. 数据库设计

### 2.1 表关系总览

```
┌──────────────────┐       1:N       ┌──────────────────────────┐
│    users 表       │◄───────────────│  external_identity_link   │
│                  │ internal_user_id │                          │
│  id              │                 │ provider = wecom/feishu   │
│  name            │                 │ provider_tenant_id        │
│  ...             │                 │ external_user_id          │
└──────────────────┘                 │ status/linked_at          │
                                     └──────────┬───────────────┘
                                                │ external_user_id
                                                ▼
                                      ┌──────────────────┐
                                      │   wecom_user 表   │
                                      │ userid (UNIQUE)  │──┐
                                      │ department(JSONB)│  │
                                      └──────────────────┘  │
                                                             │
                                      ┌──────────────────┐  │
                                      │ wecom_department  │◄─┘
                                      │ id (部门ID, PK)  │
                                      │ parentid (自引用) │
                                      └──────────────────┘
```

**关联方式：统一走 `external_identity_link`**

- 兼容多平台（企业微信、飞书）
- 不需要在 `users` 主表持续加第三方字段
- 支持解绑/重绑和历史追踪

---

### 2.2 external_identity_link 表（统一身份映射）

```sql
CREATE TABLE external_identity_link (
    id                      VARCHAR(64) PRIMARY KEY,
    internal_user_id        VARCHAR(64)   NOT NULL,
    provider                VARCHAR(20)   NOT NULL,   -- wecom / feishu
    provider_tenant_id      VARCHAR(128)  NOT NULL,   -- corp_id / tenant_key
    external_user_id        VARCHAR(128)  NOT NULL,
    status                  VARCHAR(20)   NOT NULL DEFAULT 'active',
    linked_at               TIMESTAMPTZ   DEFAULT NOW(),
    unlinked_at             TIMESTAMPTZ,
    created_at              TIMESTAMPTZ   DEFAULT NOW(),
    updated_at              TIMESTAMPTZ   DEFAULT NOW(),
    CONSTRAINT uq_external_identity_link_external_identity
        UNIQUE(provider, provider_tenant_id, external_user_id),
    CONSTRAINT uq_external_identity_link_internal_provider_tenant
        UNIQUE(internal_user_id, provider, provider_tenant_id)
);

CREATE INDEX idx_external_identity_link_internal_user_id
    ON external_identity_link(internal_user_id);
CREATE INDEX idx_external_identity_link_provider_tenant
    ON external_identity_link(provider, provider_tenant_id);
```

| 字段 | 类型 | 说明 |
|------|------|------|
| internal_user_id | VARCHAR(64) | 本地用户 ID（`users.id`） |
| provider | VARCHAR(20) | 平台标识（`wecom` / `feishu`） |
| provider_tenant_id | VARCHAR(128) | 平台租户标识（例如 corp_id） |
| external_user_id | VARCHAR(128) | 平台用户 ID（如 wecom `userid`） |
| status | VARCHAR(20) | `active` / `unlinked` |

---

### 2.3 wecom_user 表（企业微信用户数据）

存储从企业微信拉取的原始用户数据。

| 字段 | 类型 | 索引 | 说明 |
|------|------|------|------|
| id | SERIAL | PK | 自增主键 |
| userid | VARCHAR(64) | UNIQUE | 企业微信用户ID，唯一标识 |
| name | VARCHAR(128) | INDEX | 中文名称，用于首次自动匹配 |
| department | JSONB | — | 部门ID数组，如 `[1, 68, 106]` |
| position | VARCHAR(128) | — | 职务 |
| isleader | SMALLINT | — | 是否部门领导（兼容旧字段） |
| extattr | JSONB | — | 扩展属性 |
| english_name | VARCHAR(128) | — | 英文名 |
| telephone | VARCHAR(32) | — | 座机 |
| status | SMALLINT | — | 1=已激活 2=已禁用 4=未激活 5=退出企业 |
| enable | SMALLINT | — | 1=启用 0=禁用 |
| hide_mobile | SMALLINT | — | 是否隐藏手机号 |
| order | JSONB | — | 各部门排序值数组 |
| external_profile | JSONB | — | 对外资料 |
| main_department | INTEGER | — | 主部门ID |
| alias | VARCHAR(128) | — | 别名 |
| is_leader_in_dept | JSONB | — | 部门内是否为上级 |
| direct_leader | JSONB | — | 直属上级 userid 数组 |
| data_hash | VARCHAR(64) | — | 数据指纹（MD5），快速判断是否有变更 |
| last_synced_at | TIMESTAMPTZ | — | 最后同步时间 |
| created_at | TIMESTAMPTZ | — | 记录创建时间 |
| updated_at | TIMESTAMPTZ | — | 记录更新时间 |

---

### 2.4 wecom_department 表（企业微信部门数据）

存储从企业微信拉取的部门信息，支持树形结构查询。

| 字段 | 类型 | 索引 | 说明 |
|------|------|------|------|
| id | INTEGER | PK | 企业微信部门ID，**直接用作主键**（不自增） |
| name | VARCHAR(128) | — | 部门名称，如 "动态设计组" |
| parentid | INTEGER | FK → 自身(id) | 父部门ID，根部门 `0` 入库前转换为 `NULL` |
| order | BIGINT | — | 排序值，越大越靠前 |
| department_leader | JSONB | — | 部门负责人 userid 数组，如 `["LvZhiFan"]` |
| data_hash | VARCHAR(64) | — | 数据指纹 |
| last_synced_at | TIMESTAMPTZ | — | 最后同步时间 |
| created_at | TIMESTAMPTZ | — | 记录创建时间 |
| updated_at | TIMESTAMPTZ | — | 记录更新时间 |

---

### 2.5 sync_log 表（同步日志）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | SERIAL PK | 自增主键 |
| trigger_type | VARCHAR(20) | `scheduler` / `callback` / `manual` |
| sync_type | VARCHAR(20) | `full` / `single` |
| total_users | INTEGER | 拉取的用户总数 |
| total_departments | INTEGER | 拉取的部门总数 |
| created_count | INTEGER | 新增数 |
| updated_count | INTEGER | 更新数 |
| matched_count | INTEGER | 成功关联 user 的数量 |
| status | VARCHAR(20) | `success` / `partial_fail` / `fail` |
| error_detail | TEXT | 异常信息 |
| started_at | TIMESTAMPTZ | 同步开始时间 |
| finished_at | TIMESTAMPTZ | 同步结束时间 |

---

### 2.6 完整建表 SQL

```sql
-- 1. wecom_department 表（先建，因为可自引用）
CREATE TABLE wecom_department (
    id                  INTEGER PRIMARY KEY,  -- 企业微信部门ID，直接用作PK
    name                VARCHAR(128)  NOT NULL,
    parentid            INTEGER       REFERENCES wecom_department(id) ON DELETE SET NULL,
    "order"             BIGINT        DEFAULT 0,
    department_leader   JSONB         DEFAULT '[]',
    data_hash           VARCHAR(64)   DEFAULT '',
    last_synced_at      TIMESTAMPTZ   DEFAULT NOW(),
    created_at          TIMESTAMPTZ   DEFAULT NOW(),
    updated_at          TIMESTAMPTZ   DEFAULT NOW()
);

-- 2. wecom_user 表
CREATE TABLE wecom_user (
    id                  SERIAL PRIMARY KEY,
    userid              VARCHAR(64)   NOT NULL UNIQUE,
    name                VARCHAR(128)  NOT NULL,
    department          JSONB         DEFAULT '[]',
    position            VARCHAR(128)  DEFAULT '',
    isleader            SMALLINT      DEFAULT 0,
    extattr             JSONB         DEFAULT '{}',
    english_name        VARCHAR(128)  DEFAULT '',
    telephone           VARCHAR(32)   DEFAULT '',
    status              SMALLINT      DEFAULT 1,
    enable              SMALLINT      DEFAULT 1,
    hide_mobile         SMALLINT      DEFAULT 0,
    "order"             JSONB         DEFAULT '[]',
    external_profile    JSONB         DEFAULT '{}',
    main_department     INTEGER,
    alias               VARCHAR(128)  DEFAULT '',
    is_leader_in_dept   JSONB         DEFAULT '[]',
    direct_leader       JSONB         DEFAULT '[]',
    data_hash           VARCHAR(64)   DEFAULT '',
    last_synced_at      TIMESTAMPTZ   DEFAULT NOW(),
    created_at          TIMESTAMPTZ   DEFAULT NOW(),
    updated_at          TIMESTAMPTZ   DEFAULT NOW()
);

CREATE INDEX idx_wecom_user_name ON wecom_user(name);

-- 3. external_identity_link 表
CREATE TABLE external_identity_link (
    id                      VARCHAR(64) PRIMARY KEY,
    internal_user_id        VARCHAR(64)   NOT NULL,
    provider                VARCHAR(20)   NOT NULL,
    provider_tenant_id      VARCHAR(128)  NOT NULL,
    external_user_id        VARCHAR(128)  NOT NULL,
    status                  VARCHAR(20)   NOT NULL DEFAULT 'active',
    linked_at               TIMESTAMPTZ   DEFAULT NOW(),
    unlinked_at             TIMESTAMPTZ,
    created_at              TIMESTAMPTZ   DEFAULT NOW(),
    updated_at              TIMESTAMPTZ   DEFAULT NOW(),
    CONSTRAINT uq_external_identity_link_external_identity
        UNIQUE(provider, provider_tenant_id, external_user_id),
    CONSTRAINT uq_external_identity_link_internal_provider_tenant
        UNIQUE(internal_user_id, provider, provider_tenant_id)
);

CREATE INDEX idx_external_identity_link_internal_user_id
    ON external_identity_link(internal_user_id);
CREATE INDEX idx_external_identity_link_provider_tenant
    ON external_identity_link(provider, provider_tenant_id);

-- 4. sync_log 表
CREATE TABLE sync_log (
    id                  SERIAL PRIMARY KEY,
    trigger_type        VARCHAR(20)   NOT NULL,
    sync_type           VARCHAR(20)   NOT NULL,
    total_users         INTEGER       DEFAULT 0,
    total_departments   INTEGER       DEFAULT 0,
    created_count       INTEGER       DEFAULT 0,
    updated_count       INTEGER       DEFAULT 0,
    matched_count       INTEGER       DEFAULT 0,
    status              VARCHAR(20)   DEFAULT 'success',
    error_detail        TEXT,
    started_at          TIMESTAMPTZ   DEFAULT NOW(),
    finished_at         TIMESTAMPTZ
);
```

> 若线上已存在旧版 `wecom_user/wecom_department`，请先执行
> `server/wecom_service/schema_migration_20260305.sql`（幂等）再启动服务。

---

## 3. SyncService 核心设计

### 3.1 full_sync() 全量同步流程

定时器每12小时触发一次，**先同步部门，再同步用户**。

```
full_sync() 流程：

1. 记录 started_at

2. ── 同步部门 ──
   调用企业微信 API: GET /cgi-bin/department/list
   遍历每个部门：
     ├── 计算 data_hash
     ├── 不存在 → INSERT
     └── 已存在 → hash 不同则 UPDATE，相同则跳过

3. ── 同步用户 ──
   调用企业微信 API: GET /cgi-bin/user/list?department_id=1&fetch_child=1
   遍历每个用户：
     ├── 计算 data_hash
     ├── 不存在 → INSERT wecom_user → 尝试自动匹配 user 表
     └── 已存在 → hash 不同则 UPDATE，相同则跳过

4. ── 处理离职 ──
   数据库中存在但本次拉取不包含的 userid → 标记 status=5

5. 写入 sync_log
```

### 3.2 自动匹配关联流程

匹配完成后写入 `external_identity_link`（`provider='wecom'`，`provider_tenant_id=corp_id`）。

```
_match_local_user(wecom_user) 流程：

按手机号/邮箱/姓名匹配 users.id
  │
  ├── 匹配到 1 个 →
  │   └── UPSERT external_identity_link
  │
  ├── 匹配到 0 个 →
  │   └── 不处理，等待人工关联
  │
  └── 匹配到多个（重名）→
      └── 不自动关联，记录日志等待人工确认
```

**辅助匹配策略（提高准确率）：**

- 优先用手机号匹配（如果两边都有）
- 其次用邮箱匹配
- 最后用中文名精确匹配（排除重名）

### 3.3 查询示例

```sql
-- 查询用户及其企业微信信息
SELECT u.id, u.name, wu.userid, wu.position, wu.department
FROM users u
LEFT JOIN external_identity_link l
  ON l.internal_user_id = u.id
 AND l.provider = 'wecom'
 AND l.status = 'active'
LEFT JOIN wecom_user wu
  ON wu.userid = l.external_user_id;

-- 查询用户的完整部门路径
SELECT u.name, wd.name AS dept_name, wd.parentid
FROM users u
JOIN external_identity_link l
  ON l.internal_user_id = u.id
 AND l.provider = 'wecom'
 AND l.status = 'active'
JOIN wecom_user wu ON wu.userid = l.external_user_id,
LATERAL jsonb_array_elements(wu.department) AS dept_id
JOIN wecom_department wd ON wd.id = dept_id::int;

-- 查询某部门下的所有用户
SELECT wu.name, wu.userid, wu.position
FROM wecom_user wu
WHERE wu.department @> '[106]';  -- JSONB 包含查询

-- 查询部门树（某部门及其子部门）
WITH RECURSIVE dept_tree AS (
    SELECT * FROM wecom_department WHERE id = 68
    UNION ALL
    SELECT d.* FROM wecom_department d
    JOIN dept_tree dt ON d.parentid = dt.id
)
SELECT * FROM dept_tree;

-- 查询未关联的用户（wecom）
SELECT u.*
FROM users u
LEFT JOIN external_identity_link l
  ON l.internal_user_id = u.id
 AND l.provider = 'wecom'
 AND l.status = 'active'
WHERE l.id IS NULL;
```

---

## 4. 管理接口

| 接口 | 作用 |
|------|------|
| `GET /api/wecom/users/unmatched` | 未关联的企业微信用户列表 |
| `POST /api/wecom/users/{userid}/link?user_id=xx` | 手动关联 |
| `POST /api/wecom/users/{userid}/unlink` | 解除关联 |
| `POST /api/wecom/sync/trigger` | 手动触发全量同步 |
| `GET /api/wecom/sync/logs` | 同步历史日志 |
| `GET /api/wecom/departments/tree` | 部门树形结构 |

---

## 5. 未来回调接入（预留）

当阿里云回调服务就绪后，只需：

1. **开启企业微信通讯录变更事件订阅**
2. **新增回调路由**，解析事件后调用已有的 SyncService 方法
3. **定时器频率从 12h 改为 24h**（兜底）

| 事件 | 对应方法 |
|------|----------|
| `create_user` | `SyncService.create_user(data)` |
| `update_user` | `SyncService.sync_single_user(userid)` |
| `delete_user` | `SyncService.delete_user(userid)` |
| `create_party` | `SyncService.sync_department(dept_id)` |
| `update_party` | `SyncService.sync_department(dept_id)` |
| `delete_party` | `SyncService.delete_department(dept_id)` |

业务逻辑零改动。

---

## 6. 总结

> **使用 external_identity_link 统一关联，wecom_user 存成员原始数据，wecom_department 存部门树，SyncService 统一管理同步逻辑。**

| 原则 | 说明 |
|------|------|
| **关联可扩展** | external_identity_link 统一承载 wecom/feishu 等多平台映射 |
| **部门独立存储** | wecom_department 自引用支持树形查询 |
| **触发与逻辑分离** | 定时器/回调只是入口，SyncService 是唯一大脑 |
| **hash 避免无效写入** | 用户和部门都用 data_hash 跳过无变更数据 |
| **重名不猜测** | 宁可不关联也不关联错，留给人工确认 |
