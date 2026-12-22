import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class CreateLoanDto {
  @Type(() => Number)
  @IsInt({ message: 'ID buku harus berupa bilangan bulat' })
  @Min(1, { message: 'ID buku wajib dipilih' })
  book_id;
}