#!/bin/bash
set -e

BACKUP_FILE="$1"

if [ -z "$BACKUP_FILE" ]; then
  LATEST_BACKUP=$(ls -t backups/edu_crm_backup_*.sql 2>/dev/null | head -n 1)
  if [ -n "$LATEST_BACKUP" ]; then
    BACKUP_FILE="$LATEST_BACKUP"
    echo "ℹ️  Fayl ko'rsatilmadi. Eng oxirgi zaxira olinmoqda: $BACKUP_FILE"
  else
    echo "❌ Xatolik: backups/ papkasida hech qanday zaxira topilmadi."
    echo "Foydalanish: ./scripts/db-restore.sh backups/fayl_nomi.sql"
    exit 1
  fi
fi

if [ ! -f "$BACKUP_FILE" ]; then
  echo "❌ Xatolik: '$BACKUP_FILE' fayli mavjud emas."
  exit 1
fi

echo "⚠️  DIQQAT: PostgreSQL ma'lumotlar bazasi qayta tiklanmoqda..."
cat "$BACKUP_FILE" | docker exec -i edu_crm_postgres psql -U postgres -d edu_crm
echo "✅ Ma'lumotlar bazasi muvaffaqiyatli tiklandi!"
