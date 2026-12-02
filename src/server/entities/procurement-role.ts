import { Check, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm';
import type { ProcurementRoleInput } from '../domain/deal-discovery';
import { Opportunity } from './opportunity';
import { Person } from './person';

@Entity('procurement_roles')
@Index('IDX_procurement_roles_workspace_person', ['workspaceId', 'personId'])
@ForeignKey(() => Opportunity, ['workspaceId', 'opportunityId'], ['workspaceId', 'id'], {
  name: 'FK_procurement_roles_workspace_opportunity', onDelete: 'CASCADE',
})
@ForeignKey(() => Person, ['workspaceId', 'personId'], ['workspaceId', 'id'], {
  name: 'FK_procurement_roles_workspace_person', onDelete: 'CASCADE',
})
@Check('CHK_procurement_roles_role', "role IN ('budget_owner', 'decision_maker', 'advisor', 'acceptance_owner', 'sponsor')")
export class ProcurementRole {
  @PrimaryColumn({ type: 'uuid' })
  workspaceId: string;

  @PrimaryColumn({ type: 'uuid' })
  opportunityId: string;

  @PrimaryColumn({ type: 'uuid' })
  personId: string;

  @PrimaryColumn({ type: 'text' })
  role: ProcurementRoleInput['role'];
}
