import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ReleaseMode } from '@nava/domain';

class ReleaseScheduleDto {
  @IsIn(['weekly', 'manual']) cadence: 'weekly' | 'manual';
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(6) weekday?: number;
}

export class UpdateEditionDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MaxLength(3000) summary?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @IsString({ each: true }) tags?: string[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) plannedEpisodeCount?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) estimatedDurationSec?: number;
  @IsOptional() @IsDateString() productionDeadline?: string;
  @IsOptional() @ValidateNested() @Type(() => ReleaseScheduleDto) releaseSchedule?: ReleaseScheduleDto;
  @IsOptional() @IsUUID() qualityReviewerId?: string;
  @IsOptional() @IsEnum(ReleaseMode) releaseMode?: ReleaseMode;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) minEpisodesForRelease?: number;
  @IsOptional() @IsBoolean() downloadsEnabled?: boolean;
}

export class PricingDto {
  /** IRR */
  @Type(() => Number) @IsInt() @Min(0) priceAmount: number;
  @Type(() => Number) @IsInt() @Min(0) freePreviewEpisodes: number;
  @IsBoolean() purchasable: boolean;
}

export class ReasonDto {
  @IsString() @MinLength(3) @MaxLength(2000) reason: string;
}

export class RemoveNarratorDto extends ReasonDto {
  @IsUUID() userId: string;
}
