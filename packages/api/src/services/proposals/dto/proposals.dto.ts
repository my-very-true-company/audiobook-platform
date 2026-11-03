import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ProposalVoteValue } from '@nava/domain';
import type { ProposalApproach } from '@nava/domain';

export class CreateProposalDto {
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsString() @MinLength(20) @MaxLength(2000) description: string;
  @IsOptional() @IsObject() approach?: ProposalApproach;
  @IsOptional() @IsObject() optionChoices?: Record<string, string>;
  @IsOptional() @IsArray() @ArrayMaxSize(6) @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsUUID() sampleAssetId?: string;
}

export class ProposalVoteDto {
  @IsEnum(ProposalVoteValue) value: ProposalVoteValue;
}

export class ListProposalsQueryDto {
  @IsOptional() @IsIn(['top', 'new']) sort?: 'top' | 'new';
  @IsOptional() @IsString() limit?: string;
}
