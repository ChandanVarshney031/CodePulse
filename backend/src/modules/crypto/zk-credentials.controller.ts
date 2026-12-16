import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ZkDeveloperCredentialsService,
  MintZkCredentialDto,
  ZkCredentialType,
} from './zk-developer-credentials.service';
import { Groth16Proof } from './zkp-verifier.service';

@ApiTags('zk-credentials')
@Controller('zk-credentials')
export class ZkCredentialsController {
  constructor(private readonly zkCredentialsService: ZkDeveloperCredentialsService) {}

  @Post('mint')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify client Groth16 proof and mint a tamper-proof cryptographic credential badge' })
  mintBadge(@Body() dto: MintZkCredentialDto) {
    return this.zkCredentialsService.mintCredentialBadge(dto);
  }

  @Post('verify')
  @ApiOperation({ summary: 'Public verification endpoint verifying Groth16 ZK proof without revealing private inputs' })
  verifyProof(
    @Body()
    body: {
      proof: Groth16Proof;
      publicSignals: string[];
      credentialType: ZkCredentialType;
    },
  ) {
    return this.zkCredentialsService.verifyCredentialProof(
      body.proof,
      body.publicSignals,
      body.credentialType,
    );
  }

  @Get('badges/:badgeId')
  @ApiOperation({ summary: 'Retrieve public verifiable ZK credential badge by ID' })
  getBadge(@Param('badgeId') badgeId: string) {
    return this.zkCredentialsService.getBadge(badgeId);
  }

  @Get('badges/:badgeId/solidity-calldata')
  @ApiOperation({ summary: 'Retrieve EVM Solidity calldata for on-chain smart contract verification' })
  getSolidityCalldata(@Param('badgeId') badgeId: string) {
    const badge = this.zkCredentialsService.getBadge(badgeId);
    return {
      badgeId: badge.badgeId,
      contractAddress: badge.onChainContractAddress,
      calldata: badge.solidityCalldata,
    };
  }

  @Get('circuits')
  @ApiOperation({ summary: 'List available Circom zero-knowledge statement circuits and threshold definitions' })
  getAvailableCircuits() {
    return {
      circuits: [
        {
          id: 'elo_threshold',
          statement: 'User possesses a verified CodePulse Diamond Tier rating (>1800 ELO)',
          protocol: 'Groth16',
          curve: 'BN128',
          publicSignals: ['minEloThreshold', 'identityCommitment', 'nullifierHash'],
          shieldedInputs: ['userElo', 'userSecret', 'identityNullifier'],
        },
        {
          id: 'oss_commit_threshold',
          statement: 'User authored >50 commits to a verified high-impact open-source repository',
          protocol: 'Groth16',
          curve: 'BN128',
          publicSignals: ['minCommitThreshold', 'repoMerkleRoot', 'developerCommitment', 'nullifierHash'],
          shieldedInputs: ['commitCount', 'developerSecret', 'repoIdHash', 'authSignatureSalt'],
        },
      ],
    };
  }
}
