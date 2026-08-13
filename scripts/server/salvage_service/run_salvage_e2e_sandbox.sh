#!/usr/bin/env bash
# =====================================================================
# salvage_service 沙箱 E2E：迁移（archive）+ 清扫（scavenge）端到端验证
#
# 铁律：全程不触碰真实项目数据与生产 DB——
#   - DB 用本地一次性 Docker Postgres（端口 15999）
#   - 文件操作只发生在 D:\salvage_test 沙箱
#   - 服务跑在独立端口 19870，active_root 只指向沙箱
#
# 用法（Git Bash，仓库根执行）:
#   bash scripts/server/salvage_service/run_salvage_e2e_sandbox.sh
# 清理:
#   taskkill //F //IM salvage_e2e.exe; docker rm -f salvage_e2e_pg; rm -rf /d/salvage_test
# =====================================================================
set -euo pipefail

SANDBOX=/d/salvage_test
SVC_DIR=/d/dev/amazing_ike_code_hub/forge_web/server/salvage_service
PG_IMAGE=docker.m.daocloud.io/library/postgres:16
API=http://localhost:19870/api/v1

echo "==> 1. 一次性 Postgres（已存在则复用）"
if ! docker ps --format '{{.Names}}' | grep -q salvage_e2e_pg; then
  docker rm -f salvage_e2e_pg 2>/dev/null || true
  docker run -d --name salvage_e2e_pg \
    -e POSTGRES_PASSWORD=salvage_e2e_pw -e POSTGRES_DB=salvage_e2e \
    -p 15999:5432 "$PG_IMAGE"
  sleep 6
fi
docker exec salvage_e2e_pg pg_isready -U postgres

echo "==> 2. 沙箱目录树（伪项目 + 命中规则的垃圾文件）"
mkdir -p "$SANDBOX"/source_root/TEST_PROJ_A/{shots/sh010/comp,cache/render,logs} \
         "$SANDBOX"/archive_root "$SANDBOX"/locks
head -c 5242880 /dev/urandom > "$SANDBOX"/source_root/TEST_PROJ_A/shots/sh010/comp/render.0001.exr
head -c 1048576 /dev/urandom > "$SANDBOX"/source_root/TEST_PROJ_A/shots/sh010/scene_v001.bak
head -c 2097152 /dev/urandom > "$SANDBOX"/source_root/TEST_PROJ_A/cache/render/crash_01.dmp
echo "project marker" > "$SANDBOX"/source_root/TEST_PROJ_A/project.txt

echo "==> 3. 编译 + 启动 E2E 实例（独立 DB/端口/沙箱根）"
cd "$SVC_DIR"
go build -o bin/salvage_e2e.exe ./cmd/salvage
taskkill //F //IM salvage_e2e.exe 2>/dev/null || true
sleep 1
SALVAGE_DATABASE_URL="postgresql://postgres:salvage_e2e_pw@localhost:15999/salvage_e2e?sslmode=disable" \
SALVAGE_PORT=19870 \
SALVAGE_ACTIVE_ROOTS="D:/salvage_test/source_root" \
SALVAGE_ARCHIVE_TARGET_ROOT="D:/salvage_test/archive_root" \
SALVAGE_METADATA_ROOT="D:/salvage_test/locks" \
SALVAGE_NAS_PATH_MAP="" PROJECT_TRUENAS_WS_URL="" PROJECT_TRUENAS_KEY="" \
SALVAGE_INDEXER_INTERVAL_SEC=60 SALVAGE_JOB_HEARTBEAT_SEC=2 \
./bin/salvage_e2e.exe > "$SANDBOX"/e2e_server.log 2>&1 &
sleep 6
curl -sf "$API/config/liveness" > /dev/null && echo "    服务就绪（migration 已自动跑到 0011）"

echo "==> 4. 等 indexer 索引沙箱项目"
PROJ_ID=$(curl -s "$API/projects/" | python -c "
import json,sys
for p in json.load(sys.stdin).get('items', []):
    if p.get('display_name') == 'TEST_PROJ_A':
        print(p['id']); break")
echo "    TEST_PROJ_A = $PROJ_ID"

echo "==> 5. 迁移全链路：创建 → 进度轮询 → archived"
JOB=$(curl -s -X POST "$API/archive/jobs" -H "Content-Type: application/json" \
  -d "{\"salvage_project_id\":\"$PROJ_ID\",\"source_path\":\"D:/salvage_test/source_root/TEST_PROJ_A\",\"target_root\":\"D:/salvage_test/archive_root\"}" \
  | python -c "import json,sys; print(json.load(sys.stdin)['id'])")
for i in $(seq 1 30); do
  LINE=$(curl -s "$API/archive/jobs/$JOB" | python -c "import json,sys; j=json.load(sys.stdin); print(j['status'], str(j['progress_percent'])+'%', j.get('progress_message') or '')")
  echo "    $LINE"
  case "$LINE" in archived*|failed*) break;; esac
  sleep 1
done

echo "==> 6. 清源（二次确认）→ source_deleted"
curl -s -X POST "$API/archive/jobs/$JOB/delete-source" -H "Content-Type: application/json" \
  -d '{"confirm_name":"TEST_PROJ_A"}'
echo
sleep 4
curl -s "$API/archive/jobs/$JOB" | python -c "import json,sys; print('    终态:', json.load(sys.stdin)['status'])"

echo "==> 7. 清扫全链路要点（项目已清源，换项目自行重复）："
echo "    POST $API/scavenge/scans {salvage_project_id} → 轮询 done"
echo "    GET  scans/{id}/items → batch-approve → POST execute → executing → done + stats.execute"
echo "==> E2E 完成。日志: $SANDBOX/e2e_server.log"
