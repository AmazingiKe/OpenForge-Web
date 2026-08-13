-- 0003: 给 active_roots / archive_targets 增加 include_children 标记
-- 用途: 用户配置某根目录时声明"该根的一级子目录各自视为独立目标"
ALTER TABLE salvage_active_roots    ADD COLUMN include_children BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE salvage_archive_targets ADD COLUMN include_children BOOLEAN NOT NULL DEFAULT FALSE;
