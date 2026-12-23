// PHASE 3: Job Service
// Complete job posting, search, and management system

export class JobService {
  constructor(firebaseDb) {
    this.db = firebaseDb;
  }

  // ==================== JOB POSTING ====================

  async createJob(employerId, jobData) {
    const jobRef = this.db.collection('jobs').doc();

    const job = {
      jobId: jobRef.id,
      employerId: employerId,
      organizationId: jobData.organizationId,
      title: jobData.title,
      description: jobData.description,
      company: jobData.company,
      category: jobData.category, // 1-5
      city: jobData.city,
      area: jobData.area,
      shift: {
        start: jobData.shiftStart, // 0-24
        end: jobData.shiftEnd
      },
      hourlyRate: jobData.hourlyRate || 0,
      monthlyRate: jobData.monthlyRate || 0,
      minDaysPerWeek: jobData.minDaysPerWeek,
      maxDaysPerWeek: jobData.maxDaysPerWeek,
      requiredSkills: jobData.requiredSkills || [],
      minExperience: jobData.minExperience, // Fresher/Experienced
      perks: jobData.perks || [],
      applicationDeadline: new Date(jobData.applicationDeadline),
      positionsAvailable: jobData.positionsAvailable,
      status: 'draft', // draft, pending, active, closed, expired
      verificationStatus: 'pending', // pending, approved, rejected
      createdAt: new Date(),
      updatedAt: new Date(),
      publishedAt: null,
      expiresAt: null,
      viewCount: 0,
      applicationCount: 0
    };

    await jobRef.set(job);
    return job;
  }

  async updateJob(jobId, employerId, updates) {
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists) {
      throw new Error('Job not found');
    }

    const job = jobDoc.data();
    if (job.employerId !== employerId) {
      throw new Error('Unauthorized to update this job');
    }

    const allowedUpdates = [
      'title', 'description', 'requiredSkills', 'perks',
      'applicationDeadline', 'positionsAvailable'
    ];

    const filteredUpdates = {};
    for (const field of allowedUpdates) {
      if (field in updates) {
        filteredUpdates[field] = updates[field];
      }
    }

    filteredUpdates.updatedAt = new Date();

    await jobRef.update(filteredUpdates);
    return { ...job, ...filteredUpdates };
  }

  async publishJob(jobId, employerId) {
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists) {
      throw new Error('Job not found');
    }

    const job = jobDoc.data();
    if (job.employerId !== employerId) {
      throw new Error('Unauthorized to publish this job');
    }

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // 30 days

    await jobRef.update({
      status: 'pending', // Awaits admin approval
      verificationStatus: 'pending',
      publishedAt: new Date(),
      expiresAt: expiresAt
    });

    return { ...job, status: 'pending', publishedAt: new Date() };
  }

  async approveJob(jobId, adminUid) {
    const jobRef = this.db.collection('jobs').doc(jobId);

    await jobRef.update({
      status: 'active',
      verificationStatus: 'approved'
    });

    return { success: true, message: 'Job approved' };
  }

  async closeJob(jobId, employerId) {
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists) {
      throw new Error('Job not found');
    }

    const job = jobDoc.data();
    if (job.employerId !== employerId) {
      throw new Error('Unauthorized to close this job');
    }

    await jobRef.update({
      status: 'closed',
      updatedAt: new Date()
    });

    return { success: true, message: 'Job closed' };
  }

  // ==================== JOB SEARCH & DISCOVERY ====================

  async getActiveJobs(filters = {}) {
    let query = this.db.collection('jobs').where('status', '==', 'active');

    if (filters.city) {
      query = query.where('city', '==', filters.city);
    }

    if (filters.category) {
      query = query.where('category', '==', filters.category);
    }

    if (filters.minRate) {
      query = query.where('hourlyRate', '>=', filters.minRate);
    }

    if (filters.maxRate) {
      query = query.where('hourlyRate', '<=', filters.maxRate);
    }

    const snapshot = await query.orderBy('publishedAt', 'desc').limit(50).get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async searchJobs(searchTerm, filters = {}) {
    // Basic implementation - in production use Algolia or similar
    const jobs = await this.getActiveJobs(filters);

    if (!searchTerm) return jobs;

    const term = searchTerm.toLowerCase();
    return jobs.filter(job =>
      job.title.toLowerCase().includes(term) ||
      job.company.toLowerCase().includes(term) ||
      job.description.toLowerCase().includes(term) ||
      job.requiredSkills.some(skill => skill.toLowerCase().includes(term))
    );
  }

  async getJobDetails(jobId) {
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists) {
      throw new Error('Job not found');
    }

    // Increment view count
    await jobRef.update({
      viewCount: jobDoc.data().viewCount + 1
    });

    return jobDoc.data();
  }

  async getTrendingJobs() {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const snapshot = await this.db.collection('jobs')
      .where('status', '==', 'active')
      .where('publishedAt', '>=', thirtyDaysAgo)
      .orderBy('publishedAt', 'desc')
      .orderBy('viewCount', 'desc')
      .limit(20)
      .get();

    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async getRecommendedJobs(candidateId) {
    // Get candidate profile to understand preferences
    const candRef = this.db.collection('candidates').doc(candidateId);
    const candDoc = await candRef.get();

    if (!candDoc.exists) {
      return this.getTrendingJobs();
    }

    const candData = candDoc.data();
    const filters = {
      city: candData.currentCity,
      minRate: candData.expectations?.minHourlyRate || 0,
      maxRate: candData.expectations?.maxHourlyRate || 1000
    };

    const jobs = await this.getActiveJobs(filters);

    // Score jobs based on skill match
    return jobs
      .map(job => ({
        ...job,
        score: this.calculateMatchScore(job, candData)
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
      .map(({ score, ...job }) => job);
  }

  calculateMatchScore(job, candidate) {
    let score = 0;

    // Skill match (40 points)
    const matchedSkills = job.requiredSkills.filter(skill =>
      candidate.skills.some(cSkill => cSkill.toLowerCase() === skill.toLowerCase())
    ).length;
    score += (matchedSkills / job.requiredSkills.length) * 40;

    // Location match (20 points)
    if (job.city === candidate.currentCity) score += 20;
    if (job.area === candidate.preferredLocality) score += 10;

    // Experience match (20 points)
    if (job.minExperience === 'Fresher' && candidate.experience === 'Fresher') {
      score += 20;
    } else if (job.minExperience === 'Experienced' && candidate.experience === 'Experienced') {
      score += 20;
    }

    // Rate match (20 points)
    if (candidate.expectations?.minHourlyRate <= job.hourlyRate &&
        candidate.expectations?.maxHourlyRate >= job.hourlyRate) {
      score += 20;
    }

    return score;
  }

  // ==================== JOB MANAGEMENT ====================

  async getEmployerJobs(employerId) {
    const snapshot = await this.db.collection('jobs')
      .where('employerId', '==', employerId)
      .orderBy('createdAt', 'desc')
      .get();

    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async getJobApplications(jobId, employerId) {
    // Verify ownership
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists || jobDoc.data().employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    const snapshot = await this.db.collection('jobApplications')
      .where('jobId', '==', jobId)
      .orderBy('appliedAt', 'desc')
      .get();

    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async getJobStatistics(jobId, employerId) {
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists || jobDoc.data().employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    const job = jobDoc.data();
    const applications = await this.getJobApplications(jobId, employerId);

    return {
      viewCount: job.viewCount,
      applicationCount: applications.length,
      applicantsByStatus: applications.reduce((acc, app) => {
        acc[app.status] = (acc[app.status] || 0) + 1;
        return acc;
      }, {}),
      averageRating: applications.filter(a => a.rating).length > 0
        ? applications.filter(a => a.rating).reduce((sum, a) => sum + a.rating, 0) /
          applications.filter(a => a.rating).length
        : 0
    };
  }

  // ==================== SAVED JOBS ====================

  async saveJob(candidateId, jobId) {
    const jobRef = this.db.collection('savedJobs').doc(candidateId)
      .collection('jobs').doc(jobId);

    await jobRef.set({
      jobId: jobId,
      savedAt: new Date()
    });

    return { success: true, message: 'Job saved' };
  }

  async unsaveJob(candidateId, jobId) {
    const jobRef = this.db.collection('savedJobs').doc(candidateId)
      .collection('jobs').doc(jobId);

    await jobRef.delete();
    return { success: true, message: 'Job removed from saved' };
  }

  async getSavedJobs(candidateId) {
    const snapshot = await this.db.collection('savedJobs').doc(candidateId)
      .collection('jobs')
      .orderBy('savedAt', 'desc')
      .get();

    const jobIds = snapshot.docs.map(doc => doc.id);
    const jobs = [];

    for (const jobId of jobIds) {
      const jobDoc = await this.db.collection('jobs').doc(jobId).get();
      if (jobDoc.exists) {
        jobs.push({ id: jobId, ...jobDoc.data() });
      }
    }

    return jobs;
  }

  async isSaved(candidateId, jobId) {
    const jobRef = this.db.collection('savedJobs').doc(candidateId)
      .collection('jobs').doc(jobId);

    const doc = await jobRef.get();
    return doc.exists;
  }

  // ==================== SAVED SEARCHES ====================

  async saveSearch(candidateId, searchData) {
    const searchRef = this.db.collection('jobSearches').doc(candidateId)
      .collection('searches').doc();

    const search = {
      searchId: searchRef.id,
      title: searchData.title,
      filters: searchData.filters,
      savedAt: new Date(),
      lastUsed: new Date(),
      alertEnabled: searchData.alertEnabled || false
    };

    await searchRef.set(search);
    return search;
  }

  async getSavedSearches(candidateId) {
    const snapshot = await this.db.collection('jobSearches').doc(candidateId)
      .collection('searches')
      .orderBy('lastUsed', 'desc')
      .get();

    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async deleteSearch(candidateId, searchId) {
    await this.db.collection('jobSearches').doc(candidateId)
      .collection('searches').doc(searchId).delete();

    return { success: true, message: 'Search deleted' };
  }
}

export default JobService;
