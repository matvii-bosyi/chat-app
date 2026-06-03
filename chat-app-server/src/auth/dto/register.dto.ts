import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email: string;

  // 72 is bcrypt's byte limit — anything past it is silently ignored,
  // so we reject it up front instead of letting it pass unverified.
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  @IsString()
  @MinLength(2)
  @MaxLength(32)
  name: string;
}
