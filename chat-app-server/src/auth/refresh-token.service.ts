import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// One row per active session/device. Lets a user stay logged in on several
// devices at once, and lets us revoke sessions individually.
@Injectable()
export class RefreshTokenService {
  constructor(private readonly prisma: PrismaService) {}

  create(data: {
    id: string;
    userId: string;
    hashedToken: string;
    expiresAt: Date;
  }) {
    return this.prisma.refreshToken.create({ data });
  }

  findById(id: string) {
    return this.prisma.refreshToken.findUnique({ where: { id } });
  }

  // deleteMany (not delete) so revoking an already-gone session is a no-op
  // instead of throwing.
  deleteById(id: string) {
    return this.prisma.refreshToken.deleteMany({ where: { id } });
  }

  deleteAllForUser(userId: string) {
    return this.prisma.refreshToken.deleteMany({ where: { userId } });
  }
}
