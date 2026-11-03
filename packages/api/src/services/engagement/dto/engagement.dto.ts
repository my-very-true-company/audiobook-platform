import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CommentTarget, FollowTarget } from '@nava/domain';

export class RateDto {
  @Type(() => Number) @IsNumber() @Min(1) @Max(5) score: number;
  @IsOptional() @IsObject() criteria?: Record<string, number>;
  @IsOptional() @IsString() @MaxLength(3000) review?: string;
}

export class CommentDto {
  @IsString() @MinLength(1) @MaxLength(2000) body: string;
  @IsOptional() @IsUUID() parentId?: string;
}

export class ProgressDto {
  @IsUUID() episodeId: string;
  @Type(() => Number) @IsInt() @Min(0) positionSec: number;
  /** seconds actually listened since the last report (capped server-side) */
  @Type(() => Number) @IsInt() @Min(0) @Max(3600) listenedSec: number;
  @IsOptional() @IsBoolean() completed?: boolean;
}

export class BookmarkDto {
  @IsUUID() episodeId: string;
  @Type(() => Number) @IsInt() @Min(0) positionSec: number;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class FollowDto {
  @IsEnum(FollowTarget) targetType: FollowTarget;
  @IsUUID() targetId: string;
}

export class CommentTargetParams {
  @IsEnum(CommentTarget) target: CommentTarget;
  @IsUUID() targetId: string;
}
