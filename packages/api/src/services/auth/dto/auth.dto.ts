import { IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

export class RequestOtpDto {
  @IsString()
  @MinLength(10)
  @MaxLength(16)
  phone: string;
}

export class VerifyOtpDto {
  @IsString()
  @MinLength(10)
  @MaxLength(16)
  phone: string;

  @IsString()
  @Length(4, 8)
  @Matches(/^[0-9۰-۹]+$/)
  code: string;

  /** only used when the account is created */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  displayName?: string;
}

export class DevLoginDto {
  @IsString()
  userId: string;
}
