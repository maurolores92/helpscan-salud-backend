import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { existsSync, unlinkSync } from 'fs';
import { basename, join } from 'path';
import { Users } from '../users.model';
import { AuditService } from '../../audit/audit.service';
import { AuditAction } from '../../audit/audit.model';
import {
  ensureTenantDirectories,
  resolveSafeStorageFilePath,
  safeEnsureDir,
} from '../../../common/utils/storage-path.util';
import {
  readDecryptedVaultFile,
  writeEncryptedVaultFile,
} from '../../../common/utils/vault-crypto.util';
import { requireTenantCompanyId } from '../../../common/utils/tenant-scope.util';
import {
  decodeSignatureDataUrl,
  encodeSignatureDataUrl,
} from '../helpers/signature-image.codec';

/** Usuario autenticado que opera sobre su propia firma. */
export interface SignatureActor {
  id: number | string;
  companyId?: number | null;
}

const SIGNATURES_FOLDER = 'signatures';

/**
 * Firma manuscrita de cada usuario: un PNG cifrado dentro de la bóveda de su compañía.
 * Solo el propio usuario la crea o cambia; los documentos firmados la estampan con su nombre.
 */
@Injectable()
export class UserSignatureService {
  private readonly logger = new Logger(UserSignatureService.name);

  constructor(
    @InjectModel(Users) private readonly userModel: typeof Users,
    private readonly auditService: AuditService,
  ) {}

  /** Firma del usuario como data URL, o `null` si todavía no cargó una. */
  async getSignatureDataUrl(actor: SignatureActor): Promise<string | null> {
    const png = await this.readSignaturePng(Number(actor.id));
    return png ? encodeSignatureDataUrl(png) : null;
  }

  /** PNG descifrado de la firma, o `null` si el usuario no tiene. */
  async readSignaturePng(userId: number): Promise<Buffer | null> {
    const user = await this.findUser(userId);
    if (!user.signaturePath || !user.companyId) return null;

    const fullPath = resolveSafeStorageFilePath(user.signaturePath);
    if (!existsSync(fullPath)) return null;
    return readDecryptedVaultFile(fullPath, user.companyId);
  }

  async saveSignature(
    actor: SignatureActor,
    dataUrl: string,
  ): Promise<{ signature: string }> {
    const companyId = requireTenantCompanyId(actor);
    const png = decodeSignatureDataUrl(dataUrl);
    const user = await this.findUser(Number(actor.id));
    const previousPath = user.signaturePath;

    const relativePath = this.writeSignatureFile(companyId, user.id, png);
    await user.update({ signaturePath: relativePath });
    this.removeFileQuietly(previousPath);

    await this.auditService.log({
      action: AuditAction.UPDATE,
      entity: 'User',
      entityId: user.id,
      companyId,
      userId: user.id,
      payload: { signature: previousPath ? 'reemplazada' : 'creada' },
      description: `${user.name} ${previousPath ? 'actualizó' : 'registró'} su firma`,
    });

    return { signature: encodeSignatureDataUrl(png) };
  }

  async removeSignature(actor: SignatureActor): Promise<{ signature: null }> {
    const companyId = requireTenantCompanyId(actor);
    const user = await this.findUser(Number(actor.id));
    if (!user.signaturePath) return { signature: null };

    const previousPath = user.signaturePath;
    await user.update({ signaturePath: null });
    this.removeFileQuietly(previousPath);

    await this.auditService.log({
      action: AuditAction.DELETE,
      entity: 'User',
      entityId: user.id,
      companyId,
      userId: user.id,
      payload: { signature: 'eliminada' },
      description: `${user.name} eliminó su firma`,
    });

    return { signature: null };
  }

  private async findUser(userId: number): Promise<Users> {
    const user = await this.userModel.findByPk(userId, {
      attributes: ['id', 'name', 'companyId', 'signaturePath'],
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user;
  }

  /** Guarda bajo `vault/` para que nunca quede expuesta por la ruta pública de imágenes. */
  private writeSignatureFile(
    companyId: number,
    userId: number,
    png: Buffer,
  ): string {
    const { baseDir, vaultDir } = ensureTenantDirectories(companyId);
    const targetDir = join(vaultDir, SIGNATURES_FOLDER);
    safeEnsureDir(targetDir);

    const fileName = `user_${userId}_${Date.now()}.png.enc`;
    writeEncryptedVaultFile(join(targetDir, fileName), png, companyId);
    return `tenancy/${basename(baseDir)}/vault/${SIGNATURES_FOLDER}/${fileName}`;
  }

  private removeFileQuietly(relativePath: string | null): void {
    if (!relativePath) return;
    try {
      const fullPath = resolveSafeStorageFilePath(relativePath);
      if (existsSync(fullPath)) unlinkSync(fullPath);
    } catch (error) {
      this.logger.warn(
        `No se pudo borrar la firma anterior (${relativePath}): ${error}`,
      );
    }
  }
}
