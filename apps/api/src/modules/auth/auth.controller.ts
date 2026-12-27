import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { devLoginSchema, type DevLoginInput } from '@pakkaxi/shared';
import { CurrentUser, Public, type RequestUser } from '../../common/decorators';
import { getPrimaryWebOrigin } from '../../common/env.validation';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { AuthService } from './auth.service';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './jwt-auth.guard';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('providers')
  providers() {
    return {
      googleConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      devAuthEnabled: this.authService.isDevAuthEnabled(),
    };
  }

  @Public()
  @Get('dev-accounts')
  devAccounts() {
    if (!this.authService.isDevAuthEnabled()) {
      return { enabled: false, accounts: [] };
    }
    return {
      enabled: true,
      accounts: [
        { email: 'arjun@pakkaxi.dev', displayName: 'Arjun Nair', username: 'arjun_csk', favouriteTeamCode: 'CSK' },
        { email: 'priya@pakkaxi.dev', displayName: 'Priya Sharma', username: 'priya_mi', favouriteTeamCode: 'MI' },
        { email: 'kabir@pakkaxi.dev', displayName: 'Kabir Menon', username: 'kabir_rcb', favouriteTeamCode: 'RCB' },
        { email: 'meera@pakkaxi.dev', displayName: 'Meera Iyer', username: 'meera_kkr', favouriteTeamCode: 'KKR' },
        { email: 'rohan@pakkaxi.dev', displayName: 'Rohan Reddy', username: 'rohan_srh', favouriteTeamCode: 'SRH' },
      ],
    };
  }

  @Public()
  @Post('dev-login')
  @HttpCode(200)
  async devLogin(
    @Body(new ZodValidationPipe(devLoginSchema)) body: DevLoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.authService.devLogin(body, req.headers['user-agent'], req.ip);
    this.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    return { user: tokens.user };
  }

  @Public()
  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleAuth() {
    // Redirect handled by Passport
  }

  @Public()
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleCallback(@Req() req: Request, @Res() res: Response) {
    const profile = req.user as {
      googleId: string;
      email: string;
      displayName: string;
      avatarUrl?: string;
    };
    const tokens = await this.authService.handleGoogleProfile(profile, req.headers['user-agent'], req.ip);
    this.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    const webOrigin = getPrimaryWebOrigin();
    res.redirect(`${webOrigin}/`);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    const tokens = await this.authService.refresh(rawRefresh || '', req.headers['user-agent'], req.ip);
    this.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    return { user: tokens.user };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    await this.authService.logout(rawRefresh);
    this.clearAuthCookies(res);
    return { ok: true };
  }

  @Get('me')
  async me(@CurrentUser() user: RequestUser) {
    const profile = await this.authService.getMe(user.id);
    return { user: profile };
  }

  @Public()
  @Get('session')
  async session(@CurrentUser() user: RequestUser | null) {
    if (!user) return { user: null };
    try {
      const profile = await this.authService.getMe(user.id);
      return { user: profile };
    } catch {
      return { user: null };
    }
  }

  private setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie(ACCESS_COOKIE, accessToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      maxAge: 15 * 60 * 1000,
    });
    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/api/v1/auth',
      maxAge: 14 * 24 * 60 * 60 * 1000,
    });
  }

  private clearAuthCookies(res: Response) {
    res.clearCookie(ACCESS_COOKIE, { path: '/' });
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
  }
}
