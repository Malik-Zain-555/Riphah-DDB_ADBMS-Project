#!/usr/bin/env bash
# Usage: tests/find_primary.sh [M|L|F|REF|CFG]   (no argument = all)
. "$(dirname "$0")/lib.sh"
for s in ${1:-M L F REF CFG}; do
  printf "%-4s primary = %s\n" "$s" "$(primary_of "$s")"
done
