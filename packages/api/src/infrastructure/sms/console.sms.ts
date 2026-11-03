import { Injectable, Logger } from '@nestjs/common';
import { SmsSender } from './sms.port';

/** Mock mode: prints messages instead of sending them. */
@Injectable()
export class ConsoleSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');

  sendOtp(phone: string, code: string): Promise<void> {
    this.logger.log(`OTP for ${phone}: ${code}`);
    return Promise.resolve();
  }

  send(phone: string, text: string): Promise<void> {
    this.logger.log(`to ${phone}: ${text}`);
    return Promise.resolve();
  }
}
