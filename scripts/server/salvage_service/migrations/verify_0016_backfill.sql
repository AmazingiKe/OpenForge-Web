-- =====================================================================
-- 校验 0016 回填：三 lane 行数全等 + scavenge_items 零悬挂 + payload 抽样
-- 用法：迁移 0015-0017 跑完后，对目标库只读执行本脚本，逐项确认。
-- 任一项不通过 → 禁止进入阶段 4（DROP 老表）。
-- =====================================================================

-- 1) 行数全等：每 lane 的 jobs 行数必须 == 对应老表行数
SELECT 'scan'     AS lane,
       (SELECT count(*) FROM salvage_scan_jobs)                      AS legacy_rows,
       (SELECT count(*) FROM salvage_jobs WHERE lane = 'scan')       AS jobs_rows,
       (SELECT count(*) FROM salvage_scan_jobs)
         = (SELECT count(*) FROM salvage_jobs WHERE lane = 'scan')   AS ok
UNION ALL
SELECT 'archive',
       (SELECT count(*) FROM salvage_archive_jobs),
       (SELECT count(*) FROM salvage_jobs WHERE lane = 'archive'),
       (SELECT count(*) FROM salvage_archive_jobs)
         = (SELECT count(*) FROM salvage_jobs WHERE lane = 'archive')
UNION ALL
SELECT 'scavenge',
       (SELECT count(*) FROM salvage_scavenge_scans),
       (SELECT count(*) FROM salvage_jobs WHERE lane = 'scavenge'),
       (SELECT count(*) FROM salvage_scavenge_scans)
         = (SELECT count(*) FROM salvage_jobs WHERE lane = 'scavenge');

-- 2) scavenge_items 零悬挂：每个 scan_id 必须在 salvage_jobs 中存在（应为 0 行）
SELECT count(*) AS dangling_items
FROM salvage_scavenge_items i
LEFT JOIN salvage_jobs j ON j.id = i.scan_id
WHERE j.id IS NULL;

-- 3) inflight 单例自检：scan / composition 的 inflight 行数不得超过单例粒度
SELECT 'scan_inflight' AS check_name,
       count(*) AS rows,
       count(*) <= 1 AS ok
FROM salvage_jobs
WHERE lane = 'scan' AND state IN ('queued','running','paused') AND deleted_at IS NULL;

-- 4) payload 抽样：archive 关键凭证未丢（manifest_path/legacy_status 应非空，已归档行）
SELECT id,
       payload #>> '{archive,legacy_status}'  AS legacy_status,
       payload #>> '{archive,manifest_path}'  AS manifest_path
FROM salvage_jobs
WHERE lane = 'archive'
ORDER BY started_at DESC
LIMIT 10;
