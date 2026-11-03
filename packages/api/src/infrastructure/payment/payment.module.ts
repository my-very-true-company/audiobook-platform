import { Global, Module } from '@nestjs/common';
import { appConfig } from 'src/core/config/app-config';
import { PaymentGateway } from './payment-gateway.port';
import { MockPaymentGateway } from './mock.gateway';
import { ZarinpalGateway } from './zarinpal.gateway';

const useMock = appConfig().payment.gateway === 'mock';

@Global()
@Module({
  providers: [
    MockPaymentGateway,
    useMock
      ? { provide: PaymentGateway, useExisting: MockPaymentGateway }
      : { provide: PaymentGateway, useClass: ZarinpalGateway },
  ],
  exports: [PaymentGateway, MockPaymentGateway],
})
export class PaymentModule {}
