import { Activity } from '../entities/activity';
import { Company } from '../entities/company';
import { Contract } from '../entities/contract';
import { Email } from '../entities/email';
import { Membership } from '../entities/membership';
import { Favorite } from '../entities/favorite';
import { Note } from '../entities/note';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';
import { PipelineStage } from '../entities/pipeline-stage';
import { Profile } from '../entities/profile';
import { Task } from '../entities/task';
import { Workspace } from '../entities/workspace';

/** TypeORM 实体注册表（显式数组，无 glob——Workers 打包友好） */
export const entities = [
  Profile,
  Workspace,
  Membership,
  Company,
  Contract,
  Person,
  PipelineStage,
  Opportunity,
  Note,
  Task,
  Activity,
  Favorite,
  Email,
];
