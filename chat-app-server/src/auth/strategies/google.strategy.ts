import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import {
  Strategy,
  type Profile,
  type VerifyCallback,
} from 'passport-google-oauth20';
import { type ConfigType } from '@nestjs/config';
import googleConfig from '../config/google.config';
import { AuthService } from '../auth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    @Inject(googleConfig.KEY)
    config: ConfigType<typeof googleConfig>,
    private readonly authService: AuthService,
  ) {
    super({
      // Cast: env is validated at startup, so these are guaranteed present.
      clientID: config.clientID as string,
      clientSecret: config.clientSecret as string,
      callbackURL: config.callbackURL as string,
      scope: ['email', 'profile'],
    });
  }

  // Google has authenticated the user; turn their profile into our user record.
  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ) {
    const email = profile.emails?.[0]?.value;
    if (!email)
      return done(
        new UnauthorizedException('Google account has no email'),
        false,
      );

    const user = await this.authService.validateGoogleUser({
      googleId: profile.id,
      email,
      name: profile.displayName,
    });

    done(null, user);
  }
}
