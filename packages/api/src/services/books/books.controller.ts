import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Permission } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { BooksService } from './books.service';
import { RightsService } from './rights.service';
import {
  AdminBooksQueryDto,
  ChangeRightsDto,
  CreateBookDto,
  CreateRightsAgreementDto,
  CreateRightsHolderDto,
  SetAgreementStatusDto,
  UpdateBookDto,
} from './dto/books.dto';

@ApiTags('admin')
@Controller('admin/books')
export class AdminBooksController {
  constructor(
    private readonly books: BooksService,
    private readonly rights: RightsService,
  ) {}

  @Get()
  @RequirePermissions(Permission.BOOK_MANAGE)
  list(@Query() q: AdminBooksQueryDto) {
    return this.books.adminList(q);
  }

  @Post()
  @RequirePermissions(Permission.BOOK_MANAGE)
  create(@Body() dto: CreateBookDto) {
    return this.books.create(dto);
  }

  @Get('rights-holders')
  @RequirePermissions(Permission.RIGHTS_MANAGE)
  holders() {
    return this.rights.holdersList();
  }

  @Post('rights-holders')
  @RequirePermissions(Permission.RIGHTS_MANAGE)
  createHolder(@Body() dto: CreateRightsHolderDto) {
    return this.rights.createHolder(dto);
  }

  @Get(':id')
  @RequirePermissions(Permission.BOOK_MANAGE)
  async detail(@Param('id', ParseUUIDPipe) id: string) {
    const [book, agreements, history] = await Promise.all([
      this.books.get(id),
      this.rights.listAgreements(id),
      this.rights.rightsHistory(id),
    ]);
    return { book, agreements, history };
  }

  @Patch(':id')
  @RequirePermissions(Permission.BOOK_MANAGE)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBookDto) {
    return this.books.update(id, dto);
  }

  @Post(':id/rights')
  @RequirePermissions(Permission.RIGHTS_MANAGE)
  changeRights(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeRightsDto,
  ) {
    return this.rights.changeStatus(actor, id, dto);
  }

  @Post(':id/agreements')
  @RequirePermissions(Permission.RIGHTS_MANAGE)
  createAgreement(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRightsAgreementDto,
  ) {
    return this.rights.createAgreement(actor, id, dto);
  }

  @Patch('agreements/:agreementId')
  @RequirePermissions(Permission.RIGHTS_MANAGE)
  setAgreementStatus(
    @CurrentUser() actor: AuthUser,
    @Param('agreementId', ParseUUIDPipe) agreementId: string,
    @Body() dto: SetAgreementStatusDto,
  ) {
    return this.rights.setAgreementStatus(actor, agreementId, dto.status, dto.reason);
  }
}
