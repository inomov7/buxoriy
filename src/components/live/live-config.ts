import { ScreenSharePresets, VideoPresets, type RoomOptions } from "livekit-client";

/**
 * Barcha jonli dars xonalari uchun umumiy sozlamalar.
 * Obyekt modul darajasida — LiveKitRoom uni har renderda solishtiradi,
 * shuning uchun har safar yangi obyekt yaratilmasligi kerak.
 */
export const LIVE_ROOM_OPTIONS: RoomOptions = {
  // Har bir o'quvchi faqat ekranidagi o'lchamdagi videoni oladi — sekin internetda ham qotmaydi
  adaptiveStream: true,
  // Hech kim ko'rmayotgan sifat qatlamlari yuborilmaydi — ustoz internetini tejaydi
  dynacast: true,
  videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
  audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  publishDefaults: {
    simulcast: true,
    videoCodec: "vp8",
    // Jimlikda ovoz paketlari yuborilmaydi va yo'qolgan paketlar tiklanadi
    dtx: true,
    red: true,
    // Ekran ulashish: matn aniq ko'rinishi uchun yuqori sifat, sekin internet uchun yengil qatlam
    screenShareEncoding: ScreenSharePresets.h1080fps15.encoding,
    screenShareSimulcastLayers: [ScreenSharePresets.h720fps5],
  },
};

/** Xonadagi ma'lumot xabarlari (ustoz ↔ o'quvchi). Mobil ilova ham shu turlarni ishlatadi. */
export type LiveDataMessage =
  | { type: "MUTE_ALL"; by?: string; timestamp?: number }
  | { type: "MUTE_PARTICIPANT"; targetIdentity: string; by?: string; timestamp?: number }
  | { type: "RAISE_HAND"; raised: boolean; name?: string }
  | { type: "LOWER_HAND"; targetIdentity: string }
  | { type: "LESSON_ENDED" }
  // Taqdimot: katta holat bazada, xabarlar kichik (LiveKit ishonchli paketi ~15 KB)
  /** Taqdimot ochildi/o'zgardi (sahifa qo'shildi va h.k.) — qabul qiluvchi holatni API'dan qayta oladi */
  | { type: "PRESENTATION_SYNC"; id: string | null }
  | { type: "PRESENTATION_PAGE"; id: string; page: number }
  | { type: "PRESENTATION_VIDEO"; id: string; playing: boolean; position: number }
  /** Ko'rsatkich (lazer) — 0..1 koordinatalar, ishonchsiz kanal orqali */
  | { type: "PRESENTATION_POINTER"; id: string; x: number; y: number; visible: boolean }
  | { type: "PRESENTATION_STROKE"; id: string; page: number; stroke: { c: string; w: number; p: number[] } }
  | { type: "PRESENTATION_UNDO"; id: string; page: number }
  | { type: "PRESENTATION_CLEAR"; id: string; page: number };

export function encodeLiveMessage(msg: LiveDataMessage) {
  return new TextEncoder().encode(JSON.stringify(msg));
}

export function decodeLiveMessage(payload: Uint8Array): LiveDataMessage | null {
  try {
    const data = JSON.parse(new TextDecoder().decode(payload));
    return data && typeof data.type === "string" ? (data as LiveDataMessage) : null;
  } catch {
    return null;
  }
}
