-- 0016 down · no-op（遵循"PSQL 零删除"铁律）
-- 回填行不回删：salvage_jobs 表本身由 0015 down 整体 DROP；
-- 若仅回滚 0016 而保留表，回填数据留存无害，回滚靠不读新表即可。
SELECT 1;
