import { describe, expect, it, vi } from 'vitest';
import type { DbExecutor } from '../db/executor';
import { Company } from '../entities/company';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { PipelineStage } from '../entities/pipeline-stage';
import { createOpportunity, updateOpportunity } from './opportunity.service';
import { createPerson, updatePerson } from './person.service';

vi.mock('./activity.service', () => ({ logActivity: vi.fn() }));

const workspaceId = 'workspace';
const actorId = 'actor';
const companyId = 'company';
const contactId = 'person';
const opportunityId = 'opportunity';
const stage = { id: 'stage', isWon: false, isLost: false };

function database() {
  const companyLookup = vi.fn().mockResolvedValue({ id: companyId, workspaceId });
  const contactLookup = vi.fn().mockResolvedValue({ id: contactId, workspaceId, companyId });
  const personSave = vi.fn(async (person: Partial<Person>) => ({ id: contactId, ...person }));
  const opportunitySave = vi.fn(async (deal: Partial<Opportunity>) => ({ id: opportunityId, ...deal }));
  const repositories = new Map<unknown, object>([
    [Company, { findOneBy: companyLookup }],
    [Person, { findOneBy: contactLookup, create: (person: Partial<Person>) => person, save: personSave }],
    [Opportunity, {
      createQueryBuilder: () => ({
        innerJoinAndSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        setLock: vi.fn().mockReturnThis(),
        getOne: vi.fn().mockResolvedValue({ id: opportunityId, workspaceId, stage, stageId: stage.id, companyId, contactId }),
      }),
      findOne: vi.fn().mockResolvedValue(null),
      create: (deal: Partial<Opportunity>) => deal,
      save: opportunitySave,
    }],
    [PipelineStage, { findOneBy: vi.fn().mockResolvedValue(stage) }],
  ]);
  const manager = { getRepository: (entity: unknown) => repositories.get(entity), query: vi.fn().mockResolvedValue([]) };
  const db = { transaction: (work: (em: typeof manager) => unknown) => work(manager) } as unknown as DbExecutor;
  return { db, companyLookup, contactLookup, personSave, opportunitySave };
}

describe('工作区关联校验', () => {
  it('创建和更新联系人时按工作区查询关联公司', async () => {
    const { db, companyLookup, personSave } = database();
    await createPerson(db, workspaceId, { firstName: 'Test', companyId }, actorId);
    await updatePerson(db, workspaceId, contactId, { companyId }, actorId);
    expect(companyLookup.mock.calls).toEqual([
      [{ id: companyId, workspaceId }],
      [{ id: companyId, workspaceId }],
    ]);
    expect(personSave).toHaveBeenCalledTimes(2);
  });

  it('创建和更新商机时按工作区查询关联公司与联系人', async () => {
    const { db, companyLookup, contactLookup, opportunitySave } = database();
    await createOpportunity(db, workspaceId, { name: 'Test', stageId: stage.id, companyId, contactId }, actorId);
    await updateOpportunity(db, workspaceId, opportunityId, { companyId, contactId }, actorId);
    expect(companyLookup.mock.calls).toEqual([
      [{ id: companyId, workspaceId }],
      [{ id: companyId, workspaceId }],
    ]);
    expect(contactLookup.mock.calls).toEqual([
      [{ id: contactId, workspaceId }],
      [{ id: contactId, workspaceId }],
    ]);
    expect(opportunitySave).toHaveBeenCalledTimes(2);
  });

  it('关联目标缺失时，在持久化变更前返回 404', async () => {
    const { db, companyLookup, contactLookup, personSave, opportunitySave } = database();
    companyLookup.mockResolvedValueOnce(null);
    await expect(createPerson(db, workspaceId, { firstName: 'Test', companyId }, actorId))
      .rejects.toMatchObject({ status: 404 });
    expect(personSave).not.toHaveBeenCalled();

    contactLookup.mockResolvedValueOnce(null);
    await expect(updateOpportunity(db, workspaceId, opportunityId, { contactId }, actorId))
      .rejects.toMatchObject({ status: 404 });
    expect(opportunitySave).not.toHaveBeenCalled();
  });

  it('显式清空商机关联时直接保存空值', async () => {
    const { db, companyLookup, contactLookup, opportunitySave } = database();
    await updateOpportunity(db, workspaceId, opportunityId, { companyId: null, contactId: null }, actorId);
    expect(companyLookup).not.toHaveBeenCalled();
    expect(contactLookup).not.toHaveBeenCalled();
    expect(opportunitySave).toHaveBeenCalledWith(expect.objectContaining({ companyId: null, contactId: null }));
  });
});
