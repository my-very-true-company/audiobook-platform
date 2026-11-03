import './core/config/load-env';
import { NestFactory, Reflector } from '@nestjs/core';
import { ClassSerializerInterceptor, Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { appConfig } from './core/config/app-config';
import { DomainExceptionFilter, EntityNotFoundFilter, UniqueViolationFilter } from './core/filters/domain-exception.filter';

async function bootstrap() {
  const cfg = appConfig();
  const app = await NestFactory.create(AppModule);

  app.use(cookieParser());
  app.enableCors({ origin: cfg.webOrigin, credentials: true });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
  app.useGlobalFilters(new EntityNotFoundFilter(), new UniqueViolationFilter(), new DomainExceptionFilter());

  const config = new DocumentBuilder()
    .setTitle('Nava API')
    .setDescription('Community-driven audiobook marketplace — business API')
    .setVersion('1.0')
    .addCookieAuth('accessToken')
    .build();
  SwaggerModule.setup('swagger', app, () => SwaggerModule.createDocument(app, config));

  await app.listen(cfg.port);
  Logger.log(
    `Nava API on :${cfg.port} — data source: ${cfg.dataSource}, storage: ${cfg.storage.driver}, payments: ${cfg.payment.gateway}, audio: ${cfg.audio.processor}, sms: ${cfg.sms.provider}`,
    'Bootstrap',
  );
}
void bootstrap();
