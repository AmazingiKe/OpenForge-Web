-- 0025_scan_budgets_setting.up.sql
-- 扫描预算收进 salvage_settings KV（不另建表）：
--   composition_walk_budget_sec    构成扫描单项目遍历总预算（秒）
--   composition_max_rpc            构成扫描 listdir 调用硬上限（runaway 兜底）
--   indexer_per_project_budget_sec 快速扫描单项目体积测量预算（秒）
--
-- 重复迁移不覆盖用户改动（ON CONFLICT DO NOTHING）。

INSERT INTO salvage_settings (key, value, description) VALUES
    ('scan_budgets',
     '{"composition_walk_budget_sec": 600, "composition_max_rpc": 200000, "indexer_per_project_budget_sec": 120}'::jsonb,
     '扫描预算：构成扫描单项目预算(秒) / listdir 调用上限 / 快速扫描单项目预算(秒)；超预算即标记 partial，不覆盖精确值')
ON CONFLICT (key) DO NOTHING;
