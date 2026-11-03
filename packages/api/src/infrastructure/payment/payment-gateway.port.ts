export interface InitiatePaymentInput {
  orderId: string;
  amount: number; // IRR
  description: string;
  callbackUrl: string;
  mobile?: string;
}

export interface InitiatePaymentResult {
  authority: string;
  redirectUrl: string;
}

export interface VerifyPaymentResult {
  success: boolean;
  /** amount the gateway confirms was captured (must equal the order amount) */
  amount: number;
  refId: string | null;
  cardMask: string | null;
  fee: number;
  raw: Record<string, unknown>;
}

/**
 * Payment provider abstraction. Only the commerce application service talks to
 * it, and only a successful server-side `verify` can mark an order as paid —
 * the browser redirect itself proves nothing.
 */
export abstract class PaymentGateway {
  abstract readonly name: string;
  abstract initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult>;
  abstract verify(input: { authority: string; amount: number }): Promise<VerifyPaymentResult>;
}
