import { IsEAN, IsEmail, IsString, IsStrongPassword } from "class-validator";

export class RegistationDTO {
    @IsString()
    username!: string

    @IsString()
    @IsEmail()
    email!: string

    @IsStrongPassword()
    password!: string
}