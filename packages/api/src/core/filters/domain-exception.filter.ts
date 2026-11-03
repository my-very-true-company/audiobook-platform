import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { EntityNotFoundError, QueryFailedError } from 'typeorm';
import { DomainError, DomainErrorKind } from '@nava/domain';

const STATUS: Record<DomainErrorKind, number> = {
  INVARIANT: HttpStatus.UNPROCESSABLE_ENTITY,
  INVALID_TRANSITION: HttpStatus.CONFLICT,
  CONFLICT: HttpStatus.CONFLICT,
  FORBIDDEN: HttpStatus.FORBIDDEN,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  VALIDATION: HttpStatus.BAD_REQUEST,
};

/** Maps domain rule violations to HTTP. The `code` is stable for the frontend. */
@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const status = STATUS[error.kind] ?? HttpStatus.BAD_REQUEST;
    res.status(status).json({
      statusCode: status,
      code: error.code,
      message: error.message,
      details: error.details ?? null,
    });
  }
}

/** `findOneOrFail` misses are plain 404s. */
@Catch(EntityNotFoundError)
export class EntityNotFoundFilter implements ExceptionFilter {
  catch(_error: EntityNotFoundError, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(HttpStatus.NOT_FOUND)
      .json({ statusCode: HttpStatus.NOT_FOUND, code: 'not_found', message: 'not found' });
  }
}

/** Unique-constraint races (e.g. double-click support) become 409 instead of 500. */
@Catch(QueryFailedError)
export class UniqueViolationFilter implements ExceptionFilter {
  catch(error: QueryFailedError & { code?: string }, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const unique = error.code === '23505' || /UNIQUE constraint failed/i.test(error.message);
    const status = unique ? HttpStatus.CONFLICT : HttpStatus.INTERNAL_SERVER_ERROR;
    res.status(status).json({
      statusCode: status,
      code: unique ? 'conflict.duplicate' : 'database.error',
      message: unique ? 'this action was already performed' : 'database error',
    });
  }
}
