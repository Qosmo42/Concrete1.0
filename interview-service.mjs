// PHASE 4: Interview & Hiring Service
// Interview scheduling, feedback, offers, and hiring workflow

export class InterviewService {
  constructor(firebaseDb) {
    this.db = firebaseDb;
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
      throw new Error('Unauthorized to schedule interview');
    }

    const scheduledDate = new Date(interviewData.scheduledAt);
    if (scheduledDate < new Date()) {
      throw new Error('Interview date must be in the future');
    }

    const interview = {
      interviewId: this.db.collection('interviews').doc().id,
      applicationId: applicationId,
      candidateId: app.candidateId,
      employerId: employerId,
      jobId: app.jobId,
      scheduledAt: scheduledDate,
      createdAt: new Date(),
      status: 'scheduled', // scheduled, in_progress, completed, cancelled
      type: interviewData.type || 'technical', // technical, hr, final
      round: interviewData.round || 1,
      meetingLink: interviewData.meetingLink || null,
      interviewerName: interviewData.interviewerName || null,
      location: interviewData.location || null,
      notes: interviewData.notes || '',
      duration: interviewData.duration || 60, // minutes
      feedback: null,
      rating: null,
      recommendation: null,
      cancelledAt: null,
      cancelReason: null
    };

    const interviewRef = this.db.collection('interviews').doc(interview.interviewId);
    await interviewRef.set(interview);

    // Update application status
    await appRef.update({
      status: 'interview',
      interviewScheduled: scheduledDate,
      updatedAt: new Date()
    });

    return interview;
  }

  async getInterviewsForCandidate(candidateId) {
    const snapshot = await this.db.collection('interviews')
      .where('candidateId', '==', candidateId)
      .orderBy('scheduledAt', 'desc')
      .get();

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  }

  async getInterviewsForEmployer(employerId) {
    const snapshot = await this.db.collection('interviews')
      .where('employerId', '==', employerId)
      .orderBy('scheduledAt', 'desc')
      .get();

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  }

  async getInterviewDetails(interviewId, userId) {
    const interviewRef = this.db.collection('interviews').doc(interviewId);
    const interviewDoc = await interviewRef.get();

    if (!interviewDoc.exists) {
      throw new Error('Interview not found');
    }

    const interview = interviewDoc.data();

    // Verify user has access
    if (interview.candidateId !== userId && interview.employerId !== userId) {
      throw new Error('Unauthorized to view interview');
    }

    return interview;
  }

  async rescheduleInterview(interviewId, employerId, newDateTime) {
    const interviewRef = this.db.collection('interviews').doc(interviewId);
    const interviewDoc = await interviewRef.get();

    if (!interviewDoc.exists) {
      throw new Error('Interview not found');
    }

    const interview = interviewDoc.data();
    if (interview.employerId !== employerId) {
      throw new Error('Unauthorized to reschedule interview');
    }

    if (interview.status !== 'scheduled') {
      throw new Error('Can only reschedule scheduled interviews');
    }

    const newDate = new Date(newDateTime);
    if (newDate < new Date()) {
      throw new Error('Interview date must be in the future');
    }

    await interviewRef.update({
      scheduledAt: newDate,
      updatedAt: new Date()
    });

    return { success: true, newDate: newDate };
  }

  async cancelInterview(interviewId, userId, cancelReason) {
    const interviewRef = this.db.collection('interviews').doc(interviewId);
    const interviewDoc = await interviewRef.get();

    if (!interviewDoc.exists) {
      throw new Error('Interview not found');
    }

    const interview = interviewDoc.data();
    if (interview.candidateId !== userId && interview.employerId !== userId) {
      throw new Error('Unauthorized');
    }

    if (interview.status === 'completed' || interview.status === 'cancelled') {
      throw new Error('Cannot cancel a completed or already cancelled interview');
    }

    await interviewRef.update({
      status: 'cancelled',
      cancelledAt: new Date(),
      cancelReason: cancelReason || null,
      updatedAt: new Date()
    });

    return { success: true, message: 'Interview cancelled' };
  }

  // ==================== INTERVIEW FEEDBACK ====================

  async recordInterviewFeedback(interviewId, employerId, feedbackData) {
    const interviewRef = this.db.collection('interviews').doc(interviewId);
    const interviewDoc = await interviewRef.get();

    if (!interviewDoc.exists) {
      throw new Error('Interview not found');
    }

    const interview = interviewDoc.data();
    if (interview.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    if (feedbackData.rating < 1 || feedbackData.rating > 5) {
      throw new Error('Rating must be between 1 and 5');
    }

    const validRecommendations = ['proceed', 'maybe', 'reject'];
    if (!validRecommendations.includes(feedbackData.recommendation)) {
      throw new Error('Invalid recommendation');
    }

    await interviewRef.update({
      status: 'completed',
      feedback: feedbackData.feedback || '',
      rating: feedbackData.rating,
      recommendation: feedbackData.recommendation,
      completedAt: new Date(),
      updatedAt: new Date()
    });

    // Create feedback record
    const feedbackRef = this.db.collection('feedback').doc();
    await feedbackRef.set({
      feedbackId: feedbackRef.id,
      interviewId: interviewId,
      applicationId: interview.applicationId,
      employerId: employerId,
      candidateId: interview.candidateId,
      rating: feedbackData.rating,
      feedback: feedbackData.feedback || '',
      recommendation: feedbackData.recommendation,
      createdAt: new Date()
    });

    return { success: true, message: 'Feedback recorded' };
  }

  async getInterviewFeedback(applicationId, userId) {
    const snapshot = await this.db.collection('feedback')
      .where('applicationId', '==', applicationId)
      .get();

    if (snapshot.docs.length === 0) {
      throw new Error('No feedback found');
    }

    const feedback = snapshot.docs[0].data();

    // Verify access
    if (feedback.employerId !== userId && feedback.candidateId !== userId) {
      throw new Error('Unauthorized');
    }

    return feedback;
  }

  // ==================== OFFER MANAGEMENT ====================

  async createOffer(applicationId, employerId, offerData) {
    const appRef = this.db.collection('jobApplications').doc(applicationId);
    const appDoc = await appRef.get();

    if (!appDoc.exists) {
      throw new Error('Application not found');
    }

    const app = appDoc.data();
    if (app.employerId !== employerId) {
      throw new Error('Unauthorized to create offer');
    }

    if (!offerData.salary || offerData.salary <= 0) {
      throw new Error('Invalid salary amount');
    }

    const offer = {
      offerId: this.db.collection('offers').doc().id,
      applicationId: applicationId,
      candidateId: app.candidateId,
      employerId: employerId,
      jobId: app.jobId,
      salary: offerData.salary,
      salaryType: offerData.salaryType || 'hourly', // hourly, monthly, annual
      startDate: new Date(offerData.startDate),
      position: offerData.position || null,
      benefits: offerData.benefits || [],
      terms: offerData.terms || '',
      notes: offerData.notes || '',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      status: 'pending', // pending, accepted, rejected, expired, withdrawn
      respondedAt: null,
      offerletter: null
    };

    const offerRef = this.db.collection('offers').doc(offer.offerId);
    await offerRef.set(offer);

    // Update application status
    await appRef.update({
      status: 'offered',
      offerDetails: offer,
      updatedAt: new Date()
    });

    return offer;
  }

  async respondToOffer(offerId, candidateId, response) {
    const offerRef = this.db.collection('offers').doc(offerId);
    const offerDoc = await offerRef.get();

    if (!offerDoc.exists) {
      throw new Error('Offer not found');
    }

    const offer = offerDoc.data();
    if (offer.candidateId !== candidateId) {
      throw new Error('Unauthorized');
    }

    if (offer.status !== 'pending') {
      throw new Error('Offer is no longer valid');
    }

    if (new Date() > offer.expiresAt) {
      await offerRef.update({ status: 'expired', updatedAt: new Date() });
      throw new Error('Offer has expired');
    }

    const validResponses = ['accept', 'reject', 'negotiate'];
    if (!validResponses.includes(response)) {
      throw new Error('Invalid response');
    }

    const newStatus = response === 'accept' ? 'accepted' : response === 'reject' ? 'rejected' : 'negotiating';

    await offerRef.update({
      status: newStatus,
      respondedAt: new Date(),
      updatedAt: new Date()
    });

    // Update application status
    if (response === 'accept') {
      await this.db.collection('jobApplications').doc(offer.applicationId).update({
        status: 'hired',
        updatedAt: new Date()
      });
    } else if (response === 'reject') {
      await this.db.collection('jobApplications').doc(offer.applicationId).update({
        status: 'rejected',
        updatedAt: new Date()
      });
    }

    return { success: true, message: `Offer ${response}ed`, newStatus: newStatus };
  }

  async generateOfferLetter(offerId, employerId) {
    const offerRef = this.db.collection('offers').doc(offerId);
    const offerDoc = await offerRef.get();

    if (!offerDoc.exists) {
      throw new Error('Offer not found');
    }

    const offer = offerDoc.data();
    if (offer.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    const letterContent = `
OFFER LETTER

Position: ${offer.position || 'Not Specified'}
Salary: ₹${offer.salary} ${offer.salaryType}
Start Date: ${new Date(offer.startDate).toLocaleDateString()}

Benefits:
${offer.benefits.map(b => `- ${b}`).join('\n')}

Terms & Conditions:
${offer.terms}

Offer valid until: ${new Date(offer.expiresAt).toLocaleDateString()}
    `;

    await offerRef.update({
      offerletter: letterContent,
      updatedAt: new Date()
    });

    return { success: true, letterContent: letterContent };
  }

  // ==================== HIRING PIPELINE ====================

  async getHiringPipeline(employerId) {
    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('employerId', '==', employerId)
      .get();

    const applications = applicationsSnapshot.docs.map(doc => doc.data());

    const pipeline = {
      applied: applications.filter(a => a.status === 'applied').length,
      reviewed: applications.filter(a => a.status === 'reviewed').length,
      shortlisted: applications.filter(a => a.status === 'shortlisted').length,
      interview: applications.filter(a => a.status === 'interview').length,
      offered: applications.filter(a => a.status === 'offered').length,
      hired: applications.filter(a => a.status === 'hired').length,
      rejected: applications.filter(a => a.status === 'rejected').length,
      total: applications.length
    };

    // Calculate conversion rates
    const conversionRates = {
      reviewRate: (pipeline.reviewed / pipeline.applied * 100).toFixed(1) + '%',
      shortlistRate: (pipeline.shortlisted / pipeline.reviewed * 100).toFixed(1) + '%',
      interviewRate: (pipeline.interview / pipeline.shortlisted * 100).toFixed(1) + '%',
      offerRate: (pipeline.offered / pipeline.interview * 100).toFixed(1) + '%',
      hireRate: (pipeline.hired / pipeline.offered * 100).toFixed(1) + '%'
    };

    return { pipeline, conversionRates };
  }

  async trackHiringPipeline(jobId, employerId) {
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

    const pipelineData = {
      jobId: jobId,
      jobTitle: job.title,
      positionsAvailable: job.positionsAvailable,
      applied: applications.filter(a => a.status === 'applied').length,
      reviewed: applications.filter(a => a.status === 'reviewed').length,
      shortlisted: applications.filter(a => a.status === 'shortlisted').length,
      interview: applications.filter(a => a.status === 'interview').length,
      offered: applications.filter(a => a.status === 'offered').length,
      hired: applications.filter(a => a.status === 'hired').length,
      rejected: applications.filter(a => a.status === 'rejected').length,
      total: applications.length,
      avgTimeToHire: this.calculateAverageTimeToHire(applications)
    };

    // Save to database
    const pipelineRef = this.db.collection('hiring_pipeline').doc(jobId);
    await pipelineRef.set(pipelineData, { merge: true });

    return pipelineData;
  }

  calculateAverageTimeToHire(applications) {
    const hiredApps = applications.filter(a => a.status === 'hired' && a.appliedAt);
    if (hiredApps.length === 0) return 0;

    const totalDays = hiredApps.reduce((sum, app) => {
      const daysToHire = Math.floor((new Date() - new Date(app.appliedAt)) / (1000 * 60 * 60 * 24));
      return sum + daysToHire;
    }, 0);

    return Math.round(totalDays / hiredApps.length);
  }

  async getJobApplicants(jobId, employerId, filters = {}) {
    const jobRef = this.db.collection('jobs').doc(jobId);
    const jobDoc = await jobRef.get();

    if (!jobDoc.exists) {
      throw new Error('Job not found');
    }

    const job = jobDoc.data();
    if (job.employerId !== employerId) {
      throw new Error('Unauthorized');
    }

    let query = this.db.collection('jobApplications').where('jobId', '==', jobId);

    if (filters.status) {
      query = query.where('status', '==', filters.status);
    }

    const snapshot = await query.orderBy('appliedAt', 'desc').get();

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  }

  async getHiringAnalytics(employerId, timeRange = 'month') {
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
      default:
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    const filteredApps = applications.filter(a => new Date(a.appliedAt) >= startDate);

    return {
      timeRange: timeRange,
      periodStart: startDate,
      periodEnd: now,
      totalApplications: filteredApps.length,
      avgApplicationsPerDay: (filteredApps.length / Math.ceil((now - startDate) / (1000 * 60 * 60 * 24))).toFixed(1),
      hireRate: (filteredApps.filter(a => a.status === 'hired').length / filteredApps.length * 100).toFixed(1) + '%',
      rejectionRate: (filteredApps.filter(a => a.status === 'rejected').length / filteredApps.length * 100).toFixed(1) + '%',
      pendingApplications: filteredApps.filter(a => a.status === 'applied').length,
      avgTimeToHire: this.calculateAverageTimeToHire(filteredApps)
    };
  }
}

export default InterviewService;
