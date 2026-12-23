# PHASE 2: Detailed Implementation Guide
## Identity, Registration & Account Security

**Status:** Ready for Development  
**Commits:** 3  
**Files Created:** 5  
**Estimated Duration:** 1 week (40 hours)

---

## Overview

Phase 2 builds the complete authentication, registration, and account management system on top of the Phase 1 foundation. All code uses Firebase for backend services and Google Sign-In for authentication.

### Deliverables Completed ✅

1. **Enhanced Firestore Security Rules** (`firestore.rules`)
   - RBAC implementation for 7 user roles
   - Account status management (active, suspended, deleted)
   - Data isolation and permission enforcement
   - Audit logging framework

2. **Authentication Service** (`auth-service.mjs`)
   - Google profile validation
   - User record creation and updates
   - OTP generation and verification
   - Account suspension/deletion logic
   - Audit trail management

3. **Registration Flows** (`registration-flow.mjs`)
   - Candidate profile creation and completion
   - Employer profile creation and verification
   - Organization creation for employers
   - Role-based routing
   - Data validation

4. **Test Suite** (`phase-2-tests.mjs`)
   - 16 comprehensive unit tests
   - Format validation tests
   - Business logic validation
   - Error scenarios

5. **API Specification** (`PHASE_2_API_SPEC.md`)
   - 25+ endpoint specifications
   - Request/response schemas
   - Error handling
   - Rate limiting strategy

---

## Implementation Checklist

### Phase 2.1: Firestore Setup ✅
- [x] Enhance security rules with RBAC
- [x] Create user data models
- [x] Create candidate data model
- [x] Create employer data model
- [x] Create audit log schema
- [x] Create mobile verification schema
- [ ] Deploy rules to Firebase staging
- [ ] Test rules with Firebase emulator

### Phase 2.2: Authentication Service ✅
- [x] Create auth service module
- [x] Implement Google profile validation
- [x] Implement user record creation
- [x] Implement OTP generation
- [x] Implement OTP verification
- [x] Implement account suspension/deletion
- [x] Implement audit logging
- [ ] Implement in backend (Cloud Functions or Worker)
- [ ] Add password reset (future)
- [ ] Add session refresh logic

### Phase 2.3: Registration Flows ✅
- [x] Create registration flow module
- [x] Implement candidate registration
- [x] Implement employer registration
- [x] Implement profile validation
- [x] Implement employer verification workflow
- [ ] Create candidate registration UI
- [ ] Create employer registration UI
- [ ] Integrate with Firebase
- [ ] Add success notifications

### Phase 2.4: Backend API Implementation 🔧 (NEXT)
- [ ] Set up Cloud Functions or Cloudflare Worker
- [ ] Implement `/auth/register` endpoint
- [ ] Implement `/auth/session` endpoint
- [ ] Implement `/auth/mobile-otp` endpoint
- [ ] Implement `/auth/verify-otp` endpoint
- [ ] Implement user management endpoints
- [ ] Implement candidate endpoints
- [ ] Implement employer endpoints
- [ ] Implement admin endpoints
- [ ] Add request validation
- [ ] Add rate limiting
- [ ] Add error handling

### Phase 2.5: Mobile OTP Integration 🔧 (NEXT)
- [ ] Choose SMS provider (Twilio, AWS SNS, etc.)
- [ ] Implement OTP generation service
- [ ] Implement OTP delivery
- [ ] Add delivery confirmation
- [ ] Implement retry logic
- [ ] Add cost tracking

### Phase 2.6: Frontend UI 🔧 (NEXT)
- [ ] Create candidate registration form
- [ ] Create employer registration form
- [ ] Create OTP verification UI
- [ ] Create account settings page
- [ ] Create profile completion wizard
- [ ] Add form validation
- [ ] Add error messages
- [ ] Add loading states
- [ ] Add accessibility features
- [ ] Mobile responsiveness

### Phase 2.7: Testing & Verification 🔧 (NEXT)
- [ ] Unit tests (auth service)
- [ ] Integration tests (Firebase + API)
- [ ] API endpoint tests
- [ ] Security tests
- [ ] E2E tests (complete registration)
- [ ] OTP verification tests
- [ ] Account suspension tests
- [ ] Mobile responsiveness tests
- [ ] Accessibility tests

### Phase 2.8: Deployment & Documentation 🔧 (NEXT)
- [ ] Deploy Firestore rules to staging
- [ ] Deploy backend functions to staging
- [ ] Deploy frontend changes to staging
- [ ] Update documentation
- [ ] Create user guides
- [ ] Create admin guides
- [ ] Performance testing
- [ ] Security review
- [ ] Deploy to production

---

## Implementation Priority

### Critical Path (Minimum Viable Phase 2)

1. **Backend API** - User can register and login
2. **Firebase Rules** - Security enforced
3. **Candidate Registration** - Profile creation flow
4. **Employer Verification** - Admin approval workflow
5. **OTP Verification** - Mobile validation
6. **Account Management** - Suspend/delete functionality

### High Priority (Full Phase 2)

7. **Resume Upload** - Candidate documents
8. **Admin Dashboard** - Approve/reject employers
9. **Activity Logging** - Audit trails
10. **Data Export** - Privacy compliance

### Future (Phase 3+)

11. **Account Linking** - Multiple Google accounts
12. **Multi-factor Auth** - 2FA/TOTP
13. **Account Recovery** - Security questions
14. **Biometric Auth** - Fingerprint/Face ID

---

## Code Structure

```
Mokha/
├── auth-service.mjs           # ✅ Authentication utilities
├── registration-flow.mjs      # ✅ Registration workflows
├── firestore.rules            # ✅ Enhanced security rules
├── PHASE_2_API_SPEC.md        # ✅ API documentation
├── PHASE_2_PLAN.md            # ✅ Implementation plan
├── PHASE_2_IMPLEMENTATION.md  # ✅ This file
├── phase-2-tests.mjs          # ✅ Test suite
│
├── backend/                   # 🔧 To create
│   ├── auth-endpoints.mjs     # Backend API handlers
│   ├── otp-service.mjs        # OTP generation/delivery
│   ├── validators.mjs         # Input validation
│   └── middleware.mjs         # Auth middleware
│
├── frontend/                  # 🔧 To create
│   ├── registration.js        # Registration UI
│   ├── registration.css       # Registration styles
│   ├── otp-verify.js          # OTP verification UI
│   ├── account.js             # Account settings UI
│   └── account.css            # Account styles
│
└── tests/                     # 🔧 To expand
    ├── auth.test.mjs          # Auth service tests
    ├── registration.test.mjs  # Registration flow tests
    ├── api.test.mjs           # API endpoint tests
    └── security.test.mjs      # Security tests
```

---

## Key Implementation Details

### 1. Google Authentication Flow

```
User clicks "Sign in with Google"
↓
Google Sign-In popup
↓
User authenticates
↓
Firebase receives ID token
↓
App validates email_verified
↓
Check if user exists in /users collection
↓
If new: Show registration form
If existing candidate: Redirect to dashboard
If existing employer: Show employer console
If suspended: Show blocked message
```

### 2. Candidate Registration Flow

```
1. Google Sign-In (must verify email)
2. Check if candidate/{uid} exists
   - If yes: Go to dashboard
   - If no: Show registration form
3. Collect required info:
   - Full name
   - Mobile number
   - Date of birth (validate age >= 18)
   - City, locality
   - Education, skills
   - Availability schedule
4. Send OTP to mobile
5. Verify OTP
6. Create candidate/{uid} document
7. Set status = 'complete'
8. Redirect to candidate dashboard
```

### 3. Employer Registration Flow

```
1. Google Sign-In (recommend work email)
2. Check if employer/{uid} exists
   - If yes: Show employer console
   - If no: Show registration form
3. Collect business details:
   - Business name
   - Business type
   - Registered address
   - Branch city/area
   - Contact person
   - Mobile number
   - Company website (optional)
4. Create employer/{uid} document
5. Set status = 'pending' (awaiting admin review)
6. Create organization/{orgId} document
7. Show "Awaiting approval" message
8. Admin reviews and approves
9. Employer can post jobs after approval
```

### 4. OTP Flow

```
User submits mobile number
↓
Generate 6-digit OTP
↓
Hash OTP for storage
↓
Create /mobileVerification/{uid} document
↓
Send OTP via SMS (Twilio/AWS SNS/etc)
↓
User enters OTP
↓
Hash entered OTP
↓
Compare with stored hash
↓
Check expiry (10 minutes)
↓
Check attempts (max 3)
↓
If valid: Mark verified, update candidate profile
↓
If invalid: Increment attempts, show error
```

### 5. Account Suspension

```
Admin initiates suspension via API
↓
Update /users/{uid} status = 'suspended'
↓
Create audit log entry
↓
On next login attempt:
   - Firebase auth succeeds
   - App checks /users/{uid}.status
   - If suspended: Show blocked message
   - Block all data access
   - Block posting/applications
↓
Admin can reactivate
↓
Update /users/{uid} status = 'active'
↓
Create audit log entry
```

### 6. Data Validation

All data must be validated:

```javascript
// Server-side validation (critical)
1. Email format and verification
2. Mobile number format and verification
3. Age >= 18
4. Required fields present
5. String length limits
6. Enum values valid
7. Array contents valid
8. Date formats correct

// Client-side validation (UX only)
1. Same rules for immediate feedback
2. Never trust client validation
3. Always re-validate on server
4. Never expose validation logic in frontend
```

---

## Testing Strategy

### Unit Tests (8-10 tests)
- Input validation functions
- Role hierarchy logic
- Age calculation
- Status transition validation
- OTP generation
- Email/mobile format

### Integration Tests (8-10 tests)
- Complete registration flow (candidate)
- Complete registration flow (employer)
- Google Sign-In → user creation
- OTP generation and verification
- Account suspension workflow
- Audit log creation

### API Tests (5-10 tests)
- POST /auth/register
- POST /auth/mobile-otp
- POST /auth/verify-otp
- GET /users/{uid}
- POST /employers/{uid}/approve

### Security Tests (5-10 tests)
- Cannot access other user's data
- Cannot promote self to admin
- Suspended accounts blocked
- Role-based access enforced
- Audit logs immutable
- Rate limiting works

### E2E Tests (3-5 scenarios)
- Candidate: Register → Complete profile → Dashboard
- Employer: Register → Verification → Post job → Approve
- Admin: Review employers → Approve → Reject → Suspend
- User: OTP flow → Mobile verify
- Account: Suspend → Reactivate → Delete

---

## Security Checklist

- [ ] Email verification required (Firebase enforces)
- [ ] Mobile OTP verification implemented
- [ ] Rate limiting on all endpoints (5-10 requests/min)
- [ ] Rate limiting on OTP (3/hour per number)
- [ ] No plaintext OTPs in logs
- [ ] No sensitive data in error messages
- [ ] Audit logs immutable and timestamped
- [ ] User cannot promote self to admin
- [ ] Suspended users blocked from all operations
- [ ] Cross-origin requests limited to mokha.web.app
- [ ] HTTPS enforced in production
- [ ] Session tokens rotated
- [ ] Input validation on all endpoints
- [ ] Output encoding to prevent injection
- [ ] No debug info in production errors

---

## Performance Targets

| Operation | Target | Notes |
|-----------|--------|-------|
| Google Sign-In | <2s | Firebase handled |
| Registration form load | <1s | Client-side |
| OTP generation | <1s | Server-side |
| OTP verification | <2s | Hash comparison |
| Profile creation | <3s | Firestore write |
| Account lookup | <500ms | Firestore read |
| List employers (admin) | <2s | Pagination 50/page |

---

## Database Indexes

The following indexes are recommended for Firestore:

```
1. /users
   - (uid, role, status)
   - (email, role)

2. /candidates
   - (status, createdAt)
   - (currentCity, status)

3. /employers
   - (verificationStatus, createdAt)
   - (branchCity, verificationStatus)

4. /auditLogs
   - (userId, timestamp)
   - (action, timestamp)

5. /mobileVerification
   - (mobileNumber, createdAt)
```

---

## Migration Path

### From Phase 1 to Phase 2

1. Existing users remain in guest state
2. First login after update: Show registration form
3. Candidate users: Migrate existing profiles
4. No data loss during transition
5. Existing jobs remain visible
6. Applications still work during transition

---

## Known Limitations & Future Work

### Phase 2 Limitations

1. **SMS Provider Cost** - OTP delivery costs money
2. **Account Linking** - Google accounts not merged
3. **Email Notifications** - Basic/manual only
4. **Resume Parsing** - No automatic skill extraction
5. **Phone Verification** - Only OTP, no landline support

### Phase 3+ Improvements

1. **Account Linking** - Link multiple Google accounts
2. **Multi-factor Auth** - TOTP/Authenticator app
3. **Email Notifications** - Automated transactional emails
4. **Resume Parser** - Extract skills from PDFs
5. **Social Verification** - LinkedIn verification
6. **Background Checks** - Integration with providers
7. **Identity Verification** - Aadhaar/PAN integration

---

## Deployment Checklist

### Pre-Deployment
- [ ] All tests passing (16/16)
- [ ] No console errors/warnings
- [ ] Firestore rules validated
- [ ] Security review completed
- [ ] API spec reviewed
- [ ] Database indexes created
- [ ] SMS provider configured
- [ ] Rate limiting configured
- [ ] Error logging configured
- [ ] Performance tested

### Staging Deployment
- [ ] Deploy Firestore rules
- [ ] Deploy backend functions
- [ ] Deploy frontend code
- [ ] Run smoke tests
- [ ] Test registration flow (candidate)
- [ ] Test registration flow (employer)
- [ ] Test OTP verification
- [ ] Test admin approval

### Production Deployment
- [ ] Backup database
- [ ] Deploy code
- [ ] Monitor for errors
- [ ] Check performance metrics
- [ ] Verify functionality
- [ ] Check user activity
- [ ] Ready for Phase 3

---

## Next Steps After Phase 2

Once Phase 2 is complete and production-verified:

### Immediate (Week 1)
1. User feedback on registration flow
2. Fix any critical bugs
3. Performance optimization
4. Monitor SMS costs

### Short-term (Week 2-3)
1. Begin Phase 3: Job posting and search
2. Implement candidate job alerts
3. Build job application flow
4. Create employer job management

### Medium-term (Week 4-5)
1. Begin Phase 4: Interview scheduling
2. Add interview invitations
3. Implement meeting integration
4. Build hiring analytics

---

## Questions & Decisions

**To clarify before final implementation:**

1. ✅ Age restriction: Any age >= 18 (Decided)
2. ✅ Resume in Phase 2: Yes (Decided)
3. ✅ OTP preferred: Yes (Decided)
4. ⏳ SMS Provider: Which provider? (Twilio, AWS SNS, etc.)
5. ⏳ Cost budget: Monthly SMS budget?
6. ⏳ Resume storage: Cloud Storage or database?
7. ⏳ Email notifications: Transactional email provider?
8. ⏳ Languages: Which languages for OTP SMS?

---

## Support & References

**Firebase Documentation:**
- https://firebase.google.com/docs/auth
- https://firebase.google.com/docs/firestore/security
- https://firebase.google.com/docs/functions

**Google Sign-In:**
- https://developers.google.com/identity/protocols/oauth2

**Security Best Practices:**
- OWASP Top 10: https://owasp.org/www-project-top-ten/
- CWE: https://cwe.mitre.org/

---

**Phase 2 Implementation Guide Complete**

Ready to proceed with backend implementation. All architecture decisions documented. No blockers identified.

