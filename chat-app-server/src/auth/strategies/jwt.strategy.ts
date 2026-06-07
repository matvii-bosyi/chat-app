import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import jwtConfig from '../config/jwt.config';
import { type ConfigType } from '@nestjs/config';
import { UsersService } from '../../users/users.service';
import { AuthJwtPayload, RequestUser } from '../types/auth-jwtPayload';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @Inject(jwtConfig.KEY)
    jwtConfiguration: ConfigType<typeof jwtConfig>,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtConfiguration.secret as string,
    });
  }

  // Runs on every authenticated request: confirm the user still exists,
  // so a deleted account can't keep using a token until it expires.
  async validate(payload: AuthJwtPayload): Promise<RequestUser> {
    const user = await this.usersService.findUserById(payload.id);
    if (!user) throw new UnauthorizedException('User no longer exists');

    return { id: user.id };
  }
}
