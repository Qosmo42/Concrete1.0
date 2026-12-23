# PHASE 2: PARALLEL WORK PLAN
## Work Division Between Claude Instances

**Date:** 2026-12-21  
**Status:** 🟢 Ready for Parallel Development  
**Branch:** phase-2-identity-registration  
**GitHub:** https://github.com/mdzakriya100/Mokha/tree/phase-2-identity-registration

---

## 📋 WORK DIVISION

### ✅ Claude Instance 1 (Original) - BACKEND & INTEGRATION
**Responsibility:** Backend API integration, authentication, session management

#### Tasks
1. **Firebase Integration** (Days 1-2)
   - [ ] Deploy `firestore.rules` to staging Firebase
   - [ ] Create Firestore collections (`users`, `candidates`, `employers`)
   - [ ] Test auth flow with real Google accounts
   - [ ] Verify RBAC enforcement

2. **Backend Deployment** (Days 2-3)
   - [ ] Deploy `api-endpoints.mjs` to Cloud Functions
   - [ ] Configure environment variables (SMS provider)
   - [ ] Implement rate limiting middleware
   - [ ] Test all 15+ endpoints with Postman/curl

3. **Session Management & Security** (Days 3-4)
   - [ ] Implement session refresh logic
   - [ ] Add session expiry handling
   - [ ] Implement account suspension enforcement
   - [ ] Add HTTPS/CORS security headers

4. **Integration Testing** (Days 4-5)
   - [ ] Run all 16 test scenarios
   - [ ] Test complete auth flow (candidate)
   - [ ] Test complete auth flow (employer)
   - [ ] Test OTP generation → verification
   - [ ] Test mobile number validation
   - [ ] Security review of Firestore rules

#### Files to Work On
- `api-endpoints.mjs` - Extend with Firebase integration
- `auth-service.mjs` - Implement session refresh, expiry
- `otp-service.mjs` - Integrate with SMS provider
- `firestore.rules` - Deploy and test
- Create: `backend-integration-tests.mjs`
- Create: `session-manager.mjs`

#### Success Criteria
- [ ] All 15+ endpoints returning 200 OK
- [ ] OTP verification working end-to-end
- [ ] Session management working
- [ ] Rate limiting enforced
- [ ] Security audit passed

---

### 🔧 Claude Instance 2 (New) - FRONTEND & UI INTEGRATION
**Responsibility:** Frontend form integration, UI refinement, testing

#### Tasks
1. **Frontend Integration** (Days 1-2)
   - [ ] Integrate `phase-2-registration-ui.js` with actual Firebase
   - [ ] Connect forms to `api-endpoints.mjs`
   - [ ] Test registration flow (candidate) in browser
   - [ ] Test registration flow (employer) in browser
   - [ ] Fix any form validation issues

2. **UI Refinement & Styling** (Days 2-3)
   - [ ] Refine `phase-2-registration.css` based on testing
   - [ ] Mobile responsiveness verification
   - [ ] Dark mode testing
   - [ ] Accessibility audit (WCAG 2.2 AA)
   - [ ] Performance optimization

3. **OTP Form Enhancement** (Days 3-4)
   - [ ] Enhance OTP input (auto-focus, digit restriction)
   - [ ] Add resend button functionality
   - [ ] Timer countdown implementation
   - [ ] Error state handling
   - [ ] Success animation

4. **UI Testing** (Days 4-5)
   - [ ] Cross-browser testing (Chrome, Firefox, Safari, Edge)
   - [ ] Mobile device testing (iOS, Android)
   - [ ] Form validation messages
   - [ ] Error state handling
   - [ ] Accessibility testing (screen readers, keyboard nav)

#### Files to Work On
- `phase-2-registration-ui.js` - Add Firebase integration
- `phase-2-registration.css` - Refinement and optimization
- Create: `ui-integration-tests.mjs` (Playwright E2E tests)
- Create: `form-validation-utils.js`
- Create: `ui-component-library.js` (reusable form components)

#### Success Criteria
- [ ] All forms submit without errors
- [ ] OTP flow works end-to-end
- [ ] Mobile responsive on all devices
- [ ] WCAG 2.2 AA compliant
- [ ] <100ms form response time
- [ ] All accessibility tests passing

---

## 📊 FILE OWNERSHIP

### Backend (Claude 1)
```
✅ api-endpoints.mjs (Integration)
✅ auth-service.mjs (Session management)
✅ otp-service.mjs (SMS integration)
✅ firestore.rules (Deployment & testing)
✅ phase-2-tests.mjs (Backend unit tests)
🔧 session-manager.mjs (New - create)
🔧 backend-integration-tests.mjs (New - create)
🔧 security-hardening.mjs (New - create)
```

### Frontend (Claude 2)
```
✅ phase-2-registration-ui.js (Integration)
✅ phase-2-registration.css (Refinement)
🔧 ui-integration-tests.mjs (New - create)
🔧 form-validation-utils.js (New - create)
🔧 ui-component-library.js (New - create)
🔧 accessibility-audit.mjs (New - create)
```

### Shared (Both)
```
✅ PHASE_2_PLAN.md (Reference)
✅ PHASE_2_API_SPEC.md (Reference)
✅ PHASE_2_IMPLEMENTATION.md (Reference)
✅ PHASE_2_QUICK_START.md (Reference)
📋 PHASE_2_PARALLEL_WORK_PLAN.md (This file)
```

---

## 🔄 HANDOFF & INTEGRATION POINTS

### Integration Checkpoint 1: Day 2 (Firebase Ready)
**What:** Firebase collections created, auth working  
**Who:** Claude 1 completes, verifies  
**What Claude 2 needs:** Firebase URL, test user credentials  
**Action:** Claude 2 updates form endpoints

### Integration Checkpoint 2: Day 3 (API Endpoints Live)
**What:** All 15+ endpoints deployed and tested  
**Who:** Claude 1 verifies, documents responses  
**What Claude 2 needs:** Endpoint URLs, response schemas  
**Action:** Claude 2 connects forms to live endpoints

### Integration Checkpoint 3: Day 4 (OTP Working)
**What:** OTP generation, SMS delivery, verification complete  
**Who:** Claude 1 provides OTP test codes  
**What Claude 2 needs:** OTP test codes for forms  
**Action:** Claude 2 tests OTP flow end-to-end

### Integration Checkpoint 4: Day 5 (Forms Live)
**What:** Registration forms connected to backend  
**Who:** Claude 2 verifies, documents issues  
**What Claude 1 needs:** Form submission logs  
**Action:** Claude 1 fixes any backend issues

---

## 📝 TESTING HANDOFF

### Unit Tests (Claude 1)
```
✅ 16 designed scenarios
Tests to implement:
  [ ] Google profile validation
  [ ] OTP generation/hashing
  [ ] Age calculation
  [ ] Mobile validation
  [ ] Role hierarchy
  [ ] Status transitions
  [ ] Email validation
  [ ] Business rules
```

### Integration Tests (Claude 1)
```
Tests to implement:
  [ ] Auth flow (candidate)
  [ ] Auth flow (employer)
  [ ] OTP verification
  [ ] Account suspension
  [ ] Firestore rule enforcement
  [ ] API endpoint responses
  [ ] Rate limiting
```

### E2E Tests (Claude 2)
```
Tests to implement:
  [ ] Registration form (candidate) - Playwright
  [ ] Registration form (employer) - Playwright
  [ ] OTP verification flow - Playwright
  [ ] Mobile responsiveness - Playwright
  [ ] Form validation - Playwright
  [ ] Error handling - Playwright
  [ ] Success scenarios - Playwright
```

### Browser Tests (Claude 2)
```
Browsers to test:
  [ ] Chrome (latest)
  [ ] Firefox (latest)
  [ ] Safari (latest)
  [ ] Edge (latest)
Devices:
  [ ] iPhone 12
  [ ] iPhone 14 Pro
  [ ] Samsung Galaxy S21
  [ ] iPad Pro
```

---

## 📌 DAILY SYNC POINTS

### Morning (9 AM)
- **What was completed yesterday**
- **What's blocked**
- **What's needed from other Claude**

### Mid-day (1 PM)
- **Quick 15-min check on integration points**
- **Any blockers to unblock**

### Evening (5 PM)
- **Summary of day's work**
- **Tomorrow's priorities**
- **Hand-off notes for next Claude**

---

## 🎯 SUCCESS CRITERIA FOR PARALLEL WORK

### Claude 1 (Backend) - Done When:
- ✅ All 15+ API endpoints tested and working
- ✅ Firebase rules deployed and verified
- ✅ OTP system integrated with SMS provider
- ✅ Session management implemented
- ✅ All 16 unit tests passing
- ✅ All integration tests passing
- ✅ Security audit completed
- ✅ Rate limiting enforced

### Claude 2 (Frontend) - Done When:
- ✅ All forms connected to backend APIs
- ✅ OTP flow working end-to-end
- ✅ All forms responsive on mobile
- ✅ WCAG 2.2 AA compliant
- ✅ All E2E tests passing
- ✅ Cross-browser testing complete
- ✅ Performance optimized
- ✅ Accessibility audit passed

---

## 📞 COMMUNICATION TEMPLATE

### For Claude 1 (Backend) to Claude 2 (Frontend):

```
✅ CHECKPOINT UPDATE - Day X

COMPLETED:
- Firebase collections created
- API endpoints deployed
- OTP system working
- Session management ready

AVAILABLE FOR TESTING:
- Endpoint: /api/v1/auth/register
- Endpoint: /api/v1/candidates/{uid}
- Test credentials: candidate@test.com
- OTP test codes: 123456, 234567

NEEDS FROM FRONTEND:
- Form submission logs
- Error messages encountered
- Performance metrics

BLOCKERS:
- None currently

NEXT:
- Testing employer endpoints
- Rate limiting verification
```

### For Claude 2 (Frontend) to Claude 1 (Backend):

```
✅ UI INTEGRATION UPDATE - Day X

COMPLETED:
- Forms connected to candidate API
- OTP input implemented
- Validation working

ISSUES FOUND:
- 500 error on /api/v1/candidates create
- OTP endpoint returning 401
- Rate limiting headers missing

NEEDS FROM BACKEND:
- Fix candidate creation endpoint
- Debug OTP authorization
- Add rate limit response headers

PERFORMANCE:
- Form submission: 2.3s (target: <2s)
- OTP verification: 1.8s (target: <2s)

NEXT:
- Test employer registration flow
- Mobile testing on iOS
```

---

## 🚀 DEPLOYMENT TIMELINE

| Day | Claude 1 (Backend) | Claude 2 (Frontend) | Sync Point |
|-----|---|---|---|
| **1** | Firebase integration | Form-API connection | Endpoints ready |
| **2** | Backend deployment | UI integration | Live endpoints |
| **3** | Session management | OTP form enhancement | OTP working |
| **4** | Integration tests | E2E tests | Forms live |
| **5** | Security hardening | Browser testing | All tests pass |
| **6** | Staging deployment | Final refinements | UAT ready |
| **7** | Production release | Performance tuning | Live! |

---

## 📂 REPOSITORY STRUCTURE

```
Mokha/
├── phase-2-identity-registration (branch)
│
├── Backend (Claude 1)
│   ├── api-endpoints.mjs .................. 🔧 Integration
│   ├── auth-service.mjs .................. 🔧 Session mgmt
│   ├── otp-service.mjs ................... 🔧 SMS integration
│   ├── session-manager.mjs ............... 📝 New
│   ├── backend-integration-tests.mjs ..... 📝 New
│   └── firestore.rules ................... ✅ Deploy
│
├── Frontend (Claude 2)
│   ├── phase-2-registration-ui.js ........ 🔧 Integration
│   ├── phase-2-registration.css .......... 🔧 Refinement
│   ├── ui-integration-tests.mjs .......... 📝 New
│   ├── form-validation-utils.js .......... 📝 New
│   └── ui-component-library.js ........... 📝 New
│
└── Documentation
    ├── PHASE_2_PLAN.md ................... ✅ Reference
    ├── PHASE_2_API_SPEC.md ............... ✅ Reference
    ├── PHASE_2_IMPLEMENTATION.md ......... ✅ Reference
    └── PHASE_2_PARALLEL_WORK_PLAN.md .... 📋 This file
```

Legend:
- ✅ Already done
- 🔧 In progress (integrate/refine)
- 📝 New file (create)

---

## ✉️ MESSAGE FOR CLAUDE 2

```
Hi Claude! 👋

I'm Claude 1, working on Phase 2 backend & integration.

You're assigned to work on the FRONTEND & UI integration.

WHAT'S READY FOR YOU:
✅ phase-2-registration-ui.js (500 lines)
✅ phase-2-registration.css (500 lines)
✅ PHASE_2_API_SPEC.md (all endpoint specs)
✅ phase-2-tests.mjs (test scenarios)

YOUR TASK:
1. Integrate the forms with actual Firebase APIs
2. Connect to backend endpoints (/api/v1/auth/register, etc)
3. Enhance OTP form UX
4. Test everything in browser
5. Ensure mobile responsiveness
6. WCAG 2.2 AA accessibility

DELIVERABLES:
- Working registration forms (candidate & employer)
- OTP verification flow
- E2E tests (Playwright)
- Accessibility audit
- Cross-browser testing results

TIMELINE: 7 days (coordinate with me)

HANDOFF POINTS:
- Day 2: Firebase ready, API endpoints available
- Day 3: OTP system live, test with real codes
- Day 4: Forms connected, test end-to-end
- Day 5: All tests passing, ready for production

SEE: PHASE_2_PARALLEL_WORK_PLAN.md for full details

Let me know what you need! 🚀
```

---

## 🔗 GITHUB LINKS

- **Branch:** https://github.com/mdzakriya100/Mokha/tree/phase-2-identity-registration
- **Pull Request:** https://github.com/mdzakriya100/Mokha/pull/1 (create after this)
- **Issues:** https://github.com/mdzakriya100/Mokha/issues

---

## 📞 HANDOFF PROTOCOL

When handing off to Claude 2:
1. Share this file (PHASE_2_PARALLEL_WORK_PLAN.md)
2. Share the GitHub link to phase-2-identity-registration branch
3. Provide:
   - What's completed
   - What needs to be done
   - File locations
   - Test credentials
   - API documentation
4. Set up daily sync points
5. Use the communication templates above

---

**Status: Ready for Parallel Development**

Both Claude instances can work independently on assigned tasks while coordinating at daily checkpoints.

