First w:1 partition run. Its raw writer logs are valid, but the summary was produced by an
earlier verify.py that ignored an outage lasting until the writer stopped (it reported a
0.97 s "longest pause"). We fixed verify.py, added the partition-window split, and re-ran
T2 with both settings. The reports use the re-run (T2-w1-L-20261213-200357, T2-wmajority-L-20261213-200559).
