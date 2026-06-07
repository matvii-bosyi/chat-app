import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import { type ConfigType } from '@nestjs/config';
import { AuthJwtPayload, RefreshJwtPayload } from './types/auth-jwtPayload';
import refreshJwtConfig from './config/refresh-jwt.config';
import emailVerificationConfig from './config/email-verification.config';
import { MailService } from '../mail/mail.service';
import { RefreshTokenService } from './refresh-token.service';
import { compare, hash } from 'bcrypt';

// Payload of the short-lived email-verification token. `purpose` guards against
// a token minted for one flow being accepted by another.
type EmailVerificationPayload = {
  sub: string;
  purpose: 'verify-email';
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
    private readonly refreshTokenService: RefreshTokenService,
    @Inject(refreshJwtConfig.KEY)
    private readonly refreshConfig: ConfigType<typeof refreshJwtConfig>,
    @Inject(emailVerificationConfig.KEY)
    private readonly verificationConfig: ConfigType<
      typeof emailVerificationConfig
    >,
  ) {}

  async register(email: string, password: string, name: string) {
    const existingUser = await this.usersService.findUserByEmail(email);
    if (existingUser) throw new BadRequestException('User already exists');

    const hashedPassword = await hash(password, 10);

    const user = await this.usersService.createUser({
      name,
      email,
      hashedPassword,
    });

    // The account already exists at this point. A flaky SMTP must NOT fail the
    // whole registration — we log it and let the user retry via resend.
    const emailSent = await this.trySendVerificationEmail(user.id, user.email);

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      emailSent,
      message: emailSent
        ? 'Registration successful. Please check your email to verify your account.'
        : 'Registration successful, but we could not send the verification email. Please request a new one.',
    };
  }

  async login(email: string, password: string) {
    const { id } = await this.validateUser(email, password);
    return this.issueTokens(id);
  }

  // Find-or-create for Google sign-in. Linking by email is safe because Google
  // only returns verified emails.
  async validateGoogleUser(input: {
    googleId: string;
    email: string;
    name: string;
  }) {
    const { googleId, email, name } = input;

    // 1. Already linked to this Google account.
    const byGoogle = await this.usersService.findUserByGoogleId(googleId);
    if (byGoogle) return { id: byGoogle.id };

    // 2. An account with this email exists → link Google to it.
    const byEmail = await this.usersService.findUserByEmail(email);
    if (byEmail) {
      const linked = await this.usersService.linkGoogleAccount(
        byEmail.id,
        googleId,
      );
      return { id: linked.id };
    }

    // 3. Brand-new user: no password, verified by Google.
    const created = await this.usersService.createGoogleUser({
      email,
      name,
      googleId,
    });
    return { id: created.id };
  }

  // Issues our own access/refresh tokens for an already-authenticated OAuth user.
  async oauthLogin(userId: string) {
    return this.issueTokens(userId);
  }

  async verifyEmail(token: string) {
    let payload: EmailVerificationPayload;
    try {
      payload = await this.jwtService.verifyAsync<EmailVerificationPayload>(
        token,
        { secret: this.verificationConfig.secret },
      );
    } catch {
      throw new BadRequestException('Invalid or expired verification token');
    }

    if (payload.purpose !== 'verify-email')
      throw new BadRequestException('Invalid verification token');

    await this.usersService.markEmailVerified(payload.sub);

    return { success: true, message: 'Email verified. You can now log in.' };
  }

  async resendVerification(email: string) {
    const user = await this.usersService.findUserByEmail(email);

    // Only send when there's an unverified account, but always return the same
    // response so the endpoint can't be used to probe which emails exist.
    if (user && !user.emailVerified) {
      await this.trySendVerificationEmail(user.id, user.email);
    }

    return {
      message:
        'If an unverified account exists, a verification email was sent.',
    };
  }

  async refreshTokens(userId: string, jti: string, refreshToken: string) {
    const session = await this.refreshTokenService.findById(jti);
    if (!session || session.userId !== userId)
      throw new UnauthorizedException('Invalid refresh token');

    const isValid = await compare(refreshToken, session.hashedToken);
    if (!isValid) throw new UnauthorizedException('Invalid refresh token');

    // Rotate: invalidate this session and mint a fresh one. A replay of the old
    // token will now miss on the jti lookup above.
    await this.refreshTokenService.deleteById(jti);
    return this.issueTokens(userId);
  }

  // Ends a single session (the device whose refresh cookie was sent).
  async logout(refreshToken?: string) {
    if (!refreshToken) return;
    try {
      const { jti } = await this.jwtService.verifyAsync<RefreshJwtPayload>(
        refreshToken,
        { secret: this.refreshConfig.secret },
      );
      if (jti) await this.refreshTokenService.deleteById(jti);
    } catch {
      // Missing/expired/invalid cookie — nothing to revoke.
    }
  }

  // Ends every session for the user (log out from all devices).
  async logoutAll(userId: string) {
    await this.refreshTokenService.deleteAllForUser(userId);
  }

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findUserByEmail(email);
    if (!user) throw new UnauthorizedException('Invalid credentials');

    // Google-only accounts have no password to compare against.
    if (!user.hashedPassword)
      throw new UnauthorizedException('This account uses Google sign-in');

    const isPasswordValid = await compare(password, user.hashedPassword);
    if (!isPasswordValid)
      throw new UnauthorizedException('Invalid credentials');

    if (!user.emailVerified) throw new ForbiddenException('Email not verified');

    return { id: user.id };
  }

  // Sends the verification email and reports success/failure instead of
  // throwing, so callers can keep the request succeeding on SMTP hiccups.
  private async trySendVerificationEmail(
    userId: string,
    email: string,
  ): Promise<boolean> {
    const payload: EmailVerificationPayload = {
      sub: userId,
      purpose: 'verify-email',
    };
    const token = this.jwtService.sign(payload, this.verificationConfig);

    try {
      await this.mailService.sendVerificationEmail(email, token);
      return true;
    } catch (err) {
      this.logger.error(
        `Failed to send verification email to ${email}`,
        err instanceof Error ? err.stack : String(err),
      );
      return false;
    }
  }

  private async issueTokens(id: string) {
    // jti is both the refresh token's claim and the session row's primary key,
    // so a refresh can look up exactly this session later.
    const jti = randomUUID();

    const accessToken = this.jwtService.sign({ id } satisfies AuthJwtPayload);
    const refreshToken = this.jwtService.sign(
      { id, jti } satisfies RefreshJwtPayload,
      this.refreshConfig,
    );

    // Derive the session expiry from the token's own exp claim.
    const { exp } = this.jwtService.decode(refreshToken) as { exp: number };

    await this.refreshTokenService.create({
      id: jti,
      userId: id,
      hashedToken: await hash(refreshToken, 10),
      expiresAt: new Date(exp * 1000),
    });

    return { accessToken, refreshToken };
  }
}
