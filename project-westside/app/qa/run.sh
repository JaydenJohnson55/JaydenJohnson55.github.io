#!/bin/sh
# Full robot sweep: 8 shards x 2 modes, 3 at a time.
cd "$(dirname "$0")/.." && for m in bike walk; do for i in 0 1 2 3 4 5 6 7; do echo "$m $i/8"; done; done | xargs -P "${JOBS:-3}" -L 1 sh -c 'npx tsx qa/robot.ts --mode $0 --shard $1'
