import { Body, Controller, Param, ParseIntPipe, Post } from '@nestjs/common';
import { Auth } from '../auth/decorators/auth.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { SignDocumentDto } from './dto/sign-document.dto';
import { DocumentSigningService } from './services/document-signing.service';
import type { SignatureActor } from '../users/services/user-signature.service';

@Controller('documents')
export class DocumentSignaturesController {
  constructor(private readonly signingService: DocumentSigningService) {}

  /** Firma el documento con la firma del usuario logueado y lo sella; devuelve el documento firmado. */
  @Post(':id/sign')
  @Auth()
  @RequirePermission('SIGN_DOCUMENT')
  sign(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SignDocumentDto,
    @GetUser() user: SignatureActor,
  ) {
    return this.signingService.sign(id, dto, user);
  }
}
