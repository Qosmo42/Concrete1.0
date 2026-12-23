// PHASE 2: Registration Flow Handler
// Manages candidate and employer registration workflows

export class RegistrationFlow {
  constructor(firebaseDb, authService) {
    this.db = firebaseDb;
    this.authService = authService;
  }

  // ==================== CANDIDATE REGISTRATION ====================

  // Create initial candidate profile
  async createCandidateProfile(uid, googleProfile) {
    const candidateProfile = {
      userId: uid,
      email: googleProfile.email,
      fullName: googleProfile.displayName || '',
      mobileNumber: '',
      mobileVerified: false,
      dateOfBirth: '', // YYYY-MM-DD
      currentCity: '',
      preferredLocality: '',
      education: {
        institutionName: '',
        degree: '',
        year: new Date().getFullYear()
      },
      skills: [],
      bio: '',
      experience: '', // 'Fresher' or 'Experienced'
      languages: [],
      availability: {
        weekdays: {
          Mon: [540, 1080], // 9 AM - 6 PM (minutes)
          Tue: [540, 1080],
          Wed: [540, 1080],
          Thu: [540, 1080],
          Fri: [540, 1080],
          Sat: [],
          Sun: []
        },
        minDaysPerWeek: 2,
        maxDaysPerWeek: 5,
        preferredShift: 'morning'
      },
      expectations: {
        minHourlyRate: 0,
        maxHourlyRate: 0,
        preferredIndustries: []
      },
      resume: {
        fileName: '',
        uploadedAt: null,
        fileSize: 0
      },
      profilePhoto: {
        url: googleProfile.photoURL || '',
        uploadedAt: new Date()
      },
      privacySettings: {
        profileVisible: true,
        emailVisible: false,
        phoneVisible: false
      },
      createdAt: new Date(),
      updatedAt: new Date(),
      status: 'incomplete' // Will be 'complete' after all required fields filled
    };

    const candRef = this.db.collection('candidates').doc(uid);
    await candRef.set(candidateProfile);

    return candidateProfile;
  }

  // Update candidate profile during registration
  async updateCandidateProfile(uid, updates) {
    const allowedFields = [
      'fullName', 'mobileNumber', 'dateOfBirth', 'currentCity', 'preferredLocality',
      'education', 'skills', 'bio', 'experience', 'languages', 'availability', 'expectations'
    ];

    // Filter only allowed fields
    const filteredUpdates = {};
    for (const field of allowedFields) {
      if (field in updates) {
        filteredUpdates[field] = updates[field];
      }
    }

    // Validation
    this.validateCandidateData(filteredUpdates);

    // Add update timestamp
    filteredUpdates.updatedAt = new Date();

    // Check if profile is now complete
    const candRef = this.db.collection('candidates').doc(uid);
    const candDoc = await candRef.get();

    if (candDoc.exists) {
      const currentData = candDoc.data();
      const mergedData = { ...currentData, ...filteredUpdates };

      if (this.isCandidateProfileComplete(mergedData)) {
        filteredUpdates.status = 'complete';
      }
    }

    await candRef.update(filteredUpdates);

    return {
      success: true,
      message: 'Profile updated successfully'
    };
  }

  // Validate candidate profile data
  validateCandidateData(data) {
    if (data.mobileNumber && !this.authService.validateMobileNumber(data.mobileNumber)) {
      throw new Error('Invalid mobile number');
    }

    if (data.dateOfBirth) {
      const dob = new Date(data.dateOfBirth);
      const age = new Date().getFullYear() - dob.getFullYear();
      if (age < 18) {
        throw new Error('Must be at least 18 years old');
      }
    }

    if (data.education) {
      if (!data.education.institutionName || !data.education.degree) {
        throw new Error('Education details incomplete');
      }
    }

    if (data.availability) {
      this.validateAvailability(data.availability);
    }

    return true;
  }

  // Validate availability schedule
  validateAvailability(availability) {
    const validDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    for (const day of validDays) {
      if (availability.weekdays[day] && availability.weekdays[day].length === 2) {
        const [start, end] = availability.weekdays[day];
        if (start >= end || start < 0 || end > 1440) {
          throw new Error(`Invalid time slot for ${day}`);
        }
      }
    }

    if (availability.minDaysPerWeek < 1 || availability.maxDaysPerWeek > 7) {
      throw new Error('Invalid working days range');
    }

    return true;
  }

  // Check if candidate profile is complete
  isCandidateProfileComplete(profile) {
    return !!(
      profile.fullName &&
      profile.mobileNumber &&
      profile.mobileVerified &&
      profile.dateOfBirth &&
      profile.currentCity &&
      profile.education?.institutionName &&
      profile.education?.degree &&
      profile.skills &&
      profile.skills.length > 0 &&
      profile.experience &&
      profile.bio
    );
  }

  // ==================== EMPLOYER REGISTRATION ====================

  // Create initial employer profile
  async createEmployerProfile(uid, googleProfile) {
    const employerProfile = {
      userId: uid,
      businessName: '',
      businessType: '', // 'individual', 'partnership', 'pvt_ltd', 'startup', 'ngo'
      registeredAddress: '',
      branchCity: '',
      branchArea: '',
      officialEmail: googleProfile.email,
      contactPersonName: googleProfile.displayName || '',
      mobileNumber: '',
      companyWebsite: '',
      registrationNumber: '',
      verificationStatus: 'pending',
      verificationDetails: {
        submittedAt: new Date(),
        reviewedBy: null,
        reviewedAt: null,
        rejectionReason: null
      },
      documentUrls: [],
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const empRef = this.db.collection('employers').doc(uid);
    await empRef.set(employerProfile);

    return employerProfile;
  }

  // Update employer profile during registration
  async updateEmployerProfile(uid, updates) {
    const allowedFields = [
      'businessName', 'businessType', 'registeredAddress', 'branchCity', 'branchArea',
      'contactPersonName', 'mobileNumber', 'companyWebsite', 'registrationNumber'
    ];

    const filteredUpdates = {};
    for (const field of allowedFields) {
      if (field in updates) {
        filteredUpdates[field] = updates[field];
      }
    }

    // Validation
    this.validateEmployerData(filteredUpdates);

    filteredUpdates.updatedAt = new Date();

    const empRef = this.db.collection('employers').doc(uid);
    await empRef.update(filteredUpdates);

    return {
      success: true,
      message: 'Business details updated successfully'
    };
  }

  // Validate employer data
  validateEmployerData(data) {
    if (data.businessName && data.businessName.length < 2) {
      throw new Error('Business name too short');
    }

    if (data.mobileNumber && !this.authService.validateMobileNumber(data.mobileNumber)) {
      throw new Error('Invalid mobile number');
    }

    if (data.businessType && !['individual', 'partnership', 'pvt_ltd', 'startup', 'ngo'].includes(data.businessType)) {
      throw new Error('Invalid business type');
    }

    if (data.companyWebsite) {
      try {
        new URL(data.companyWebsite);
      } catch {
        throw new Error('Invalid company website URL');
      }
    }

    return true;
  }

  // Submit employer for verification (admin review)
  async submitEmployerForVerification(uid, documentUrls = []) {
    const empRef = this.db.collection('employers').doc(uid);
    const empDoc = await empRef.get();

    if (!empDoc.exists) {
      throw new Error('Employer profile not found');
    }

    const data = empDoc.data();

    // Validate required fields
    if (!data.businessName || !data.branchCity || !data.mobileNumber) {
      throw new Error('Required fields missing for verification');
    }

    await empRef.update({
      verificationStatus: 'under_review',
      documentUrls: documentUrls,
      'verificationDetails.submittedAt': new Date()
    });

    return {
      success: true,
      message: 'Submission sent for review. We will notify you within 48 hours.'
    };
  }

  // Admin: Approve employer (called by admin API)
  async approveEmployer(uid, adminUid) {
    const empRef = this.db.collection('employers').doc(uid);

    await empRef.update({
      verificationStatus: 'verified',
      'verificationDetails.reviewedBy': adminUid,
      'verificationDetails.reviewedAt': new Date()
    });

    // Create organization for free tier
    await this.createEmployerOrganization(uid);

    // Log audit
    await this.authService.createAuditLog(adminUid, 'employer_approved', 'employers', uid,
      {verificationStatus: 'pending'}, {verificationStatus: 'verified'}
    );

    return {
      success: true,
      message: 'Employer approved'
    };
  }

  // Admin: Reject employer
  async rejectEmployer(uid, adminUid, rejectionReason) {
    const empRef = this.db.collection('employers').doc(uid);

    await empRef.update({
      verificationStatus: 'rejected',
      'verificationDetails.reviewedBy': adminUid,
      'verificationDetails.reviewedAt': new Date(),
      'verificationDetails.rejectionReason': rejectionReason
    });

    await this.authService.createAuditLog(adminUid, 'employer_rejected', 'employers', uid,
      {verificationStatus: 'pending'}, {verificationStatus: 'rejected'}
    );

    return {
      success: true,
      message: 'Employer rejected'
    };
  }

  // Create organization for employer (free tier)
  async createEmployerOrganization(employerUid) {
    const orgRef = this.db.collection('organizations').doc();

    const empDoc = await this.db.collection('employers').doc(employerUid).get();
    const empData = empDoc.data();

    const org = {
      name: empData.businessName,
      businessName: empData.businessName,
      owner: employerUid,
      createdBy: employerUid,
      members: [
        {
          uid: employerUid,
          role: 'owner',
          addedAt: new Date(),
          addedBy: employerUid
        }
      ],
      branchLocations: [
        {
          city: empData.branchCity,
          area: empData.branchArea,
          address: empData.registeredAddress
        }
      ],
      subscription: {
        plan: 'free',
        monthlyPostingQuota: 3,
        postsUsedThisMonth: 0,
        quotaResetDate: this.getMonthlyResetDate()
      },
      createdAt: new Date(),
      updatedAt: new Date(),
      status: 'active'
    };

    await orgRef.set(org);
    return org;
  }

  // Get monthly quota reset date (IST timezone)
  getMonthlyResetDate() {
    const now = new Date();
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return nextMonth;
  }

  // Get registration status
  async getRegistrationStatus(uid) {
    const userRef = this.db.collection('users').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      return { registered: false, role: 'guest' };
    }

    const role = userDoc.data().role;

    if (role === 'candidate') {
      const candRef = this.db.collection('candidates').doc(uid);
      const candDoc = await candRef.get();
      return {
        registered: candDoc.exists,
        role: 'candidate',
        complete: candDoc.exists && candDoc.data().status === 'complete'
      };
    }

    if (role === 'employer') {
      const empRef = this.db.collection('employers').doc(uid);
      const empDoc = await empRef.get();
      if (empDoc.exists) {
        return {
          registered: true,
          role: 'employer',
          verificationStatus: empDoc.data().verificationStatus
        };
      }
    }

    return { registered: false, role };
  }
}

export default RegistrationFlow;
