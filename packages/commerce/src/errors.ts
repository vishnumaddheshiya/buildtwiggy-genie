export type CommerceErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'EMAIL_EXISTS'
  | 'INVALID_CREDENTIALS'
  | 'RESTAURANT_CLOSED'
  | 'DISH_UNAVAILABLE'
  | 'DIETARY_VIOLATION'
  | 'ALLERGEN_VIOLATION'
  | 'BUDGET_EXCEEDED'
  | 'DIFFERENT_RESTAURANT'
  | 'EMPTY_CART'
  | 'CONFIRMATION_MISSING'
  | 'CONFIRMATION_INVALID'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_USED'
  | 'CONFIRMATION_WRONG_USER'
  | 'CART_MODIFIED'
  | 'HIGH_VALUE_CONFIRMATION_REQUIRED'
  | 'CANCELLATION_NOT_ALLOWED'
  | 'GROUP_ORDER_CLOSED';

export class CommerceError extends Error {
  public readonly code: CommerceErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: CommerceErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'CommerceError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}
