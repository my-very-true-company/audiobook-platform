import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { appConfig } from 'src/core/config/app-config';
import {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentGateway,
  VerifyPaymentResult,
} from './payment-gateway.port';

interface MockSession {
  amount: number;
  callbackUrl: string;
  description: string;
  outcome: 'pending' | 'paid' | 'failed';
}

/**
 * Mock mode bank: initiate() points the browser at a page served by the API
 * (see MockGatewayController) where the tester chooses "pay" or "fail".
 * verify() then reports what was chosen — exactly like a real gateway.
 */
@Injectable()
export class MockPaymentGateway extends PaymentGateway {
  readonly name = 'mock';
  private readonly sessions = new Map<string, MockSession>();
  private readonly cfg = appConfig();

  initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult> {
    const authority = `MOCK-${randomUUID()}`;
    this.sessions.set(authority, {
      amount: input.amount,
      callbackUrl: input.callbackUrl,
      description: input.description,
      outcome: 'pending',
    });
    return Promise.resolve({
      authority,
      redirectUrl: `${this.cfg.publicApiUrl}/payments/mock-gateway/${authority}`,
    });
  }

  session(authority: string) {
    return this.sessions.get(authority) ?? null;
  }

  decide(authority: string, paid: boolean): string | null {
    const s = this.sessions.get(authority);
    if (!s) return null;
    s.outcome = paid ? 'paid' : 'failed';
    const sep = s.callbackUrl.includes('?') ? '&' : '?';
    return `${s.callbackUrl}${sep}Authority=${authority}&Status=${paid ? 'OK' : 'NOK'}`;
  }

  verify({ authority }: { authority: string; amount: number }): Promise<VerifyPaymentResult> {
    const s = this.sessions.get(authority);
    const success = s?.outcome === 'paid';
    const amount = s?.amount ?? 0;
    return Promise.resolve({
      success,
      amount,
      refId: success ? `${Date.now()}` : null,
      cardMask: success ? '6037****1234' : null,
      fee: success ? Math.floor((amount * this.cfg.payment.feeBps) / 10_000) : 0,
      raw: { mock: true, outcome: s?.outcome ?? 'unknown' },
    });
  }
}
