#!/usr/bin/env bash
# T4 (bonus) - the campus router is a single point of failure for that campus.
# Two Lahore "offices" run the same probe; one knows only router-l, the other lists
# router-l AND router-m in its connection string. router-l is killed for 20 s.
. "$(dirname "$0")/lib.sh"
TAG="T4-router-$(date +%Y%m%d-%H%M%S)"; OUT="$LOGDIR/$TAG.txt"
exec > >(tee "$OUT") 2>&1
echo "== T4 router single point of failure | tag $TAG"
docker rm -f t4-a t4-b >/dev/null 2>&1
docker compose run -d --name t4-a bench python3 -u t4_probe.py --uri "mongodb://router-l:27017" \
  --label single-router --duration 45 --log "/results/logs/$TAG-single.csv" >/dev/null
docker compose run -d --name t4-b bench python3 -u t4_probe.py --uri "mongodb://router-l:27017,router-m:27017" \
  --label two-routers --duration 45 --log "/results/logs/$TAG-two.csv" >/dev/null
sleep 10; echo "[$(now)] >>> docker compose kill router-l"; docker compose kill router-l
sleep 20; echo "[$(now)] >>> docker compose start router-l"; docker compose start router-l >/dev/null
docker wait t4-a t4-b >/dev/null; docker logs t4-a; docker logs t4-b; docker rm t4-a t4-b >/dev/null
echo "== log: $OUT"
