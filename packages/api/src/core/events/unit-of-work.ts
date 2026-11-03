import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, EntityManager, EntityTarget, ObjectLiteral, Repository } from 'typeorm';
import { DomainEvent, DomainEventMap, DomainEventType, domainEvent } from '@nava/domain';
import { DomainEventRecord } from './domain-event.entity';

export interface Tx {
  manager: EntityManager;
  repo<T extends ObjectLiteral>(entity: EntityTarget<T>): Repository<T>;
  emit<T extends DomainEventType>(
    type: T,
    payload: DomainEventMap[T],
    actorId?: string | null,
  ): void;
}

/**
 * Application-layer transaction boundary. Use cases run inside `run()`;
 * domain events raised during the work are persisted in the same transaction
 * and dispatched to subscribers only after commit.
 *
 * sql.js (mock mode) has a single connection, so transactions are serialized.
 */
@Injectable()
export class UnitOfWork {
  private readonly logger = new Logger(UnitOfWork.name);
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly dataSource: DataSource,
    private readonly emitter: EventEmitter2,
  ) {}

  private get serialized(): boolean {
    return this.dataSource.options.type === 'sqljs';
  }

  async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    if (!this.serialized) return this.execute(work);
    const next = this.queue.then(
      () => this.execute(work),
      () => this.execute(work),
    );
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async execute<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    const events: DomainEvent[] = [];
    const result = await this.dataSource.transaction(async (manager) => {
      const tx: Tx = {
        manager,
        repo: (entity) => manager.getRepository(entity),
        emit: (type, payload, actorId = null) => events.push(domainEvent(type, payload, actorId)),
      };
      const value = await work(tx);
      if (events.length) {
        const repo = manager.getRepository(DomainEventRecord);
        await repo.save(
          events.map((e) =>
            repo.create({
              type: e.type,
              payload: e.payload as unknown as Record<string, unknown>,
              actorId: e.actorId,
              occurredAt: e.occurredAt,
            }),
          ),
        );
      }
      return value;
    });
    for (const event of events) this.dispatch(event);
    return result;
  }

  private dispatch(event: DomainEvent) {
    this.emitter.emitAsync(event.type, event).catch((err: Error) => {
      this.logger.error(`handler for ${event.type} failed: ${err.message}`, err.stack);
    });
  }
}
