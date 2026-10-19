#!/bin/bash
set -e

BACKUP_DIR="$(pwd)/backups"
mkdir -p "$BACKUP_DIR"

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="$BACKUP_DIR/edu_crm_backup_${TIMESTAMP}.sql"

echo "⏳ PostgreSQL zaxira nusxasi (backup) olinmoqda..."
docker exec -t edu_crm_postgres pg_dump -U postgres edu_crm > "$BACKUP_FILE"

FILE_SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
echo "✅ Zaxira nusxa muvaffaqiyatli yaratildi: $BACKUP_FILE ($FILE_SIZE)"

# 14 kundan eski nusxalarni avtomatik tozalash (joy tejash)
find "$BACKUP_DIR" -name "edu_crm_backup_*.sql" -type f -mtime +14 -delete || true
echo "ℹ️  Mavjud barcha zaxiralar: $(ls -1 "$BACKUP_DIR"/edu_crm_backup_*.sql 2>/dev/null | wc -l | tr -d ' ') ta fayl."
