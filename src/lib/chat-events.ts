import { EventEmitter } from "events";

/**
 * Chat hodisalari shinasi (real vaqt uchun). Yangi xabar yaratilganda shu yerga
 * e'lon qilinadi, SSE endpointlari esa xona bo'yicha tinglaydi.
 *
 * Eslatma: xotiradagi shina bitta server jarayoni uchun ishlaydi. Bir nechta
 * instansiyada (klaster / serverless) Redis Pub/Sub kabi umumiy kanal kerak.
 */
export interface ChatEvent {
  type: "message" | "typing" | "deleted";
  chatRoomId: string;
  messageId?: string;
  userId?: string;
  name?: string;
}

const globalForBus = globalThis as unknown as { chatBus?: EventEmitter };

function bus(): EventEmitter {
  if (!globalForBus.chatBus) {
    globalForBus.chatBus = new EventEmitter();
    // Har bir ochiq chat oynasi bitta tinglovchi — cheklovni olib tashlaymiz
    globalForBus.chatBus.setMaxListeners(0);
  }
  return globalForBus.chatBus;
}

export function publishChatEvent(event: ChatEvent) {
  bus().emit(`room:${event.chatRoomId}`, event);
}

export function subscribeChatRoom(chatRoomId: string, listener: (e: ChatEvent) => void) {
  const key = `room:${chatRoomId}`;
  bus().on(key, listener);
  return () => bus().off(key, listener);
}

/**
 * SSE javobi: tinglovchini ulaydi, har 20 soniyada "ping" yuboradi
 * (proksi ulanishni uzib qo'ymasligi uchun) va mijoz uzilganda tozalaydi.
 */
export function sseResponse(
  req: Request,
  chatRoomId: string,
  render: (e: ChatEvent) => Promise<{ event: string; data: unknown } | null>
) {
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          close();
        }
      };

      const unsubscribe = subscribeChatRoom(chatRoomId, async (e) => {
        try {
          const out = await render(e);
          if (out) send(`event: ${out.event}\ndata: ${JSON.stringify(out.data)}\n\n`);
        } catch (err) {
          console.error("SSE render error:", err);
        }
      });
      const ping = setInterval(() => send(`: ping\n\n`), 20_000);

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // allaqachon yopilgan
        }
      };
      cleanup = close;
      req.signal.addEventListener("abort", close);

      // Ulanish tayyor; mijoz 3 soniyada qayta ulanadi
      send(`retry: 3000\nevent: ready\ndata: {}\n\n`);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
