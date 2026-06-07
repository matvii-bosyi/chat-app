import { registerAs } from '@nestjs/config';
import { JwtSignOptions } from '@nestjs/jwt';

export default registerAs(
  'email-verification',
  (): JwtSignOptions => ({
    secret: process.env.EMAIL_VERIFICATION_SECRET,
    expiresIn: process.env
      .EMAIL_VERIFICATION_EXPIRE_IN as JwtSignOptions['expiresIn'],
  }),
);
