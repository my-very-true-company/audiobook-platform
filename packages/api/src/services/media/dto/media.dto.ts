import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { UploadPurpose } from '../entities/media.entities';

export class CreateUploadDto {
  @IsEnum(UploadPurpose) purpose: UploadPurpose;
  @IsOptional() @IsUUID() contextId?: string;
  @IsString() @MaxLength(255) filename: string;
  @Type(() => Number) @IsInt() @Min(1) totalBytes: number;
  /** purpose-specific data, e.g. { revisionReason } for a published episode */
  @IsOptional() @IsObject() context?: Record<string, unknown>;
}

export class GrantQueryDto {
  @IsOptional() @IsIn(['hq', 'lq']) quality?: 'hq' | 'lq';
}
