-- 0014_weaken_job_project_link.down.sql
-- 恢复外键 RESTRICT（仅 down 用）。
-- 注意：若回滚时已存在悬空 salvage_project_id（项目已硬删但 job/scan 仍在），
--       ADD CONSTRAINT 会失败，需先清理悬空引用——这是回滚固有约束，正常流程不触发。

ALTER TABLE salvage_archive_jobs
    ADD CONSTRAINT salvage_archive_jobs_salvage_project_id_fkey
    FOREIGN KEY (salvage_project_id) REFERENCES salvage_projects(id) ON DELETE RESTRICT;

ALTER TABLE salvage_scavenge_scans
    ADD CONSTRAINT salvage_scavenge_scans_salvage_project_id_fkey
    FOREIGN KEY (salvage_project_id) REFERENCES salvage_projects(id) ON DELETE RESTRICT;
