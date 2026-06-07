import { IsEmail, IsString } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  // No length rules on login: we only check the password against the
  // stored hash. Adding MinLength here would just leak our policy.
  @IsString()
  password: string;
}
