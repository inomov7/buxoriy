export type SmsUiStatus = "idle" | "sending" | "sent" | "skipped" | "failed";

/** Yangi hisob login/parolini SMS orqali yuboradi (CRM modal oynalari uchun). */
export async function sendCredentialsSms(login: string, password: string): Promise<SmsUiStatus> {
  try {
    const res = await fetch("/api/v1/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: login,
        purpose: "credentials",
        message: `Assalomu alaykum! Alif Academy hisobingiz:\nLogin: ${login}\nParol: ${password}\nIlovani yuklab oling va tizimga kiring.`,
      }),
    });
    const data = await res.json().catch(() => ({}));
    return data.status === "sent" ? "sent" : data.status === "skipped" ? "skipped" : "failed";
  } catch {
    return "failed";
  }
}

export function smsButtonLabel(status: SmsUiStatus): string {
  switch (status) {
    case "sending":
      return "Yuborilmoqda...";
    case "sent":
      return "SMS jo'natildi!";
    case "skipped":
      return "SMS xizmati sozlanmagan";
    case "failed":
      return "Xato — qayta yuborish";
    default:
      return "SMS jo'natish";
  }
}
