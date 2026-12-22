import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsString()
  @IsNotEmpty({ message: 'Nama wajib diisi' })
  @MaxLength(100, { message: 'Nama maksimal 100 karakter' })
  name;

  @IsEmail({}, { message: 'Format email tidak valid' })
  email;

  @IsString()
  @MinLength(8, { message: 'Password minimal 8 karakter' })
  password;
}