import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PaymentStatus, Permission } from '@nava/domain';
import { appConfig } from 'src/core/config/app-config';
import { MockPaymentGateway } from 'src/infrastructure/payment/mock.gateway';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { CommerceService } from './commerce.service';

class ReasonDto {
  @IsString() @MinLength(3) @MaxLength(1000) reason: string;
}

class GrantDto extends ReasonDto {
  @IsUUID() userId: string;
  @IsUUID() editionId: string;
}

@ApiTags('commerce')
@Controller()
export class CommerceController {
  private readonly cfg = appConfig();

  constructor(
    private readonly commerce: CommerceService,
    private readonly mockGateway: MockPaymentGateway,
  ) {}

  @Post('editions/:id/checkout')
  checkout(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commerce.checkout(user, id);
  }

  @Get('me/purchases')
  mine(@CurrentUser() user: AuthUser) {
    return this.commerce.mine(user.id);
  }

  @Get('me/purchases/:id')
  one(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commerce.getForUser(user.id, id);
  }

  /** Gateway return URL. Verification happens server-side; then the browser goes back to the app. */
  @Public()
  @Get('payments/callback')
  async callback(@Query('Authority') authority: string, @Query('Status') status: string, @Res() res: Response) {
    const p = await this.commerce.handleCallback(authority, status);
    res.redirect(302, `${this.cfg.webOrigin}/purchases/${p.id}?status=${p.status === PaymentStatus.PAID ? 'paid' : 'failed'}`);
  }

  // ---- mock bank (mock mode only) ----

  @Public()
  @Get('payments/mock-gateway/:authority')
  mockPage(@Param('authority') authority: string, @Res() res: Response) {
    const s = this.cfg.payment.gateway === 'mock' ? this.mockGateway.session(authority) : null;
    if (!s) throw new NotFoundException();
    const amount = new Intl.NumberFormat('fa-IR').format(s.amount / 10);
    res.type('html').send(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>درگاه آزمایشی</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:Tahoma,sans-serif;background:#f4f1ea;display:grid;place-items:center;min-height:100vh;margin:0}
main{background:#fff;border-radius:16px;padding:32px;max-width:360px;box-shadow:0 8px 30px #0001;text-align:center}
button{font:inherit;border:0;border-radius:10px;padding:12px 20px;margin:6px;cursor:pointer}
.ok{background:#1f6f4a;color:#fff}.no{background:#eee}</style></head><body><main>
<h2>درگاه پرداخت آزمایشی</h2><p>${s.description}</p><p><strong>${amount} تومان</strong></p>
<p style="color:#777;font-size:13px">این صفحه فقط در حالت توسعه (mock) وجود دارد.</p>
<form method="post" action="${this.cfg.publicApiUrl}/payments/mock-gateway/${authority}/pay" style="display:inline"><button class="ok">پرداخت موفق</button></form>
<form method="post" action="${this.cfg.publicApiUrl}/payments/mock-gateway/${authority}/fail" style="display:inline"><button class="no">انصراف / ناموفق</button></form>
</main></body></html>`);
  }

  @Public()
  @Post('payments/mock-gateway/:authority/:outcome')
  mockDecide(@Param('authority') authority: string, @Param('outcome') outcome: string, @Res() res: Response) {
    if (this.cfg.payment.gateway !== 'mock') throw new NotFoundException();
    const url = this.mockGateway.decide(authority, outcome === 'pay');
    if (!url) throw new NotFoundException();
    res.redirect(303, url);
  }
}

@ApiTags('admin')
@Controller('admin/commerce')
export class AdminCommerceController {
  constructor(private readonly commerce: CommerceService) {}

  @Get('purchases')
  @RequirePermissions(Permission.FINANCE_READ)
  list(@Query('status') status?: PaymentStatus) {
    return this.commerce.adminList(status);
  }

  @Get('purchases/:id')
  @RequirePermissions(Permission.FINANCE_READ)
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.commerce.adminDetail(id);
  }

  /** Re-asks the gateway (e.g. lost callback). Never marks paid without the gateway's confirmation. */
  @Post('purchases/:id/verify')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  verify(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.commerce.verifyAndSettle(id, actor.id);
  }

  @Post('purchases/:id/refund')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  refund(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.commerce.refund(actor, id, dto.reason);
  }

  @Get('users/:userId/entitlements')
  @RequirePermissions(Permission.FINANCE_READ)
  entitlements(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.commerce.userEntitlements(userId);
  }

  @Post('entitlements')
  @RequirePermissions(Permission.ENTITLEMENT_GRANT)
  grant(@CurrentUser() actor: AuthUser, @Body() dto: GrantDto) {
    return this.commerce.grant(actor, dto.userId, dto.editionId, dto.reason);
  }

  @Post('entitlements/:id/revoke')
  @RequirePermissions(Permission.ENTITLEMENT_GRANT)
  revoke(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.commerce.revoke(actor, id, dto.reason);
  }
}
