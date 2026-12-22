import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Provider PrismaService yang mengelola siklus hidup koneksi PrismaClient
 * ke basis data PostgreSQL ketika modul NestJS diinisialisasi.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const url = process.env.POSTGRES_PRISMA_URL || process.env.DATABASE_URL;
    if (!url) throw new Error('URL PostgreSQL wajib diisi');
    super({ datasourceUrl: url });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }
}
