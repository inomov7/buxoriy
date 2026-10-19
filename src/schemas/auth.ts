import { z } from "zod";

export const loginSchema = z.object({
  phone: z
    .string()
    .min(1, "Telefon raqami kiritilishi shart")
    .regex(/^\+?998\d{9}$/, "Noto'g'ri telefon raqami formati"),
  password: z
    .string()
    .min(1, "Parol kiritilishi shart")
    .min(6, "Parol kamida 6 ta belgidan iborat bo'lishi kerak"),
});

export type LoginInput = z.infer<typeof loginSchema>;
