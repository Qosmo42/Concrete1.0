
import Sidebar from './components/sidebar'
import './App.css'

function App() {
  return (
    <div className="app-layout">

      <Sidebar />

      <main className="main-content">

        <header className="top-header">
          <div>
            <h2>Dashboard Overview</h2>
            <p>Welcome back! Here's what's happening today.</p>
          </div>

          <div className="admin-profile">
            <div className="admin-avatar">A</div>
            <div>
              <strong>Admin</strong>
              <span>Administrator</span>
            </div>
          </div>
        </header>

        
<section className="dashboard-content">
  <div className="section-heading">
    <div>
      <h2>Dashboard Overview</h2>
      <p>Here's a summary of your website content.</p>
    </div>
    <button className="add-button">+ Add New Content</button>
  </div>

  <div className="stats-grid">
    <div className="stat-card">
      <span>Total Courses</span>
      <h2>12</h2>
      <p>Available courses</p>
    </div>

<div className="recent-content">
  <div className="table-heading">
    <h2>Recent Content</h2>
    <button className="view-button">View All</button>
  </div>

  <table>
    <thead>
      <tr>
        <th>Content Title</th>
        <th>Category</th>
        <th>Last Updated</th>
        <th>Status</th>
      </tr>
    </thead>

    <tbody>
      <tr>
        <td>Full Stack Development</td>
        <td>Course</td>
        <td>19 Dec 2026</td>
        <td><span className="status published">Published</span></td>
      </tr>

      <tr>
        <td>Introduction to Artificial Intelligence</td>
        <td>Blog</td>
        <td>18 Dec 2026</td>
        <td><span className="status draft">Draft</span></td>
      </tr>

      <tr>
        <td>New Year Training Announcement</td>
        <td>Announcement</td>
        <td>17 Dec 2026</td>
        <td><span className="status published">Published</span></td>
      </tr>

      <tr>
        <td>Student Success Stories</td>
        <td>Testimonial</td>
        <td>16 Dec 2026</td>
        <td><span className="status review">Under Review</span></td>
      </tr>
    </tbody>
  </table>
</div>


    <div className="stat-card">
      <span>Blog Posts</span>
      <h2>28</h2>
      <p>Created articles</p>
    </div>

    <div className="stat-card">
      <span>Published</span>
      <h2>32</h2>
      <p>Live on website</p>
    </div>

    <div className="stat-card">
      <span>Drafts</span>
      <h2>8</h2>
      <p>Awaiting publication</p>
    </div>
  </div>
</section>


      </main>

    </div>
  )
}

export default App
