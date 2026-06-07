import * as Joi from 'joi';

// Validates environment variables at startup so the app fails fast on
// misconfiguration instead of booting with broken/insecure settings.
export const validationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().default(3000),

  DATABASE_URL: Joi.string().uri({ scheme: ['postgresql', 'postgres'] }).required(),

  // 32 hex chars = 16 bytes minimum; our secrets are 64-char hex (32 bytes).
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRE_IN: Joi.string().required(),

  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_EXPIRE_IN: Joi.string().required(),

  EMAIL_VERIFICATION_SECRET: Joi.string().min(32).required(),
  EMAIL_VERIFICATION_EXPIRE_IN: Joi.string().required(),

  // SMTP for transactional email (Mailtrap in dev)
  SMTP_HOST: Joi.string().required(),
  SMTP_PORT: Joi.number().required(),
  SMTP_USER: Joi.string().required(),
  SMTP_PASS: Joi.string().required(),
  MAIL_FROM: Joi.string().required(),

  // Google OAuth
  GOOGLE_CLIENT_ID: Joi.string().required(),
  GOOGLE_CLIENT_SECRET: Joi.string().required(),
  GOOGLE_CALLBACK_URL: Joi.string().uri().required(),

  APP_URL: Joi.string().uri().default('http://localhost:3000'),
  CORS_ORIGIN: Joi.string().uri().default('http://localhost:5173'),
});
