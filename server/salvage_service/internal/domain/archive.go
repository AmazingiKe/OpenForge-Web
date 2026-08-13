// Package domain — Archive lane 常量。
//
// 职责: 归档 lane 的量化单位常量。状态机已彻底统一到 salvage_jobs
//       的 JobBaseState × JobPhase 正交轴（ADR-0016），旧 11 态 JobState /
//       Job facade 结构已随 ArchiveJobsRepo 一并移除。
// 场景: orchestrator / api 构造统一任务行时引用。
package domain

// ArchiveJobUnitLabel archive lane 以"字节数"作为量化单位（对齐 salvage_jobs.unit_label）
const ArchiveJobUnitLabel = "bytes"
