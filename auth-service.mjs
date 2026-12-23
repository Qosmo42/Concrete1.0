// PHASE 2: Authentication Service
// Handles Google Sign-In, Firebase auth, OTP verification, and session management

export class AuthService {
  constructor(firebaseApp, firebaseAuth, firebaseDb) {
    this.app = firebaseApp;
    this.auth = firebaseAuth;
    this.db = firebaseDb;
  }

  // Validate Firebase user is authenticated with Google
  validateGoogleUser(user) {
    if (!user) return null;
    if (!user.emailVerified) throw new Error('Email verification required');

    const googleProvider = user.providerData.find(p => p.providerId === 'google.com');
    if (!googleProvider) throw new Error('Google authentication required');

    return {
      uid: user.uid,
      email: user.email,
      displayName: googleProvider.displayName || user.displayName,
      photoURL: googleProvider.photoURL,
      emailVerified: user.emailVerified,
      googleId: googleProvider.uid
    };
  }

  // Create user document in Firestore after Google sign-in
  async createUserRecord(user, role = 'candidate') {
    const googleProfile = this.validateGoogleUser(user);

    const userDoc = {
      uid: user.uid,
      email: googleProfile.email,
      googleId: googleProfile.googleId,
      displayName: googleProfile.displayName,
      photoUrl: googleProfile.photoURL || '',
      role: role, // 'candidate', 'employer', or 'admin'
      status: 'active',
      emailVerified: true,
      createdAt: new Date(),
      lastLoginAt: new Date(),
      loginCount: 1,
      metadata: {
        signInProvider: 'google.com',
        lastActivity: new Date()
      }
    };

    return userDoc;
  }

  // Update last login timestamp
  async recordLogin(uid) {
    const userRef = this.db.collection('users').doc(uid);
    const userDoc = await userRef.get();

    if (userDoc.exists) {
      const loginCount = (userDoc.data().loginCount || 0) + 1;
      await userRef.update({
        lastLoginAt: new Date(),
        loginCount: loginCount,
        'metadata.lastActivity': new Date()
      });
    }
  }

  // Check if user has completed registration
  async isRegistrationComplete(uid, role) {
    if (role === 'candidate') {
      const candRef = this.db.collection('candidates').doc(uid);
      const candDoc = await candRef.get();
      return candDoc.exists && candDoc.data().status === 'complete';
    }

    if (role === 'employer') {
      const empRef = this.db.collection('employers').doc(uid);
      const empDoc = await empRef.get();
      return empDoc.exists;
    }

    return false;
  }

  // Suspend user account
  async suspendUser(uid, reason = '') {
    const userRef = this.db.collection('users').doc(uid);
    await userRef.update({
      status: 'suspended',
      'metadata.suspendedAt': new Date(),
      'metadata.suspendReason': reason
    });

    // Log audit event
    await this.createAuditLog(uid, 'account_suspended', 'users', uid, {status: 'active'}, {status: 'suspended'});
  }

  // Reactivate suspended account
  async reactivateUser(uid) {
    const userRef = this.db.collection('users').doc(uid);
    await userRef.update({
      status: 'active',
      'metadata.reactivatedAt': new Date()
    });

    await this.createAuditLog(uid, 'account_reactivated', 'users', uid, {status: 'suspended'}, {status: 'active'});
  }

  // Soft delete user account (data retention)
  async deleteUserAccount(uid, hardDelete = false) {
    const userRef = this.db.collection('users').doc(uid);

    if (hardDelete) {
      // Permanently delete user and all associated data
      await userRef.delete();

      // Delete candidate profile if exists
      const candRef = this.db.collection('candidates').doc(uid);
      const candDoc = await candRef.get();
      if (candDoc.exists) {
        await candRef.delete();
      }
    } else {
      // Soft delete: mark as deleted but keep data for 90 days
      await userRef.update({
        status: 'deleted',
        'metadata.deletedAt': new Date(),
        'metadata.deletionType': 'soft'
      });
    }

    await this.createAuditLog(uid, 'account_deleted', 'users', uid, {status: 'active'}, {status: 'deleted'});
  }

  // Generate and send OTP for mobile verification
  async generateMobileOTP(uid, mobileNumber) {
    if (!this.validateMobileNumber(mobileNumber)) {
      throw new Error('Invalid mobile number');
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // Hash OTP for storage
    const otpHash = await this.hashOTP(otp);

    const verificationDoc = {
      uid: uid,
      mobileNumber: mobileNumber,
      otpHash: otpHash,
      otpExpires: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
      verified: false,
      attemptCount: 0,
      createdAt: new Date()
    };

    const verRef = this.db.collection('mobileVerification').doc(uid);
    await verRef.set(verificationDoc);

    // In production: Send OTP via SMS service (Twilio, AWS SNS, etc.)
    // For now, return OTP for testing (should NOT be exposed in production)
    return otp;
  }

  // Verify OTP and mark mobile as verified
  async verifyMobileOTP(uid, otp) {
    const verRef = this.db.collection('mobileVerification').doc(uid);
    const verDoc = await verRef.get();

    if (!verDoc.exists) {
      throw new Error('No pending verification');
    }

    const data = verDoc.data();

    // Check expiration
    if (new Date() > data.otpExpires) {
      await verRef.delete();
      throw new Error('OTP expired');
    }

    // Check attempt limit
    if (data.attemptCount >= 3) {
      await verRef.delete();
      throw new Error('Too many attempts. Request new OTP.');
    }

    // Verify OTP
    const otpValid = await this.verifyOTPHash(otp, data.otpHash);

    if (!otpValid) {
      await verRef.update({
        attemptCount: data.attemptCount + 1
      });
      throw new Error('Invalid OTP');
    }

    // Mark as verified
    await verRef.update({
      verified: true
    });

    // Update candidate profile
    const candRef = this.db.collection('candidates').doc(uid);
    const candDoc = await candRef.get();
    if (candDoc.exists) {
      await candRef.update({
        mobileVerified: true,
        updatedAt: new Date()
      });
    }

    await this.createAuditLog(uid, 'mobile_verified', 'mobileVerification', uid, {verified: false}, {verified: true});

    return true;
  }

  // Validate mobile number format (India)
  validateMobileNumber(mobile) {
    return /^[6-9]\d{9}$/.test(mobile);
  }

  // Hash OTP (simple example - use bcrypt in production)
  async hashOTP(otp) {
    // For testing: simple hash. In production use bcrypt or similar
    const encoder = new TextEncoder();
    const data = encoder.encode(otp);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Verify OTP against hash
  async verifyOTPHash(otp, hash) {
    const otpHash = await this.hashOTP(otp);
    return otpHash === hash;
  }

  // Create audit log entry
  async createAuditLog(userId, action, resourceType, resourceId, previousState, newState) {
    const logRef = this.db.collection('auditLogs').doc();
    const auditLog = {
      userId: userId,
      action: action,
      resourceType: resourceType,
      resourceId: resourceId,
      previousState: previousState,
      newState: newState,
      timestamp: new Date(),
      status: 'success'
    };

    await logRef.set(auditLog);
    return logRef.id;
  }

  // Get user role
  async getUserRole(uid) {
    const userRef = this.db.collection('users').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) return 'guest';
    return userDoc.data().role || 'guest';
  }

  // Check if user is admin
  async isAdmin(uid) {
    const role = await this.getUserRole(uid);
    return ['admin', 'super_admin'].includes(role);
  }

  // Get user activity logs
  async getUserActivityLogs(uid, limit = 50) {
    const logsRef = this.db.collection('auditLogs')
      .where('userId', '==', uid)
      .orderBy('timestamp', 'desc')
      .limit(limit);

    const snapshot = await logsRef.get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }
}

export default AuthService;
