import { IsIn, IsOptional } from 'class-validator';

export class UpdateLoanDto {
  @IsOptional()
  @IsIn(['Dipinjam', 'Dikembalikan'], {
    message: 'Status harus berupa Dipinjam atau Dikembalikan',
  })
  status;

  @IsOptional()
  @IsIn(['PATCH'])
  _method;
}