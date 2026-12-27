import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/exception.filter';
import { getCorsOriginConfig, isProductionEnv, validateRuntimeConfig } from './common/env.validation';

async function bootstrap() {
  validateRuntimeConfig();
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  app.enableShutdownHooks();
  if (isProductionEnv()) {
    const httpAdapter = app.getHttpAdapter();
    const expressApp = httpAdapter.getInstance() as { set?: (key: string, val: unknown) => void };
    expressApp.set?.('trust proxy', 1);
  }

  const prefix = process.env.API_PREFIX || 'api/v1';
  app.setGlobalPrefix(prefix);
  app.use(
    helmet({
      contentSecurityPolicy: isProductionEnv() ? undefined : false,
    }),
  );
  app.use(cookieParser());
  app.useGlobalFilters(new GlobalExceptionFilter());

  app.enableCors({
    origin: getCorsOriginConfig(),
    credentials: true,
  });

  if (process.env.ENABLE_SWAGGER !== 'false') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('PakkaXI API')
      .setDescription('Free-to-play social cricket prediction & community platform REST API')
      .setVersion('1.0.0')
      .addCookieAuth('pakkaxi_access')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  logger.log(`PakkaXI API running on http://localhost:${port}/${prefix}`);
  if (process.env.ENABLE_SWAGGER !== 'false') {
    logger.log(`Swagger docs available at http://localhost:${port}/api/docs`);
  }
}

bootstrap();
