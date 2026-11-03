import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const start = Date.now();
    res.on('finish', () => {
      const { method, originalUrl } = req;
      console.log(
        `[${new Date().toISOString()}] ${method} ${originalUrl} ${res.statusCode} - ${Date.now() - start}ms`,
      );
    });
    next();
  }
}
