import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { LedgerAccountType, Permission } from '@nava/domain';
import type { RevenueShareTerms } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { FinanceService } from './finance.service';

class TermsDto {
  @IsOptional() @IsObject() terms?: RevenueShareTerms;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

class PayoutDto {
  @IsEnum(LedgerAccountType) accountType: LedgerAccountType;
  @IsUUID() accountId: string;
  @Type(() => Number) @IsInt() @Min(1) amount: number;
}

class PaidDto {
  @IsString() @MinLength(3) @MaxLength(120) bankReference: string;
}

@ApiTags('studio')
@Controller('studio')
export class StudioFinanceController {
  constructor(private readonly finance: FinanceService) {}

  /** Narrators only see their own account — never another user's revenue. */
  @Get('earnings')
  earnings(@CurrentUser() user: AuthUser) {
    return this.finance.earnings(user.id);
  }
}

@ApiTags('admin')
@Controller('admin/finance')
export class AdminFinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('summary')
  @RequirePermissions(Permission.FINANCE_READ)
  summary(@Query('editionId') editionId?: string, @Query('from') from?: string, @Query('to') to?: string) {
    return this.finance.summary({ editionId, from: from ? new Date(from) : undefined, to: to ? new Date(to) : undefined });
  }

  @Get('ledger')
  @RequirePermissions(Permission.FINANCE_READ)
  ledger(@Query('editionId') editionId?: string, @Query('accountId') accountId?: string) {
    return this.finance.ledgerPage({ editionId, accountId });
  }

  @Get('balances/:accountType/:accountId')
  @RequirePermissions(Permission.FINANCE_READ)
  balance(@Param('accountType') accountType: LedgerAccountType, @Param('accountId') accountId: string) {
    return this.finance.balance(accountType, accountId === 'platform' ? null : accountId);
  }

  @Get('editions/:editionId/agreements')
  @RequirePermissions(Permission.FINANCE_READ)
  agreements(@Param('editionId', ParseUUIDPipe) editionId: string) {
    return this.finance.listAgreements(editionId);
  }

  @Post('editions/:editionId/agreements')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  draft(@CurrentUser() actor: AuthUser, @Param('editionId', ParseUUIDPipe) editionId: string, @Body() dto: TermsDto) {
    return this.finance.draft(actor, editionId, dto.terms, dto.note);
  }

  @Patch('agreements/:id')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TermsDto) {
    return this.finance.updateDraft(id, dto.terms!, dto.note);
  }

  @Post('agreements/:id/sign')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  sign(@Param('id', ParseUUIDPipe) id: string) {
    return this.finance.markSigned(id);
  }

  @Post('agreements/:id/activate')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.finance.activate(id);
  }

  @Get('payouts')
  @RequirePermissions(Permission.FINANCE_READ)
  payouts() {
    return this.finance.payoutsList();
  }

  @Post('payouts')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  payout(@CurrentUser() actor: AuthUser, @Body() dto: PayoutDto) {
    return this.finance.createPayout(actor, dto.accountType, dto.accountId, dto.amount);
  }

  @Post('payouts/:id/paid')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  paid(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PaidDto) {
    return this.finance.markPayoutPaid(id, dto.bankReference);
  }

  @Post('payouts/:id/cancel')
  @RequirePermissions(Permission.FINANCE_OPERATE)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.finance.cancelPayout(id);
  }
}
