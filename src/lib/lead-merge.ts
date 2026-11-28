import { prisma } from "@/lib/db";

export class MergeError extends Error {}

/** Takroriy lidlar: bir xil telefon raqamli 2+ lid (markaz bo‘yicha). */
export async function duplicateGroups(limit = 100) {
  const groups = await prisma.lead.groupBy({
    by: ["phone"],
    where: { phone: { not: "" } },
    _count: { _all: true },
    having: { phone: { _count: { gt: 1 } } },
    orderBy: { _count: { phone: "desc" } },
    take: limit,
  });
  if (!groups.length) return [];
  const leads = await prisma.lead.findMany({
    where: { phone: { in: groups.map((g) => g.phone) } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      phone: true,
      status: true,
      source: true,
      quality: true,
      createdAt: true,
      operator: { select: { user: { select: { firstName: true, lastName: true } } } },
      student: { select: { id: true } },
      adInfo: { select: { campaignName: true, formName: true } },
    },
  });
  return groups.map((g) => ({
    phone: g.phone,
    leads: leads
      .filter((l) => l.phone === g.phone)
      .map((l) => ({
        id: l.id,
        name: l.name,
        status: l.status,
        source: l.source,
        quality: l.quality,
        createdAt: l.createdAt,
        operator: l.operator ? `${l.operator.user.firstName} ${l.operator.user.lastName}`.trim() : null,
        isStudent: Boolean(l.student),
        campaign: l.adInfo?.campaignName ?? l.adInfo?.formName ?? null,
      })),
  }));
}

/**
 * Lidlarni birlashtirish: `sourceIds` dagi lidlarning tarixi (qo‘ng‘iroqlar, qayta aloqa, faoliyat, Meta hodisalari)
 * `targetId` ga ko‘chadi, bo‘sh maydonlar to‘ldiriladi, izohlar qo‘shiladi va manba lidlar o‘chiriladi.
 */
export async function mergeLeads(targetId: string, sourceIds: string[], userId: string) {
  const ids = [...new Set(sourceIds)].filter((id) => id !== targetId);
  if (!ids.length) throw new MergeError("Birlashtiriladigan lid tanlanmagan");
  const target = await prisma.lead.findUnique({ where: { id: targetId }, include: { student: { select: { id: true } }, adInfo: { select: { id: true } } } });
  if (!target) throw new MergeError("Asosiy lid topilmadi");
  const sources = await prisma.lead.findMany({ where: { id: { in: ids } }, include: { student: { select: { id: true } }, adInfo: { select: { id: true } } } });
  if (sources.length !== ids.length) throw new MergeError("Ba’zi lidlar topilmadi");
  const withStudent = [target, ...sources].filter((l) => l.student);
  if (withStudent.length > 1) throw new MergeError("Ikkala lid ham o‘quvchiga aylangan — ularni birlashtirib bo‘lmaydi");

  return prisma.$transaction(async (tx) => {
    let note = target.note ?? "";
    let student = target.student;
    let adInfo = target.adInfo;
    const fill: Record<string, unknown> = {};
    for (const s of sources) {
      await tx.leadActivity.updateMany({ where: { leadId: s.id }, data: { leadId: target.id } });
      await tx.callback.updateMany({ where: { leadId: s.id }, data: { leadId: target.id } });
      await tx.phoneCall.updateMany({ where: { leadId: s.id }, data: { leadId: target.id } });
      await tx.metaLeadEvent.updateMany({ where: { leadId: s.id }, data: { leadId: target.id } });
      // Meta hodisalari: asosiy lidda shu bosqich bo‘lsa — takrorini o‘chiramiz
      const have = new Set((await tx.metaConversionEvent.findMany({ where: { leadId: target.id }, select: { stage: true } })).map((e) => e.stage));
      await tx.metaConversionEvent.deleteMany({ where: { leadId: s.id, stage: { in: [...have] } } });
      await tx.metaConversionEvent.updateMany({ where: { leadId: s.id }, data: { leadId: target.id } });
      if (s.student && !student) {
        await tx.student.update({ where: { id: s.student.id }, data: { leadId: target.id } });
        student = s.student;
      }
      if (s.adInfo && !adInfo) {
        await tx.leadAdInfo.update({ where: { id: s.adInfo.id }, data: { leadId: target.id } });
        adInfo = s.adInfo;
      }
      for (const f of ["courseId", "operatorId", "instagram", "nextContactDate", "assignedAt", "firstContactAt"] as const) {
        if (target[f] == null && fill[f] == null && s[f] != null) fill[f] = s[f];
      }
      if (target.quality === "UNRATED" && !fill.quality && s.quality !== "UNRATED") {
        Object.assign(fill, { quality: s.quality, qualityReason: s.qualityReason, qualityAt: s.qualityAt, qualityById: s.qualityById });
      }
      note = [note, `🔀 Birlashtirildi: ${s.name} (${s.createdAt.toLocaleDateString("ru-RU")})${s.note ? `\n${s.note}` : ""}`].filter(Boolean).join("\n");
    }
    await tx.lead.deleteMany({ where: { id: { in: ids } } });
    const merged = await tx.lead.update({ where: { id: target.id }, data: { ...fill, note: note.slice(-4000) } });
    await tx.leadActivity.create({
      data: { leadId: target.id, userId, action: "MERGE", description: `${ids.length} ta takroriy lid birlashtirildi` },
    });
    return merged;
  });
}
