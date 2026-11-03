import { Injectable, Logger } from '@nestjs/common';
import { appConfig } from 'src/core/config/app-config';
import { SmsSender } from './sms.port';

/** Kavenegar (kavenegar.com): verify/lookup API for OTP, send API for plain text. */
@Injectable()
export class KavenegarSmsSender extends SmsSender {
  private readonly logger = new Logger('Kavenegar');
  private readonly cfg = appConfig().sms;

  private async call(path: string, params: Record<string, string>) {
    const query = new URLSearchParams(params).toString();
    const url = `https://api.kavenegar.com/v1/${this.cfg.kavenegarApiKey}/${path}?${query}`;
    const res = await fetch(url, { method: 'POST' });
    if (!res.ok) {
      this.logger.error(`kavenegar ${path} failed: ${res.status} ${await res.text()}`);
      throw new Error('sms delivery failed');
    }
  }

  sendOtp(phone: string, code: string) {
    return this.call('verify/lookup.json', {
      receptor: phone,
      token: code,
      template: this.cfg.kavenegarTemplate,
    });
  }

  send(phone: string, text: string) {
    return this.call('sms/send.json', { receptor: phone, message: text });
  }
}
