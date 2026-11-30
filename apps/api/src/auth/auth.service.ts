import { ConflictException, Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import argon2 from 'argon2';
import { Prisma } from '../generated/prisma/client.js';
import { UsersService } from '../users/users.service.js';
import type { Credentials } from './auth.schemas.js';

@Injectable()
export class AuthService implements OnModuleInit {
  private hashForTimingWhenUserUnknown = '';

  constructor(private readonly users: UsersService) {}

  async onModuleInit() {
    this.hashForTimingWhenUserUnknown = await argon2.hash('unused-password');
  }

  async register({ email, password }: Credentials) {
    const passwordHash = await argon2.hash(password);
    try {
      return await this.users.create(email, passwordHash);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Email already registered');
      }
      throw e;
    }
  }

  async login({ email, password }: Credentials) {
    const user = await this.users.findByEmailWithHash(email);
    const valid = await argon2.verify(
      user?.passwordHash ?? this.hashForTimingWhenUserUnknown,
      password,
    );
    if (!user || !valid) throw new UnauthorizedException('Invalid email or password');
    return { id: user.id, email: user.email, createdAt: user.createdAt };
  }
}
