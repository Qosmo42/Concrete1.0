// PHASE 6: Premium Services UI
// Resume builder, interview prep, recommendations, premium features

export class PremiumUI {
  constructor(container) {
    this.container = container;
    this.currentView = 'dashboard';
  }

  // ==================== PREMIUM DASHBOARD ====================

  showPremiumDashboard(subscriptionData) {
    if (!subscriptionData) {
      this.showUpgradePrompt();
      return;
    }

    this.container.innerHTML = `
      <div class="premium-container">
        <div class="premium-header">
          <h2>Premium Member 👑</h2>
          <p>Unlock your full potential with premium features</p>
        </div>

        <div class="subscription-status">
          <div class="status-card">
            <h3>Your Subscription</h3>
            <p class="plan-name">${subscriptionData.planType.toUpperCase()}</p>
            <p class="plan-details">Renews on ${new Date(subscriptionData.endDate).toLocaleDateString()}</p>
            <button class="btn-manage" onclick="premiumUI.showSubscriptionManager()">Manage Subscription</button>
          </div>
        </div>

        <div class="premium-features-grid">
          <div class="feature-card">
            <span class="feature-icon">📄</span>
            <h3>Resume Builder</h3>
            <p>Create professional resumes with AI assistance</p>
            <button class="btn-feature" onclick="premiumUI.showResumeBuilder()">Start Building</button>
          </div>

          <div class="feature-card">
            <span class="feature-icon">🎯</span>
            <h3>Interview Prep</h3>
            <p>Prepare with mock interviews and tips</p>
            <button class="btn-feature" onclick="premiumUI.showInterviewPrep()">Prepare Now</button>
          </div>

          <div class="feature-card">
            <span class="feature-icon">💡</span>
            <h3>Smart Recommendations</h3>
            <p>Get AI-powered job recommendations</p>
            <button class="btn-feature" onclick="premiumUI.showRecommendations()">View Jobs</button>
          </div>

          <div class="feature-card">
            <span class="feature-icon">📊</span>
            <h3>Profile Insights</h3>
            <p>Improve your profile with smart suggestions</p>
            <button class="btn-feature" onclick="premiumUI.showProfileInsights()">Get Insights</button>
          </div>

          <div class="feature-card">
            <span class="feature-icon">📈</span>
            <h3>Performance Tracking</h3>
            <p>Monitor your application metrics</p>
            <button class="btn-feature" onclick="premiumUI.showPerformanceMetrics()">Track Progress</button>
          </div>

          <div class="feature-card">
            <span class="feature-icon">⭐</span>
            <h3>Priority Support</h3>
            <p>24/7 dedicated support team</p>
            <button class="btn-feature" onclick="premiumUI.showSupport()">Contact Support</button>
          </div>
        </div>
      </div>
    `;
  }

  showUpgradePrompt() {
    this.container.innerHTML = `
      <div class="premium-container">
        <div class="upgrade-prompt">
          <h2>Unlock Premium Features 🚀</h2>
          <p>Get access to powerful tools to accelerate your job search</p>

          <div class="plans-grid">
            <div class="plan-card">
              <h3>Premium</h3>
              <p class="price">₹999<span>/year</span></p>
              <ul class="features-list">
                <li>✓ Resume Builder</li>
                <li>✓ Interview Prep</li>
                <li>✓ Job Recommendations</li>
                <li>✓ Profile Insights</li>
              </ul>
              <button class="btn-upgrade" onclick="premiumUI.purchasePlan('premium')">Upgrade Now</button>
            </div>

            <div class="plan-card featured">
              <span class="best-value">BEST VALUE</span>
              <h3>Pro</h3>
              <p class="price">₹1999<span>/year</span></p>
              <ul class="features-list">
                <li>✓ Resume Builder (5 resumes)</li>
                <li>✓ Interview Prep (Unlimited)</li>
                <li>✓ Job Recommendations</li>
                <li>✓ Profile Insights</li>
                <li>✓ Cover Letter Assistant</li>
                <li>✓ Priority Support</li>
              </ul>
              <button class="btn-upgrade featured" onclick="premiumUI.purchasePlan('pro')">Upgrade to Pro</button>
            </div>
          </div>

          <div class="trust-badges">
            <span>✓ 7-day money back guarantee</span>
            <span>✓ Cancel anytime</span>
            <span>✓ No hidden charges</span>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== RESUME BUILDER ====================

  showResumeBuilder() {
    this.container.innerHTML = `
      <div class="premium-container">
        <div class="builder-header">
          <h2>Resume Builder</h2>
          <button class="btn-new-resume" onclick="premiumUI.showNewResumeForm()">+ Create New Resume</button>
        </div>

        <div class="resume-templates">
          <h3>Choose a Template</h3>
          <div class="templates-grid">
            <div class="template-card" onclick="premiumUI.createResumeFromTemplate('classic')">
              <div class="template-preview">Classic</div>
              <p>Clean and professional</p>
            </div>

            <div class="template-card" onclick="premiumUI.createResumeFromTemplate('modern')">
              <div class="template-preview">Modern</div>
              <p>Contemporary design</p>
            </div>

            <div class="template-card" onclick="premiumUI.createResumeFromTemplate('creative')">
              <div class="template-preview">Creative</div>
              <p>Bold and eye-catching</p>
            </div>

            <div class="template-card" onclick="premiumUI.createResumeFromTemplate('minimal')">
              <div class="template-preview">Minimal</div>
              <p>Simple and elegant</p>
            </div>
          </div>
        </div>

        <div class="my-resumes">
          <h3>My Resumes</h3>
          <div class="resume-list">
            <p>No resumes yet. Create your first resume above!</p>
          </div>
        </div>
      </div>
    `;
  }

  showNewResumeForm() {
    this.container.innerHTML = `
      <div class="premium-container">
        <h2>Create Resume</h2>
        <form id="resumeForm" onsubmit="premiumUI.submitResume(event)">
          <div class="form-section">
            <h3>Personal Information</h3>
            <div class="form-row">
              <div class="form-group">
                <label for="firstName">First Name</label>
                <input type="text" id="firstName" name="firstName" required />
              </div>
              <div class="form-group">
                <label for="lastName">Last Name</label>
                <input type="text" id="lastName" name="lastName" required />
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label for="email">Email</label>
                <input type="email" id="email" name="email" required />
              </div>
              <div class="form-group">
                <label for="phone">Phone</label>
                <input type="tel" id="phone" name="phone" required />
              </div>
            </div>

            <div class="form-group">
              <label for="bio">Professional Summary</label>
              <textarea id="bio" name="bio" rows="4" placeholder="Brief overview of your professional profile..."></textarea>
            </div>
          </div>

          <div class="form-section">
            <h3>Experience</h3>
            <div class="form-group">
              <label for="experience">Work Experience</label>
              <textarea id="experience" name="experience" rows="6" placeholder="List your work experience..."></textarea>
            </div>
          </div>

          <div class="form-section">
            <h3>Education</h3>
            <div class="form-group">
              <label for="education">Education Details</label>
              <textarea id="education" name="education" rows="4" placeholder="Your education and qualifications..."></textarea>
            </div>
          </div>

          <div class="form-section">
            <h3>Skills</h3>
            <div class="form-group">
              <label for="skills">Skills (comma-separated)</label>
              <textarea id="skills" name="skills" rows="3" placeholder="e.g., JavaScript, React, Node.js, Project Management..."></textarea>
            </div>
          </div>

          <div class="form-actions">
            <button type="submit" class="btn-primary">Create Resume</button>
            <button type="button" class="btn-secondary" onclick="premiumUI.showResumeBuilder()">Cancel</button>
          </div>
        </form>
      </div>
    `;
  }

  // ==================== INTERVIEW PREPARATION ====================

  showInterviewPrep() {
    this.container.innerHTML = `
      <div class="premium-container">
        <div class="interview-header">
          <h2>Interview Preparation</h2>
          <p>Master your next interview with our comprehensive prep program</p>
        </div>

        <div class="interview-types">
          <h3>Select Interview Type</h3>
          <div class="types-grid">
            <button class="type-card" onclick="premiumUI.showInterviewType('technical')">
              <span>💻</span>
              <p>Technical Interview</p>
            </button>

            <button class="type-card" onclick="premiumUI.showInterviewType('behavioral')">
              <span>🤝</span>
              <p>Behavioral Interview</p>
            </button>

            <button class="type-card" onclick="premiumUI.showInterviewType('hr')">
              <span>👔</span>
              <p>HR/Culture Fit</p>
            </button>

            <button class="type-card" onclick="premiumUI.showInterviewType('general')">
              <span>❓</span>
              <p>General Interview</p>
            </button>
          </div>
        </div>

        <div class="preparation-features">
          <h3>What You'll Get</h3>
          <div class="features-list">
            <div class="feature">
              <span>📋</span>
              <p><strong>Interview Tips</strong> - Expert advice for success</p>
            </div>
            <div class="feature">
              <span>🎬</span>
              <p><strong>Mock Interviews</strong> - Practice with AI interviewer</p>
            </div>
            <div class="feature">
              <span>📚</span>
              <p><strong>Learning Resources</strong> - Curated study materials</p>
            </div>
            <div class="feature">
              <span>⏱️</span>
              <p><strong>Time Management</strong> - Learn to pace yourself</p>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== JOB RECOMMENDATIONS ====================

  showRecommendations() {
    this.container.innerHTML = `
      <div class="premium-container">
        <div class="recommendations-header">
          <h2>Recommended For You</h2>
          <p>Jobs matched to your profile by AI</p>
        </div>

        <div class="recommendations-list">
          <div class="recommendation-card">
            <div class="match-score">92%</div>
            <div class="job-info">
              <h3>Senior Full Stack Developer</h3>
              <p>TechCorp Inc. • Hyderabad</p>
              <p class="match-reasons">✓ 5 matching skills • Perfect location • Experience level matches</p>
              <div class="job-meta">
                <span>₹500/hr</span>
                <span>Full-time</span>
              </div>
            </div>
            <button class="btn-apply" onclick="premiumUI.applyForJob()">Apply Now</button>
          </div>

          <div class="recommendation-card">
            <div class="match-score">85%</div>
            <div class="job-info">
              <h3>React Developer</h3>
              <p>StartupXYZ • Remote</p>
              <p class="match-reasons">✓ 4 matching skills • Remote friendly • Growing company</p>
              <div class="job-meta">
                <span>₹450/hr</span>
                <span>Contract</span>
              </div>
            </div>
            <button class="btn-apply" onclick="premiumUI.applyForJob()">Apply Now</button>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== PROFILE INSIGHTS ====================

  showProfileInsights() {
    this.container.innerHTML = `
      <div class="premium-container">
        <div class="insights-header">
          <h2>Profile Enhancement</h2>
          <p>Improve your profile to get better job matches</p>
        </div>

        <div class="profile-completeness">
          <h3>Profile Completeness</h3>
          <div class="completeness-bar">
            <div class="progress" style="width: 65%"></div>
            <span>65%</span>
          </div>
          <p class="improvement">Complete 4 more items to reach 100%</p>
        </div>

        <div class="enhancement-suggestions">
          <h3>Recommended Improvements</h3>
          <div class="suggestions-list">
            <div class="suggestion high-priority">
              <span class="priority">HIGH PRIORITY</span>
              <h4>Add a Professional Bio</h4>
              <p>A compelling bio helps employers understand you better</p>
              <span class="impact">+15% profile visibility</span>
              <button class="btn-action" onclick="premiumUI.enhanceProfile('bio')">Add Bio</button>
            </div>

            <div class="suggestion high-priority">
              <span class="priority">HIGH PRIORITY</span>
              <h4>Upload Your Resume</h4>
              <p>Resumes help employers quickly assess your qualifications</p>
              <span class="impact">+20% applications</span>
              <button class="btn-action" onclick="premiumUI.enhanceProfile('resume')">Upload Resume</button>
            </div>

            <div class="suggestion medium-priority">
              <span class="priority">MEDIUM</span>
              <h4>Add More Skills</h4>
              <p>More skills increase job recommendation matches</p>
              <span class="impact">+10% matches</span>
              <button class="btn-action" onclick="premiumUI.enhanceProfile('skills')">Add Skills</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== PERFORMANCE METRICS ====================

  showPerformanceMetrics() {
    this.container.innerHTML = `
      <div class="premium-container">
        <div class="metrics-header">
          <h2>Your Application Journey</h2>
        </div>

        <div class="metrics-overview">
          <div class="metric-card">
            <span class="label">Total Applications</span>
            <span class="value">15</span>
          </div>

          <div class="metric-card">
            <span class="label">Interview Invites</span>
            <span class="value">3</span>
            <span class="rate">20% conversion</span>
          </div>

          <div class="metric-card">
            <span class="label">Offers Received</span>
            <span class="value">1</span>
            <span class="rate">33% conversion</span>
          </div>

          <div class="metric-card">
            <span class="label">Your Success Rate</span>
            <span class="value">33%</span>
            <span class="rate">Above average ⭐</span>
          </div>
        </div>

        <div class="performance-insights">
          <h3>Performance Insights</h3>
          <div class="insights-text">
            <p>📈 Your interview conversion rate is above average</p>
            <p>🎯 Focus on completing your profile to increase matches</p>
            <p>✨ You're doing great! Keep applying to relevant jobs</p>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== HELPER METHODS ====================

  showSubscriptionManager() {
    console.log('Show subscription manager');
  }

  submitResume(event) {
    event.preventDefault();
    console.log('Submit resume');
  }

  createResumeFromTemplate(template) {
    console.log(`Create resume from ${template} template`);
  }

  showInterviewType(type) {
    console.log(`Show interview prep for ${type}`);
  }

  applyForJob() {
    console.log('Apply for job');
  }

  enhanceProfile(item) {
    console.log(`Enhance profile: ${item}`);
  }

  purchasePlan(plan) {
    console.log(`Purchase ${plan} plan`);
  }

  showSupport() {
    console.log('Show support');
  }
}

// Global instance
window.premiumUI = new PremiumUI(document.getElementById('app'));
