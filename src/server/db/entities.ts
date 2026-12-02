import { Activity } from '../entities/activity';
import { Company } from '../entities/company';
import { Contract } from '../entities/contract';
import { DealDiscovery } from '../entities/deal-discovery';
import { Email } from '../entities/email';
import { Membership } from '../entities/membership';
import { Favorite } from '../entities/favorite';
import { Lead } from '../entities/lead';
import { Note } from '../entities/note';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { PipelineStage } from '../entities/pipeline-stage';
import { ProcurementRole } from '../entities/procurement-role';
import { Profile } from '../entities/profile';
import { Task } from '../entities/task';
import { Workspace } from '../entities/workspace';

const entitiesByName = {
  Profile,
  Workspace,
  Membership,
  Company,
  Contract,
  Person,
  PipelineStage,
  Opportunity,
  Lead,
  DealDiscovery,
  ProcurementRole,
  Note,
  Task,
  Activity,
  Favorite,
  Email,
};

// TypeORM uses the constructor name as the dependency graph key during writes.
// Keep those names distinct even when the server bundle shortens local symbols.
export const entities = Object.entries(entitiesByName).map(([name, entity]) => {
  Object.defineProperty(entity, 'name', { value: name, configurable: true });
  return entity;
});
