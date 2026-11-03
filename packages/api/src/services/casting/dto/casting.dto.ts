import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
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
  ValidateNested,
} from 'class-validator';
import { TechnicalCheck } from '@nava/domain';
import type { SelectionScoringConfig } from '@nava/domain';
import { CreateProposalDto } from 'src/services/proposals/dto/proposals.dto';

export class OpenCallDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(10) slots: number;
  @IsOptional() @IsDateString() opensAt?: string;
  @IsDateString() closesAt: string;
  @IsOptional() @IsDateString() resultsExpectedAt?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10) maxSupportsPerUser?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(10) auditionMinSec?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(10) auditionMaxSec?: number;
  @IsOptional() @IsBoolean() allowReapplyAfterWithdraw?: boolean;
  @IsOptional() @IsString() @MaxLength(5000) auditionText?: string;
  @IsOptional() @IsString() @MaxLength(120) auditionTextRef?: string;
  @IsOptional() @IsObject() scoringConfig?: SelectionScoringConfig;
}

export class ReopenCallDto {
  @IsDateString() closesAt: string;
}

class MarkerDto {
  @IsString() @MaxLength(60) label: string;
  @Type(() => Number) @IsInt() @Min(0) atSec: number;
}

export class ApplyDto {
  @ValidateNested() @Type(() => CreateProposalDto) proposal: CreateProposalDto;
  @IsString() @MinLength(10) @MaxLength(300) pitch: string;
  @IsUUID() auditionAssetId: string;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => MarkerDto) auditionMarkers?: MarkerDto[];
  @IsOptional() @IsString() @MaxLength(200) availabilityNote?: string;
}

export class TechnicalCheckDto {
  @IsEnum(TechnicalCheck) result: TechnicalCheck;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class ApplicationDecisionDto {
  @IsIn(['shortlist', 'unshortlist', 'reject']) action: 'shortlist' | 'unshortlist' | 'reject';
  @IsOptional() @IsString() @MaxLength(2000) feedback?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(1) availabilityScore?: number;
}

export class EvaluationDto {
  @IsObject() scores: Record<string, number>;
  @Type(() => Number) @IsNumber() @Min(0) @Max(10) overall: number;
  @IsOptional() @IsString() @MaxLength(3000) notes?: string;
}

class PickDto {
  @IsUUID() applicationId: string;
  @IsString() @MinLength(1) @MaxLength(120) role: string;
  @IsString() @MaxLength(1000) rationale: string;
}

export class FinalizeSelectionDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PickDto) picks: PickDto[];
  @IsOptional() @IsString() @MaxLength(2000) overrideReason?: string;
  @IsOptional() @IsString() @MaxLength(2000) publicSummary?: string;
  @IsOptional() @IsString() @MaxLength(2000) publicNote?: string;
  /** default feedback for applications that were not selected */
  @IsOptional() @IsString() @MaxLength(2000) defaultFeedback?: string;
}
