import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ReviewDecision } from '@nava/domain';

export class PlannedEpisodeDto {
  @Type(() => Number) @IsInt() @Min(1) number: number;
  @IsString() @MinLength(1) @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(200) sourceLabel?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsDateString() scheduledPublishAt?: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) assignedNarratorIds?: string[];
}

export class PlanEpisodesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => PlannedEpisodeDto)
  episodes: PlannedEpisodeDto[];
}

class MarkerDto {
  @Type(() => Number) @IsInt() @Min(0) atSec: number;
  @IsString() @MaxLength(120) label: string;
}

/** Narrator-editable chapter info ("اطلاعات فصل"). */
export class EpisodeInfoDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) title?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => MarkerDto) markers?: MarkerDto[];
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) coNarratorIds?: string[];
}

export class ReviewDto {
  @IsEnum(ReviewDecision) decision: ReviewDecision;
  @IsOptional() @IsString() @MaxLength(3000) feedback?: string;
  @IsOptional() @IsDateString() scheduledPublishAt?: string;
}

export class MessageDto {
  @IsString() @MinLength(1) @MaxLength(3000) body: string;
  @IsOptional() @IsUUID() episodeId?: string;
}

export class EpisodeAdminDto {
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsDateString() scheduledPublishAt?: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) assignedNarratorIds?: string[];
}
