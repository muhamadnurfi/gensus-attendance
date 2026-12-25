export type AppErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "PASSWORD_CHANGE_REQUIRED"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "DUPLICATE_RECORD"
  | "INVALID_SESSION_STATE"
  | "INVALID_QR_CODE"
  | "ATTENDANCE_CONFLICT"
  | "DATABASE_ERROR"
  | "SERVER_ERROR";

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly statusCode: number;

  constructor(code: AppErrorCode, message: string, statusCode: number) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Sesi login diperlukan. Silakan masuk terlebih dahulu.") {
    super("UNAUTHORIZED", message, 401);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Anda tidak memiliki izin untuk melakukan tindakan ini.") {
    super("FORBIDDEN", message, 403);
    this.name = "ForbiddenError";
  }
}

export class PasswordChangeRequiredError extends AppError {
  constructor(
    message = "Anda wajib mengganti password sementara terlebih dahulu sebelum mengakses aplikasi.",
  ) {
    super("PASSWORD_CHANGE_REQUIRED", message, 403);
    this.name = "PasswordChangeRequiredError";
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super("VALIDATION_ERROR", message, 400);
    this.name = "ValidationError";
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super("NOT_FOUND", message, 404);
    this.name = "NotFoundError";
  }
}

export class DuplicateRecordError extends AppError {
  constructor(message: string) {
    super("DUPLICATE_RECORD", message, 409);
    this.name = "DuplicateRecordError";
  }
}

export class InvalidSessionStateError extends AppError {
  constructor(message: string) {
    super("INVALID_SESSION_STATE", message, 409);
    this.name = "InvalidSessionStateError";
  }
}

export class InvalidQrCodeError extends AppError {
  constructor(message: string) {
    super("INVALID_QR_CODE", message, 400);
    this.name = "InvalidQrCodeError";
  }
}

export class AttendanceConflictError extends AppError {
  constructor(message: string) {
    super("ATTENDANCE_CONFLICT", message, 409);
    this.name = "AttendanceConflictError";
  }
}
