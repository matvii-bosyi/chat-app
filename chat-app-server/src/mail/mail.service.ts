import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;

  constructor() {
    // Env is validated at startup (validation.schema.ts), so these are safe.
    this.transporter = createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT),
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }

  async sendVerificationEmail(to: string, token: string) {
    const url = `${process.env.APP_URL}/auth/verify-email?token=${token}`;

    await this.transporter.sendMail({
      from: process.env.MAIL_FROM,
      to,
      subject: 'Verify your email',
      html: `
        <h2>Welcome to Chat App 👋</h2>
        <p>Confirm your email to activate your account:</p>
        <p><a href="${url}">Verify my email</a></p>
        <p>The link expires in 24 hours. If you didn't sign up, ignore this email.</p>
      `,
    });

    this.logger.log(`Verification email sent to ${to}`);
  }
}
