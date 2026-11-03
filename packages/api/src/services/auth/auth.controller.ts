import { Body, Controller, Get, HttpCode, NotFoundException, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { appConfig } from 'src/core/config/app-config';
import { Public } from 'src/shared/decorators/public.decorator';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { AuthService, IssuedTokens } from './auth.service';
import { DevLoginDto, RequestOtpDto, VerifyOtpDto } from './dto/auth.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cfg = appConfig();

  constructor(private readonly auth: AuthService) {}

  private cookie(maxAgeSeconds: number): CookieOptions {
    return {
      httpOnly: true,
      secure: this.cfg.isProduction,
      sameSite: 'lax',
      maxAge: maxAgeSeconds * 1000,
      path: '/',
    };
  }

  private setTokens(res: Response, tokens: IssuedTokens) {
    res.cookie('accessToken', tokens.accessToken, this.cookie(this.cfg.jwt.accessTtlSeconds));
    res.cookie('refreshToken', tokens.refreshToken, this.cookie(this.cfg.jwt.refreshTtlSeconds));
  }

  @Public()
  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto.phone);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(
    @Body() dto: VerifyOtpDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, tokens } = await this.auth.verifyOtp(
      dto.phone,
      dto.code,
      dto.displayName,
      req.headers['user-agent'],
    );
    this.setTokens(res, tokens);
    return this.auth.profile(user.id);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string>)?.refreshToken;
    const tokens = await this.auth.refresh(token);
    this.setTokens(res, tokens);
    return { ok: true };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout((req.cookies as Record<string, string>)?.refreshToken);
    res.clearCookie('accessToken', { path: '/' });
    res.clearCookie('refreshToken', { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user.id);
  }

  // ---- local-dev helpers (never exposed in production) ----

  @Public()
  @Get('dev/personas')
  personas() {
    if (this.cfg.isProduction) throw new NotFoundException();
    return this.auth.personas();
  }

  @Public()
  @Post('dev/login-as')
  @HttpCode(200)
  async loginAs(
    @Body() dto: DevLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (this.cfg.isProduction) throw new NotFoundException();
    const { user, tokens } = await this.auth.loginAs(dto.userId, req.headers['user-agent']);
    this.setTokens(res, tokens);
    return this.auth.profile(user.id);
  }
}
