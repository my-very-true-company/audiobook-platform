import { Injectable, Logger } from '@nestjs/common';
import { appConfig } from 'src/core/config/app-config';
import {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentGateway,
  VerifyPaymentResult,
} from './payment-gateway.port';

interface ZarinpalResponse<T> {
  data: T | [];
  errors: { code?: number; message?: string } | [];
}

/** Zarinpal REST v4 (amounts in IRR). */
@Injectable()
export class ZarinpalGateway extends PaymentGateway {
  readonly name = 'zarinpal';
  private readonly logger = new Logger('Zarinpal');
  private readonly cfg = appConfig().payment;

  private get host() {
    return this.cfg.zarinpal.sandbox ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com';
  }

  private async post<T>(path: string, body: Record<string, unknown>): Promise<ZarinpalResponse<T>> {
    const res = await fetch(`${this.host}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ merchant_id: this.cfg.zarinpal.merchantId, ...body }),
    });
    return (await res.json()) as ZarinpalResponse<T>;
  }

  async initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult> {
    const res = await this.post<{ code: number; authority: string }>('/pg/v4/payment/request.json', {
      amount: input.amount,
      currency: 'IRR',
      callback_url: input.callbackUrl,
      description: input.description,
      metadata: { order_id: input.orderId, ...(input.mobile ? { mobile: input.mobile } : {}) },
    });
    const data = res.data as { code: number; authority: string };
    if (!data || data.code !== 100) {
      this.logger.error(`request failed: ${JSON.stringify(res.errors)}`);
      throw new Error('payment gateway rejected the request');
    }
    return { authority: data.authority, redirectUrl: `${this.host}/pg/StartPay/${data.authority}` };
  }

  async verify({ authority, amount }: { authority: string; amount: number }): Promise<VerifyPaymentResult> {
    const res = await this.post<{ code: number; ref_id: number; card_pan: string; fee: number }>(
      '/pg/v4/payment/verify.json',
      { amount, authority },
    );
    const data = res.data as { code: number; ref_id: number; card_pan: string; fee: number };
    // 100 = verified now, 101 = already verified earlier (idempotent callback)
    const success = !!data && (data.code === 100 || data.code === 101);
    return {
      success,
      amount: success ? amount : 0,
      refId: success ? String(data.ref_id) : null,
      cardMask: success ? data.card_pan : null,
      fee: success ? Number(data.fee ?? 0) : 0,
      raw: res as unknown as Record<string, unknown>,
    };
  }
}
