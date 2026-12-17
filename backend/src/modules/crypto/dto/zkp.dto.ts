import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import type { Groth16Proof } from '../zk-snark-verifier.service';

export class Groth16ProofDto implements Groth16Proof {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(2)
  @IsString({ each: true })
  pi_a!: string[];

  @ApiProperty({
    type: 'array',
    items: { type: 'array', items: { type: 'string' } },
  })
  @IsArray()
  @ArrayMinSize(2)
  @IsArray({ each: true })
  pi_b!: string[][];

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(2)
  @IsString({ each: true })
  pi_c!: string[];

  @ApiProperty({ enum: ['groth16'] })
  @IsIn(['groth16'])
  protocol!: 'groth16';

  @ApiProperty({ enum: ['bn128'] })
  @IsIn(['bn128'])
  curve!: 'bn128';
}

export class VerifyGroth16ZkpDto {
  @ApiPropertyOptional({
    description: 'Authenticated user ID (resolved from JWT when omitted)',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  userId?: string;

  @ApiProperty({ description: 'Challenge identifier' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  challengeId!: string;

  @ApiProperty({ type: Groth16ProofDto })
  @ValidateNested()
  @Type(() => Groth16ProofDto)
  proof!: Groth16ProofDto;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  publicSignals!: string[];
}
