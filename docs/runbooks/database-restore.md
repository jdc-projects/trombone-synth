# Restore the database

## Context

The [database](../specs/architecture/database.md) holds the listening test's vote totals, which
cannot be rebuilt. It is backed up two ways:

- **Nightly**, by the homelab's Velero backup, which fences the replicas while it snapshots the
  volumes, and copies them off the machine. Losing the whole homelab is recovered by the homelab's disaster-recovery
  workflow, which restores every volume, then the deploy, after which the cluster starts on its
  restored volumes.
- **On demand**, by a CloudNativePG volume snapshot. This runbook takes one, recovers it into a
  second cluster beside the live one, and, to restore, copies the totals back. The live cluster
  never stops, and the API never changes.

Use it to undo lost or wrong totals (from a snapshot taken before the damage), before a risky
migration, and as a drill: steps 1 to 3 and the clean-up, without step 4.

Needs `kubectl` for the homelab. Every step can be run again. Resource types are named in full
(`backups.postgresql.cnpg.io`), because the homelab runs other operators with their own `Backup`
and `Cluster` types, and a bare `backup` reaches the wrong one.

## Execution

Name the snapshot, and find the live primary:

```bash
NS=trombone-synth
BACKUP=trombone-synth-db-$(date -u +%Y%m%d%H%M)
BACKUPS=backups.postgresql.cnpg.io
CLUSTERS=clusters.postgresql.cnpg.io
PRIMARY=$(kubectl -n $NS get $CLUSTERS trombone-synth-db -o jsonpath='{.status.currentPrimary}')
```

1. Take a snapshot of the live cluster, or, to go back further, set `BACKUP` to an earlier one from
   `kubectl -n $NS get $BACKUPS` and skip to step 2.

   ```bash
   kubectl -n $NS apply -f - <<EOF
   apiVersion: postgresql.cnpg.io/v1
   kind: Backup
   metadata:
     name: $BACKUP
   spec:
     cluster:
       name: trombone-synth-db
     method: volumeSnapshot
   EOF
   kubectl -n $NS wait $BACKUPS/$BACKUP --for=jsonpath='{.status.phase}'=completed --timeout=10m
   ```

2. Recover it into a cluster of one instance, `trombone-synth-db-restore`, on the image the live
   cluster runs:

   ```bash
   IMAGE=$(kubectl -n $NS get $CLUSTERS trombone-synth-db -o jsonpath='{.spec.imageName}')
   kubectl -n $NS apply -f - <<EOF
   apiVersion: postgresql.cnpg.io/v1
   kind: Cluster
   metadata:
     name: trombone-synth-db-restore
     labels:
       velero.io/exclude-from-backup: 'true'
   spec:
     imageName: $IMAGE
     instances: 1
     storage:
       storageClass: openebs-zfs-localpv-random-no-backup
       size: 1Gi
     bootstrap:
       recovery:
         backup:
           name: $BACKUP
   EOF
   kubectl -n $NS wait $CLUSTERS/trombone-synth-db-restore \
     --for=jsonpath='{.status.phase}'='Cluster in healthy state' --timeout=10m
   ```

3. Compare the recovered totals with the live ones:

   ```bash
   COUNT="SELECT count(*), coalesce(sum(votes), 0) FROM vote_totals"
   kubectl -n $NS exec trombone-synth-db-restore-1 -c postgres -- psql -d trombone_synth -Atc "$COUNT"
   kubectl -n $NS exec $PRIMARY -c postgres -- psql -d trombone_synth -Atc "$COUNT"
   ```

   In a drill, from a snapshot just taken, both lines match unless votes arrived in between.

4. To restore, replace the live totals with the recovered ones, in one transaction. Votes cast
   since the snapshot are lost.

   ```bash
   kubectl -n $NS exec trombone-synth-db-restore-1 -c postgres -- \
     pg_dump --data-only --table=vote_totals -d trombone_synth > votes.sql
   { echo 'BEGIN;'; echo 'TRUNCATE vote_totals;'; cat votes.sql; echo 'COMMIT;'; } |
     kubectl -n $NS exec -i $PRIMARY -c postgres -- psql -v ON_ERROR_STOP=1 -d trombone_synth
   rm votes.sql
   ```

Clean up: delete the recovered cluster, which takes its volume with it. Keep the snapshot if it
may be wanted again; otherwise delete it and its volume snapshots too.

```bash
kubectl -n $NS delete $CLUSTERS trombone-synth-db-restore
kubectl -n $NS delete $BACKUPS $BACKUP
kubectl -n $NS delete volumesnapshot -l cnpg.io/backupName=$BACKUP
```

## Validation

- Step 3's query on the live primary shows the recovered count and sum.
- `GET /api/v1/health` reports `"database": "up"`.
- `kubectl -n $NS get $CLUSTERS` lists only `trombone-synth-db`, healthy.
