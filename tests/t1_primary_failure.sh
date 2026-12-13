#!/usr/bin/env bash
# T1 - primary failure under load.
# Usage: tests/t1_primary_failure.sh [M|L|F]     (the shard whose primary is killed; default L)
# 4 writer threads insert registrations (w:"majority", j:true) through that campus's router
# for 60 s. At 15 s the shard's current primary is killed with "docker compose kill".
. "$(dirname "$0")/lib.sh"
SHARD=${1:-L}; ROUTER=router-$(echo "$SHARD" | tr 'A-Z' 'a-z')
TAG="T1-$SHARD-$(date +%Y%m%d-%H%M%S)"
OUT="$LOGDIR/$TAG.txt"
exec > >(tee "$OUT") 2>&1

echo "== T1 primary failure | shard $SHARD | tag $TAG"
echo "[$(now)] replica set before:"; rs_states "$SHARD"
P=$(primary_of "$SHARD"); echo "[$(now)] current primary of shard $SHARD: $P"

docker rm -f t1-writer >/dev/null 2>&1
docker compose run -d --name t1-writer bench python3 -u writer.py \
  --uri "mongodb://$ROUTER:27017" --campus "$SHARD" --tag "$TAG" --w majority \
  --duration 60 --threads 4 --log "/results/logs/$TAG-writes.csv" >/dev/null
echo "[$(now)] writer started (60 s, through $ROUTER)"
sleep 15
echo "[$(now)] >>> docker compose kill $P"
docker compose kill "$P"
for i in $(seq 1 20); do
  sleep 1; NP=$(primary_of "$SHARD")
  if [ "$NP" != "NONE" ] && [ "$NP" != "$P" ]; then echo "[$(now)] new primary elected: $NP"; break; fi
done
docker wait t1-writer >/dev/null; docker logs t1-writer; docker rm t1-writer >/dev/null
echo "[$(now)] replica set with $P down:"; rs_states "$SHARD"

echo "[$(now)] verifying acknowledged vs stored (killed node still down):"
docker compose run --rm -T bench python3 verify.py --log "/results/logs/$TAG-writes.csv" \
  --tag "$TAG" --label "T1 shard $SHARD" --json "/results/logs/$TAG-summary.json"

echo "[$(now)] restarting $P and waiting for it to rejoin ..."
docker compose start "$P" >/dev/null; sleep 25
rs_states "$SHARD"
echo "[$(now)] document count for this test on every member (proves the restarted node caught up):"
for c in $(members_of "$SHARD"); do
  n=$(docker exec "$c" mongosh --quiet --eval "db.getMongo().setReadPref('secondaryPreferred'); db.getSiblingDB('riphah').enrollments.countDocuments({semester:'$TAG'})" | tr -d '\r')
  echo "  $c  $n"
done
echo "== log: $OUT"
