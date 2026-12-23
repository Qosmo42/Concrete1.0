// PHASE 5: Analytics & Reporting Service
// Job analytics, hiring funnel, candidate analytics, custom reports

export class AnalyticsService {
  constructor(firebaseDb) {
    this.db = firebaseDb;
  }

  // ==================== JOB ANALYTICS ====================

  async getJobAnalytics(jobId, employerId) {
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists) {
      throw new Error('Job not found');
    }

    const job = jobDoc.data();
    if (job.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('jobId', '==', jobId)
      .get();

    const applications = applicationsSnapshot.docs.map(doc => doc.data());

    const analytics = {
      jobId: jobId,
      jobTitle: job.title,
      viewCount: job.viewCount || 0,
      applicationCount: applications.length,
      hireCount: applications.filter(a => a.status === 'hired').length,
      shortlistRate: (applications.filter(a => a.status === 'shortlisted').length / applications.length * 100).toFixed(1) + '%',
      interviewRate: (applications.filter(a => a.status === 'interview').length / applications.length * 100).toFixed(1) + '%',
      offerRate: (applications.filter(a => a.status === 'offered').length / applications.length * 100).toFixed(1) + '%',
      hireRate: (applications.filter(a => a.status === 'hired').length / applications.length * 100).toFixed(1) + '%',
      rejectionRate: (applications.filter(a => a.status === 'rejected').length / applications.length * 100).toFixed(1) + '%',
      avgTimeToHire: this.calculateAverageTimeToHire(applications),
      postedDate: job.createdAt,
      expiryDate: job.expiryDate
    };

    // Save analytics
    const analyticsRef = this.db.collection('analytics').doc(jobId);
    await analyticsRef.set(analytics, { merge: true });

    return analytics;
  }

  async getMultipleJobsAnalytics(employerId) {
    const jobsSnapshot = await this.db.collection('jobs')
      .where('employerId', '==', employerId)
      .get();

    const jobsAnalytics = [];
    for (const jobDoc of jobsSnapshot.docs) {
      const analytics = await this.getJobAnalytics(jobDoc.id, employerId);
      jobsAnalytics.push(analytics);
    }

    return jobsAnalytics;
  }

  // ==================== HIRING FUNNEL ANALYTICS ====================

  async getHiringFunnelAnalytics(employerId, timeRange = 'month') {
    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('employerId', '==', employerId)
      .get();

    const applications = applicationsSnapshot.docs.map(doc => doc.data());

    // Filter by time range
    const now = new Date();
    let startDate;

    switch (timeRange) {
      case 'week':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'month':
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      case 'quarter':
        startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        break;
      case 'year':
        startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        break;
      default:
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    const filteredApps = applications.filter(a => new Date(a.appliedAt) >= startDate);

    const applied = filteredApps.length;
    const reviewed = filteredApps.filter(a => a.status !== 'applied').length;
    const shortlisted = filteredApps.filter(a => ['shortlisted', 'interview', 'offered', 'hired'].includes(a.status)).length;
    const interviewed = filteredApps.filter(a => ['interview', 'offered', 'hired'].includes(a.status)).length;
    const offered = filteredApps.filter(a => ['offered', 'hired'].includes(a.status)).length;
    const hired = filteredApps.filter(a => a.status === 'hired').length;

    const funnel = {
      timeRange: timeRange,
      periodStart: startDate,
      periodEnd: now,
      applied: applied,
      reviewed: reviewed,
      shortlisted: shortlisted,
      interviewed: interviewed,
      offered: offered,
      hired: hired,
      conversionRates: {
        appliedToReviewed: (reviewed / applied * 100).toFixed(1) + '%',
        reviewedToShortlisted: (shortlisted / reviewed * 100).toFixed(1) + '%',
        shortlistedToInterview: (interviewed / shortlisted * 100).toFixed(1) + '%',
        interviewToOffer: (offered / interviewed * 100).toFixed(1) + '%',
        offerToHired: (hired / offered * 100).toFixed(1) + '%',
        appliedToHired: (hired / applied * 100).toFixed(1) + '%'
      }
    };

    return funnel;
  }

  // ==================== CANDIDATE ANALYTICS ====================

  async getCandidateAnalytics(candidateId) {
    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('candidateId', '==', candidateId)
      .get();

    const applications = applicationsSnapshot.docs.map(doc => doc.data());

    const analytics = {
      candidateId: candidateId,
      totalApplications: applications.length,
      applicationsSubmitted: applications.filter(a => a.status !== 'withdrawn').length,
      applicationsWithdrawn: applications.filter(a => a.status === 'withdrawn').length,
      applicationsByStatus: applications.reduce((acc, app) => {
        acc[app.status] = (acc[app.status] || 0) + 1;
        return acc;
      }, {}),
      offersReceived: applications.filter(a => a.status === 'offered').length,
      hired: applications.filter(a => a.status === 'hired').length,
      interviewsCompleted: applications.filter(a => a.interviewScheduled && a.status !== 'applied').length,
      avgTimeToOffer: this.calculateAverageTimeToOffer(applications),
      successRate: (applications.filter(a => a.status === 'hired').length / applications.length * 100).toFixed(1) + '%'
    };

    return analytics;
  }

  async getCandidateMetrics(candidateId) {
    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('candidateId', '==', candidateId)
      .get();

    const applications = applicationsSnapshot.docs.map(doc => doc.data());

    // Calculate metrics
    const totalApplied = applications.length;
    const toShortlist = applications.filter(a => a.status === 'shortlisted').length;
    const toInterview = applications.filter(a => a.status === 'interview').length;
    const toOffer = applications.filter(a => a.status === 'offered').length;
    const hired = applications.filter(a => a.status === 'hired').length;

    return {
      candidateId: candidateId,
      metrics: {
        totalApplications: totalApplied,
        shortlistRate: (toShortlist / totalApplied * 100).toFixed(1) + '%',
        interviewRate: (toInterview / totalApplied * 100).toFixed(1) + '%',
        offerRate: (toOffer / totalApplied * 100).toFixed(1) + '%',
        hireRate: (hired / totalApplied * 100).toFixed(1) + '%'
      },
      breakdown: {
        shortlisted: toShortlist,
        interviewed: toInterview,
        offered: toOffer,
        hired: hired,
        rejected: applications.filter(a => a.status === 'rejected').length
      }
    };
  }

  // ==================== EMPLOYER DASHBOARD ====================

  async getEmployerDashboard(employerId) {
    const jobsSnapshot = await this.db.collection('jobs')
      .where('employerId', '==', employerId)
      .get();

    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('employerId', '==', employerId)
      .get();

    const jobs = jobsSnapshot.docs.map(doc => doc.data());
    const applications = applicationsSnapshot.docs.map(doc => doc.data());

    const dashboard = {
      employerId: employerId,
      summary: {
        activeJobs: jobs.filter(j => j.status === 'active').length,
        totalJobs: jobs.length,
        totalApplications: applications.length,
        totalHires: applications.filter(a => a.status === 'hired').length,
        hireRate: (applications.filter(a => a.status === 'hired').length / applications.length * 100).toFixed(1) + '%',
        pendingApplications: applications.filter(a => a.status === 'applied').length,
        interviewsScheduled: applications.filter(a => a.interviewScheduled).length
      },
      topJobs: this.getTopJobsByApplications(jobs, applications),
      metrics: {
        avgApplicationsPerJob: (applications.length / jobs.length).toFixed(1),
        timeToHire: this.calculateAverageTimeToHire(applications),
        rejectionRate: (applications.filter(a => a.status === 'rejected').length / applications.length * 100).toFixed(1) + '%'
      }
    };

    return dashboard;
  }

  // ==================== CUSTOM REPORTS ====================

  async generateCustomReport(employerId, reportConfig) {
    const { title, timeRange, includeMetrics, includeBreakdown } = reportConfig;

    let startDate = new Date();
    switch (timeRange) {
      case 'week':
        startDate = new Date(startDate.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'month':
        startDate = new Date(startDate.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      case 'quarter':
        startDate = new Date(startDate.getTime() - 90 * 24 * 60 * 60 * 1000);
        break;
      case 'year':
        startDate = new Date(startDate.getTime() - 365 * 24 * 60 * 60 * 1000);
        break;
    }

    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('employerId', '==', employerId)
      .get();

    const applications = applicationsSnapshot.docs
      .map(doc => doc.data())
      .filter(a => new Date(a.appliedAt) >= startDate);

    const report = {
      reportId: this.db.collection('reports').doc().id,
      title: title || 'Hiring Report',
      employerId: employerId,
      generatedAt: new Date(),
      timeRange: timeRange,
      periodStart: startDate,
      periodEnd: new Date()
    };

    if (includeMetrics) {
      report.metrics = {
        totalApplications: applications.length,
        totalHires: applications.filter(a => a.status === 'hired').length,
        hireRate: (applications.filter(a => a.status === 'hired').length / applications.length * 100).toFixed(1) + '%',
        avgTimeToHire: this.calculateAverageTimeToHire(applications),
        rejectionRate: (applications.filter(a => a.status === 'rejected').length / applications.length * 100).toFixed(1) + '%'
      };
    }

    if (includeBreakdown) {
      report.breakdown = {
        applied: applications.filter(a => a.status === 'applied').length,
        reviewed: applications.filter(a => a.status === 'reviewed').length,
        shortlisted: applications.filter(a => a.status === 'shortlisted').length,
        interviewed: applications.filter(a => a.status === 'interview').length,
        offered: applications.filter(a => a.status === 'offered').length,
        hired: applications.filter(a => a.status === 'hired').length,
        rejected: applications.filter(a => a.status === 'rejected').length
      };
    }

    // Save report
    const reportRef = this.db.collection('reports').doc(report.reportId);
    await reportRef.set(report);

    return report;
  }

  async getReport(reportId, employerId) {
    const reportRef = this.db.collection('reports').doc(reportId);
    const reportDoc = await reportRef.get();

    if (!reportDoc.exists) {
      throw new Error('Report not found');
    }

    const report = reportDoc.data();
    if (report.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    return report;
  }

  async listReports(employerId) {
    const snapshot = await this.db.collection('reports')
      .where('employerId', '==', employerId)
      .orderBy('generatedAt', 'desc')
      .limit(50)
      .get();

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  }

  // ==================== DATA EXPORT ====================

  async exportApplicationData(applicationId, userId) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.candidateId !== userId && app.employerId !== userId) {
      throw new Error('Unauthorized');
    }

    return {
      applicationId: applicationId,
      data: app,
      exportedAt: new Date(),
      format: 'json'
    };
  }

  async exportCandidateProfile(candidateId) {
    const userRef = this.db.collection('users').doc(candidateId);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      throw new Error('User not found');
    }

    const userDoc_data = userDoc.data();
    if (userDoc_data.role !== 'candidate') {
      throw new Error('Not a candidate profile');
    }

    // Get all related data
    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('candidateId', '==', candidateId)
      .get();

    const savedJobsSnapshot = await this.db.collection('savedJobs')
      .where('candidateId', '==', candidateId)
      .get();

    return {
      profile: userDoc_data,
      applications: applicationsSnapshot.docs.map(doc => doc.data()),
      savedJobs: savedJobsSnapshot.docs.map(doc => doc.data()),
      exportedAt: new Date()
    };
  }

  async exportEmployerData(employerId) {
    const userRef = this.db.collection('users').doc(employerId);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      throw new Error('User not found');
    }

    const userDoc_data = userDoc.data();

    // Get all employer data
    const jobsSnapshot = await this.db.collection('jobs')
      .where('employerId', '==', employerId)
      .get();

    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('employerId', '==', employerId)
      .get();

    return {
      profile: userDoc_data,
      jobs: jobsSnapshot.docs.map(doc => doc.data()),
      applications: applicationsSnapshot.docs.map(doc => doc.data()),
      exportedAt: new Date()
    };
  }

  // ==================== HELPER METHODS ====================

  calculateAverageTimeToHire(applications) {
    const hiredApps = applications.filter(a => a.status === 'hired' && a.appliedAt);
    if (hiredApps.length === 0) return 0;

    const totalDays = hiredApps.reduce((sum, app) => {
      const daysToHire = Math.floor((new Date() - new Date(app.appliedAt)) / (1000 * 60 * 60 * 24));
      return sum + daysToHire;
    }, 0);

    return Math.round(totalDays / hiredApps.length);
  }

  calculateAverageTimeToOffer(applications) {
    const offeredApps = applications.filter(a => a.status === 'offered' && a.appliedAt);
    if (offeredApps.length === 0) return 0;

    const totalDays = offeredApps.reduce((sum, app) => {
      const daysToOffer = Math.floor((new Date() - new Date(app.appliedAt)) / (1000 * 60 * 60 * 24));
      return sum + daysToOffer;
    }, 0);

    return Math.round(totalDays / offeredApps.length);
  }

  getTopJobsByApplications(jobs, applications) {
    return jobs
      .map(job => ({
        jobId: job.jobId,
        title: job.title,
        applicationCount: applications.filter(a => a.jobId === job.jobId).length
      }))
      .sort((a, b) => b.applicationCount - a.applicationCount)
      .slice(0, 5);
  }
}

export default AnalyticsService;
