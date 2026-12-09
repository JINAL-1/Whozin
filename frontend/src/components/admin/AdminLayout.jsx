
import { NavLink, Outlet, useNavigate } from 'react-router'
import { useSession, endSession } from '../../services/session'
import './AdminLayout.css'

function AdminLayout() {
  const session = useSession()
  const navigate = useNavigate()

  const handleLogout = () => {
    endSession()
    navigate('/login')
  }

  if (!session?.user || session.user.role !== 'admin') {
    return (
      <div className="admin-access-denied">
        <h2>Access denied</h2>
        <p>You must be logged in as an administrator.</p>
        <button onClick={() => navigate('/login')}>
          Go to Login
        </button>
      </div>
    )
  }

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <h2>Whozin</h2>
          <span>ADMIN PANEL</span>
        </div>

        <div className="admin-profile">
          <div className="admin-avatar">A</div>
          <div>
            <strong>Administrator</strong>
            <small>{session.user.email}</small>
          </div>
        </div>

        <nav className="admin-navigation">
          <p className="admin-nav-heading">MANAGEMENT</p>

          <NavLink
            to="/admin"
            end
            className={({ isActive }) =>
              `admin-nav-link ${isActive ? 'active' : ''}`
            }
          >
            <span>▦</span> Overview
          </NavLink>

          <NavLink to="/admin?tab=users" className="admin-nav-link">
            <span>♙</span> Users
          </NavLink>

          <NavLink to="/admin?tab=events" className="admin-nav-link">
            <span>▣</span> Events
          </NavLink>

          <NavLink
            to="/admin?tab=registrations"
            className="admin-nav-link"
          >
            <span>☷</span> Registrations
          </NavLink>
        </nav>

        <div className="admin-sidebar-bottom">
          <button
            className="admin-logout-button"
            onClick={handleLogout}
          >
            ↪ Log out
          </button>

          <button
            className="admin-back-button"
            onClick={() => navigate('/')}
          >
            ← Back to Whozin
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  )
}

export default AdminLayout
