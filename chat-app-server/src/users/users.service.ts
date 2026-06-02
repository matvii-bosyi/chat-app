import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findUserById(id: number) {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  async findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async findUserByName(name: string) {
    return this.prisma.user.findUnique({
      where: { name },
    });
  }

  async createUser(userData: {
    name: string;
    email: string;
    hashedPassword: string;
  }) {
    if (await this.findUserByName(userData.name)) {
      throw new Error('User already exists');
    }
    if (await this.findUserByEmail(userData.email)) {
      throw new Error('Email already exists');
    }

    return this.prisma.user.create({
      data: userData,
    });
  }

  async updateUser(
    id: number,
    userData: {
      name?: string;
      email?: string;
      hashedPassword?: string;
    },
  ) {
    const user = await this.findUserById(id);
    if (!user) {
      throw new Error('User not found');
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

  async deleteUser(id: number) {
    if (!(await this.findUserById(id))) {
      throw new Error('User not found');
    }

    return this.prisma.user.delete({
      where: { id },
    });
  }
}
