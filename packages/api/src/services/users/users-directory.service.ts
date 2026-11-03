import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { PublicUser, publicUser } from 'src/shared/utils/presenters';

/** Batch lookup of public user cards (avoids N+1 in read models). */
@Injectable()
export class UsersDirectory {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async map(ids: Iterable<string | null | undefined>): Promise<Map<string, PublicUser>> {
    const unique = [...new Set([...ids].filter((x): x is string => !!x))];
    if (!unique.length) return new Map();
    const rows = await this.users.find({
      where: { id: In(unique) },
      select: { id: true, displayName: true, narratorStatus: true, avatarAssetId: true },
    });
    return new Map(rows.map((u) => [u.id, publicUser(u)]));
  }

  async one(id: string): Promise<PublicUser | null> {
    return (await this.map([id])).get(id) ?? null;
  }
}
