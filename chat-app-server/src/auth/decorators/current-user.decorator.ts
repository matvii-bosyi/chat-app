import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RequestUser } from '../types/auth-jwtPayload';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
