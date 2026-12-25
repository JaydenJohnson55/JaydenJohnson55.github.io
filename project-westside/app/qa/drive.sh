#!/bin/sh
# Full driving audit: 6 shards x (edges, tours), then trips and network (which reads the edge results). JOBS=2 by default.
cd "$(dirname "$0")/.." && N=${SHARDS:-6} && rm -f qa/out/drive-*.json && { for w in tours edges; do i=0; while [ $i -lt $N ]; do echo "$w $i/$N"; i=$((i+1)); done; done; } | xargs -P "${JOBS:-2}" -L 1 sh -c 'npx tsx qa/drive.ts --what $0 --shard $1 | cut -c1-240' && npx tsx qa/drive.ts --what trips | tail -n +2 && npx tsx qa/drive.ts --what network | cut -c1-400 && python3 qa/drive_summary.py "${1:-0}"
