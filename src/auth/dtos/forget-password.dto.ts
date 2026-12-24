import { IsEmail, IsString } from "class-validator";

export class ForgetPasswordDTO {
    @IsString()
    @IsEmail()
    email!: string
}