# 表的一个应用

首先企业微信数据来说有这几个表

- wecom_user
- wecom_user_link
- wecom_department
- wecom_department_link

## wecom_user作用

用来储存企业微信的人员数据，包括人员的详细信息

## wecom_user_link

用来关联forge_user和wecom_user的数据

## wecom_department

用来储存企业微信的部门数据，包括部门的详细信息

## wecom_department_link

用来关联forge_department和wecom_department的数据

# 运作逻辑

在wecom_user肯定会有一个数据就是department的ID，那就是说这是一个树状结构，整体数据，
在我们调用关联数据中，直接调用wecom_user是可以直接获取部门的信息的。
而我们在需要从部门获取人员都有谁需要先用部门ID在wecom_user进行快速查找，这是比较符合我们数据库的一个逻辑
当然企业微信返回的数据是直接树装结构，就是获取部门人员会直接给出来所有人。这是我们储存的一个不同点，也需要
有一个中间层进行这个转换。

# 同步方案

同步会每12个小时同步一次自动同步一次信息，就是拉取企业微信自动校对，当然也提供手动刷新，那为什么不用企业微信回调
事件更新呢？因为阿里云服务器还没有部署回调服务，所以说我们还没有做这个内容，所以我们虽然现在没有，也不要写的死，需要
一定的解耦性。

# 为什么使用link而不是直接在forge加多一个wecom_id的一个数据

这是因为考虑到解耦性，在我们后面可能会有不同服务接入，所以我们采用link解耦的方式去设计数据库。

# 如何进行同步呢？比如在一开始没有link的时候

1，使用中文名，中文名一定是正确的，其次手机号
wecom_user.name = users.name 这个是一定的 并且users.name不可以修改

# 同步增量与删除处理

在我们的表不需要任何的删除，如果在forge如果进行归档了，就是is_active就默认不对wecom的数据进行调用了，我觉得不需要
有其他的状态，因为这里只记录离职和在职，也就是我们公司内部。外部外包不包含在里面，所以我觉得is_active就可以直接让
状态机停止查询就好了，这个is_active是在users里面就是forge里面的users，我们中心权重不是在企业微信主导forge，而是forge主导
企业微信数据。wecom_* 保留历史数据，不做物理删除，仅通过 forge.users.is_active 控制业务可见性与调用

# 失败恢复与审计

使用专门一个表格统计进行记录每一次同步当作

wecom_user.userid 唯一；wecom_department.id 唯一；wecom_user_link(forge_user_id, wecom_user_id) 联合唯一，避免重复关联


# 以下是数据返回（数据结构参考）

/api/wecom/users/{userid} :

{
  "success": true,
  "data": {
    "errcode": 0,
    "errmsg": "ok",
    "userid": "HeHao",
    "name": "何皓",
    "department": [
      106
    ],
    "position": "动态设计师",
    "status": 1,
    "isleader": 0,
    "extattr": {
      "attrs": []
    },
    "english_name": "Amazing_iKE",
    "telephone": "",
    "enable": 1,
    "hide_mobile": 0,
    "order": [
      0
    ],
    "main_department": 106,
    "alias": "Amazing_iKE",
    "is_leader_in_dept": [
      0
    ],
    "direct_leader": []
  }
}

/api/wecom/departments:

{
  "success": true,
  "data": {
    "errcode": 0,
    "errmsg": "ok",
    "department": [
      {
        "id": 106,
        "name": "动态设计组",
        "parentid": 68,
        "order": 99994000,
        "department_leader": [
          "LvZhiFan"
        ]
      }
    ]
  }
}

# 同步审计表字段定义（建议）

建议新增一张同步任务审计表（例如：`wecom_sync_task_log`），用于记录每一次同步任务执行情况（无论是定时同步还是手动同步）。

| 字段名 | 含义 | 说明 |
| --- | --- | --- |
| `task_id` | 任务唯一ID | 每次同步任务唯一标识，用于串联日志与排错 |
| `start_time` | 开始时间 | 本次同步任务开始执行时间 |
| `end_time` | 结束时间 | 本次同步任务结束时间 |
| `total` | 总处理数 | 本次计划处理的数据总量（如用户+部门总数） |
| `success` | 成功数 | 成功写入或更新的数据条数 |
| `failed` | 失败数 | 失败数据条数（可重试） |
| `api_str` | 调用接口标识 | 本次任务调用的企业微信接口字符串（如 `/user/list`、`/department/list`） |
| `error_summary` | 错误摘要 | 失败原因汇总（建议保留核心错误信息） |
| `error_detail` | 错误详情 | 详细错误内容（建议记录 errcode、errmsg、请求参数摘要） |
| `retry_count` | 重试次数 | 本次任务内部重试次数 |

说明：
- 一条记录代表一次完整同步任务。
- 当 `failed > 0` 时，必须记录 `error_summary` 便于排查。
- 建议 `api_str` 记录为可检索的接口路径字符串，便于按接口维度统计失败率。
- 该审计表只记录任务执行信息，不替代业务数据表（`wecom_user`、`wecom_department`、`*_link`）。

# 首次同步最小运行手册（部门 106）

## 请求示例（手动触发）

接口：

`POST /api/wecom/sync/department`

请求体：

```json
{
  "department_id": 106,
  "fetch_child": true,
  "force": false
}
```

## 成功响应示例

```json
{
  "success": true,
  "task_id": "wecom_sync_xxx",
  "message": "部门同步完成",
  "stats": {
    "total": 25,
    "success": 25,
    "failed": 0
  }
}
```

## 失败响应示例

```json
{
  "success": false,
  "task_id": "wecom_sync_xxx",
  "message": "api forbidden for contact assistant",
  "stats": {
    "total": 0,
    "success": 0,
    "failed": 1
  }
}
```

## 排错要点

- 先看 `wecom_sync_task_log` 中该 `task_id` 的 `api_str`、`error_summary`、`error_detail`。
- 若错误为 `api forbidden for contact assistant`，需要检查通讯录 Secret 权限或应用可见范围。
- 若 `success=true` 但数据未更新，检查 `force=false` 时是否命中 hash 无变化跳过。
- 首次同步建议先固定 `department_id=106`，确认打通后再扩展全量同步。
