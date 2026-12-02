import { personName } from '../../lib/types';
import { Company } from '../entities/company';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { repository, type DbExecutor } from '../db/executor';

/**
 * 全局搜索（⌘K 命令面板数据源），按工作区隔离：
 * 三路 ILIKE 并行查询，足够 10^4 级数据量；后续可换 tsvector 全文索引。
 */
export async function globalSearch(db: DbExecutor, workspaceId: string, q: string) {
  const like = `%${q}%`;

  const [companies, people, opportunities] = await Promise.all([
    repository(db, Company)
      .createQueryBuilder('company')
      .where('company.workspaceId = :workspaceId', { workspaceId })
      .andWhere('(company.name ILIKE :like OR company.domain ILIKE :like)', { like })
      .select(['company.id', 'company.name', 'company.domain'])
      .take(5)
      .getMany(),
    repository(db, Person)
      .createQueryBuilder('person')
      .where('person.workspaceId = :workspaceId', { workspaceId })
      .andWhere(
        "(person.firstName ILIKE :like OR person.lastName ILIKE :like OR CONCAT(person.lastName, person.firstName) ILIKE :like OR CONCAT_WS(' ', person.firstName, person.lastName) ILIKE :like OR person.email ILIKE :like)",
        { like },
      )
      .select(['person.id', 'person.firstName', 'person.lastName', 'person.email'])
      .take(5)
      .getMany(),
    repository(db, Opportunity)
      .createQueryBuilder('opportunity')
      .where('opportunity.workspaceId = :workspaceId', { workspaceId })
      .andWhere('opportunity.name ILIKE :like', { like })
      .select(['opportunity.id', 'opportunity.name', 'opportunity.amount'])
      .take(5)
      .getMany(),
  ]);

  return {
    companies: companies.map((c) => ({ id: c.id, name: c.name, subtitle: c.domain })),
    people: people.map((p) => ({
      id: p.id,
      name: personName(p),
      subtitle: p.email,
    })),
    opportunities: opportunities.map((o) => ({ id: o.id, name: o.name, subtitle: null })),
  };
}
