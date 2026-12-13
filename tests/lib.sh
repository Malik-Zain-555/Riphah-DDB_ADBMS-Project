# Shared helpers for the test scripts. Source it:  . "$(dirname "$0")/lib.sh"
set -u
# Windows (Git Bash / MSYS2): stop bash from rewriting container paths such as /results/logs
# into C:/Program Files/Git/results/logs before they reach docker.
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL="*"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# host path in a form docker understands (C:/Users/... on Windows, unchanged on Linux/macOS)
if command -v cygpath >/dev/null 2>&1; then HOSTROOT="$(cygpath -m "$ROOT")"; else HOSTROOT="$ROOT"; fi
cd "$ROOT/cluster"
LOGDIR="$ROOT/results/logs"; mkdir -p "$LOGDIR"
NET=riphah-net

members_of() {          # members_of M -> "m1 m2 m3"
  case "$1" in
    M) echo "m1 m2 m3";; L) echo "l1 l2 l3";; F) echo "f1 f2 f3";;
    REF) echo "ref-m ref-l ref-f";; CFG) echo "cfg-m cfg-l cfg-f";;
    *) echo "unknown shard $1" >&2; exit 1;;
  esac
}

primary_of() {          # primary_of L -> l1   (asks every member, works if one is down)
  for c in $(members_of "$1"); do
    p=$(docker exec "$c" mongosh --quiet --eval 'db.hello().primary' 2>/dev/null | tr -d '\r')
    if [ -n "$p" ] && [ "$p" != "undefined" ] && [ "$p" != "null" ]; then echo "${p%%:*}"; return; fi
  done
  echo "NONE"
}

rs_states() {           # one line per member: name state
  for c in $(members_of "$1"); do
    docker exec "$c" mongosh --quiet --eval \
      'rs.status().members.forEach(m => print(m.name.padEnd(12), m.stateStr.padEnd(10), "health=" + m.health))' 2>/dev/null && return
  done
}

now() { date +%H:%M:%S; }
