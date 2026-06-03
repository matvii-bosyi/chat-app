import {
  BadRequestException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import { type ConfigType } from '@nestjs/config';
import { AuthJwtPayload } from './types/auth-jwtPayload';
import refreshJwtConfig from './config/refresh-jwt.config';
import { compare, hash } from 'bcrypt';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    @Inject(refreshJwtConfig.KEY)
    private readonly refreshConfig: ConfigType<typeof refreshJwtConfig>,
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

    const tokens = await this.issueTokens(user.id);

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      ...tokens,
    };
  }

  async login(email: string, password: string) {
    const { id } = await this.validateUser(email, password);
    return this.issueTokens(id);
  }

  async refreshTokens(userId: string, refreshToken: string) {
    const user = await this.usersService.findUserById(userId);
    if (!user || !user.hashedRefreshToken)
      throw new UnauthorizedException('Invalid refresh token');

    const isValid = await compare(refreshToken, user.hashedRefreshToken);
    if (!isValid) throw new UnauthorizedException('Invalid refresh token');

    return this.issueTokens(user.id);
  }

  async logout(userId: string) {
    await this.usersService.updateRefreshToken(userId, null);
  }

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findUserByEmail(email);
    if (!user) throw new UnauthorizedException('Invalid credentials');

    const isPasswordValid = await compare(password, user.hashedPassword);
    if (!isPasswordValid)
      throw new UnauthorizedException('Invalid credentials');

    return { id: user.id };
  }

  private async issueTokens(id: string) {
    const tokens = this.generateTokens(id);
    const hashedRefreshToken = await hash(tokens.refreshToken, 10);
    await this.usersService.updateRefreshToken(id, hashedRefreshToken);
    return tokens;
  }

  private generateTokens(id: string) {
    const payload: AuthJwtPayload = { id };

    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, this.refreshConfig);

    return { accessToken, refreshToken };
  }
}
