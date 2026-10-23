-- Ko‘p markazli platformaga o‘tish: mavjud ma'lumotlar "default" markazga biriktiriladi.
-- `prisma db push` dan KEYIN bir marta ishga tushiriladi; qayta ishga tushirish xavfsiz.
--   docker exec -i edu_crm_postgres psql -U postgres -d edu_crm < scripts/migrate-multitenant.sql

BEGIN;

INSERT INTO "Center" ("id", "name", "code", "phone", "status", "plan", "maxStudents", "monthlyPrice", "createdAt", "updatedAt")
SELECT 'default',
       COALESCE((SELECT "centerName" FROM "CenterSettings" WHERE "id" = 'default'), 'Alif Academy'),
       'ALIF',
       COALESCE((SELECT "phone" FROM "CenterSettings" WHERE "id" = 'default'), ''),
       'ACTIVE', 'PREMIUM', 100000, 0, NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "Center" WHERE "id" = 'default');

UPDATE "User"             SET "centerId" = 'default' WHERE "centerId" IS NULL AND "role" <> 'CREATOR';
UPDATE "Subject"          SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "Course"           SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "Lead"             SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "SmsLog"           SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "Announcement"     SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "LivePresentation" SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "FlashcardDeck"    SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "PromoCode"        SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "VideoRoom"        SET "centerId" = 'default' WHERE "centerId" IS NULL;
UPDATE "CenterSettings"   SET "centerId" = 'default' WHERE "id" = 'default' AND "centerId" IS NULL;

COMMIT;
