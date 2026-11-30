import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import type { PublicUser } from '../users/users.service.js';
import { credentialsSchema, type Credentials } from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import { CurrentUser, Public } from './decorators.js';
import { SESSION_COOKIE, SESSION_TTL_MS, SessionsService } from './sessions.service.js';

const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

@UseGuards(ThrottlerGuard)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
  ) {}

  @Public()
  @Post('register')
  async register(
    @Body({ schema: credentialsSchema }) body: Credentials,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.auth.register(body);
    await this.startSession(res, user.id);
    return user;
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: credentialsSchema }) body: Credentials,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.auth.login(body);
    await this.endSession(req);
    await this.startSession(res, user.id);
    return user;
  }

  @Public()
  @SkipThrottle()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.endSession(req);
    res.clearCookie(SESSION_COOKIE, cookieOptions);
  }

  @SkipThrottle()
  @Get('me')
  me(@CurrentUser() user: PublicUser) {
    return user;
  }

  private async endSession(req: Request) {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === 'string') await this.sessions.delete(token);
  }

  private async startSession(res: Response, userId: string) {
    res.cookie(SESSION_COOKIE, await this.sessions.create(userId), {
      ...cookieOptions,
      maxAge: SESSION_TTL_MS,
    });
  }
}
