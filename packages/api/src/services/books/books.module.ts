import { Global, Module } from '@nestjs/common';
import { AdminBooksController } from './books.controller';
import { BooksService } from './books.service';
import { RightsService } from './rights.service';

@Global()
@Module({
  controllers: [AdminBooksController],
  providers: [BooksService, RightsService],
  exports: [BooksService, RightsService],
})
export class BooksModule {}
