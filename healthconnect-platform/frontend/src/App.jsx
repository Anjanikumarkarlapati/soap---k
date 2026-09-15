import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth, useAuth } from './auth.jsx';
import { ButtonLink, EmptyState, ToastProvider } from './components.jsx';
import Layout from './Layout.jsx';
import Login from './pages/Login.jsx';
import { FindPractitioner, PatientDashboard, PatientProfile, PractitionerProfile } from './pages/Patient.jsx';
import { AppointmentDetail, Appointments } from './pages/Appointments.jsx';
import ConsultationRoom from './pages/Consultation.jsx';
import { PrescriptionView, Prescriptions, PrescriptionWorkspace } from './pages/Prescriptions.jsx';
import { Availability, PractitionerDashboard, PractitionerProfileEdit } from './pages/Practitioner.jsx';
import { AdminAppointments, AdminDashboard, AdminPatients, AdminPractitioners, AdminSystem } from './pages/Admin.jsx';

const PATIENT = ['PATIENT'];
const PRACTITIONER = ['PRACTITIONER'];
const CARE = ['PATIENT', 'PRACTITIONER'];
const ADMIN = ['ADMIN'];

function Home() {
  const { user } = useAuth();
  if (user.role === 'PRACTITIONER') return <PractitionerDashboard />;
  if (user.role === 'ADMIN') return <AdminDashboard />;
  return <PatientDashboard />;
}

function Profile() {
  const { user } = useAuth();
  return user.role === 'PRACTITIONER' ? <PractitionerProfileEdit /> : <PatientProfile />;
}

const guard = (roles, element) => <RequireAuth roles={roles}>{element}</RequireAuth>;

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/consult/:id" element={guard(CARE, <ConsultationRoom />)} />
            <Route element={guard(null, <Layout />)}>
              <Route index element={<Home />} />
              <Route path="find" element={guard(PATIENT, <FindPractitioner />)} />
              <Route path="practitioners/:id" element={<PractitionerProfile />} />
              <Route path="appointments" element={guard(CARE, <Appointments />)} />
              <Route path="consultations" element={guard(PRACTITIONER, <Appointments key="consultations" initialTab="today" />)} />
              <Route path="appointments/:id" element={<AppointmentDetail />} />
              <Route path="prescriptions" element={guard(CARE, <Prescriptions />)} />
              <Route path="prescriptions/new/:appointmentId" element={guard(PRACTITIONER, <PrescriptionWorkspace />)} />
              <Route path="prescriptions/:id/edit" element={guard(PRACTITIONER, <PrescriptionWorkspace />)} />
              <Route path="prescriptions/:id" element={<PrescriptionView />} />
              <Route path="profile" element={guard(CARE, <Profile />)} />
              <Route path="availability" element={guard(PRACTITIONER, <Availability />)} />
              <Route path="admin/patients" element={guard(ADMIN, <AdminPatients />)} />
              <Route path="admin/practitioners" element={guard(ADMIN, <AdminPractitioners />)} />
              <Route path="admin/appointments" element={guard(ADMIN, <AdminAppointments />)} />
              <Route path="admin/system" element={guard(ADMIN, <AdminSystem />)} />
              <Route
                path="*"
                element={
                  <EmptyState title="Page not found" action={<ButtonLink to="/">Back to dashboard</ButtonLink>}>
                    The page you're looking for doesn't exist or has moved.
                  </EmptyState>
                }
              />
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
