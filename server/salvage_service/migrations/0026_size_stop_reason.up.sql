-- 0026_size_stop_reason.up.sql
-- salvage_projects 加 size_stop_reason：最近一次未完整测量的截断原因。
--   NULL              = 完整测量（size_complete=true 时恒为 NULL）
--   budget_exceeded   = 构成扫描超单项目遍历预算
--   max_rpc           = 构成扫描超 listdir 调用上限
--   depth_truncated   = 浅扫/深扫超最大深度，更深层未计入
--   ctx_cancel        = 扫描被取消/暂停打断
--   per_project_budget = 快速扫描(indexer)超单项目测量预算
-- 前端据此提示该调大哪个预算（settings.scan_budgets）。

ALTER TABLE salvage_projects
    ADD COLUMN IF NOT EXISTS size_stop_reason TEXT;
