import { IsString, IsNotEmpty, MinLength, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * Validasi input SEBELUM teks dikirim ke model AI.
 * Batas panjang mencegah pemborosan token / biaya (LLM10: Unbounded Consumption).
 */
export class ParseServisDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Teks keluhan harus berupa string' })
  @IsNotEmpty({ message: 'Teks keluhan tidak boleh kosong' })
  @MinLength(10, { message: 'Teks keluhan minimal 10 karakter' })
  @MaxLength(500, { message: 'Teks keluhan maksimal 500 karakter' })
  teks: string;
}
