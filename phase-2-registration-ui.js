// PHASE 2: Registration UI Components
// Candidate and employer registration forms with OTP verification

export class RegistrationUI {
  constructor(container) {
    this.container = container;
    this.currentRole = null;
    this.googleProfile = null;
    this.otpSent = false;
  }

  // Show role selection screen
  showRoleSelection() {
    this.container.innerHTML = `
      <div class="registration-container">
        <div class="registration-card">
          <h2>Welcome to Mokha</h2>
          <p>Choose how you want to get started</p>

          <div class="role-buttons">
            <button class="role-button candidate" onclick="registerUI.selectRole('candidate')">
              <div class="role-icon">👤</div>
              <div class="role-title">I'm Looking for Work</div>
              <div class="role-desc">Browse jobs and apply</div>
            </button>

            <button class="role-button employer" onclick="registerUI.selectRole('employer')">
              <div class="role-icon">🏢</div>
              <div class="role-title">I'm Hiring</div>
              <div class="role-desc">Post jobs and find talent</div>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // Select role and show appropriate registration form
  selectRole(role) {
    this.currentRole = role;

    if (role === 'candidate') {
      this.showCandidateRegistration();
    } else if (role === 'employer') {
      this.showEmployerRegistration();
    }
  }

  // ==================== CANDIDATE REGISTRATION ====================

  showCandidateRegistration() {
    this.container.innerHTML = `
      <div class="registration-container">
        <div class="registration-card">
          <h2>Create Your Candidate Profile</h2>
          <p>Tell us about yourself</p>

          <form id="candidateForm" onsubmit="registerUI.handleCandidateSubmit(event)">
            <!-- Personal Details -->
            <fieldset>
              <legend>Personal Details</legend>

              <div class="form-group">
                <label for="fullName">Full Name <span class="required">*</span></label>
                <input
                  type="text"
                  id="fullName"
                  name="fullName"
                  required
                  placeholder="Your full name"
                  aria-required="true"
                />
              </div>

              <div class="form-group">
                <label for="dateOfBirth">Date of Birth <span class="required">*</span></label>
                <input
                  type="date"
                  id="dateOfBirth"
                  name="dateOfBirth"
                  required
                  aria-required="true"
                />
                <small>Must be 18 or older</small>
              </div>

              <div class="form-group">
                <label for="mobileNumber">Mobile Number <span class="required">*</span></label>
                <input
                  type="tel"
                  id="mobileNumber"
                  name="mobileNumber"
                  required
                  pattern="[6-9][0-9]{9}"
                  placeholder="10-digit mobile number"
                  aria-required="true"
                />
              </div>
            </fieldset>

            <!-- Location & Work -->
            <fieldset>
              <legend>Location & Work Preferences</legend>

              <div class="form-group">
                <label for="currentCity">City <span class="required">*</span></label>
                <select id="currentCity" name="currentCity" required aria-required="true">
                  <option value="">Select a city</option>
                  <option value="Nellore">Nellore</option>
                  <option value="Hyderabad">Hyderabad</option>
                  <option value="Bangalore">Bangalore</option>
                  <option value="Chennai">Chennai</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div class="form-group">
                <label for="preferredLocality">Preferred Area (Optional)</label>
                <input
                  type="text"
                  id="preferredLocality"
                  name="preferredLocality"
                  placeholder="e.g., City Center, Downtown"
                />
              </div>

              <div class="form-group">
                <label for="experience">Work Experience <span class="required">*</span></label>
                <select id="experience" name="experience" required aria-required="true">
                  <option value="">Select experience level</option>
                  <option value="Fresher">Fresher (No experience)</option>
                  <option value="Experienced">Experienced (1+ years)</option>
                </select>
              </div>
            </fieldset>

            <!-- Education & Skills -->
            <fieldset>
              <legend>Education & Skills</legend>

              <div class="form-group">
                <label for="education">Education <span class="required">*</span></label>
                <input
                  type="text"
                  id="education"
                  name="education"
                  required
                  placeholder="e.g., B.Tech, Diploma"
                  aria-required="true"
                />
              </div>

              <div class="form-group">
                <label for="institution">Institution <span class="required">*</span></label>
                <input
                  type="text"
                  id="institution"
                  name="institution"
                  required
                  placeholder="College or University name"
                  aria-required="true"
                />
              </div>

              <div class="form-group">
                <label for="skills">Skills (comma-separated) <span class="required">*</span></label>
                <textarea
                  id="skills"
                  name="skills"
                  required
                  placeholder="e.g., Java, Python, Public Speaking"
                  rows="3"
                  aria-required="true"
                ></textarea>
              </div>

              <div class="form-group">
                <label for="bio">About You <span class="required">*</span></label>
                <textarea
                  id="bio"
                  name="bio"
                  required
                  placeholder="Tell us about your work style and goals"
                  rows="3"
                  aria-required="true"
                ></textarea>
              </div>
            </fieldset>

            <!-- Privacy -->
            <fieldset>
              <legend>Privacy Settings</legend>

              <div class="checkbox-group">
                <label>
                  <input
                    type="checkbox"
                    name="profileVisible"
                    value="true"
                    checked
                  />
                  My profile can be found by employers
                </label>
              </div>

              <div class="checkbox-group">
                <label>
                  <input
                    type="checkbox"
                    name="termsAccepted"
                    required
                  />
                  I agree to the <a href="/terms" target="_blank">Terms of Service</a> and <a href="/privacy" target="_blank">Privacy Policy</a>
                </label>
              </div>
            </fieldset>

            <button type="submit" class="btn btn-primary btn-large">
              Continue to Mobile Verification
            </button>
          </form>

          <p class="form-footer">
            <button onclick="registerUI.showRoleSelection()" class="link-button">
              Back to role selection
            </button>
          </p>
        </div>
      </div>
    `;

    // Set default values from Google profile
    if (this.googleProfile?.displayName) {
      document.getElementById('fullName').value = this.googleProfile.displayName;
    }
  }

  handleCandidateSubmit(event) {
    event.preventDefault();

    const formData = {
      fullName: document.getElementById('fullName').value,
      dateOfBirth: document.getElementById('dateOfBirth').value,
      mobileNumber: document.getElementById('mobileNumber').value,
      currentCity: document.getElementById('currentCity').value,
      preferredLocality: document.getElementById('preferredLocality').value,
      experience: document.getElementById('experience').value,
      education: document.getElementById('education').value,
      institution: document.getElementById('institution').value,
      skills: document.getElementById('skills').value.split(',').map(s => s.trim()),
      bio: document.getElementById('bio').value
    };

    // Validate age
    const dob = new Date(formData.dateOfBirth);
    const age = new Date().getFullYear() - dob.getFullYear();
    if (age < 18) {
      alert('You must be at least 18 years old');
      return;
    }

    // Show OTP verification
    this.showOTPVerification(formData);
  }

  // ==================== EMPLOYER REGISTRATION ====================

  showEmployerRegistration() {
    this.container.innerHTML = `
      <div class="registration-container">
        <div class="registration-card">
          <h2>Register Your Business</h2>
          <p>Let's get your company set up</p>

          <form id="employerForm" onsubmit="registerUI.handleEmployerSubmit(event)">
            <!-- Business Details -->
            <fieldset>
              <legend>Business Information</legend>

              <div class="form-group">
                <label for="businessName">Business Name <span class="required">*</span></label>
                <input
                  type="text"
                  id="businessName"
                  name="businessName"
                  required
                  placeholder="Official business name"
                  aria-required="true"
                />
              </div>

              <div class="form-group">
                <label for="businessType">Business Type <span class="required">*</span></label>
                <select id="businessType" name="businessType" required aria-required="true">
                  <option value="">Select business type</option>
                  <option value="individual">Individual/Proprietor</option>
                  <option value="partnership">Partnership</option>
                  <option value="pvt_ltd">Private Limited</option>
                  <option value="startup">Startup</option>
                  <option value="ngo">NGO</option>
                </select>
              </div>

              <div class="form-group">
                <label for="companyWebsite">Company Website (Optional)</label>
                <input
                  type="url"
                  id="companyWebsite"
                  name="companyWebsite"
                  placeholder="https://example.com"
                />
              </div>
            </fieldset>

            <!-- Location Details -->
            <fieldset>
              <legend>Location Details</legend>

              <div class="form-group">
                <label for="branchCity">City <span class="required">*</span></label>
                <select id="branchCity" name="branchCity" required aria-required="true">
                  <option value="">Select city</option>
                  <option value="Nellore">Nellore</option>
                  <option value="Hyderabad">Hyderabad</option>
                  <option value="Bangalore">Bangalore</option>
                  <option value="Chennai">Chennai</option>
                </select>
              </div>

              <div class="form-group">
                <label for="branchArea">Area/Locality <span class="required">*</span></label>
                <input
                  type="text"
                  id="branchArea"
                  name="branchArea"
                  required
                  placeholder="Branch area or locality"
                  aria-required="true"
                />
              </div>

              <div class="form-group">
                <label for="registeredAddress">Registered Address <span class="required">*</span></label>
                <textarea
                  id="registeredAddress"
                  name="registeredAddress"
                  required
                  placeholder="Full registered address"
                  rows="3"
                  aria-required="true"
                ></textarea>
              </div>
            </fieldset>

            <!-- Contact Details -->
            <fieldset>
              <legend>Contact Information</legend>

              <div class="form-group">
                <label for="contactPersonName">Contact Person <span class="required">*</span></label>
                <input
                  type="text"
                  id="contactPersonName"
                  name="contactPersonName"
                  required
                  placeholder="Name of contact person"
                  aria-required="true"
                />
              </div>

              <div class="form-group">
                <label for="employerMobileNumber">Mobile Number <span class="required">*</span></label>
                <input
                  type="tel"
                  id="employerMobileNumber"
                  name="mobileNumber"
                  required
                  pattern="[6-9][0-9]{9}"
                  placeholder="10-digit mobile number"
                  aria-required="true"
                />
              </div>
            </fieldset>

            <!-- Agreement -->
            <fieldset>
              <legend>Terms & Conditions</legend>

              <div class="checkbox-group">
                <label>
                  <input
                    type="checkbox"
                    name="termsAccepted"
                    required
                  />
                  I agree to the <a href="/terms" target="_blank">Terms of Service</a> and <a href="/privacy" target="_blank">Privacy Policy</a>
                </label>
              </div>

              <p class="info-box">
                Your business will need to be verified by our team before you can post jobs.
                We'll contact you within 48 hours.
              </p>
            </fieldset>

            <button type="submit" class="btn btn-primary btn-large">
              Continue to Mobile Verification
            </button>
          </form>

          <p class="form-footer">
            <button onclick="registerUI.showRoleSelection()" class="link-button">
              Back to role selection
            </button>
          </p>
        </div>
      </div>
    `;
  }

  handleEmployerSubmit(event) {
    event.preventDefault();

    const formData = {
      businessName: document.getElementById('businessName').value,
      businessType: document.getElementById('businessType').value,
      companyWebsite: document.getElementById('companyWebsite').value,
      branchCity: document.getElementById('branchCity').value,
      branchArea: document.getElementById('branchArea').value,
      registeredAddress: document.getElementById('registeredAddress').value,
      contactPersonName: document.getElementById('contactPersonName').value,
      mobileNumber: document.getElementById('employerMobileNumber').value
    };

    // Show OTP verification
    this.showOTPVerification(formData);
  }

  // ==================== OTP VERIFICATION ====================

  showOTPVerification(profileData) {
    this.container.innerHTML = `
      <div class="registration-container">
        <div class="registration-card">
          <h2>Verify Your Phone Number</h2>

          <div class="otp-container">
            <p class="otp-text">
              We've sent a 6-digit verification code to
              <strong>${this.maskPhoneNumber(profileData.mobileNumber)}</strong>
            </p>

            <form id="otpForm" onsubmit="registerUI.handleOTPSubmit(event)">
              <div class="form-group">
                <label for="otp">Enter Verification Code <span class="required">*</span></label>
                <input
                  type="text"
                  id="otp"
                  name="otp"
                  pattern="[0-9]{6}"
                  inputmode="numeric"
                  required
                  maxlength="6"
                  placeholder="000000"
                  aria-label="6-digit verification code"
                />
                <small>6-digit code from SMS</small>
              </div>

              <div class="otp-timer" id="otpTimer">
                Code expires in <strong id="timerDisplay">10:00</strong>
              </div>

              <button type="submit" class="btn btn-primary btn-large">
                Verify & Complete Registration
              </button>
            </form>

            <div class="otp-help">
              <p>Didn't receive the code?</p>
              <button
                type="button"
                class="link-button"
                onclick="registerUI.resendOTP()"
                id="resendBtn"
              >
                Resend OTP
              </button>
            </div>

            <p class="form-footer">
              <button
                onclick="registerUI.goBack()"
                class="link-button"
              >
                Go back and edit details
              </button>
            </p>
          </div>
        </div>
      </div>
    `;

    // Store profile data for submission
    this.pendingProfileData = profileData;

    // Start OTP timer
    this.startOTPTimer();

    // Send OTP
    this.sendOTPToPhone(profileData.mobileNumber);
  }

  async handleOTPSubmit(event) {
    event.preventDefault();

    const otp = document.getElementById('otp').value;
    const mobileNumber = this.pendingProfileData.mobileNumber;

    try {
      // Verify OTP with backend
      const response = await fetch('/api/v1/auth/verify-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.getFirebaseToken()}`
        },
        body: JSON.stringify({ otp })
      });

      const result = await response.json();

      if (!response.ok) {
        alert(result.error || 'Invalid OTP. Please try again.');
        return;
      }

      // Complete registration
      await this.completeRegistration();
    } catch (error) {
      alert('Error verifying OTP: ' + error.message);
    }
  }

  startOTPTimer() {
    let timeLeft = 600; // 10 minutes

    const updateTimer = () => {
      const minutes = Math.floor(timeLeft / 60);
      const seconds = timeLeft % 60;
      document.getElementById('timerDisplay').textContent =
        `${minutes}:${seconds.toString().padStart(2, '0')}`;

      if (timeLeft <= 0) {
        document.getElementById('resendBtn').disabled = false;
        document.getElementById('timerDisplay').textContent = 'Expired';
      } else {
        timeLeft--;
        setTimeout(updateTimer, 1000);
      }
    };

    updateTimer();
  }

  async sendOTPToPhone(mobileNumber) {
    try {
      const response = await fetch('/api/v1/auth/mobile-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.getFirebaseToken()}`
        },
        body: JSON.stringify({ mobileNumber })
      });

      if (!response.ok) {
        const result = await response.json();
        alert(result.error || 'Failed to send OTP');
      }

      this.otpSent = true;
    } catch (error) {
      alert('Error sending OTP: ' + error.message);
    }
  }

  resendOTP() {
    const mobileNumber = this.pendingProfileData.mobileNumber;
    this.sendOTPToPhone(mobileNumber);
    document.getElementById('resendBtn').disabled = true;
    alert('OTP resent to ' + this.maskPhoneNumber(mobileNumber));
    this.startOTPTimer();
  }

  async completeRegistration() {
    try {
      const response = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          role: this.currentRole,
          googleProfile: this.googleProfile,
          ...this.pendingProfileData
        })
      });

      const result = await response.json();

      if (!response.ok) {
        alert(result.error || 'Registration failed');
        return;
      }

      // Show success and redirect
      this.showRegistrationSuccess();
      setTimeout(() => {
        window.location.href = this.currentRole === 'candidate' ? '/candidate-dashboard' : '/employer-console';
      }, 2000);
    } catch (error) {
      alert('Error completing registration: ' + error.message);
    }
  }

  showRegistrationSuccess() {
    this.container.innerHTML = `
      <div class="registration-container">
        <div class="registration-card success">
          <div class="success-icon">✓</div>
          <h2>Welcome to Mokha!</h2>
          <p>Your registration is complete.</p>
          <p>Redirecting to your ${this.currentRole} dashboard...</p>
        </div>
      </div>
    `;
  }

  // ==================== HELPER METHODS ====================

  maskPhoneNumber(phoneNumber) {
    if (!phoneNumber || phoneNumber.length < 4) return '****';
    const last4 = phoneNumber.slice(-4);
    return `****${last4}`;
  }

  goBack() {
    this.showRoleSelection();
  }

  getFirebaseToken() {
    // Get Firebase ID token from auth session
    // This should be implemented in the main auth handler
    return localStorage.getItem('firebaseToken') || '';
  }
}

// Global instance for HTML onclick handlers
window.registerUI = new RegistrationUI(document.getElementById('registration-container'));
