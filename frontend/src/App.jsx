
import { Route, Routes } from 'react-router'
import Layout from './components/layout/Layout.jsx'
import CreateEvent from './pages/CreateEvent.jsx'
import EventDetails from './pages/EventDetails.jsx'
import MyEvents from './pages/MyEvents.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/login.jsx'
import NotFound from './pages/NotFound.jsx'
import Signup from './pages/signup.jsx'
import SearchEvents from './pages/SearchEvents.jsx'
import ForYou from './pages/ForYou.jsx'
import MyTickets from './pages/MyTickets.jsx'
import AdminLayout from './components/admin/AdminLayout.jsx'
import AdminDashboard from './pages/AdminDashboard.jsx'
import { ROUTES } from './routes.js'

function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path={ROUTES.search} element={<SearchEvents />} />
        <Route path={ROUTES.createEvent} element={<CreateEvent />} />
        <Route path={ROUTES.myEvents} element={<MyEvents />} />
        <Route path={ROUTES.forYou} element={<ForYou />} />
        <Route path={ROUTES.tickets} element={<MyTickets />} />
        <Route path={ROUTES.event} element={<EventDetails />} />
        <Route path={ROUTES.login} element={<Login />} />
        <Route path={ROUTES.signup} element={<Signup />} />
      </Route>

      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

export default App

