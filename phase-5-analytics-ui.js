// PHASE 5: Analytics & Reporting UI
// Job analytics, hiring funnel, candidate analytics dashboards

export class AnalyticsUI {
  constructor(container) {
    this.container = container;
    this.currentView = 'dashboard';
  }

  // ==================== EMPLOYER DASHBOARD ====================

  showEmployerDashboard(dashboardData) {
    this.container.innerHTML = `
      <div class="analytics-container">
        <div class="dashboard-header">
          <h2>Hiring Dashboard</h2>
          <p>Your recruitment metrics and insights</p>
        </div>

        <div class="summary-cards">
          <div class="card">
            <div class="card-label">Active Jobs</div>
            <div class="card-value">${dashboardData.summary.activeJobs}</div>
            <div class="card-subtext">of ${dashboardData.summary.totalJobs} total</div>
          </div>

          <div class="card">
            <div class="card-label">Total Applications</div>
            <div class="card-value">${dashboardData.summary.totalApplications}</div>
            <div class="card-subtext">This period</div>
          </div>

          <div class="card highlight">
            <div class="card-label">Hires</div>
            <div class="card-value">${dashboardData.summary.totalHires}</div>
            <div class="card-subtext">Success rate: ${dashboardData.summary.hireRate}</div>
          </div>

          <div class="card">
            <div class="card-label">Pending</div>
            <div class="card-value">${dashboardData.summary.pendingApplications}</div>
            <div class="card-subtext">Awaiting review</div>
          </div>

          <div class="card">
            <div class="card-label">Interviews</div>
            <div class="card-value">${dashboardData.summary.interviewsScheduled}</div>
            <div class="card-subtext">Scheduled</div>
          </div>

          <div class="card">
            <div class="card-label">Avg Time to Hire</div>
            <div class="card-value">${dashboardData.metrics.timeToHire}</div>
            <div class="card-subtext">days</div>
          </div>
        </div>

        <div class="dashboard-sections">
          <section class="analytics-section">
            <h3>Top Jobs by Applications</h3>
            <div class="job-rankings">
              ${dashboardData.topJobs.map((job, idx) => `
                <div class="ranking-item">
                  <span class="rank">#${idx + 1}</span>
                  <span class="job-title">${job.title}</span>
                  <span class="count">${job.applicationCount} applications</span>
                </div>
              `).join('')}
            </div>
          </section>

          <section class="analytics-section">
            <h3>Key Metrics</h3>
            <div class="metrics-display">
              <div class="metric">
                <label>Avg Applications/Job</label>
                <span>${dashboardData.metrics.avgApplicationsPerJob}</span>
              </div>
              <div class="metric">
                <label>Rejection Rate</label>
                <span>${dashboardData.metrics.rejectionRate}</span>
              </div>
              <div class="metric">
                <label>Hire Rate</label>
                <span>${dashboardData.summary.hireRate}</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    `;
  }

  // ==================== JOB ANALYTICS ====================

  showJobAnalytics(analyticsData) {
    this.container.innerHTML = `
      <div class="analytics-container">
        <div class="analytics-header">
          <h2>${analyticsData.jobTitle}</h2>
          <p>Posted: ${new Date(analyticsData.postedDate).toLocaleDateString()}</p>
        </div>

        <div class="analytics-grid">
          <div class="metric-card">
            <div class="metric-title">Views</div>
            <div class="metric-large">${analyticsData.viewCount}</div>
          </div>

          <div class="metric-card">
            <div class="metric-title">Applications</div>
            <div class="metric-large">${analyticsData.applicationCount}</div>
          </div>

          <div class="metric-card highlight">
            <div class="metric-title">Hires</div>
            <div class="metric-large">${analyticsData.hireCount}</div>
          </div>

          <div class="metric-card">
            <div class="metric-title">Hire Rate</div>
            <div class="metric-large">${analyticsData.hireRate}</div>
          </div>
        </div>

        <div class="metrics-breakdown">
          <h3>Conversion Pipeline</h3>
          <div class="pipeline-metrics">
            <div class="pipeline-metric">
              <label>Shortlist Rate</label>
              <div class="progress-bar">
                <div class="progress-fill" style="width: ${analyticsData.shortlistRate}"></div>
              </div>
              <span>${analyticsData.shortlistRate}</span>
            </div>

            <div class="pipeline-metric">
              <label>Interview Rate</label>
              <div class="progress-bar">
                <div class="progress-fill" style="width: ${analyticsData.interviewRate}"></div>
              </div>
              <span>${analyticsData.interviewRate}</span>
            </div>

            <div class="pipeline-metric">
              <label>Offer Rate</label>
              <div class="progress-bar">
                <div class="progress-fill" style="width: ${analyticsData.offerRate}"></div>
              </div>
              <span>${analyticsData.offerRate}</span>
            </div>

            <div class="pipeline-metric">
              <label>Hire Rate</label>
              <div class="progress-bar">
                <div class="progress-fill" style="width: ${analyticsData.hireRate}"></div>
              </div>
              <span>${analyticsData.hireRate}</span>
            </div>
          </div>
        </div>

        <div class="time-metrics">
          <h3>Performance</h3>
          <div class="performance-cards">
            <div class="perf-card">
              <span>Avg Time to Hire</span>
              <span class="value">${analyticsData.avgTimeToHire} days</span>
            </div>
            <div class="perf-card">
              <span>Rejection Rate</span>
              <span class="value">${analyticsData.rejectionRate}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== HIRING FUNNEL ====================

  showHiringFunnel(funnelData) {
    this.container.innerHTML = `
      <div class="analytics-container">
        <div class="analytics-header">
          <h2>Hiring Funnel Analysis</h2>
          <p>Period: ${new Date(funnelData.periodStart).toLocaleDateString()} - ${new Date(funnelData.periodEnd).toLocaleDateString()}</p>
        </div>

        <div class="funnel-visualization">
          <div class="funnel-stage" style="width: 100%">
            <div class="stage-label">Applied</div>
            <div class="stage-count">${funnelData.applied}</div>
          </div>

          <div class="funnel-stage" style="width: ${(funnelData.reviewed / funnelData.applied * 100).toFixed(1)}%">
            <div class="stage-label">Reviewed</div>
            <div class="stage-count">${funnelData.reviewed}</div>
          </div>

          <div class="funnel-stage" style="width: ${(funnelData.shortlisted / funnelData.applied * 100).toFixed(1)}%">
            <div class="stage-label">Shortlisted</div>
            <div class="stage-count">${funnelData.shortlisted}</div>
          </div>

          <div class="funnel-stage" style="width: ${(funnelData.interviewed / funnelData.applied * 100).toFixed(1)}%">
            <div class="stage-label">Interviewed</div>
            <div class="stage-count">${funnelData.interviewed}</div>
          </div>

          <div class="funnel-stage" style="width: ${(funnelData.offered / funnelData.applied * 100).toFixed(1)}%">
            <div class="stage-label">Offered</div>
            <div class="stage-count">${funnelData.offered}</div>
          </div>

          <div class="funnel-stage highlight" style="width: ${(funnelData.hired / funnelData.applied * 100).toFixed(1)}%">
            <div class="stage-label">Hired</div>
            <div class="stage-count">${funnelData.hired}</div>
          </div>
        </div>

        <div class="conversion-analysis">
          <h3>Stage Conversion Rates</h3>
          <div class="conversions-grid">
            <div class="conversion">
              <span class="label">Applied → Reviewed</span>
              <span class="value">${funnelData.conversionRates.appliedToReviewed}</span>
            </div>
            <div class="conversion">
              <span class="label">Reviewed → Shortlisted</span>
              <span class="value">${funnelData.conversionRates.reviewedToShortlisted}</span>
            </div>
            <div class="conversion">
              <span class="label">Shortlisted → Interviewed</span>
              <span class="value">${funnelData.conversionRates.shortlistedToInterview}</span>
            </div>
            <div class="conversion">
              <span class="label">Interviewed → Offered</span>
              <span class="value">${funnelData.conversionRates.interviewToOffer}</span>
            </div>
            <div class="conversion">
              <span class="label">Offered → Hired</span>
              <span class="value">${funnelData.conversionRates.offerToHired}</span>
            </div>
            <div class="conversion highlight">
              <span class="label">Applied → Hired (Overall)</span>
              <span class="value">${funnelData.conversionRates.appliedToHired}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== CANDIDATE ANALYTICS ====================

  showCandidateAnalytics(analyticsData) {
    this.container.innerHTML = `
      <div class="analytics-container">
        <div class="analytics-header">
          <h2>Your Application Journey</h2>
        </div>

        <div class="candidate-summary">
          <div class="summary-item">
            <span class="label">Total Applications</span>
            <span class="value">${analyticsData.totalApplications}</span>
          </div>
          <div class="summary-item">
            <span class="label">Offers Received</span>
            <span class="value">${analyticsData.offersReceived}</span>
          </div>
          <div class="summary-item highlight">
            <span class="label">Jobs Won</span>
            <span class="value">${analyticsData.hired}</span>
          </div>
          <div class="summary-item">
            <span class="label">Success Rate</span>
            <span class="value">${analyticsData.successRate}</span>
          </div>
        </div>

        <div class="application-status">
          <h3>Application Status Breakdown</h3>
          <div class="status-breakdown">
            ${Object.entries(analyticsData.applicationsByStatus).map(([status, count]) => `
              <div class="status-item">
                <span class="status-label">${status}</span>
                <span class="status-count">${count}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="candidate-insights">
          <h3>Your Metrics</h3>
          <div class="insights-grid">
            <div class="insight">
              <span>Interviews Completed</span>
              <span class="metric-value">${analyticsData.interviewsCompleted}</span>
            </div>
            <div class="insight">
              <span>Avg Time to Offer</span>
              <span class="metric-value">${analyticsData.avgTimeToOffer} days</span>
            </div>
            <div class="insight">
              <span>Interview Rate</span>
              <span class="metric-value">${(analyticsData.interviewsCompleted / analyticsData.totalApplications * 100).toFixed(1)}%</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== EXPORT & REPORTS ====================

  showReportsManager() {
    this.container.innerHTML = `
      <div class="analytics-container">
        <div class="reports-header">
          <h2>Generate Reports</h2>
          <button class="btn-new-report" onclick="analyticsUI.showNewReportForm()">
            + New Report
          </button>
        </div>

        <div class="quick-reports">
          <h3>Quick Reports</h3>
          <button class="report-btn" onclick="analyticsUI.generateReport('Weekly Summary', 'week')">
            📊 Weekly Summary
          </button>
          <button class="report-btn" onclick="analyticsUI.generateReport('Monthly Report', 'month')">
            📈 Monthly Report
          </button>
          <button class="report-btn" onclick="analyticsUI.generateReport('Quarterly Analysis', 'quarter')">
            📉 Quarterly Analysis
          </button>
          <button class="report-btn" onclick="analyticsUI.generateReport('Annual Report', 'year')">
            📋 Annual Report
          </button>
        </div>

        <div class="reports-list">
          <h3>Recent Reports</h3>
          <div class="reports-container">
            <p>Your generated reports will appear here</p>
          </div>
        </div>
      </div>
    `;
  }

  showNewReportForm() {
    this.container.innerHTML = `
      <div class="analytics-container">
        <div class="form-header">
          <h2>Create Custom Report</h2>
        </div>

        <form id="reportForm" onsubmit="analyticsUI.submitReport(event)">
          <div class="form-section">
            <div class="form-group">
              <label for="reportTitle">Report Title *</label>
              <input type="text" id="reportTitle" name="title" required placeholder="e.g., Q4 2024 Hiring Report" />
            </div>

            <div class="form-group">
              <label for="timeRange">Time Period *</label>
              <select id="timeRange" name="timeRange" required>
                <option value="">Select period</option>
                <option value="week">Last 7 Days</option>
                <option value="month">Last 30 Days</option>
                <option value="quarter">Last 90 Days</option>
                <option value="year">Last 12 Months</option>
              </select>
            </div>
          </div>

          <div class="form-section">
            <h3>Report Contents</h3>
            <div class="checkbox-group">
              <label>
                <input type="checkbox" name="metrics" checked />
                Include Key Metrics
              </label>
              <label>
                <input type="checkbox" name="breakdown" checked />
                Include Status Breakdown
              </label>
              <label>
                <input type="checkbox" name="topJobs" />
                Include Top Jobs
              </label>
            </div>
          </div>

          <div class="form-actions">
            <button type="submit" class="btn-primary">Generate Report</button>
            <button type="button" class="btn-secondary" onclick="analyticsUI.showReportsManager()">Cancel</button>
          </div>
        </form>
      </div>
    `;
  }

  submitReport(event) {
    event.preventDefault();
    const form = document.getElementById('reportForm');
    const formData = new FormData(form);

    const reportConfig = {
      title: formData.get('title'),
      timeRange: formData.get('timeRange'),
      includeMetrics: formData.has('metrics'),
      includeBreakdown: formData.has('breakdown')
    };

    console.log('Generate report:', reportConfig);
  }

  generateReport(title, timeRange) {
    console.log(`Generate ${title} for ${timeRange}`);
  }
}

// Global instance
window.analyticsUI = new AnalyticsUI(document.getElementById('app'));
