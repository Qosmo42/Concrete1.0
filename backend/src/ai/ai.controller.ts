import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AiService } from './ai.service.js';
import { ParseServisDto } from './dto/parse-servis.dto.js';
import type { HasilNormalisasi } from './ai.normalize.js';

@UseGuards(JwtAuthGuard)
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  /**
   * Mengubah teks keluhan bebas menjadi DRAF data servis.
   * Endpoint ini TIDAK menyimpan apa pun ke database (LLM06: Excessive Agency).
   */
  @Post('parse-servis')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  parseServis(@Body() dto: ParseServisDto): Promise<HasilNormalisasi> {
    return this.aiService.parseServis(dto.teks);
  }
}
