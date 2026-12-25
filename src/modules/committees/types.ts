import { z } from "zod";
import type { AccountStatus, UserRole } from "@/lib/db/schema";

export const CreateCommitteeInputSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  email: z.string().trim().toLowerCase().email("Masukkan alamat email yang valid."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Username minimal 3 karakter.")
    .max(30, "Username maksimal 30 karakter.")
    .regex(
      /^[a-z0-9._-]+$/,
      "Username hanya boleh huruf kecil, angka, titik, garis bawah, atau tanda hubung.",
    )
    .optional(),
  role: z.enum(["admin", "panitia"]).default("panitia"),
  password: z
    .string()
    .min(8, "Password minimal 8 karakter.")
    .max(128, "Password maksimal 128 karakter."),
});

export const UpdateCommitteeInputSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  email: z.string().trim().toLowerCase().email("Masukkan alamat email yang valid."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Username minimal 3 karakter.")
    .max(30, "Username maksimal 30 karakter.")
    .regex(
      /^[a-z0-9._-]+$/,
      "Username hanya boleh huruf kecil, angka, titik, garis bawah, atau tanda hubung.",
    )
    .nullable()
    .optional(),
  role: z.enum(["admin", "panitia"]),
});

export const ResetCommitteePasswordSchema = z.object({
  newPassword: z
    .string()
    .min(8, "Password baru minimal 8 karakter.")
    .max(128, "Password baru maksimal 128 karakter."),
});

export type CreateCommitteeInput = z.infer<typeof CreateCommitteeInputSchema>;
export type UpdateCommitteeInput = z.infer<typeof UpdateCommitteeInputSchema>;

export interface CommitteeRecord {
  id: string;
  fullName: string;
  email: string;
  username: string | null;
  role: UserRole;
  accountStatus: AccountStatus;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommitteeListFilters {
  search?: string;
  role?: UserRole;
  accountStatus?: AccountStatus;
}
