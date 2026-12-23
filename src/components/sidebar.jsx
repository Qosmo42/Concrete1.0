
function Sidebar() {
  return (
    <aside className="sidebar">

      <div className="brand">
        <div className="brand-logo">R</div>
        <div>
          <h2>Rayy Academy</h2>
          <span>CMS Platform</span>
        </div>
      </div>

      <div className="menu-label">MAIN MENU</div>

      <nav className="sidebar-menu">
        <button className="menu-item active">▦ Overview</button>
        <button className="menu-item">▤ Courses</button>
        <button className="menu-item">▧ Blog Posts</button>
        <button className="menu-item">◉ Announcements</button>
        <button className="menu-item">☆ Testimonials</button>
        <button className="menu-item">▣ Media Library</button>
      </nav>

      <div className="sidebar-bottom">
        <button className="menu-item">⚙ Settings</button>
      </div>

    </aside>
  )
}

export default Sidebar
