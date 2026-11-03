import { Global, Module } from '@nestjs/common';
import { AccountController, AdminUsersController } from './users.controller';
import { UsersService } from './users.service';
import { UsersDirectory } from './users-directory.service';

@Global()
@Module({
  controllers: [AccountController, AdminUsersController],
  providers: [UsersService, UsersDirectory],
  exports: [UsersService, UsersDirectory],
})
export class UsersModule {}
