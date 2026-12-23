// PHASE 3: Job Application Service
// Application tracking, interview scheduling, offer management

export class JobApplicationService {
  constructor(firebaseDb) {
    this.db = firebaseDb;
  }

  // ==================== APPLICATIONS ====================

  async applyForJob(candidateId, jobId, applicationData) {
    // Verify job exists and is active
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists || jobDoc.data().status !== 'active') {
      throw new Error('Job not available');
    }

    // Check if already applied
    const existing = await this.db.collection('jobApplications')
      .where('candidateId', '==', candidateId)
      .where('jobId', '==', jobId)
      .get();

    if (existing.docs.length > 0) {
      throw new Error('Already applied to this job');
    }

    const appRef = this.db.collection('jobApplications').doc();
    const job = jobDoc.data();

    const application = {
      applicationId: appRef.id,
      jobId: jobId,
      candidateId: candidateId,
      employerId: job.employerId,
      status: 'applied', // applied, reviewed, shortlisted, interview, offered, hired, rejected
      appliedAt: new Date(),
      coverLetter: applicationData.coverLetter || '',
      resumeId: applicationData.resumeId || null,
      rating: null,
      notes: null,
      interviewScheduled: null,
      interviewNotes: null,
      offerDetails: null,
      withdrawnAt: null
    };

    await appRef.set(application);

    // Update job application count
    await jobRef.update({
      applicationCount: job.applicationCount + 1
    });

    return application;
  }

  async getApplicationsForCandidate(candidateId) {
    const snapshot = await this.db.collection('jobApplications')
      .where('candidateId', '==', candidateId)
      .orderBy('appliedAt', 'desc')
      .get();

    const applications = [];
    for (const doc of snapshot.docs) {
      const appData = doc.data();
      const jobDoc = await this.db.collection('jobs').doc(appData.jobId).get();

      applications.push({
        id: doc.id,
        ...appData,
        job: jobDoc.exists ? jobDoc.data() : null
      });
    }

    return applications;
  }

  async getApplicationStatus(applicationId, userId) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();

    // Verify user owns this application or is employer
    if (app.candidateId !== userId && app.employerId !== userId) {
      throw new Error('Unauthorized');
    }

    return app;
  }

  async updateApplicationStatus(applicationId, employerId, newStatus) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    // Validate status transition
    const validTransitions = {
      'applied': ['reviewed', 'rejected'],
      'reviewed': ['shortlisted', 'rejected'],
      'shortlisted': ['interview', 'rejected'],
      'interview': ['offered', 'rejected'],
      'offered': ['hired', 'rejected'],
      'hired': [],
      'rejected': []
    };

    if (!validTransitions[app.status].includes(newStatus)) {
      throw new Error('Invalid status transition');
    }

    await appRef.update({
      status: newStatus,
      updatedAt: new Date()
    });

    return { success: true, newStatus: newStatus };
  }

  async withdrawApplication(applicationId, candidateId) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.candidateId !== candidateId) {
      throw new Error('Unauthorized');
    }

    await appRef.update({
      status: 'withdrawn',
      withdrawnAt: new Date()
    });

    return { success: true, message: 'Application withdrawn' };
  }

  // ==================== RATING & NOTES ====================

  async rateApplication(applicationId, employerId, rating, notes = '') {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    if (rating < 1 || rating > 5) {
      throw new Error('Rating must be 1-5');
    }

    await appRef.update({
      rating: rating,
      notes: notes
    });

    return { success: true, rating: rating };
  }

  async addNotesToApplication(applicationId, employerId, notes) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    await appRef.update({
      notes: notes,
      updatedAt: new Date()
    });

    return { success: true, message: 'Notes added' };
  }

  // ==================== INTERVIEW SCHEDULING ====================

  async scheduleInterview(applicationId, employerId, interviewData) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    const interviewDate = new Date(interviewData.dateTime);

    await appRef.update({
      status: 'interview',
      interviewScheduled: interviewDate,
      interviewNotes: interviewData.notes || '',
      updatedAt: new Date()
    });

    // Create interview record
    await this.db.collection('interviews').doc().set({
      applicationId: applicationId,
      candidateId: app.candidateId,
      employerId: employerId,
      jobId: app.jobId,
      scheduledAt: interviewDate,
      createdAt: new Date(),
      status: 'scheduled', // scheduled, completed, cancelled
      notes: interviewData.notes || '',
      meetingLink: interviewData.meetingLink || null
    });

    return { success: true, message: 'Interview scheduled' };
  }

  async completeInterview(applicationId, employerId, feedback) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    await appRef.update({
      interviewNotes: feedback,
      updatedAt: new Date()
    });

    // Update interview record
    const interviewSnapshot = await this.db.collection('interviews')
      .where('applicationId', '==', applicationId)
      .limit(1)
      .get();

    if (interviewSnapshot.docs.length > 0) {
      const interviewRef = interviewSnapshot.docs[0].ref;
      await interviewRef.update({
        status: 'completed',
        feedback: feedback,
        completedAt: new Date()
      });
    }

    return { success: true, message: 'Interview feedback recorded' };
  }

  // ==================== OFFERS ====================

  async createOffer(applicationId, employerId, offerData) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    const offer = {
      salary: offerData.salary,
      startDate: offerData.startDate,
      position: offerData.position,
      benefits: offerData.benefits || [],
      notes: offerData.notes || '',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      status: 'pending' // pending, accepted, rejected, expired
    };

    await appRef.update({
      status: 'offered',
      offerDetails: offer,
      updatedAt: new Date()
    });

    // Create offer record
    await this.db.collection('offers').doc().set({
      applicationId: applicationId,
      candidateId: app.candidateId,
      employerId: employerId,
      jobId: app.jobId,
      ...offer
    });

    return { success: true, offer: offer };
  }

  async respondToOffer(applicationId, candidateId, response) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.candidateId !== candidateId) {
      throw new Error('Unauthorized');
    }

    const newStatus = response === 'accept' ? 'hired' : 'rejected';

    await appRef.update({
      status: newStatus,
      'offerDetails.status': response === 'accept' ? 'accepted' : 'rejected',
      'offerDetails.respondedAt': new Date(),
      updatedAt: new Date()
    });

    // Update offer record
    const offerSnapshot = await this.db.collection('offers')
      .where('applicationId', '==', applicationId)
      .limit(1)
      .get();

    if (offerSnapshot.docs.length > 0) {
      const offerRef = offerSnapshot.docs[0].ref;
      await offerRef.update({
        status: response === 'accept' ? 'accepted' : 'rejected',
        respondedAt: new Date()
      });
    }

    return { success: true, message: `Offer ${response}ed` };
  }

  // ==================== STATISTICS ====================

  async getApplicationStatistics(employerId) {
    const snapshot = await this.db.collection('jobApplications')
      .where('employerId', '==', employerId)
      .get();

    const applications = snapshot.docs.map(doc => doc.data());

    return {
      totalApplications: applications.length,
      byStatus: applications.reduce((acc, app) => {
        acc[app.status] = (acc[app.status] || 0) + 1;
        return acc;
      }, {}),
      averageRating: applications.filter(a => a.rating).length > 0
        ? applications.filter(a => a.rating).reduce((sum, a) => sum + a.rating, 0) /
          applications.filter(a => a.rating).length
        : 0,
      hireRate: (applications.filter(a => a.status === 'hired').length /
                 applications.length * 100).toFixed(1) + '%'
    };
  }

  async getCandidateApplicationStatistics(candidateId) {
    const snapshot = await this.db.collection('jobApplications')
      .where('candidateId', '==', candidateId)
      .get();

    const applications = snapshot.docs.map(doc => doc.data());

    return {
      totalApplications: applications.length,
      byStatus: applications.reduce((acc, app) => {
        acc[app.status] = (acc[app.status] || 0) + 1;
        return acc;
      }, {}),
      offersReceived: applications.filter(a => a.status === 'offered').length,
      hired: applications.filter(a => a.status === 'hired').length,
      interviewsScheduled: applications.filter(a => a.interviewScheduled).length
    };
  }
}

export default JobApplicationService;
