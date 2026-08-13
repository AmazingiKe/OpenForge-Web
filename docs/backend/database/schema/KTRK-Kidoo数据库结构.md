# ktrk_kidoo 旧数据库结构文档

> **重要**：此数据库为只读对接，禁止任何 INSERT/UPDATE/DELETE 操作。

- **数据库名**: ktrk_kidoo
- **地址示例**: 192.0.2.222:5432（公开版已脱敏）
- **读取时间**: 2026-01-31
- **表数量**: 102 张

---

## 表结构总览（按业务域分组）

### 项目与排期 (Project & Schedule)
| 表名 | 说明 |
|------|------|
| project | 项目主表 |
| project_info | 项目详情（分辨率、时间、负责人） |
| project_status / project_status_link | 项目状态 |
| project_person_link / project_person_sort | 项目人员关联 |
| project_process_link / project_process_reviewer_link | 项目流程关联 |
| project_file_tree | 项目文件树 |
| project_info_dotwell / project_type_dotwell | Dotwell 扩展 |
| schedule_project_process_link | 排期-项目-流程 |
| schedule_project_review_link | 排期-审片 |
| schedule_project_user_link | 排期-用户 |
| schedule_project_user_info | 排期用户信息 |
| schedule_review_type | 审片类型 |

### 任务与流程 (Task & Process)
| 表名 | 说明 |
|------|------|
| task | 任务主表 |
| process | 流程定义 |
| task_process_link | 任务-流程关联 |
| task_assignee_link / task_assigner_link / task_reviewer_link | 任务人员 |
| task_status / task_status_link / task_status_info | 任务状态 |
| task_kanban_sort | 看板排序 |
| task_comment_link | 任务评论 |
| process_default_task | 流程默认任务 |
| process_department_link | 流程部门 |
| process_comment_link | 流程评论 |

### 镜头与资产 (Shot & Asset)
| 表名 | 说明 |
|------|------|
| shot | 镜头主表 |
| shot_episode / shot_sequence | 集/序列 |
| shot_sequence_link / sequence_episode_link | 层级关联 |
| shot_info | 镜头参数（帧范围等） |
| shot_asset_link | 镜头-资产关联 |
| shot_priority_levels / shot_priority_type | 优先级 |
| shot_published_items | 已发布项（39 列，含 Deadline 等） |
| asset / asset_type / asset_data | 资产及类型 |
| entity | 实体（通用类型） |

### 版本与审片 (Version & Review)
| 表名 | 说明 |
|------|------|
| version | 版本主表 |
| version_file_link / version_file_info | 版本文件 |
| version_comment_link / version_user_like_link | 版本评论/点赞 |
| version_publish_review_link | 发布-审片关联 |
| reviewed_info / reviewed_version | 审片信息 |
| reviewed_version_detail / reviewed_version_file_link | 审片详情 |

### 人员与组织 (Person & Org)
| 表名 | 说明 |
|------|------|
| person | 人员主表 |
| person_department_link | 人员-部门 |
| person_role / person_role_link | 角色权限 |
| department / department_team_group / department_team_link | 部门与组 |
| role_permissions | 角色权限明细 |

### 外包 (Outsource)
| 表名 | 说明 |
|------|------|
| outsource_upload_version | 外包上传版本 |
| outsource_download_version | 外包下载版本 |
| outsource_log | 外包日志 |

### 评论与消息 (Comment & Message)
| 表名 | 说明 |
|------|------|
| comment / comment_file | 评论及附件 |
| entity_comment_link / process_comment_link / task_comment_link / version_comment_link | 各实体评论关联 |
| message / message_user_link | 消息及已读 |
| customer_feedback / customer_feedback_file / customer_feedback_overall | 客户反馈 |

### 应用与 DCC (App & DCC)
| 表名 | 说明 |
|------|------|
| app / app_launcher_version | 应用启动器 |
| dcc / dcc_config / dcc_config_link | DCC 软件配置 |

### 素材库 (Library)
| 表名 | 说明 |
|------|------|
| lib_asset / lib_asset_info / lib_asset_type | 素材资产 |
| lib_folder_common / lib_folder_user | 公共/用户文件夹 |
| lib_tags / lib_asset_tags_link | 标签 |
| lib_asset_type_link / lib_asset_common_folder_link / lib_asset_user_folder_link | 关联表 |

### 其他
| 表名 | 说明 |
|------|------|
| token | 登录 Token |
| log / history | 日志与历史 |
| file_data | 文件数据 |
| news / news_version_link | 新闻 |
| custom_publish_type | 自定义发布类型 |
| job_video_convert | 视频转码任务 |
| system_value | 系统配置 |
| dcp_poster | 海报 |

---

## 核心表字段速查

### project
- id (uuid), code, name, created_at, updated_at, active

### task
- id, name, description, process, task_type, creator, project_id, entity_id
- duration, estimation, priority, start_date, end_date, due_date, active

### person
- id, username, name, alias, password, active, outsourcing, created_at, updated_at

### shot
- id, name, shot_type, creator, project_id, entity_id

### version
- id, task_id, index, name, comment, creator, version_type, created_at, updated_at, active, data

### process
- id, name, fullname, alias, color, type, sort, active

---

## 与 Forge-Flow 的映射关系（参考）

| ktrk_kidoo | Forge-Flow |
|------------|------------|
| project | projects |
| person | users |
| task | work_units |
| process | work_kind_categories / pipeline_steps |
| department | department_categories |
| task_status | basic_categories (TASK_STATUS) |

*注：ID 类型不同（ktrk 用 uuid，Forge-Flow 用 string），联动时需做 ID 映射。*

---

## 数据库问题（ktrk_kidoo）

### 设计层面
- **Link 表泛滥**：大量 `*_link` 关联表（project_person_link、task_assignee_link、task_process_link 等），查一个任务的执行人/流程需多次 JOIN
- **任务与时间耦合**：`task` 直接带 `start_date`、`end_date`、`due_date`，多段排期难以表达，变更成本高
- **外键约束弱**：多数关联无 FK，靠 link 表软关联，一致性难保证
- **JSONB 滥用**：`lib_asset.data`、`shot_published_items.deadline_job` 等无结构索引，查询易全表扫

### 性能问题
- **项目/任务加载慢**：约 3 秒延迟，多层 link 表 + 缺少索引
- **资产刷新极慢**：约 10 秒，lib_asset 与多张 link 表 JOIN + JSONB 解析
- **无 C4D 支持**：需自行扩展，架构上不友好
- **无缓存设计**：每次都打 DB，被迫用 Redis 循环刷新补窟窿

### 与 Forge-Flow 对比
Forge-Flow 采用任务/时间解耦（work_units ↔ work_time_links ↔ time_spans）、主表集中、work_kind + detail 扩展，更适合复杂 pipeline 和后续演进。

---

## Pipeline 问题（遗留系统）

### 代码层面
- **PyMEL 全面依赖**：大量 `pm` 调用，Maya 2026 下 PyMEL 支持差，升级困难
- **py2/py3 混用**：使用 `six` 库，技术栈陈旧
- **无注释**：千行级文件零注释，可读性极差
- **耦合严重**：改一处牵动多处，窗口逻辑复制粘贴，非 OOP
- **逻辑杂乱**：嵌套 for/if 多，疑似从旧项目搬来的屎山

### 架构层面
- **服务器下发 Python 源码并直接注入执行**：cmds 执行库通过接口返回 py 源码，在客户端 `exec` 注入，污染命名空间，无法版本控制，难以调试
- **库与逻辑到处散落**：依赖关系混乱，维护成本高

### 交付物缺失
- **C# 后端**：仅编译后产物，无源代码，无法修改
- **前端**：无源码
- **结果**：整套系统为黑盒，只能沿用不能改造，接手方被迫从零自研（Forge-Flow）

---

_本文档由只读脚本自动生成，未对数据库进行任何修改。问题记录于 2026-01-31。_
