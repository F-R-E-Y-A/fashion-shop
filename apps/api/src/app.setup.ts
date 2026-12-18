import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express from 'express';

import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { securityHeaders } from './common/http/security-headers.js';
import { corsOrigins, type Env } from './infra/config/env.js';

/**
 * Moi thiet lap toan cuc o MOT cho, de main.ts va bo kiem thu HTTP (test/helpers) dung app y het nhau.
 * Them middleware, pipe, guard toan cuc thi them o day, khong them o main.ts.
 */
export interface ConfigureAppOptions {
  swagger?: boolean;
  /**
   * BUG-021: bat hook tat may (onModuleDestroy, onApplicationShutdown) khi nhan SIGTERM/SIGINT, de
   * worker dung hen gio va Prisma, Redis dong ket noi khi Render deploy lai. Chi may chu that bat:
   * bo kiem thu HTTP tao nhieu app trong mot tien trinh, gan lang nghe tin hieu se chong cheo.
   */
  shutdownHooks?: boolean;
}

/** Thiet lap cua may chu that (main.ts). */
export const SERVER_APP_OPTIONS: ConfigureAppOptions = { swagger: true, shutdownHooks: true };

export function configureApp(app: INestApplication, options: ConfigureAppOptions = {}): void {
  const config = app.get(ConfigService) as ConfigService<Env, true>;

  if (options.shutdownHooks) app.enableShutdownHooks(['SIGTERM', 'SIGINT']);

  // Moi duong dan bat dau bang /api de sau nay dat chung ten mien voi web ma khong dam nhau.
  app.setGlobalPrefix('api');

  // #190 viec 17: header bao mat dat truoc moi middleware khac de co ca tren phan hoi loi som (413, 429...).
  const express_ = app.getHttpAdapter().getInstance() as express.Express;
  express_.disable('x-powered-by');
  const nodeEnv = config.get('NODE_ENV', { infer: true });
  app.use(
    securityHeaders({
      hsts: nodeEnv === 'staging' || nodeEnv === 'production',
      docsPath: options.swagger ? '/api/docs' : undefined,
    }),
  );

  // Rieng route nhap CSV san pham ho tro tep toi 1MB (boc JSON ~1.5MB); cac route khac giu tran 100KB mac dinh.
  // Luu y: ExpressAdapter cua NestJS kiem tra theo ten layer 'jsonParser' va se bo qua dang ky toan cuc
  // neu thay layer nay da ton tai, nen can dang ky ro ca global express.json({ limit: '100kb' }) ngay sau do.
  app.use('/api/admin/products/import-csv', express.json({ limit: '1.5mb' }));
  app.use(express.json({ limit: '100kb' }));

  // req.ip (dung cho gioi han theo IP) chi doc X-Forwarded-For khi khai bao ro so proxy tin cay
  // dung truoc API; mac dinh 0 = bo qua header do, ke tan cong khong gia mao duoc IP. Khong bao gio
  // bat "trust proxy" toan cuc (true): khi do IP la gia tri dau tien do khach tu khai.
  express_.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }) ?? 0);

  // Chi cac goc web khai trong CORS_ORIGINS moi goi duoc API. Staging dien dung dia chi web cua no.
  app.enableCors({
    origin: corsOrigins(config.get('CORS_ORIGINS', { infer: true })),
    credentials: true,
    // Web doc Retry-After cua 429 va Content-Disposition khi tai CSV; khac nguon thi phai khai moi doc duoc.
    exposedHeaders: ['Retry-After', 'Content-Disposition'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // bo moi truong khong khai bao trong DTO
      forbidNonWhitelisted: true, // gui truong la thi bao loi 400 thay vi im lang
      transform: true, // doi chuoi tren duong dan thanh so, ngay, theo kieu cua DTO
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());

  if (options.swagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('API website thuong mai dien tu thoi trang')
      .setDescription(
        'Dac ta sinh tu chu thich Swagger trong tung phan he. Quy uoc duong dan, phan trang va loi: docs/shared/api.md.',
      )
      .setVersion(config.get('APP_VERSION', { infer: true }))
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs-json' });
  }
}
