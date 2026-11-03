import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BookRequestStatus } from '@nava/domain';
import { DimensionVoteDto } from 'src/services/directions/dto/directions.dto';
import { PageQueryDto } from 'src/shared/utils/pagination';

/** "من هم این کتاب را می‌خواهم" — with optional preferences and an optional own proposal. */
export class SupportBookDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => DimensionVoteDto)
  preferences?: DimensionVoteDto[];

  @IsOptional()
  @IsString()
  @MinLength(20)
  @MaxLength(2000)
  proposal?: string;
}

export class ListRequestsQueryDto extends PageQueryDto {
  @IsOptional() @IsEnum(BookRequestStatus) status?: BookRequestStatus;
  @IsOptional() @IsIn(['demand', 'new', 'progress']) sort?: 'demand' | 'new' | 'progress';
}

export class SetTargetDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000) target: number;
}

export class CloseRequestDto {
  @IsString() @MinLength(3) reason: string;
}
