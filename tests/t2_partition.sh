#!/usr/bin/env bash
# T2 - network partition, once with w:1 and once with w:"majority".
# Usage: tests/t2_partition.sh 1|majority [M|L|F]
#
# The shard's PRIMARY is isolated with "docker network disconnect" for 35 s.
# Two writers run the critical operation (registration) at the same time:
#   local  - an app server that shares the primary's network namespace, so it stays on
#            the primary's (minority) side of the partition and keeps talking to it
#   router - writes through the campus router, i.e. the majority side
# After the network is reconnected we count which acknowledged writes survived.
. "$(dirname "$0")/lib.sh"
W=${1:?usage: t2_partition.sh 1|majority [shard]}; SHARD=${2:-L}
ROUTER=router-$(echo "$SHARD" | tr 'A-Z' 'a-z')
TAG="T2-w$W-$SHARD-$(date +%Y%m%d-%H%M%S)"
OUT="$LOGDIR/$TAG.txt"
exec > >(tee "$OUT") 2>&1

echo "== T2 network partition | write concern w:$W | shard $SHARD | tag $TAG"
P=$(primary_of "$SHARD"); echo "[$(now)] primary to isolate: $P"; rs_states "$SHARD"
docker rm -f t2-local t2-router >/dev/null 2>&1

docker run -d --name t2-local --network "container:$P" -v "$HOSTROOT/results:/results" riphah-bench \
  python3 -u writer.py --uri "mongodb://localhost:27017/?directConnection=true" --campus "$SHARD" \
  --tag "$TAG-local" --w "$W" --duration 75 --threads 2 --log "/results/logs/$TAG-local.csv" >/dev/null
docker compose run -d --name t2-router bench python3 -u writer.py --uri "mongodb://$ROUTER:27017" \
  --campus "$SHARD" --tag "$TAG-router" --w "$W" --duration 75 --threads 2 \
  --log "/results/logs/$TAG-router.csv" >/dev/null
echo "[$(now)] writers started (75 s)"
sleep 10
echo "[$(now)] >>> docker network disconnect $NET $P"
docker network disconnect "$NET" "$P"; T_CUT=$(date +%s.%N)
sleep 12; echo "[$(now)] during partition, $P says:"
docker exec "$P" mongosh --quiet --eval 'const h=db.hello(); print("isWritablePrimary =", h.isWritablePrimary)'
echo "[$(now)] majority side:"; for c in $(members_of "$SHARD"); do [ "$c" != "$P" ] && \
  docker exec "$c" mongosh --quiet --eval 'print(db.hello().me, "isWritablePrimary =", db.hello().isWritablePrimary)'; done
sleep 23
docker network connect "$NET" "$P"; T_JOIN=$(date +%s.%N)
echo "[$(now)] >>> docker network connect $NET $P   (isolated for $(awk "BEGIN{printf \"%.1f\", $T_JOIN-$T_CUT}") s)"
docker wait t2-local t2-router >/dev/null
docker logs t2-local; docker logs t2-router; docker rm t2-local t2-router >/dev/null
echo "[$(now)] waiting 20 s for rollback / catch-up ..."; sleep 20
rs_states "$SHARD"
echo "--- local writer (minority side, talks to the isolated primary)"
docker compose run --rm -T bench python3 verify.py --log "/results/logs/$TAG-local.csv" \
  --tag "$TAG-local" --label "T2 w:$W local" --window "$T_CUT,$T_JOIN" --json "/results/logs/$TAG-local-summary.json"
echo "--- router writer (majority side)"
docker compose run --rm -T bench python3 verify.py --log "/results/logs/$TAG-router.csv" \
  --tag "$TAG-router" --label "T2 w:$W router" --window "$T_CUT,$T_JOIN" --json "/results/logs/$TAG-router-summary.json"
echo "[$(now)] rollback files on $P (MongoDB keeps rolled-back documents here):"
docker exec "$P" sh -c 'if [ -d /data/db/rollback ]; then ls -R /data/db/rollback | head -20; else echo "  none"; fi'
echo "== log: $OUT"
