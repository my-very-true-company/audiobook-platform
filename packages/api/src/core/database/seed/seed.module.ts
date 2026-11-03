import { Injectable, Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { appConfig } from 'src/core/config/app-config';
import { User } from 'src/services/users/entities/user.entity';
import { MockSeeder } from './mock-seeder';

/** In mock mode the empty in-memory database is filled on boot. */
@Injectable()
export class SeedOnBoot implements OnApplicationBootstrap {
  private readonly logger = new Logger('Seed');

  constructor(
    private readonly seeder: MockSeeder,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async onApplicationBootstrap() {
    if (!appConfig().isMock) return;
    if ((await this.users.count()) > 0) {
      this.logger.log('mock database already has data — skipping seed');
      return;
    }
    await this.seeder.run();
  }
}

@Module({
  providers: [MockSeeder, SeedOnBoot],
  exports: [MockSeeder],
})
export class SeedModule {}
