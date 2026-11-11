#!/bin/bash
# Re-records the given tutorials in two parallel lanes and makes a contact sheet after each.
#   bash record-all.sh id1 id2 ...
cd "$(dirname "$0")"
lane() { for id in "$@"; do timeout 1500 node record.mjs "$id" 2>&1 | grep -E "video,|Error|error" ; timeout 300 node check.mjs "$id" 2>&1 | tail -1; done; }
ids=("$@"); a=(); b=()
for i in "${!ids[@]}"; do if (( i % 2 == 0 )); then a+=("${ids[$i]}"); else b+=("${ids[$i]}"); fi; done
lane "${a[@]}" & lane "${b[@]}" & wait
echo ALL DONE
