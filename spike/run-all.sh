#!/bin/bash
# 全部窗口检查分七路一起跑，约 4 分钟；要抢引擎的播放检查最后单独跑。用法：bash spike/run-all.sh [打包版 exe]
cd "$(dirname "$0")/.." && mkdir -p spike/.work/log
lane(){ s=$1; shift; for n in "$@"; do KRC_SLOT=$s timeout 170 node spike/$n.ts ${EXE:+"$EXE"} > spike/.work/log/$n.txt 2>&1; echo "$n 退出 $? 通过 $(grep -c '^通过' spike/.work/log/$n.txt)"; grep -E "^不通过|失败|pageerror" spike/.work/log/$n.txt | head -8 | cut -c1-400; done; }
EXE=$1
lane 1 try-app8 try-app1 try-app4 try-app13 &
lane 2 try-app6 try-app5 try-app2 try-app11 try-app10 &
lane 3 try-app9 try-app12 try-app14 &
lane 4 try-app17 try-app15 try-app16 &
lane 5 try-full &
lane 6 try-app18 try-app19 try-app21 &
lane 7 try-app20 &
wait
lane 3 try-app7 try-app3
lane src try-source
echo 完成
