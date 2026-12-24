const Project = require('../models/Project');
const Task = require('../models/Task');
const asyncHandler = require('../utils/asyncHandler');

// @desc    Get dashboard analytics & summary for the logged-in user
// @route   GET /api/dashboard/stats
// @access  Private
const getDashboardStats = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [
    totalProjects,
    projectsByStatusAgg,
    totalTasks,
    completedTasks,
    inProgressTasks,
    pendingTasks,
    overdueTasks,
    tasksByPriorityAgg,
    recentProjectsRaw,
    upcomingDeadlines,
  ] = await Promise.all([
    Project.countDocuments({ userId }),
    Project.aggregate([
      { $match: { userId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Task.countDocuments({ userId }),
    Task.countDocuments({ userId, status: 'Completed' }),
    Task.countDocuments({ userId, status: 'In Progress' }),
    Task.countDocuments({ userId, status: 'To Do' }),
    Task.countDocuments({
      userId,
      status: { $ne: 'Completed' },
      dueDate: { $lt: startOfToday },
    }),
    Task.aggregate([
      { $match: { userId } },
      { $group: { _id: '$priority', count: { $sum: 1 } } },
    ]),
    Project.find({ userId }).sort({ createdAt: -1 }).limit(5).lean(),
    Task.find({
      userId,
      status: { $ne: 'Completed' },
      dueDate: { $gte: startOfToday },
    })
      .populate('projectId', 'name')
      .sort({ dueDate: 1 })
      .limit(6)
      .lean(),
  ]);

  const completionPercentage =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const projectStatusMap = new Map(projectsByStatusAgg.map((item) => [item._id, item.count]));
  const projectStatusBreakdown = Project.STATUSES.map((status) => ({
    name: status,
    value: projectStatusMap.get(status) || 0,
  }));

  const priorityMap = new Map(tasksByPriorityAgg.map((item) => [item._id, item.count]));
  const taskPriorityBreakdown = Task.PRIORITIES.map((priority) => ({
    name: priority,
    count: priorityMap.get(priority) || 0,
  }));

  const taskStatusBreakdown = [
    { name: 'To Do', value: pendingTasks },
    { name: 'In Progress', value: inProgressTasks },
    { name: 'Completed', value: completedTasks },
  ];

  // Attach task progress counts to recent projects
  const recentProjectIds = recentProjectsRaw.map((p) => p._id);
  const recentTaskCounts = await Task.aggregate([
    { $match: { userId, projectId: { $in: recentProjectIds } } },
    {
      $group: {
        _id: '$projectId',
        totalTasks: { $sum: 1 },
        completedTasks: {
          $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
        },
      },
    },
  ]);

  const recentCountMap = new Map(recentTaskCounts.map((c) => [c._id.toString(), c]));
  const recentProjects = recentProjectsRaw.map((project) => {
    const counts = recentCountMap.get(project._id.toString()) || {
      totalTasks: 0,
      completedTasks: 0,
    };
    return {
      ...project,
      taskCount: counts.totalTasks,
      completedTaskCount: counts.completedTasks,
    };
  });

  res.status(200).json({
    success: true,
    stats: {
      totalProjects,
      totalTasks,
      completedTasks,
      pendingTasks,
      inProgressTasks,
      overdueTasks,
      completionPercentage,
    },
    charts: {
      taskStatusBreakdown,
      taskPriorityBreakdown,
      projectStatusBreakdown,
    },
    recentProjects,
    upcomingDeadlines,
  });
});

module.exports = { getDashboardStats };
