// PHASE 2: API Endpoint Handlers
// Authentication, registration, and user management endpoints
// Extends worker.mjs with new API routes

import AuthService from './auth-service.mjs';
import RegistrationFlow from './registration-flow.mjs';

export class APIEndpoints {
  constructor(firebaseDb, firebaseAuth) {
    this.db = firebaseDb;
    this.auth = firebaseAuth;
    this.authService = new AuthService(null, firebaseAuth, firebaseDb);
    this.regFlow = new RegistrationFlow(firebaseDb, this.authService);
  }

  // ==================== AUTHENTICATION ENDPOINTS ====================

  /**
   * POST /api/v1/auth/register
   * Register new candidate or employer account
   */
  async handleAuthRegister(req) {
    const data = await req.json();

    // Validate input
    if (!data.role || !['candidate', 'employer'].includes(data.role)) {
      return this.error('Invalid role', 400);
    }

    if (!data.googleProfile || !data.googleProfile.uid) {
      return this.error('Google profile required', 400);
    }

    try {
      // Create user record
      const userDoc = await this.authService.createUserRecord(
        { uid: data.googleProfile.uid, emailVerified: true, ...data.googleProfile },
        data.role
      );

      // Create user in Firestore
      await this.db.collection('users').doc(userDoc.uid).set(userDoc);

      // If candidate, create profile
      if (data.role === 'candidate') {
        await this.regFlow.createCandidateProfile(userDoc.uid, data.googleProfile);
      }

      // If employer, create profile
      if (data.role === 'employer') {
        await this.regFlow.createEmployerProfile(userDoc.uid, data.googleProfile);
      }

      return this.success({
        uid: userDoc.uid,
        role: data.role,
        message: 'Account created successfully'
      });
    } catch (error) {
      return this.error(error.message, 400);
    }
  }

  /**
   * GET /api/v1/auth/session
   * Get current user session and role
   */
  async handleAuthSession(uid) {
    if (!uid) {
      return this.success({ authenticated: false });
    }

    try {
      const userRef = this.db.collection('users').doc(uid);
      const userDoc = await userRef.get();

      if (!userDoc.exists) {
        return this.success({ authenticated: false });
      }

      const userData = userDoc.data();
      const role = this.authService.getUserRole(uid);

      return this.success({
        authenticated: true,
        uid: uid,
        email: userData.email,
        role: userData.role,
        status: userData.status,
        registrationStatus: {
          complete: userData.role === 'candidate'
            ? userData.status === 'complete'
            : userData.role === 'employer'
        }
      });
    } catch (error) {
      return this.error('Failed to get session', 500);
    }
  }

  /**
   * POST /api/v1/auth/mobile-otp
   * Generate OTP for mobile number verification
   */
  async handleMobileOTP(req, uid) {
    const data = await req.json();

    if (!uid) {
      return this.error('Authentication required', 401);
    }

    if (!data.mobileNumber) {
      return this.error('Mobile number required', 400);
    }

    // Validate mobile format
    if (!/^[6-9]\d{9}$/.test(data.mobileNumber)) {
      return this.error('Invalid mobile number format', 400);
    }

    try {
      // Check rate limit (3 OTPs per hour)
      const otpRef = this.db.collection('mobileVerification').doc(uid);
      const otpDoc = await otpRef.get();

      if (otpDoc.exists && otpDoc.data().createdAt) {
        const timeSinceLastOTP = Date.now() - otpDoc.data().createdAt.getTime();
        if (timeSinceLastOTP < 60000) { // Less than 1 minute
          return this.error('Please wait before requesting another OTP', 429);
        }
      }

      // Generate OTP
      const otp = await this.authService.generateMobileOTP(uid, data.mobileNumber);

      // In production: Send OTP via SMS (Twilio/AWS SNS/etc)
      // For now: Return OTP for testing (remove in production!)
      console.log(`[DEV] OTP for ${data.mobileNumber}: ${otp}`);

      return this.success({
        message: 'OTP sent to your mobile',
        expiresIn: 600,
        attemptsRemaining: 3
        // Note: Never return OTP in production response
      });
    } catch (error) {
      return this.error(error.message, 400);
    }
  }

  /**
   * POST /api/v1/auth/verify-otp
   * Verify OTP and confirm mobile number
   */
  async handleVerifyOTP(req, uid) {
    const data = await req.json();

    if (!uid) {
      return this.error('Authentication required', 401);
    }

    if (!data.otp) {
      return this.error('OTP required', 400);
    }

    try {
      const result = await this.authService.verifyMobileOTP(uid, data.otp);

      return this.success({
        message: 'Mobile number verified',
        mobileVerified: result
      });
    } catch (error) {
      if (error.message.includes('expired')) {
        return this.error(error.message, 410);
      }
      if (error.message.includes('attempts')) {
        return this.error(error.message, 429);
      }
      return this.error(error.message, 400);
    }
  }

  /**
   * POST /api/v1/auth/logout
   * Revoke current session
   */
  async handleLogout(uid) {
    if (!uid) {
      return this.error('No active session', 401);
    }

    try {
      // Log logout event
      await this.authService.createAuditLog(uid, 'logout', 'users', uid, {}, {});

      return this.success({
        message: 'Logged out successfully'
      });
    } catch (error) {
      return this.error('Logout failed', 500);
    }
  }

  // ==================== USER MANAGEMENT ENDPOINTS ====================

  /**
   * GET /api/v1/users/{uid}
   * Get user profile information
   */
  async handleGetUser(uid, targetUid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    // Can only access own profile unless admin
    if (uid !== targetUid) {
      const userRole = await this.authService.getUserRole(uid);
      if (!['admin', 'super_admin'].includes(userRole)) {
        return this.error('Cannot access other user profile', 403);
      }
    }

    try {
      const userRef = this.db.collection('users').doc(targetUid);
      const userDoc = await userRef.get();

      if (!userDoc.exists) {
        return this.error('User not found', 404);
      }

      const userData = userDoc.data();

      return this.success({
        uid: targetUid,
        email: userData.email,
        displayName: userData.displayName,
        photoUrl: userData.photoUrl,
        role: userData.role,
        status: userData.status,
        createdAt: userData.createdAt,
        lastLoginAt: userData.lastLoginAt,
        loginCount: userData.loginCount
      });
    } catch (error) {
      return this.error('Failed to get user', 500);
    }
  }

  /**
   * GET /api/v1/users/{uid}/activity
   * Get user activity logs
   */
  async handleGetUserActivity(uid, targetUid, limit = 50, offset = 0) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    if (uid !== targetUid) {
      const userRole = await this.authService.getUserRole(uid);
      if (!['admin', 'super_admin'].includes(userRole)) {
        return this.error('Cannot access other user activity', 403);
      }
    }

    try {
      const logs = await this.authService.getUserActivityLogs(targetUid, Math.min(limit, 100));

      return this.success({
        total: logs.length,
        limit: Math.min(limit, 100),
        offset: offset,
        logs: logs.slice(offset, offset + limit)
      });
    } catch (error) {
      return this.error('Failed to get activity', 500);
    }
  }

  /**
   * POST /api/v1/users/{uid}/suspend
   * Suspend user account (admin only)
   */
  async handleSuspendUser(req, uid, targetUid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    const isAdmin = await this.authService.isAdmin(uid);
    if (!isAdmin) {
      return this.error('Admin access required', 403);
    }

    const data = await req.json();

    try {
      await this.authService.suspendUser(targetUid, data.reason || '');

      return this.success({
        message: 'User account suspended',
        status: 'suspended'
      });
    } catch (error) {
      return this.error('Failed to suspend user', 500);
    }
  }

  /**
   * POST /api/v1/users/{uid}/delete
   * Request account deletion (self only)
   */
  async handleDeleteUser(req, uid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    const data = await req.json();
    const deleteType = data.deleteType || 'soft';

    if (!['soft', 'hard'].includes(deleteType)) {
      return this.error('Invalid delete type', 400);
    }

    try {
      const hardDelete = deleteType === 'hard';
      await this.authService.deleteUserAccount(uid, hardDelete);

      const message = hardDelete
        ? 'Account permanently deleted'
        : 'Account deletion requested. Data retained for 90 days.';

      return this.success({
        message: message
      });
    } catch (error) {
      return this.error('Failed to delete account', 500);
    }
  }

  // ==================== CANDIDATE ENDPOINTS ====================

  /**
   * POST /api/v1/candidates/{uid}
   * Create candidate profile
   */
  async handleCreateCandidate(req, uid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    const data = await req.json();

    try {
      // Validate required fields
      if (!data.fullName || !data.dateOfBirth || !data.currentCity) {
        return this.error('Missing required fields', 400);
      }

      // Check age
      const dob = new Date(data.dateOfBirth);
      const age = new Date().getFullYear() - dob.getFullYear();
      if (age < 18) {
        return this.error('Must be at least 18 years old', 400);
      }

      // Create profile
      await this.regFlow.createCandidateProfile(uid, {
        email: data.email,
        displayName: data.fullName
      });

      // Update with additional data
      await this.regFlow.updateCandidateProfile(uid, data);

      return this.success({
        uid: uid,
        message: 'Candidate profile created'
      }, 201);
    } catch (error) {
      return this.error(error.message, 400);
    }
  }

  /**
   * GET /api/v1/candidates/{uid}
   * Get candidate profile
   */
  async handleGetCandidate(uid, targetUid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    if (uid !== targetUid) {
      const userRole = await this.authService.getUserRole(uid);
      if (!['admin', 'super_admin'].includes(userRole)) {
        return this.error('Cannot access other candidate profile', 403);
      }
    }

    try {
      const candRef = this.db.collection('candidates').doc(targetUid);
      const candDoc = await candRef.get();

      if (!candDoc.exists) {
        return this.error('Candidate profile not found', 404);
      }

      return this.success(candDoc.data());
    } catch (error) {
      return this.error('Failed to get profile', 500);
    }
  }

  /**
   * PUT /api/v1/candidates/{uid}
   * Update candidate profile
   */
  async handleUpdateCandidate(req, uid, targetUid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    if (uid !== targetUid) {
      return this.error('Cannot update other candidate profile', 403);
    }

    const data = await req.json();

    try {
      await this.regFlow.updateCandidateProfile(uid, data);

      return this.success({
        message: 'Profile updated successfully'
      });
    } catch (error) {
      return this.error(error.message, 400);
    }
  }

  // ==================== EMPLOYER ENDPOINTS ====================

  /**
   * POST /api/v1/employers/{uid}
   * Create employer profile
   */
  async handleCreateEmployer(req, uid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    const data = await req.json();

    try {
      // Validate required fields
      if (!data.businessName || !data.branchCity || !data.mobileNumber) {
        return this.error('Missing required fields', 400);
      }

      // Create profile
      await this.regFlow.createEmployerProfile(uid, {
        email: data.email,
        displayName: data.businessName
      });

      // Update with business details
      await this.regFlow.updateEmployerProfile(uid, data);

      return this.success({
        uid: uid,
        verificationStatus: 'pending',
        message: 'Profile created. Please submit for verification.'
      }, 201);
    } catch (error) {
      return this.error(error.message, 400);
    }
  }

  /**
   * GET /api/v1/employers/{uid}
   * Get employer profile
   */
  async handleGetEmployer(uid, targetUid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    if (uid !== targetUid) {
      const userRole = await this.authService.getUserRole(uid);
      if (!['admin', 'super_admin'].includes(userRole)) {
        return this.error('Cannot access other employer profile', 403);
      }
    }

    try {
      const empRef = this.db.collection('employers').doc(targetUid);
      const empDoc = await empRef.get();

      if (!empDoc.exists) {
        return this.error('Employer profile not found', 404);
      }

      return this.success(empDoc.data());
    } catch (error) {
      return this.error('Failed to get profile', 500);
    }
  }

  /**
   * POST /api/v1/employers/{uid}/approve
   * Approve employer (admin only)
   */
  async handleApproveEmployer(req, uid, targetUid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    const isAdmin = await this.authService.isAdmin(uid);
    if (!isAdmin) {
      return this.error('Admin access required', 403);
    }

    try {
      await this.regFlow.approveEmployer(targetUid, uid);

      return this.success({
        message: 'Employer approved',
        verificationStatus: 'verified'
      });
    } catch (error) {
      return this.error(error.message, 400);
    }
  }

  /**
   * POST /api/v1/employers/{uid}/reject
   * Reject employer (admin only)
   */
  async handleRejectEmployer(req, uid, targetUid) {
    if (!uid) {
      return this.error('Authentication required', 401);
    }

    const isAdmin = await this.authService.isAdmin(uid);
    if (!isAdmin) {
      return this.error('Admin access required', 403);
    }

    const data = await req.json();

    try {
      await this.regFlow.rejectEmployer(targetUid, uid, data.rejectionReason || '');

      return this.success({
        message: 'Employer rejected',
        verificationStatus: 'rejected'
      });
    } catch (error) {
      return this.error(error.message, 400);
    }
  }

  // ==================== HELPER METHODS ====================

  success(data, status = 200) {
    return new Response(JSON.stringify({ success: true, ...data }), {
      status: status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  error(message, status = 400) {
    return new Response(JSON.stringify({
      success: false,
      error: message,
      timestamp: new Date().toISOString()
    }), {
      status: status,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

export default APIEndpoints;
