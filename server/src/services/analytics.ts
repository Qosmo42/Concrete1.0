import { Types } from 'mongoose';
import { Task, TASK_STATUSES, PRIORITIES } from '../models/Task';
import { User } from '../models/User';

const DAY = 24 * 60 * 60 * 1000;
const DAYS = 14;

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export async function buildProjectAnalytics(projectId: Types.ObjectId) {
  const now = new Date();
  const in7 = new Date(now.getTime() + 7 * DAY);

  const since = new Date(now.getTime() - (DAYS - 1) * DAY);
  since.setUTCHours(0, 0, 0, 0);

  const dailyGroup = (field: string) => [
    { $match: { [field]: { $gte: since } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: `$${field}` } },
        count: { $sum: 1 },
      },
    },
  ];

  const [raw] = await Task.aggregate([
    { $match: { project: projectId } },
    {
      $facet: {
        byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        byPriority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
        perMember: [
          {
            $group: {
              _id: '$assignee',
              assigned: { $sum: 1 },
              completed: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } },
            },
          },
        ],
        overdue: [
          { $match: { dueDate: { $lt: now }, status: { $ne: 'done' } } },
          { $count: 'count' },
        ],
        dueSoon: [
          { $match: { dueDate: { $gte: now, $lte: in7 }, status: { $ne: 'done' } } },
          { $count: 'count' },
        ],
        createdDaily: dailyGroup('createdAt'),
        completedDaily: dailyGroup('completedAt'),
      },
    },
  ]);

  // status and priority, with zeros for empty buckets
  const statusMap = new Map<string, number>(raw.byStatus.map((s: any) => [s._id, s.count]));
  const byStatus = TASK_STATUSES.map((s) => ({ status: s, count: statusMap.get(s) ?? 0 }));

  const priorityMap = new Map<string, number>(raw.byPriority.map((p: any) => [p._id, p.count]));
  const byPriority = PRIORITIES.map((p) => ({ priority: p, count: priorityMap.get(p) ?? 0 }));

  const total = byStatus.reduce((sum, s) => sum + s.count, 0);
  const done = statusMap.get('done') ?? 0;

  // per member (attach names)
  const ids = raw.perMember.filter((m: any) => m._id).map((m: any) => m._id);
  const users = await User.find({ _id: { $in: ids } }).select('name');
  const nameOf = new Map(users.map((u) => [u.id, u.name]));

  const perMember = raw.perMember
    .map((m: any) => ({
      userId: m._id ? m._id.toString() : null,
      name: m._id ? nameOf.get(m._id.toString()) ?? 'Unknown' : 'Unassigned',
      assigned: m.assigned,
      completed: m.completed,
    }))
    .sort((a: any, b: any) => b.assigned - a.assigned);

  // burndown: walk backwards from today's open task count
  const createdMap = new Map<string, number>(raw.createdDaily.map((d: any) => [d._id, d.count]));
  const completedMap = new Map<string, number>(raw.completedDaily.map((d: any) => [d._id, d.count]));

  const dates: string[] = [];
  for (let i = DAYS - 1; i >= 0; i--) dates.push(dayKey(new Date(now.getTime() - i * DAY)));

  let remaining = total - done;
  const trend: { date: string; created: number; completed: number; remaining: number }[] = [];
  for (let i = dates.length - 1; i >= 0; i--) {
    const date = dates[i];
    const created = createdMap.get(date) ?? 0;
    const completed = completedMap.get(date) ?? 0;
    trend.unshift({ date, created, completed, remaining });
    remaining = remaining - created + completed; // state at the end of the previous day
  }

  return {
    total,
    completionRate: total ? Math.round((done / total) * 100) : 0,
    overdue: raw.overdue[0]?.count ?? 0,
    dueSoon: raw.dueSoon[0]?.count ?? 0,
    byStatus,
    byPriority,
    perMember,
    trend,
    generatedAt: now.toISOString(),
  };
}