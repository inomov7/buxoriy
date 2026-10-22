/** Konspekt maydonlarini tozalash. */
export function cleanNote(body: Record<string, unknown>) {
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
  const content = typeof body.content === "string" ? body.content.trim().slice(0, 20000) : "";
  const lessonDate = typeof body.lessonDate === "string" && !Number.isNaN(Date.parse(body.lessonDate)) ? new Date(body.lessonDate) : null;
  return { title, content, lessonDate };
}
