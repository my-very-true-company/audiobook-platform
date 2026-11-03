import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { BookAvailability, RightsAgreementStatus, RightsAgreementType, RightsStatus } from '@nava/domain';
import { PageQueryDto } from 'src/shared/utils/pagination';
import { RightsHolderType } from '../entities/rights.entities';

export class CreateBookDto {
  @IsString() @MinLength(1) @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(200) originalTitle?: string;
  @IsString() @MinLength(1) @MaxLength(160) author: string;
  @IsOptional() @IsString() @MaxLength(160) translator?: string;
  @IsOptional() @IsString() @MaxLength(160) publisher?: string;
  @IsOptional() @Type(() => Number) @IsInt() firstPublishedYear?: number;
  @IsOptional() @Type(() => Number) @IsInt() localPublishedYear?: number;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsString() @MaxLength(500) coverUrl?: string;
  /** image asset from `POST /media/images` (kind=book_cover) */
  @IsOptional() @IsUUID() coverAssetId?: string;
  @IsOptional() @IsString() @MaxLength(30) coverTone?: string;
  @IsOptional() @IsString() @MaxLength(20) isbn?: string;
  @IsOptional() @IsObject() externalIds?: Record<string, string>;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) genres?: string[];
  @IsOptional() @IsString() @MaxLength(10) language?: string;
}

export class UpdateBookDto extends CreateBookDto {
  @IsOptional() @IsString() declare title: string;
  @IsOptional() @IsString() declare author: string;
  @IsOptional() @IsEnum(BookAvailability) availability?: BookAvailability;
}

export class ChangeRightsDto {
  @IsEnum(RightsStatus) status: RightsStatus;
  @IsString() @MinLength(3) @MaxLength(2000) reason: string;
  /** shown to listeners when the book can't be produced */
  @IsOptional() @IsString() @MaxLength(2000) publicNote?: string;
}

export class CreateRightsAgreementDto {
  @IsEnum(RightsAgreementType) type: RightsAgreementType;
  @IsOptional() @IsUUID() rightsHolderId?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsBoolean() allowsAudioProduction?: boolean;
  @IsOptional() @IsBoolean() allowsSale?: boolean;
  @IsOptional() @IsBoolean() allowsDownload?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) maxEditions?: number;
  @IsOptional() @IsString() @MaxLength(200) documentRef?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class SetAgreementStatusDto {
  @IsEnum(RightsAgreementStatus) status: RightsAgreementStatus;
  @IsString() @MinLength(3) reason: string;
}

export class CreateRightsHolderDto {
  @IsString() @MinLength(2) @MaxLength(160) name: string;
  @IsEnum(RightsHolderType) type: RightsHolderType;
  @IsOptional() @IsString() @MaxLength(200) contact?: string;
}

export class AdminBooksQueryDto extends PageQueryDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsEnum(RightsStatus) rightsStatus?: RightsStatus;
}
