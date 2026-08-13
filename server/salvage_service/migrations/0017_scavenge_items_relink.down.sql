-- 0017 down · 恢复 scavenge_items → scavenge_scans 的外键
-- 前提：回滚场景下老表 salvage_scavenge_scans 仍在（0016 未删老表、0018 未跑或已回滚），
--       scan_id 在老表中一一对应，重建外键安全。
ALTER TABLE salvage_scavenge_items
    ADD CONSTRAINT salvage_scavenge_items_scan_id_fkey
    FOREIGN KEY (scan_id) REFERENCES salvage_scavenge_scans(id) ON DELETE CASCADE;
