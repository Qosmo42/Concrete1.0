import {
    IsString,
    IsEmail,
    MinLength,
    MaxLength,
    IsNotEmpty
} from 'class-validator';

export class CreateUserDto {

    @IsString()
    @IsNotEmpty({message: 'Name is required'})
    name: string;

    @IsEmail()
    email: string;

    @IsNotEmpty({message: 'Username is required.'})
    @IsString()
    username: string;

    @IsString()
    @MinLength(6)
    @MaxLength(20)
    @IsNotEmpty()
    password: string;
}


