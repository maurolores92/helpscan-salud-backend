import { PDFDocument } from 'pdf-lib';
import { buildEncryptedLookingPdf } from '../helpers/testing/encrypted-pdf.fixture';
import { PdfEditingLoaderService } from './pdf-editing-loader.service';
import { PdfUnlockClient } from './pdf-unlock.client';

const buildPdf = async (pageCount: number): Promise<Buffer> => {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index++) pdf.addPage([100, 200]);

  return Buffer.from(await pdf.save());
};

describe('PdfEditingLoaderService', () => {
  let unlockClient: { unlock: jest.Mock };
  let service: PdfEditingLoaderService;

  beforeEach(() => {
    unlockClient = { unlock: jest.fn() };
    service = new PdfEditingLoaderService(
      unlockClient as unknown as PdfUnlockClient,
    );
  });

  it('debe abrir un PDF sin protección sin pedir el desbloqueo', async () => {
    const plain = await buildPdf(3);

    const pdf = await service.load(plain, 'lote.pdf');

    expect(pdf.getPageCount()).toBe(3);
    expect(unlockClient.unlock).not.toHaveBeenCalled();
  });

  it('debe desbloquear un PDF protegido antes de abrirlo', async () => {
    const encrypted = await buildEncryptedLookingPdf();
    unlockClient.unlock.mockResolvedValue(await buildPdf(2));

    const pdf = await service.load(encrypted, 'firmado.pdf');

    expect(unlockClient.unlock).toHaveBeenCalledWith(encrypted, 'firmado.pdf');
    expect(pdf.getPageCount()).toBe(2);
  });

  it('debe devolver el mismo buffer al preparar un PDF sin protección', async () => {
    const plain = await buildPdf(1);

    const prepared = await service.prepare(plain, 'lote.pdf');

    expect(prepared).toBe(plain);
  });

  it('debe propagar los errores que no son de protección', async () => {
    const broken = Buffer.from('no es un pdf');

    const action = service.load(broken, 'roto.pdf');

    await expect(action).rejects.toThrow();
    expect(unlockClient.unlock).not.toHaveBeenCalled();
  });
});
