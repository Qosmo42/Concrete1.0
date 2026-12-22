import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module.js';

export async function createApp() {
  const app = await NestFactory.create(AppModule);

  // Memasang HTTP security headers (X-Content-Type-Options, X-Frame-Options, dll.)
  app.use(helmet());

  // Mengaktifkan CORS secara spesifik untuk origin frontend yang diizinkan
  const allowedOrigin = process.env.CORS_ORIGIN?.trim().replace(/\/+$/, '') ||
    (process.env.NODE_ENV === 'production' ? undefined : 'http://localhost:5173');
  if (!allowedOrigin) throw new Error('CORS_ORIGIN wajib diisi di production');
  app.enableCors({
    origin: allowedOrigin,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    allowedHeaders: 'Content-Type, Authorization',
    credentials: true,
  });

  // Mengaktifkan ValidationPipe secara global untuk seluruh endpoint
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Hapus otomatis properti yang tidak ada di DTO
      forbidNonWhitelisted: true, // Tolak request dan lempar error jika ada field asing
      transform: true, // Otomatis transformasi payload menjadi instance DTO
    }),
  );

  return app;
}
