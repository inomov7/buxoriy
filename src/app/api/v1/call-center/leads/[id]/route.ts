import { createJoinRequest, JoinRequestError, needsTeacherApproval } from "@/lib/join-requests";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { generatePassword, passwordProblem } from "@/lib/passwords";
import { getSession } from "@/lib/auth";
import { sendSms, smsStatusLabel } from "@/lib/sms";
import { studentCapacityError } from "@/lib/creator";

class LeadConversionError extends Error {}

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
    const body = await req.json();
    const { status, note, nextContactDate, rejectionReason, callbackReason, claim, unclaim, operatorId } = body;

    const updateData: any = {};
    if (status) updateData.status = status;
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
      }
    } else if (unclaim) {
      updateData.operatorId = null;
    } else if (operatorId !== undefined) {
      updateData.operatorId = operatorId || null;
    }

    const lead = await prisma.lead.update({
      where: { id },
      data: updateData,
      include: {
        operator: { include: { user: true } },
      },
    });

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
      let finalOperatorId: string | null = lead.operatorId;
      if (!finalOperatorId) {
        const op = await prisma.callCenterOperator.findFirst();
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
    const body = await req.json();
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
        data: { status: "REGISTERED" },
      });

      await tx.callback.updateMany({
        where: { leadId: lead.id, isCompleted: false },
        data: { isCompleted: true },
      });

      return { student, user };
    });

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
    const sms = await sendSms(cleanPhone, smsMessage, {
      purpose: "credentials",
      sentById: session.userId,
    });

    await audit(session.userId, "LEAD_CONVERT", "Lead", lead.id, {
      newValue: { name: lead.name, phone: cleanPhone, studentId: student.id, sms: sms.status },
    });

    return NextResponse.json({
      success: true,
      login: cleanPhone,
      password: selectedPassword,
      studentId: student.id,
      groupRequest,
      smsMessage,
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
