import { ForbiddenException } from '@nestjs/common';
import { Op } from 'sequelize';
import { AuditAction } from '../audit.model';
import { AuditQueryService } from './audit-query.service';
import { AuditTimelineService } from './audit-timeline.service';

const companyAdmin = {
  id: 12,
  role: 'company_admin',
  isAdmin: true,
  companyId: 7,
};
const superAdmin = { id: 1, role: 'superadmin', username: 'superadmin' };

const buildModel = () => ({
  findAndCountAll: jest.fn().mockResolvedValue({ rows: [], count: 0 }),
  sequelize: { getDialect: () => 'postgres' },
});

const andClausesOf = (mock: jest.Mock) => mock.mock.calls[0][0].where[Op.and];

describe('AuditQueryService — filtros nuevos', () => {
  it('debe aplicar paciente, expediente, usuario y rango de fechas dentro del tenant', async () => {
    const model = buildModel();
    const service = new AuditQueryService(model as any);

    await service.findAll(
      {
        patientId: 5,
        caseFileId: 8,
        userId: 3,
        dateFrom: '2026-12-01T03:00:00.000Z',
        dateTo: '2026-12-02T02:59:59.999Z',
      },
      companyAdmin,
    );

    const clauses = andClausesOf(model.findAndCountAll);
    expect(clauses).toContainEqual({ companyId: 7 });
    expect(clauses).toContainEqual({ patientId: 5 });
    expect(clauses).toContainEqual({ caseFileId: 8 });
    expect(clauses).toContainEqual({ userId: 3 });
    expect(clauses).toContainEqual({
      createdAt: { [Op.gte]: new Date('2026-12-01T03:00:00.000Z') },
    });
    expect(clauses).toContainEqual({
      createdAt: { [Op.lte]: new Date('2026-12-02T02:59:59.999Z') },
    });
  });

  it('debe expandir varios módulos a sus alias históricos', async () => {
    const model = buildModel();
    const service = new AuditQueryService(model as any);

    await service.findAll({ entities: ['Patient', 'CaseFile'] }, companyAdmin);

    expect(andClausesOf(model.findAndCountAll)).toContainEqual({
      entity: { [Op.in]: ['Patient', 'patients', 'patient', 'CaseFile'] },
    });
  });

  it('debe devolver una lista vacía si un tenant pide un módulo de plataforma junto a otros', async () => {
    const model = buildModel();
    const service = new AuditQueryService(model as any);

    const result = await service.findAll(
      { entities: ['Patient', 'Plan'] },
      companyAdmin,
    );

    expect(result.total).toBe(0);
    expect(model.findAndCountAll).not.toHaveBeenCalled();
  });
});

describe('AuditTimelineService', () => {
  it('debe limitar el historial del paciente a la compañía y ocultar las consultas por defecto', async () => {
    const model = buildModel();
    const service = new AuditTimelineService(model as any);

    await service.findPatientHistory(5, {}, companyAdmin);

    const clauses = andClausesOf(model.findAndCountAll);
    expect(clauses).toContainEqual({ companyId: 7 });
    expect(clauses).toContainEqual({ patientId: 5 });
    expect(clauses).toContainEqual({ action: { [Op.ne]: AuditAction.READ } });
  });

  it('debe incluir las consultas cuando se piden', async () => {
    const model = buildModel();
    const service = new AuditTimelineService(model as any);

    await service.findCaseFileHistory(8, { includeReads: true }, companyAdmin);

    const clauses = andClausesOf(model.findAndCountAll);
    expect(clauses).toContainEqual({ caseFileId: 8 });
    expect(clauses).not.toContainEqual({
      action: { [Op.ne]: AuditAction.READ },
    });
  });

  it('debe rechazar al Super Admin porque no audita datos clínicos', async () => {
    const service = new AuditTimelineService(buildModel() as any);

    const request = service.findPatientHistory(5, {}, superAdmin);

    await expect(request).rejects.toThrow(ForbiddenException);
  });
});
