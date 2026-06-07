import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findUserById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  async getProfile(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async findUserByGoogleId(googleId: string) {
    return this.prisma.user.findUnique({
      where: { googleId },
    });
  }

  // Attaches a Google identity to an existing account. The email is trusted
  // (Google only returns verified emails), so we mark it verified too.
  async linkGoogleAccount(id: string, googleId: string) {
    return this.prisma.user.update({
      where: { id },
      data: { googleId, emailVerified: true },
    });
  }

  // Creates an account that signs in via Google only — no password.
  async createGoogleUser(data: {
    email: string;
    name: string;
    googleId: string;
  }) {
    return this.prisma.user.create({
      data: { ...data, emailVerified: true },
    });
  }

  async createUser(userData: CreateUserDto) {
    return this.prisma.user.create({
      data: userData,
    });
  }

  async updateUser(id: string, userData: UpdateUserDto) {
    const user = await this.findUserById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const { name, email, hashedPassword } = userData;
    return this.prisma.user.update({
      where: { id },
      data: {
        name: name ?? user.name,
        email: email ?? user.email,
        hashedPassword,
      },
    });
  }

  async markEmailVerified(id: string) {
    return this.prisma.user.update({
      where: { id },
      data: { emailVerified: true },
    });
  }

  async deleteUser(id: string) {
    if (!(await this.findUserById(id))) {
      throw new NotFoundException('User not found');
    }

    return this.prisma.user.delete({
      where: { id },
    });
  }
}
