import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
} from 'class-validator';
import { UserRole, UserStatus } from '@nava/domain';
import { PageQueryDto } from 'src/shared/utils/pagination';

export class UpdateAccountDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  displayName?: string;
}

export class UpdatePreferencesDto {
  @IsOptional() @IsBoolean() autoplayNext?: boolean;
  @IsOptional() @IsBoolean() resumeAcrossDevices?: boolean;
  @IsOptional() @IsBoolean() downloadOnWifiOnly?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([80, 100, 120, 150, 200])
  defaultSpeedPercent?: number;
}

export class UpdateNarratorProfileDto {
  @IsOptional() @IsString() @MaxLength(2000) bio?: string;
  @IsOptional() @IsString() @MaxLength(120) headline?: string;
  @IsOptional() @IsString() @MaxLength(60) city?: string;
  @IsOptional() @IsString() @MaxLength(3000) experience?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsUUID()
  voiceSampleAssetId?: string;
}

export class AdminUsersQueryDto extends PageQueryDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsEnum(UserRole) role?: UserRole;
  @IsOptional() @IsString() narratorStatus?: string;
}

export class SetRolesDto {
  @IsArray()
  @IsEnum(UserRole, { each: true })
  roles: UserRole[];
}

export class SetUserStatusDto {
  @IsEnum(UserStatus)
  status: UserStatus;

  @IsString()
  @MinLength(3)
  reason: string;
}

export class NarratorDecisionDto {
  @IsBoolean()
  approve: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class SetNarratorFlagsDto {
  @IsOptional() @IsBoolean() identityVerified?: boolean;
  @IsOptional() @IsBoolean() platformVerified?: boolean;
}

export class SpeedDto {
  @Type(() => Number) @IsInt() @Min(50) @Max(300) value: number;
}
