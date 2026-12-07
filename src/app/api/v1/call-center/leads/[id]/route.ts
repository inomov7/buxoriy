import { createJoinRequest, JoinRequestError, needsTeacherApproval } from "@/lib/join-requests";
import { NextRequest, NextResponse } from "next/server";
import { LeadQuality, LeadStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { generatePassword, passwordProblem } from "@/lib/passwords";
import { getSession } from "@/lib/auth";
import { sendSms, smsStatusLabel } from "@/lib/sms";
import { studentCapacityError } from "@/lib/creator";
import { MOBILE_APP_CONNECTED } from "@/lib/app-status";
import { attachPaymentsToGroup } from "@/lib/attribution";
import { queueConversion } from "@/lib/meta-conversions";
import { markFirstContact } from "@/lib/lead-routing";

class LeadConversionError extends Error {}

const QUALITY_LABEL: Record<string, string> = { QUALIFIED: "Sifatli", UNQUALIFIED: "Sifatsiz", UNRATED: "Baholanmagan" };
const fullName = (u?: { firstName: string; lastName: string } | null) => (u ? `${u.firstName} ${u.lastName}`.trim() : null);

/** Lid kartochkasi: reklama ma'lumoti, formadagi javoblar, sifat, o‘quvchi bo‘lsa — guruh/ustoz va to‘lovlar. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
    return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
  }
  const { id } = await params;
  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      adInfo: true,
      course: { select: { name: true } },
      operator: { select: { user: { select: { firstName: true, lastName: true } } } },
      student: {
        select: {
          id: true,
          groupStudents: {
            where: { isActive: true },
            select: { joinedAt: true, group: { select: { id: true, name: true, course: { select: { name: true } }, teacher: { select: { user: { select: { firstName: true, lastName: true } } } } } } },
          },
          payments: {
            orderBy: { createdAt: "desc" },
            take: 5,
            select: {
              id: true,
              amount: true,
              status: true,
              paidAt: true,
              createdAt: true,
              course: { select: { name: true } },
              group: { select: { name: true } },
              teacher: { select: { user: { select: { firstName: true, lastName: true } } } },
            },
          },
        },
      },
    },
  });
  if (!lead) return NextResponse.json({ error: "Lead topilmadi" }, { status: 404 });
  const ratedBy = lead.qualityById
    ? await prisma.user.findUnique({ where: { id: lead.qualityById }, select: { firstName: true, lastName: true } })
    : null;
  const ad = lead.adInfo;
  return NextResponse.json({
    id: lead.id,
    name: lead.name,
    phone: lead.phone,
    source: lead.source,
    course: lead.course?.name ?? null,
    operator: fullName(lead.operator?.user),
    quality: lead.quality,
    qualityLabel: QUALITY_LABEL[lead.quality],
    qualityReason: lead.qualityReason,
    qualityAt: lead.qualityAt,
    qualityBy: fullName(ratedBy),
    ad: ad
      ? {
          channel: ad.channel,
          platform: ad.platform,
          pageName: ad.pageName,
          formName: ad.formName,
          campaignName: ad.campaignName,
          adsetName: ad.adsetName,
          adName: ad.adName,
          submittedAt: ad.submittedAt,
          answers: (ad.answers as { key: string; value: string }[] | null) ?? [],
        }
      : null,
    student: lead.student
      ? {
          id: lead.student.id,
          groups: lead.student.groupStudents.map((g) => ({
            id: g.group.id,
            name: g.group.name,
            course: g.group.course.name,
            teacher: fullName(g.group.teacher.user),
            joinedAt: g.joinedAt,
          })),
          payments: lead.student.payments.map((p) => ({
            id: p.id,
            amount: p.amount,
            status: p.status,
            date: p.paidAt ?? p.createdAt,
            course: p.course.name,
            group: p.group?.name ?? null,
            teacher: fullName(p.teacher?.user),
          })),
        }
      : null,
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { stageId, note, nextContactDate, rejectionReason, callbackReason, claim, unclaim, operatorId, quality, qualityReason } = body;

    let { status } = body;
    // Admin qo‘shgan bosqich: lid shu bosqichga o‘tadi, holati — bosqichning asosiy holati.
    // Asosiy ustunga o‘tkazilsa (faqat status) — maxsus bosqichdan chiqadi.
    let nextStageId: string | null | undefined;
    if (stageId !== undefined && stageId !== null && stageId !== "") {
      const stage = await prisma.leadStage.findUnique({ where: { id: String(stageId) }, select: { id: true, afterStatus: true } });
      if (!stage) return NextResponse.json({ error: "Bosqich topilmadi" }, { status: 400 });
      nextStageId = stage.id;
      status = stage.afterStatus;
    } else if (stageId === null || stageId === "" || status) {
      nextStageId = null;
    }

    const current = await prisma.lead.findUnique({ where: { id }, select: { id: true, status: true, operatorId: true } });
    if (!current) return NextResponse.json({ error: "Lead topilmadi" }, { status: 404 });
    // Operator lidni boshqa operatorga to‘g‘ridan-to‘g‘ri biriktira olmaydi va boshqasining lidini navbatga qaytara olmaydi
    // (to‘lovdagi "lidni olib kelgan operator" — KPI va bonus shu biriktiruvdan olinadi). Bu — super admin ishi.
    if (session.role === "CALL_CENTER" && (operatorId !== undefined || (unclaim && current.operatorId))) {
      if (operatorId !== undefined) {
        return NextResponse.json({ error: "Lidni boshqa operatorga faqat super admin biriktiradi" }, { status: 403 });
      }
      const me = await prisma.callCenterOperator.findUnique({ where: { userId: session.userId }, select: { id: true } });
      if (!me || current.operatorId !== me.id) {
        return NextResponse.json({ error: "Bu lid boshqa operatorga biriktirilgan — uni faqat o‘zi yoki super admin navbatga qaytaradi" }, { status: 403 });
      }
    }
    if (status !== undefined && status !== null && !(Object.values(LeadStatus) as string[]).includes(status)) {
      return NextResponse.json({ error: "Noto‘g‘ri holat" }, { status: 400 });
    }
    if (quality !== undefined && !(Object.values(LeadQuality) as string[]).includes(quality)) {
      return NextResponse.json({ error: "Sifat noto‘g‘ri" }, { status: 400 });
    }
    if (nextContactDate && Number.isNaN(new Date(nextContactDate).getTime())) {
      return NextResponse.json({ error: "Qayta aloqa sanasi noto‘g‘ri" }, { status: 400 });
    }
    // Operator faqat shu markazdan bo‘lishi mumkin (prisma markaz bo‘yicha cheklangan)
    if (operatorId && !(await prisma.callCenterOperator.findUnique({ where: { id: String(operatorId) }, select: { id: true } }))) {
      return NextResponse.json({ error: "Operator topilmadi" }, { status: 400 });
    }

    const updateData: any = {};
    if (status) updateData.status = status;
    if (nextStageId !== undefined) updateData.stageId = nextStageId;
    // Holat o‘zgargan vaqt — avtomatik qayta murojaat qoidalari shundan hisoblaydi
    if (status && status !== current.status) updateData.statusChangedAt = new Date();
    if (quality !== undefined) {
      updateData.quality = quality;
      updateData.qualityReason = quality === "UNRATED" ? null : typeof qualityReason === "string" ? qualityReason.trim().slice(0, 200) || null : null;
      updateData.qualityAt = quality === "UNRATED" ? null : new Date();
      updateData.qualityById = quality === "UNRATED" ? null : session.userId;
    }
    if (note !== undefined) updateData.note = note;
    if (rejectionReason !== undefined) updateData.rejectionReason = rejectionReason;
    if (callbackReason !== undefined) updateData.callbackReason = callbackReason;
    if (nextContactDate !== undefined) {
      updateData.nextContactDate = nextContactDate ? new Date(nextContactDate) : null;
    }

    // Handle operator claiming logic
    if (claim) {
      const currentOperator = await prisma.callCenterOperator.findUnique({
        where: { userId: session.userId },
        include: { user: true },
      });

      if (!currentOperator) {
        return NextResponse.json(
          { error: "Operator profili topilmadi" },
          { status: 404 }
        );
      }

      // Check if another operator already claimed it
      const existingLead = await prisma.lead.findUnique({
        where: { id },
        include: { operator: { include: { user: true } } },
      });

      if (existingLead?.operatorId && existingLead.operatorId !== currentOperator.id) {
        const opName = existingLead.operator?.user
          ? `${existingLead.operator.user.firstName} ${existingLead.operator.user.lastName}`
          : "boshqa operator";
        return NextResponse.json(
          { error: `Ushbu leadni allaqachon ${opName} o'ziga biriktirib olgan!` },
          { status: 409 }
        );
      }

      updateData.operatorId = currentOperator.id;
      // If status is NEW or UNREVIEWED, automatically move it to FIRST_CALL
      if (!status && (existingLead?.status === "NEW" || existingLead?.status === "UNREVIEWED")) {
        updateData.status = "FIRST_CALL";
        updateData.statusChangedAt = new Date();
      }
    } else if (unclaim) {
      updateData.operatorId = null;
    } else if (operatorId !== undefined) {
      updateData.operatorId = operatorId || null;
    }

    // Yangi operatorga biriktirildi — javob vaqti va SLA shu paytdan hisoblanadi
    if (updateData.operatorId && updateData.operatorId !== current.operatorId) {
      updateData.assignedAt = new Date();
      updateData.slaWarnedAt = null;
    }

    const lead = await prisma.lead.update({
      where: { id },
      data: updateData,
      include: {
        operator: { include: { user: true } },
      },
    });

    // Operator lid bilan ishladi — javob vaqti to‘xtaydi (o‘zini biriktirish hisoblanmaydi)
    if (status || note !== undefined || nextContactDate || quality !== undefined || rejectionReason !== undefined) await markFirstContact(lead.id);
    if (quality === "QUALIFIED" || quality === "UNQUALIFIED") {
      await queueConversion(lead.id, [quality === "QUALIFIED" ? "QUALIFIED" : "DISQUALIFIED"]).catch(() => 0);
    }
    if (quality !== undefined) {
      await prisma.leadActivity.create({
        data: {
          leadId: lead.id,
          userId: session.userId,
          action: "QUALITY",
          description: `Sifat: ${QUALITY_LABEL[quality]}${updateData.qualityReason ? ` — ${updateData.qualityReason}` : ""}`,
          newValue: quality,
        },
      });
    }

    // If lead status changes away from CALLBACK, mark pending callbacks as completed
    if (status && status !== "CALLBACK") {
      await prisma.callback.updateMany({
        where: {
          leadId: lead.id,
          isCompleted: false,
        },
        data: {
          isCompleted: true,
        },
      });
    }

    // If nextContactDate is scheduled, also register a Callback in DB
    if (nextContactDate) {
      // Lid operatori → belgilagan operatorning o‘zi → markazdagi birinchi operator
      let finalOperatorId: string | null = lead.operatorId;
      if (!finalOperatorId) {
        const me = await prisma.callCenterOperator.findUnique({ where: { userId: session.userId }, select: { id: true } });
        const op = me ?? (await prisma.callCenterOperator.findFirst({ select: { id: true } }));
        finalOperatorId = op ? op.id : null;
      }
      if (finalOperatorId) {
        await prisma.callback.create({
          data: {
            leadId: lead.id,
            operatorId: finalOperatorId,
            scheduledAt: new Date(nextContactDate),
            note: note || "Qayta aloqa belgilandi",
            isCompleted: false,
          },
        });
      }
    }

    return NextResponse.json({ success: true, lead });
  } catch (error: any) {
    console.error("Lead PATCH error:", error);
    return NextResponse.json(
      { error: "Leadni yangilashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

// Standart parollar to'plami
/**
 * POST /api/v1/call-center/leads/[id]
 * Leadni o'quvchiga aylantirish: User + Student yaratish, login/parol berish
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { password, groupId } = body;

    // 1. Lead ma'lumotlarini olish
    const lead = await prisma.lead.findUnique({
      where: { id },
      include: { student: true },
    });

    if (!lead) {
      return NextResponse.json({ error: "Lead topilmadi" }, { status: 404 });
    }

    // Agar allaqachon o'quvchiga aylangan bo'lsa
    if (lead.student) {
      return NextResponse.json(
        { error: "Bu lead allaqachon o'quvchiga aylantirilgan" },
        { status: 400 }
      );
    }

    // 2. Telefon raqamni tozalash
    let cleanPhone = lead.phone.replace(/[^\d+]/g, "");
    if (!cleanPhone.startsWith("+")) {
      if (cleanPhone.startsWith("998")) {
        cleanPhone = "+" + cleanPhone;
      } else {
        cleanPhone = "+998" + cleanPhone;
      }
    }

    // 3. Parolni tanlash (berilgan yoki tasodifiy standart)
    const requested = typeof password === "string" ? password.trim() : "";
    const selectedPassword = requested && !passwordProblem(requested) ? requested : generatePassword();

    // 4. Mavjud foydalanuvchini tekshirish
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { phone: cleanPhone },
          { phone: cleanPhone.replace("+", "") },
          { phone: lead.phone.trim() },
        ],
      },
    });

    const { hashPassword } = await import("@/lib/auth");
    const hashedPassword = await hashPassword(selectedPassword);

    const nameParts = lead.name.trim().split(/\s+/);
    const firstName = nameParts[0] || "O'quvchi";
    const lastName = nameParts.slice(1).join(" ") || "Talaba";

    const capacity = await studentCapacityError();
    if (capacity) return NextResponse.json({ error: capacity }, { status: 403 });

    // Operator / cheklangan xodim guruh tanlasa — ustoz tasdiqlagandan keyin qo‘shiladi
    const viaRequest = !!groupId && (await needsTeacherApproval(session));

    // Atomik tranzaksiya: barcha operatsiyalar birgalikda bajariladi yoki butunlay bekor qilinadi
    const { student } = await prisma.$transaction(async (tx) => {
      let user = await tx.user.findFirst({
        where: {
          OR: [
            { phone: cleanPhone },
            { phone: cleanPhone.replace("+", "") },
            { phone: lead.phone.trim() },
          ],
        },
      });

      if (!user) {
        user = await tx.user.create({
          data: {
            phone: cleanPhone,
            firstName,
            lastName,
            password: hashedPassword,
            role: "STUDENT",
            isActive: true,
          },
        });
      } else {
        // Xodim hisobini (OWNER/TEACHER/...) o'quvchiga aylantirib, parolini almashtirib bo'lmaydi
        if (user.role !== "STUDENT") {
          throw new LeadConversionError("Bu telefon raqam xodim hisobiga tegishli");
        }
        await tx.user.update({
          where: { id: user.id },
          data: { password: hashedPassword, isActive: true },
        });
      }

      let student = await tx.student.findFirst({
        where: { userId: user.id },
      });

      if (!student) {
        student = await tx.student.create({
          data: {
            userId: user.id,
            leadId: lead.id,
          },
        });
      } else if (!student.leadId) {
        student = await tx.student.update({
          where: { id: student.id },
          data: { leadId: lead.id },
        });
      }

      if (groupId && !viaRequest) {
        const existingGroupStudent = await tx.groupStudent.findFirst({
          where: { groupId, studentId: student.id, isActive: true },
        });
        if (!existingGroupStudent) {
          await tx.groupStudent.create({
            data: {
              groupId,
              studentId: student.id,
            },
          });
        }
      }

      await tx.lead.update({
        where: { id: lead.id },
        data: { status: "REGISTERED", statusChangedAt: new Date() },
      });
      // O‘quvchiga aylangan lid — sifatli (agar operator boshqacha baholamagan bo‘lsa)
      await tx.lead.updateMany({
        where: { id: lead.id, quality: "UNRATED" },
        data: { quality: "QUALIFIED", qualityReason: "O‘quvchiga aylandi", qualityAt: new Date(), qualityById: session.userId },
      });

      await tx.callback.updateMany({
        where: { leadId: lead.id, isCompleted: false },
        data: { isCompleted: true },
      });

      return { student, user };
    });

    if (groupId && !viaRequest) await attachPaymentsToGroup(student.id, groupId).catch(() => 0);
    {
      const q = await prisma.lead.findUnique({ where: { id: lead.id }, select: { quality: true } });
      await queueConversion(lead.id, q?.quality === "QUALIFIED" ? ["QUALIFIED", "ENROLLED"] : ["ENROLLED"]).catch(() => 0);
    }

    let groupRequest: string | null = null;
    if (viaRequest) {
      try {
        await createJoinRequest(session, groupId, student.id, typeof body.note === "string" ? body.note : null);
        groupRequest = "pending";
      } catch (e) {
        if (!(e instanceof JoinRequestError)) throw e;
        groupRequest = e.message;
      }
    }

    // 8. Login/parolni SMS orqali yuborish (parol logga yozilmaydi)
    const smsMessage = `Assalomu alaykum! Alif Academy'ga xush kelibsiz!\nLogin: ${cleanPhone}\nParol: ${selectedPassword}\nIlovani yuklab oling va tizimga kiring.`;
    // Login/parol faqat mobil ilova uchun — ilova ulanmaguncha SMS yuborilmaydi
    const sms = MOBILE_APP_CONNECTED
      ? await sendSms(cleanPhone, smsMessage, { purpose: "credentials", sentById: session.userId })
      : { status: "SKIPPED" as const, error: undefined };

    await audit(session.userId, "LEAD_CONVERT", "Lead", lead.id, {
      newValue: { name: lead.name, phone: cleanPhone, studentId: student.id, sms: sms.status },
    });

    return NextResponse.json({
      success: true,
      login: cleanPhone,
      password: MOBILE_APP_CONNECTED ? selectedPassword : null,
      studentId: student.id,
      groupRequest,
      // SMS matnida parol bor — ilova ulanmaguncha qaytarilmaydi
      smsMessage: MOBILE_APP_CONNECTED ? smsMessage : null,
      smsStatus: smsStatusLabel(sms.status),
      smsError: sms.error ?? null,
    });
  } catch (error) {
    if (error instanceof LeadConversionError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("Lead to student POST error:", error);
    return NextResponse.json(
      { error: "Leadni o'quvchiga aylantirishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
