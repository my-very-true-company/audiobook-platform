import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class DimensionVoteDto {
  @IsString() @MaxLength(40) dimensionKey: string;
  @IsString() @MaxLength(40) optionKey: string;
}

export class CastVotesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => DimensionVoteDto)
  votes: DimensionVoteDto[];
}

export class StartDirectionDto {
  @IsDateString() closesAt: string;
  /** required when the demand target has not been reached */
  @IsOptional() @IsString() @MaxLength(2000) overrideReason?: string;
  @IsOptional() @IsString() @MaxLength(1000) publicNote?: string;
}

export class BriefItemDto {
  @IsString() @MaxLength(40) dimensionKey: string;
  @IsString() @MaxLength(80) label: string;
  @IsString() @MinLength(1) @MaxLength(300) value: string;
  @IsOptional() @IsArray() @IsString({ each: true }) optionKeys?: string[];
}

export class FinalizeDirectionDto {
  @IsString() @MinLength(3) @MaxLength(2000) summary: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BriefItemDto)
  items: BriefItemDto[];

  @IsOptional() @IsUUID() selectedProposalId?: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) includedProposalIds?: string[];

  /** the edition created from this brief */
  @IsString() @MinLength(3) @MaxLength(120) editionTitle: string;
  @IsOptional() @IsString() @MaxLength(2000) editionSummary?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @IsString({ each: true }) editionTags?: string[];
  @IsOptional() @IsString() @MaxLength(1000) publicNote?: string;
}

export class ReferenceSampleDto {
  @IsString() @MaxLength(120) title: string;
  @IsOptional() @IsString() @MaxLength(200) description?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) durationSec?: number;
}
