import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { authorize } from "@/lib/api-auth";
import { notifyUsers } from "@/lib/notify";
import { isPushConfigured } from "@/lib/push";
import { isSmsConfigured, sendSms } from "@/lib/sms";

/** E'lonlar tarixi, SMS jurnali va kanallar holati. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;

  const [announcements, smsLogs, devices, groups] = await Promise.all([
    prisma.announcement.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { createdBy: { select: { firstName: true, lastName: true } } },
    }),
    prisma.smsLog.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.deviceToken.count(),
    prisma.group.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true, _count: { select: { students: { where: { isActive: true } } } } },
      orderBy: { name: "asc" },
    }),
  ]);

  const groupNames = new Map(groups.map((g) => [g.id, g.name]));
  return NextResponse.json({
    channels: { push: isPushConfigured(), sms: isSmsConfigured(), registeredDevices: devices },
    groups: groups.map((g) => ({ id: g.id, name: g.name, students: g._count.students })),
    announcements: announcements.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      audience: a.groupId ? groupNames.get(a.groupId) ?? "Guruh" : "Barcha o'quvchilar",
      channels: a.channels,
      recipients: a.recipients,
      pushSent: a.pushSent,
      smsSent: a.smsSent,
      author: `${a.createdBy.firstName} ${a.createdBy.lastName}`,
      createdAt: a.createdAt.toISOString(),
    })),
    smsLogs: smsLogs.map((l) => ({
      id: l.id,
      phone: l.phone,
      message: l.message,
      purpose: l.purpose,
      status: l.status,
      error: l.error,
      createdAt: l.createdAt.toISOString(),
    })),
  });
}

/** E'lon yuborish: ilova (bildirishnoma + push) va/yoki SMS. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
  const text = typeof body.body === "string" ? body.body.trim().slice(0, 1000) : "";
  const groupId = typeof body.groupId === "string" && body.groupId ? body.groupId : null;
  const useApp = body.app !== false;
  const useSms = body.sms === true;

  if (!title || !text) {
    return NextResponse.json({ error: "Sarlavha va matn kiritilishi shart" }, { status: 400 });
  }
  if (!useApp && !useSms) {
    return NextResponse.json({ error: "Kamida bitta kanalni tanlang" }, { status: 400 });
  }

  const students = await prisma.student.findMany({
    where: {
      user: { isActive: true },
      ...(groupId ? { groupStudents: { some: { groupId, isActive: true } } } : {}),
    },
    select: { userId: true, user: { select: { phone: true } } },
  });
  if (students.length === 0) {
    return NextResponse.json({ error: "Qabul qiluvchi o'quvchilar topilmadi" }, { status: 400 });
  }

  let pushSent = 0;
  if (useApp) {
    pushSent = await notifyUsers(
      students.map((s) => s.userId),
      { type: "ADMIN_MESSAGE", title, body: text, data: { screen: "notifications" } }
    );
  }

  let smsSent = 0;
  if (useSms) {
    for (const s of students) {
      const r = await sendSms(s.user.phone, `${title}\n${text}`, {
        purpose: "announcement",
        sentById: session.userId,
      });
      if (r.status === "SENT") smsSent++;
    }
  }

  const created = await prisma.announcement.create({
    data: {
      title,
      body: text,
      groupId,
      channels: [useApp && "app", useSms && "sms"].filter(Boolean) as string[],
      recipients: students.length,
      pushSent,
      smsSent,
      createdById: session.userId,
    },
  });

  await audit(session.userId, "ANNOUNCEMENT_SEND", "Announcement", created.id, {
    newValue: { title, recipients: students.length, pushSent, smsSent },
  });

  return NextResponse.json({
    success: true,
    id: created.id,
    recipients: students.length,
    pushSent,
    smsSent,
    smsConfigured: isSmsConfigured(),
    pushConfigured: isPushConfigured(),
  });
}
