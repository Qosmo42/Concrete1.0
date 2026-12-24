import { IsNotEmpty, IsString, IsStrongPassword } from "class-validator";

export class UpdatePasswordDTO {
    @IsString()
    @IsNotEmpty()
    token!: string

    @IsStrongPassword()
    new_password!: string
}