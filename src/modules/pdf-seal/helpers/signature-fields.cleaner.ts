import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFObject,
  PDFRef,
} from 'pdf-lib';

const resolveDict = (pdf: PDFDocument, value: unknown): PDFDict | undefined => {
  const resolved = value instanceof PDFRef ? pdf.context.lookup(value) : value;
  return resolved instanceof PDFDict ? resolved : undefined;
};

/** Un campo (o su widget) de tipo firma: `/FT /Sig` propio o heredado del campo padre. */
const isSignatureField = (
  pdf: PDFDocument,
  dict: PDFDict | undefined,
): boolean => {
  if (!dict) return false;
  if (dict.get(PDFName.of('FT')) === PDFName.of('Sig')) return true;
  return (
    resolveDict(pdf, dict.get(PDFName.of('Parent')))?.get(PDFName.of('FT')) ===
    PDFName.of('Sig')
  );
};

/**
 * Borra del archivo el campo y su valor (`/V`, el diccionario con /ByteRange y /Contents):
 * pdf-lib guarda también los objetos sin referencias, y un /ByteRange viejo confundiría al sellado.
 */
const deleteSignatureObjects = (pdf: PDFDocument, entry: PDFObject): void => {
  const dict = resolveDict(pdf, entry);
  const value = dict?.get(PDFName.of('V'));
  if (value instanceof PDFRef) pdf.context.delete(value);
  if (entry instanceof PDFRef) pdf.context.delete(entry);
};

const withoutSignatureEntries = (
  pdf: PDFDocument,
  array: PDFArray,
): PDFArray => {
  const kept: PDFObject[] = [];
  for (const entry of array.asArray()) {
    // Widget ya borrado junto con su campo (campo y widget fusionados en un solo objeto).
    if (entry instanceof PDFRef && !pdf.context.lookup(entry)) continue;
    if (isSignatureField(pdf, resolveDict(pdf, entry))) {
      deleteSignatureObjects(pdf, entry);
      continue;
    }
    kept.push(entry);
  }
  return pdf.context.obj(kept);
};

/**
 * Quita las firmas previas (campos `/Sig` y sus widgets). Al volver a guardar el PDF
 * esas firmas ya dejaron de ser válidas; conservarlas mostraría firmas "rotas" junto al sello nuevo.
 */
export const removeExistingSignatureFields = (pdf: PDFDocument): void => {
  const acroForm = pdf.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const fields = acroForm?.lookupMaybe(PDFName.of('Fields'), PDFArray);
  // Primero los campos (mientras sus widgets siguen accesibles para detectar el tipo).
  if (acroForm && fields) {
    acroForm.set(PDFName.of('Fields'), withoutSignatureEntries(pdf, fields));
    acroForm.delete(PDFName.of('SigFlags'));
  }

  for (const page of pdf.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (annots)
      page.node.set(PDFName.of('Annots'), withoutSignatureEntries(pdf, annots));
  }
};
