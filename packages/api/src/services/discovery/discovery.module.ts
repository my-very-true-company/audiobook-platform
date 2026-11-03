import { Controller, Get, Global, Module, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { DiscoveryService, SearchTab } from './discovery.service';

const list = (v?: string) => (v ? v.split(',').filter(Boolean) : undefined);

@ApiTags('discovery')
@Controller()
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Public()
  @Get('home')
  home(@CurrentUser() user?: AuthUser) {
    return this.discovery.home(user?.id ?? null);
  }

  @Public()
  @Get('stats')
  stats() {
    return this.discovery.stats();
  }

  @Public()
  @Get('trending')
  trending(@CurrentUser() user?: AuthUser) {
    return this.discovery.trending(user?.id ?? null, 12);
  }

  @Public()
  @Get('projects')
  projects(@CurrentUser() user?: AuthUser) {
    return this.discovery.activeProjects(user?.id ?? null, 24);
  }

  @Public()
  @Get('search')
  search(
    @Query('q') q?: string,
    @Query('tab') tab?: SearchTab,
    @Query('status') status?: string,
    @Query('genre') genre?: string,
    @Query('style') style?: string,
    @Query('sort') sort?: 'demand' | 'rating' | 'new',
    @CurrentUser() user?: AuthUser,
  ) {
    return this.discovery.search({ q, tab, status: list(status), genre: list(genre), style: list(style), sort }, user?.id ?? null);
  }

  @Public()
  @Get('books/:id')
  book(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.discovery.bookPage(id, user?.id ?? null);
  }
}

@Global()
@Module({
  controllers: [DiscoveryController],
  providers: [DiscoveryService],
  exports: [DiscoveryService],
})
export class DiscoveryModule {}
