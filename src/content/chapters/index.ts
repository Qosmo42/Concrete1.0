import type { Chapter } from '@/types/domain';
import { ch1Storage } from './ch1-storage';
import { ch2Indexes } from './ch2-indexes';
import { ch3Mvcc } from './ch3-mvcc';
import { ch4PartitionBulk } from './ch4-partition-bulk';
import { ch5Ops } from './ch5-ops';
import { ch620tbArchitecture } from './ch6-20tb-architecture';
import { ch7StorageFootprint } from './ch7-storage-footprint';
import { ch8GiantTableOps } from './ch8-giant-table-ops';
import { ch9CloudManagedScale } from './ch9-cloud-managed-scale';

export const CHAPTERS: Chapter[] = [
  ch1Storage,
  ch2Indexes,
  ch3Mvcc,
  ch4PartitionBulk,
  ch5Ops,
  ch620tbArchitecture,
  ch7StorageFootprint,
  ch8GiantTableOps,
  ch9CloudManagedScale,
];

export function getChapterById(id: string): Chapter | undefined {
  return CHAPTERS.find((chapter) => chapter.id === id);
}
