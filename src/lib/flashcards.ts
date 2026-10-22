/** "so'z - tarjima - misol" qatorlarini kartochkalarga aylantiradi (ajratuvchi: " - ", " — ", tab yoki ";"). */
export function parseCards(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 500)
    .map((line, i) => {
      const parts = line.split(/\s+[-—–]\s+|\t|;/).map((p) => p.trim());
      return {
        front: (parts[0] ?? "").slice(0, 200),
        back: (parts[1] ?? "").slice(0, 300),
        example: parts[2] ? parts.slice(2).join(" - ").slice(0, 300) : null,
        position: i,
      };
    })
    .filter((c) => c.front && c.back);
}
