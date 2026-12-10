import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { UserSignatureService } from './user-signature.service';
import { encodeSignatureDataUrl } from '../helpers/signature-image.codec';
import { resolveSafeStorageFilePath } from '../../../common/utils/storage-path.util';
import { isEncryptedVaultBuffer } from '../../../common/utils/vault-crypto.util';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const signaturePng = Buffer.concat([PNG_MAGIC, Buffer.from('trazo-de-firma')]);
const actor = { id: 7, companyId: 3, name: 'Ana' };

const createService = () => {
  const user: any = { id: 7, name: 'Ana', companyId: 3, signaturePath: null };
  user.update = jest.fn(async (changes: any) => Object.assign(user, changes));
  const userModel = { findByPk: jest.fn().mockResolvedValue(user) };
  const auditService = { log: jest.fn().mockResolvedValue(undefined) };
  const service = new UserSignatureService(
    userModel as any,
    auditService as any,
  );
  return { service, user, auditService };
};

describe('UserSignatureService', () => {
  const previousRoot = process.env.STORAGE_ROOT_PATH;
  let storageRoot: string;

  beforeEach(() => {
    storageRoot = mkdtempSync(join(tmpdir(), 'signature-spec-'));
    process.env.STORAGE_ROOT_PATH = storageRoot;
  });

  afterEach(() => {
    process.env.STORAGE_ROOT_PATH = previousRoot;
    rmSync(storageRoot, { recursive: true, force: true });
  });

  it('debe guardar la firma cifrada dentro de la bóveda de la compañía', async () => {
    const { service, user } = createService();

    await service.saveSignature(actor, encodeSignatureDataUrl(signaturePng));

    expect(user.signaturePath).toMatch(
      /^tenancy\/company_3[^/]*\/vault\/signatures\//,
    );
    const stored = readFileSync(resolveSafeStorageFilePath(user.signaturePath));
    expect(isEncryptedVaultBuffer(stored)).toBe(true);
  });

  it('debe devolver la misma firma que se guardó', async () => {
    const { service } = createService();
    await service.saveSignature(actor, encodeSignatureDataUrl(signaturePng));

    const png = await service.readSignaturePng(actor.id);

    expect(png?.equals(signaturePng)).toBe(true);
  });

  it('debe eliminar la firma y registrar la auditoría', async () => {
    const { service, user, auditService } = createService();
    await service.saveSignature(actor, encodeSignatureDataUrl(signaturePng));

    await service.removeSignature(actor);

    expect(user.signaturePath).toBeNull();
    expect(await service.readSignaturePng(actor.id)).toBeNull();
    expect(auditService.log).toHaveBeenLastCalledWith(
      expect.objectContaining({ entity: 'User', entityId: 7, companyId: 3 }),
    );
  });

  it('debe rechazar a un usuario sin compañía asignada', async () => {
    const { service } = createService();

    const act = service.saveSignature(
      { id: 1, companyId: null },
      encodeSignatureDataUrl(signaturePng),
    );

    await expect(act).rejects.toThrow('no posee una compañía asignada');
  });
});
