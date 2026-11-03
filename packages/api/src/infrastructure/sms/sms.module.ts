import { Global, Module } from '@nestjs/common';
import { appConfig } from 'src/core/config/app-config';
import { SmsSender } from './sms.port';
import { ConsoleSmsSender } from './console.sms';
import { KavenegarSmsSender } from './kavenegar.sms';

@Global()
@Module({
  providers: [
    {
      provide: SmsSender,
      useClass: appConfig().sms.provider === 'kavenegar' ? KavenegarSmsSender : ConsoleSmsSender,
    },
  ],
  exports: [SmsSender],
})
export class SmsModule {}
