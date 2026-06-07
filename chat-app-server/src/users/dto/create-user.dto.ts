import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  hashedPassword: string;
}
