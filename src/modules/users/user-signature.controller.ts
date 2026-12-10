import { Body, Controller, Delete, Get, Put } from '@nestjs/common';
import { Auth } from '../auth/decorators/auth.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { UpdateSignatureDto } from './dto/update-signature.dto';
import { UserSignatureService } from './services/user-signature.service';
import type { SignatureActor } from './services/user-signature.service';

/**
 * Firma del usuario autenticado. Solo se opera sobre la propia firma:
 * nadie (ni un administrador) puede cargar la firma de otra persona.
 */
@Controller('users/me/signature')
export class UserSignatureController {
  constructor(private readonly signatureService: UserSignatureService) {}

  @Get()
  @Auth()
  async getMine(@GetUser() user: SignatureActor) {
    return { signature: await this.signatureService.getSignatureDataUrl(user) };
  }

  @Put()
  @Auth()
  saveMine(@Body() dto: UpdateSignatureDto, @GetUser() user: SignatureActor) {
    if (!dto.signature) return this.signatureService.removeSignature(user);
    return this.signatureService.saveSignature(user, dto.signature);
  }

  @Delete()
  @Auth()
  removeMine(@GetUser() user: SignatureActor) {
    return this.signatureService.removeSignature(user);
  }
}
