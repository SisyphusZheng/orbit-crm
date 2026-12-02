import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Subject } from 'typeorm/persistence/Subject.js';
import { SubjectTopologicalSorter } from 'typeorm/persistence/SubjectTopologicalSorter.js';
import { expect, it } from 'vitest';
import { Opportunity } from '../entities/opportunity';
import { Person } from '../entities/person';

class MetadataDataSource extends DataSource {
  async loadMetadata() {
    await this.buildMetadatas();
  }
}

it('preserves distinct TypeORM relation identities when bundling gives constructors the same short name', async () => {
  Object.defineProperty(Opportunity, 'name', { value: 'h', configurable: true });
  Object.defineProperty(Person, 'name', { value: 'h', configurable: true });
  try {
    const { entities } = await import('./entities');
    const db = new MetadataDataSource({ type: 'postgres', entities });
    await db.loadMetadata();
    const person = db.getMetadata(Person);
    const opportunity = db.getMetadata(Opportunity);
    expect(person.tableName).toBe('people');
    expect(opportunity.tableName).toBe('opportunities');
    const writes = [opportunity, person].map((metadata) => new Subject({ metadata, entity: {}, canBeInserted: true }));
    expect(new SubjectTopologicalSorter(writes).sort('insert').map(({ metadata }) => metadata.targetName))
      .toEqual(['Person', 'Opportunity']);
    expect(new Set(db.entityMetadatas.map(({ targetName }) => targetName)).size).toBe(entities.length);
  } finally {
    Object.defineProperty(Opportunity, 'name', { value: 'Opportunity', configurable: true });
    Object.defineProperty(Person, 'name', { value: 'Person', configurable: true });
  }
});
