// PHASE 6: Candidate Premium Service
// Resume builder, interview prep, recommendations, premium features

export class PremiumService {
  constructor(firebaseDb) {
    this.db = firebaseDb;
  }

  // ==================== PREMIUM SUBSCRIPTION ====================

  async createPremiumSubscription(candidateId, planType) {
    const userRef = this.db.collection('users').doc(candidateId);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      throw new Error('User not found');
    }

    const user = userDoc.data();
    if (user.role !== 'candidate') {
      throw new Error('Only candidates can purchase premium');
    }

    const plans = {
      premium: { price: 999, durationDays: 365, features: ['resume-builder', 'interview-prep', 'recommendations', 'ai-insights'] },
      pro: { price: 1999, durationDays: 365, features: ['resume-builder', 'interview-prep', 'recommendations', 'ai-insights', 'cover-letter', 'priority-support'] }
    };

    if (!plans[planType]) {
      throw new Error('Invalid plan type');
    }

    const plan = plans[planType];
    const now = new Date();
    const endDate = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);

    const subscription = {
      subscriptionId: this.db.collection('premium_subscriptions').doc().id,
      candidateId: candidateId,
      planType: planType,
      status: 'active', // active, cancelled, expired
      startDate: now,
      endDate: endDate,
      price: plan.price,
      currency: 'INR',
      features: plan.features,
      autoRenew: true,
      renewalDate: endDate,
      createdAt: now
    };

    const subRef = this.db.collection('premium_subscriptions').doc(subscription.subscriptionId);
    await subRef.set(subscription);

    // Update user record
    await userRef.update({
      premiumSubscription: subscription.subscriptionId,
      isPremium: true,
      premiumExpiresAt: endDate
    });

    return subscription;
  }

  async getPremiumSubscription(candidateId) {
    const snapshot = await this.db.collection('premium_subscriptions')
      .where('candidateId', '==', candidateId)
      .where('status', '==', 'active')
      .limit(1)
      .get();

    if (snapshot.docs.length === 0) {
      return null;
    }

    return snapshot.docs[0].data();
  }

  async cancelSubscription(candidateId) {
    const subscription = await this.getPremiumSubscription(candidateId);

    if (!subscription) {
      throw new Error('No active subscription found');
    }

    const subRef = this.db.collection('premium_subscriptions').doc(subscription.subscriptionId);
    await subRef.update({
      status: 'cancelled',
      cancelledAt: new Date()
    });

    // Update user record
    await this.db.collection('users').doc(candidateId).update({
      isPremium: false
    });

    return { success: true, message: 'Subscription cancelled' };
  }

  // ==================== RESUME BUILDER ====================

  async createResume(candidateId, resumeData) {
    const subscription = await this.getPremiumSubscription(candidateId);
    if (!subscription) {
      throw new Error('Premium subscription required');
    }

    const resume = {
      resumeId: this.db.collection('resumes').doc().id,
      candidateId: candidateId,
      title: resumeData.title || 'My Resume',
      template: resumeData.template || 'classic',
      sections: {
        personalInfo: resumeData.personalInfo || {},
        summary: resumeData.summary || '',
        experience: resumeData.experience || [],
        education: resumeData.education || [],
        skills: resumeData.skills || [],
        certifications: resumeData.certifications || [],
        projects: resumeData.projects || []
      },
      format: 'pdf',
      createdAt: new Date(),
      updatedAt: new Date(),
      isDraft: true,
      isPublic: false,
      viewCount: 0
    };

    const resumeRef = this.db.collection('resumes').doc(resume.resumeId);
    await resumeRef.set(resume);

    return resume;
  }

  async updateResume(resumeId, candidateId, updates) {
    const resumeRef = this.db.collection('resumes').doc(resumeId);
    const resumeDoc = await resumeRef.get();

    if (!resumeDoc.exists) {
      throw new Error('Resume not found');
    }

    const resume = resumeDoc.data();
    if (resume.candidateId !== candidateId) {
      throw new Error('Unauthorized');
    }

    await resumeRef.update({
      sections: updates.sections || resume.sections,
      title: updates.title || resume.title,
      template: updates.template || resume.template,
      updatedAt: new Date()
    });

    return { success: true, message: 'Resume updated' };
  }

  async publishResume(resumeId, candidateId) {
    const resumeRef = this.db.collection('resumes').doc(resumeId);
    const resumeDoc = await resumeRef.get();

    if (!resumeDoc.exists) {
      throw new Error('Resume not found');
    }

    const resume = resumeDoc.data();
    if (resume.candidateId !== candidateId) {
      throw new Error('Unauthorized');
    }

    await resumeRef.update({
      isDraft: false,
      isPublic: true,
      publishedAt: new Date()
    });

    return { success: true, message: 'Resume published' };
  }

  async downloadResume(resumeId, candidateId, format = 'pdf') {
    const resumeRef = this.db.collection('resumes').doc(resumeId);
    const resumeDoc = await resumeRef.get();

    if (!resumeDoc.exists) {
      throw new Error('Resume not found');
    }

    const resume = resumeDoc.data();
    if (resume.candidateId !== candidateId) {
      throw new Error('Unauthorized');
    }

    const formats = ['pdf', 'docx', 'txt'];
    if (!formats.includes(format)) {
      throw new Error('Invalid format');
    }

    return {
      resumeId: resumeId,
      format: format,
      fileName: `${resume.title}.${format}`,
      downloadUrl: `/api/resumes/${resumeId}/download?format=${format}`,
      downloadedAt: new Date()
    };
  }

  async listResumes(candidateId) {
    const snapshot = await this.db.collection('resumes')
      .where('candidateId', '==', candidateId)
      .orderBy('updatedAt', 'desc')
      .get();

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  }

  async deleteResume(resumeId, candidateId) {
    const resumeRef = this.db.collection('resumes').doc(resumeId);
    const resumeDoc = await resumeRef.get();

    if (!resumeDoc.exists) {
      throw new Error('Resume not found');
    }

    const resume = resumeDoc.data();
    if (resume.candidateId !== candidateId) {
      throw new Error('Unauthorized');
    }

    await resumeRef.delete();
    return { success: true, message: 'Resume deleted' };
  }

  // ==================== INTERVIEW PREPARATION ====================

  async getInterviewPreparation(candidateId, interviewType = 'general') {
    const subscription = await this.getPremiumSubscription(candidateId);
    if (!subscription) {
      throw new Error('Premium subscription required');
    }

    const types = {
      technical: ['algorithms', 'data-structures', 'system-design', 'coding'],
      behavioral: ['teamwork', 'conflict-resolution', 'leadership', 'motivation'],
      hr: ['strengths', 'weaknesses', 'career-goals', 'company-knowledge'],
      general: ['common-questions', 'mock-interviews', 'tips', 'resources']
    };

    const topics = types[interviewType] || types.general;

    const preparation = {
      candidateId: candidateId,
      interviewType: interviewType,
      topics: topics,
      tips: await this.generateInterviewTips(interviewType),
      mockInterviews: await this.getMockInterviews(interviewType),
      resources: await this.getResources(interviewType),
      createdAt: new Date()
    };

    return preparation;
  }

  async generateInterviewTips(interviewType) {
    const tips = {
      technical: [
        'Practice common algorithms on LeetCode',
        'Understand data structures deeply',
        'Practice system design problems',
        'Think aloud while coding',
        'Test your solutions with examples'
      ],
      behavioral: [
        'Use STAR method for answers',
        'Tell authentic stories',
        'Focus on learnings not blame',
        'Ask thoughtful questions',
        'Show enthusiasm for the role'
      ],
      hr: [
        'Research the company thoroughly',
        'Prepare salary expectations',
        'Have 3-5 questions ready',
        'Show cultural fit',
        'Be authentic and confident'
      ],
      general: [
        'Get good sleep before interview',
        'Arrive 10 minutes early',
        'Dress professionally',
        'Maintain eye contact',
        'Follow up with thank you email'
      ]
    };

    return tips[interviewType] || tips.general;
  }

  async getMockInterviews(interviewType) {
    const mockInterviews = [
      {
        mockId: 'mock-1',
        title: `${interviewType} Mock Interview #1`,
        duration: 60,
        difficulty: 'easy',
        feedbackAvailable: true
      },
      {
        mockId: 'mock-2',
        title: `${interviewType} Mock Interview #2`,
        duration: 60,
        difficulty: 'medium',
        feedbackAvailable: true
      },
      {
        mockId: 'mock-3',
        title: `${interviewType} Mock Interview #3`,
        duration: 60,
        difficulty: 'hard',
        feedbackAvailable: true
      }
    ];

    return mockInterviews;
  }

  async getResources(interviewType) {
    const resources = {
      technical: [
        { title: 'LeetCode', url: 'https://leetcode.com', type: 'coding-practice' },
        { title: 'GeeksforGeeks', url: 'https://geeksforgeeks.org', type: 'learning' },
        { title: 'System Design Primer', url: 'https://github.com/donnemartin/system-design-primer', type: 'guide' }
      ],
      behavioral: [
        { title: 'STAR Method Guide', url: '#', type: 'guide' },
        { title: 'Behavioral Interview Questions', url: '#', type: 'practice' },
        { title: 'Success Stories', url: '#', type: 'inspiration' }
      ],
      hr: [
        { title: 'Company Research Guide', url: '#', type: 'guide' },
        { title: 'Salary Negotiation', url: '#', type: 'guide' },
        { title: 'Questions to Ask', url: '#', type: 'practice' }
      ]
    };

    return resources[interviewType] || [];
  }

  // ==================== JOB RECOMMENDATIONS ====================

  async getJobRecommendations(candidateId) {
    const subscription = await this.getPremiumSubscription(candidateId);
    if (!subscription) {
      throw new Error('Premium subscription required');
    }

    const userRef = this.db.collection('users').doc(candidateId);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      throw new Error('User not found');
    }

    const user = userDoc.data();

    // Get all jobs
    const jobsSnapshot = await this.db.collection('jobs')
      .where('status', '==', 'active')
      .get();

    const jobs = jobsSnapshot.docs.map(doc => doc.data());

    // Score and rank jobs
    const recommendations = jobs.map(job => ({
      jobId: job.jobId,
      title: job.title,
      company: job.company,
      matchScore: this.calculateJobMatch(user, job),
      reasons: this.getMatchReasons(user, job),
      appliedDate: null
    }))
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 10);

    return recommendations;
  }

  calculateJobMatch(user, job) {
    let score = 0;

    // Skill match (40%)
    const matchedSkills = (user.skills || []).filter(s =>
      (job.requiredSkills || []).includes(s)
    ).length;
    const skillMatch = (matchedSkills / (job.requiredSkills || []).length) * 40;
    score += skillMatch;

    // Location match (20%)
    const locationMatch = user.preferredCity === job.city ? 20 : 0;
    score += locationMatch;

    // Experience match (20%)
    const experienceMatch = user.experience === job.minExperience ? 20 : 10;
    score += experienceMatch;

    // Salary match (20%)
    const salaryMatch = user.expectedSalary <= job.hourlyRate * 160 ? 20 : 10; // Rough conversion
    score += salaryMatch;

    return Math.min(100, Math.round(score));
  }

  getMatchReasons(user, job) {
    const reasons = [];

    if (user.preferredCity === job.city) {
      reasons.push('Perfect location match');
    }

    const matchedSkills = (user.skills || []).filter(s =>
      (job.requiredSkills || []).includes(s)
    );
    if (matchedSkills.length > 0) {
      reasons.push(`${matchedSkills.length} matching skills`);
    }

    if (user.experience === job.minExperience) {
      reasons.push('Experience level matches');
    }

    return reasons;
  }

  // ==================== PROFILE ENHANCEMENT ====================

  async getProfileEnhancementSuggestions(candidateId) {
    const userRef = this.db.collection('users').doc(candidateId);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      throw new Error('User not found');
    }

    const user = userDoc.data();

    const suggestions = [];
    let completeness = 0;

    // Check completeness
    const fields = ['firstName', 'lastName', 'email', 'phone', 'city', 'skills', 'bio'];
    const filledFields = fields.filter(f => user[f]).length;
    completeness = (filledFields / fields.length) * 100;

    if (!user.bio || user.bio.length < 50) {
      suggestions.push({
        priority: 'high',
        title: 'Add a Professional Bio',
        description: 'A compelling bio helps employers understand you better',
        impact: '+15%'
      });
    }

    if (!user.resume) {
      suggestions.push({
        priority: 'high',
        title: 'Upload Your Resume',
        description: 'Resumes help employers quickly assess your qualifications',
        impact: '+20%'
      });
    }

    if (!user.skills || user.skills.length < 3) {
      suggestions.push({
        priority: 'medium',
        title: 'Add More Skills',
        description: 'More skills increase job recommendation matches',
        impact: '+10%'
      });
    }

    if (!user.profilePhoto) {
      suggestions.push({
        priority: 'low',
        title: 'Add a Profile Photo',
        description: 'A professional photo makes your profile more trustworthy',
        impact: '+5%'
      });
    }

    return {
      candidateId: candidateId,
      completeness: completeness.toFixed(1) + '%',
      suggestions: suggestions,
      estimatedImprovement: suggestions.reduce((sum, s) => sum + parseInt(s.impact), 0) + '%'
    };
  }

  async applyProfileEnhancement(candidateId, enhancements) {
    const userRef = this.db.collection('users').doc(candidateId);

    await userRef.update(enhancements);

    return { success: true, message: 'Profile updated with enhancements' };
  }

  // ==================== PERFORMANCE TRACKING ====================

  async trackApplicationMetrics(candidateId) {
    const applicationsSnapshot = await this.db.collection('jobApplications')
      .where('candidateId', '==', candidateId)
      .get();

    const applications = applicationsSnapshot.docs.map(doc => doc.data());

    const metrics = {
      candidateId: candidateId,
      totalApplications: applications.length,
      applicationsByStatus: applications.reduce((acc, app) => {
        acc[app.status] = (acc[app.status] || 0) + 1;
        return acc;
      }, {}),
      offersReceived: applications.filter(a => a.status === 'offered').length,
      hired: applications.filter(a => a.status === 'hired').length,
      interviewConversionRate: (applications.filter(a => a.status === 'interview').length / applications.length * 100).toFixed(1) + '%',
      offerConversionRate: (applications.filter(a => a.status === 'offered').length / applications.length * 100).toFixed(1) + '%'
    };

    return metrics;
  }

  // ==================== PREMIUM FEATURES HELPERS ====================

  async isPremiumFeatureAvailable(candidateId, feature) {
    const subscription = await this.getPremiumSubscription(candidateId);

    if (!subscription) {
      return false;
    }

    return subscription.features.includes(feature);
  }

  async getFeatureLimit(candidateId, feature) {
    const subscription = await this.getPremiumSubscription(candidateId);

    if (!subscription) {
      return 0;
    }

    const limits = {
      'resume-builder': 5,
      'interview-prep': 'unlimited',
      'recommendations': 'unlimited',
      'ai-insights': 10,
      'cover-letter': 3,
      'priority-support': 'available'
    };

    return limits[feature] || 0;
  }
}

export default PremiumService;
